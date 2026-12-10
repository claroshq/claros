/**
 * Connect your app: one question (where do events come from?), then the
 * right key is created and shown once, inside code that already has it.
 *
 *   My server    a secret key, with a Node and a curl example
 *   A web page   a publishable key limited to the site's origin, with the
 *                browser snippet
 *
 * Used by the Integrate page and the Getting started wizard. `onKey`
 * reports the new key, so the caller can send a test event with a secret
 * one.
 */
import { useMemo, useState } from "react";
import { Globe, Plug, Server } from "lucide-react";
import { useCreateIngestKey } from "../../ingestion.js";
import type { CreatedIngestKey } from "../../api.js";
import { Button } from "../ui/button.js";
import { Input } from "../ui/input.js";
import { CodeBlock } from "../code-block.js";
import { cn } from "@/lib/utils";
import { CreatedKeyBanner } from "./api-keys.js";
import { SectionHeading } from "./shared.js";
import { browserSnippet, curlSnippet, nodeSnippet, parseOrigin } from "./snippets.js";

type Source = "server" | "web";

export function ConnectApp({
  created,
  onKey,
  framed = true,
}: {
  /** The key created here (kept by the caller, so it survives a remount). */
  created: CreatedIngestKey | null;
  onKey: (key: CreatedIngestKey | null) => void;
  /** Draw the card frame and heading (false inside the wizard's step). */
  framed?: boolean;
}) {
  const create = useCreateIngestKey();
  const [source, setSource] = useState<Source>(created?.kind === "publishable" ? "web" : "server");
  const [site, setSite] = useState("");
  const [siteError, setSiteError] = useState<string | null>(null);
  const [tab, setTab] = useState<"node" | "curl">("node");
  const origin = window.location.origin;

  const keyForSource = created && (source === "web" ? created.kind === "publishable" : created.kind === "secret") ? created : null;
  const code = useMemo(() => {
    const k = keyForSource?.key ?? null;
    if (source === "web") return browserSnippet(origin, k);
    return tab === "node" ? nodeSnippet(origin, k) : curlSnippet(origin, k);
  }, [source, tab, origin, keyForSource]);

  function createServerKey() {
    create.mutate({ kind: "secret", label: "Server events" }, { onSuccess: (k) => onKey(k) });
  }

  function createWebKey() {
    const parsed = parseOrigin(site);
    if (!parsed) {
      setSiteError("Enter your site's address, for example app.example.com.");
      return;
    }
    setSiteError(null);
    create.mutate(
      { kind: "publishable", label: `Web: ${new URL(parsed).host}`, allowed_origins: [parsed] },
      { onSuccess: (k) => onKey(k) },
    );
  }

  const body = (
    <>
      <p className={cn("text-body text-muted-foreground", framed && "mt-1")}>
        Claros starts flows from events your app sends: who signed up, what they did. Where will you send them from?
      </p>
      <div role="radiogroup" aria-label="Where events come from" className="mt-4 grid gap-3 sm:grid-cols-2">
        <Choice
          selected={source === "server"}
          onSelect={() => setSource("server")}
          icon={Server}
          title="My server"
          badge="Recommended"
          text="Your backend calls Claros when something happens. Works for every event, including ones a browser never sees (payments, cron jobs)."
        />
        <Choice
          selected={source === "web"}
          onSelect={() => setSource("web")}
          icon={Globe}
          title="A web page"
          text="A script tag in your site sends events from the visitor's browser. Quick to add when you have no backend to change."
        />
      </div>

      <div className="mt-5">
        {source === "server" ? (
          keyForSource ? null : (
            <div>
              <p className="text-body text-muted-foreground">
                This creates a <span className="text-foreground">secret key</span>. It can only send events. Keep it on
                your server, in an environment variable; never put it in browser code.
              </p>
              <Button size="sm" className="mt-3" onClick={createServerKey} disabled={create.isPending}>
                {create.isPending ? "Creating..." : "Create a secret key"}
              </Button>
            </div>
          )
        ) : keyForSource ? null : (
          <div>
            <p className="text-body text-muted-foreground">
              This creates a <span className="text-foreground">publishable key</span>. It is safe in a web page: it can
              only send events, and only from your site.
            </p>
            <div className="mt-3 flex flex-wrap items-start gap-2">
              <div>
                <label htmlFor="connect-site" className="sr-only">Your site</label>
                <Input
                  id="connect-site"
                  value={site}
                  onChange={(e) => setSite(e.target.value)}
                  placeholder="app.example.com"
                  className="w-72"
                  disabled={create.isPending}
                />
              </div>
              <Button size="sm" onClick={createWebKey} disabled={create.isPending || site.trim() === ""}>
                {create.isPending ? "Creating..." : "Create a publishable key"}
              </Button>
            </div>
            {siteError && <p className="mt-2 text-body text-danger">{siteError}</p>}
          </div>
        )}
        {create.isError && (
          <p className="mt-2 text-body text-danger">
            {create.error instanceof Error ? create.error.message : "Could not create the key."}
          </p>
        )}
      </div>

      {keyForSource && (
        <div className="mt-2">
          <CreatedKeyBanner created={keyForSource} onDismiss={() => onKey(null)} />
        </div>
      )}

      <div className="mt-5">
        {source === "server" ? (
          <>
            <div role="tablist" aria-label="Example" className="mb-2 flex gap-1">
              {(["node", "curl"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-small font-medium transition-colors duration-(--dur-fast) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    tab === t ? "bg-sunken text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t === "node" ? "Node.js" : "curl"}
                </button>
              ))}
            </div>
            <CodeBlock id={`connect-${tab}`} code={code} />
            <p className="mt-2 text-body text-muted-foreground">
              Call identify when a user signs up or changes their email, and track for what they do. Any language that
              can POST JSON works the same way.
            </p>
          </>
        ) : (
          <>
            <CodeBlock id="connect-browser" code={code} />
            <p className="mt-2 text-body text-muted-foreground">
              Paste it before the closing body tag, and replace user_123 and the email with your signed-in user.
            </p>
          </>
        )}
      </div>
    </>
  );

  if (!framed) return body;
  return (
    <section className="rounded-lg border border-border bg-card shadow-card p-6">
      <SectionHeading icon={Plug} title="Connect your app" />
      {body}
    </section>
  );
}

function Choice({
  selected,
  onSelect,
  icon: Icon,
  title,
  badge,
  text,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: typeof Server;
  title: string;
  badge?: string;
  text: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex gap-3 rounded-md border p-4 text-left transition-colors duration-(--dur-fast) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-accent bg-accent-soft" : "border-border hover:bg-hover",
      )}
    >
      <Icon size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-muted-foreground" />
      <span>
        <span className="flex items-center gap-2 text-body font-medium text-foreground">
          {title}
          {badge && <span className="text-caption font-normal text-muted-foreground">{badge}</span>}
        </span>
        <span className="mt-1 block text-body text-muted-foreground">{text}</span>
      </span>
    </button>
  );
}
