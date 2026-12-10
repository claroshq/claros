/**
 * "Skip for now" on Getting started: while set, Home does not send an
 * unfinished install to /setup (the Home banner still links there).
 */
const KEY = "claros-home-setup-dismissed";

export function readSetupDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSetupDismissed(v: boolean): void {
  try {
    if (v) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}
