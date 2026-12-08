'use client';

import React from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface CalendarToolbarProps {
  spanDays: number;
  startDate: string;
  endDate: string;
  onChangeSpan: (days: number) => void;
  onShiftDays: (dir: number) => void;
  onGoToToday: () => void;
  onExportCSV: () => void;
  onRefetch: () => void;
  formatRangeLabel: (start: string, end: string) => string;
}

const SPANS = [
  { days: 7, label: '7 days' },
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
];

const CONTROL =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

export function CalendarToolbar({
  spanDays,
  startDate,
  endDate,
  onChangeSpan,
  onShiftDays,
  onGoToToday,
  onExportCSV,
  onRefetch,
  formatRangeLabel,
}: CalendarToolbarProps) {
  const router = useRouter();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onGoToToday} className={CONTROL}>
          Today
        </button>
        <button type="button" onClick={() => onShiftDays(-1)} aria-label="Previous dates" className={`${CONTROL} w-9 px-0`}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onShiftDays(1)} aria-label="Next dates" className={`${CONTROL} w-9 px-0`}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <p className="px-1 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
          {formatRangeLabel(startDate, endDate)}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Days shown" className="flex h-9 items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
          {SPANS.map((span) => (
            <button
              key={span.days}
              type="button"
              onClick={() => onChangeSpan(span.days)}
              aria-pressed={spanDays === span.days}
              className={`h-8 rounded-md px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                spanDays === span.days
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {span.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={onRefetch} aria-label="Refresh calendar" className={`${CONTROL} w-9 px-0`}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={onExportCSV} aria-label="Export CSV" className={`${CONTROL} w-9 px-0`}>
          <Download className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => router.push('/bookings/new')}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 text-xs font-bold text-white hover:bg-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> New booking
        </button>
      </div>
    </div>
  );
}
