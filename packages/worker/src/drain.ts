/**
 * Drain worker - picks up approved messages and hands them to transport.
 *
 * Scheduled every drain_interval_minutes (default 15 min) via pg-boss cron.
 * Selects approved messages ordered by flow_class (critical first), then
 * priority DESC, then FIFO. Uses FOR UPDATE SKIP LOCKED for safe concurrency
 * across multiple drain workers.
 *
 * Processing order per message:
 *   1. Resolve transport adapter for the tenant.
 *      - If null (no transport configured): skip, message stays approved.
 *   2. Claim the message (status = 'sending') via CAS.
 *   3. Resolve tenant postal address (required for CAN-SPAM compliance).
 *      - If absent: revert to 'approved' and log operator error. Not a transport
 *        failure; no retry count consumed. No throttle budget consumed (check
 *        runs before the throttle gate).
 *   4. Verify UNSUBSCRIBE_SIGNING_KEY is configured.
 *      - If absent: revert to 'approved' and log operator error. Same treatment
 *        as a missing postal address - configuration fault, not transport fault.
 *        No retry count consumed, no throttle budget consumed.
 *   4b. Verify BASE_URL is usable in production (not localhost/loopback, https,
 *       parseable). If unusable: revert to 'approved' and log operator error.
 *       Same treatment as 3 and 4 - configuration fault, not transport fault.
 *       No retry consumed, no throttle budget consumed. This check is more
 *       critical than either of the above: a wrong BASE_URL is permanently
 *       baked into delivered email bodies and cannot be corrected. Outside
 *       production the check is suppressed (quickstart depends on localhost).
 *   5. Evaluate the throttle gate.
 *      - allow: hand to transport.
 *      - suppress: mark as 'suppressed' (terminal).
 *      - defer_frequency / defer_window: revert to 'approved' with scheduled_send_at.
 *   6. Write recipient_address = contact email (before send).
 *      The unsubscribe endpoint uses this column together with status = 'sent'
 *      to confirm delivery. Writing it before the send covers the crash window:
 *      if the process dies after the provider accepts the message but before
 *      the post-send DB write, the address is still present once reap recovers
 *      the row to 'sent'. The column is NOT a send confirmation by itself.
 *   7. Generate compliance headers and footer. Inject footer into bodies.
 *      The stored message row is NOT updated - the injected footer is ephemeral.
 *   8. On transport success: mark 'sent', record sent_at, write provider_message_id.
 *   9. On transport permanent failure: mark 'failed' immediately (not left for reap).
 *  10. On transport transient failure: message stays at 'sending' for reap to retry.
 *
 * Topics and transports (G8a, G26, D16, D18):
 *   - Topic gate, right after the suppression check (suppression always wins):
 *     a message whose topic the contact unsubscribed from (or never subscribed
 *     to when the topic's default_subscribed is false) is suppressed with
 *     status_reason 'topic_unsubscribed'. Transactional topics skip this gate.
 *   - Routing: messages with a transactional-kind topic use the product's
 *     transactional route, everything else the default route (see
 *     transport-resolver.ts).
 *   - Transport policy (hard guard, default deny): right before the send, a
 *     message routed to a `cloudflare` transport whose topic kind is not
 *     'transactional' is marked 'failed' with status_reason 'transport_policy'
 *     (no retry).
 *   - List-Unsubscribe (D18): omitted on transactional-topic messages; every
 *     other message carries it. The postal footer is always present.
 *   - daily_limit is per transport.
 *
 * NOTE: After task 14, the drain sends nothing in any real deployment. The
 * transport resolver returns null until Phase 4 builds real adapters (tasks
 * 26-32b). Messages that pass the throttle gate remain at 'approved' and are
 * re-evaluated each tick. "Drain implemented" means scheduling, batch
 * selection, throttle evaluation, and transport seam are wired - not
 * "email works."
 *
 * NOTE: On transient transport failure, message remains at 'sending'. Recovery
 * is handled by the reap worker (task 15), which finds messages stuck in
 * 'sending' for > REAP_STUCK_THRESHOLD_HOURS and either retries
 * (retry_count < MAX_RETRY_COUNT) or marks failed. On permanent transport
 * failure (sendResult.permanent = true), the drain marks the message failed
 * immediately without waiting for reap.
 *
 * Per-tenant fairness (Cloud-only, EDITIONS.md):
 *   Community is single-tenant, so the simple batch query suffices.
 *   The fetchDrainBatch strategy parameter allows Cloud to substitute a
 *   round-robin implementation without forking this file. Cloud passes a
 *   different FetchDrainBatch function at startup via apps/server wiring.
 */
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { storeFor } from "@claros/store";
import {
  evaluateThrottleGate,
  resolveThrottleConfig,
  wrapInShell,
  resolveMessageLayout,
  wrapInTextShell,
  buildShellComplianceHtml,
  buildShellComplianceText,
  type BrandSettings,
  type ThrottleGateInput,
  type ThrottleVerdict,
  routeForTopicKind,
  topicBlocks,
  transportPolicyAllows,
  carriesListUnsubscribe,
  tagHtmlLinks,
  tagTextLinks,
  resolveLinkTracking,
  stepPresentation,
  type LinkTracking,
} from "@claros/core";
import type { TenantTransportAdapter, TransportResolver } from "./transport.js";
import { exitMetAtSend } from "./exit-recheck.js";
import {
  buildComplianceOutput,
  checkBaseUrl,
  resolveBaseUrl,
  productLinkBaseUrl,
  resolveSigningKey,
} from "./compliance.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Db = NodePgDatabase<Record<string, never>>;

/** A candidate message selected from the drain batch query. */
export interface DrainCandidate {
  id: string;
  tenantId: string;
  contactId: string;
  flowId: string;
  flowStepOrder: number | null;
  subject: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
  retryCount: number | null;
  /** Topic of the message (copied from the flow at creation); null/absent = no topic. */
  topicId?: string | null;
  /** A reviewer sent it now (status_reason 'send_now'): the gate skips the frequency cap and the send window. */
  sendNow?: boolean;
}

/** Strategy for fetching a batch of drain candidates. */
export type FetchDrainBatch = (
  db: Db,
  now: Date,
  globalLimit: number,
  tenantIds: string[],
) => Promise<DrainCandidate[]>;

/** Stats returned by processdrainTick for observability. */
export interface DrainTickResult {
  candidatesFetched: number;
  skippedNoTransport: number;
  skippedNoEmail: number;
  /** Messages skipped because the tenant has no postal address configured. */
  skippedNoPostalAddress: number;
  /** Messages skipped because UNSUBSCRIBE_SIGNING_KEY is not set. */
  skippedNoSigningKey: number;
  /**
   * Messages skipped because BASE_URL is unusable in production (localhost,
   * non-https, or unparseable). Configuration fault, not transport fault.
   * No retry consumed. The wrong value would be permanently baked into the
   * unsubscribe link of every delivered email.
   */
  skippedBadBaseUrl: number;
  sent: number;
  suppressed: number;
  deferredFrequency: number;
  deferredWindow: number;
  /** Transient transport failures (message stays at 'sending' for reap). */
  transportErrors: number;
  /** Permanent transport failures (message immediately marked 'failed'). */
  permanentFailures: number;
  /** Messages suppressed because the contact is unsubscribed from their topic (also counted in suppressed). */
  topicUnsubscribed: number;
  /** Messages failed by the transport policy (non-transactional mail routed to a cloudflare transport). */
  transportPolicyFailures: number;
  /** Cancelled at send time because the flow's exit was met (exit-recheck.ts). */
  exitMet: number;
  /**
   * Products whose due messages were left unsent by a configuration fault
   * (one entry per product and fault): no usable transport, or no
   * UNSUBSCRIBE_SIGNING_KEY. The drain job records them as critical ops events.
   */
  configFaults: DrainConfigFault[];
}

/** A configuration fault that kept a product's approved messages from sending. */
export interface DrainConfigFault {
  tenantId: string;
  fault: "no_transport" | "no_signing_key";
}

// ---------------------------------------------------------------------------
// Default batch fetcher (Community: simple priority + FIFO)
// ---------------------------------------------------------------------------

/**
 * Fetches a batch of approved messages ready to send, atomically claiming them.
 *
 * Uses a CTE with FOR UPDATE SKIP LOCKED to:
 *   1. Select eligible messages without blocking on rows another worker holds
 *   2. Atomically set their status to 'sending' in the same statement
 *
 * This guarantees two concurrent drain workers get completely disjoint sets.
 * The claim (status = 'sending') happens inside the same SQL statement as
 * the lock, so no window exists between fetch and claim.
 *
 * Sort order (from spec S7, explicit encoding):
 *   1. flow_class: critical before nurture (a nurture flow with priority 100
 *      never jumps ahead of a critical flow with priority 1).
 *   2. flow priority DESC (within the same class).
 *   3. created_at ASC (FIFO within same class + priority).
 *
 * Messages are eligible when:
 *   - status = 'approved'
 *   - scheduled_send_at is null (never deferred) or <= now (defer period elapsed)
 */
export const fetchDrainBatchSimple: FetchDrainBatch = async (
  db: Db,
  now: Date,
  globalLimit: number,
  tenantIds: string[],
): Promise<DrainCandidate[]> => {
  if (tenantIds.length === 0) return [];

  // The claim (FOR UPDATE SKIP LOCKED + status = 'sending') is one statement
  // inside the Store; see WorkerDrainQueries.claimDrainBatch.
  return storeFor(db).workerDrain.claimDrainBatch({ now, limit: globalLimit, tenantIds });
};

// ---------------------------------------------------------------------------
// Drain tick processor
// ---------------------------------------------------------------------------

/**
 * Process a single drain tick. Called by the pg-boss handler.
 *
 * Transport resolution happens BEFORE any messages are claimed. If a tenant
 * has no transport configured, its messages are never touched - no claim,
 * no revert, zero writes. This means that today (before Phase 4), a drain
 * tick performs zero writes to lifecycle_messages.
 *
 * @param db - Drizzle database instance.
 * @param now - Current time (injected for testability).
 * @param resolveTransport - Resolves a TransportAdapter for a tenant.
 * @param fetchBatch - Strategy for selecting messages (default: simple priority+FIFO).
 * @param batchLimit - Max messages per tick (default from throttle config is per-tenant,
 *   but for Community single-tenant this is effectively global).
 * @param baseUrlOverride - Base URL override for tests. Production reads BASE_URL env.
 * @param signingKeyOverride - Signing key override for tests. Production reads UNSUBSCRIBE_SIGNING_KEY env.
 * @param isProductionOverride - Production flag override for tests. Production reads NODE_ENV env.
 *   When true, checkBaseUrl enforces the no-localhost / https-required rules even in test environments.
 *   When false, checkBaseUrl allows any URL. Defaults to NODE_ENV === 'production'.
 */
export async function processDrainTick(
  db: Db,
  now: Date,
  resolveTransport: TransportResolver,
  fetchBatch: FetchDrainBatch = fetchDrainBatchSimple,
  batchLimit: number = 50,
  baseUrlOverride?: string,
  signingKeyOverride?: string,
  isProductionOverride?: boolean,
): Promise<DrainTickResult> {
  const stats: DrainTickResult = {
    candidatesFetched: 0,
    skippedNoTransport: 0,
    skippedNoEmail: 0,
    skippedNoPostalAddress: 0,
    skippedNoSigningKey: 0,
    skippedBadBaseUrl: 0,
    sent: 0,
    suppressed: 0,
    deferredFrequency: 0,
    deferredWindow: 0,
    transportErrors: 0,
    permanentFailures: 0,
    topicUnsubscribed: 0,
    transportPolicyFailures: 0,
    exitMet: 0,
    configFaults: [],
  };
  const fault = (tenantId: string, kind: DrainConfigFault["fault"]) => {
    if (!stats.configFaults.some((f) => f.tenantId === tenantId && f.fault === kind)) {
      stats.configFaults.push({ tenantId, fault: kind });
    }
  };

  // Step 1: Find tenants that have approved messages ready to drain.
  // This is a cheap read-only query (no locks, no writes).
  const dueTenantIds = await storeFor(db).workerDrain.listTenantsWithDueMessages(now);

  if (dueTenantIds.length === 0) return stats;

  // Step 2: Resolve transport for each tenant. Only proceed with tenants
  // that have a configured adapter. This is the gate that ensures zero
  // writes when no transport exists (the normal state before Phase 4).
  const tenantsWithTransport = new Map<string, TenantTransportAdapter>();
  for (const dueTenantId of dueTenantIds) {
    const adapter = await resolveTransport(dueTenantId);
    if (adapter !== null) {
      tenantsWithTransport.set(dueTenantId, adapter);
    } else {
      stats.skippedNoTransport++;
      fault(dueTenantId, "no_transport");
    }
  }

  if (tenantsWithTransport.size === 0) return stats;

  // Step 3: Fetch and claim messages only for tenants with transport.
  // The batch query atomically sets status = 'sending' (FOR UPDATE SKIP LOCKED).
  const tenantIds = Array.from(tenantsWithTransport.keys());
  const candidates = await fetchBatch(db, now, batchLimit, tenantIds);
  stats.candidatesFetched = candidates.length;

  if (candidates.length === 0) return stats;

  // Step 3b: daily_limit is per transport. Limits and today's counts are
  // read once per transport per tick and the count is kept in memory, so the
  // limit holds across the whole batch. An adapter without transportInfo
  // (tests) is keyed by tenant and reads the tenant's active transport.
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dailyLimits = new Map<string, number | null>();
  const sentToday = new Map<string, number>();
  const routeCache = new Map<string, TenantTransportAdapter | null>();

  const baseUrl = resolveBaseUrl(baseUrlOverride);

  // Step 4: Process each claimed message.
  for (const candidate of candidates) {
    const defaultAdapter = tenantsWithTransport.get(candidate.tenantId)!;
    const routed = await routeMessage(db, candidate, defaultAdapter, resolveTransport, routeCache);
    const adapter = routed.adapter;
    if (adapter === null) {
      // The route has no usable transport (e.g. its credentials cannot be
      // decrypted): nothing is sent, the message waits for the next tick.
      await revertToApproved(db, candidate.id, now);
      stats.skippedNoTransport++;
      fault(candidate.tenantId, "no_transport");
      continue;
    }

    const info = adapter.transportInfo;
    const limitKey = info ? `t:${info.id}` : `tenant:${candidate.tenantId}`;
    if (!dailyLimits.has(limitKey)) {
      dailyLimits.set(
        limitKey,
        info ? info.dailyLimit : await storeFor(db).workerDrain.getTransportDailyLimit(candidate.tenantId),
      );
      sentToday.set(limitKey, await storeFor(db).workerDrain.countSentSince(candidate.tenantId, startOfDay, info?.id));
    }

    // Check daily limit before processing
    const dailyLimit = dailyLimits.get(limitKey) ?? null;
    const sentSoFar = sentToday.get(limitKey) ?? 0;
    if (dailyLimit !== null && sentSoFar >= dailyLimit) {
      // Revert to approved, will retry tomorrow
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      await storeFor(db).workerDrain.deferClaim(candidate.id, tomorrow, now);
      continue;
    }

    const result = await processOneMessage(
      db, candidate, now, adapter, baseUrl, signingKeyOverride, isProductionOverride, routed.topic,
    );
    switch (result) {
      case "no_email":
        stats.skippedNoEmail++;
        break;
      case "no_postal_address":
        stats.skippedNoPostalAddress++;
        break;
      case "no_signing_key":
        stats.skippedNoSigningKey++;
        fault(candidate.tenantId, "no_signing_key");
        break;
      case "bad_base_url":
        stats.skippedBadBaseUrl++;
        break;
      case "sent":
        stats.sent++;
        // Update the in-memory daily send counter so the next message in
        // this same tick sees the updated count and the limit is honoured
        // across the full batch, not just at the start of the tick.
        sentToday.set(limitKey, (sentToday.get(limitKey) ?? 0) + 1);
        break;
      case "suppressed":
        stats.suppressed++;
        break;
      case "topic_unsubscribed":
        stats.suppressed++;
        stats.topicUnsubscribed++;
        break;
      case "transport_policy":
        stats.transportPolicyFailures++;
        break;
      case "exit_met":
        stats.exitMet++;
        break;
      case "deferred_frequency":
        stats.deferredFrequency++;
        break;
      case "deferred_window":
        stats.deferredWindow++;
        break;
      case "transport_error":
        stats.transportErrors++;
        break;
      case "permanent_failure":
        stats.permanentFailures++;
        break;
    }
  }

  return stats;
}

// ---------------------------------------------------------------------------
// Per-message processing
// ---------------------------------------------------------------------------

export type MessageOutcome =
  | "no_email"
  | "no_postal_address"
  | "no_signing_key"
  | "bad_base_url"
  | "sent"
  | "suppressed"
  | "deferred_frequency"
  | "deferred_window"
  | "transport_error"
  | "permanent_failure"
  | "topic_unsubscribed"
  | "transport_policy"
  | "exit_met";

/** The message's topic as the drain needs it, or null when the message has none. */
export interface DrainTopic {
  id: string;
  kind: string;
  defaultSubscribed: boolean;
  /** The contact's explicit status, or null (topic default applies). */
  status: string | null;
}

/**
 * Read the message's topic (with the contact's status) and pick the adapter
 * for its route. A topic that no longer exists in the tenant counts as no
 * topic. Adapters are cached per tenant and route for the caller's tick.
 */
export async function routeMessage(
  db: Db,
  candidate: DrainCandidate,
  defaultAdapter: TenantTransportAdapter,
  resolveTransport: TransportResolver,
  cache?: Map<string, TenantTransportAdapter | null>,
): Promise<{ topic: DrainTopic | null; adapter: TenantTransportAdapter | null }> {
  let topic: DrainTopic | null = null;
  if (candidate.topicId) {
    const gate = await storeFor(db).workerDrain.getTopicGate({
      tenantId: candidate.tenantId,
      contactId: candidate.contactId,
      topicId: candidate.topicId,
    });
    if (gate) topic = { id: candidate.topicId, ...gate };
  }
  const route = routeForTopicKind(topic?.kind);
  if (route === "default") return { topic, adapter: defaultAdapter };
  const key = `${candidate.tenantId}:${route}`;
  if (cache?.has(key)) return { topic, adapter: cache.get(key)! };
  const adapter = await resolveTransport(candidate.tenantId, route);
  cache?.set(key, adapter);
  return { topic, adapter };
}

/**
 * Process one claimed message. `topic` is the message's topic when the
 * caller already read it (routeMessage): undefined means "read it here",
 * null means "the message has no topic".
 */
export async function processOneMessage(
  db: Db,
  candidate: DrainCandidate,
  now: Date,
  adapter: TenantTransportAdapter,
  baseUrl: string,
  signingKeyOverride?: string,
  isProductionOverride?: boolean,
  topic?: DrainTopic | null,
): Promise<MessageOutcome> {
  // Messages arrive here already at status = 'sending' (claimed by fetchBatch).
  // Transport is already resolved (per-tenant, before claiming).

  // Step 1: Fetch contact email. If no email, revert to approved.
  const contactRow = await storeFor(db).workerDrain.getContact(candidate.contactId);

  if (contactRow === null || !contactRow.email) {
    await revertToApproved(db, candidate.id, now);
    return "no_email";
  }

  const contactEmail = contactRow.email;
  const contactProps = contactRow.properties as Record<string, unknown> | null;
  const contactTimezone = (contactProps?.timezone as string) ?? null;

  // Step 2: Resolve tenant postal address and brand settings.
  // If postal address is absent, revert the message to 'approved' and surface
  // an operator error. This is NOT a transport failure - the message is not
  // broken, the tenant configuration is incomplete. No retry count consumed.
  const tenantSettings = await resolveTenantDrainSettings(db, candidate.tenantId);
  const postalAddress = tenantSettings?.postalAddress ?? null;
  if (!postalAddress) {
    console.error(
      `[drain] tenant ${candidate.tenantId} has no postal_address in settings. ` +
        `Message ${candidate.id} cannot be sent without a CAN-SPAM compliant postal address. ` +
        `Configure tenants.settings.postal_address to unblock sending.`,
    );
    await revertToApproved(db, candidate.id, now);
    return "no_postal_address";
  }

  // Step 3: Verify UNSUBSCRIBE_SIGNING_KEY is configured.
  // A missing key is a configuration fault, not a transport fault - treated
  // identically to a missing postal address: revert to 'approved', no retry
  // consumed, operator-facing log error. Nothing may send without a valid key.
  const signingKey = resolveSigningKey(signingKeyOverride);
  if (signingKey === null) {
    console.error(
      `[drain] UNSUBSCRIBE_SIGNING_KEY is not set. ` +
        `Message ${candidate.id} (tenant ${candidate.tenantId}) cannot be sent without a signing key for unsubscribe tokens. ` +
        `Set UNSUBSCRIBE_SIGNING_KEY to unblock sending.`,
    );
    await revertToApproved(db, candidate.id, now);
    return "no_signing_key";
  }

  // Step 3b: Verify BASE_URL is usable in production.
  //
  // A localhost/loopback, non-https, or unparseable BASE_URL is a configuration
  // fault more serious than either of the above: the wrong value would be
  // permanently baked into the List-Unsubscribe header and unsubscribe link
  // footer of every delivered email and cannot be corrected retroactively.
  //
  // Treatment is identical to the other two configuration faults: revert to
  // 'approved', no retry consumed, operator-facing log error. Nothing sends.
  //
  // Outside production (NODE_ENV !== 'production') the check is suppressed so
  // the self-host quickstart (http://localhost:3000) continues to work.
  // Links in a product's mail use its public host when it has one.
  const linkBaseUrl = productLinkBaseUrl(baseUrl, tenantSettings?.publicHost);
  const baseUrlFault = checkBaseUrl(linkBaseUrl, isProductionOverride);
  if (baseUrlFault !== null) {
    console.error(
      `[drain] BASE_URL is unusable in production: ${baseUrlFault} ` +
        `Message ${candidate.id} (tenant ${candidate.tenantId}) will not be sent. ` +
        `This is not a transport failure and no retry is consumed. Fix BASE_URL to unblock sending.`,
    );
    await revertToApproved(db, candidate.id, now);
    return "bad_base_url";
  }

  // Step 4: Gather throttle gate inputs and evaluate.
  // Configuration checks (postal address, signing key) run before this gate
  // so a misconfigured tenant does not consume any throttle budget on each tick.
  const gateInput = await buildThrottleGateInput(
    db,
    candidate,
    contactEmail,
    contactTimezone,
    now,
  );

  // Step 4b: Topic gate, after the suppression check (a suppressed address is
  // suppressed by the throttle gate below whatever its topic status).
  let messageTopic: DrainTopic | null = topic ?? null;
  if (topic === undefined && candidate.topicId) {
    const gate = await storeFor(db).workerDrain.getTopicGate({
      tenantId: candidate.tenantId,
      contactId: candidate.contactId,
      topicId: candidate.topicId,
    });
    messageTopic = gate ? { id: candidate.topicId, ...gate } : null;
  }
  if (!gateInput.isSuppressed && messageTopic !== null && topicBlocks(messageTopic)) {
    await storeFor(db).workerDrain.markSuppressed(candidate.id, now, "topic_unsubscribed");
    return "topic_unsubscribed";
  }

  // Step 4c: Send-time exit check (exit-recheck.ts). A draft can wait hours
  // or days for approval and the send window; if the flow's exit has been met
  // since (the user reactivated, the payment recovered, they upgraded), the
  // message is cancelled instead of sent.
  const exitPlan = (await storeFor(db).workerDrain.getFlowThrottleInfo(candidate.flowId))?.compiledPlan ?? null;
  if (await exitMetAtSend(db, { tenantId: candidate.tenantId, messageId: candidate.id, contactId: candidate.contactId, compiledPlan: exitPlan, now })) {
    await storeFor(db).workerDrain.markCancelled(candidate.id, now, "exit_met");
    return "exit_met";
  }

  const verdict = evaluateThrottleGate(gateInput);

  // Step 5: Act on verdict.
  switch (verdict.outcome) {
    case "suppress":
      // CAS: only write if the row is still at 'sending'. If reap concurrently
      // reverted it to 'approved' or 'failed', this update hits 0 rows and the
      // reap outcome wins (correct: reap ran first, drain was too slow).
      await storeFor(db).workerDrain.markSuppressed(candidate.id, now);
      return "suppressed";

    case "defer_frequency":
      // CAS: same guard as suppress. See comment above.
      await storeFor(db).workerDrain.deferClaim(candidate.id, verdict.retryAfter, now);
      return "deferred_frequency";

    case "defer_window":
      // CAS: same guard as suppress. See comment above.
      await storeFor(db).workerDrain.deferClaim(candidate.id, verdict.retryAfter, now);
      return "deferred_window";

    case "allow":
      break; // Fall through to transport
  }

  // Step 5b: Transport policy (D16, hard guard, default deny). Cloudflare
  // Email Service may only send transactional-topic mail. Permanent: no retry.
  const transportInfo = adapter.transportInfo;
  if (!transportPolicyAllows(transportInfo?.kind, messageTopic?.kind)) {
    console.error(
      `[drain] message ${candidate.id} (tenant ${candidate.tenantId}) is not transactional and was routed ` +
        `to a cloudflare transport (${transportInfo?.id}). Cloudflare Email Service is for transactional mail only. ` +
        `Marked failed (transport_policy). Route this mail to another transport.`,
    );
    await storeFor(db).workerDrain.markFailed(candidate.id, now, "transport_policy", messageEvent(candidate, "message.failed", { reason: "transport_policy" }));
    return "transport_policy";
  }

  // Step 6: Resolve sender info (the routed transport's, else the tenant's active transport).
  const senderInfo: SenderInfo = transportInfo
    ? { fromEmail: transportInfo.fromEmail, fromName: transportInfo.fromName }
    : { ...(await resolveSenderInfo(db, candidate.tenantId)) };
  // P5b: per-step persona. from_name replaces the display name only; the
  // address stays the transport's verified sender.
  const flowInfo = await storeFor(db).workerDrain.getFlowThrottleInfo(candidate.flowId);
  const presentation = stepPresentation(
    flowInfo?.compiledPlan ?? null,
    candidate.flowStepOrder,
    await storeFor(db).workerDrain.getMessageActionType({ tenantId: candidate.tenantId, messageId: candidate.id }),
  );
  if (presentation.fromName) senderInfo.fromName = presentation.fromName;
  const replyTo = presentation.replyTo ?? transportInfo?.replyTo ?? brandReplyTo(tenantSettings?.brand) ?? undefined;
  const listUnsubscribe = carriesListUnsubscribe(messageTopic?.kind);

  // Step 7: Build compliance headers and footer.
  // signingKey is already confirmed non-null (checked in Step 3).
  const compliance = buildComplianceOutput({
    tenantId: candidate.tenantId,
    messageId: candidate.id,
    postalAddress,
    baseUrl: linkBaseUrl,
    signingKey,
    // Topic unsubscribes through the token only for non-transactional topics.
    topicId: messageTopic !== null && listUnsubscribe ? messageTopic.id : null,
  });

  // Step 8: Wrap body in branded email shell with compliance footer.
  // The shell is the complete HTML document; compliance is structural, placed
  // inside the shell footer. Stored row is NOT modified.
  const shellComplianceHtml = buildShellComplianceHtml(compliance.unsubscribeUrl, postalAddress, tenantSettings?.locale);
  const shellComplianceText = buildShellComplianceText(compliance.unsubscribeUrl, postalAddress, tenantSettings?.locale);

  const tenantName = tenantSettings?.tenantName ?? "Our Team";
  const brand = tenantSettings?.brand ?? {};

  // Step 8a (G6): UTM parameters and the click id on links to the product's
  // own domains, in the body only (never the footer or unsubscribe links).
  let bodyHtml = candidate.bodyHtml ?? "";
  let bodyText = candidate.bodyText ?? "";
  if (tenantSettings?.linkTracking) {
    const label = await storeFor(db).workerDrain.getFlowLabel(candidate.flowId);
    const ctx = {
      messageId: candidate.id,
      flowSlug: label?.slug ?? null,
      flowName: label?.name ?? null,
      stepOrder: candidate.flowStepOrder,
      actionType: null,
    };
    bodyHtml = tagHtmlLinks(bodyHtml, tenantSettings.linkTracking, ctx);
    bodyText = tagTextLinks(bodyText, tenantSettings.linkTracking, ctx);
  }

  // The email template: the flow's (email_template) when set and present,
  // else the product's brand.template, else brand.layout.
  const shell = await resolveMessageLayout(brand, flowInfo?.emailTemplate, async (id) => {
    const row = await storeFor(db).emailLayouts.getLayout({ tenantId: candidate.tenantId, id });
    return row ? { source: row.source, width: row.width === "wide" ? "wide" : "narrow" } : null;
  });
  const deliveredHtml = wrapInShell({
    bodyHtml,
    brand: shell.brand,
    tenantName,
    complianceFooterHtml: shellComplianceHtml,
    layout: shell.layout,
    eyebrow: presentation.eyebrow,
    preheader: presentation.preheader,
  });
  const deliveredText = wrapInTextShell({
    bodyText,
    brand,
    tenantName,
    complianceFooterText: shellComplianceText,
  });

  // Step 9: Write recipient_address BEFORE sending.
  //
  // recipient_address records the address this message was prepared to send to.
  // Writing it here, before the adapter call, covers the crash window where the
  // process dies after the provider accepts the message but before the post-send
  // DB write completes. When reap later recovers the row to 'sent', the
  // unsubscribe endpoint can resolve the address correctly.
  //
  // NOTE: recipient_address being non-null is NOT a send confirmation. The
  // unsubscribe endpoint requires status = 'sent' in addition to this column
  // being set. A message at status = 'sending' or 'failed' with recipient_address
  // set was not successfully delivered and must not be treated as such.
  //
  // CAS: includes status = 'sending' so that if reap has already moved the row
  // while this message was being processed, this write hits 0 rows and the reap
  // outcome wins. In that case the send below will also have its status write hit
  // 0 rows, and the message is safely retried by reap.
  await storeFor(db).workerDrain.setRecipientAddress(candidate.id, contactEmail, now, transportInfo?.id ?? null);

  // Step 10: Send via transport.
  try {
    const sendResult = await adapter.send({
      to: contactEmail,
      from: senderInfo.fromEmail,
      fromName: senderInfo.fromName ?? undefined,
      ...(replyTo ? { replyTo } : {}),
      subject: candidate.subject ?? "(no subject)",
      bodyHtml: deliveredHtml,
      bodyText: deliveredText,
      messageId: candidate.id,
      // D18: transactional-topic messages carry no List-Unsubscribe headers.
      headers: listUnsubscribe
        ? {
            "List-Unsubscribe": compliance.listUnsubscribeHeader,
            "List-Unsubscribe-Post": compliance.listUnsubscribePostHeader,
          }
        : {},
      tags: {
        claros_tenant: candidate.tenantId,
        claros_message_id: candidate.id,
        claros_flow: candidate.flowId,
      },
    });

    if (sendResult.success) {
      // CAS: only mark sent if the row is still at 'sending'. If reap reverted
      // it to 'approved' (or 'failed') while a slow transport call was in flight,
      // this update hits 0 rows. The reap outcome wins; the contact gets a retry.
      //
      // recipient_address was already written before the send (Step 9). This write
      // only updates status, sentAt, and providerMessageId.
      await storeFor(db).workerDrain.markSent(
        candidate.id,
        sendResult.providerMessageId ?? null,
        now,
        transportInfo?.id ?? null,
        messageEvent(candidate, "message.sent", {}),
      );
      return "sent";
    } else if (sendResult.permanent === true) {
      // Permanent failure: mark failed immediately without waiting for reap.
      // CAS: same guard as suppress. If reap already moved the row, this hits
      // 0 rows and the reap outcome wins. The provider's error is kept as the
      // status reason (the send-error alert check reads it, e.g. 401/403).
      const reason = providerErrorReason(sendResult.error);
      await storeFor(db).workerDrain.markFailed(candidate.id, now, reason, messageEvent(candidate, "message.failed", { reason: reason ?? null }));
      return "permanent_failure";
    } else {
      // Transient failure: message stays at 'sending'.
      // Recovery is handled by the reap worker (task 15), which finds messages
      // stuck in 'sending' for > REAP_STUCK_THRESHOLD_HOURS and either retries
      // (retry_count < MAX_RETRY_COUNT) or marks failed.
      return "transport_error";
    }
  } catch {
    // Transport threw (network error, timeout, etc.). This is always transient -
    // a thrown exception means no response was received, so we cannot know the
    // provider's intent. Message stays at 'sending' for reap to retry.
    return "transport_error";
  }
}

/** status_reason for a permanent provider failure ("provider_error: <error>", at most 500 characters). */
function providerErrorReason(error: string | undefined): string {
  const reason = `provider_error: ${error?.trim() || "unknown error"}`;
  return reason.length > 500 ? reason.slice(0, 500) : reason;
}

// ---------------------------------------------------------------------------
// Revert helper
// ---------------------------------------------------------------------------

/**
 * Reverts a message from 'sending' back to 'approved'. Used when the drain
 * cannot proceed (no transport, no email, no postal address) after the atomic
 * batch claim.
 *
 * CAS: includes status = 'sending' in the WHERE clause so that if reap has
 * already moved the row to 'failed' (or another terminal state) while drain
 * held it, this revert hits 0 rows and the reap outcome wins.
 */
async function revertToApproved(db: Db, messageId: string, now: Date): Promise<void> {
  await storeFor(db).workerDrain.releaseClaim(messageId, now);
}

// ---------------------------------------------------------------------------
// Throttle gate input builder
// ---------------------------------------------------------------------------

async function buildThrottleGateInput(
  db: Db,
  candidate: DrainCandidate,
  contactEmail: string,
  contactTimezone: string | null,
  now: Date,
): Promise<ThrottleGateInput> {
  // Check suppression (case-insensitive via functional index on lower(email)).
  // The index uq_suppressions_tenant_email_lower is keyed on lower(email), so
  // the query must use lower() on both sides to hit the index.
  const isSuppressed = await storeFor(db).workerDrain.isSuppressed(candidate.tenantId, contactEmail);

  // Get flow class and step window_policy
  const flowRow = await storeFor(db).workerDrain.getFlowThrottleInfo(candidate.flowId);

  let flowClass: "critical" | "nurture" = "nurture";
  let windowPolicy: "immediate" | "respect_window" = "respect_window";

  if (flowRow !== null) {
    flowClass = flowRow.flowClass === "critical" ? "critical" : "nurture";

    // Extract window_policy from the compiled step
    if (candidate.flowStepOrder !== null && flowRow.compiledPlan) {
      const plan = flowRow.compiledPlan as { steps?: Array<{ order: number; window_policy?: string }> };
      if (Array.isArray(plan.steps)) {
        const step = plan.steps.find((s) => s.order === candidate.flowStepOrder);
        if (step?.window_policy === "immediate") {
          windowPolicy = "immediate";
        }
      }
    }
  }

  // Get tenant throttle config
  const tenantSettings = (await storeFor(db).workerDrain.getTenantSettings(candidate.tenantId)) as
    | Record<string, unknown>
    | null;
  const config = resolveThrottleConfig(tenantSettings?.throttle ?? null);

  // Get recent send history for this contact
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const recentSends = await storeFor(db).workerDrain.getRecentSends(candidate.contactId, last24h, last7d);

  return {
    isSuppressed,
    flowClass,
    windowPolicy,
    sendNow: candidate.sendNow === true,
    config,
    recentSends,
    contactTimezone,
    now,
  };
}

// ---------------------------------------------------------------------------
// Sender info resolver
// ---------------------------------------------------------------------------

interface SenderInfo {
  fromEmail: string;
  fromName: string | null;
}

/**
 * Resolves the sender email/name for a tenant from the active transport_configs row.
 * Returns a localhost fallback if no row exists (should not be reached in production
 * because the transport resolver would have returned null first; tests may reach
 * this path when they provide an adapter without a transport_configs row).
 */
async function resolveSenderInfo(db: Db, tenantId: string): Promise<SenderInfo> {
  // Look up the active transport config for from address.
  const sender = await storeFor(db).workerDrain.getSender(tenantId);

  if (sender !== null) {
    return sender;
  }

  // Fallback: should not be reached in production (transport resolver
  // would have returned null). Tests may reach here if they provide an
  // adapter but no transport_configs row.
  return { fromEmail: "noreply@localhost", fromName: null };
}

/** brand.reply_to when it is a non-empty string. */
function brandReplyTo(brand: BrandSettings | undefined): string | null {
  const v = brand?.reply_to;
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

// ---------------------------------------------------------------------------
// Tenant settings resolver (postal address + brand)
// ---------------------------------------------------------------------------

/**
 * Result from resolving tenant settings needed at drain time.
 * Combined query to avoid a second round-trip.
 */
interface TenantDrainSettings {
  postalAddress: string | null;
  tenantName: string;
  brand: BrandSettings;
  publicHost: string | null;
  /** G6 link tagging, when configured. */
  linkTracking?: LinkTracking | null;
  /** G22: product locale for the footer strings. */
  locale?: string | null;
}

/**
 * Resolves tenant postal address, name, and brand settings in one query.
 * Used at drain time to assemble the email shell.
 */
async function resolveTenantDrainSettings(db: Db, tenantId: string): Promise<TenantDrainSettings | null> {
  const tenantRow = await storeFor(db).workerDrain.getTenant(tenantId);

  if (tenantRow === null) return null;

  const settings = tenantRow.settings as Record<string, unknown> | null;
  const addr = settings?.postal_address;
  const postalAddress = (typeof addr === "string" && addr.trim().length > 0)
    ? addr.trim()
    : null;

  const brand = (settings?.brand as BrandSettings | undefined) ?? {};

  return {
    postalAddress,
    tenantName: tenantRow.name,
    brand,
    publicHost: tenantRow.publicHost ?? null,
    linkTracking: resolveLinkTracking(settings),
    locale: tenantRow.locale ?? null,
  };
}

/** Outbox entry (G5) for a send outcome of a drained message. */
function messageEvent(candidate: { id: string; tenantId: string }, event: string, extra: Record<string, unknown>) {
  return { tenantId: candidate.tenantId, outbox: [{ event, payload: { message_id: candidate.id, ...extra } }] };
}
