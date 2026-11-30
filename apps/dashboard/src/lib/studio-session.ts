/**
 * Resuming a template studio working copy (kept in sessionStorage per
 * product and template) against the template as it is saved now.
 *
 * A working copy only carries its own source when a change was applied
 * (its undo stack is not empty). Without one, it follows the saved
 * template: a built-in template updated by a Claros upgrade, or a custom
 * template saved from another tab, shows as it is now instead of an old
 * copy flagged "Unsaved changes". Name, width and the chat are kept.
 */
export interface StudioSessionLike {
  source: string;
  width: string;
  name: string;
  messages: unknown[];
  undo: string[];
  /** The saved source this working copy started from; absent in copies made before it was recorded. */
  base?: string;
}

export interface ResumedSession<S extends StudioSessionLike> {
  session: S;
  /** The working copy has changes the saved template does not. */
  restored: boolean;
  /** Its changes were made on an earlier version of the saved template. */
  outdated: boolean;
}

export function resumeStudioSession<S extends StudioSessionLike>(stored: S | null, saved: Omit<S, "messages" | "undo" | "base">): ResumedSession<S> {
  const fresh = { ...saved, messages: [], undo: [], base: saved.source } as unknown as S;
  if (!stored) return { session: fresh, restored: false, outdated: false };
  if (stored.undo.length === 0) {
    return { session: { ...stored, source: saved.source, base: saved.source }, restored: false, outdated: false };
  }
  const restored = stored.source !== saved.source;
  return { session: stored, restored, outdated: restored && stored.base !== undefined && stored.base !== saved.source };
}
