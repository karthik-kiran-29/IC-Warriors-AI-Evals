import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import type { AuthMode, ChatMessage } from '../../types/enums.js';
import { safeHttpRequest, type DnsResolver } from './ssrf.js';
import { classifyHttpStatus, ProviderError } from './types.js';

export const extractorSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(
    /^(\/[A-Za-z0-9_~./-]+|[A-Za-z0-9_$]+(\[\d+\]|\.[A-Za-z0-9_$]+)*)$/,
    'Extractor must be a dot path (e.g. choices[0].message.content) or JSON pointer (e.g. /data/message)'
  );

export function interpolateTemplate(
  template: unknown,
  vars: {
    messages: Array<Pick<ChatMessage, 'role' | 'content'>>;
    prompt: string;
    conversationId: string;
  }
): unknown {
  if (typeof template === 'string') {
    if (template === '{{messages}}') return vars.messages;
    if (template === '{{prompt}}') return vars.prompt;
    if (template === '{{conversationId}}') return vars.conversationId;
    return template
      .replaceAll('{{prompt}}', vars.prompt)
      .replaceAll('{{conversationId}}', vars.conversationId);
  }
  if (Array.isArray(template)) {
    return template.map((item) => interpolateTemplate(item, vars));
  }
  if (template && typeof template === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(template as Record<string, unknown>)) {
      out[k] = interpolateTemplate(v, vars);
    }
    return out;
  }
  return template;
}

export function extractByPath(payload: unknown, extractor: string): string {
  const valid = extractorSchema.safeParse(extractor);
  if (!valid.success) {
    throw new ProviderError({
      kind: 'malformed_response',
      message: 'Invalid response extractor expression',
      retryable: false,
    });
  }

  let segments: string[];
  if (extractor.startsWith('/')) {
    segments = extractor
      .slice(1)
      .split('/')
      .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  } else {
    segments = [];
    for (const part of extractor.split('.')) {
      const re = /([^[\]]+)|\[(\d+)\]/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(part)) !== null) {
        segments.push(match[1] ?? match[2]!);
      }
    }
  }

  let current: unknown = payload;
  for (const seg of segments) {
    if (current === null || current === undefined) {
      throw new ProviderError({
        kind: 'malformed_response',
        message: `Response extractor path "${extractor}" resolved to null/undefined`,
        retryable: false,
      });
    }
    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        throw new ProviderError({
          kind: 'malformed_response',
          message: `Response extractor array index out of bounds at "${seg}"`,
          retryable: false,
        });
      }
      current = current[idx];
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[seg];
    } else {
      throw new ProviderError({
        kind: 'malformed_response',
        message: `Response extractor could not traverse segment "${seg}"`,
        retryable: false,
      });
    }
  }

  if (typeof current !== 'string') {
    throw new ProviderError({
      kind: 'malformed_response',
      message: `Response extractor "${extractor}" did not resolve to a string`,
      retryable: false,
    });
  }
  return current;
}

export interface CustomHttpCallParams {
  endpointUrl: string;
  headers?: Record<string, string>;
  bodyTemplate?: unknown;
  responseExtractor: string;
  authMode: AuthMode;
  authHeaderName?: string;
  connectorToken?: string | null;
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>;
  prompt: string;
  conversationId: string;
  timeoutMs?: number;
  resolver?: DnsResolver;
  requireHttps?: boolean;
}

export async function callCustomHttpAssistant(
  params: CustomHttpCallParams
): Promise<{ text: string; finalUrl: string }> {
  const env = getEnv();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.headers ?? {}),
  };

  let authHeaderName: string | undefined;
  if (params.authMode !== 'none') {
    if (!params.connectorToken) {
      throw new ProviderError({
        kind: 'auth',
        statusCode: 401,
        message: 'Connector token is missing from the session vault',
        retryable: false,
      });
    }
    if (params.authMode === 'bearer') {
      headers.Authorization = `Bearer ${params.connectorToken}`;
      authHeaderName = 'Authorization';
    } else if (params.authMode === 'api_key_header') {
      authHeaderName = params.authHeaderName || 'X-API-Key';
      headers[authHeaderName] = params.connectorToken;
    }
  }

  const template = params.bodyTemplate ?? {
    messages: '{{messages}}',
    prompt: '{{prompt}}',
    conversationId: '{{conversationId}}',
  };

  const payload = interpolateTemplate(template, {
    messages: params.messages,
    prompt: params.prompt,
    conversationId: params.conversationId,
  });

  const res = await safeHttpRequest({
    url: params.endpointUrl,
    method: 'POST',
    headers,
    authHeaderName,
    body: JSON.stringify(payload),
    timeoutMs: params.timeoutMs ?? env.REQUEST_TIMEOUT_MS,
    maxBytes: env.MAX_RESPONSE_BYTES,
    resolver: params.resolver,
    requireHttps: params.requireHttps,
  });

  if (res.status < 200 || res.status >= 300) {
    const retryAfter = Array.isArray(res.headers['retry-after'])
      ? res.headers['retry-after'][0]
      : res.headers['retry-after'];
    throw classifyHttpStatus(res.status, res.body, retryAfter);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw new ProviderError({
      kind: 'malformed_response',
      message: 'Custom connector returned invalid JSON',
      retryable: false,
    });
  }

  const text = extractByPath(parsed, params.responseExtractor);
  return { text, finalUrl: res.finalUrl };
}
