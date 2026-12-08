'use client';

import React, { createContext, useContext, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { DashboardSidebar } from '@/components/dashboard-sidebar';
import { AppHeader } from '@/components/app-header';
import { NamePrompt } from '@/components/name-prompt';

/** Signed-in app sections. These share one sidebar and header that stay mounted across navigation. */
const APP_PREFIXES = [
  '/dashboard',
  '/bookings',
  '/rooms',
  '/housekeeping',
  '/guests',
  '/finance',
  '/invoices',
  '/agencies',
  '/properties',
  '/reports',
  '/settings',
];

export const isAppRoute = (path: string | null) =>
  !!path && APP_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));

type HeaderInfo = { title: string; parent?: string };
type FrameCtx = { setHeader: (h: HeaderInfo) => void };

const FrameContext = createContext<FrameCtx | null>(null);

/** Null outside the persistent frame. AppShell uses this to skip drawing a second frame. */
export const useAppFrame = () => useContext(FrameContext);

function Frame({ children }: { children: React.ReactNode }) {
  const [header, setHeader] = useState<HeaderInfo>({ title: '' });
  const ctx = useMemo<FrameCtx>(
    () => ({
      setHeader: (h) => setHeader((prev) => (prev.title === h.title && prev.parent === h.parent ? prev : h)),
    }),
    [],
  );
  return (
    <FrameContext.Provider value={ctx}>
      <div className="app-skin min-h-screen bg-slate-100 dark:bg-[#080c0a] text-slate-900 dark:text-slate-100 font-sans antialiased flex relative">
        <DashboardSidebar />
        <NamePrompt />
        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          <AppHeader parent={header.parent} title={header.title} />
          {children}
        </div>
      </div>
    </FrameContext.Provider>
  );
}

/**
 * Keeps the sidebar and header mounted while moving between app pages, so a click swaps only
 * the page content instead of rebuilding the whole frame. Public pages (login, landing) render bare.
 */
export function PersistentFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return isAppRoute(pathname) ? <Frame>{children}</Frame> : <>{children}</>;
}
