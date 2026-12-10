import { describe, expect, it } from "vitest";
import {
  canSubmitTransport,
  newTransportBody,
  sendsCredentials,
  transportPatch,
  type TransportFormValues,
} from "../src/pages/settings/transport-form.js";

const form = (over: Partial<TransportFormValues> = {}): TransportFormValues => ({
  kind: "resend",
  name: "StatsRaven",
  fromEmail: " hello@example.com ",
  fromName: "Hello",
  replyTo: "",
  dailyLimit: "80",
  apiKey: "",
  webhookSecret: "",
  smtpHost: "",
  smtpPort: "",
  smtpSecure: false,
  smtpUsername: "",
  smtpPassword: "",
  smtpRejectUnauthorized: true,
  accountId: "",
  apiToken: "",
  ...over,
});

describe("transport form", () => {
  it("edits without credentials, so the stored ones are kept", () => {
    expect(sendsCredentials(form(), true)).toBe(false);
    expect(canSubmitTransport(form(), true)).toBe(true);
    expect(transportPatch(form({ dailyLimit: "200", replyTo: "support@example.com" }))).toEqual({
      name: "StatsRaven",
      from_email: "hello@example.com",
      from_name: "Hello",
      reply_to: "support@example.com",
      daily_limit: 200,
    });
  });

  it("clears optional fields that were emptied", () => {
    expect(transportPatch(form({ name: " ", fromName: "", dailyLimit: "" }))).toMatchObject({
      name: null,
      from_name: null,
      reply_to: null,
      daily_limit: null,
    });
  });

  it("replaces credentials only as a whole set", () => {
    // A webhook secret alone can be sent: the API keeps the stored Resend key.
    expect(canSubmitTransport(form({ webhookSecret: "whsec" }), true)).toBe(true);
    expect(transportPatch(form({ webhookSecret: "whsec" }))).toMatchObject({ api_key: undefined, webhook_secret: "whsec" });
    expect(transportPatch(form({ apiKey: "re_new" }))).toMatchObject({ api_key: "re_new", webhook_secret: undefined });
    // SMTP: a new password needs the host and port again.
    const smtp = form({ kind: "smtp", smtpPassword: "pw" });
    expect(canSubmitTransport(smtp, true)).toBe(false);
    expect(transportPatch({ ...smtp, smtpHost: "smtp.example.com", smtpPort: "587" })).toMatchObject({
      host: "smtp.example.com",
      port: 587,
      password: "pw",
    });
    expect(transportPatch(form({ kind: "smtp" }))).not.toHaveProperty("host");
  });

  it("requires credentials when adding", () => {
    expect(canSubmitTransport(form(), false)).toBe(false);
    expect(canSubmitTransport(form({ fromEmail: "", apiKey: "re_x" }), false)).toBe(false);
    expect(newTransportBody(form({ apiKey: "re_x" }))).toMatchObject({
      kind: "resend",
      from_email: "hello@example.com",
      api_key: "re_x",
    });
    // Cloudflare on Workers may add without account id and token.
    expect(canSubmitTransport(form({ kind: "cloudflare" }), false)).toBe(true);
  });
});
