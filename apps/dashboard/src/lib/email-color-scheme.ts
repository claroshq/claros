/**
 * Email previews in a chosen color mode.
 *
 * An email's dark design lives in @media (prefers-color-scheme: dark)
 * rules, which a preview frame resolves against the operating system, not
 * against what the operator wants to look at. forceColorScheme rewrites
 * those media features inside <style> blocks so the rendered HTML shows
 * the light or the dark design regardless of the OS and the dashboard
 * theme. Preview only: the stored template is never rewritten.
 */
export type EmailColorScheme = "light" | "dark";

const ALWAYS = "(min-width: 0px)";
const NEVER = "(max-width: 0px)";

export function forceColorScheme(html: string, scheme: EmailColorScheme): string {
  return html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open: string, css: string, close: string) =>
    open +
    css.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi, (_f, s: string) => (s.toLowerCase() === scheme ? ALWAYS : NEVER)) +
    close,
  );
}
