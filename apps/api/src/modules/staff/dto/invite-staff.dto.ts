import { IsEmail, IsEnum, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { StaffRole } from '@prisma/client';

export class InviteStaffDto {
  @IsEmail({}, { message: 'Please enter a valid email address' })
  email!: string;

  @IsEnum(StaffRole, { message: 'Role must be MANAGER, RECEPTION_STAFF, HOUSEKEEPING, or VIEWER' })
  role!: StaffRole;

  @IsOptional()
  @IsUUID('4', { message: 'propertyId must be a valid UUID' })
  propertyId?: string;

  /** Optional. If left out, the person is asked for their name when they first sign in. */
  @IsOptional()
  @IsString()
  @Length(0, 80, { message: 'Name must be 80 characters or fewer' })
  fullName?: string;
}
