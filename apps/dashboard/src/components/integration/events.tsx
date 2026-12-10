/**
 * Event cards: the first-event indicator (polls /v1/ingestion/status every
 * 3 s while nothing has arrived) and the test-event sender (identify +
 * track signed_up through the real ingestion API with a secret key).
 */
import { useState } from "react";
import { Send, Zap } from "lucide-react";
import { useIngestStatus } from "../../ingestion.js";
import { useMe } from "../../auth.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Input } from "../ui/input.js";
import { Skeleton } from "../ui/skeleton.js";
import { SectionHeading, formatTimestamp } from "./shared.js";

export function FirstEventCard() {
  const { data: status, isLoading } = useIngestStatus(true);
  const waiting = !status?.last_event;

  return (
    <section className="rounded-lg border border-border bg-card shadow-card p-6">
      <div className="flex items-center justify-between">
        <SectionHeading icon={Zap} title="Your first event" />
        {isLoading ? (
          <Skeleton className="h-6 w-28 rounded-full" />
        ) : waiting ? (
          <Badge variant="warning" pulse>
            Waiting for events
          </Badge>
        ) : (
          <Badge variant="success">Receiving events</Badge>
        )}
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
      ) : waiting ? (
        <p className="mt-3 text-body text-muted-foreground">
          Send an event with the snippet or curl command below. This panel
          checks every few seconds and confirms the moment one arrives.
        </p>
      ) : (
        <div className="mt-4 space-y-2">
          <p className="text-body text-muted-foreground">
            Latest event received. Your integration is working.
          </p>
          <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-y-1.5 text-body">
            <dt className="text-muted-foreground">Type</dt>
            <dd className="truncate font-mono text-small text-foreground">{status.last_event!.type}</dd>
            {status.last_event!.event_name && (
              <>
                <dt className="text-muted-foreground">Event</dt>
                <dd className="truncate font-mono text-small text-foreground">{status.last_event!.event_name}</dd>
              </>
            )}
            <dt className="text-muted-foreground">User</dt>
            <dd className="truncate font-mono text-small text-foreground">{status.last_event!.user_id}</dd>
            <dt className="text-muted-foreground">Received</dt>
            <dd className="truncate font-mono text-small text-foreground">
              {formatTimestamp(status.last_event!.received_at)}
            </dd>
            <dt className="text-muted-foreground">Last 24h</dt>
            <dd className="truncate font-mono text-small text-foreground">
              {status.events_last_24h} {status.events_last_24h === 1 ? "event" : "events"}
            </dd>
          </dl>
        </div>
      )}
    </section>
  );
}

export function TestEventCard({ secretKey }: { secretKey: string | null }) {
  const { data: me } = useMe();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Pre-fill email from logged-in user
  const defaultEmail = me?.user?.email ?? "";
  const effectiveEmail = email || defaultEmail;

  if (!secretKey) return null;

  async function sendTestEvent() {
    if (!effectiveEmail || !effectiveEmail.includes("@")) {
      setResult({ ok: false, message: "Enter a valid email address." });
      return;
    }
    setSending(true);
    setResult(null);
    const origin = window.location.origin;
    const userId = "test-event-user";
    const headers = {
      "Authorization": `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    };
    try {
      // Step 1: identify (sets email on contact)
      const idRes = await fetch(`${origin}/v1/identify`, {
        method: "POST",
        headers,
        body: JSON.stringify({ userId, traits: { email: effectiveEmail, name: "Test User" } }),
      });
      if (!idRes.ok) {
        const body = await idRes.text();
        setResult({ ok: false, message: `Identify failed (${idRes.status}): ${body.slice(0, 100)}` });
        setSending(false);
        return;
      }
      // Step 2: track signed_up event
      const trackRes = await fetch(`${origin}/v1/track`, {
        method: "POST",
        headers,
        body: JSON.stringify({ userId, event: "signed_up" }),
      });
      if (!trackRes.ok) {
        const body = await trackRes.text();
        setResult({ ok: false, message: `Track failed (${trackRes.status}): ${body.slice(0, 100)}` });
        setSending(false);
        return;
      }
      setResult({ ok: true, message: `Test event sent. Check People for "${effectiveEmail}" and Sent for the email.` });
    } catch (err) {
      setResult({ ok: false, message: `Network error: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="rounded-lg border border-border bg-card shadow-card p-6">
      <SectionHeading icon={Send} title="Send a test event" />
      <p className="mt-2 text-body text-muted-foreground">
        Send a real <code className="rounded bg-sunken px-1 text-small">signed_up</code> event
        through the ingestion API using your secret key. If you have a welcome
        flow active, this triggers it and sends an email to the address below.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="test-email" className="mb-1.5 block text-body font-medium text-foreground">
            Recipient email
          </label>
          <Input
            id="test-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={defaultEmail || "you@company.com"}
          />
        </div>
        <Button onClick={sendTestEvent} disabled={sending}>
          <Send size={16} strokeWidth={1.5} />
          {sending ? "Sending..." : "Send test event"}
        </Button>
      </div>
      {result && (
        <div
          className={`mt-3 rounded-md border px-3.5 py-2.5 text-body ${
            result.ok
              ? "border-success bg-success-soft text-foreground"
              : "border-danger bg-danger-soft text-foreground"
          }`}
          role="status"
        >
          {result.message}
        </div>
      )}
    </section>
  );
}
