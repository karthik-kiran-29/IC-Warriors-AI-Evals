import { sha256Hex } from '../../utils/crypto.js';
import { getEnv } from '../../config/env.js';
import { ProviderError } from './types.js';

interface TpmEntry {
  timestamp: number;
  tokens: number;
}

class TpmGate {
  private readonly windows = new Map<string, TpmEntry[]>();

  private bucketKey(provider: string, model: string): string {
    return `${provider}:${model}`;
  }

  private prune(key: string, windowMs: number): TpmEntry[] {
    const cutoff = Date.now() - windowMs;
    const entries = (this.windows.get(key) ?? []).filter((e) => e.timestamp > cutoff);
    this.windows.set(key, entries);
    return entries;
  }

  usedTokens(provider: string, model: string, windowMs = getEnv().TPM_WINDOW_MS): number {
    const entries = this.prune(this.bucketKey(provider, model), windowMs);
    return entries.reduce((sum, e) => sum + e.tokens, 0);
  }

  canConsume(
    provider: string,
    model: string,
    estimatedTokens: number,
    budget = getEnv().TPM_BUDGET,
    windowMs = getEnv().TPM_WINDOW_MS
  ): boolean {
    return this.usedTokens(provider, model, windowMs) + estimatedTokens <= budget;
  }

  record(provider: string, model: string, tokens: number): void {
    const key = this.bucketKey(provider, model);
    const entries = this.prune(key, getEnv().TPM_WINDOW_MS);
    entries.push({ timestamp: Date.now(), tokens: Math.max(0, tokens) });
    this.windows.set(key, entries);
  }

  clear(): void {
    this.windows.clear();
  }
}

interface BreakerState {
  openedAt: number;
  cooldownMs: number;
  consecutiveRateLimits: number;
}

class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, BreakerState>();

  private key(apiKey: string, model: string): string {
    // Store only a hash of the key, never the secret itself
    return `${sha256Hex(apiKey)}:${model}`;
  }

  isOpen(apiKey: string, model: string): boolean {
    const state = this.breakers.get(this.key(apiKey, model));
    if (!state) return false;
    if (Date.now() - state.openedAt >= state.cooldownMs) {
      this.breakers.delete(this.key(apiKey, model));
      return false;
    }
    return true;
  }

  open(apiKey: string, model: string, cooldownMs = 60000): void {
    const k = this.key(apiKey, model);
    const prev = this.breakers.get(k);
    this.breakers.set(k, {
      openedAt: Date.now(),
      cooldownMs,
      consecutiveRateLimits: (prev?.consecutiveRateLimits ?? 0) + 1,
    });
  }

  recordRateLimit(apiKey: string, model: string, threshold = 3, cooldownMs = 60000): boolean {
    const k = this.key(apiKey, model);
    const prev = this.breakers.get(k);
    const count = (prev?.consecutiveRateLimits ?? 0) + 1;
    if (count >= threshold) {
      this.breakers.set(k, {
        openedAt: Date.now(),
        cooldownMs,
        consecutiveRateLimits: count,
      });
      return true;
    }
    this.breakers.set(k, {
      openedAt: 0,
      cooldownMs: 0,
      consecutiveRateLimits: count,
    });
    return false;
  }

  recordSuccess(apiKey: string, model: string): void {
    this.breakers.delete(this.key(apiKey, model));
  }

  clear(): void {
    this.breakers.clear();
  }
}

export const tpmGate = new TpmGate();
export const circuitBreakers = new CircuitBreakerRegistry();

export function computeBackoffMs(params: {
  attempt: number;
  baseBackoffMs: number;
  jitterCapMs: number;
  retryAfterMs?: number;
  randomFn?: () => number;
}): number {
  if (params.retryAfterMs !== undefined && params.retryAfterMs >= 0) {
    return params.retryAfterMs;
  }
  const exp = params.baseBackoffMs * Math.pow(2, params.attempt);
  const rand = (params.randomFn ?? Math.random)();
  const jitter = Math.floor(rand * Math.max(0, params.jitterCapMs));
  return exp + jitter;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withProviderRetry<T>(params: {
  apiKey: string;
  model: string;
  maxRetries?: number;
  baseBackoffMs?: number;
  jitterCapMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  execute: () => Promise<T>;
}): Promise<T> {
  const env = getEnv();
  const maxRetries = params.maxRetries ?? env.MAX_RETRIES;
  const baseBackoffMs = params.baseBackoffMs ?? env.BASE_BACKOFF_MS;
  const jitterCapMs = params.jitterCapMs ?? env.JITTER_CAP_MS;
  const doSleep = params.sleepFn ?? sleep;

  if (circuitBreakers.isOpen(params.apiKey, params.model)) {
    throw new ProviderError({
      kind: 'rate_limit',
      statusCode: 429,
      message: 'Circuit breaker is open for this credential and model',
      retryable: false,
    });
  }

  let attempt = 0;
  while (true) {
    try {
      const result = await params.execute();
      circuitBreakers.recordSuccess(params.apiKey, params.model);
      return result;
    } catch (err) {
      if (!(err instanceof ProviderError)) {
        throw err;
      }
      // Never retry 401/403 credentials
      if (err.kind === 'auth') {
        throw err;
      }
      if (!err.retryable || attempt >= maxRetries) {
        if (err.kind === 'rate_limit') {
          circuitBreakers.open(params.apiKey, params.model);
        }
        throw err;
      }
      if (err.kind === 'rate_limit') {
        circuitBreakers.recordRateLimit(params.apiKey, params.model);
      }
      const delay = computeBackoffMs({
        attempt,
        baseBackoffMs,
        jitterCapMs,
        retryAfterMs: err.retryAfterMs,
      });
      attempt += 1;
      await doSleep(delay);
    }
  }
}
