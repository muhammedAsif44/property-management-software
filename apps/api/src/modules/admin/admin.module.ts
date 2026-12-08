import { Module } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { BackupSchedulerService } from './backup-scheduler.service';

@Module({
  controllers: [AdminController],
  providers: [AdminService, BackupSchedulerService],
  exports: [AdminService],
})
export class AdminModule {}
