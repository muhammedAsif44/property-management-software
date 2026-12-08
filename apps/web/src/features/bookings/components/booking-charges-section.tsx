'use client';

import React, { useState } from 'react';
import { Loader2, Plus, ReceiptText, X } from 'lucide-react';
import { buttonStyles } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { useAuthProfileQuery } from '@/features/auth/hooks/use-auth';
import {
  CHARGE_CATEGORY_LABEL,
  ChargeCategory,
  useAddChargeMutation,
  useBookingChargesQuery,
  useVoidChargeMutation,
} from '../api/use-booking-charges';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const input =
  'h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

/**
 * Extra charges on the guest's bill (minibar, food, laundry). Each charge raises the booking total
 * and the balance due. Mistakes are voided with a reason (owner or manager), never deleted.
 * Inline, not in a modal: this sits inside drawers that stack above the app's modal layer.
 */
export function BookingChargesSection({ bookingId, status }: { bookingId: string; status: string }) {
  const toast = useToast();
  const { data: profile } = useAuthProfileQuery();
  const role: string = (profile as any)?.user?.role || (profile as any)?.data?.user?.role || '';
  const canVoid = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role);
  const canAdd = role !== 'HOUSEKEEPING' && role !== 'VIEWER' && status !== 'CANCELLED' && status !== 'NO_SHOW';

  const { data, isLoading, isError } = useBookingChargesQuery(bookingId);
  const add = useAddChargeMutation(bookingId);
  const voidCharge = useVoidChargeMutation(bookingId);

  const blank = { category: 'MINIBAR' as ChargeCategory, description: '', quantity: '1', unitPrice: '' };
  const [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false);
  const [voiding, setVoiding] = useState<{ id: string; reason: string } | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const quantity = Number(form.quantity);
    const unitPrice = Number(form.unitPrice);
    const description = form.description.trim() || CHARGE_CATEGORY_LABEL[form.category];
    if (!Number.isInteger(quantity) || quantity < 1) return toast.error('Quantity must be a whole number, 1 or more.');
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return toast.error('Enter a price above 0.');
    if (Math.round(unitPrice * 100) !== unitPrice * 100) return toast.error('Use at most 2 decimal places.');
    add.mutate(
      { category: form.category, description, quantity, unitPrice },
      {
        onSuccess: () => {
          toast.success(`${inr(quantity * unitPrice)} added to the bill.`);
          setForm({ ...blank, category: form.category });
          setOpen(false);
        },
        onError: (err: any) => toast.error(err?.message || 'The charge was not added.'),
      },
    );
  };

  const charges = data?.charges ?? [];

  return (
    <section aria-label="Extra charges" className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-850">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" /> Extra charges
          {data && data.total > 0 && <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{inr(data.total)}</span>}
        </h4>
        {canAdd && !open && (
          <button type="button" className={`${buttonStyles.ghost} !h-8`} onClick={() => setOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add charge
          </button>
        )}
      </div>

      {open && (
        <form onSubmit={submit} className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/40">
          <div className="grid grid-cols-2 gap-2">
            <label className="col-span-2 block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              For
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ChargeCategory })} className={input}>
                {(Object.keys(CHARGE_CATEGORY_LABEL) as ChargeCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {CHARGE_CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              What (optional)
              <input maxLength={120} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="2 soft drinks, 1 chips" className={input} />
            </label>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Quantity
              <input required type="number" min="1" max="999" step="1" inputMode="numeric" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className={`${input} tabular-nums`} />
            </label>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Price each (₹)
              <input required autoFocus type="number" min="0.01" step="0.01" inputMode="decimal" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} placeholder="150" className={`${input} tabular-nums`} />
            </label>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] tabular-nums text-slate-500">
              {Number(form.quantity) > 0 && Number(form.unitPrice) > 0 ? `Adds ${inr(Number(form.quantity) * Number(form.unitPrice))} to the bill` : ''}
            </span>
            <span className="flex gap-1.5">
              <button type="button" className={`${buttonStyles.ghost} !h-8`} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" className={`${buttonStyles.primary} !h-8`} disabled={add.isPending}>
                {add.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Add to bill
              </button>
            </span>
          </div>
        </form>
      )}

      {isLoading ? (
        <p className="text-xs text-slate-500">Loading charges...</p>
      ) : isError ? (
        <p role="alert" className="text-xs text-rose-600">Could not load charges.</p>
      ) : charges.length === 0 ? (
        <p className="text-xs text-slate-500">No extra charges. Add minibar, food or laundry here and they go on the bill and the invoice.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
          {charges.map((c) => {
            const voided = !!c.voidedAt;
            return (
              <li key={c.id} className="py-2">
                <div className="flex items-center gap-2">
                  <span className={`min-w-0 flex-1 ${voided ? 'text-slate-400 line-through' : ''}`}>
                    <span className="block truncate font-semibold">
                      {c.description}
                      {c.quantity > 1 && <span className="font-normal text-slate-500"> x {c.quantity}</span>}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {CHARGE_CATEGORY_LABEL[c.category]}. {new Date(c.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      {c.createdByUser && `. by ${c.createdByUser.fullName || c.createdByUser.email}`}
                    </span>
                  </span>
                  <span className={`shrink-0 font-bold tabular-nums ${voided ? 'text-slate-400 line-through' : ''}`}>{inr(Number(c.amount))}</span>
                  {canVoid && !voided && voiding?.id !== c.id && (
                    <button type="button" aria-label={`Void charge ${c.description}`} className={`${buttonStyles.ghost} !h-8 w-8 !px-0`} onClick={() => setVoiding({ id: c.id, reason: '' })}>
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {voided && c.voidReason && <p className="mt-0.5 text-[11px] text-slate-500">Voided: {c.voidReason}</p>}
                {voiding?.id === c.id && (
                  <form
                    className="mt-2 flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (voiding.reason.trim().length < 3) return toast.error('Give a reason of at least 3 characters.');
                      voidCharge.mutate(
                        { chargeId: c.id, reason: voiding.reason.trim() },
                        {
                          onSuccess: () => {
                            toast.success('Charge voided. The bill is lower now.');
                            setVoiding(null);
                          },
                          onError: (err: any) => toast.error(err?.message || 'The charge was not voided.'),
                        },
                      );
                    }}
                  >
                    <input autoFocus aria-label="Reason for voiding" maxLength={200} value={voiding.reason} onChange={(e) => setVoiding({ ...voiding, reason: e.target.value })} placeholder="Why? e.g. added twice" className={input} />
                    <button type="button" className={`${buttonStyles.ghost} !h-9`} onClick={() => setVoiding(null)}>
                      Keep
                    </button>
                    <button type="submit" className={`${buttonStyles.danger} !h-9`} disabled={voidCharge.isPending}>
                      Void
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
