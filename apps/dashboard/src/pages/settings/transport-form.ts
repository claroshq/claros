/**
 * Request bodies for the transport form (Settings > Transports), add and edit.
 *
 * The API never returns credentials, so the edit form starts with empty
 * credential fields: left empty, nothing is sent and the stored credentials
 * are kept; filled in, they replace the stored ones as a whole. Resend is the
 * exception: the API keeps a stored field it is not given, so a webhook
 * secret can be sent without the API key.
 *
 * Adding a Resend transport sends no webhook secret: Claros registers its
 * delivery webhook in Resend itself (the card shows the result).
 */
import type { NewTransportInput, TransportKind, TransportPatch } from "../../api.js";

export interface TransportFormValues {
  kind: TransportKind;
  name: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  dailyLimit: string;
  apiKey: string;
  webhookSecret: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: boolean;
  smtpUsername: string;
  smtpPassword: string;
  smtpRejectUnauthorized: boolean;
  accountId: string;
  apiToken: string;
}

const opt = (v: string) => (v.trim() === "" ? undefined : v.trim());

/** True when the form sends credentials: always when adding, when any was typed when editing. */
export function sendsCredentials(v: TransportFormValues, editing: boolean): boolean {
  if (!editing) return true;
  if (v.kind === "resend") return v.apiKey !== "" || v.webhookSecret !== "";
  if (v.kind === "smtp") {
    return v.smtpHost.trim() !== "" || v.smtpPort.trim() !== "" || v.smtpUsername !== "" || v.smtpPassword !== "";
  }
  return v.accountId.trim() !== "" || v.apiToken !== "";
}

/** True when the form has what the API requires. */
export function canSubmitTransport(v: TransportFormValues, editing: boolean): boolean {
  if (v.fromEmail.trim() === "") return false;
  if (!sendsCredentials(v, editing)) return true;
  if (v.kind === "resend") return editing || v.apiKey !== "";
  if (v.kind === "smtp") return v.smtpHost.trim() !== "" && v.smtpPort.trim() !== "";
  return true;
}

function credentials(v: TransportFormValues): Partial<NewTransportInput> {
  if (v.kind === "resend") return { api_key: v.apiKey === "" ? undefined : v.apiKey, webhook_secret: opt(v.webhookSecret) };
  if (v.kind === "smtp") {
    return {
      host: v.smtpHost.trim(),
      port: Number(v.smtpPort),
      secure: v.smtpSecure,
      username: opt(v.smtpUsername),
      password: v.smtpPassword === "" ? undefined : v.smtpPassword,
      reject_unauthorized: v.smtpRejectUnauthorized,
    };
  }
  return { account_id: opt(v.accountId), api_token: opt(v.apiToken) };
}

/** PATCH body: every display field (empty clears it), credentials only when entered. */
export function transportPatch(v: TransportFormValues): TransportPatch {
  return {
    name: opt(v.name) ?? null,
    from_email: v.fromEmail.trim(),
    from_name: opt(v.fromName) ?? null,
    reply_to: opt(v.replyTo) ?? null,
    daily_limit: v.dailyLimit.trim() === "" ? null : Number(v.dailyLimit),
    ...(sendsCredentials(v, true) ? credentials(v) : {}),
  };
}

/** POST body for a new transport. */
export function newTransportBody(v: TransportFormValues): NewTransportInput {
  const { from_email, ...rest } = transportPatch(v);
  const body: NewTransportInput = { kind: v.kind, from_email: from_email ?? "", ...rest, ...credentials(v) };
  if (v.kind === "resend") delete body.webhook_secret;
  return body;
}
