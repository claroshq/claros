import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmProviderError, OpenAICompatibleProvider, parseRetryAfter } from "../src/providers/openai-compatible.js";

const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200 });

function mockFetch(...responses: Response[]) {
  const fn = vi.fn(async () => responses.shift() ?? ok());
  vi.stubGlobal("fetch", fn);
  return fn;
}

const sentBody = (fn: ReturnType<typeof mockFetch>, i: number) =>
  JSON.parse((fn.mock.calls[i] as unknown as [string, RequestInit])[1].body as string);

const opts = { messages: [{ role: "user" as const, content: "hi" }], response_format: { type: "json_object" as const } };

afterEach(() => vi.unstubAllGlobals());

describe("OpenAICompatibleProvider response_format", () => {
  it("sends json_object to OpenAI-style endpoints", async () => {
    const fn = mockFetch(ok());
    await new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://api.openai.com/v1", model: "m" }).complete(opts);
    expect(sentBody(fn, 0).response_format).toEqual({ type: "json_object" });
  });

  const withSchema = { ...opts, json_schema: { name: "x", schema: { type: "object" } } };
  const strict = { type: "json_schema", json_schema: { name: "x", strict: true, schema: { type: "object" } } };

  it("sends a strict JSON schema to Anthropic", async () => {
    const fn = mockFetch(ok());
    await new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://api.anthropic.com/v1", model: "m" }).complete(withSchema);
    expect(sentBody(fn, 0).response_format).toEqual(strict);
    expect(sentBody(fn, 0)).not.toHaveProperty("json_schema");
  });

  it("falls back from json_object to the schema, then to no format", async () => {
    const rejected = () => new Response("response_format is not supported", { status: 400 });
    const fn = mockFetch(rejected(), rejected(), ok());
    await new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://proxy.example/v1", model: "m" }).complete(withSchema);
    expect(sentBody(fn, 0).response_format).toEqual({ type: "json_object" });
    expect(sentBody(fn, 1).response_format).toEqual(strict);
    expect(sentBody(fn, 2)).not.toHaveProperty("response_format");
  });

  it("sends no response_format to Anthropic without a schema", async () => {
    const fn = mockFetch(ok());
    await new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://api.anthropic.com/v1/", model: "m" }).complete(opts);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sentBody(fn, 0)).not.toHaveProperty("response_format");
  });

  it("retries once without response_format when an endpoint rejects it", async () => {
    const rejected = new Response(
      JSON.stringify({ error: { message: "response_format.type: Input should be 'json_schema'" } }),
      { status: 400 },
    );
    const fn = mockFetch(rejected, ok());
    const r = await new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://proxy.example/v1", model: "m" }).complete(opts);
    expect(r.content).toBe("{}");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(sentBody(fn, 0).response_format).toEqual({ type: "json_object" });
    expect(sentBody(fn, 1)).not.toHaveProperty("response_format");
  });

  it("still throws other 400s without retrying", async () => {
    const fn = mockFetch(new Response("bad model", { status: 400 }));
    await expect(
      new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://api.openai.com/v1", model: "m" }).complete(opts),
    ).rejects.toThrow(/400/);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("OpenAICompatibleProvider Retry-After", () => {
  const provider = () => new OpenAICompatibleProvider({ apiKey: "k", baseUrl: "https://api.openai.com/v1", model: "m" });
  const limited = (retryAfter: string) => new Response("rate limited", { status: 429, headers: { "retry-after": retryAfter } });

  it("ends the call at once when the provider asks to wait longer than a call holds", async () => {
    const fn = mockFetch(limited("30"));
    const err = await provider().complete(opts).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmProviderError);
    expect((err as LlmProviderError).statusCode).toBe(429);
    expect((err as LlmProviderError).retryAfterMs).toBe(30_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits out a short Retry-After and tries again", async () => {
    const fn = mockFetch(limited("0"), ok());
    const r = await provider().complete(opts);
    expect(r.content).toBe("{}");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("reads delta-seconds and HTTP dates", () => {
    const now = Date.parse("2026-11-29T10:00:00Z");
    expect(parseRetryAfter("12", now)).toBe(12_000);
    expect(parseRetryAfter("Sun, 29 Nov 2026 10:01:00 GMT", now)).toBe(60_000);
    expect(parseRetryAfter("Sun, 29 Nov 2026 09:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter(null, now)).toBeUndefined();
    expect(parseRetryAfter("soon", now)).toBeUndefined();
  });
});
