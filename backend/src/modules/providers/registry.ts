import type { ProviderName } from '../../types/enums.js';
import { GeminiAdapter } from './gemini.adapter.js';
import { GroqAdapter } from './groq.adapter.js';
import { OpenRouterStubAdapter } from './openrouter.adapter.js';
import type { LLMProvider } from './types.js';

const defaultProviders: Record<ProviderName, LLMProvider> = {
  gemini: new GeminiAdapter(),
  groq: new GroqAdapter(),
  openrouter: new OpenRouterStubAdapter(),
};

const overrides = new Map<ProviderName, LLMProvider>();

export function getProviderAdapter(name: ProviderName): LLMProvider {
  return overrides.get(name) ?? defaultProviders[name];
}

export function setProviderOverrideForTests(
  name: ProviderName,
  provider: LLMProvider | null
): void {
  if (provider === null) {
    overrides.delete(name);
  } else {
    overrides.set(name, provider);
  }
}

export function clearProviderOverrides(): void {
  overrides.clear();
}
