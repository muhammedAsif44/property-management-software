import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { StaffRole } from '@prisma/client';

export class UpdateStaffRoleDto {
  @IsEnum(StaffRole, { message: 'Role must be MANAGER, RECEPTION_STAFF, HOUSEKEEPING, or VIEWER' })
  role!: StaffRole;

  /** Optional custom role. Its base role replaces `role`. */
  @IsOptional()
  @IsUUID()
  customRoleId?: string;
}
