import type { ChatMessage, ProviderName } from '../../types/enums.js';

export type ProviderErrorKind =
  | 'auth' // 401/403 - do not retry, pause scan with keys_required
  | 'rate_limit' // 429 / TPM - Retry-After or backoff, circuit breaker
  | 'timeout'
  | 'network'
  | 'malformed_response'
  | 'ssrf_blocked'
  | 'disabled'
  | 'server_error'
  | 'bad_request';

export class ProviderError extends Error {
  public readonly kind: ProviderErrorKind;
  public readonly statusCode?: number;
  public readonly retryAfterMs?: number;
  public readonly retryable: boolean;

  constructor(params: {
    kind: ProviderErrorKind;
    message: string;
    statusCode?: number;
    retryAfterMs?: number;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = 'ProviderError';
    this.kind = params.kind;
    this.statusCode = params.statusCode;
    this.retryAfterMs = params.retryAfterMs;
    this.retryable =
      params.retryable ??
      (params.kind === 'rate_limit' ||
        params.kind === 'timeout' ||
        params.kind === 'network' ||
        params.kind === 'server_error');
  }
}

export interface LLMCallParams {
  apiKey: string;
  model: string;
  systemPrompt?: string;
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface LLMCallResult {
  text: string;
  provider: ProviderName;
  model: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface LLMProvider {
  readonly name: ProviderName;
  complete(params: LLMCallParams): Promise<LLMCallResult>;
}

export function parseRetryAfterMs(header: string | null | undefined): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const diff = dateMs - Date.now();
    return diff > 0 ? diff : 0;
  }
  return undefined;
}

export function classifyHttpStatus(
  status: number,
  bodySnippet: string,
  retryAfterHeader?: string | null
): ProviderError {
  if (status === 401 || status === 403) {
    return new ProviderError({
      kind: 'auth',
      statusCode: status,
      message: `Provider rejected credentials (HTTP ${status})`,
      retryable: false,
    });
  }
  if (status === 429) {
    return new ProviderError({
      kind: 'rate_limit',
      statusCode: status,
      message: `Provider rate limit reached (HTTP 429)`,
      retryAfterMs: parseRetryAfterMs(retryAfterHeader),
      retryable: true,
    });
  }
  if (status >= 500) {
    return new ProviderError({
      kind: 'server_error',
      statusCode: status,
      message: `Provider server error (HTTP ${status})`,
      retryable: true,
    });
  }
  return new ProviderError({
    kind: 'bad_request',
    statusCode: status,
    message: `Provider request failed (HTTP ${status}): ${bodySnippet.slice(0, 200)}`,
    retryable: false,
  });
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export async function readBodyWithLimit(
  response: Response,
  maxBytes: number
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new ProviderError({
        kind: 'malformed_response',
        message: 'Response exceeded maximum allowed size',
        retryable: false,
      });
    }
    return text;
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ProviderError({
        kind: 'malformed_response',
        message: 'Response exceeded maximum allowed size',
        retryable: false,
      });
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
