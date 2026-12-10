/**
 * Pure helpers of the Approvals screen, kept out of the page so they can be
 * tested without a DOM.
 */

/**
 * The row to show after the row `id` leaves the queue: the next one down,
 * or the one above when it was the last. Null when nothing is left.
 * Reviewing works top to bottom, so a decision moves forward, never back to
 * the top of the queue.
 */
export function nextSelection(ids: readonly string[], id: string): string | null {
  const index = ids.indexOf(id);
  if (index === -1) return ids[0] ?? null;
  return ids[index + 1] ?? ids[index - 1] ?? null;
}

/** The three views of the screen, kept in the URL (?view=). */
export type ApprovalsView = "review" | "approved" | "attention";

export function parseView(value: string | null): ApprovalsView {
  return value === "approved" || value === "attention" ? value : "review";
}

/**
 * The flow name shared by every loaded draft, or null when they come from
 * more than one flow. When one flow fills the queue, its name moves to the
 * queue header instead of repeating on every row.
 */
export function sharedFlowId(flowIds: readonly string[]): string | null {
  if (flowIds.length === 0) return null;
  const first = flowIds[0]!;
  return flowIds.every((f) => f === first) ? first : null;
}

/** Where a failed message stopped. */
export type FailureStage = "drafting" | "sending";

/** What the Needs attention list says about one failed message. */
export interface FailureInfo {
  stage: FailureStage;
  /** The recorded reason, in the words the worker wrote it. */
  reason: string;
  /** The technical error behind a reason put in plain words. */
  detail?: string;
  /** What to do about it. */
  hint: string;
  /** A settings page that fixes the usual cause, when there is one. */
  fix?: { label: string; to: string };
  /** Retry re-runs content generation (POST /v1/messages/:id/retry). */
  retryable: boolean;
}

const LLM_SETTINGS = { label: "LLM settings", to: "/settings/llm" };
const TRANSPORT_SETTINGS = { label: "Transport settings", to: "/settings/transport" };

/** The LLM answered, but not with the JSON the step needs. */
const WRONG_FORMAT = /LLM returned invalid JSON|LLM output invalid|(Decide output|Draft|Assess output) validation failed/;

/** Advice for a generation failure, read from the LLM error it recorded. */
function draftingHint(reason: string): Pick<FailureInfo, "hint" | "fix"> {
  if (/\b429\b|rate.?limit/i.test(reason)) {
    return { hint: "The LLM provider rate-limited these calls. Retry once the limit resets.", fix: LLM_SETTINGS };
  }
  if (/\b40[13]\b|api key|unauthori[sz]ed|ENCRYPTION_KEY|decrypt/i.test(reason)) {
    return { hint: "The LLM provider rejected the credentials. Fix the API key, then retry.", fix: LLM_SETTINGS };
  }
  if (/\b404\b|unknown model|model[^.]*not (found|exist)/i.test(reason)) {
    return { hint: "The LLM provider did not find the model. Check the model name, then retry.", fix: LLM_SETTINGS };
  }
  if (/no (active )?(llm|provider)|not configured/i.test(reason)) {
    return { hint: "No LLM provider is set up for this product. Add one, then retry.", fix: LLM_SETTINGS };
  }
  if (/\b5\d\d\b|overloaded|timed? ?out|network|fetch failed/i.test(reason)) {
    return { hint: "The LLM provider had a temporary outage. Retry." };
  }
  if (/not recorded|No error was recorded/i.test(reason)) {
    return { hint: "Retry. If an attempt fails again, its error is recorded here.", fix: LLM_SETTINGS };
  }
  return { hint: "Fix the cause, then retry. Dismiss the ones you do not want sent." };
}

/**
 * Why a failed message stopped and what to do, from the reason the worker
 * recorded. A generation failure carries 'generation_failed: ...' in
 * brain_reasoning; every other failure names its cause in status_reason.
 * brain_reasoning is otherwise the AI's reason for writing, never a failure
 * reason, so it is shown only for a check that blocked the draft.
 */
export function describeFailure(m: { brain_reasoning: string | null; status_reason?: string | null }): FailureInfo {
  const reasoning = m.brain_reasoning ?? "";
  if (reasoning.startsWith("generation_failed:")) {
    const reason = reasoning.slice("generation_failed:".length).trim() || "Content generation failed.";
    if (WRONG_FORMAT.test(reason)) {
      return {
        stage: "drafting",
        reason: "The AI answered in the wrong format, so no email was written.",
        detail: reason,
        hint: "This is not a problem with the contact. Retry. If it keeps failing, try another model.",
        fix: LLM_SETTINGS,
        retryable: true,
      };
    }
    return { stage: "drafting", reason, retryable: true, ...draftingHint(reason) };
  }
  const status = m.status_reason ?? "";
  const after = (prefix: string) => status.slice(prefix.length).trim();
  if (status.startsWith("provider_error:")) {
    return {
      stage: "sending",
      reason: `The email provider refused the message: ${after("provider_error:")}`,
      hint: "A refused send is not retried. Fix the transport or the address, then dismiss it.",
      fix: TRANSPORT_SETTINGS,
      retryable: false,
    };
  }
  if (status.startsWith("send_stuck:")) {
    return {
      stage: "sending",
      reason: `Sending stalled: ${after("send_stuck:")}.`,
      hint: "Check the transport and the Health page. Dismiss it once the cause is clear.",
      fix: TRANSPORT_SETTINGS,
      retryable: false,
    };
  }
  if (status === "transport_policy") {
    return {
      stage: "sending",
      reason: "Routed to Cloudflare Email Service, which sends transactional mail only.",
      hint: "Route this topic to another transport, then dismiss it.",
      fix: TRANSPORT_SETTINGS,
      retryable: false,
    };
  }
  if (status === "link_not_allowed" || status === "text_rule_forbidden") {
    return {
      stage: "drafting",
      reason: reasoning || (status === "link_not_allowed" ? "The draft linked to a page that is not allowed." : "The draft broke a text rule."),
      hint: "A check blocked the draft. Adjust the flow's allowed links or the text rules, then dismiss it.",
      retryable: false,
    };
  }
  if (status) {
    return { stage: "sending", reason: status, hint: "Dismiss it once the cause is clear.", retryable: false };
  }
  return {
    stage: "sending",
    reason: "Sending stopped after repeated retries. No reason was recorded at the time.",
    hint: "Dismiss it. If sends keep failing, check the transport and the Health page.",
    fix: TRANSPORT_SETTINGS,
    retryable: false,
  };
}

/** Failed messages that share a stage and reason, so one fix and one action covers them all. */
export interface FailureGroup<T> {
  key: string;
  info: FailureInfo;
  items: T[];
}

/** Group failed messages by stage and reason, largest group first (ties keep first-seen order). */
export function groupFailures<T extends { brain_reasoning: string | null; status_reason?: string | null }>(
  items: readonly T[],
): FailureGroup<T>[] {
  const groups = new Map<string, FailureGroup<T>>();
  for (const m of items) {
    const info = describeFailure(m);
    const key = `${info.stage}\u0000${info.reason}`;
    const g = groups.get(key);
    if (g) g.items.push(m);
    else groups.set(key, { key, info, items: [m] });
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length);
}

/** Drafts waiting because the product's LLM work is paused (status_reason 'llm_backoff: until <time>; <error>'). */
export interface LlmBackoffNotice {
  count: number;
  /** When drafting resumes: the latest pause end among them. */
  until: Date;
  /** The provider error that started the latest pause. */
  error: string;
}

/** Read the pause from waiting messages' status_reason; null when none is waiting on it. */
export function llmBackoffNotice(reasons: readonly (string | null | undefined)[]): LlmBackoffNotice | null {
  let notice: LlmBackoffNotice | null = null;
  for (const reason of reasons) {
    const m = /^llm_backoff: until (\S+?); (.*)$/s.exec(reason ?? "");
    if (!m) continue;
    const until = new Date(m[1]!);
    if (Number.isNaN(until.getTime())) continue;
    if (!notice) notice = { count: 0, until, error: m[2]! };
    notice.count++;
    if (until > notice.until) {
      notice.until = until;
      notice.error = m[2]!;
    }
  }
  return notice;
}

/**
 * A decision sent while the page was going away (reload, tab close). The
 * request outlives the page (keepalive), but the reloaded page can list the
 * queue before the server has applied it, so the draft would show again.
 * The page keeps these in sessionStorage and hides them for a short while.
 */
export interface InflightDecision {
  id: string;
  /** When it was sent, epoch ms. */
  at: number;
}

/** How long a decision sent on the way out stays hidden after a reload. */
export const INFLIGHT_TTL_MS = 15_000;

/** The entries still within the window, read from what sessionStorage held (anything else is dropped). */
export function liveInflight(raw: unknown, now: number, ttl = INFLIGHT_TTL_MS): InflightDecision[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is InflightDecision =>
      typeof e === "object" && e !== null && typeof (e as InflightDecision).id === "string" && typeof (e as InflightDecision).at === "number" &&
      now - (e as InflightDecision).at >= 0 && now - (e as InflightDecision).at < ttl,
  );
}
