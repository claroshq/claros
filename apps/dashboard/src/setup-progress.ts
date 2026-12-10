/**
 * Getting started: the steps from a fresh install to the first real email,
 * and which of them are done. One list, used by the /setup wizard, the
 * Home banner and the sidebar count.
 *
 * Required (the install sends nothing useful until all are done):
 *   server_keys   ENCRYPTION_KEY and UNSUBSCRIBE_SIGNING_KEY (env file);
 *                 shown only when one is missing
 *   sending       a transport
 *   postal        the postal address (CAN-SPAM; the drain refuses without it)
 *   flow          an active flow (the library welcome flow is the default)
 *   connect       a key that can send events (secret or publishable)
 *   first_event   an event received
 * Optional:
 *   ai            an LLM provider (library flows work without one)
 */
import { useSetupState } from "./settings.js";
import { useDiagnostics } from "./home.js";
import { useFlows } from "./flows.js";
import { useIngestKeys, useIngestStatus } from "./ingestion.js";

export type SetupStepId = "server_keys" | "sending" | "postal" | "flow" | "connect" | "first_event" | "ai";

export interface SetupFacts {
  encryptionKey: boolean;
  signingKey: boolean;
  transport: boolean;
  postalAddress: boolean;
  activeFlow: boolean;
  /** A non-revoked secret or publishable key. */
  eventKey: boolean;
  firstEvent: boolean;
  llm: boolean;
}

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
  optional: boolean;
}

export interface SetupProgress {
  steps: SetupStep[];
  /** Required steps done / required steps shown. */
  doneCount: number;
  totalCount: number;
  /** Every required step is done. */
  complete: boolean;
  /** The first required step not done, else the first optional one, else null. */
  next: SetupStepId | null;
}

export function setupProgress(f: SetupFacts): SetupProgress {
  const steps: SetupStep[] = [];
  if (!f.encryptionKey || !f.signingKey) steps.push({ id: "server_keys", done: false, optional: false });
  steps.push(
    { id: "sending", done: f.transport, optional: false },
    { id: "postal", done: f.postalAddress, optional: false },
    { id: "flow", done: f.activeFlow, optional: false },
    { id: "connect", done: f.eventKey, optional: false },
    { id: "first_event", done: f.firstEvent, optional: false },
    { id: "ai", done: f.llm, optional: true },
  );
  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;
  const next = required.find((s) => !s.done)?.id ?? steps.find((s) => s.optional && !s.done)?.id ?? null;
  return { steps, doneCount, totalCount: required.length, complete: doneCount === required.length, next };
}

/** The facts from the API, and the progress; null while loading. */
export function useSetupProgress(): { progress: SetupProgress | null; facts: SetupFacts | null; isError: boolean } {
  const setup = useSetupState();
  const diagnostics = useDiagnostics();
  const flows = useFlows();
  const keys = useIngestKeys();
  const status = useIngestStatus(false);
  const loading = setup.isLoading || diagnostics.isLoading || flows.isLoading || keys.isLoading || status.isLoading;
  const isError = setup.isError || diagnostics.isError || flows.isError || keys.isError || status.isError;
  if (loading) return { progress: null, facts: null, isError };
  const facts: SetupFacts = {
    encryptionKey: diagnostics.data?.keys.ENCRYPTION_KEY.present ?? false,
    signingKey: diagnostics.data?.keys.UNSUBSCRIBE_SIGNING_KEY.present ?? false,
    transport: setup.checks.transport,
    postalAddress: setup.checks.postalAddress,
    activeFlow: (flows.data?.flows ?? []).some((f) => f.status === "active"),
    eventKey: (keys.data?.keys ?? []).some((k) => k.revoked_at === null && (k.kind === "secret" || k.kind === "publishable")),
    firstEvent: status.data?.last_event != null,
    llm: setup.checks.llm,
  };
  return { progress: setupProgress(facts), facts, isError };
}
