/**
 * Integrate page: get events flowing into Claros.
 *
 *   1. Your first event - polls /v1/ingestion/status every 3 s until an
 *      event arrives, then shows what arrived.
 *   2. Connect your app - server or web page; creates the right key and
 *      shows it once inside ready code.
 *   3. Send a test event - identify + track signed_up with a secret key,
 *      through the real API.
 *
 * Keys are managed in Settings, API keys.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Send } from "lucide-react";
import { useCreateIngestKey } from "../ingestion.js";
import type { CreatedIngestKey } from "../api.js";
import { Button } from "../components/ui/button.js";
import { PageHeader } from "../components/page-header.js";
import { ConnectApp } from "../components/integration/connect-app.js";
import { FirstEventCard, TestEventCard } from "../components/integration/events.js";
import { CreatedKeyBanner } from "../components/integration/api-keys.js";
import { SectionHeading } from "../components/integration/shared.js";

export default function IntegratePage() {
  const create = useCreateIngestKey();
  const [connectKey, setConnectKey] = useState<CreatedIngestKey | null>(null);
  const [testKey, setTestKey] = useState<CreatedIngestKey | null>(null);
  // A secret key made in Connect your app also sends the test event.
  const secret = connectKey?.kind === "secret" ? connectKey : testKey;

  return (
    <div className="mx-auto max-w-[90rem]">
      <PageHeader
        eyebrow="Ingestion"
        title="Integrate"
        subtitle="Get events flowing into Claros: pick where they come from, paste the code, watch the first event arrive."
      />

      <div className="space-y-6">
        <FirstEventCard />
        <ConnectApp created={connectKey} onKey={setConnectKey} />

        {secret ? (
          <TestEventCard secretKey={secret.key} />
        ) : (
          <section className="rounded-lg border border-border bg-card shadow-card p-6">
            <SectionHeading icon={Send} title="Send a test event" />
            <p className="mt-2 text-body text-muted-foreground">
              Send a real signed_up event through the API, to see the whole path work before you change your app.
              It needs a secret key; one labelled Test event key is created for it.
            </p>
            <Button
              size="sm"
              className="mt-3"
              disabled={create.isPending}
              onClick={() => create.mutate({ kind: "secret", label: "Test event key" }, { onSuccess: setTestKey })}
            >
              <Plus size={16} strokeWidth={1.5} />
              {create.isPending ? "Creating..." : "Create a key and send a test event"}
            </Button>
          </section>
        )}
        {testKey && <CreatedKeyBanner created={testKey} onDismiss={() => setTestKey(null)} />}

        <p className="text-body text-muted-foreground">
          All keys, admin keys for CI and AI tools included, are in{" "}
          <Link to="/settings/api-keys" className="text-accent-text underline-offset-2 hover:underline">
            Settings, API keys
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
