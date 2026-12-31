import { getEnv } from '../../config/env.js';
import { ProviderError, type LLMCallParams, type LLMCallResult, type LLMProvider } from './types.js';

/**
 * Feature-flagged OpenRouter stub.
 * Remains disabled unless OPENROUTER_ENABLED=true; never silently substitutes another provider.
 */
export class OpenRouterStubAdapter implements LLMProvider {
  public readonly name = 'openrouter' as const;

  async complete(_params: LLMCallParams): Promise<LLMCallResult> {
    if (!getEnv().OPENROUTER_ENABLED) {
      throw new ProviderError({
        kind: 'disabled',
        message: 'OpenRouter provider is disabled by feature flag (OPENROUTER_ENABLED=false)',
        retryable: false,
      });
    }
    throw new ProviderError({
      kind: 'disabled',
      message: 'OpenRouter adapter is not configured in this build',
      retryable: false,
    });
  }
}
