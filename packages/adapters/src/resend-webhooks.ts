/**
 * Resend webhook management: Claros registers its own delivery webhook in
 * the user's Resend account, so nobody has to copy a URL or a signing secret.
 *
 * API (https://resend.com/docs/api-reference/webhooks):
 *   POST   /webhooks        { endpoint, events }  -> { id, signing_secret }
 *   GET    /webhooks        ?limit&after          -> { has_more, data: [{ id, endpoint, events, status }] }
 *   GET    /webhooks/:id                          -> { id, endpoint, events, signing_secret, ... }
 *   DELETE /webhooks/:id                          -> { id, deleted }
 *
 * Only a "Full access" key may call these. A "Sending access" key gets
 * 401 restricted_api_key; that comes back as `forbidden` so the caller can
 * fall back to the manual setup (show the URL, paste the secret).
 */

const RESEND_WEBHOOKS_URL = "https://api.resend.com/webhooks";

/** The Resend events the webhook route handles (packages/api routes/webhooks/resend.ts). */
export const RESEND_WEBHOOK_EVENTS = [
  "email.delivered",
  "email.opened",
  "email.clicked",
  "email.bounced",
  "email.complained",
] as const;

export type ResendWebhookResult =
  | { ok: true; webhookId: string; signingSecret: string; reused: boolean }
  | { ok: false; reason: "forbidden" | "error"; message: string };

interface ListItem {
  id: string;
  endpoint: string;
}

async function call(apiKey: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${RESEND_WEBHOOKS_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
}

async function failure(res: Response): Promise<{ ok: false; reason: "forbidden" | "error"; message: string }> {
  let message = `Resend answered ${res.status}.`;
  try {
    const body = (await res.json()) as { message?: string };
    if (body?.message) message = body.message;
  } catch {
    // no JSON body
  }
  return { ok: false, reason: res.status === 401 || res.status === 403 ? "forbidden" : "error", message };
}

/** Find a webhook already pointing at endpoint (pages through the list). */
async function findByEndpoint(apiKey: string, endpoint: string): Promise<ListItem | null | Response> {
  let after: string | undefined;
  for (let page = 0; page < 20; page++) {
    const res = await call(apiKey, `?limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`);
    if (!res.ok) return res;
    const body = (await res.json()) as { has_more?: boolean; data?: ListItem[] };
    const items = body.data ?? [];
    const hit = items.find((w) => w.endpoint === endpoint);
    if (hit) return hit;
    if (!body.has_more || items.length === 0) return null;
    after = items[items.length - 1]!.id;
  }
  return null;
}

/**
 * Make sure a webhook for endpoint exists in the Resend account and return
 * its signing secret. An existing webhook for the same endpoint is reused,
 * so saving twice does not register two webhooks.
 */
export async function ensureResendWebhook(apiKey: string, endpoint: string): Promise<ResendWebhookResult> {
  try {
    const existing = await findByEndpoint(apiKey, endpoint);
    if (existing instanceof Response) return failure(existing);
    if (existing) {
      const res = await call(apiKey, `/${encodeURIComponent(existing.id)}`);
      if (!res.ok) return failure(res);
      const body = (await res.json()) as { id: string; signing_secret?: string };
      if (body.signing_secret) {
        return { ok: true, webhookId: body.id, signingSecret: body.signing_secret, reused: true };
      }
    }
    const res = await call(apiKey, "", {
      method: "POST",
      body: JSON.stringify({ endpoint, events: RESEND_WEBHOOK_EVENTS }),
    });
    if (!res.ok) return failure(res);
    const body = (await res.json()) as { id?: string; signing_secret?: string };
    if (!body.id || !body.signing_secret) {
      return { ok: false, reason: "error", message: "Resend did not return a signing secret." };
    }
    return { ok: true, webhookId: body.id, signingSecret: body.signing_secret, reused: false };
  } catch (err) {
    return { ok: false, reason: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

/** Delete a webhook Claros registered. Best effort: true when Resend confirmed it. */
export async function deleteResendWebhook(apiKey: string, webhookId: string): Promise<boolean> {
  try {
    const res = await call(apiKey, `/${encodeURIComponent(webhookId)}`, { method: "DELETE" });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
