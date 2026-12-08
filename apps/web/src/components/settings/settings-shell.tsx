'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Building2, Globe, History, LayoutGrid, Palette, Settings, ShieldCheck, UserRound, Users } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Skeleton } from '@/components/ui/skeleton';
import { usePermissions } from '@/lib/permissions/use-permissions';

interface SettingsTab {
  href: string;
  label: string;
  icon: React.ElementType;
  /** Permission needed to see the tab. */
  module?: string;
  /** Personal settings sit below a divider, apart from property and team settings. */
  personal?: boolean;
}

const TABS: SettingsTab[] = [
  { href: '/settings', label: 'Overview', icon: LayoutGrid },
  { href: '/settings/property', label: 'Property', icon: Building2, module: 'properties' },
  { href: '/settings/accounts', label: 'Accounts', icon: Users, module: 'accounts' },
  { href: '/settings/roles', label: 'Roles and permissions', icon: ShieldCheck, module: 'roles' },
  { href: '/settings/activity', label: 'Activity log', icon: History, module: 'activity' },
  { href: '/settings/channels', label: 'Channels', icon: Globe, module: 'channels' },
  { href: '/settings/notifications', label: 'Notifications', icon: Bell, module: 'accounts' },
  { href: '/settings/appearance', label: 'Appearance', icon: Palette, personal: true },
  { href: '/settings/profile', label: 'My profile', icon: UserRound, personal: true },
];

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

/* ------------------------------------------------------------------ */
/* Scroll pane context                                                 */
/* ------------------------------------------------------------------ */

interface SettingsPaneContextValue {
  /** Bring the top of the current settings view back into sight. Call after any in-page tab switch. */
  scrollPaneTop: () => void;
}

const SettingsPaneContext = createContext<SettingsPaneContextValue>({ scrollPaneTop: () => {} });

/** For views inside Settings (property sub-tabs, channel tabs, role picker). Safe to call outside Settings: it then scrolls the window. */
export function useSettingsPane() {
  return useContext(SettingsPaneContext);
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/* ------------------------------------------------------------------ */
/* Workspace (rendered once by app/settings/layout.tsx)                */
/* ------------------------------------------------------------------ */

/**
 * Settings fills exactly the screen under the 56px app header on desktop:
 * a fixed section rail on the left and one content pane that scrolls on its own.
 * The page itself never scrolls, so the rail and the pane title stay in view.
 * Below lg the rail becomes a sticky horizontal strip and the window scrolls as usual.
 */
export function SettingsWorkspace({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { can } = usePermissions();
  const paneRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLAnchorElement>(null);

  const scrollPaneTop = useCallback(() => {
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const pane = paneRef.current;
    // On desktop the pane is the scroller; on mobile it grows and the window scrolls.
    if (pane && pane.scrollHeight > pane.clientHeight + 1 && getComputedStyle(pane).overflowY !== 'visible') {
      pane.scrollTo({ top: 0, behavior });
    } else {
      window.scrollTo({ top: 0, behavior });
    }
  }, []);

  // New section: start at the top, without animation (the content just changed anyway).
  useEffect(() => {
    paneRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    // Keep the active tab visible in the horizontal mobile strip.
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  const tabs = TABS.filter((tab) => !tab.module || can(tab.module));
  const current = TABS.find((tab) => tab.href === pathname);

  return (
    <AppShell sectionIcon={Settings} breadcrumb={{ parent: 'Settings' }} sectionTitle={current?.label ?? 'Settings'} layout="workspace">
      <SettingsPaneContext.Provider value={{ scrollPaneTop }}>
        <div className="flex flex-col lg:h-[calc(100dvh-3.5rem)] lg:flex-row">
          <nav
            aria-label="Settings sections"
            className="sticky top-14 z-20 shrink-0 border-b border-slate-200 bg-slate-100/95 backdrop-blur dark:border-slate-800 dark:bg-[#080c0a]/95 lg:static lg:w-56 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:bg-transparent lg:backdrop-blur-none xl:w-60"
          >
            <ul className="flex gap-1 overflow-x-auto px-3 py-2 scrollbar-none lg:flex-col lg:overflow-visible lg:px-3 lg:py-4">
              {tabs.map((tab, index) => {
                const active = pathname === tab.href;
                const startsPersonal = tab.personal && !tabs[index - 1]?.personal;
                return (
                  <li
                    key={tab.href}
                    className={startsPersonal ? 'lg:mt-3 lg:border-t lg:border-slate-200 lg:pt-3 lg:dark:border-slate-800' : undefined}
                  >
                    <Link
                      ref={active ? activeTabRef : undefined}
                      href={tab.href}
                      scroll={false}
                      aria-current={active ? 'page' : undefined}
                      className={`flex h-9 items-center gap-2.5 whitespace-nowrap rounded-full px-3.5 text-[13px] lg:h-10 lg:rounded-xl ${FOCUS} ${
                        active
                          ? 'bg-emerald-800 font-semibold text-white'
                          : 'font-medium text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <tab.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {tab.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div ref={paneRef} className="min-w-0 flex-1 lg:overflow-y-auto lg:overscroll-contain">
            {children}
          </div>
        </div>
      </SettingsPaneContext.Provider>
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */
/* Per-page section (title bar + permission gate)                      */
/* ------------------------------------------------------------------ */

/** One settings section: a title bar that stays on top of the pane, then the content. */
export function SettingsShell({
  title,
  description,
  module,
  actions,
  toolbar,
  children,
}: {
  title: string;
  description: string;
  /** Permission needed to open this section. */
  module?: string;
  /** Primary actions, right side of the title bar. */
  actions?: React.ReactNode;
  /** Optional second row in the title bar (for example sub-tabs), kept in view while content scrolls. */
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { can, isLoading } = usePermissions();
  const allowed = !module || can(module);

  return (
    <>
      <header className="z-10 border-b border-slate-200 bg-slate-100/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-[#080c0a]/95 lg:sticky lg:top-0 lg:px-6">
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight text-slate-900 dark:text-white">{title}</h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
          </div>
          {allowed && actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {allowed && toolbar && <div className="-mt-1 pb-3">{toolbar}</div>}
      </header>

      <div className="space-y-5 px-4 py-5 lg:px-6">
        {allowed ? (
          children
        ) : isLoading ? (
          <div aria-busy="true" aria-label="Loading" className="space-y-3">
            <Skeleton className="h-24 w-full rounded-3xl" />
            <Skeleton className="h-64 w-full rounded-3xl" />
          </div>
        ) : (
          <p role="alert" className="rounded-3xl bg-white p-8 text-center text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">
            Your role does not include this section. Ask the property owner for access.
          </p>
        )}
      </div>
    </>
  );
}
