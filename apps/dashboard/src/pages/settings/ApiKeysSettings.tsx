/**
 * Settings / API keys: every key of this product, what each kind is for,
 * create (secret, publishable, admin with scopes), origins, revoke.
 * Connecting an app for the first time is easier from Getting started or
 * Integrate, which create the right key inside ready code.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useIngestKeys } from "../../ingestion.js";
import type { CreatedIngestKey } from "../../api.js";
import { Skeleton } from "../../components/ui/skeleton.js";
import { KeysCard } from "../../components/integration/api-keys.js";

export default function ApiKeysSettings() {
  const { data, isLoading } = useIngestKeys();
  const [created, setCreated] = useState<CreatedIngestKey | null>(null);
  if (isLoading) return <Skeleton className="h-64 w-full rounded-lg" />;
  return (
    <div className="flex flex-col gap-4">
      <KeysCard
        keys={data?.keys ?? []}
        created={created}
        onCreated={setCreated}
        onDismissCreated={() => setCreated(null)}
      />
      <p className="text-body text-muted-foreground">
        Connecting an app?{" "}
        <Link to="/integrate" className="text-accent-text underline-offset-2 hover:underline">
          Integrate
        </Link>{" "}
        creates the right key and gives you code with it filled in.
      </p>
    </div>
  );
}
