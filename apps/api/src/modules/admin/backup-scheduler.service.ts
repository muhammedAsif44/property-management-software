import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { SyncType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AdminService } from './admin.service';

const HOUR = 60 * 60 * 1000;
// Run the automatic check when the last one is older than this.
const EVERY = 23 * HOUR;
// Any fixed number: lets only one API instance run the check at a time.
const LOCK_KEY = 726_001;

/**
 * Automatic backup check: once a day, record per-property record counts (the same snapshot the
 * Super Admin can run by hand), marked AUTO. Set AUTO_BACKUP=off to disable.
 * No extra dependency: an hourly timer asks "has a check run in the last 23 hours?".
 */
@Injectable()
export class BackupSchedulerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BackupSchedulerService.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminService,
  ) {}

  onApplicationBootstrap() {
    if ((process.env.AUTO_BACKUP ?? '').toLowerCase() === 'off' || process.env.NODE_ENV === 'test') return;
    const first = setTimeout(() => void this.tick(), 2 * 60 * 1000);
    const hourly = setInterval(() => void this.tick(), HOUR);
    first.unref();
    hourly.unref();
    this.timers.push(first, hourly);
  }

  onApplicationShutdown() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const [{ locked }] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(${LOCK_KEY}) AS locked`;
          if (!locked) return;
          const last = await tx.backupLog.findFirst({
            where: { syncType: SyncType.AUTO },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true },
          });
          if (last && Date.now() - last.createdAt.getTime() < EVERY) return;
          const result = await this.admin.runBackupSnapshot(SyncType.AUTO);
          this.logger.log(`Automatic backup check: ${result.succeeded} ok, ${result.failed} failed, ${result.properties} properties`);
        },
        { timeout: 15 * 60 * 1000, maxWait: 10_000 },
      );
    } catch (err: any) {
      this.logger.warn(`Automatic backup check did not run: ${err?.message ?? err}`);
    } finally {
      this.running = false;
    }
  }
}
