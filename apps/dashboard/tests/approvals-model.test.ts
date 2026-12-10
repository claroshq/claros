import { describe, expect, it } from "vitest";
import { describeFailure, groupFailures, llmBackoffNotice, nextSelection, parseView, sharedFlowId, liveInflight, INFLIGHT_TTL_MS } from "../src/approvals-model.js";

describe("nextSelection", () => {
  it("moves to the next row down", () => {
    expect(nextSelection(["a", "b", "c"], "b")).toBe("c");
  });
  it("moves up from the last row", () => {
    expect(nextSelection(["a", "b", "c"], "c")).toBe("b");
  });
  it("returns null when the last draft leaves", () => {
    expect(nextSelection(["a"], "a")).toBeNull();
  });
  it("falls back to the first row for an unknown id", () => {
    expect(nextSelection(["a", "b"], "x")).toBe("a");
    expect(nextSelection([], "x")).toBeNull();
  });
});

describe("parseView", () => {
  it("defaults to review", () => {
    expect(parseView(null)).toBe("review");
    expect(parseView("nonsense")).toBe("review");
  });
  it("accepts the other views", () => {
    expect(parseView("approved")).toBe("approved");
    expect(parseView("attention")).toBe("attention");
  });
});

describe("sharedFlowId", () => {
  it("returns the flow when every draft shares it", () => {
    expect(sharedFlowId(["f", "f"])).toBe("f");
  });
  it("returns null for mixed flows or no drafts", () => {
    expect(sharedFlowId(["f", "g"])).toBeNull();
    expect(sharedFlowId([])).toBeNull();
  });
});

describe("describeFailure", () => {
  it("reads a generation failure and makes it retryable", () => {
    const f = describeFailure({ brain_reasoning: "generation_failed: No draft after 4 attempts. Last error: draft: LLM provider returned 429: rate limited", status_reason: null });
    expect(f.stage).toBe("drafting");
    expect(f.retryable).toBe(true);
    expect(f.reason).toBe("No draft after 4 attempts. Last error: draft: LLM provider returned 429: rate limited");
    expect(f.hint).toMatch(/rate-limited/);
    expect(f.fix?.to).toBe("/settings/llm");
  });
  it("never shows the AI's reason for writing as a failure reason", () => {
    const f = describeFailure({ brain_reasoning: "Umut is a long-tenure free user who has been active recently.", status_reason: null });
    expect(f.reason).toBe("Sending stopped after repeated retries. No reason was recorded at the time.");
    expect(f.retryable).toBe(false);
  });
  it("reads a provider refusal from status_reason", () => {
    const f = describeFailure({ brain_reasoning: "choose: nurture", status_reason: "provider_error: 422 invalid recipient" });
    expect(f.stage).toBe("sending");
    expect(f.reason).toBe("The email provider refused the message: 422 invalid recipient");
    expect(f.retryable).toBe(false);
  });
  it("reads a stalled send", () => {
    const f = describeFailure({ brain_reasoning: null, status_reason: "send_stuck: the transport never confirmed the send after 4 attempts" });
    expect(f.reason).toBe("Sending stalled: the transport never confirmed the send after 4 attempts.");
  });
  it("shows the check that blocked a draft", () => {
    const f = describeFailure({ brain_reasoning: "link https://x.test is not allowed", status_reason: "link_not_allowed" });
    expect(f.stage).toBe("drafting");
    expect(f.reason).toBe("link https://x.test is not allowed");
    expect(f.retryable).toBe(false);
  });
  it("puts an unusable AI answer in plain words and keeps the error as detail", () => {
    const error = "No draft after 4 attempts. Last error: choose: LLM returned invalid JSON: Looking at 503 things";
    const f = describeFailure({ brain_reasoning: `generation_failed: ${error}` });
    expect(f.reason).toBe("The AI answered in the wrong format, so no email was written.");
    expect(f.detail).toBe(error);
    expect(f.retryable).toBe(true);
  });
  it("points a key error at the LLM settings", () => {
    expect(describeFailure({ brain_reasoning: "generation_failed: decide: LLM provider returned 401: invalid x-api-key" }).hint).toMatch(/API key/);
  });
});

describe("groupFailures", () => {
  it("groups by stage and reason, largest first", () => {
    const stuck = { brain_reasoning: "generation_failed: No draft after 4 attempts.", status_reason: null };
    const refused = { brain_reasoning: null, status_reason: "provider_error: bounced" };
    const groups = groupFailures([refused, stuck, { ...stuck }, { ...stuck }]);
    expect(groups.map((g) => g.items.length)).toEqual([3, 1]);
    expect(groups[0]!.info.retryable).toBe(true);
    expect(groups[1]!.info.stage).toBe("sending");
  });
});

describe("llmBackoffNotice", () => {
  it("counts waiting drafts and takes the latest pause", () => {
    const n = llmBackoffNotice([
      "llm_backoff: until 2026-11-29T10:05:00.000Z; decide: LLM provider returned 429: slow down",
      "llm_budget",
      null,
      "llm_backoff: until 2026-11-29T10:15:00.000Z; draft: LLM provider returned 503; overloaded",
    ]);
    expect(n?.count).toBe(2);
    expect(n?.until.toISOString()).toBe("2026-11-29T10:15:00.000Z");
    expect(n?.error).toBe("draft: LLM provider returned 503; overloaded");
  });
  it("is null when nothing waits on a pause", () => {
    expect(llmBackoffNotice(["llm_budget", null, "last_error: x"])).toBeNull();
  });
});

describe("liveInflight", () => {
  it("keeps entries inside the window and drops stale or malformed ones", () => {
    const now = 1_000_000;
    const raw = [
      { id: "a", at: now - 1000 },
      { id: "b", at: now - INFLIGHT_TTL_MS },
      { id: "c", at: now + 5000 },
      { id: 3, at: now },
      null,
      "x",
    ];
    expect(liveInflight(raw, now).map((e) => e.id)).toEqual(["a"]);
    expect(liveInflight(null, now)).toEqual([]);
    expect(liveInflight({ id: "a" }, now)).toEqual([]);
  });
});
