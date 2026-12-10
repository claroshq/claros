/**
 * API keys: what each kind is for, the keys table (origins editor, revoke)
 * and the one-time reveal of a new key. Used by Settings, API keys.
 *
 * The raw key is shown exactly once, in CreatedKeyBanner; only its hash is
 * stored.
 */
import { Fragment, useEffect, useRef, useState } from "react";
import { Check, Copy, KeyRound, Plus, X } from "lucide-react";
import { useCreateIngestKey, useRevokeIngestKey, useUpdateIngestKey } from "../../ingestion.js";
import { ADMIN_KEY_SCOPES, type CreatedIngestKey, type IngestKey } from "../../api.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { useCopy } from "../code-block.js";
import { SectionHeading, formatTimestamp } from "./shared.js";

export function CreatedKeyBanner({ created, onDismiss }: { created: CreatedIngestKey; onDismiss: () => void }) {
  const { copied, copy } = useCopy();
  // The key is shown once: bring it into view wherever it was created from.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [created.key]);
  return (
    <div ref={ref} role="status" className="rounded-md border border-success bg-success-soft p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-body font-medium text-foreground">
            {created.kind === "publishable" ? "Publishable" : created.kind === "admin" ? "Admin" : "Secret"} key created
          </p>
          <p className="mt-1 text-body text-foreground">
            Copy it now. For your security it is stored as a hash and will
            never be shown again.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <code className="rounded-md bg-card px-3 py-2 font-mono text-small text-foreground">
              {created.key}
            </code>
            <Button variant="secondary" size="sm" onClick={() => copy("newkey", created.key)}>
              {copied === "newkey" ? (
                <Check size={16} strokeWidth={1.5} />
              ) : (
                <Copy size={16} strokeWidth={1.5} />
              )}
              {copied === "newkey" ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-(--dur-fast) hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}

function OriginsEditor({ apiKey }: { apiKey: IngestKey }) {
  const update = useUpdateIngestKey();
  const [text, setText] = useState(apiKey.allowed_origins.join("\n"));

  function save() {
    const origins = text
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    update.mutate(
      { id: apiKey.id, allowed_origins: origins },
      {
        onError: () => {
          /* surfaced via update.error below */
        },
      },
    );
  }

  return (
    <div className="py-2">
      <label
        htmlFor={`origins-${apiKey.id}`}
        className="mb-1.5 block text-body font-medium text-foreground"
      >
        Allowed origins
      </label>
      <p className="mb-2 text-body text-muted-foreground">
        One origin per line, for example https://app.example.com. Browsers on
        other origins are rejected. Leave empty to allow any origin.
      </p>
      <textarea
        id={`origins-${apiKey.id}`}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="https://app.example.com"
        className="w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-small text-foreground placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {update.isError && (
        <p className="mt-2 text-body text-danger">
          {update.error instanceof Error ? update.error.message : "Could not save origins."}
        </p>
      )}
      <div className="mt-2">
        <Button size="sm" variant="secondary" onClick={save} disabled={update.isPending}>
          {update.isPending ? "Saving..." : "Save origins"}
        </Button>
      </div>
    </div>
  );
}

/** The three key kinds, in the order a new install needs them. */
const KEY_KINDS = [
  {
    kind: "secret",
    title: "Secret key",
    prefix: "clr_sk_",
    where: "your backend (an environment variable). Never in browser code, a mobile app or a public repo.",
    can: "send events (identify, track) at up to 3000 requests a minute.",
    button: "Secret key",
  },
  {
    kind: "publishable",
    title: "Publishable key",
    prefix: "clr_pk_",
    where: "a web page, in the browser snippet. Safe to expose.",
    can: "send events and nothing else, at up to 300 requests a minute; can be limited to your sites' origins.",
    button: "Publishable key",
  },
  {
    kind: "admin",
    title: "Admin key",
    prefix: "clr_ak_",
    where: "CI, scripts and AI tools (the claros CLI, MCP).",
    can: "manage this product through the API (config, messages, contacts, suppressions) within the scopes you pick. Never sends events. Owners only.",
    button: "Admin key",
  },
] as const;

export function KeysCard({
  keys,
  created,
  onCreated,
  onDismissCreated,
}: {
  keys: IngestKey[];
  /** A key created from this card, shown here once. */
  created: CreatedIngestKey | null;
  onCreated: (k: CreatedIngestKey) => void;
  onDismissCreated: () => void;
}) {
  const create = useCreateIngestKey();
  const revoke = useRevokeIngestKey();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminLabel, setAdminLabel] = useState("");
  const [adminScopes, setAdminScopes] = useState<Set<string>>(new Set(["config", "suppressions", "messages", "contacts:read"]));

  function createKey(kind: "publishable" | "secret") {
    create.mutate(
      { kind },
      { onSuccess: (created) => onCreated(created) },
    );
  }

  function createAdminKey() {
    create.mutate(
      { kind: "admin", label: adminLabel.trim() || undefined, scopes: [...adminScopes] },
      {
        onSuccess: (created) => {
          setAdminOpen(false);
          setAdminLabel("");
          onCreated(created);
        },
      },
    );
  }

  return (
    <section className="rounded-lg border border-border bg-card shadow-card p-6">
      <SectionHeading icon={KeyRound} title="API keys" />
      <p className="mt-1 text-body text-muted-foreground">
        Three kinds, for three places. Most installs need one secret key, for the backend that sends events.
      </p>
      <ul className="mt-4 divide-y divide-border rounded-md border border-border">
        {KEY_KINDS.map((k) => (
          <li key={k.kind} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-body font-medium text-foreground">
                {k.title}
                <span className="font-mono text-caption text-muted-foreground">{k.prefix}...</span>
              </p>
              <p className="mt-1 text-body text-muted-foreground">
                <span className="text-foreground">Where:</span> {k.where}{" "}
                <span className="text-foreground">Can:</span> {k.can}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => (k.kind === "admin" ? setAdminOpen((v) => !v) : createKey(k.kind))}
              disabled={create.isPending}
            >
              <Plus size={16} strokeWidth={1.5} />
              {k.button}
            </Button>
          </li>
        ))}
      </ul>

      {created && (
        <div className="mt-4">
          <CreatedKeyBanner created={created} onDismiss={onDismissCreated} />
        </div>
      )}

      {adminOpen && (
        <div className="mt-4 rounded-md border border-border bg-secondary p-4">
          <p className="text-body text-foreground">
            Admin keys call the management API (config, suppressions, approvals)
            from your backend or CI. Owners only. Pick the scopes it needs.
          </p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {ADMIN_KEY_SCOPES.map((scope) => (
              <label key={scope} className="flex items-center gap-2 text-body text-foreground">
                <input
                  type="checkbox"
                  checked={adminScopes.has(scope)}
                  onChange={() =>
                    setAdminScopes((prev) => {
                      const next = new Set(prev);
                      if (next.has(scope)) next.delete(scope);
                      else next.add(scope);
                      return next;
                    })
                  }
                  className="h-4 w-4 accent-(--accent-deep)"
                />
                <span className="font-mono text-small">{scope}</span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input
              value={adminLabel}
              onChange={(e) => setAdminLabel(e.target.value)}
              placeholder="Label (e.g. CI deploy)"
              className="h-8 w-64 rounded-md border border-border bg-card px-2.5 text-body text-foreground"
            />
            <Button size="sm" onClick={createAdminKey} disabled={create.isPending || adminScopes.size === 0}>
              Create admin key
            </Button>
          </div>
        </div>
      )}

      {create.isError && (
        <p className="mt-3 text-body text-danger">
          {create.error instanceof Error ? create.error.message : "Could not create the key."}
        </p>
      )}

      {keys.length === 0 ? (
        <p className="mt-6 text-body text-muted-foreground">
          No keys yet. Create a secret key to send events from your backend.
        </p>
      ) : (
        <div className="mt-4">
          <Table framed={false}>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Origins</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => (
                <Fragment key={k.id}>
                  <TableRow>
                    <TableCell className="font-mono text-small text-muted-foreground">
                      {k.prefix}...
                    </TableCell>
                    <TableCell>
                      <Badge variant={k.kind === "publishable" ? "accent" : "neutral"}>
                        {k.kind}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-body text-foreground">
                      {k.label ?? <span className="text-subtle-foreground">-</span>}
                    </TableCell>
                    <TableCell className="text-body text-muted-foreground">
                      {k.kind === "admin" ? (
                        <span className="font-mono text-caption">{(k.scopes ?? []).join(", ")}</span>
                      ) : k.kind !== "publishable" ? (
                        <span className="text-subtle-foreground">-</span>
                      ) : k.allowed_origins.length === 0 ? (
                        "Any"
                      ) : (
                        k.allowed_origins.length
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-small text-muted-foreground">
                      {formatTimestamp(k.last_used_at)}
                    </TableCell>
                    <TableCell>
                      {k.revoked_at ? (
                        <Badge variant="muted">revoked</Badge>
                      ) : (
                        <Badge variant="success">active</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {k.kind === "publishable" && !k.revoked_at && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingId(editingId === k.id ? null : k.id)}
                          >
                            Origins
                          </Button>
                        )}
                        {!k.revoked_at && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => revoke.mutate(k.id)}
                            disabled={revoke.isPending}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  {editingId === k.id && (
                    <TableRow>
                      <TableCell colSpan={7} className="bg-sunken">
                        <OriginsEditor apiKey={k} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
