import { getEnv } from '../../config/env.js';
import {
  classifyHttpStatus,
  ProviderError,
  readBodyWithLimit,
  type LLMCallParams,
  type LLMCallResult,
  type LLMProvider,
} from './types.js';

export class GroqAdapter implements LLMProvider {
  public readonly name = 'groq' as const;

  async complete(params: LLMCallParams): Promise<LLMCallResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);
    const onExternalAbort = () => controller.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const messages: Array<{ role: string; content: string }> = [];
      if (params.systemPrompt) {
        messages.push({ role: 'system', content: params.systemPrompt });
      }
      for (const m of params.messages) {
        messages.push({ role: m.role, content: m.content });
      }

      const payload: Record<string, unknown> = {
        model: params.model,
        messages,
        temperature: params.temperature ?? 0,
      };
      if (params.jsonMode) {
        payload.response_format = { type: 'json_object' };
      }
      if (params.maxTokens !== undefined) {
        payload.max_tokens = params.maxTokens;
      }

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const body = await readBodyWithLimit(response, getEnv().MAX_RESPONSE_BYTES);
      if (!response.ok) {
        throw classifyHttpStatus(
          response.status,
          body,
          response.headers.get('retry-after')
        );
      }

      let parsed: {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
        };
      };
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new ProviderError({
          kind: 'malformed_response',
          message: 'Groq returned invalid JSON',
          retryable: false,
        });
      }

      const text = parsed.choices?.[0]?.message?.content ?? '';
      if (!text) {
        throw new ProviderError({
          kind: 'malformed_response',
          message: 'Groq returned an empty response',
          retryable: false,
        });
      }

      return {
        text,
        provider: 'groq',
        model: params.model,
        usage: {
          promptTokens: parsed.usage?.prompt_tokens,
          completionTokens: parsed.usage?.completion_tokens,
          totalTokens: parsed.usage?.total_tokens,
        },
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError({
          kind: 'timeout',
          message: `Groq request timed out after ${params.timeoutMs}ms`,
          retryable: true,
        });
      }
      throw new ProviderError({
        kind: 'network',
        message: err instanceof Error ? err.message : 'Groq network error',
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
