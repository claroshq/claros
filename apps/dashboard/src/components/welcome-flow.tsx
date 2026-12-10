/**
 * The library welcome flow (three emails over three days, started by a
 * `signed_up` event, no LLM needed): preview its emails, then install and
 * activate it in one click. Used by the Getting started wizard.
 *
 * The library flow is installed pre-compiled, so it can be activated right
 * away; its emails send without approval.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, Mail } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLibrary, useInstallLibrary } from "../home.js";
import { FLOWS_QUERY_KEY, useFlows } from "../flows.js";
import { updateFlow } from "../api.js";
import { Badge } from "./ui/badge.js";
import { Button } from "./ui/button.js";
import { Skeleton } from "./ui/skeleton.js";

const WELCOME = "Welcome Onboarding";
const DELAYS = ["Right away", "After 1 day", "After 3 days"];

export function WelcomeFlowCard() {
  const qc = useQueryClient();
  const library = useLibrary();
  const install = useInstallLibrary();
  const flows = useFlows();
  const [showEmails, setShowEmails] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entry = library.data?.flows[0];
  const installed = flows.data?.flows.find((f) => f.source === "library" && f.name === WELCOME);
  const active = installed?.status === "active";

  async function installAndActivate() {
    setBusy(true);
    setError(null);
    try {
      const id = installed?.id ?? (await install.mutateAsync(undefined)).flowId;
      await updateFlow(id, { status: "active" });
      await qc.invalidateQueries({ queryKey: FLOWS_QUERY_KEY });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not turn on the welcome flow.");
    } finally {
      setBusy(false);
    }
  }

  if (library.isLoading || flows.isLoading) return <Skeleton className="h-28 w-full rounded-md" />;
  if (!entry) return null;

  return (
    <div className="rounded-md border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Mail size={16} strokeWidth={1.5} className="text-accent-text" />
        <span className="text-body font-medium text-foreground">{entry.name}</span>
        {active ? <Badge variant="success">on</Badge> : installed ? <Badge variant="neutral">installed, off</Badge> : null}
      </div>
      <p className="mt-1 text-body text-muted-foreground">
        {entry.emails} emails over three days to everyone who signs up, started by a{" "}
        <code className="rounded bg-sunken px-1 font-mono text-small">{entry.trigger}</code> event. Written
        already, no LLM needed; edit them any time in Flows.
      </p>

      <button
        type="button"
        onClick={() => setShowEmails((v) => !v)}
        className="mt-3 flex items-center gap-1.5 text-small text-accent-text hover:underline"
      >
        {showEmails ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {showEmails ? "Hide the emails" : "Show the emails"}
      </button>
      {showEmails && (
        <ol className="mt-2 space-y-1.5">
          {entry.templates.map((t, i) => (
            <li key={t.slug} className="flex flex-wrap items-baseline gap-x-2 text-body">
              <span className="w-24 shrink-0 text-small text-muted-foreground">{DELAYS[i] ?? `Email ${i + 1}`}</span>
              <span className="text-foreground">{t.subject}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!active && (
          <Button size="sm" onClick={installAndActivate} disabled={busy}>
            {busy ? "Turning on..." : installed ? "Turn it on" : "Install and turn on"}
          </Button>
        )}
        {installed && (
          <Link to={`/flows/${installed.id}/edit`} className="text-small text-accent-text hover:underline">
            Open in the flow editor
          </Link>
        )}
        {active && (
          <span className="text-small text-muted-foreground">
            On. Anyone your app reports as signed_up gets these emails.
          </span>
        )}
      </div>
      {error && <p className="mt-2 text-body text-danger">{error}</p>}
    </div>
  );
}
