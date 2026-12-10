/**
 * Getting started (/setup): one page from a fresh install to the first real
 * email. Each step holds its own form, so nothing sends the user to another
 * page; a finished step folds to one line and the next one opens.
 *
 *   Server keys   (only when ENCRYPTION_KEY or UNSUBSCRIBE_SIGNING_KEY is missing)
 *   1 Sending      add a transport; Claros sets up the Resend webhook; test email
 *   2 Postal       the postal address for the footer
 *   3 Welcome flow install and turn on the library welcome flow
 *   4 Connect      server or web page; the right key inside ready code
 *   5 First event  a test event, or wait for the app's own
 *   Optional: AI   an LLM provider, Connect your AI
 *
 * What is done comes from setup-progress.ts, the same list the Home banner
 * and the sidebar count use.
 */
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useSetupProgress, type SetupStepId } from "../setup-progress.js";
import { useSetupState, usePatchTenant } from "../settings.js";
import { useTransports, useTestTransport } from "../topics-transports.js";
import { useCreateIngestKey, useIngestStatus } from "../ingestion.js";
import { useMe } from "../auth.js";
import type { CreatedIngestKey } from "../api.js";
import { PageHeader } from "../components/page-header.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { Textarea } from "../components/ui/textarea.js";
import { WelcomeFlowCard } from "../components/welcome-flow.js";
import { ConnectApp } from "../components/integration/connect-app.js";
import { TestEventCard } from "../components/integration/events.js";
import { CreatedKeyBanner } from "../components/integration/api-keys.js";
import { DeliveryEvents, TransportForm } from "./settings/TransportSettings.js";
import { cn } from "../lib/utils.js";
import { writeSetupDismissed } from "../setup-dismissed.js";

const TITLES: Record<SetupStepId, string> = {
  server_keys: "Set the server keys",
  sending: "Choose how email leaves",
  postal: "Add your postal address",
  flow: "Turn on the welcome emails",
  connect: "Connect your app",
  first_event: "Send the first event",
  ai: "Add an AI provider",
};

export default function SetupPage() {
  const navigate = useNavigate();
  const { progress, isError } = useSetupProgress();
  const [open, setOpen] = useState<SetupStepId | null>(null);
  const [touched, setTouched] = useState(false);
  // The key Connect your app made: shown once, reused by the test event.
  const [connectKey, setConnectKey] = useState<CreatedIngestKey | null>(null);

  // Follow the next step as steps get done, until the user opens one themselves.
  useEffect(() => {
    if (progress && !touched) setOpen(progress.next);
  }, [progress?.next, touched]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!progress) {
    return (
      <div className="mx-auto max-w-[56rem]">
        <PageHeader title="Getting started" />
        {isError ? (
          <p className="text-body text-danger">The setup state could not be loaded. Reload the page.</p>
        ) : (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
          </div>
        )}
      </div>
    );
  }

  let number = 0;
  return (
    <div className="mx-auto max-w-[56rem]">
      <PageHeader
        eyebrow="Setup"
        title="Getting started"
        subtitle={
          progress.complete
            ? "Done. Claros is sending your welcome emails."
            : `${progress.doneCount} of ${progress.totalCount} steps done. About ten minutes from here to your first email.`
        }
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              writeSetupDismissed(true);
              navigate("/home");
            }}
          >
            {progress.complete ? "Go to Home" : "Skip for now"}
          </Button>
        }
      />

      <ol className="space-y-3">
        {progress.steps.map((step) => {
          if (!step.optional && step.id !== "server_keys") number += 1;
          const isOpen = open === step.id;
          return (
            <li key={step.id} className="rounded-lg border border-border bg-card shadow-card">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  setTouched(true);
                  setOpen(isOpen ? null : step.id);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-small font-semibold",
                    step.done ? "bg-success-soft text-success" : "bg-sunken text-muted-foreground",
                  )}
                  aria-hidden="true"
                >
                  {step.done ? <Check size={14} strokeWidth={2} /> : step.optional ? "+" : step.id === "server_keys" ? "!" : number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-lead font-medium text-foreground">
                    {TITLES[step.id]}
                    {step.optional && <Badge variant="muted">optional</Badge>}
                    {step.done && <Badge variant="success">done</Badge>}
                  </span>
                </span>
                {isOpen ? (
                  <ChevronDown size={18} className="shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
                )}
              </button>
              {isOpen && (
                <div className="border-t border-border px-5 py-5">
                  <StepBody id={step.id} connectKey={connectKey} onConnectKey={setConnectKey} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function StepBody({
  id,
  connectKey,
  onConnectKey,
}: {
  id: SetupStepId;
  connectKey: CreatedIngestKey | null;
  onConnectKey: (k: CreatedIngestKey | null) => void;
}) {
  switch (id) {
    case "server_keys":
      return <ServerKeysStep />;
    case "sending":
      return <SendingStep />;
    case "postal":
      return <PostalStep />;
    case "flow":
      return (
        <>
          <Lead>
            Start with a ready flow: three emails that welcome a new user and help them get going. You can write your own
            flows later.
          </Lead>
          <WelcomeFlowCard />
        </>
      );
    case "connect":
      return <ConnectApp created={connectKey} onKey={onConnectKey} framed={false} />;
    case "first_event":
      return <FirstEventStep connectKey={connectKey} />;
    case "ai":
      return <AiStep />;
  }
}

function Lead({ children }: { children: React.ReactNode }) {
  return <p className="mb-4 text-body text-muted-foreground">{children}</p>;
}

function ServerKeysStep() {
  return (
    <>
      <Lead>
        Two secrets must be set in the server's environment before Claros can store credentials or send mail. They cannot
        be set from the dashboard.
      </Lead>
      <ul className="list-disc space-y-1 pl-5 text-body text-muted-foreground">
        <li>
          <span className="font-mono text-small text-foreground">ENCRYPTION_KEY</span> encrypts transport and AI
          credentials at rest.
        </li>
        <li>
          <span className="font-mono text-small text-foreground">UNSUBSCRIBE_SIGNING_KEY</span> signs unsubscribe
          links.
        </li>
      </ul>
      <p className="mt-3 text-body text-muted-foreground">
        Docker: run <span className="font-mono text-small text-foreground">docker compose run --rm install</span>, which
        writes both to .env, then restart. Cloudflare: run the deploy command again; it sets missing secrets.
      </p>
    </>
  );
}

function SendingStep() {
  const { data, isLoading } = useTransports();
  const { data: me } = useMe();
  const test = useTestTransport();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (isLoading || !data) return <Skeleton className="h-32 w-full" />;

  const t = data.transports.find((x) => x.id === data.effective.default) ?? data.transports[0];
  if (!t) {
    return (
      <>
        <Lead>
          Claros sends through your own email provider. Resend is the quickest: create an API key with Full access at
          resend.com and paste it here. Claros then sets up the webhook that reports bounces and complaints.
        </Lead>
        <TransportForm canCancel={false} onDone={() => undefined} />
      </>
    );
  }

  const to = me?.user.email ?? "";
  async function sendTest() {
    setErr(null);
    setSentTo(null);
    try {
      const r = await test.mutateAsync({ id: t!.id, to });
      setSentTo(r.to);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The test email failed.");
    }
  }

  return (
    <>
      <Lead>
        Sending as <span className="font-mono text-small text-foreground">{t.from_email}</span> through{" "}
        {t.kind === "resend" ? "Resend" : t.kind === "smtp" ? "SMTP" : "Cloudflare Email Service"}.{" "}
        <Link to="/settings/transport" className="text-accent-text hover:underline">Change in Settings</Link>
      </Lead>
      {t.webhook && <DeliveryEvents transport={t} />}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" onClick={sendTest} disabled={test.isPending || !to}>
          {test.isPending ? "Sending..." : `Send a test email to ${to}`}
        </Button>
        {sentTo && <span className="text-small text-success" role="status">Sent. Check {sentTo}.</span>}
      </div>
      {err && <p className="mt-2 text-body text-danger">{err}</p>}
      <p className="mt-2 text-small text-muted-foreground">The test email needs the postal address from the next step.</p>
    </>
  );
}

function PostalStep() {
  const { tenant } = useSetupState();
  const patch = usePatchTenant();
  const [value, setValue] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const current = value ?? tenant?.postal_address ?? "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await patch.mutateAsync({ postal_address: current });
      setValue(null);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not save the address.");
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <Lead>
        The law (CAN-SPAM) requires a physical address in the footer of every commercial email. Claros sends nothing
        until it is set.
      </Lead>
      <Textarea
        aria-label="Postal address"
        rows={4}
        value={current}
        onChange={(e) => setValue(e.target.value)}
        placeholder={"Company name\nStreet address\nCity, State, ZIP\nCountry"}
        disabled={patch.isPending}
      />
      <Button type="submit" size="sm" className="mt-3" disabled={patch.isPending || current.trim() === ""}>
        {patch.isPending ? "Saving..." : "Save address"}
      </Button>
      {err && <p className="mt-2 text-body text-danger">{err}</p>}
    </form>
  );
}

function FirstEventStep({ connectKey }: { connectKey: CreatedIngestKey | null }) {
  const { data: status } = useIngestStatus(true);
  const { data: me } = useMe();
  const create = useCreateIngestKey();
  const [testKey, setTestKey] = useState<CreatedIngestKey | null>(null);
  const secret = connectKey?.kind === "secret" ? connectKey : testKey;
  const last = status?.last_event ?? null;

  return (
    <>
      {last ? (
        <p className="mb-4 rounded-md border border-success bg-success-soft px-3.5 py-2.5 text-body text-foreground" role="status">
          Event received: <span className="font-mono text-small">{last.event_name ?? last.type}</span> for{" "}
          <span className="font-mono text-small">{last.user_id}</span>. If it was signed_up, the welcome email is on its
          way to {me?.user.email ?? "the address you gave"}. See <Link to="/people" className="text-accent-text hover:underline">People</Link>{" "}
          and <Link to="/sent" className="text-accent-text hover:underline">Sent Mail</Link>.
        </p>
      ) : (
        <Lead>
          Run the code from the previous step in your app, or send a test event from here. This step checks every few
          seconds and turns green the moment an event arrives.
        </Lead>
      )}
      {secret ? (
        <TestEventCard secretKey={secret.key} />
      ) : (
        <div>
          <p className="text-body text-muted-foreground">
            A test event needs a secret key. One labelled Test event key is created for it.
          </p>
          <Button
            size="sm"
            className="mt-3"
            disabled={create.isPending}
            onClick={() => create.mutate({ kind: "secret", label: "Test event key" }, { onSuccess: setTestKey })}
          >
            <Plus size={16} strokeWidth={1.5} />
            {create.isPending ? "Creating..." : "Create a key for the test"}
          </Button>
        </div>
      )}
      {testKey && (
        <div className="mt-4">
          <CreatedKeyBanner created={testKey} onDismiss={() => setTestKey(null)} />
        </div>
      )}
    </>
  );
}

function AiStep() {
  return (
    <>
      <Lead>
        The welcome flow runs without AI. An AI provider lets Claros turn a flow you describe in plain words into a plan,
        and draft emails from your product knowledge for you to approve.
      </Lead>
      <div className="flex flex-wrap gap-3">
        <Link to="/settings/llm">
          <Button size="sm" variant="outline">Add an AI provider</Button>
        </Link>
        <Link to="/connect-ai">
          <Button size="sm" variant="ghost">Connect your AI assistant</Button>
        </Link>
      </div>
    </>
  );
}
