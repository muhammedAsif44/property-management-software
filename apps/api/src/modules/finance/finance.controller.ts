import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { FinanceService } from './finance.service';
import { CreateExpenseDto } from './dto/expense.dto';
import { DayCloseService } from './day-close.service';
import { CloseDayDto, ReopenDayDto } from './dto/day-close.dto';

// Money in and out is owner and manager business.
@Controller({ path: 'finance', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.SUPER_ADMIN)
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly dayClose: DayCloseService,
  ) {}

  @Get('cashbook')
  cashbook(
    @CurrentUser() user: AuthUser,
    @Query('propertyId') propertyId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.finance.cashbook(user.id, { propertyId, from, to });
  }

  @Post('expenses')
  createExpense(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseDto) {
    return this.finance.createExpense(user.id, dto);
  }

  @Delete('expenses/:id')
  @HttpCode(HttpStatus.OK)
  deleteExpense(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.finance.deleteExpense(user.id, id);
  }

  /** Live cash count for a day, its close if it has one, and recent closes. */
  @Get('day-close')
  getDayClose(@CurrentUser() user: AuthUser, @Query('propertyId') propertyId?: string, @Query('date') date?: string) {
    return this.dayClose.get(user.id, { propertyId, date });
  }

  @Post('day-close')
  closeDay(@CurrentUser() user: AuthUser, @Body() dto: CloseDayDto) {
    return this.dayClose.close(user.id, dto);
  }

  /** Reopening unlocks a day's money records: owner only. */
  @Post('day-close/:id/reopen')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN)
  reopenDay(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenDayDto) {
    return this.dayClose.reopen(user.id, id, dto);
  }
}
