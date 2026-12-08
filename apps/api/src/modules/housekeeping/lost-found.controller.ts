import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { LostFoundService } from './lost-found.service';
import { AddLostFoundPhotoDto, CreateLostFoundDto, UpdateLostFoundDto } from './dto/lost-found.dto';

const ALL_STAFF = [UserRole.OWNER, UserRole.MANAGER, UserRole.RECEPTION_STAFF, UserRole.HOUSEKEEPING, UserRole.SUPER_ADMIN];

@Controller({ path: 'lost-found', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class LostFoundController {
  constructor(private readonly lostFound: LostFoundService) {}

  @Get()
  @Roles(...ALL_STAFF)
  list(
    @CurrentUser() user: AuthUser,
    @Query('propertyId') propertyId?: string,
    @Query('status') status?: string,
    @Query('roomUnitId') roomUnitId?: string,
    @Query('search') search?: string,
  ) {
    return this.lostFound.list(user.id, { propertyId, status, roomUnitId, search });
  }

  @Post()
  @Roles(...ALL_STAFF)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateLostFoundDto) {
    return this.lostFound.create(user.id, dto);
  }

  @Patch(':id')
  @Roles(...ALL_STAFF)
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLostFoundDto) {
    return this.lostFound.update(user.id, id, dto);
  }

  @Get(':id/photos')
  @Roles(...ALL_STAFF)
  photos(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.lostFound.listPhotos(user.id, id);
  }

  @Post(':id/photos')
  @Roles(...ALL_STAFF)
  addPhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddLostFoundPhotoDto) {
    return this.lostFound.addPhoto(user.id, id, dto.dataUrl);
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(HttpStatus.OK)
  @Roles(...ALL_STAFF)
  removePhoto(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.lostFound.removePhoto(user.id, id, photoId);
  }
}
