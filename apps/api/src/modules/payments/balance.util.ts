import { Prisma } from '@prisma/client';

/**
 * The one balance rule for a booking, used everywhere (payments, booking edits, invoices):
 *   balance due = total - advance paid - sum(all ledger rows)
 * Ledger rows include refunds as negative amounts. Never below zero.
 */
export function computeBalanceDue(
  totalAmount: Prisma.Decimal,
  advancePaid: Prisma.Decimal | null | undefined,
  ledgerSum: Prisma.Decimal | null | undefined,
): Prisma.Decimal {
  const paid = totalPaid(advancePaid, ledgerSum);
  return Prisma.Decimal.max(new Prisma.Decimal(0), totalAmount.minus(paid));
}

/** Advance plus every ledger row (refunds are negative). */
export function totalPaid(
  advancePaid: Prisma.Decimal | null | undefined,
  ledgerSum: Prisma.Decimal | null | undefined,
): Prisma.Decimal {
  return new Prisma.Decimal(advancePaid ?? 0).plus(ledgerSum ?? 0);
}
