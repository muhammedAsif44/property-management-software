import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

type Db = Pick<PrismaService, 'dayClose'>;

/** Today's business date (YYYY-MM-DD). Properties run on India time. */
export function todayIst(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** The business date a timestamp falls on (YYYY-MM-DD, India time). */
export function istDateOf(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/**
 * Refuse a money change dated on a day that has been closed (cash counted and locked).
 * Reopening the day (owner only) lifts the lock.
 */
export async function assertDayOpen(db: Db, propertyId: string, date: string) {
  const closed = await db.dayClose.findFirst({
    where: { propertyId, businessDate: new Date(`${date}T00:00:00Z`), reopenedAt: null },
    select: { id: true },
  });
  if (closed) {
    throw new ConflictException(
      `${date === todayIst() ? 'Today' : date} is closed. Ask the owner to reopen the day to change money records for it.`,
    );
  }
}
