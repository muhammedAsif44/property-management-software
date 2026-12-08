'use client';

import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Loader2, Lock, LockOpen } from 'lucide-react';
import { Modal, buttonStyles, fieldStyles } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { useAuthProfileQuery } from '@/features/auth/hooks/use-auth';
import { DayCloseRecord, useCloseDayMutation, useDayCloseQuery, useReopenDayMutation } from '../api/use-finance';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inr = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const dayLabel = (d: string) => format(new Date(`${d}T00:00:00`), 'EEE, d MMM yyyy');

function differenceText(diff: number) {
  if (Math.abs(diff) < 0.01) return { text: 'Matches the records', tone: 'text-emerald-700 dark:text-emerald-300' };
  return diff < 0
    ? { text: `Short by ${inr(diff)}`, tone: 'text-rose-600' }
    : { text: `Over by ${inr(diff)}`, tone: 'text-amber-700 dark:text-amber-300' };
}

/**
 * End-of-day cash count. Shows what should be in the cash drawer, takes the counted amount,
 * and closes the day, which locks its money records. The owner can reopen a closed day.
 */
export function DayCloseDialog({
  open,
  onOpenChange,
  propertyId,
  initialDate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  propertyId?: string;
  initialDate?: string;
}) {
  const toast = useToast();
  const today = ymd(new Date());
  const [date, setDate] = useState(initialDate ?? today);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [reopenReason, setReopenReason] = useState('');

  useEffect(() => {
    if (open) {
      setDate(initialDate ?? today);
      setCounted('');
      setNote('');
      setReopenReason('');
    }
  }, [open, initialDate, today]);

  const { data: profile } = useAuthProfileQuery();
  const role: string = (profile as any)?.user?.role || (profile as any)?.data?.user?.role || '';
  const canReopen = role === 'OWNER' || role === 'SUPER_ADMIN';

  const { data, isLoading, isError, error } = useDayCloseQuery(propertyId, date, open);
  const close = useCloseDayMutation();
  const reopen = useReopenDayMutation();

  const live = data?.live;
  const countedNum = counted.trim() === '' ? null : Number(counted);
  const diff = live && countedNum !== null && Number.isFinite(countedNum) ? Math.round((countedNum - live.cashExpected) * 100) / 100 : null;
  const label = 'block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (countedNum === null || !Number.isFinite(countedNum) || countedNum < 0) return toast.error('Enter the cash you counted, 0 or more.');
    if (Math.round(countedNum * 100) !== countedNum * 100) return toast.error('Use at most 2 decimal places.');
    if (diff !== null && Math.abs(diff) >= 0.01 && !note.trim()) return toast.error('The count does not match. Add a note that explains the difference.');
    close.mutate(
      { propertyId, date, countedCash: countedNum, note: note.trim() || undefined },
      {
        onSuccess: () => toast.success(`${dayLabel(date)} is closed and locked.`),
        onError: (err: any) => toast.error(err?.message || 'The day was not closed.'),
      },
    );
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Close the day" description="Count the cash in the drawer and lock the day's money records.">
      <div className="space-y-4 text-[13px]">
        <label className={label}>
          Day
          <input type="date" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${fieldStyles} font-normal`} />
        </label>

        {isLoading || !data ? (
          isError ? (
            <p role="alert" className="text-sm text-rose-600">{(error as any)?.message || 'Could not load this day.'}</p>
          ) : (
            <p className="flex items-center gap-2 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Working out the numbers...
            </p>
          )
        ) : data.close ? (
          <ClosedDay
            record={data.close}
            canReopen={canReopen}
            reason={reopenReason}
            onReason={setReopenReason}
            busy={reopen.isPending}
            onReopen={() => {
              if (reopenReason.trim().length < 3) return toast.error('Give a reason of at least 3 characters.');
              reopen.mutate(
                { id: data.close!.id, reason: reopenReason.trim() },
                {
                  onSuccess: () => {
                    toast.success(`${dayLabel(date)} is open again.`);
                    setReopenReason('');
                  },
                  onError: (err: any) => toast.error(err?.message || 'The day was not reopened.'),
                },
              );
            }}
          />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <table className="w-full tabular-nums">
              <caption className="sr-only">Cash that should be in the drawer</caption>
              <tbody className="[&_td]:py-1.5">
                <tr>
                  <td className="text-slate-600 dark:text-slate-300">
                    Cash at start
                    <span className="block text-[11px] text-slate-500">
                      {live!.openingFrom ? `Counted at the close of ${format(new Date(`${live!.openingFrom}T00:00:00`), 'd MMM')}` : 'No earlier close, so it starts at 0'}
                    </span>
                  </td>
                  <td className="text-right">{inr(live!.openingCash)}</td>
                </tr>
                <tr>
                  <td className="text-slate-600 dark:text-slate-300">Cash taken from guests</td>
                  <td className="text-right text-emerald-700 dark:text-emerald-300">+{inr(live!.cashIn)}</td>
                </tr>
                {live!.cashRefunds > 0 && (
                  <tr>
                    <td className="text-slate-600 dark:text-slate-300">Cash refunded</td>
                    <td className="text-right text-rose-600">-{inr(live!.cashRefunds)}</td>
                  </tr>
                )}
                <tr>
                  <td className="text-slate-600 dark:text-slate-300">Cash expenses</td>
                  <td className="text-right text-rose-600">-{inr(live!.cashOut)}</td>
                </tr>
                <tr className="border-t border-slate-200 font-bold dark:border-slate-700">
                  <td>Should be in the drawer</td>
                  <td className="text-right">{inr(live!.cashExpected)}</td>
                </tr>
              </tbody>
            </table>

            <label className={label}>
              Cash counted in the drawer (₹)
              <input
                required
                autoFocus
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
                placeholder={String(live!.cashExpected)}
                className={`${fieldStyles} font-normal tabular-nums`}
              />
            </label>
            {diff !== null && (
              <p aria-live="polite" className={`-mt-2 text-xs font-semibold ${differenceText(diff).tone}`}>
                {differenceText(diff).text}
              </p>
            )}
            <label className={label}>
              Note {diff !== null && Math.abs(diff) >= 0.01 ? '(needed: explain the difference)' : '(optional)'}
              <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 200 given as change float" className={`${fieldStyles} font-normal`} />
            </label>

            <DaySummary live={live!} />

            <p className="flex gap-2 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-950/40 dark:text-slate-300">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Closing locks this day. No payment, refund, expense or extra charge can be added or removed for it until the owner reopens it.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonStyles.ghost} onClick={() => onOpenChange(false)}>
                Cancel
              </button>
              <button type="submit" className={buttonStyles.primary} disabled={close.isPending}>
                {close.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Close the day
              </button>
            </div>
          </form>
        )}

        {data && data.history.length > 0 && (
          <section aria-label="Recent closes" className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <h3 className="mb-1.5 text-xs font-semibold text-slate-500">Recent closes</h3>
            <ul className="space-y-0.5">
              {data.history.slice(0, 7).map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => setDate(h.date)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span className={h.reopenedAt ? 'text-slate-400 line-through' : ''}>{dayLabel(h.date)}</span>
                    <span className={`tabular-nums ${h.reopenedAt ? 'text-slate-400' : differenceText(h.difference).tone}`}>
                      {h.reopenedAt ? 'Reopened' : Math.abs(h.difference) < 0.01 ? inr(h.cashCounted) : differenceText(h.difference).text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}

function DaySummary({ live }: { live: DayCloseRecord['summary'] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-2xl border border-slate-100 p-3 text-xs dark:border-slate-800">
      <dt className="text-slate-500">Money in (all modes)</dt>
      <dd className="text-right font-semibold tabular-nums">{inr(live.totals.moneyIn)}</dd>
      <dt className="text-slate-500">Money out</dt>
      <dd className="text-right font-semibold tabular-nums">{inr(live.totals.moneyOut)}</dd>
      <dt className="text-slate-500">Extra charges billed</dt>
      <dd className="text-right font-semibold tabular-nums">{inr(live.charges?.total ?? 0)}</dd>
      <dt className="text-slate-500">Guests arrived / left</dt>
      <dd className="text-right font-semibold tabular-nums">
        {live.arrivals} / {live.departures}
      </dd>
    </dl>
  );
}

function ClosedDay({
  record,
  canReopen,
  reason,
  onReason,
  busy,
  onReopen,
}: {
  record: DayCloseRecord;
  canReopen: boolean;
  reason: string;
  onReason: (v: string) => void;
  busy: boolean;
  onReopen: () => void;
}) {
  const d = differenceText(record.difference);
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        Closed {format(new Date(record.closedAt), "d MMM 'at' h:mm a")}
        {record.closedBy ? ` by ${record.closedBy}` : ''}
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 tabular-nums">
        <dt className="text-slate-500">Cash at start</dt>
        <dd className="text-right">{inr(record.openingCash)}</dd>
        <dt className="text-slate-500">Should have been</dt>
        <dd className="text-right">{inr(record.cashExpected)}</dd>
        <dt className="text-slate-500">Counted</dt>
        <dd className="text-right font-bold">{inr(record.cashCounted)}</dd>
        <dt className="text-slate-500">Difference</dt>
        <dd className={`text-right font-semibold ${d.tone}`}>{d.text}</dd>
      </dl>
      {record.note && <p className="text-xs text-slate-600 dark:text-slate-300">Note: {record.note}</p>}
      {record.summary?.totals && <DaySummary live={record.summary} />}
      {canReopen ? (
        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Reopen to fix a mistake
            <input maxLength={200} value={reason} onChange={(e) => onReason(e.target.value)} placeholder="Reason, e.g. payment missed" className={`${fieldStyles} font-normal`} />
          </label>
          <div className="flex justify-end">
            <button type="button" className={buttonStyles.outline} disabled={busy} onClick={onReopen}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />}
              Reopen the day
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">Only the owner can reopen a closed day.</p>
      )}
    </div>
  );
}
