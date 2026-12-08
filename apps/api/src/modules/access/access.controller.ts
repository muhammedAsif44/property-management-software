import { Body, Controller, Delete, Get, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AccessService } from './access.service';
import { CreateCustomRoleDto, SavePermissionsDto, UpdateCustomRoleDto } from './dto/role.dto';

@Controller({ path: 'access', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.access.resolve(user);
  }

  @Get('roles')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN, UserRole.MANAGER)
  roles(@CurrentUser() user: AuthUser) {
    return this.access.listRoles(user);
  }

  @Get('activity')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN, UserRole.MANAGER)
  activity(@CurrentUser() user: AuthUser) {
    return this.access.activity(user.organizationId);
  }

  // Only owners may change what roles can do, so nobody can raise their own access.
  @Put('roles/built-in/:role')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN)
  saveBuiltIn(
    @CurrentUser() user: AuthUser,
    @Param('role', new ParseEnumPipe(UserRole)) role: UserRole,
    @Body() dto: SavePermissionsDto,
  ) {
    return this.access.saveBuiltIn(user, role, dto.permissions);
  }

  @Delete('roles/built-in/:role')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN)
  resetBuiltIn(@CurrentUser() user: AuthUser, @Param('role', new ParseEnumPipe(UserRole)) role: UserRole) {
    return this.access.resetBuiltIn(user, role);
  }

  @Post('roles/custom')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomRoleDto) {
    return this.access.createCustom(user, dto);
  }

  @Patch('roles/custom/:id')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN)
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomRoleDto) {
    return this.access.updateCustom(user, id, dto);
  }

  @Delete('roles/custom/:id')
  @Roles(UserRole.OWNER, UserRole.SUPER_ADMIN)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.access.deleteCustom(user, id);
  }
}
