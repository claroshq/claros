/**
 * Code the dashboard shows for sending events to Claros: a server call
 * (Node fetch or curl) with a secret key, or the browser snippet with a
 * publishable key. Each identifies a user, then tracks `signed_up`, the
 * event the library welcome flow starts on.
 *
 * Without a key the placeholder names the kind of key that goes there.
 */

export const SECRET_PLACEHOLDER = "clr_sk_YOUR_SECRET_KEY";
export const PUBLISHABLE_PLACEHOLDER = "clr_pk_YOUR_PUBLISHABLE_KEY";

/** Node 18+ fetch, no SDK. */
export function nodeSnippet(origin: string, key: string | null): string {
  return [
    `const CLAROS = "${origin}";`,
    `const KEY = "${key ?? SECRET_PLACEHOLDER}"; // keep it on your server, e.g. process.env.CLAROS_KEY`,
    "",
    "async function claros(path, body) {",
    "  const res = await fetch(`${CLAROS}/v1/${path}`, {",
    '    method: "POST",',
    '    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },',
    "    body: JSON.stringify(body),",
    "  });",
    "  if (!res.ok) throw new Error(`claros ${path} failed: ${res.status}`);",
    "}",
    "",
    "// When a user signs up:",
    'await claros("identify", { userId: user.id, traits: { email: user.email, name: user.name } });',
    'await claros("track", { userId: user.id, event: "signed_up" });',
  ].join("\n");
}

/** The same two calls with curl. */
export function curlSnippet(origin: string, key: string | null): string {
  const k = key ?? SECRET_PLACEHOLDER;
  return [
    `curl -X POST ${origin}/v1/identify \\`,
    `  -H "Authorization: Bearer ${k}" \\`,
    '  -H "Content-Type: application/json" \\',
    `  -d '{"userId": "user_123", "traits": {"email": "user@example.com"}}'`,
    "",
    `curl -X POST ${origin}/v1/track \\`,
    `  -H "Authorization: Bearer ${k}" \\`,
    '  -H "Content-Type: application/json" \\',
    `  -d '{"userId": "user_123", "event": "signed_up"}'`,
  ].join("\n");
}

/** The stub + claros.js snippet for a web page, before </body>. */
export function browserSnippet(origin: string, key: string | null): string {
  return [
    "<script>",
    "  window.claros = window.claros || function () {",
    "    (window.claros.q = window.claros.q || []).push(arguments);",
    "  };",
    "</script>",
    `<script async src="${origin}/claros.js"></script>`,
    "<script>",
    `  claros("init", "${key ?? PUBLISHABLE_PLACEHOLDER}", { endpoint: "${origin}" });`,
    "  // After sign-up, with your own user id and email:",
    '  claros("identify", "user_123", { email: "user@example.com" });',
    '  claros("track", "signed_up");',
    "</script>",
  ].join("\n");
}

/**
 * A bare web origin (scheme://host[:port]) from what the user typed, or
 * null. "app.example.com" becomes "https://app.example.com".
 */
export function parseOrigin(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    return url.origin;
  } catch {
    return null;
  }
}
