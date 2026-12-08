import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, PaymentMode, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { BookingHelperService } from '../bookings/services/booking-helper.service';
import { FinanceService } from './finance.service';
import { todayIst } from './day-lock';
import { CloseDayDto, ReopenDayDto } from './dto/day-close.dto';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const round2 = (n: number) => Math.round(n * 100) / 100;
const asDate = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * Day close: at the end of a business day the cash in the drawer is counted against what the
 * records say should be there. Closing locks that day's money records (payments, refunds,
 * expenses, extra charges). Only the owner can reopen a closed day; the old close stays on record.
 *
 * Cash expected = cash at start (the last close's counted cash) + cash payments - cash refunds - cash expenses.
 */
@Injectable()
export class DayCloseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly helper: BookingHelperService,
    private readonly finance: FinanceService,
  ) {}

  private pickDate(date?: string) {
    const today = todayIst();
    const d = date && DATE_RE.test(date) ? date : today;
    if (d > today) throw new BadRequestException('A day in the future cannot be closed.');
    return d;
  }

  /** The live numbers for one day, worked out from the records. */
  private async compute(userId: string, propertyId: string, date: string) {
    const day = asDate(date);
    const [book, previous, arrivals, departures] = await Promise.all([
      this.finance.cashbook(userId, { propertyId, from: date, to: date }),
      this.prisma.dayClose.findFirst({
        where: { propertyId, reopenedAt: null, businessDate: { lt: day } },
        orderBy: { businessDate: 'desc' },
        select: { businessDate: true, cashCounted: true },
      }),
      this.prisma.booking.count({
        where: { propertyId, deletedAt: null, checkInDate: day, status: { in: [BookingStatus.CHECKED_IN, BookingStatus.CHECKED_OUT] } },
      }),
      this.prisma.booking.count({
        where: { propertyId, deletedAt: null, checkOutDate: day, status: BookingStatus.CHECKED_OUT },
      }),
    ]);

    let cashIn = 0;
    let cashRefunds = 0;
    let cashOut = 0;
    for (const e of book.entries) {
      if (e.mode !== PaymentMode.CASH) continue;
      if (e.kind === 'IN') cashIn += e.amount;
      else if (e.kind === 'REFUND') cashRefunds += -e.amount;
      else cashOut += -e.amount;
    }
    const openingCash = previous ? Number(previous.cashCounted) : 0;
    const cashExpected = round2(openingCash + cashIn - cashRefunds - cashOut);

    return {
      date,
      openingCash: round2(openingCash),
      openingFrom: previous ? previous.businessDate.toISOString().slice(0, 10) : null,
      cashIn: round2(cashIn),
      cashRefunds: round2(cashRefunds),
      cashOut: round2(cashOut),
      cashExpected,
      totals: book.totals,
      inByMode: book.inByMode,
      outByCategory: book.outByCategory,
      charges: book.charges,
      arrivals,
      departures,
      entries: book.entries.length,
    };
  }

  async get(userId: string, q: { propertyId?: string; date?: string }) {
    const propertyId = await this.helper.resolvePropertyId(userId, q.propertyId);
    const date = this.pickDate(q.date);
    const [close, history, live] = await Promise.all([
      this.prisma.dayClose.findFirst({
        where: { propertyId, businessDate: asDate(date), reopenedAt: null },
        include: { closedByUser: { select: { email: true, fullName: true } } },
      }),
      this.prisma.dayClose.findMany({
        where: { propertyId },
        orderBy: [{ businessDate: 'desc' }, { closedAt: 'desc' }],
        take: 14,
        include: { closedByUser: { select: { email: true, fullName: true } } },
      }),
      this.compute(userId, propertyId, date),
    ]);
    return { date, isToday: date === todayIst(), close: close ? this.shape(close) : null, live, history: history.map((h) => this.shape(h)) };
  }

  async close(userId: string, dto: CloseDayDto) {
    const propertyId = await this.helper.resolvePropertyId(userId, dto.propertyId);
    const date = this.pickDate(dto.date);
    const live = await this.compute(userId, propertyId, date);
    const counted = round2(dto.countedCash);
    const difference = round2(counted - live.cashExpected);
    if (Math.abs(difference) >= 0.01 && !dto.note?.trim()) {
      throw new BadRequestException('The count does not match. Add a note that explains the difference.');
    }

    try {
      const created = await this.prisma.dayClose.create({
        data: {
          propertyId,
          businessDate: asDate(date),
          openingCash: new Prisma.Decimal(live.openingCash.toFixed(2)),
          cashExpected: new Prisma.Decimal(live.cashExpected.toFixed(2)),
          cashCounted: new Prisma.Decimal(counted.toFixed(2)),
          difference: new Prisma.Decimal(difference.toFixed(2)),
          summary: live as unknown as Prisma.InputJsonValue,
          note: dto.note?.trim() || null,
          closedByUserId: userId,
        },
        include: { closedByUser: { select: { email: true, fullName: true } } },
      });
      return { message: `${date} is closed`, close: this.shape(created) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('This day is already closed.');
      }
      throw err;
    }
  }

  async reopen(userId: string, id: string, dto: ReopenDayDto) {
    const close = await this.prisma.dayClose.findUnique({ where: { id } });
    if (!close || close.reopenedAt) throw new NotFoundException('This day is not closed.');
    await this.helper.resolvePropertyId(userId, close.propertyId);
    await this.prisma.dayClose.update({
      where: { id },
      data: { reopenedAt: new Date(), reopenedByUserId: userId, reopenReason: dto.reason.trim() },
    });
    return { message: `${close.businessDate.toISOString().slice(0, 10)} is open again` };
  }

  private shape(c: {
    id: string;
    businessDate: Date;
    openingCash: Prisma.Decimal;
    cashExpected: Prisma.Decimal;
    cashCounted: Prisma.Decimal;
    difference: Prisma.Decimal;
    summary: Prisma.JsonValue;
    note: string | null;
    closedAt: Date;
    reopenedAt: Date | null;
    reopenReason: string | null;
    closedByUser: { email: string; fullName: string | null } | null;
  }) {
    return {
      id: c.id,
      date: c.businessDate.toISOString().slice(0, 10),
      openingCash: Number(c.openingCash),
      cashExpected: Number(c.cashExpected),
      cashCounted: Number(c.cashCounted),
      difference: Number(c.difference),
      summary: c.summary,
      note: c.note,
      closedAt: c.closedAt.toISOString(),
      closedBy: c.closedByUser ? c.closedByUser.fullName || c.closedByUser.email : null,
      reopenedAt: c.reopenedAt?.toISOString() ?? null,
      reopenReason: c.reopenReason,
    };
  }
}
