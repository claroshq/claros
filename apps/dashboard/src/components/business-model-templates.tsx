/**
 * Start from a business-model template: installs a set of draft flows
 * matched to how the SaaS charges (free preview, freemium, time-limited
 * trial). They are drafts; nothing sends until each is compiled and
 * activated. Shown in the Flows empty state.
 */
import { useState } from "react";
import { useApplyTemplate, useTemplates } from "../settings.js";
import type { FlowApiError } from "../api.js";
import { Button } from "./ui/button.js";
import { Select } from "./ui/select.js";

function errorMessage(err: unknown): string {
  if (err !== null && typeof err === "object" && "kind" in err) {
    const apiErr = err as FlowApiError;
    if (apiErr.kind === "validation") return apiErr.issues.map((i) => i.message).join("; ");
    return apiErr.message;
  }
  return err instanceof Error ? err.message : "An unexpected error occurred.";
}

export function BusinessModelTemplates() {
  const templates = useTemplates();
  const apply = useApplyTemplate();
  const [templateId, setTemplateId] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleApply() {
    if (!templateId) return;
    setNote(null);
    setError(null);
    apply.mutate(templateId, {
      onSuccess: (data) =>
        setNote(`Applied "${data.template_name}": ${data.flows_created.length} draft flows created.`),
      onError: (err) => setError(errorMessage(err)),
    });
  }

  return (
    <div className="mx-auto mt-6 max-w-xl text-left">
      <p className="text-body font-medium text-foreground">Or start from a template</p>
      <p className="mt-1 text-body text-muted-foreground">
        A business-model template installs a set of draft flows matched to how your SaaS charges. Nothing sends until
        you compile and activate them.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="w-72">
          <Select
            aria-label="Business model template"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            disabled={apply.isPending || templates.isLoading}
          >
            <option value="">{templates.isLoading ? "Loading templates..." : "Choose a template"}</option>
            {(templates.data?.templates ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.flow_count} flows)
              </option>
            ))}
          </Select>
        </div>
        <Button variant="outline" size="sm" disabled={!templateId || apply.isPending} onClick={handleApply}>
          {apply.isPending ? "Applying..." : "Apply template"}
        </Button>
      </div>
      {templateId && (
        <p className="mt-2 text-small text-muted-foreground">
          {(templates.data?.templates ?? []).find((t) => t.id === templateId)?.description}
        </p>
      )}
      {note && <p className="mt-3 text-body text-success" role="status">{note}</p>}
      {error && <p className="mt-3 text-body text-danger" role="alert">{error}</p>}
    </div>
  );
}
