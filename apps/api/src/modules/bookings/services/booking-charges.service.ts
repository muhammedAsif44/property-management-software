import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { BookingHelperService } from './booking-helper.service';
import { CreateBookingChargeDto, VoidBookingChargeDto } from '../dto/booking-charge.dto';
import { computeBalanceDue } from '../../payments/balance.util';
import { assertDayOpen, todayIst } from '../../finance/day-lock';

const CHARGE_SELECT = {
  id: true,
  category: true,
  description: true,
  quantity: true,
  unitPrice: true,
  amount: true,
  chargedOn: true,
  createdAt: true,
  voidedAt: true,
  voidReason: true,
  createdByUser: { select: { email: true, fullName: true } },
} satisfies Prisma.BookingChargeSelect;

/**
 * Extra charges on a guest's bill (minibar, food, laundry, transport).
 * A charge raises the booking total and balance due; it becomes money in when the guest pays.
 * Charges are never deleted: a mistake is voided with a reason, which lowers the total again.
 */
@Injectable()
export class BookingChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly helper: BookingHelperService,
  ) {}

  private async loadBooking(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      select: { id: true, propertyId: true, status: true, guestId: true },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    await this.helper.resolvePropertyId(userId, booking.propertyId);
    return booking;
  }

  async list(userId: string, bookingId: string) {
    await this.loadBooking(userId, bookingId);
    const charges = await this.prisma.bookingCharge.findMany({
      where: { bookingId },
      select: CHARGE_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    const active = charges.filter((c) => !c.voidedAt);
    return {
      charges,
      total: active.reduce((s, c) => s.plus(c.amount), new Prisma.Decimal(0)).toNumber(),
    };
  }

  async create(userId: string, bookingId: string, dto: CreateBookingChargeDto) {
    const booking = await this.loadBooking(userId, bookingId);
    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
      throw new BadRequestException('Charges cannot be added to a cancelled or no-show booking.');
    }
    const today = todayIst();
    await assertDayOpen(this.prisma, booking.propertyId, today);

    const quantity = dto.quantity ?? 1;
    const unitPrice = new Prisma.Decimal(dto.unitPrice.toFixed(2));
    const amount = unitPrice.mul(quantity);

    return this.prisma.$transaction(async (tx) => {
      const charge = await tx.bookingCharge.create({
        data: {
          bookingId,
          propertyId: booking.propertyId,
          category: dto.category,
          description: dto.description.trim(),
          quantity,
          unitPrice,
          amount,
          chargedOn: new Date(`${today}T00:00:00Z`),
          createdByUserId: userId,
        },
        select: CHARGE_SELECT,
      });
      await this.applyToBooking(tx, bookingId, booking.guestId, booking.status, amount);
      return charge;
    });
  }

  async void(userId: string, bookingId: string, chargeId: string, dto: VoidBookingChargeDto) {
    const booking = await this.loadBooking(userId, bookingId);
    const charge = await this.prisma.bookingCharge.findFirst({ where: { id: chargeId, bookingId } });
    if (!charge) throw new NotFoundException('Charge not found');
    if (charge.voidedAt) throw new BadRequestException('This charge is already voided.');
    await assertDayOpen(this.prisma, booking.propertyId, charge.chargedOn.toISOString().slice(0, 10));

    return this.prisma.$transaction(async (tx) => {
      // Guard against a double void racing this one.
      const res = await tx.bookingCharge.updateMany({
        where: { id: chargeId, voidedAt: null },
        data: { voidedAt: new Date(), voidedByUserId: userId, voidReason: dto.reason.trim() },
      });
      if (res.count === 0) throw new BadRequestException('This charge is already voided.');
      await this.applyToBooking(tx, bookingId, booking.guestId, booking.status, charge.amount.negated());
      return { message: 'Charge voided' };
    });
  }

  /** Move the booking total by `delta`, then recompute the balance with the one shared rule. */
  private async applyToBooking(
    tx: Prisma.TransactionClient,
    bookingId: string,
    guestId: string,
    status: BookingStatus,
    delta: Prisma.Decimal,
  ) {
    const updated = await tx.booking.update({
      where: { id: bookingId },
      data: { totalAmount: { increment: delta }, version: { increment: 1 } },
      select: { totalAmount: true, advancePaid: true },
    });
    const ledger = await tx.payment.aggregate({ where: { bookingId }, _sum: { amount: true } });
    await tx.booking.update({
      where: { id: bookingId },
      data: { balanceDue: computeBalanceDue(updated.totalAmount, updated.advancePaid, ledger._sum.amount) },
    });
    // Guest lifetime spend is added at check-out; keep it right for charges made after that.
    if (status === BookingStatus.CHECKED_OUT) {
      await tx.guest.update({ where: { id: guestId }, data: { totalSpend: { increment: delta } } });
    }
  }
}

