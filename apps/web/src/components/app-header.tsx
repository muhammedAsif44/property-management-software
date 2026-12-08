'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, WifiOff } from 'lucide-react';
import { LanguageSwitcher } from '@/lib/i18n';
import { NotificationInbox } from '@/features/notifications/components/notification-inbox';
import { PropertySwitcher } from '@/features/properties';
import { ThemeToggle } from '@/components/theme-toggle';
import { useUiStore } from '@/lib/store/use-ui-store';

interface AppHeaderProps {
  parent?: string;
  title: string;
}

/**
 * Thin progress line under the top bar. It starts the moment an internal link is clicked and
 * finishes when the new page is on screen, so a click always gives instant feedback.
 */
function RouteProgress() {
  const pathname = usePathname();
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest('a');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      setState('loading');
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    setState((s) => (s === 'loading' ? 'done' : s));
    const id = setTimeout(() => setState('idle'), 300);
    return () => clearTimeout(id);
  }, [pathname]);

  if (state === 'idle') return null;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute bottom-0 left-0 h-0.5 bg-emerald-600 motion-safe:transition-[width,opacity] ${
        state === 'loading' ? 'w-2/3 opacity-100 duration-[2500ms] ease-out' : 'w-full opacity-0 duration-300'
      }`}
    />
  );
}

export const AppHeader: React.FC<AppHeaderProps> = ({ parent, title }) => {
  const setMobileOpen = useUiStore((s) => s.setMobileNavOpen);
  const [offline, setOffline] = useState(false);
  const [today, setToday] = useState('');

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    // Front desk staff work by date; show today's, in the local format.
    setToday(new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2 backdrop-blur dark:border-slate-800 dark:bg-[#09100d]/95 sm:px-3 lg:px-5">
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-300 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <PropertySwitcher />

        <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-slate-200 dark:bg-slate-800 md:block" />
        <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
          <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
            {parent && (
              <li className="hidden shrink-0 text-slate-500 dark:text-slate-400 xl:block">
                {parent}
                <span aria-hidden="true" className="pl-1.5 text-slate-300 dark:text-slate-600">/</span>
              </li>
            )}
            <li aria-current="page" className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </li>
          </ol>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <span role="status" className="contents">
          {offline && (
            <span className="flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" /> Offline
            </span>
          )}
        </span>
        {today && (
          <time
            dateTime={new Date().toISOString().slice(0, 10)}
            className="mr-1 hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300 lg:block"
          >
            {today}
          </time>
        )}
        <ThemeToggle />
        <LanguageSwitcher />
        <NotificationInbox />
      </div>

      <RouteProgress />
    </header>
  );
};
