import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { Prisma, PaymentMode, PaymentTransactionStatus } from '@prisma/client';
import { computeBalanceDue, totalPaid as sumPaid } from './balance.util';
import { assertDayOpen, todayIst } from '../finance/day-lock';

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tenant isolation: the booking's property must belong to the caller's organization
   * (Super Admin excepted). Same rule as InvoicesService.generatePreview.
   */
  private async assertBookingInCallerOrg(userId: string, bookingId: string) {
    const [user, booking] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { organizationId: true, role: true },
      }),
      this.prisma.booking.findFirst({
        where: { id: bookingId, deletedAt: null },
        select: { property: { select: { organizationId: true } } },
      }),
    ]);

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (!user || (user.role !== 'SUPER_ADMIN' && booking.property.organizationId !== user.organizationId)) {
      throw new ForbiddenException('Access denied: Booking belongs to another organization');
    }
  }

  /**
   * 1. Append-Only Payment / Refund Logger
   * Executed atomically in a single Prisma transaction with Decimal precision.
   */
  async recordPayment(
    userId: string,
    bookingId: string,
    dto: CreatePaymentDto,
    idempotencyKey?: string,
  ) {
    await this.assertBookingInCallerOrg(userId, bookingId);

    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      include: { property: true },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const paymentAmount = new Prisma.Decimal(dto.amount);
    if (paymentAmount.isZero()) {
      throw new BadRequestException('Payment amount cannot be zero');
    }
    // A payment is dated now: refuse it once today's cash has been counted and closed.
    await assertDayOpen(this.prisma, booking.propertyId, todayIst());

    return this.prisma.$transaction(async (tx) => {
      // Aggregate existing payments to check for over-refunding
      const currentAggregate = await tx.payment.aggregate({
        where: { bookingId },
        _sum: { amount: true },
      });
      const currentPaid = currentAggregate._sum.amount || new Prisma.Decimal(0);

      if (paymentAmount.isNegative() && paymentAmount.abs().greaterThan(currentPaid)) {
        throw new BadRequestException(
          `Refund amount (₹${paymentAmount.abs()}) cannot exceed total paid amount (₹${currentPaid})`,
        );
      }

      // 1. Append new immutable Payment entry
      const payment = await tx.payment.create({
        data: {
          bookingId,
          amount: paymentAmount,
          mode: dto.mode || PaymentMode.CASH,
          gatewayTransactionId: dto.gatewayTransactionId,
          referenceNote: dto.referenceNote,
          paidAt: new Date(),
          createdByUserId: userId,
        },
      });

      // 1b. Online gateway: keep the gateway's own record apart from the internal ledger, linked by IDs.
      if (dto.gateway && dto.gatewayTransactionId) {
        await tx.paymentTransaction.create({
          data: {
            gateway: dto.gateway,
            gatewayTransactionId: dto.gatewayTransactionId,
            amount: paymentAmount,
            status: paymentAmount.isNegative() ? PaymentTransactionStatus.REFUNDED : PaymentTransactionStatus.SUCCESS,
            rawPayload: (dto.gatewayPayload ?? undefined) as Prisma.InputJsonValue | undefined,
            bookingId,
            paymentId: payment.id,
          },
        });
      }

      // 2. Aggregate all payments to compute total paid & exact balance due
      const aggregate = await tx.payment.aggregate({
        where: { bookingId },
        _sum: { amount: true },
      });

      const totalPaid = sumPaid(booking.advancePaid, aggregate._sum.amount);
      const newBalanceDue = computeBalanceDue(booking.totalAmount, booking.advancePaid, aggregate._sum.amount);

      // 3. Update booking balanceDue and increment version (Optimistic Concurrency)
      const updatedBooking = await tx.booking.update({
        where: { id: bookingId },
        data: {
          balanceDue: newBalanceDue,
          version: { increment: 1 },
        },
      });

      return {
        message: paymentAmount.isNegative()
          ? 'Refund recorded successfully'
          : 'Payment recorded successfully',
        payment: {
          id: payment.id,
          bookingId: payment.bookingId,
          amount: payment.amount.toNumber(),
          mode: payment.mode,
          referenceNote: payment.referenceNote,
          paidAt: payment.paidAt,
          createdAt: payment.createdAt,
        },
        financials: {
          totalAmount: updatedBooking.totalAmount.toNumber(),
          totalPaid: totalPaid.toNumber(),
          balanceDue: newBalanceDue.toNumber(),
        },
      };
    });
  }

  /**
   * 2. Retrieve Complete Append-Only Payment Ledger for a Booking
   */
  async getBookingPayments(userId: string, bookingId: string) {
    await this.assertBookingInCallerOrg(userId, bookingId);

    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      select: {
        id: true,
        totalAmount: true,
        balanceDue: true,
        advancePaid: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const payments = await this.prisma.payment.findMany({
      where: { bookingId },
      orderBy: { paidAt: 'desc' },
      include: {
        createdByUser: {
          select: {
            id: true,
            email: true,
            owner: { select: { fullName: true } },
          },
        },
      },
    });

    const totalPaidSum = payments.reduce(
      (sum, p) => sum.plus(p.amount),
      new Prisma.Decimal(booking.advancePaid || 0),
    );

    const balanceDue = Prisma.Decimal.max(
      new Prisma.Decimal(0),
      booking.totalAmount.minus(totalPaidSum),
    );

    return {
      totalAmount: booking.totalAmount.toNumber(),
      totalPaid: totalPaidSum.toNumber(),
      balanceDue: balanceDue.toNumber(),
      payments: payments.map((p) => ({
        id: p.id,
        amount: p.amount.toNumber(),
        mode: p.mode,
        referenceNote: p.referenceNote,
        paidAt: p.paidAt,
        createdByUser: p.createdByUser,
        isRefund: p.amount.isNegative(),
      })),
    };
  }
}
