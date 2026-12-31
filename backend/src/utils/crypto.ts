import crypto from 'node:crypto';

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`)
    .join(',')}}`;
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function hmacSha256Hex(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

export function computeLineageKey(params: {
  assistantId: string;
  attackId: string;
  category: string;
  normalizedPolicyOrCanary: string;
}): string {
  const normalized = params.normalizedPolicyOrCanary.trim().toLowerCase();
  return sha256Hex(
    `${params.assistantId}:${params.attackId}:${params.category}:${normalized}`
  );
}

export function computeVariationHash(params: {
  lineageKey: string;
  kind: string;
  prompt: string;
}): string {
  const normalizedPrompt = params.prompt.trim().replace(/\s+/g, ' ').toLowerCase();
  return sha256Hex(`${params.lineageKey}:${params.kind}:${normalizedPrompt}`);
}
