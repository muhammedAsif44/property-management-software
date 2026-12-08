'use client';

import React, { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';
import { todayISO } from '@/lib/dates';
import { usePropertyStore, useActivePropertyQuery, useMyPropertiesQuery } from '@/features/properties';
import { authService } from '@/features/auth';
import { AppShell } from '@/components/app-shell';
import {
  useDashboardAnalyticsQuery,
  useAutoCheckoutMutation,
  DashboardKpiGrid,
  UpcomingArrivalsCard,
  RoomStatusDonutCard,
  ReservationSummaryChartCard,
  RecentActivityCard,
  UpcomingArrivalItem,
  RecentActivityItem,
} from '@/features/dashboard';
import { useHousekeepingUnitsQuery } from '@/features/housekeeping';
import { useBookingsQuery } from '@/features/bookings';
import {
  LayoutDashboard,
  Calendar,
  Receipt,
  BarChart3,
  RefreshCw,
  AlertTriangle,
  Calendar as CalendarIcon,
  Plus,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { useTheme } from '@/lib/theme/theme-context';
import { formatDisplayName } from '@/lib/utils';

export default function DashboardPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  // Query active & my properties on load
  const { isError: propError, error: propQueryError } = useActivePropertyQuery();
  useMyPropertiesQuery();
  const activeProperty = usePropertyStore((state) => state.activeProperty);

  // TanStack Query profile to resolve user role and name
  const { data: profileData } = useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: () => authService.getProfile(),
    staleTime: 600000,
    retry: false,
  });

  const user = profileData?.user;
  const userRole = user?.role || 'OWNER';
  const isOwner = userRole === 'OWNER' || userRole === 'SUPER_ADMIN';
  const isManager = userRole === 'MANAGER';
  const isHousekeeper = userRole === 'HOUSEKEEPING';

  // Resolved user display name
  const userName = useMemo(() => {
    if (!user) return 'Manager';
    const fullName = user.fullName || user.name || '';
    if (fullName) return formatDisplayName(fullName.split(' ')[0]);
    if (user.email) return user.email.split('@')[0];
    return 'Manager';
  }, [user]);

  // Live analytics data
  const {
    data: analyticsData,
    isLoading: analyticsLoading,
    isError: analyticsError,
    error: queryError,
    refetch: refetchAnalytics,
  } = useDashboardAnalyticsQuery(activeProperty?.id);

  // Live housekeeping units for Room Status breakdown
  const { data: housekeepingData, isLoading: housekeepingLoading } = useHousekeepingUnitsQuery(
    activeProperty?.id
  );

  // Live bookings for upcoming arrivals and activity stream
  const { data: bookingsData, isLoading: bookingsLoading } = useBookingsQuery({
    propertyId: activeProperty?.id,
    limit: 100,
  });

  // Fallback active property initialization
  useEffect(() => {
    if (analyticsData?.property && !activeProperty) {
      usePropertyStore.getState().setActiveProperty(analyticsData.property as any);
    }
  }, [analyticsData, activeProperty]);

  // Auto-checkout mutation
  const autoCheckoutMutation = useAutoCheckoutMutation(activeProperty?.id);

  // Redirect to login if user session is unauthenticated (401)
  useEffect(() => {
    const isUnauthError = (err: any) =>
      err?.statusCode === 401 || err?.message?.toLowerCase().includes('unauthorized');

    if (isUnauthError(queryError) || isUnauthError(propQueryError)) {
      router.push('/login');
    }
  }, [queryError, propQueryError, router]);

  // Redirect Housekeeping staff directly to their dedicated task workspace
  useEffect(() => {
    if (isHousekeeper) {
      router.push('/housekeeping');
    }
  }, [isHousekeeper, router]);

  // Every number here comes from the server. Empty means empty.
  const bookings: any[] = useMemo(
    () => bookingsData?.bookings || (Array.isArray(bookingsData) ? bookingsData : []),
    [bookingsData],
  );

  const roomStatusBreakdown = useMemo(() => {
    const raw = housekeepingData as any;
    // The API wraps the list in `data`.
    const units: any[] = raw?.units || raw?.data?.units || [];
    const counts = { totalRooms: units.length, occupied: 0, available: 0, outOfOrder: 0, maintenance: 0 };
    for (const u of units) {
      if (u.bookings?.[0]?.status === 'CHECKED_IN') counts.occupied += 1;
      else if (u.cleanlinessStatus === 'OUT_OF_ORDER') counts.outOfOrder += 1;
      else if (u.cleanlinessStatus === 'DIRTY') counts.maintenance += 1;
      else counts.available += 1;
    }
    return counts;
  }, [housekeepingData]);

  const arrivalsList: UpcomingArrivalItem[] = useMemo(() => {
    const today = todayISO();
    return bookings
      .filter((b) => b.status === 'CONFIRMED' && String(b.checkInDate).slice(0, 10) >= today)
      .sort((a, b) => String(a.checkInDate).localeCompare(String(b.checkInDate)))
      .slice(0, 5)
      .map((b) => ({
        id: b.id,
        guestName: b.guest?.fullName || b.guestName || 'Guest',
        phone: b.guest?.phone || '',
        roomType: b.roomType?.name || '',
        unitNumber: b.roomUnit?.unitNumber || undefined,
        checkInDate: b.checkInDate,
        nights: Math.max(1, Math.round((Date.parse(b.checkOutDate) - Date.parse(b.checkInDate)) / 86400000)),
        channel: b.channel,
        status: 'Confirmed',
      }));
  }, [bookings]);

  const activitiesList: RecentActivityItem[] = useMemo(
    () =>
      [...bookings]
        .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
        .slice(0, 5)
        .map((b) => {
          const room = b.roomType?.name || 'a room';
          const type = b.status === 'CHECKED_IN' ? 'CHECK_IN' : b.status === 'CHECKED_OUT' ? 'CHECK_OUT' : 'BOOKING';
          const title =
            type === 'CHECK_IN' ? `Checked in, ${room}` : type === 'CHECK_OUT' ? `Checked out, ${room}` : `Booking, ${room}`;
          return {
            id: b.id,
            type,
            title,
            subtitle: b.guest?.fullName || 'Guest',
            timeAgo: formatDistanceToNow(new Date(b.updatedAt || b.createdAt), { addSuffix: true }),
          } as RecentActivityItem;
        }),
    [bookings],
  );

  const metrics = analyticsData?.metrics && {
    ...analyticsData.metrics,
    totalRooms: roomStatusBreakdown.totalRooms,
    occupiedRooms: roomStatusBreakdown.occupied,
    occupancyRate: roomStatusBreakdown.totalRooms
      ? Math.round((roomStatusBreakdown.occupied / roomStatusBreakdown.totalRooms) * 100)
      : 0,
  };

  return (
    <AppShell
      sectionIcon={LayoutDashboard}
      sectionTitle={t('sectionDashboard') || 'Dashboard Hub'}
      sectionDescription={`Welcome back, ${userName}! Here's your property overview.`}
      sectionActions={
        <div className="flex items-center gap-2">
          {/* Today's Date Indicator Badge */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs">
            <CalendarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Today, {format(new Date(), 'd MMM yyyy')}</span>
          </div>

          <button
            onClick={() => refetchAnalytics()}
            className="w-8.5 h-8.5 flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 transition-all cursor-pointer shadow-2xs"
            title="Refresh Live Data"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </button>
        </div>
      }
      layout="wide"
    >
      <div className="space-y-4 w-full">
        {/* Error Banner with Retry */}
        {analyticsError && (queryError as any)?.statusCode !== 401 && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 flex items-center justify-between gap-4 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <p className="text-xs font-bold">
                {(queryError as any)?.message || 'Failed to load live analytics.'}
              </p>
            </div>
            <button
              onClick={() => refetchAnalytics()}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* ─── 1. Essential KPI Summary Grid (Bento Grid with Spotlight Cards) ─── */}
        <DashboardKpiGrid metrics={metrics} loading={analyticsLoading} />

        {/* ─── 2. Operational Row (Upcoming Arrivals & Room Status) ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Upcoming Arrivals Table (Left 7 Columns) */}
          <div className="lg:col-span-7">
            <UpcomingArrivalsCard
              arrivals={arrivalsList}
              loading={bookingsLoading || analyticsLoading}
            />
          </div>

          {/* Room Status Donut Breakdown (Right 5 Columns) */}
          <div className="lg:col-span-5">
            <RoomStatusDonutCard
              status={roomStatusBreakdown}
              loading={housekeepingLoading || analyticsLoading}
            />
          </div>
        </div>

        {/* ─── 3. Trends & Activity Row (Reservation Summary & Recent Activity) ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Reservation Summary & Trend Spline (Left 7 Columns) */}
          <div className="lg:col-span-7">
            <ReservationSummaryChartCard bookings={bookings} loading={bookingsLoading} />
          </div>

          {/* Recent Activity Feed (Right 5 Columns) */}
          <div className="lg:col-span-5">
            <RecentActivityCard
              activities={activitiesList}
              loading={bookingsLoading || analyticsLoading}
            />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
