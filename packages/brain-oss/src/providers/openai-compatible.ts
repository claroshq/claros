/**
 * OpenAI-compatible LLM provider implementation.
 *
 * Works with any endpoint that implements the /v1/chat/completions API shape:
 * OpenAI, Claude (Anthropic's OpenAI-compatible layer), Gemini (Google's
 * OpenAI-compat endpoint), Groq, Ollama, Azure OpenAI, vLLM, etc.
 *
 * JSON mode compatibility:
 *   The compile flow requests response_format: { type: "json_object" }.
 *   - OpenAI, Groq, Gemini (OpenAI-compat): honour this natively.
 *   - Claude (Anthropic): the compatibility layer rejects { type: "json_object" }
 *     and accepts only a strict json_schema, so an anthropic.com base URL gets
 *     the call's JSON schema, or no response_format when the call has none.
 *   - Any other endpoint that answers 400 about the format gets the same
 *     request with the JSON schema (when the call has one), then without.
 *   Every answer is read leniently and checked with Zod (complete-json.ts).
 *   - Ollama: model-dependent. Larger models typically comply; smaller ones
 *     may not. Same Zod safety net applies.
 *
 * Anthropic compatibility layer positioning:
 *   Anthropic states their OpenAI-compatible layer is "primarily intended to
 *   test and compare model capabilities, and is not considered a long-term or
 *   production-ready solution." Self-hosters choosing Claude should be aware.
 *   The layer is functional and the compile flow works through it, but it is
 *   not Anthropic's recommended production path.
 *
 * Uses Node's native fetch (available since Node 18 LTS). No external HTTP library.
 *
 * Retry policy: exponential backoff on 429 (rate limit) and 5xx (server errors).
 * Non-retryable errors (400, 401, 403, 404) throw immediately.
 */
import type {
  LlmProvider,
  LlmProviderConfig,
  CompletionOptions,
  CompletionResult,
} from "./types.js";

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------

export class LlmProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number | null,
    public readonly retryable: boolean,
    /** How long the provider asked to wait (Retry-After on a 429 or 503), when it said. */
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "LlmProviderError";
  }
}

// ---------------------------------------------------------------------------
// Retry configuration
// ---------------------------------------------------------------------------

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;

/**
 * Longest Retry-After the provider waits out inside one call. A longer one
 * ends the call at once with retryAfterMs on the error, so the worker can
 * pause the product's LLM work for that long instead of holding a request.
 */
export const MAX_INLINE_RETRY_AFTER_MS = 10_000;

/** Retry-After as milliseconds: delta-seconds or an HTTP date; undefined when absent or unreadable. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

// ---------------------------------------------------------------------------
// Provider implementation
// ---------------------------------------------------------------------------

export class OpenAICompatibleProvider implements LlmProvider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(config: LlmProviderConfig) {
    this.apiKey = config.apiKey;
    // Ensure baseUrl does not have a trailing slash
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.model = config.model;
  }

  async complete(opts: CompletionOptions): Promise<CompletionResult> {
    const url = `${this.baseUrl}/chat/completions`;

    // The formats to try, strongest first; a 400 about the format moves to the next.
    const formats: Array<Record<string, unknown> | undefined> = [];
    if (opts.response_format) {
      if (!rejectsJsonObject(this.baseUrl)) formats.push(opts.response_format);
      if (opts.json_schema) {
        formats.push({
          type: "json_schema",
          json_schema: { name: opts.json_schema.name, strict: true, schema: opts.json_schema.schema },
        });
      }
    }
    formats.push(undefined);
    let format = 0;
    const body = () => ({
      model: this.model,
      messages: opts.messages,
      temperature: opts.temperature ?? 0,
      ...(opts.max_tokens !== undefined && { max_tokens: opts.max_tokens }),
      ...(formats[format] && { response_format: formats[format] }),
    });

    let lastError: LlmProviderError | null = null;

    let waitMs: number | undefined;
    /** Set when a Retry-After ends the call; the catch below must not retry it. */
    let stop = false;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        // The provider's Retry-After when it gave a short one, else exponential backoff: 1s, 2s, 4s.
        const delay = waitMs ?? BASE_DELAY_MS * Math.pow(2, attempt - 1);
        waitMs = undefined;
        await sleep(delay);
      }

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(this.apiKey && { Authorization: `Bearer ${this.apiKey}` }),
          },
          body: JSON.stringify(body()),
        });

        if (!response.ok) {
          const statusCode = response.status;
          const responseBody = await response.text().catch(() => "");
          const retryable = statusCode === 429 || statusCode >= 500;

          // An endpoint that refuses this format: ask again with the next one.
          if (statusCode === 400 && formats[format] && FORMAT_REJECTED.test(responseBody)) {
            format++;
            attempt--;
            continue;
          }

          const retryAfterMs = statusCode === 429 || statusCode === 503
            ? parseRetryAfter(response.headers.get("retry-after"))
            : undefined;
          lastError = new LlmProviderError(
            `LLM provider returned ${statusCode}: ${responseBody.slice(0, 500)}`,
            statusCode,
            retryable,
            retryAfterMs,
          );

          if (!retryable) {
            throw lastError;
          }
          if (retryAfterMs !== undefined) {
            // Asked to wait longer than a call should hold: stop here and pass the wait on.
            if (retryAfterMs > MAX_INLINE_RETRY_AFTER_MS || attempt === MAX_RETRIES) {
              stop = true;
              throw lastError;
            }
            waitMs = retryAfterMs;
          }
          continue;
        }

        const json = await response.json() as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
        };

        const content = json.choices?.[0]?.message?.content;
        if (typeof content !== "string") {
          throw new LlmProviderError(
            "LLM provider response missing choices[0].message.content",
            null,
            false,
          );
        }

        return {
          content,
          usage: json.usage,
        };
      } catch (err) {
        if (err instanceof LlmProviderError) {
          if (!err.retryable || stop) throw err;
          lastError = err;
          continue;
        }
        // Network error (ECONNREFUSED, timeout, etc.) - retryable
        lastError = new LlmProviderError(
          `LLM provider network error: ${err instanceof Error ? err.message : String(err)}`,
          null,
          true,
        );
      }
    }

    // All retries exhausted
    throw lastError ?? new LlmProviderError("LLM provider failed after retries", null, true);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A 400 that is about the requested answer format. */
const FORMAT_REJECTED = /response_format|json_schema|json_object|output_config|output_format|structured output/i;

/** Anthropic's OpenAI-compatible layer accepts only json_schema, not json_object. */
function rejectsJsonObject(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname;
    return host === "anthropic.com" || host.endsWith(".anthropic.com");
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
