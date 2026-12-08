import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { DayCloseService } from './day-close.service';
import { BookingHelperService } from '../bookings/services/booking-helper.service';

@Module({
  controllers: [FinanceController],
  providers: [FinanceService, DayCloseService, BookingHelperService],
})
export class FinanceModule {}
