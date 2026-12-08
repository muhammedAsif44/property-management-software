'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { CalendarDays, AlertTriangle, Building2, RotateCcw } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { EmptyState } from '@/components/ui/empty-state';
import { useOccupancyQuery } from '@/features/bookings/api/use-bookings';
import { useActivePropertyQuery, usePropertyStore } from '@/features/properties';
import { useTranslation } from '@/lib/i18n';
import { addDaysISO, eachDayISO, formatDayISO, todayISO } from '@/lib/dates';
import dynamic from 'next/dynamic';

// Modular Calendar Components
import { CalendarToolbar } from '@/features/bookings/components/calendar/calendar-toolbar';
import { MultiTenantBookingCalendar, RawBooking } from '@/features/bookings/components/calendar/multi-tenant-booking-calendar';
import { BookingPreviewPopover, TargetRect } from '@/features/bookings/components/booking-preview-popover';
import type { BookingStatus, OccupancyCellBooking } from '@/features/bookings/types/booking.types';

/** Calendar tile booking -> the shape the quick preview card shows. */
function toPreviewBooking(b: RawBooking): OccupancyCellBooking {
  return {
    id: b.id,
    guestName: b.guestName,
    guestPhone: null,
    status: String(b.status).toUpperCase() as BookingStatus,
    checkInDate: b.checkIn,
    checkOutDate: b.checkOut,
    roomTypeId: b.roomTypeId,
    roomUnitId: b.roomId || null,
    unitNumber: b.unitNumber ?? null,
    channel: String(b.channel),
    adults: b.guestCount ?? 1,
    children: 0,
  };
}

const BookingDetailsDrawer = (dynamic as any)(
  () => import('@/features/bookings/components/booking-details-drawer').then((m) => m.BookingDetailsDrawer),
  { ssr: false }
);

/* ─── Helpers ─── */
const formatRangeLabel = (start: string, end: string) => {
  // `end` is the day after the last column.
  const last = addDaysISO(end, -1);
  return `${formatDayISO(start, { day: '2-digit', month: 'short' })} - ${formatDayISO(last, { day: '2-digit', month: 'short', year: 'numeric' })}`;
};

/* ─── Skeleton Loader ─── */
function CalendarSkeleton() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden p-4 space-y-4">
      <div className="flex gap-2">
        <Skeleton className="w-56 h-10 rounded-lg shrink-0 opacity-60" />
        <div className="flex flex-1 gap-2 overflow-hidden">
          {Array.from({ length: 14 }).map((_, i) => (
            <Skeleton key={`h-${i}`} className="h-10 w-14 rounded-lg shrink-0 opacity-50" />
          ))}
        </div>
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-2 items-center">
          <Skeleton className="w-56 h-12 rounded-lg shrink-0 opacity-70" />
          <div className="flex flex-1 gap-2 overflow-hidden">
            {Array.from({ length: 14 }).map((_, j) => (
              <Skeleton key={j} className="w-14 h-12 rounded-lg shrink-0 opacity-40" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function OccupancyPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const toast = useToast();
  useActivePropertyQuery();
  const activeProperty = usePropertyStore((s) => s.activeProperty);

  // Date range state
  const [spanDays, setSpanDays] = useState<number>(14);
  const [startDate, setStartDate] = useState(() => todayISO());
  const [endDate, setEndDate] = useState(() => addDaysISO(todayISO(), 14));

  // Right-Side Booking Details Drawer state
  const [selectedDrawerBookingId, setSelectedDrawerBookingId] = useState<string | null>(null);
  // Tap a booking: quick summary first; "open details" goes on to the full drawer.
  const [preview, setPreview] = useState<{ booking: RawBooking; rect: TargetRect | null } | null>(null);

  const { data, isLoading, isError, refetch } = useOccupancyQuery(
    activeProperty?.id || '',
    startDate,
    endDate
  );

  const handleChangeSpan = useCallback((days: number) => {
    setSpanDays(days);
    setEndDate(addDaysISO(startDate, days));
  }, [startDate]);

  const handleShiftDays = useCallback(
    (dir: number) => {
      const amount = spanDays === 14 ? 7 : spanDays === 7 ? 4 : 15;
      setStartDate((s) => addDaysISO(s, dir * amount));
      setEndDate((e) => addDaysISO(e, dir * amount));
    },
    [spanDays]
  );

  const handleGoToToday = useCallback(() => {
    setStartDate(todayISO());
    setEndDate(addDaysISO(todayISO(), spanDays));
  }, [spanDays]);

  // The CSV uses the same server numbers as the screen.
  const exportCSV = useCallback(() => {
    if (!data?.roomTypes || !data?.dates) return;
    let csvContent = 'data:text/csv;charset=utf-8,Room Type,' + data.dates.join(',') + '\n';
    for (const rt of data.roomTypes) {
      const row = [rt.name];
      for (const d of data.dates) {
        const cell = data.occupancy?.[rt.id]?.[d];
        row.push(cell ? `${cell.available}/${cell.total} available` : '');
      }
      csvContent += row.join(',') + '\n';
    }
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `occupancy-${startDate}-to-${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Occupancy grid exported to CSV', 'Export Success');
  }, [data, startDate, endDate, toast]);

  const dates = useMemo(
    () => (data?.dates?.length ? data.dates : eachDayISO(startDate, endDate)),
    [data?.dates, startDate, endDate],
  );

  const roomTypes = useMemo(
    () =>
      (data?.roomTypes ?? []).map((rt) => ({
        id: rt.id,
        name: rt.name,
        totalUnits: rt.roomUnits.length || rt.totalUnits,
        rooms: rt.roomUnits.map((u) => ({
          id: u.id,
          roomTypeId: rt.id,
          unitNumber: u.unitNumber,
          isOutOfOrder: u.cleanlinessStatus === 'OUT_OF_ORDER',
        })),
      })),
    [data?.roomTypes],
  );

  const bookings = useMemo(
    () =>
      Object.values(data?.bookingsMap ?? {}).map((b) => ({
        id: b.id,
        roomId: b.roomUnitId ?? '',
        unitNumber: b.unitNumber ?? undefined,
        roomTypeId: b.roomTypeId,
        guestName: b.guestName,
        checkIn: b.checkInDate,
        checkOut: b.checkOutDate,
        channel: b.channel,
        status: b.status,
        guestCount: b.adults + b.children,
      })),
    [data?.bookingsMap],
  );

  return (
    <AppShell
      sectionIcon={CalendarDays}
      breadcrumb={{ parent: t('frontDeskOperations') || 'Front Desk Operations' }}
      sectionTitle={t('occupancyCalendar') || 'Room Calendar & Tape Chart'}
      sectionDescription="Click a free day to book it. Click a bar to open the booking."
      layout="wide"
    >
      <div className="space-y-3.5 w-full">
        {/* Modular Header Toolbar */}
        <CalendarToolbar
          spanDays={spanDays}
          startDate={startDate}
          endDate={endDate}
          onChangeSpan={handleChangeSpan}
          onShiftDays={handleShiftDays}
          onGoToToday={handleGoToToday}
          onExportCSV={exportCSV}
          onRefetch={refetch}
          formatRangeLabel={formatRangeLabel}
        />

        {/* Main Calendar Section */}
        {isLoading ? (
          <CalendarSkeleton />
        ) : isError ? (
          <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
            <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
              Failed to load room calendar data
            </h3>
            <button
              onClick={() => refetch()}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-800 text-white font-bold text-xs hover:bg-emerald-900 transition-all cursor-pointer shadow-2xs mt-2"
            >
              <RotateCcw className="w-3 h-3 inline mr-1.5" />
              Retry
            </button>
          </div>
        ) : roomTypes.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No room types yet"
            description="Add room types and rooms to see availability here."
            action={
              <button
                type="button"
                onClick={() => router.push('/rooms')}
                className="min-h-11 px-4 rounded-lg bg-emerald-800 text-white font-bold text-xs hover:bg-emerald-900 cursor-pointer"
              >
                Add room types
              </button>
            }
          />
        ) : (
          <MultiTenantBookingCalendar
            dates={dates}
            todayDate={todayISO()}
            occupancyData={data?.occupancy}
            roomTypes={roomTypes}
            rawBookings={bookings}
            onBookingClick={(b, rect) =>
              setPreview({
                booking: b,
                rect: rect
                  ? { top: rect.top, left: rect.left, bottom: rect.bottom, right: rect.right, width: rect.width, height: rect.height }
                  : null,
              })
            }
            onAddRoomClick={(roomTypeId) => {
              router.push(`/rooms?addRoomFor=${roomTypeId}`);
            }}
          />
        )}
      </div>

      {preview && (
        <BookingPreviewPopover
          targetRect={preview.rect}
          bookings={[toPreviewBooking(preview.booking)]}
          dateLabel={`${formatDayISO(preview.booking.checkIn, { day: 'numeric', month: 'short' })} to ${formatDayISO(preview.booking.checkOut, { day: 'numeric', month: 'short' })}`}
          roomTypeName={roomTypes.find((rt) => rt.id === preview.booking.roomTypeId)?.name}
          onClose={() => setPreview(null)}
          onOpenDrawer={(id) => {
            setPreview(null);
            setSelectedDrawerBookingId(id);
          }}
        />
      )}

      {/* Right-Side Booking Details Drawer */}
      {selectedDrawerBookingId && (
        <BookingDetailsDrawer
          bookingId={selectedDrawerBookingId}
          onClose={() => setSelectedDrawerBookingId(null)}
        />
      )}
    </AppShell>
  );
}
