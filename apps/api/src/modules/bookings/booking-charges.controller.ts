import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { BookingChargesService } from './services/booking-charges.service';
import { CreateBookingChargeDto, VoidBookingChargeDto } from './dto/booking-charge.dto';

const FRONT_DESK = [UserRole.OWNER, UserRole.MANAGER, UserRole.RECEPTION_STAFF, UserRole.SUPER_ADMIN];

/** Extra charges on a guest's bill: /bookings/:id/charges */
@Controller({ path: 'bookings', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class BookingChargesController {
  constructor(private readonly charges: BookingChargesService) {}

  @Get(':id/charges')
  @Roles(...FRONT_DESK)
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.charges.list(user.id, id);
  }

  @Post(':id/charges')
  @Roles(...FRONT_DESK)
  create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateBookingChargeDto) {
    return this.charges.create(user.id, id, dto);
  }

  @Post(':id/charges/:chargeId/void')
  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN)
  void(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chargeId', ParseUUIDPipe) chargeId: string,
    @Body() dto: VoidBookingChargeDto,
  ) {
    return this.charges.void(user.id, id, chargeId, dto);
  }
}
