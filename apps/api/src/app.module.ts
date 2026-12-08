import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { validateEnv } from './common/config/env.validation';
import { PrismaModule } from './database/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { AdminModule } from './modules/admin/admin.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { StaffModule } from './modules/staff/staff.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { HousekeepingModule } from './modules/housekeeping/housekeeping.module';
import { StorageModule } from './common/storage/storage.module';
import { HealthModule } from './modules/health/health.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { FinanceModule } from './modules/finance/finance.module';
import { AgenciesModule } from './modules/agencies/agencies.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { GuestsModule } from './modules/guests/guests.module';
import { ReportsModule } from './modules/reports/reports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OtaChannelModule } from './modules/ota/ota-channel.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { AuditModule } from './modules/audit/audit.module';
import { AccessModule } from './modules/access/access.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnv,
    }),

    // Global rate limiting: 500 requests per 60 seconds per IP
    // (B2B SaaS SPAs make many parallel requests on page load)
    ThrottlerModule.forRoot([{
      ttl: 60000,
      limit: 500,
    }]),

    PrismaModule,
    RealtimeModule,
    AuditModule,
    StorageModule,
    AuthModule,
    AdminModule,
    PropertiesModule,
    AnalyticsModule,
    StaffModule,
    BookingsModule,
    HousekeepingModule,
    HealthModule,
    PaymentsModule,
    FinanceModule,
    AgenciesModule,
    InvoicesModule,
    GuestsModule,
    ReportsModule,
    NotificationsModule,
    OtaChannelModule,
    AccessModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Apply ThrottlerGuard globally to all routes
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
