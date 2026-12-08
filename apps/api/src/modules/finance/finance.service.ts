import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { BookingHelperService } from '../bookings/services/booking-helper.service';
import { CreateExpenseDto } from './dto/expense.dto';
import { assertDayOpen } from './day-lock';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Properties run on India time (Property.timezone defaults to Asia/Kolkata). Day boundaries for
// payments (timestamps) use this offset; expenses are stored as plain dates.
const IST = '+05:30';
const MAX_RANGE_DAYS = 400;

const toNumber = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cash book: money in (the payments ledger, refunds are negative rows) and money out (expenses).
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly helper: BookingHelperService,
  ) {}

  private range(from?: string, to?: string) {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const end = to && DATE_RE.test(to) ? to : today;
    const start = from && DATE_RE.test(from) ? from : `${end.slice(0, 8)}01`;
    if (start > end) throw new BadRequestException('The start date is after the end date.');
    const days = (Date.parse(end) - Date.parse(start)) / 86400000;
    if (days > MAX_RANGE_DAYS) throw new BadRequestException(`Pick a range of ${MAX_RANGE_DAYS} days or less.`);
    return {
      start,
      end,
      tsFrom: new Date(`${start}T00:00:00${IST}`),
      tsTo: new Date(new Date(`${end}T00:00:00${IST}`).getTime() + 86400000),
      dateFrom: new Date(`${start}T00:00:00Z`),
      dateTo: new Date(`${end}T00:00:00Z`),
    };
  }

  async cashbook(userId: string, q: { propertyId?: string; from?: string; to?: string }) {
    const propertyId = await this.helper.resolvePropertyId(userId, q.propertyId);
    const r = this.range(q.from, q.to);

    const [payments, expenses, charges, closes] = await Promise.all([
      this.prisma.payment.findMany({
        where: { booking: { propertyId }, paidAt: { gte: r.tsFrom, lt: r.tsTo } },
        select: {
          id: true,
          amount: true,
          mode: true,
          paidAt: true,
          referenceNote: true,
          booking: { select: { id: true, guest: { select: { fullName: true } }, roomUnit: { select: { unitNumber: true } } } },
          createdByUser: { select: { email: true, fullName: true, owner: { select: { fullName: true } } } },
        },
        orderBy: { paidAt: 'desc' },
      }),
      this.prisma.expense.findMany({
        where: { propertyId, deletedAt: null, paidOn: { gte: r.dateFrom, lte: r.dateTo } },
        include: { createdByUser: { select: { email: true, fullName: true, owner: { select: { fullName: true } } } } },
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
      }),
      // Extra charges billed to guests in the range. They become money in when the guest pays.
      this.prisma.bookingCharge.groupBy({
        by: ['category'],
        where: { propertyId, voidedAt: null, chargedOn: { gte: r.dateFrom, lte: r.dateTo } },
        _sum: { amount: true },
      }),
      this.prisma.dayClose.findMany({
        where: { propertyId, reopenedAt: null, businessDate: { gte: r.dateFrom, lte: r.dateTo } },
        select: { businessDate: true },
      }),
    ]);

    const who = (u?: { email: string; fullName: string | null; owner: { fullName: string } | null } | null) =>
      u ? u.fullName || u.owner?.fullName || u.email : null;
    const istDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    let received = 0;
    let refunded = 0;
    const inByMode: Record<string, number> = {};
    const outByMode: Record<string, number> = {};
    const outByCategory: Record<string, number> = {};
    const daily = new Map<string, { in: number; out: number }>();
    const day = (k: string) => daily.get(k) ?? daily.set(k, { in: 0, out: 0 }).get(k)!;

    for (const p of payments) {
      const amt = toNumber(p.amount);
      if (amt >= 0) received += amt;
      else refunded += -amt;
      inByMode[p.mode] = (inByMode[p.mode] ?? 0) + amt;
      day(istDate(p.paidAt)).in += amt;
    }
    let spent = 0;
    for (const e of expenses) {
      const amt = toNumber(e.amount);
      spent += amt;
      outByMode[e.mode] = (outByMode[e.mode] ?? 0) + amt;
      outByCategory[e.category] = (outByCategory[e.category] ?? 0) + amt;
      day(e.paidOn.toISOString().slice(0, 10)).out += amt;
    }

    const entries = [
      ...payments.map((p) => ({
        id: p.id,
        kind: (toNumber(p.amount) >= 0 ? 'IN' : 'REFUND') as 'IN' | 'REFUND' | 'OUT',
        date: istDate(p.paidAt),
        at: p.paidAt.toISOString(),
        amount: round2(toNumber(p.amount)),
        mode: p.mode,
        label: p.booking?.guest?.fullName ?? 'Guest payment',
        detail: [p.booking?.roomUnit?.unitNumber && `Room ${p.booking.roomUnit.unitNumber}`, p.referenceNote].filter(Boolean).join('. ') || null,
        bookingId: p.booking?.id ?? null,
        category: null as string | null,
        by: who(p.createdByUser),
      })),
      ...expenses.map((e) => ({
        id: e.id,
        kind: 'OUT' as const,
        date: e.paidOn.toISOString().slice(0, 10),
        at: e.createdAt.toISOString(),
        amount: round2(-toNumber(e.amount)),
        mode: e.mode,
        label: e.payee || e.category,
        detail: e.note,
        bookingId: null,
        category: e.category as string | null,
        by: who(e.createdByUser),
      })),
    ].sort((a, b) => (a.date === b.date ? b.at.localeCompare(a.at) : b.date.localeCompare(a.date)));

    const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round2(v)]));

    return {
      range: { from: r.start, to: r.end },
      totals: {
        received: round2(received),
        refunded: round2(refunded),
        moneyIn: round2(received - refunded),
        moneyOut: round2(spent),
        net: round2(received - refunded - spent),
      },
      charges: {
        total: round2(charges.reduce((s, c) => s + toNumber(c._sum.amount), 0)),
        byCategory: Object.fromEntries(charges.map((c) => [c.category, round2(toNumber(c._sum.amount))])),
      },
      closedDays: closes.map((c) => c.businessDate.toISOString().slice(0, 10)).sort(),
      inByMode: round(inByMode),
      outByMode: round(outByMode),
      outByCategory: round(outByCategory),
      daily: [...daily.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, v]) => ({ date, in: round2(v.in), out: round2(v.out) })),
      entries,
    };
  }

  async createExpense(userId: string, dto: CreateExpenseDto) {
    const propertyId = await this.helper.resolvePropertyId(userId, dto.propertyId);
    const paidOn = new Date(`${dto.paidOn}T00:00:00Z`);
    if (Number.isNaN(paidOn.getTime())) throw new BadRequestException('Date is not valid.');
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    if (dto.paidOn > todayIst) throw new BadRequestException('An expense cannot be dated in the future.');
    await assertDayOpen(this.prisma, propertyId, dto.paidOn);

    return this.prisma.expense.create({
      data: {
        propertyId,
        category: dto.category,
        amount: new Prisma.Decimal(dto.amount.toFixed(2)),
        paidOn,
        mode: dto.mode,
        payee: dto.payee?.trim() || null,
        note: dto.note?.trim() || null,
        createdByUserId: userId,
      },
    });
  }

  /** Soft delete, so the record stays for audit. */
  async deleteExpense(userId: string, id: string) {
    const expense = await this.prisma.expense.findUnique({ where: { id } });
    if (!expense || expense.deletedAt) throw new NotFoundException('Expense not found');
    await this.helper.resolvePropertyId(userId, expense.propertyId);
    await assertDayOpen(this.prisma, expense.propertyId, expense.paidOn.toISOString().slice(0, 10));
    await this.prisma.expense.update({ where: { id }, data: { deletedAt: new Date() } });
    return { message: 'Expense removed' };
  }
}
