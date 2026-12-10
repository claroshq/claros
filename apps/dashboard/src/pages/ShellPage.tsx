/**
 * Authenticated shell layout.
 *
 * One chrome column, no top header. The sidebar owns everything persistent:
 * the brand lockup at the top, navigation in the middle, and a footer with
 * the theme toggle, the signed-in user, and sign out. A horizontal header
 * across the content column would spend the scarce axis (vertical space in
 * a data tool) to hold three small controls; the footer puts them where
 * every comparable product puts identity.
 *
 * Multi-product instances: a product switcher sits under the lockup at the
 * top of the sidebar when the user can act on more than one product; its
 * "All products" entry opens the full-screen picker (/products).
 *
 * On mobile (<lg) the sidebar becomes an overlay triggered by a hamburger
 * button in a slim top bar. Tapping a nav link or the backdrop closes it.
 *
 * Navigation is driven by the NAV_GROUPS array. Activating a future
 * destination is a one-line change (set enabled: true and add the route).
 */
import React, { useCallback, useEffect, useState } from "react";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import {
  Home,
  Workflow,
  Activity,
  Users,
  Inbox,
  BookOpen,
  BarChart3,
  Plug,
  Bot,
  Send,
  Menu,
  X,
  LayoutTemplate,
  Rocket,
} from "lucide-react";
import { BrandLockup } from "../components/brand-lockup.js";
import { UserMenu } from "../components/user-menu.js";
import { ProductSwitcher } from "../components/product-switcher.js";
import { useSetupProgress } from "../setup-progress.js";
import { useHomePendingMessages } from "../home.js";
import type { MeResponse } from "../api.js";

// ---------------------------------------------------------------------------
// Navigation configuration
// ---------------------------------------------------------------------------

interface NavItem {
  label: string;
  path: string;
  icon: React.ElementType;
  /** When false the item renders muted and is not clickable or focusable. */
  enabled: boolean;
}

/**
 * Grouped by how often an operator opens each destination once setup is
 * done, not by the order setup happens in:
 *   1. Daily work: Home and the approval queue (flows default to manual
 *      review, so Approvals is the screen opened most).
 *   2. Building: flows and the content they draw on.
 *   3. Watching: audience, delivery and reporting.
 *   4. Setup: integration and settings, visited rarely after day one.
 * Before setup is complete, Home's setup checklist links to Integrate.
 * Settings lives in the user menu at the foot of the sidebar, with the
 * theme, Documentation and Log out.
 * The first group has no heading; the rest carry a micro label, which
 * scans faster than bare dividers once the list passes a dozen items.
 */
interface NavGroup {
  heading: string | null;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  { heading: null, items: [
    { label: "Home", path: "/home", icon: Home, enabled: true },
    { label: "Approvals", path: "/approvals", icon: Inbox, enabled: true },
  ] },
  { heading: "Build", items: [
    { label: "Flows", path: "/flows", icon: Workflow, enabled: true },
    { label: "Templates", path: "/templates", icon: LayoutTemplate, enabled: true },
    { label: "Knowledge Base", path: "/kb", icon: BookOpen, enabled: true },
  ] },
  { heading: "Monitor", items: [
    { label: "People", path: "/people", icon: Users, enabled: true },
    { label: "Lifecycle", path: "/lifecycle", icon: Activity, enabled: true },
    { label: "Sent Mail", path: "/sent", icon: Send, enabled: true },
    { label: "Analytics", path: "/analytics", icon: BarChart3, enabled: true },
  ] },
  { heading: "Setup", items: [
    { label: "Getting started", path: "/setup", icon: Rocket, enabled: true },
    { label: "Integrate", path: "/integrate", icon: Plug, enabled: true },
    { label: "Connect your AI", path: "/connect-ai", icon: Bot, enabled: true },
  ] },
];

/**
 * Pending-approval count for the Approvals nav badge. Shares Home's query
 * (same key, 30s refetch), so it costs no extra request on Home. The list
 * endpoint pages at 50; a further page shows as "50+".
 */
/** Getting started progress for its nav item ("2/5"); null once done (the item hides). */
function useSetupBadge(): { badge: string | null; done: boolean } {
  const { progress } = useSetupProgress();
  if (!progress) return { badge: null, done: false };
  if (progress.complete) return { badge: null, done: true };
  return { badge: `${progress.doneCount}/${progress.totalCount}`, done: false };
}

function usePendingBadge(): string | null {
  const pending = useHomePendingMessages();
  const count = pending.data?.messages.length ?? 0;
  if (count === 0) return null;
  return pending.data?.next_cursor ? `${count}+` : String(count);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface ShellPageProps {
  me: MeResponse;
}

export default function ShellPage({ me }: ShellPageProps) {
  const location = useLocation();
  const setupBadge = useSetupBadge();
  const pendingBadge = usePendingBadge();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Close mobile sidebar on route change.
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Prevent body scroll while the mobile sidebar overlay is open.
  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = ""; };
    }
  }, [sidebarOpen]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // Shared sidebar content rendered in both desktop and mobile wrappers.
  const sidebarContent = (
    <>
      {/* Brand lockup: mark + Quicksand wordmark. Padding-left matches
          the nav items below (nav px-3 + item px-3 = 24px) so the mark
          and the nav icons share one vertical axis. */}
      <div className="flex h-16 shrink-0 items-center justify-between px-6">
        <BrandLockup markSize={26} />
        {/* Mobile close button */}
        <button
          type="button"
          onClick={closeSidebar}
          aria-label="Close menu"
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-(--dur-fast) hover:bg-hover hover:text-foreground lg:hidden"
        >
          <X size={20} strokeWidth={1.5} />
        </button>
      </div>

      {/* Product switcher: only when the user can act on several products */}
      <ProductSwitcher currentProductId={me.user.tenantId} />

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
        {NAV_GROUPS.map((group) => (
          <div
            key={group.items[0]!.path}
            className={group.heading ? "mt-5 space-y-0.5" : "space-y-0.5"}
          >
            {group.heading && (
              <p className="mb-2 px-3 text-micro font-semibold uppercase leading-4 tracking-[0.06em] text-subtle-foreground">
                {group.heading}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;

              if (!item.enabled) {
                return (
                  <span
                    key={item.path}
                    aria-disabled="true"
                    className="flex h-9 items-center gap-3 rounded-md px-3 text-body text-subtle-foreground select-none"
                  >
                    <Icon size={18} strokeWidth={1.75} />
                    {item.label}
                  </span>
                );
              }

              if (item.path === "/setup" && setupBadge.done) return null;
              const badge = item.path === "/approvals" ? pendingBadge : item.path === "/setup" ? setupBadge.badge : null;

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    [
                      "group flex h-9 items-center gap-3 rounded-md px-3 text-body transition-colors duration-(--dur-fast) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "is-active bg-selected font-semibold text-foreground"
                        : "font-medium text-muted-foreground hover:bg-sunken hover:text-foreground",
                    ].join(" ")
                  }
                >
                  <Icon
                    size={17}
                    strokeWidth={1.75}
                    className="shrink-0 text-subtle-foreground group-hover:text-foreground group-[.is-active]:text-accent-text"
                  />
                  {item.label}
                  {badge && (
                    <span
                      aria-label={item.path === "/setup" ? `${badge} steps done` : `${badge} waiting`}
                      className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-soft px-1.5 text-caption font-semibold tabular-nums text-accent-text"
                    >
                      {badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer: the user menu (Settings, Documentation, theme, Log out) */}
      <div className="shrink-0 border-t border-border p-3">
        <UserMenu me={me} onNavigate={closeSidebar} />
      </div>
    </>
  );

  return (
    <div className="flex h-full min-h-0 bg-background text-foreground">
      {/* Desktop sidebar: always visible at lg+ */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-border bg-sidebar lg:flex">
        {sidebarContent}
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-foreground/20"
            onClick={closeSidebar}
            aria-hidden="true"
          />
          {/* Sidebar panel */}
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-sidebar shadow-overlay">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Content column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile top bar: visible below lg */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-sidebar px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="flex h-9 w-9 items-center justify-center rounded-md text-foreground transition-colors duration-(--dur-fast) hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Menu size={20} strokeWidth={1.5} />
          </button>
          <BrandLockup markSize={22} />
        </header>

        <main className="flex-1 min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-7 sm:px-8 sm:py-10 lg:px-12 lg:py-10 2xl:px-16 2xl:py-12">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
