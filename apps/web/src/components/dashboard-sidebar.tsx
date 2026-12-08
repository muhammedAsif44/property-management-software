'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  BedDouble,
  BookOpenCheck,
  Building2,
  Calendar,
  CalendarDays,
  ChevronsUpDown,
  Droplets,
  ConciergeBell,
  Hotel,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  PlusCircle,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { authService } from '@/features/auth';
import { useToast } from '@/components/ui/toast';
import { useTranslation } from '@/lib/i18n';
import { useUiStore } from '@/lib/store/use-ui-store';
import { usePermissions } from '@/lib/permissions/use-permissions';
import { NavGroup, NavLeaf, SidebarNav } from '@/components/sidebar-nav';

const COLLAPSE_KEY = 'orvyn.sidebar.collapsed';
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

function useNavigation() {
  const { t } = useTranslation();
  const { can, roleName } = usePermissions();
  const { data } = useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: () => authService.getProfile(),
    staleTime: 600000,
    retry: false,
  });

  const user = data?.user || data?.data?.user || data;
  const role: string = user?.role || '';
  const name: string = user?.owner?.fullName || user?.fullName || user?.email || 'Account';

  const leaf = (module: string, label: string, href: string, icon: NavLeaf['icon']) =>
    can(module) ? [{ label, href, icon }] : [];

  const frontDesk = [
    ...leaf('room_calendar', t('occupancyCalendar') || 'Room calendar', '/bookings/room-calendar', CalendarDays),
    ...leaf('bookings', t('bookings') || 'Bookings', '/bookings', Calendar),
    ...(can('bookings', 'create') ? [{ label: t('newBooking') || 'New booking', href: '/bookings/new', icon: PlusCircle }] : []),
    ...leaf('approvals', t('approvalQueue') || 'Approvals', '/bookings/approvals', ShieldCheck),
    ...leaf('guests', t('guests') || 'Guests', '/guests', Users),
  ];
  const rooms = [
    ...leaf('rooms', t('roomsAndUnits') || 'Rooms and units', '/rooms', BedDouble),
    ...leaf('housekeeping', t('housekeeping') || 'Housekeeping', '/housekeeping', Droplets),
  ];
  const money = [
    ...(['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role) ? [{ label: 'Cash book', href: '/finance', icon: BookOpenCheck }] : []),
    ...leaf('invoices', t('invoicesAndBilling') || 'Invoices', '/invoices', Receipt),
    ...leaf('agencies', t('agenciesAndTac') || 'Agencies', '/agencies', Building2),
  ];

  const groups: NavGroup[] = [
    {
      label: 'Daily operation',
      sections: [
        ...(can('bookings') ? [{ label: t('dashboard') || 'Dashboard', icon: LayoutDashboard, href: '/dashboard' }] : []),
        ...(frontDesk.length ? [{ label: 'Front desk', icon: ConciergeBell, children: frontDesk }] : []),
        ...(rooms.length ? [{ label: 'Rooms', icon: BedDouble, children: rooms }] : []),
      ],
    },
    {
      label: 'Business',
      sections: [
        ...(money.length ? [{ label: 'Money', icon: Wallet, children: money }] : []),
        ...(can('reports') ? [{ label: 'Reports', icon: BarChart3, href: '/reports' }] : []),
        ...(can('properties') ? [{ label: t('properties') || 'Properties', icon: Hotel, href: '/properties' }] : []),
      ],
    },
  ];

  const footer: NavLeaf[] = [
    { label: t('settings') || 'Settings', href: '/settings', icon: Settings },
    ...(role === 'SUPER_ADMIN' ? [{ label: 'Super admin', href: '/super-admin', icon: ShieldAlert }] : []),
  ];

  return {
    name,
    email: (user?.email as string) || '',
    role: roleName ?? role.replace(/_/g, ' ').toLowerCase(),
    groups: groups.filter((g) => g.sections.length > 0),
    footer,
  };
}

/** One markup tree, used by both the desktop rail and the mobile drawer. */
function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { t } = useTranslation();
  const { name, email, role, groups, footer } = useNavigation();

  // The longest matching link wins, so /bookings/new does not also highlight /bookings.
  const allLinks = [
    ...groups.flatMap((g) => g.sections.flatMap((sec) => sec.children?.map((c) => c.href) ?? [sec.href!])),
    ...footer.map((f) => f.href),
  ];
  const activeHref = allLinks
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();

  const logout = async () => {
    try {
      await authService.logout();
      toast.success('You have been logged out.', 'Logged out');
    } finally {
      router.push('/login');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 scrollbar-none">
        <SidebarNav groups={groups} activeHref={activeHref} collapsed={collapsed} onNavigate={onNavigate} />
      </div>

      <div className="space-y-0.5 border-t border-slate-200 dark:border-slate-800 p-3">
        {footer.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={item.href === activeHref ? 'page' : undefined}
            aria-label={collapsed ? item.label : undefined}
            title={collapsed ? item.label : undefined}
            className={`flex min-h-10 items-center gap-2.5 rounded-full px-3 text-[13px] font-medium ${FOCUS} ${collapsed ? 'justify-center' : ''} ${
              item.href === activeHref
                ? 'bg-emerald-800 text-white'
                : 'text-slate-500 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/60'
            }`}
          >
            <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        ))}

        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            aria-label={`Account menu for ${name}`}
            className={`mt-1 flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 cursor-pointer ${FOCUS} ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[11px] font-bold text-white">
              {initials}
            </span>
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-slate-900 dark:text-slate-100">{name}</span>
                  <span className="block truncate text-[11px] capitalize text-slate-500">{role}</span>
                </span>
                <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </>
            )}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side="top"
              align="start"
              sideOffset={6}
              className="z-[9999] w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl"
            >
              <DropdownMenu.Label className="truncate px-2 py-1.5 text-[11px] text-slate-500">{email}</DropdownMenu.Label>
              <DropdownMenu.Item
                onSelect={() => router.push('/settings/profile')}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" /> My profile
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
              <DropdownMenu.Item
                onSelect={logout}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-xs font-bold text-rose-600 outline-none data-[highlighted]:bg-rose-50 dark:data-[highlighted]:bg-rose-950/40"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> {t('signOut') || 'Sign out'}
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </div>
  );
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <Link href="/dashboard" aria-label="Orvyn PMS home" className={`rounded-lg ${FOCUS}`}>
      {collapsed ? (
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-800 text-sm font-bold text-white">O</span>
      ) : (
        <Image src="/orvyn-logo.png" alt="" width={140} height={40} className="h-8 w-auto object-contain" priority />
      )}
    </Link>
  );
}

export const DashboardSidebar: React.FC = () => {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const setCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const mobileOpen = useUiStore((s) => s.mobileNavOpen);
  const setMobileOpen = useUiStore((s) => s.setMobileNavOpen);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
  }, [setCollapsed]);

  const toggle = () => {
    window.localStorage.setItem(COLLAPSE_KEY, collapsed ? '0' : '1');
    setCollapsed(!collapsed);
  };

  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#09100d] lg:flex ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        <div className={`flex h-14 shrink-0 items-center gap-2 px-3 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          {!collapsed && <Brand collapsed={false} />}
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className={`flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${FOCUS}`}
          >
            <ToggleIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <SidebarContent collapsed={collapsed} onNavigate={() => {}} />
      </aside>

      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-900/50 lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-[70] flex w-72 max-w-[85vw] flex-col bg-slate-100 dark:bg-[#09100d] shadow-2xl lg:hidden"
          >
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <div className="flex h-14 shrink-0 items-center justify-between px-3">
              <Brand collapsed={false} />
              <Dialog.Close
                aria-label="Close navigation"
                className={`flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 ${FOCUS}`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <SidebarContent collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
};
