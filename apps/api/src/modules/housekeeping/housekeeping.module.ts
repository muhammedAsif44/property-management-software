import { Module } from '@nestjs/common';
import { HousekeepingController } from './housekeeping.controller';
import { HousekeepingService } from './housekeeping.service';
import { LostFoundController } from './lost-found.controller';
import { LostFoundService } from './lost-found.service';
import { BookingHelperService } from '../bookings/services/booking-helper.service';

@Module({
  controllers: [HousekeepingController, LostFoundController],
  providers: [HousekeepingService, LostFoundService, BookingHelperService],
  exports: [HousekeepingService],
})
export class HousekeepingModule {}
