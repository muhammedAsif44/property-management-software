'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow, format } from 'date-fns';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Megaphone,
  Play,
  Plus,
  RotateCw,
  Search,
  Shield,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuthStore } from '@/features/auth/store/use-auth-store';
import { authService } from '@/features/auth';
import { useToast } from '@/components/ui/toast';
import { Modal, buttonStyles, fieldStyles, panelStyles } from '@/components/ui/panel';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminNotificationComposer } from '@/features/notifications/components/admin-notification-composer';
import {
  useAdminDashboard,
  usePendingOwners,
  useApproveOwner,
  useRejectOwner,
  useToggleOrgStatus,
  useAdminTenantSearch,
  useAdminUsers,
  useToggleUserBlock,
  useTenantDeepDive,
  useAdminBackupLogsFiltered,
  useRunBackupSnapshot,
  useAdminTemplates,
  useSaveAdminTemplate,
  type PendingOwner,
  type PlatformStatsExtra,
  type AdminTemplate,
} from '@/features/notifications/api/use-admin-data';
import { invoiceService, InvoiceMode } from '@/features/invoices/services/invoice.service';
import { useTemplatePlaceholdersQuery } from '@/features/invoices/api/use-invoices';
import { buildBrandedTemplate } from '@/features/invoices/lib/branded-template';

type AdminTab = 'overview' | 'tenants' | 'users' | 'approvals' | 'announcements' | 'backups' | 'templates';

const NAV: { id: AdminTab; label: string; icon: React.ElementType; description: string }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: 'Platform totals and the newest tenants.' },
  { id: 'tenants', label: 'Tenants', icon: Building2, description: 'Every organization. Open one to see its bookings, staff and backups.' },
  { id: 'users', label: 'Users', icon: Users, description: 'Every account on the platform. Block or unblock sign-in.' },
  { id: 'approvals', label: 'Owner sign-ups', icon: UserCheck, description: 'Approve new owners, or reject them with a reason they will see.' },
  { id: 'announcements', label: 'Announcements', icon: Megaphone, description: 'Send a message to every tenant, or to one role.' },
  { id: 'backups', label: 'Backup log', icon: Database, description: 'Record-count checks for every property, newest first.' },
  { id: 'templates', label: 'Invoice templates', icon: FileText, description: 'Platform templates. The default is used by tenants without their own.' },
];

const inr = (n: number | string | null | undefined) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
const sentence = (v: string) => v.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function StatusPill({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'slate'; children: React.ReactNode }) {
  const tones = {
    green: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    red: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

const orgTone = (s: string) => (s === 'CANCELLED' ? 'red' : s === 'PAST_DUE' ? 'amber' : 'green');
const orgLabel = (s: string) => (s === 'CANCELLED' ? 'Suspended' : sentence(s || 'ACTIVE'));

function ErrorPanel({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className={`p-8 text-center ${panelStyles}`}>
      <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-rose-500" aria-hidden="true" />
      <p className="mb-3 text-sm">Could not load {what}.</p>
      <button type="button" className={buttonStyles.outline} onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`px-5 py-3 font-semibold ${right ? 'text-right' : ''}`}>{children}</th>;
}

/* ================================================================== */

export default function SuperAdminPage() {
  const storeUser = useAuthStore((state) => state.user);
  const toast = useToast();
  const { data: profileData, isLoading } = useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: () => authService.getProfile(),
    staleTime: 300000,
    retry: false,
  });
  const user = profileData?.user || profileData?.data?.user || profileData || storeUser;
  const isSuperAdmin = (user?.role || storeUser?.role) === 'SUPER_ADMIN';

  const [tab, setTab] = useState<AdminTab>('overview');
  const [openTenantId, setOpenTenantId] = useState<string | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  const go = (next: AdminTab, tenantId: string | null = null) => {
    setTab(next);
    setOpenTenantId(tenantId);
    mainRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  };

  if (isLoading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 dark:bg-[#080c0a]">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" aria-label="Loading" />
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 dark:bg-[#080c0a]">
        <div className={`max-w-md p-8 text-center ${panelStyles}`}>
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-rose-500" aria-hidden="true" />
          <h1 className="mb-1 text-base font-bold">Super Admins only</h1>
          <p className="text-sm text-slate-500">This area manages every tenant on the platform.</p>
        </div>
      </div>
    );
  }

  const current = NAV.find((n) => n.id === tab)!;

  return (
    <div className="app-skin flex min-h-screen bg-slate-100 text-slate-900 antialiased dark:bg-[#080c0a] dark:text-slate-100">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 lg:flex">
        <div className="p-4">
          <div className="mb-6 flex items-center gap-2.5 px-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-800 text-white">
              <Shield className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold">Super Admin</p>
              <p className="text-xs text-slate-500">Orvyn platform</p>
            </div>
          </div>
          <nav aria-label="Super Admin sections">
            <ul className="space-y-1">
              {NAV.map((item) => {
                const active = tab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => go(item.id)}
                      className={`flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                        active ? 'bg-emerald-800 font-semibold text-white' : 'font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900'
                      }`}
                    >
                      <item.icon className="h-4 w-4" aria-hidden="true" />
                      {item.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
        <div className="border-t border-slate-100 p-4 dark:border-slate-800">
          <p className="truncate px-2 pb-2 text-xs text-slate-500">{user?.email}</p>
          <button
            type="button"
            className={`${buttonStyles.ghost} w-full justify-start`}
            onClick={() => {
              toast.success('Signed out');
              authService.logout();
            }}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </button>
        </div>
      </aside>

      <div ref={mainRef} className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-slate-100/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-[#080c0a]/95 lg:px-8">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold">{current.label}</h1>
              <p className="text-xs text-slate-500">{current.description}</p>
            </div>
          </div>
          {/* Mobile section switcher */}
          <div className="mt-3 lg:hidden">
            <SegmentedTabs<AdminTab> label="Super Admin sections" size="sm" options={NAV.map((n) => ({ value: n.id, label: n.label }))} value={tab} onChange={(v) => go(v)} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 lg:px-8">
          {tab === 'overview' && <OverviewView onOpenTenant={(id) => go('tenants', id)} />}
          {tab === 'tenants' &&
            (openTenantId ? (
              <TenantDeepDiveView tenantId={openTenantId} onBack={() => go('tenants')} />
            ) : (
              <TenantsView onOpen={(id) => go('tenants', id)} />
            ))}
          {tab === 'users' && <UsersView />}
          {tab === 'approvals' && <ApprovalsView />}
          {tab === 'announcements' && (
            <div className="max-w-4xl">
              <AdminNotificationComposer scope="platform" />
            </div>
          )}
          {tab === 'backups' && <BackupsView />}
          {tab === 'templates' && <TemplatesView />}
        </main>
      </div>
    </div>
  );
}

/* ================================================================== */
/* Overview                                                            */
/* ================================================================== */

function OverviewView({ onOpenTenant }: { onOpenTenant: (id: string) => void }) {
  const { data, isLoading, isError, refetch, isFetching } = useAdminDashboard();
  const stats = data as (typeof data & PlatformStatsExtra) | undefined;

  if (isLoading) return <Skeleton className="h-72 w-full rounded-3xl" />;
  if (isError || !stats) return <ErrorPanel what="platform totals" onRetry={() => refetch()} />;

  const tiles = [
    { label: 'Tenants', value: stats.totalTenants, note: 'Organizations' },
    { label: 'Properties live', value: stats.activeProperties ?? stats.totalProperties, note: `${stats.totalProperties} in total` },
    { label: 'Bookings', value: stats.totalBookings.toLocaleString('en-IN'), note: `${inr(stats.totalRevenue)} booked value` },
    { label: 'Users', value: stats.totalCustomerUsers, note: 'Owners and staff' },
  ];

  return (
    <>
      <div className="flex justify-end">
        <button type="button" className={buttonStyles.outline} onClick={() => refetch()} disabled={isFetching}>
          <RotateCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className={`p-5 ${panelStyles}`}>
            <dt className="text-xs text-slate-500">{t.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{t.value}</dd>
            <dd className="mt-1 text-xs text-slate-500">{t.note}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="Owner sign-ups" className={`flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4 ${panelStyles}`}>
        <h2 className="text-sm font-semibold">Owner sign-ups</h2>
        <p className="flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          <span className="font-bold tabular-nums">{stats.pendingApplications}</span> waiting
        </p>
        <p className="flex items-center gap-2 text-sm">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span className="font-bold tabular-nums">{stats.approvedApplications ?? 0}</span> approved
        </p>
        <p className="flex items-center gap-2 text-sm">
          <XCircle className="h-4 w-4 text-rose-600" aria-hidden="true" />
          <span className="font-bold tabular-nums">{stats.rejectedApplications ?? 0}</span> rejected
        </p>
      </section>

      <section aria-label="Newest tenants" className={`overflow-hidden ${panelStyles}`}>
        <h2 className="px-5 pb-1 pt-4 text-sm font-semibold">Newest tenants</h2>
        {stats.recentTenants.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">No tenants yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-100 text-xs text-slate-400 dark:border-slate-800">
                <tr>
                  <Th>Organization</Th>
                  <Th>Owner</Th>
                  <Th>Properties</Th>
                  <Th>Status</Th>
                  <Th right>
                    <span className="sr-only">Open</span>
                  </Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.recentTenants.map((t) => (
                  <tr key={t.id}>
                    <td className="px-5 py-3 font-semibold">{t.name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{t.users[0]?.owner?.fullName ?? t.users[0]?.email ?? 'No owner'}</td>
                    <td className="px-5 py-3 tabular-nums">{t._count.properties}</td>
                    <td className="px-5 py-3">
                      <StatusPill tone={orgTone(t.subscriptionStatus)}>{orgLabel(t.subscriptionStatus)}</StatusPill>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" className={buttonStyles.ghost} onClick={() => onOpenTenant(t.id)}>
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/* ================================================================== */
/* Tenants                                                             */
/* ================================================================== */

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

function SuspendDialog({
  tenant,
  onClose,
}: {
  tenant: { id: string; name: string; subscriptionStatus: string } | null;
  onClose: () => void;
}) {
  const toggle = useToggleOrgStatus();
  const toast = useToast();
  if (!tenant) return null;
  const suspended = tenant.subscriptionStatus === 'CANCELLED';
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={suspended ? `Restore ${tenant.name}?` : `Suspend ${tenant.name}?`}
      description={
        suspended
          ? 'Its users can sign in again straight away.'
          : 'Everyone in this organization is signed out now and cannot sign in until you restore it. No data is deleted.'
      }
    >
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonStyles.ghost} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={suspended ? buttonStyles.primary : buttonStyles.danger}
          disabled={toggle.isPending}
          onClick={() =>
            toggle.mutate(
              { orgId: tenant.id, status: suspended ? 'ACTIVE' : 'CANCELLED' },
              {
                onSuccess: () => {
                  toast.success(suspended ? `${tenant.name} restored.` : `${tenant.name} suspended.`);
                  onClose();
                },
                onError: (e: any) => toast.error(e?.message || 'Status was not changed.'),
              },
            )
          }
        >
          {suspended ? 'Restore access' : 'Suspend tenant'}
        </button>
      </div>
    </Modal>
  );
}

function TenantsView({ onOpen }: { onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const { data, isLoading, isError, refetch } = useAdminTenantSearch(debounced.trim());
  const [suspendTarget, setSuspendTarget] = useState<{ id: string; name: string; subscriptionStatus: string } | null>(null);
  const tenants = data?.tenants ?? [];

  return (
    <>
      <div className="relative max-w-sm">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or owner email" aria-label="Search tenants" className={`${fieldStyles} !pl-10`} />
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : isError ? (
        <ErrorPanel what="tenants" onRetry={() => refetch()} />
      ) : tenants.length === 0 ? (
        <p className={`p-8 text-center text-sm text-slate-500 ${panelStyles}`}>{search ? 'No tenant matches that search.' : 'No tenants yet.'}</p>
      ) : (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-slate-100 text-xs text-slate-400 dark:border-slate-800">
              <tr>
                <Th>Organization</Th>
                <Th>Owner</Th>
                <Th>Properties</Th>
                <Th>Users</Th>
                <Th>Status</Th>
                <Th right>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {tenants.map((t) => (
                <tr key={t.id}>
                  <td className="px-5 py-3">
                    <p className="font-semibold">{t.name}</p>
                    <p className="text-xs text-slate-500">Since {format(new Date(t.createdAt), 'd MMM yyyy')}</p>
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{t.users[0]?.email ?? t.billingEmail}</td>
                  <td className="px-5 py-3 tabular-nums">{t._count.properties}</td>
                  <td className="px-5 py-3 tabular-nums">{t._count.users}</td>
                  <td className="px-5 py-3">
                    <StatusPill tone={orgTone(t.subscriptionStatus)}>{orgLabel(t.subscriptionStatus)}</StatusPill>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    <button type="button" className={buttonStyles.ghost} onClick={() => onOpen(t.id)}>
                      Open
                    </button>
                    <button type="button" className={buttonStyles.ghost} onClick={() => setSuspendTarget(t)}>
                      {t.subscriptionStatus === 'CANCELLED' ? 'Restore' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SuspendDialog tenant={suspendTarget} onClose={() => setSuspendTarget(null)} />
    </>
  );
}

function TenantDeepDiveView({ tenantId, onBack }: { tenantId: string; onBack: () => void }) {
  const { data, isLoading, isError, refetch } = useTenantDeepDive(tenantId);
  const block = useToggleUserBlock();
  const toast = useToast();
  const [suspendOpen, setSuspendOpen] = useState(false);

  if (isLoading) return <Skeleton className="h-96 w-full rounded-3xl" />;
  if (isError || !data) return <ErrorPanel what="this tenant" onRetry={() => refetch()} />;

  const { tenant, metrics, recentBookings, agencies, backupLogs } = data;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={buttonStyles.ghost} onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All tenants
        </button>
        <button type="button" className={tenant.subscriptionStatus === 'CANCELLED' ? buttonStyles.primary : buttonStyles.outline} onClick={() => setSuspendOpen(true)}>
          {tenant.subscriptionStatus === 'CANCELLED' ? 'Restore access' : 'Suspend tenant'}
        </button>
      </div>

      <section className={`p-5 ${panelStyles}`}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">{tenant.name}</h2>
          <StatusPill tone={orgTone(tenant.subscriptionStatus)}>{orgLabel(tenant.subscriptionStatus)}</StatusPill>
        </div>
        <p className="text-xs text-slate-500">Read-only view. Since {format(new Date(tenant.createdAt), 'd MMM yyyy')}.</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Properties', metrics.totalProperties],
            ['Users', metrics.totalUsers],
            ['Bookings', metrics.totalBookings],
            ['Agencies', metrics.totalAgencies],
          ].map(([label, value]) => (
            <div key={label as string}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section aria-label="Staff" className={`overflow-hidden ${panelStyles}`}>
          <h3 className="px-5 pb-1 pt-4 text-sm font-semibold">Staff and owners</h3>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {tenant.users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px]">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{u.email}</p>
                  <p className="text-xs text-slate-500">{sentence(u.role)}</p>
                </div>
                {u.role !== 'SUPER_ADMIN' && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className={buttonStyles.ghost}
                      disabled={block.isPending}
                      onClick={() => block.mutate({ userId: u.id, isActive: false }, { onSuccess: () => toast.success(`${u.email} blocked.`) })}
                    >
                      Block
                    </button>
                    <button
                      type="button"
                      className={buttonStyles.ghost}
                      disabled={block.isPending}
                      onClick={() => block.mutate({ userId: u.id, isActive: true }, { onSuccess: () => toast.success(`${u.email} unblocked.`) })}
                    >
                      Unblock
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Properties" className={`overflow-hidden ${panelStyles}`}>
          <h3 className="px-5 pb-1 pt-4 text-sm font-semibold">Properties</h3>
          {tenant.properties.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">No properties yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {tenant.properties.map((p) => (
                <li key={p.id} className="px-5 py-3 text-[13px]">
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {[p.city, p.roomTypes.map((r) => `${r.totalUnits} ${r.name}`).join(', ')].filter(Boolean).join('. ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-label="Recent bookings" className={`overflow-hidden ${panelStyles}`}>
        <h3 className="px-5 pb-1 pt-4 text-sm font-semibold">Latest 20 bookings</h3>
        {recentBookings.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">No bookings yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-100 text-xs text-slate-400 dark:border-slate-800">
                <tr>
                  <Th>Guest</Th>
                  <Th>Room</Th>
                  <Th>Stay</Th>
                  <Th>Status</Th>
                  <Th right>Total</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentBookings.map((b) => (
                  <tr key={b.id}>
                    <td className="px-5 py-2.5 font-semibold">{b.guest?.fullName ?? 'Guest'}</td>
                    <td className="px-5 py-2.5">{b.roomType?.name}</td>
                    <td className="whitespace-nowrap px-5 py-2.5 tabular-nums">
                      {format(new Date(b.checkInDate), 'd MMM')} to {format(new Date(b.checkOutDate), 'd MMM yyyy')}
                    </td>
                    <td className="px-5 py-2.5">{sentence(b.status)}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{inr(b.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section aria-label="Agencies" className={`overflow-hidden ${panelStyles}`}>
          <h3 className="px-5 pb-1 pt-4 text-sm font-semibold">Agencies</h3>
          {agencies.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">No agencies.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {agencies.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 px-5 py-3 text-[13px]">
                  <span className="font-semibold">{a.name}</span>
                  <span className="text-slate-500">Commission owed {inr(a.pendingTac)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Backup history" className={`overflow-hidden ${panelStyles}`}>
          <h3 className="px-5 pb-1 pt-4 text-sm font-semibold">Backup history</h3>
          {backupLogs.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">No checks recorded. Run one from Backup log.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {backupLogs.map((log) => (
                <li key={log.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px]">
                  <span>
                    {log.property?.name} <span className="text-xs text-slate-500">{formatDistanceToNow(new Date(log.createdAt), { addSuffix: true })}</span>
                  </span>
                  <StatusPill tone={log.status === 'SUCCESS' ? 'green' : log.status === 'FAILED' ? 'red' : 'amber'}>{sentence(log.status)}</StatusPill>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {suspendOpen && <SuspendDialog tenant={tenant} onClose={() => setSuspendOpen(false)} />}
    </>
  );
}

/* ================================================================== */
/* Users                                                               */
/* ================================================================== */

const ROLE_OPTIONS = ['', 'OWNER', 'MANAGER', 'RECEPTION_STAFF', 'HOUSEKEEPING', 'VIEWER', 'SUPER_ADMIN'];

function UsersView() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);
  useEffect(() => setPage(1), [debounced, role]);
  const { data, isLoading, isError, refetch, isFetching } = useAdminUsers({ search: debounced.trim(), role, page });
  const block = useToggleUserBlock();
  const toast = useToast();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search email, name, phone or tenant" aria-label="Search users" className={`${fieldStyles} !pl-10`} />
        </div>
        <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)} className={`${fieldStyles} !w-auto`}>
          {ROLE_OPTIONS.map((r) => (
            <option key={r} value={r}>
              {r ? sentence(r) : 'All roles'}
            </option>
          ))}
        </select>
        {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-label="Updating" />}
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : isError || !data ? (
        <ErrorPanel what="users" onRetry={() => refetch()} />
      ) : data.users.length === 0 ? (
        <p className={`p-8 text-center text-sm text-slate-500 ${panelStyles}`}>No user matches.</p>
      ) : (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-slate-100 text-xs text-slate-400 dark:border-slate-800">
              <tr>
                <Th>User</Th>
                <Th>Tenant</Th>
                <Th>Role</Th>
                <Th>Last sign-in</Th>
                <Th>Sign-in</Th>
                <Th right>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3">
                    <p className="font-semibold">{u.owner?.fullName ?? u.email}</p>
                    {u.owner?.fullName && <p className="text-xs text-slate-500">{u.email}</p>}
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{u.organization?.name}</td>
                  <td className="px-5 py-3">{sentence(u.role)}</td>
                  <td className="px-5 py-3 text-slate-500">{u.lastLoginAt ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true }) : 'Never'}</td>
                  <td className="px-5 py-3">
                    <StatusPill tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Allowed' : 'Blocked'}</StatusPill>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {u.role !== 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        className={buttonStyles.ghost}
                        disabled={block.isPending}
                        onClick={() =>
                          block.mutate(
                            { userId: u.id, isActive: !u.isActive },
                            {
                              onSuccess: () => toast.success(u.isActive ? `${u.email} blocked.` : `${u.email} unblocked.`),
                              onError: (e: any) => toast.error(e?.message || 'Not changed.'),
                            },
                          )
                        }
                      >
                        {u.isActive ? 'Block' : 'Unblock'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
            <span>
              {data.total.toLocaleString('en-IN')} users. Page {data.page} of {Math.max(1, data.totalPages)}.
            </span>
            <div className="flex gap-1">
              <button type="button" className={buttonStyles.outline} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <button type="button" className={buttonStyles.outline} disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ================================================================== */
/* Owner sign-ups                                                      */
/* ================================================================== */

type ApprovalFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

function ApprovalsView() {
  const [filter, setFilter] = useState<ApprovalFilter>('PENDING');
  const { data, isLoading, isError, refetch } = usePendingOwners(filter);
  const approve = useApproveOwner();
  const reject = useRejectOwner();
  const toast = useToast();
  const [rejecting, setRejecting] = useState<PendingOwner | null>(null);
  const [reason, setReason] = useState('');
  const owners = data?.pendingOwners ?? [];

  return (
    <>
      <SegmentedTabs<ApprovalFilter>
        label="Show"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'PENDING', label: 'Waiting' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: 'ALL', label: 'All' },
        ]}
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : isError ? (
        <ErrorPanel what="owner sign-ups" onRetry={() => refetch()} />
      ) : owners.length === 0 ? (
        <p className={`p-8 text-center text-sm text-slate-500 ${panelStyles}`}>{filter === 'PENDING' ? 'Nobody is waiting for approval.' : 'Nothing to show.'}</p>
      ) : (
        <ul className={`divide-y divide-slate-100 overflow-hidden dark:divide-slate-800 ${panelStyles}`}>
          {owners.map((p) => (
            <li key={p.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-[13px]">
                <p className="font-semibold">
                  {p.owner?.fullName ?? p.email}
                  <span className="ml-2 align-middle">
                    <StatusPill tone={p.approvalStatus === 'APPROVED' ? 'green' : p.approvalStatus === 'REJECTED' ? 'red' : 'amber'}>{sentence(p.approvalStatus)}</StatusPill>
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  {[p.organization?.name, p.email, p.phone || p.owner?.whatsappNumber].filter(Boolean).join(', ')}
                </p>
                <p className="text-xs text-slate-400">Signed up {formatDistanceToNow(new Date(p.createdAt), { addSuffix: true })}</p>
              </div>
              {p.approvalStatus !== 'APPROVED' && (
                <div className="flex shrink-0 gap-2">
                  {p.approvalStatus === 'PENDING' && (
                    <button
                      type="button"
                      className={buttonStyles.outline}
                      onClick={() => {
                        setReason('');
                        setRejecting(p);
                      }}
                    >
                      Reject
                    </button>
                  )}
                  <button
                    type="button"
                    className={buttonStyles.primary}
                    disabled={approve.isPending}
                    onClick={() =>
                      approve.mutate(p.id, {
                        onSuccess: () => toast.success(`${p.owner?.fullName ?? p.email} approved. They can sign in now.`),
                        onError: (e: any) => toast.error(e?.message || 'Not approved.'),
                      })
                    }
                  >
                    Approve
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title={`Reject ${rejecting?.owner?.fullName ?? rejecting?.email ?? ''}?`}
        description="They see this reason when they try to sign in."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!rejecting) return;
            reject.mutate(
              { userId: rejecting.id, rejectionReason: reason.trim() },
              {
                onSuccess: () => {
                  toast.success('Sign-up rejected.');
                  setRejecting(null);
                },
                onError: (err: any) => toast.error(err?.message || 'Not rejected.'),
              },
            );
          }}
        >
          <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Reason
            <textarea
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="We could not verify the property details. Please sign up again with the GST number."
              className={`${fieldStyles} h-auto resize-none rounded-2xl py-2.5 font-normal`}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonStyles.ghost} onClick={() => setRejecting(null)}>
              Cancel
            </button>
            <button type="submit" className={buttonStyles.danger} disabled={reject.isPending || reason.trim().length < 5}>
              Reject sign-up
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/* ================================================================== */
/* Backups                                                             */
/* ================================================================== */

function BackupsView() {
  const [status, setStatus] = useState('');
  const { data, isLoading, isError, refetch } = useAdminBackupLogsFiltered(status);
  const run = useRunBackupSnapshot();
  const toast = useToast();
  const logs = data?.logs ?? [];
  const COUNT_KEYS = ['bookings', 'guests', 'units', 'invoices', 'payments', 'agencies'];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs<string>
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: '', label: 'All' },
            { value: 'SUCCESS', label: 'Succeeded' },
            { value: 'FAILED', label: 'Failed' },
          ]}
        />
        <button
          type="button"
          className={buttonStyles.primary}
          disabled={run.isPending}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: (r) => toast.success(`${r.succeeded} of ${r.properties} properties checked.${r.failed ? ` ${r.failed} failed.` : ''}`),
              onError: (e: any) => toast.error(e?.message || 'Check did not run.'),
            })
          }
        >
          {run.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
          Run check now
        </button>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : isError ? (
        <ErrorPanel what="the backup log" onRetry={() => refetch()} />
      ) : logs.length === 0 ? (
        <p className={`p-8 text-center text-sm text-slate-500 ${panelStyles}`}>No checks recorded yet. Use Run check now.</p>
      ) : (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-slate-100 text-xs text-slate-400 dark:border-slate-800">
              <tr>
                <Th>When</Th>
                <Th>Tenant</Th>
                <Th>Property</Th>
                <Th>Type</Th>
                <Th>Status</Th>
                <Th>Records</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((log) => {
                const counts = (log.recordCounts ?? {}) as Record<string, number>;
                return (
                  <tr key={log.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 tabular-nums">{format(new Date(log.createdAt), 'd MMM yyyy, HH:mm')}</td>
                    <td className="px-5 py-3">{log.property?.organization?.name}</td>
                    <td className="px-5 py-3">{log.property?.name}</td>
                    <td className="px-5 py-3">{sentence(log.syncType)}</td>
                    <td className="px-5 py-3">
                      <StatusPill tone={log.status === 'SUCCESS' ? 'green' : log.status === 'FAILED' ? 'red' : 'amber'}>{sentence(log.status)}</StatusPill>
                      {log.errorMessage && <p className="mt-1 max-w-xs text-xs text-rose-600">{log.errorMessage}</p>}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {COUNT_KEYS.filter((k) => counts[k] !== undefined)
                        .map((k) => `${Number(counts[k]).toLocaleString('en-IN')} ${k}`)
                        .join(', ') || 'None'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ================================================================== */
/* Invoice templates                                                   */
/* ================================================================== */

const STARTER_TEMPLATE = buildBrandedTemplate({
  accentColor: '#0B6E4F',
  invoiceTitle: 'Tax invoice',
  footerNote: 'Thank you for staying with us.',
  showBankDetails: false,
});

function TemplatesView() {
  const { data: templates = [], isLoading, isError, refetch } = useAdminTemplates();
  const save = useSaveAdminTemplate();
  const placeholders = useTemplatePlaceholdersQuery();
  const toast = useToast();
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const [selectedId, setSelectedId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [html, setHtml] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [mode, setMode] = useState<InvoiceMode>('GUEST');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewError, setPreviewError] = useState(false);

  const load = (t: AdminTemplate | 'new') => {
    if (t === 'new') {
      setSelectedId('new');
      setName('New platform template');
      setHtml(STARTER_TEMPLATE);
      setIsDefault(false);
    } else {
      setSelectedId(t.id);
      setName(t.name);
      setHtml(t.htmlContent);
      setIsDefault(t.isDefault);
    }
  };

  // Open the default (or first) template once the list arrives.
  useEffect(() => {
    if (selectedId === null && templates.length > 0) load(templates.find((t) => t.isDefault) ?? templates[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates]);

  // Live preview: the server compiles the HTML with sample data, the same way real invoices are built.
  useEffect(() => {
    if (!html) return;
    const id = setTimeout(() => {
      invoiceService
        .renderTemplatePreview(html, mode, true)
        .then((r) => {
          setPreviewHtml(r?.previewHtml ?? '');
          setPreviewError(false);
        })
        .catch(() => setPreviewError(true));
    }, 400);
    return () => clearTimeout(id);
  }, [html, mode]);

  const insert = (token: string) => {
    const el = editorRef.current;
    const start = el?.selectionStart ?? html.length;
    const end = el?.selectionEnd ?? html.length;
    setHtml(html.slice(0, start) + token + html.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const dirty = useMemo(() => {
    if (selectedId === 'new') return true;
    const t = templates.find((x) => x.id === selectedId);
    return !!t && (t.name !== name || t.htmlContent !== html || t.isDefault !== isDefault);
  }, [selectedId, templates, name, html, isDefault]);

  if (isLoading) return <Skeleton className="h-96 w-full rounded-3xl" />;
  if (isError) return <ErrorPanel what="templates" onRetry={() => refetch()} />;

  return (
    <div className="grid gap-5 xl:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Templates" className={`h-fit space-y-1 p-3 ${panelStyles}`}>
        <button type="button" className={`${buttonStyles.outline} mb-2 w-full`} onClick={() => load('new')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New template
        </button>
        {templates.length === 0 && <p className="px-2 py-2 text-xs text-slate-500">No templates yet.</p>}
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={selectedId === t.id ? 'true' : undefined}
            onClick={() => load(t)}
            className={`flex w-full cursor-pointer flex-col rounded-xl px-3 py-2 text-left text-[13px] ${
              selectedId === t.id ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span className="truncate font-semibold">{t.name}</span>
            <span className="truncate text-xs text-slate-500">
              {t.isDefault ? 'Platform default' : t.organization?.name ?? ''}
            </span>
          </button>
        ))}
      </nav>

      {selectedId && (
        <div className="min-w-0 space-y-4">
          <div className={`flex flex-wrap items-end gap-3 p-4 ${panelStyles}`}>
            <label className="min-w-[14rem] flex-1 space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} className={`${fieldStyles} font-normal`} />
            </label>
            <label className="flex h-10 items-center gap-2 text-[13px]">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="h-4 w-4 accent-emerald-700" />
              Platform default
            </label>
            <button
              type="button"
              className={buttonStyles.primary}
              disabled={!dirty || save.isPending || !name.trim() || !html.trim()}
              onClick={() =>
                save.mutate(
                  { id: selectedId === 'new' ? undefined : selectedId, name: name.trim(), htmlContent: html, isDefault },
                  {
                    onSuccess: (res: any) => {
                      toast.success('Template saved.');
                      const savedId = res?.id ?? res?.template?.id;
                      if (selectedId === 'new' && savedId) setSelectedId(savedId);
                    },
                    onError: (e: any) => toast.error(e?.message || 'Template was not saved.'),
                  },
                )
              }
            >
              {save.isPending ? 'Saving' : 'Save template'}
            </button>
          </div>

          <div className="grid gap-4 2xl:grid-cols-2">
            <div className={`space-y-3 p-4 ${panelStyles}`}>
              <label htmlFor="admin-template-code" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                HTML
              </label>
              <textarea
                id="admin-template-code"
                ref={editorRef}
                spellCheck={false}
                value={html}
                onChange={(e) => setHtml(e.target.value)}
                className="h-[420px] w-full resize-y rounded-2xl bg-slate-900 p-3 font-mono text-xs leading-relaxed text-emerald-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Placeholders: click to insert</p>
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                  {(placeholders.data?.placeholders ?? []).map((ph) => (
                    <button
                      key={ph.key}
                      type="button"
                      title={ph.description}
                      onClick={() => insert(ph.key)}
                      className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[10.5px] hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950"
                    >
                      {ph.key}
                    </button>
                  ))}
                </div>
                <p className="mb-1.5 mt-3 text-xs font-semibold text-slate-600 dark:text-slate-300">Conditional sections</p>
                <div className="flex flex-wrap gap-1.5">
                  {(placeholders.data?.conditions ?? []).map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      title={c.usage}
                      onClick={() => insert(`{{#${c.name}}}\n\n{{/${c.name}}}`)}
                      className="rounded-md bg-amber-50 px-2 py-1 font-mono text-[10.5px] text-amber-900 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-200"
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={`space-y-3 p-4 ${panelStyles}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Live preview with sample data</p>
                <SegmentedTabs<InvoiceMode>
                  label="Preview as"
                  size="sm"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'GUEST', label: 'Guest' },
                    { value: 'AGENCY', label: 'Agency' },
                    { value: 'CANCELLATION', label: 'Cancellation' },
                  ]}
                />
              </div>
              {previewError && <p className="text-xs text-rose-600">Preview could not be built. Check the HTML.</p>}
              <iframe title="Template preview" srcDoc={previewHtml} sandbox="" className="h-[520px] w-full rounded-2xl border border-slate-200 bg-white dark:border-slate-700" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
