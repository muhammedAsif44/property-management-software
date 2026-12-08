import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { BookingChargesController } from './booking-charges.controller';
import { BookingChargesService } from './services/booking-charges.service';
import { BookingsService } from './bookings.service';
import { GuestService } from './services/guest.service';
import { BookingHelperService } from './services/booking-helper.service';
import { BookingCreationService } from './services/booking-creation.service';
import { BookingLifecycleService } from './services/booking-lifecycle.service';
import { BookingDeletionService } from './services/booking-deletion.service';
import { BookingOccupancyService } from './services/booking-occupancy.service';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [BookingsController, BookingChargesController],
  providers: [
    BookingsService,
    GuestService,
    BookingHelperService,
    BookingCreationService,
    BookingLifecycleService,
    BookingDeletionService,
    BookingOccupancyService,
    BookingChargesService,
  ],
  exports: [
    BookingsService,
    GuestService,
    BookingHelperService,
    BookingCreationService,
    BookingLifecycleService,
    BookingDeletionService,
    BookingOccupancyService,
  ],
})
export class BookingsModule {}
