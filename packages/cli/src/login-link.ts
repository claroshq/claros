/**
 * `claros login-link <email>` on Workers: a one-time sign-in link for an
 * existing user, for when no login mail arrives. Like the claim link, the CLI
 * writes only the token's SHA-256 hash (magic_link_tokens) with
 * `wrangler d1 execute`; the Worker's /auth/verify checks it (packages/api,
 * routes/auth.ts hashToken: the same SHA-256 hex, the same 10 minutes).
 */
import { createHash, randomUUID } from "node:crypto";

export const LOGIN_TOKEN_TTL_MS = 10 * 60 * 1000;

/** SQL string literal: SQLite escapes a quote by doubling it. */
const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** The active user with this email, the oldest first (as POST /auth/login picks). */
export function loginUserSql(email: string): string {
  return `SELECT id, tenant_id FROM users WHERE email = ${quote(email)} AND deactivated_at IS NULL ORDER BY created_at IS NULL, created_at LIMIT 1`;
}

export function loginTokenSql(user: { id: string; tenantId: string }, token: string, now: Date): string {
  const hash = createHash("sha256").update(token).digest("hex");
  return (
    "INSERT INTO magic_link_tokens (id, tenant_id, user_id, token_hash, expires_at, created_at) " +
    `VALUES ('${randomUUID()}', ${quote(user.tenantId)}, ${quote(user.id)}, '${hash}', ${now.getTime() + LOGIN_TOKEN_TTL_MS}, ${now.getTime()})`
  );
}
