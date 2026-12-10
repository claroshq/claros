/**
 * Settings / Transports.
 *
 * A product can have several transports (Resend, SMTP, Cloudflare Email
 * Service) and routes mail between them: transactional-topic mail uses the
 * transactional route, everything else the default route. Without routing
 * the oldest transport sends everything, as with a single transport.
 *
 * Same replace-never-show discipline as the LLM provider: the API never
 * returns credentials. Editing a transport keeps its stored credentials
 * unless new ones are entered, which then replace them as a whole. Cloudflare Email Service is for transactional mail
 * only; the API refuses it as the default route and the drain fails any
 * other mail routed to it.
 */
import React, { useEffect, useState } from "react";
import type { TransportItem, TransportKind, TransportRouting } from "../../api.js";
import {
  useTransports,
  useCreateTransport,
  useUpdateTransport,
  useDeleteTransport,
  useRegisterTransportWebhook,
  useTestTransport,
  usePutTransportRouting,
} from "../../topics-transports.js";
import { Button } from "../../components/ui/button.js";
import { Input } from "../../components/ui/input.js";
import { Select } from "../../components/ui/select.js";
import { Skeleton } from "../../components/ui/skeleton.js";
import { Badge } from "../../components/ui/badge.js";
import { useCopy } from "../../components/code-block.js";
import { canSubmitTransport, newTransportBody, transportPatch, type TransportFormValues } from "./transport-form.js";
import { Section, FormError, Notice, SummaryList, SummaryItem, errorMessage, formatDate } from "./shared.js";

const KIND_LABELS: Record<TransportKind, string> = {
  resend: "Resend",
  smtp: "SMTP",
  cloudflare: "Cloudflare Email Service",
};

const LABEL = "mb-1.5 block text-body font-medium text-foreground";
const OPTIONAL = <span className="font-normal text-muted-foreground">(optional)</span>;
const REQUIRED = <span className="text-danger" aria-hidden="true">*</span>;

function transportLabel(t: TransportItem): string {
  return t.name ? `${t.name} (${KIND_LABELS[t.kind] ?? t.kind})` : `${KIND_LABELS[t.kind] ?? t.kind}, ${t.from_email}`;
}

export default function TransportSettings() {
  const { data, isLoading, error } = useTransports();
  const [adding, setAdding] = useState(false);

  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (error || !data) {
    return <FormError message={error ? errorMessage(error) : "Transports could not be loaded."} />;
  }

  const transports = data.transports;
  const formVisible = adding || transports.length === 0;

  return (
    <div className="space-y-6">
      <Section
        title="Transports"
        description="Every outgoing message leaves through one of these. Credentials are stored encrypted and never displayed."
        configured={transports.length > 0}
        actions={
          !formVisible ? (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              Add transport
            </Button>
          ) : undefined
        }
      >
        {transports.length === 0 && (
          <Notice className="mb-4">
            Without a transport, approved messages cannot be delivered. The product can draft and compile, but
            nothing sends.
          </Notice>
        )}
        {transports.length > 0 && (
          <ul className="space-y-4">
            {transports.map((t) => (
              <TransportCard key={t.id} transport={t} effective={data.effective} />
            ))}
          </ul>
        )}
        {formVisible && (
          <TransportForm
            canCancel={transports.length > 0}
            onDone={() => setAdding(false)}
          />
        )}
      </Section>

      {transports.length > 0 && (
        <RoutingSection transports={transports} routing={data.routing} effective={data.effective} />
      )}
    </div>
  );
}

function TransportCard({ transport: t, effective }: { transport: TransportItem; effective: TransportRouting }) {
  const del = useDeleteTransport();
  const test = useTestTransport();
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function sendTest(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMessage(null);
    try {
      const r = await test.mutateAsync({ id: t.id, to: testTo.trim() });
      setMessage(`Test email sent to ${r.to}.`);
    } catch (e2) {
      setErr(errorMessage(e2));
    }
  }

  async function remove() {
    setErr(null);
    if (!window.confirm(`Remove ${transportLabel(t)}? Mail routed to it falls back to the default rules.`)) return;
    try {
      await del.mutateAsync(t.id);
    } catch (e2) {
      setErr(errorMessage(e2));
    }
  }

  return (
    <li className="rounded-md border border-border p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-lead font-medium text-foreground">{t.name ?? KIND_LABELS[t.kind] ?? t.kind}</span>
        <Badge variant="neutral">{KIND_LABELS[t.kind] ?? t.kind}</Badge>
        {effective.default === t.id && <Badge variant="accent">default</Badge>}
        {effective.transactional === t.id && <Badge variant="accent">transactional</Badge>}
        {t.kind === "cloudflare" && <Badge variant="muted">transactional only</Badge>}
      </div>
      {editing ? (
        <TransportForm
          transport={t}
          canCancel
          onDone={(saved) => {
            setEditing(false);
            if (saved) setMessage("Transport saved.");
          }}
        />
      ) : (
        <>
          <SummaryList>
            <SummaryItem label="From" mono>
              {t.from_name ? `${t.from_name} <${t.from_email}>` : t.from_email}
            </SummaryItem>
            <SummaryItem label="Reply-To" mono>{t.reply_to ?? "Not set"}</SummaryItem>
            <SummaryItem label="Daily limit" mono>
              {t.daily_limit !== null ? `${t.daily_limit.toLocaleString("en-US")} / day` : "No limit"}
            </SummaryItem>
            <SummaryItem label="Configured">{formatDate(t.created_at)}</SummaryItem>
          </SummaryList>
          {t.webhook && <DeliveryEvents transport={t} />}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {testing ? (
              <form onSubmit={sendTest} className="flex flex-wrap items-center gap-2">
                <label htmlFor={`test-${t.id}`} className="sr-only">Test recipient</label>
                <Input
                  id={`test-${t.id}`}
                  type="email"
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder="you@yourdomain.com"
                  className="w-64"
                  disabled={test.isPending}
                />
                <Button type="submit" size="sm" disabled={test.isPending || testTo.trim() === ""}>
                  {test.isPending ? "Sending..." : "Send test"}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setTesting(false)}>Cancel</Button>
              </form>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setTesting(true)}>Send test email</Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setMessage(null);
                setErr(null);
                setTesting(false);
                setEditing(true);
              }}
            >
              Edit
            </Button>
            <Button size="sm" variant="ghost" onClick={remove} disabled={del.isPending}>Remove</Button>
          </div>
        </>
      )}
      {message && <p className="mt-3 text-small text-success" role="status">{message}</p>}
      <FormError message={err} />
    </li>
  );
}

/**
 * Resend delivery events: Claros registers its webhook in Resend itself. When
 * it could not (a Sending access key), this shows the URL and events to add
 * in Resend and takes the signing secret.
 */
export function DeliveryEvents({ transport: t }: { transport: TransportItem }) {
  const w = t.webhook!;
  const register = useRegisterTransportWebhook();
  const update = useUpdateTransport();
  const { copied, copy } = useCopy();
  const [secret, setSecret] = useState("");
  const [err, setErr] = useState<string | null>(w.error ?? null);

  async function retry() {
    setErr(null);
    try {
      const r = await register.mutateAsync(t.id);
      if (r.transport.webhook?.error) setErr(r.transport.webhook.error);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  async function saveSecret(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await update.mutateAsync({ id: t.id, patch: { webhook_secret: secret.trim() } });
      setSecret("");
    } catch (e2) {
      setErr(errorMessage(e2));
    }
  }

  const connected = w.status === "auto" || w.status === "manual_secret_set";
  return (
    <div className="mt-4 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body font-medium text-foreground">Delivery events</span>
        {connected ? (
          <Badge variant="success">connected</Badge>
        ) : (
          <Badge variant="warning">not connected</Badge>
        )}
      </div>
      {w.status === "auto" && (
        <p className="mt-1 text-small text-muted-foreground">
          Claros added its webhook in your Resend account. Bounces, complaints, opens and clicks arrive on their own.
        </p>
      )}
      {w.status === "manual_secret_set" && (
        <p className="mt-1 text-small text-muted-foreground">
          Using the signing secret you pasted. Resend sends events to <span className="font-mono">{w.url}</span>.
        </p>
      )}
      {w.status === "unreachable_base_url" && (
        <p className="mt-1 text-small text-muted-foreground">
          BASE_URL points at this machine (<span className="font-mono">{w.url}</span>), so Resend cannot reach
          Claros. Email still sends; bounces and complaints are not tracked. Set BASE_URL to the public address of
          this install, restart, and click Set up automatically.
        </p>
      )}
      {w.status === "missing_secret" && (
        <div className="mt-2 space-y-3 text-small text-muted-foreground">
          <p>
            Claros could not add the webhook, usually because the API key has Sending access only. Either save a
            Full access key with Edit and click Set up automatically, or add the webhook in Resend yourself:
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              In Resend, Webhooks, add this endpoint:
              <div className="mt-1 flex items-center gap-2">
                <code className="break-all rounded bg-sunken px-2 py-1 font-mono text-foreground">{w.url}</code>
                <Button type="button" size="sm" variant="ghost" onClick={() => copy(`url-${t.id}`, w.url)}>
                  {copied === `url-${t.id}` ? "Copied" : "Copy"}
                </Button>
              </div>
            </li>
            <li>
              Select the events <span className="font-mono">{w.events.join(", ")}</span>.
            </li>
            <li>
              Paste the webhook&apos;s signing secret here:
              <form onSubmit={saveSecret} className="mt-1 flex flex-wrap items-center gap-2">
                <label htmlFor={`whsec-${t.id}`} className="sr-only">Signing secret</label>
                <Input
                  id={`whsec-${t.id}`}
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="whsec_..."
                  autoComplete="off"
                  className="w-64"
                  disabled={update.isPending}
                />
                <Button type="submit" size="sm" disabled={update.isPending || secret.trim() === ""}>
                  {update.isPending ? "Saving..." : "Save secret"}
                </Button>
              </form>
            </li>
          </ol>
        </div>
      )}
      {(w.status === "missing_secret" || w.status === "unreachable_base_url") && (
        <Button className="mt-3" size="sm" variant="outline" onClick={retry} disabled={register.isPending}>
          {register.isPending ? "Setting up..." : "Set up automatically"}
        </Button>
      )}
      <FormError message={err} />
    </div>
  );
}

/**
 * Add a transport, or edit one when `transport` is given. In edit mode the
 * provider is fixed and the credential fields start empty: left empty, the
 * stored credentials are kept; filled in, they replace the stored ones as a
 * whole (the API never returns them, so there is nothing to merge with).
 */
export function TransportForm({
  transport,
  canCancel,
  onDone,
}: {
  transport?: TransportItem;
  canCancel: boolean;
  onDone: (saved: boolean) => void;
}) {
  const editing = transport !== undefined;
  const create = useCreateTransport();
  const update = useUpdateTransport();
  const idp = editing ? `tp-${transport.id}` : "tp";
  const [kind, setKind] = useState<TransportKind>(transport?.kind ?? "resend");
  const [name, setName] = useState(transport?.name ?? "");
  const [fromEmail, setFromEmail] = useState(transport?.from_email ?? "");
  const [fromName, setFromName] = useState(transport?.from_name ?? "");
  const [replyTo, setReplyTo] = useState(transport?.reply_to ?? "");
  const [dailyLimit, setDailyLimit] = useState(transport?.daily_limit != null ? String(transport.daily_limit) : "");
  const [apiKey, setApiKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(editing ? "" : "587");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [smtpRejectUnauthorized, setSmtpRejectUnauthorized] = useState(true);
  const [accountId, setAccountId] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const busy = create.isPending || update.isPending;

  const values: TransportFormValues = {
    kind, name, fromEmail, fromName, replyTo, dailyLimit, apiKey, webhookSecret,
    smtpHost, smtpPort, smtpSecure, smtpUsername, smtpPassword, smtpRejectUnauthorized, accountId, apiToken,
  };
  const canSubmit = canSubmitTransport(values, editing);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (editing) {
        await update.mutateAsync({ id: transport.id, patch: transportPatch(values) });
      } else {
        await create.mutateAsync(newTransportBody(values));
      }
      onDone(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  // Required credential fields are required only when credentials are sent.
  const CRED_REQUIRED = editing ? OPTIONAL : REQUIRED;

  return (
    <form
      onSubmit={submit}
      noValidate
      className={editing ? "space-y-4" : "mt-6 space-y-4 rounded-md border border-border p-4"}
    >
      {!editing && <h3 className="text-title font-semibold text-foreground">Add transport</h3>}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${idp}-kind`} className={LABEL}>Provider</label>
          <Select id={`${idp}-kind`} value={kind} onChange={(e) => setKind(e.target.value as TransportKind)} disabled={busy || editing}>
            {(Object.keys(KIND_LABELS) as TransportKind[]).map((k) => (
              <option key={k} value={k}>{KIND_LABELS[k]}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor={`${idp}-name`} className={LABEL}>Name {OPTIONAL}</label>
          <Input id={`${idp}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Receipts" disabled={busy} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${idp}-from-email`} className={LABEL}>From email {REQUIRED}</label>
          <Input id={`${idp}-from-email`} type="email" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="hello@yourdomain.com" disabled={busy} required />
        </div>
        <div>
          <label htmlFor={`${idp}-from-name`} className={LABEL}>From name {OPTIONAL}</label>
          <Input id={`${idp}-from-name`} value={fromName} onChange={(e) => setFromName(e.target.value)} disabled={busy} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${idp}-reply-to`} className={LABEL}>Reply-To {OPTIONAL}</label>
          <Input id={`${idp}-reply-to`} type="email" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} placeholder="support@yourdomain.com" disabled={busy} />
        </div>
        <div>
          <label htmlFor={`${idp}-daily-limit`} className={LABEL}>Daily limit {OPTIONAL}</label>
          <Input id={`${idp}-daily-limit`} type="number" min={1} value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} disabled={busy} />
        </div>
      </div>

      {kind === "cloudflare" && (
        <Notice variant="info">
          Cloudflare Email Service is for transactional mail only. Use it for the transactional route; Claros
          fails any other message routed to it. On Workers with the send_email binding EMAIL, the account id and
          API token can stay empty.
        </Notice>
      )}
      {kind === "smtp" && (
        <Notice variant="info">
          SMTP does not provide delivery feedback. Open, click, bounce, and complaint events will not be tracked.
        </Notice>
      )}

      {editing && (
        <Notice variant="info">
          The stored credentials are kept. Fill in the fields below only to replace them
          {kind === "resend"
            ? "; a field left empty keeps its stored value."
            : `; new credentials replace the stored ones as a whole${kind === "smtp" ? ", so give the host and port again" : ""}.`}
        </Notice>
      )}

      {kind === "resend" && (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${idp}-api-key`} className={LABEL}>API key {CRED_REQUIRED}</label>
            <Input id={`${idp}-api-key`} type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" disabled={busy} required={!editing} />
          </div>
          {editing && (
            <div>
              <label htmlFor={`${idp}-webhook-secret`} className={LABEL}>Webhook signing secret {OPTIONAL}</label>
              <Input id={`${idp}-webhook-secret`} type="password" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} autoComplete="off" disabled={busy} />
            </div>
          )}
          <p className="col-span-2 text-small text-muted-foreground">
            {editing
              ? "A new API key without a signing secret makes Claros add its webhook in Resend again."
              : "Use a Full access key: Claros then adds its delivery webhook in Resend for you, so bounces and complaints are tracked. A Sending access key works too; the card then shows the webhook to add by hand."}
          </p>
        </div>
      )}

      {kind === "smtp" && (
        <>
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <label htmlFor={`${idp}-smtp-host`} className={LABEL}>SMTP host {CRED_REQUIRED}</label>
              <Input id={`${idp}-smtp-host`} value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.example.com" disabled={busy} required={!editing} />
            </div>
            <div>
              <label htmlFor={`${idp}-smtp-port`} className={LABEL}>Port {CRED_REQUIRED}</label>
              <Input id={`${idp}-smtp-port`} type="number" min={1} max={65535} value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} disabled={busy} required={!editing} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${idp}-smtp-username`} className={LABEL}>Username {OPTIONAL}</label>
              <Input id={`${idp}-smtp-username`} value={smtpUsername} onChange={(e) => setSmtpUsername(e.target.value)} autoComplete="off" disabled={busy} />
            </div>
            <div>
              <label htmlFor={`${idp}-smtp-password`} className={LABEL}>Password {OPTIONAL}</label>
              <Input id={`${idp}-smtp-password`} type="password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} autoComplete="off" disabled={busy} />
            </div>
          </div>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 text-body text-foreground">
              <input type="checkbox" checked={smtpSecure} onChange={(e) => setSmtpSecure(e.target.checked)} disabled={busy} className="rounded border-input" />
              Implicit TLS (port 465)
            </label>
            <label className="flex items-center gap-2 text-body text-foreground">
              <input type="checkbox" checked={!smtpRejectUnauthorized} onChange={(e) => setSmtpRejectUnauthorized(!e.target.checked)} disabled={busy} className="rounded border-input" />
              Accept self-signed certificates
            </label>
          </div>
        </>
      )}

      {kind === "cloudflare" && (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${idp}-cf-account`} className={LABEL}>Account id {OPTIONAL}</label>
            <Input id={`${idp}-cf-account`} value={accountId} onChange={(e) => setAccountId(e.target.value)} autoComplete="off" disabled={busy} />
          </div>
          <div>
            <label htmlFor={`${idp}-cf-token`} className={LABEL}>API token {OPTIONAL}</label>
            <Input id={`${idp}-cf-token`} type="password" value={apiToken} onChange={(e) => setApiToken(e.target.value)} autoComplete="off" disabled={busy} />
          </div>
        </div>
      )}

      <FormError message={error} />
      <div className="flex items-center gap-3 pt-1">
        <Button type="submit" disabled={busy || !canSubmit}>
          {busy ? "Saving..." : editing ? "Save transport" : "Add transport"}
        </Button>
        {canCancel && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => onDone(false)}>Cancel</Button>
        )}
      </div>
    </form>
  );
}

const AUTOMATIC = "";

function RoutingSection({
  transports,
  routing,
  effective,
}: {
  transports: TransportItem[];
  routing: TransportRouting;
  effective: TransportRouting;
}) {
  const put = usePutTransportRouting();
  const [defaultId, setDefaultId] = useState(routing.default ?? AUTOMATIC);
  const [transactionalId, setTransactionalId] = useState(routing.transactional ?? AUTOMATIC);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDefaultId(routing.default ?? AUTOMATIC);
    setTransactionalId(routing.transactional ?? AUTOMATIC);
  }, [routing.default, routing.transactional]);

  const byId = (id: string | null) => transports.find((t) => t.id === id);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      const r = await put.mutateAsync({
        default: defaultId === AUTOMATIC ? null : defaultId,
        transactional: transactionalId === AUTOMATIC ? null : transactionalId,
      });
      setWarnings(r.warnings);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const defaultFallback = byId(effective.default);
  return (
    <Section
      title="Routing"
      description="Transactional-topic mail uses the transactional route; all other mail uses the default route."
      configured={null}
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="rt-default" className={LABEL}>Default</label>
            <Select id="rt-default" value={defaultId} onChange={(e) => setDefaultId(e.target.value)} disabled={put.isPending}>
              <option value={AUTOMATIC}>Automatic (oldest transport)</option>
              {transports
                .filter((t) => t.kind !== "cloudflare")
                .map((t) => (
                  <option key={t.id} value={t.id}>{transportLabel(t)}</option>
                ))}
            </Select>
          </div>
          <div>
            <label htmlFor="rt-transactional" className={LABEL}>Transactional</label>
            <Select id="rt-transactional" value={transactionalId} onChange={(e) => setTransactionalId(e.target.value)} disabled={put.isPending}>
              <option value={AUTOMATIC}>Same as default</option>
              {transports.map((t) => (
                <option key={t.id} value={t.id}>{transportLabel(t)}</option>
              ))}
            </Select>
          </div>
        </div>
        {defaultFallback?.kind === "cloudflare" && (
          <Notice>
            The default route currently falls back to a Cloudflare transport. Non-transactional mail will fail until
            another transport is the default.
          </Notice>
        )}
        {warnings.map((w) => (
          <Notice key={w}>{w}</Notice>
        ))}
        <FormError message={error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={put.isPending}>{put.isPending ? "Saving..." : "Save routing"}</Button>
          {saved && <span className="text-small text-success" role="status">Saved.</span>}
        </div>
      </form>
    </Section>
  );
}
