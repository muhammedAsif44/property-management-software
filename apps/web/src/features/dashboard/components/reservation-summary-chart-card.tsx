import React, { useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';

interface ReservationSummaryChartCardProps {
  bookings?: { status: string; createdAt?: string }[];
  loading?: boolean;
}

const ROWS = [
  { status: 'CONFIRMED', label: 'Confirmed', bar: 'bg-emerald-700' },
  { status: 'CHECKED_IN', label: 'Checked in', bar: 'bg-blue-600' },
  { status: 'CHECKED_OUT', label: 'Checked out', bar: 'bg-slate-500' },
  { status: 'CANCELLED', label: 'Cancelled', bar: 'bg-rose-500' },
];

/** How the bookings made in a period stand today, from the latest 100 bookings. */
export function ReservationSummaryChartCard({ bookings = [], loading = false }: ReservationSummaryChartCardProps) {
  const [days, setDays] = useState(30);
  const since = Date.now() - days * 86400000;
  const recent = days === 0 ? bookings : bookings.filter((b) => b.createdAt && Date.parse(b.createdAt) >= since);

  return (
    <div className="bg-white dark:bg-[#111c17] rounded-xl border border-slate-200/90 dark:border-[#1d3329] h-full">
      <div className="p-4 pb-3 border-b border-slate-100 dark:border-[#1d3329] flex items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">Reservation summary</h3>
          <p className="text-[11px] text-slate-400 font-medium mt-0.5">{recent.length} bookings made in this period</p>
        </div>
        <select
          aria-label="Period"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#16241e] border border-slate-200 dark:border-[#1d3329] px-3 py-1.5 cursor-pointer"
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={0}>All</option>
        </select>
      </div>

      {loading ? (
        <Skeleton className="m-4 h-32" />
      ) : (
        <dl className="p-4 space-y-3">
          {ROWS.map((row) => {
            const count = recent.filter((b) => b.status === row.status).length;
            return (
              <div key={row.status} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3 text-xs">
                <dt className="font-semibold text-slate-600 dark:text-slate-300">{row.label}</dt>
                <div aria-hidden="true" className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className={`h-2 rounded-full ${row.bar}`} style={{ width: `${recent.length ? (count / recent.length) * 100 : 0}%` }} />
                </div>
                <dd className="text-right font-bold tabular-nums text-slate-900 dark:text-white">{count}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}
