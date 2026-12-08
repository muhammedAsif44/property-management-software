'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, BookOpenCheck, Download, Loader2, Lock, Plus, Trash2, Undo2 } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Modal, buttonStyles, fieldStyles, panelStyles } from '@/components/ui/panel';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { usePropertyStore, useActivePropertyQuery } from '@/features/properties';
import {
  CashbookEntry,
  EXPENSE_CATEGORY_LABEL,
  ExpenseCategory,
  PAYMENT_MODE_LABEL,
  PaymentMode,
  useCashbookQuery,
  useCreateExpenseMutation,
  useDeleteExpenseMutation,
} from '@/features/finance/api/use-finance';
import { CHARGE_CATEGORY_LABEL, ChargeCategory } from '@/features/bookings/api/use-booking-charges';
import dynamic from 'next/dynamic';
const DayCloseDialog = dynamic(() => import('@/features/finance/components/day-close-dialog').then((m) => m.DayCloseDialog), { ssr: false });

type Preset = 'today' | 'week' | 'month' | 'lastMonth' | 'custom';
type Kind = 'ALL' | 'IN' | 'OUT';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inr = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const signed = (n: number) => `${n < 0 ? '-' : n > 0 ? '+' : ''}${inr(n)}`;

function rangeFor(p: Exclude<Preset, 'custom'>): [string, string] {
  const now = new Date();
  if (p === 'today') return [ymd(now), ymd(now)];
  if (p === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - ((now.getDay() + 6) % 7)); // Monday
    return [ymd(start), ymd(now)];
  }
  if (p === 'month') return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), ymd(now)];
  return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
}

export default function FinancePage() {
  useActivePropertyQuery();
  const activeProperty = usePropertyStore((s) => s.activeProperty);
  const toast = useToast();

  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState<[string, string]>(rangeFor('month'));
  const [from, to] = preset === 'custom' ? custom : rangeFor(preset);
  const [kind, setKind] = useState<Kind>('ALL');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CashbookEntry | null>(null);
  const [closing, setClosing] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useCashbookQuery(activeProperty?.id, from, to);
  const remove = useDeleteExpenseMutation();

  const entries = useMemo(
    () => (data?.entries ?? []).filter((e) => kind === 'ALL' || (kind === 'IN' ? e.kind !== 'OUT' : e.kind === 'OUT')),
    [data, kind],
  );
  const byDay = useMemo(() => {
    const m = new Map<string, CashbookEntry[]>();
    for (const e of entries) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return [...m.entries()];
  }, [entries]);

  const exportCsv = () => {
    if (!data) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Date', 'Type', 'Description', 'Category', 'Mode', 'Recorded by', 'Amount'].map(esc).join(','),
      ...data.entries.map((e) =>
        [
          e.date,
          e.kind === 'OUT' ? 'Money out' : e.kind === 'REFUND' ? 'Refund' : 'Money in',
          [e.label, e.detail].filter(Boolean).join(' - '),
          e.category ? EXPENSE_CATEGORY_LABEL[e.category] : '',
          PAYMENT_MODE_LABEL[e.mode] ?? e.mode,
          e.by ?? '',
          e.amount.toFixed(2),
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash-book_${activeProperty?.name?.replace(/\W+/g, '-') ?? 'property'}_${from}_to_${to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const t = data?.totals;
  const closedDays = useMemo(() => new Set(data?.closedDays ?? []), [data]);

  return (
    <AppShell
      sectionIcon={BookOpenCheck}
      breadcrumb={{ parent: 'Money' }}
      sectionTitle="Cash book"
      sectionDescription="Money in from guest payments, money out from expenses, and what is left."
      layout="wide"
      sectionActions={
        <div className="flex items-center gap-2">
          <button type="button" className={buttonStyles.outline} onClick={exportCsv} disabled={!data || data.entries.length === 0}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export
          </button>
          <button type="button" className={buttonStyles.outline} onClick={() => setClosing(ymd(new Date()))} disabled={!activeProperty}>
            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Close the day
          </button>
          <button type="button" className={buttonStyles.primary} onClick={() => setAdding(true)} disabled={!activeProperty}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add expense
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedTabs<Preset>
          label="Period"
          value={preset}
          onChange={(p) => {
            if (p === 'custom') setCustom([from, to]);
            setPreset(p);
          }}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'week', label: 'This week' },
            { value: 'month', label: 'This month' },
            { value: 'lastMonth', label: 'Last month' },
            { value: 'custom', label: 'Pick dates' },
          ]}
        />
        {preset === 'custom' && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <input type="date" aria-label="From" value={custom[0]} max={custom[1]} onChange={(e) => e.target.value && setCustom([e.target.value, custom[1]])} className={`${fieldStyles} !w-auto`} />
            to
            <input type="date" aria-label="To" value={custom[1]} min={custom[0]} max={ymd(new Date())} onChange={(e) => e.target.value && setCustom([custom[0], e.target.value])} className={`${fieldStyles} !w-auto`} />
          </div>
        )}
        {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-label="Updating" />}
      </div>

      {isLoading || !activeProperty ? (
        <Skeleton className="h-80 w-full rounded-3xl" />
      ) : isError || !data ? (
        <div role="alert" className={`p-8 text-center ${panelStyles}`}>
          <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-rose-500" aria-hidden="true" />
          <p className="mb-3 text-sm">{(error as any)?.message || 'Could not load the cash book.'}</p>
          <button type="button" className={buttonStyles.outline} onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          {/* Totals: one strip, read left to right as in minus out equals what is left. */}
          <section aria-label="Totals" className={`grid divide-y divide-slate-100 dark:divide-slate-800 sm:grid-cols-3 sm:divide-x sm:divide-y-0 ${panelStyles}`}>
            <div className="p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" /> Money in
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{inr(t!.moneyIn)}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {inr(t!.received)} received{t!.refunded > 0 && `, ${inr(t!.refunded)} refunded`}
              </p>
            </div>
            <div className="p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" /> Money out
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{inr(t!.moneyOut)}</p>
              <p className="mt-0.5 text-xs text-slate-500">{Object.keys(data.outByCategory).length} expense types</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-semibold text-slate-500">Left over</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${t!.net < 0 ? 'text-rose-600' : 'text-emerald-800 dark:text-emerald-300'}`}>{signed(t!.net)}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {format(new Date(`${data.range.from}T00:00:00`), 'd MMM')} to {format(new Date(`${data.range.to}T00:00:00`), 'd MMM yyyy')}
              </p>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2 lg:items-start xl:grid-cols-3">
            <Breakdown
              title="How guests paid"
              empty="No payments in this period."
              rows={Object.entries(data.inByMode).map(([k, v]) => ({ label: PAYMENT_MODE_LABEL[k as PaymentMode] ?? k, value: v ?? 0 }))}
            />
            <Breakdown
              title="Where money went"
              empty="No expenses in this period."
              rows={Object.entries(data.outByCategory).map(([k, v]) => ({ label: EXPENSE_CATEGORY_LABEL[k as ExpenseCategory] ?? k, value: v ?? 0 }))}
            />
            <Breakdown
              title="Extra charges billed"
              empty="No minibar, food or laundry charges in this period."
              note="Added to guest bills. They show in money in once the guest pays."
              rows={Object.entries(data.charges?.byCategory ?? {}).map(([k, v]) => ({ label: CHARGE_CATEGORY_LABEL[k as ChargeCategory] ?? k, value: v ?? 0 }))}
            />
          </div>

          <section aria-label="Entries" className={`overflow-hidden ${panelStyles}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-2 pt-4">
              <h2 className="text-sm font-semibold">Every entry</h2>
              <SegmentedTabs<Kind>
                label="Show"
                size="sm"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'ALL', label: 'All' },
                  { value: 'IN', label: 'Money in' },
                  { value: 'OUT', label: 'Money out' },
                ]}
              />
            </div>
            {byDay.length === 0 ? (
              <p className="px-5 pb-6 pt-2 text-sm text-slate-500">
                Nothing recorded in this period. Payments appear when they are taken on a booking; add expenses with Add expense.
              </p>
            ) : (
              byDay.map(([date, list]) => {
                const dayTotal = list.reduce((s, e) => s + e.amount, 0);
                return (
                  <div key={date}>
                    <div className="flex items-center justify-between bg-slate-50 px-5 py-1.5 text-xs font-semibold text-slate-500 dark:bg-slate-950/40">
                      <span className="flex items-center gap-2">
                        {format(new Date(`${date}T00:00:00`), 'EEEE, d MMM')}
                        {closedDays.has(date) ? (
                          <button type="button" onClick={() => setClosing(date)} className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300">
                            <Lock className="h-3 w-3" aria-hidden="true" /> Closed
                          </button>
                        ) : null}
                      </span>
                      <span className="tabular-nums">{signed(dayTotal)}</span>
                    </div>
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {list.map((e) => (
                        <li key={`${e.kind}-${e.id}`} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
                          <span
                            aria-hidden="true"
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                              e.kind === 'IN'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                : e.kind === 'REFUND'
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                                  : 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300'
                            }`}
                          >
                            {e.kind === 'IN' ? <ArrowDownLeft className="h-4 w-4" /> : e.kind === 'REFUND' ? <Undo2 className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-slate-900 dark:text-slate-100">
                              {e.bookingId ? (
                                <Link href={`/bookings?open=${e.bookingId}`} className="hover:underline focus-visible:underline focus-visible:outline-none" title="Open the booking">
                                  {e.label}
                                </Link>
                              ) : e.kind === 'OUT' && e.category && e.label === e.category ? (
                                EXPENSE_CATEGORY_LABEL[e.category]
                              ) : (
                                e.label
                              )}
                              {e.kind === 'REFUND' && <span className="font-normal text-slate-500"> (refund)</span>}
                            </span>
                            <span className="block truncate text-xs text-slate-500">
                              {[
                                e.kind === 'OUT' && e.category && e.label !== e.category ? EXPENSE_CATEGORY_LABEL[e.category] : null,
                                PAYMENT_MODE_LABEL[e.mode] ?? e.mode,
                                e.detail,
                                e.by && `by ${e.by}`,
                              ]
                                .filter(Boolean)
                                .join('. ')}
                            </span>
                          </span>
                          <span className={`shrink-0 font-semibold tabular-nums ${e.amount < 0 ? 'text-rose-600' : 'text-emerald-800 dark:text-emerald-300'}`}>{signed(e.amount)}</span>
                          {e.kind === 'OUT' && !closedDays.has(e.date) && (
                            <button type="button" aria-label={`Remove expense ${e.label}`} className={`${buttonStyles.ghost} w-9 !px-0`} onClick={() => setRemoving(e)}>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })
            )}
          </section>
        </>
      )}

      <AddExpenseDialog open={adding} onOpenChange={setAdding} propertyId={activeProperty?.id} />
      <DayCloseDialog open={!!closing} onOpenChange={(o) => !o && setClosing(null)} propertyId={activeProperty?.id} initialDate={closing ?? undefined} />

      <Modal
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this expense?"
        description={removing ? `${inr(removing.amount)} on ${removing.date}. It is hidden from the cash book; the record is kept for audit.` : undefined}
      >
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonStyles.ghost} onClick={() => setRemoving(null)}>
            Cancel
          </button>
          <button
            type="button"
            className={buttonStyles.danger}
            disabled={remove.isPending}
            onClick={() =>
              removing &&
              remove.mutate(removing.id, {
                onSuccess: () => {
                  toast.success('Expense removed');
                  setRemoving(null);
                },
                onError: (err: any) => toast.error(err?.message || 'Not removed.'),
              })
            }
          >
            Remove expense
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}

function Breakdown({ title, rows, empty, note }: { title: string; rows: { label: string; value: number }[]; empty: string; note?: string }) {
  const sorted = [...rows].filter((r) => r.value !== 0).sort((a, b) => b.value - a.value);
  const total = sorted.reduce((s, r) => s + Math.max(0, r.value), 0);
  return (
    <section aria-label={title} className={`p-5 ${panelStyles}`}>
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {sorted.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <table className="w-full text-[13px]">
          <tbody>
            {sorted.map((r) => (
              <tr key={r.label} className="border-t border-slate-100 first:border-t-0 dark:border-slate-800">
                <td className="py-2 pr-3">{r.label}</td>
                <td className="py-2 pr-3 text-right text-xs tabular-nums text-slate-500">{total > 0 && r.value > 0 ? `${Math.round((r.value / total) * 100)}%` : ''}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{signed(r.value).replace('+', '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {note && <p className="mt-3 text-xs text-slate-500">{note}</p>}
    </section>
  );
}

function AddExpenseDialog({ open, onOpenChange, propertyId }: { open: boolean; onOpenChange: (o: boolean) => void; propertyId?: string }) {
  const toast = useToast();
  const create = useCreateExpenseMutation();
  const today = ymd(new Date());
  const blank = { category: 'SUPPLIES' as ExpenseCategory, amount: '', paidOn: today, mode: 'CASH' as PaymentMode, payee: '', note: '' };
  const [form, setForm] = useState(blank);
  const label = 'block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Enter an amount above 0.');
    if (Math.round(amount * 100) !== amount * 100) return toast.error('Use at most 2 decimal places.');
    if (form.paidOn > today) return toast.error('An expense cannot be dated in the future.');
    create.mutate(
      { propertyId, category: form.category, amount, paidOn: form.paidOn, mode: form.mode, payee: form.payee.trim() || undefined, note: form.note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(`${inr(amount)} added to money out.`);
          setForm({ ...blank, category: form.category, mode: form.mode });
          onOpenChange(false);
        },
        onError: (err: any) => toast.error(err?.message || 'The expense was not saved.'),
      },
    );
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Add expense" description="Money paid out by the property.">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            Amount (₹)
            <input
              required
              autoFocus
              inputMode="decimal"
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="2500"
              className={`${fieldStyles} font-normal tabular-nums`}
            />
          </label>
          <label className={label}>
            Date
            <input required type="date" max={today} value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} className={`${fieldStyles} font-normal`} />
          </label>
          <label className={label}>
            Type
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })} className={`${fieldStyles} font-normal`}>
              {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((c) => (
                <option key={c} value={c}>
                  {EXPENSE_CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Paid by
            <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as PaymentMode })} className={`${fieldStyles} font-normal`}>
              {(Object.keys(PAYMENT_MODE_LABEL) as PaymentMode[]).map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={label}>
          Paid to (optional)
          <input maxLength={80} value={form.payee} onChange={(e) => setForm({ ...form, payee: e.target.value })} placeholder="KSEB, Laundry Co." className={`${fieldStyles} font-normal`} />
        </label>
        <label className={label}>
          Note (optional)
          <input maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Bill number or what it was for" className={`${fieldStyles} font-normal`} />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonStyles.ghost} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={create.isPending}>
            {create.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Save expense
          </button>
        </div>
      </form>
    </Modal>
  );
}
