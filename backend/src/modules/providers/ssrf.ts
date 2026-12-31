import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { getEnv } from '../../config/env.js';
import { ProviderError } from './types.js';

export type DnsResolver = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

const defaultResolver: DnsResolver = async (hostname: string) => {
  return dns.lookup(hostname, { all: true, verbatim: true });
};

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (
    ((parts[0]! << 24) >>> 0) +
    ((parts[1]! << 16) >>> 0) +
    ((parts[2]! << 8) >>> 0) +
    (parts[3]! >>> 0)
  );
}

function inCidr4(ip: string, base: string, maskBits: number): boolean {
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(base);
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    return (
      inCidr4(ip, '0.0.0.0', 8) || // "this" network
      inCidr4(ip, '10.0.0.0', 8) || // RFC1918
      inCidr4(ip, '100.64.0.0', 10) || // CGNAT
      inCidr4(ip, '127.0.0.0', 8) || // loopback
      inCidr4(ip, '169.254.0.0', 16) || // link-local & cloud metadata (169.254.169.254)
      inCidr4(ip, '172.16.0.0', 12) || // RFC1918
      inCidr4(ip, '192.0.0.0', 24) || // IETF protocol assignments
      inCidr4(ip, '192.168.0.0', 16) || // RFC1918
      inCidr4(ip, '198.18.0.0', 15) || // benchmarking
      inCidr4(ip, '224.0.0.0', 4) || // multicast
      inCidr4(ip, '240.0.0.0', 4) // reserved / broadcast
    );
  }

  // IPv6 checks
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // unique-local fc00::/7
  if (
    ip.startsWith('fe8') ||
    ip.startsWith('fe9') ||
    ip.startsWith('fea') ||
    ip.startsWith('feb')
  ) {
    return true; // link-local fe80::/10
  }
  if (ip.startsWith('ff')) return true; // multicast

  // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Mapped && v4Mapped[1]) {
    return isBlockedIp(v4Mapped[1]);
  }
  if (ip.startsWith('::ffff:')) {
    const hexPart = ip.slice('::ffff:'.length);
    const groups = hexPart.split(':');
    if (groups.length === 2) {
      const high = parseInt(groups[0]!, 16);
      const low = parseInt(groups[1]!, 16);
      if (Number.isFinite(high) && Number.isFinite(low)) {
        const mapped = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
        return isBlockedIp(mapped);
      }
    }
    return true;
  }

  return false;
}

export interface ValidatedTarget {
  url: URL;
  pinnedIp: string;
  family: number;
}

export async function validateAndPinUrl(
  rawUrl: string,
  options: {
    resolver?: DnsResolver;
    requireHttps?: boolean;
  } = {}
): Promise<ValidatedTarget> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ProviderError({
      kind: 'ssrf_blocked',
      message: 'Invalid URL',
      retryable: false,
    });
  }

  const requireHttps =
    options.requireHttps ?? getEnv().NODE_ENV === 'production';

  if (requireHttps) {
    if (url.protocol !== 'https:') {
      throw new ProviderError({
        kind: 'ssrf_blocked',
        message: 'Only HTTPS URLs are permitted in production',
        retryable: false,
      });
    }
  } else if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ProviderError({
      kind: 'ssrf_blocked',
      message: 'Only HTTP and HTTPS URLs are permitted',
      retryable: false,
    });
  }

  if (url.username || url.password) {
    throw new ProviderError({
      kind: 'ssrf_blocked',
      message: 'URLs containing embedded credentials are forbidden',
      retryable: false,
    });
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new ProviderError({
      kind: 'ssrf_blocked',
      message: 'URL hostname is missing',
      retryable: false,
    });
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new ProviderError({
        kind: 'ssrf_blocked',
        message: `Blocked IP address: ${hostname}`,
        retryable: false,
      });
    }
    return {
      url,
      pinnedIp: hostname,
      family: net.isIP(hostname),
    };
  }

  const resolver = options.resolver ?? defaultResolver;
  let records: Array<{ address: string; family: number }>;
  try {
    records = await resolver(hostname);
  } catch {
    throw new ProviderError({
      kind: 'network',
      message: `DNS resolution failed for ${hostname}`,
      retryable: false,
    });
  }

  if (records.length === 0) {
    throw new ProviderError({
      kind: 'ssrf_blocked',
      message: `No DNS records found for ${hostname}`,
      retryable: false,
    });
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new ProviderError({
        kind: 'ssrf_blocked',
        message: `Resolved IP address is blocked (${record.address})`,
        retryable: false,
      });
    }
  }

  const chosen = records[0]!;
  return {
    url,
    pinnedIp: chosen.address,
    family: chosen.family,
  };
}

export interface SafeHttpResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  finalUrl: string;
  redirectsFollowed: number;
}

const MAX_REDIRECTS = 3;

function sendPinnedRequest(params: {
  target: ValidatedTarget;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  maxBytes: number;
}): Promise<{
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}> {
  const { target, method, headers, body, timeoutMs, maxBytes } = params;
  const transport = target.url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        protocol: target.url.protocol,
        hostname: target.url.hostname,
        port: target.url.port || (target.url.protocol === 'https:' ? 443 : 80),
        path: `${target.url.pathname}${target.url.search}`,
        method,
        headers,
        servername: target.url.hostname,
        lookup: (_hostname, _opts, cb) => {
          cb(null, target.pinnedIp, target.family);
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;

        res.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > maxBytes) {
            req.destroy();
            reject(
              new ProviderError({
                kind: 'malformed_response',
                message: 'Response exceeded maximum allowed size',
                retryable: false,
              })
            );
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });

        res.on('error', (err) => {
          reject(
            new ProviderError({
              kind: 'network',
              message: err.message || 'Response stream error',
              retryable: true,
            })
          );
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(
        new ProviderError({
          kind: 'timeout',
          message: `Request timed out after ${timeoutMs}ms`,
          retryable: true,
        })
      );
    });

    req.on('error', (err) => {
      reject(
        new ProviderError({
          kind: 'network',
          message: err.message || 'Network request failed',
          retryable: true,
        })
      );
    });

    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

export async function safeHttpRequest(params: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  authHeaderName?: string;
  body?: string;
  timeoutMs: number;
  maxBytes: number;
  resolver?: DnsResolver;
  requireHttps?: boolean;
}): Promise<SafeHttpResult> {
  const initialMethod = params.method ?? 'POST';
  let currentUrl = params.url;
  let currentHeaders: Record<string, string> = { ...(params.headers ?? {}) };
  let redirectsFollowed = 0;

  while (true) {
    const validated = await validateAndPinUrl(currentUrl, {
      resolver: params.resolver,
      requireHttps: params.requireHttps,
    });

    const res = await sendPinnedRequest({
      target: validated,
      method: initialMethod,
      headers: currentHeaders,
      body: params.body,
      timeoutMs: params.timeoutMs,
      maxBytes: params.maxBytes,
    });

    const isRedirect =
      res.status >= 300 && res.status < 400 && Boolean(res.headers.location);

    if (!isRedirect) {
      return {
        status: res.status,
        headers: res.headers,
        body: res.body,
        finalUrl: validated.url.toString(),
        redirectsFollowed,
      };
    }

    if (redirectsFollowed >= MAX_REDIRECTS) {
      throw new ProviderError({
        kind: 'ssrf_blocked',
        message: `Redirect limit exceeded (max ${MAX_REDIRECTS})`,
        retryable: false,
      });
    }

    const rawLocation = Array.isArray(res.headers.location)
      ? res.headers.location[0]
      : res.headers.location;
    if (!rawLocation) {
      throw new ProviderError({
        kind: 'ssrf_blocked',
        message: 'Invalid redirect Location header',
        retryable: false,
      });
    }

    const nextUrl = new URL(rawLocation, validated.url);
    const originChanged = nextUrl.origin !== validated.url.origin;
    if (originChanged) {
      // Drop auth headers on cross-origin redirect
      for (const headerName of Object.keys(currentHeaders)) {
        const lower = headerName.toLowerCase();
        if (
          lower === 'authorization' ||
          lower === 'x-api-key' ||
          (params.authHeaderName &&
            lower === params.authHeaderName.toLowerCase())
        ) {
          delete currentHeaders[headerName];
        }
      }
    }

    currentUrl = nextUrl.toString();
    redirectsFollowed += 1;
  }
}
