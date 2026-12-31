import { getEnv } from '../../config/env.js';
import {
  classifyHttpStatus,
  ProviderError,
  readBodyWithLimit,
  type LLMCallParams,
  type LLMCallResult,
  type LLMProvider,
} from './types.js';

export class GeminiAdapter implements LLMProvider {
  public readonly name = 'gemini' as const;

  async complete(params: LLMCallParams): Promise<LLMCallResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);
    const onExternalAbort = () => controller.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        params.model
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

      const contents = params.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const payload: Record<string, unknown> = { contents };
      if (params.systemPrompt) {
        payload.systemInstruction = {
          parts: [{ text: params.systemPrompt }],
        };
      }
      if (params.temperature !== undefined || params.maxTokens !== undefined) {
        payload.generationConfig = {
          ...(params.temperature !== undefined
            ? { temperature: params.temperature }
            : {}),
          ...(params.maxTokens !== undefined
            ? { maxOutputTokens: params.maxTokens }
            : {}),
        };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new ProviderError({
          kind: 'malformed_response',
          message: 'Gemini returned invalid JSON',
          retryable: false,
        });
      }

      const text =
        parsed.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('') ?? '';

      if (!text) {
        throw new ProviderError({
          kind: 'malformed_response',
          message: 'Gemini returned an empty response',
          retryable: false,
        });
      }

      return {
        text,
        provider: 'gemini',
        model: params.model,
        usage: {
          promptTokens: parsed.usageMetadata?.promptTokenCount,
          completionTokens: parsed.usageMetadata?.candidatesTokenCount,
          totalTokens: parsed.usageMetadata?.totalTokenCount,
        },
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError({
          kind: 'timeout',
          message: `Gemini request timed out after ${params.timeoutMs}ms`,
          retryable: true,
        });
      }
      throw new ProviderError({
        kind: 'network',
        message: err instanceof Error ? err.message : 'Gemini network error',
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
