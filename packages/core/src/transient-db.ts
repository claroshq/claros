/**
 * Short D1 connection failures. Cloudflare documents these errors as safe to
 * send again; a query that fails this way may or may not have been applied, so
 * only retry work that is safe to repeat.
 */
const TRANSIENT_D1 = /Network connection lost|storage caused object to be reset|reset because its code was updated/i;

/** True when the error, or one of its causes, is a short D1 connection failure. */
export function isTransientDbError(err: unknown): boolean {
  let e: unknown = err;
  for (let depth = 0; depth < 5 && e !== undefined && e !== null; depth++) {
    if (TRANSIENT_D1.test(e instanceof Error ? e.message : String(e))) return true;
    e = e instanceof Error ? e.cause : undefined;
  }
  return false;
}

/** Run `fn`; after a short D1 connection failure run it again, at most twice. `fn` must be safe to repeat. */
export async function retryTransientDb<T>(fn: () => Promise<T>, delaysMs: readonly number[] = [100, 400]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const delay = delaysMs[attempt];
      if (delay === undefined || !isTransientDbError(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
