import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { LostFoundStatus } from '@prisma/client';

export class CreateLostFoundDto {
  @IsOptional()
  @IsUUID('4')
  propertyId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Pick a room from the list' })
  roomUnitId?: string;

  @IsString()
  @Length(2, 200, { message: 'Describe the item in 2 to 200 characters' })
  description!: string;

  @IsOptional() @IsString() @Length(0, 40)
  category?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Found date is not a valid date' })
  foundAt?: string;

  @IsOptional() @IsString() @Length(0, 80)
  foundByName?: string;

  @IsOptional() @IsString() @Length(0, 80)
  storageLocation?: string;

  @IsOptional() @IsString() @Length(0, 80)
  guestName?: string;

  @IsOptional() @IsString() @Length(0, 20)
  guestPhone?: string;

  @IsOptional() @IsString() @Length(0, 1000)
  notes?: string;
}

export class AddLostFoundPhotoDto {
  /** A JPEG, PNG or WebP image as a data URL. The web app shrinks photos before sending. */
  @IsString()
  @MaxLength(700_000, { message: 'The photo is too large. Use a photo under 500 KB.' })
  @Matches(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, { message: 'Send a JPEG, PNG or WebP photo' })
  dataUrl!: string;
}

export class UpdateLostFoundDto {
  @IsOptional() @IsString() @Length(2, 200)
  description?: string;

  @IsOptional() @IsString() @Length(0, 40)
  category?: string;

  /** Empty string unlinks the room. */
  @IsOptional()
  @ValidateIf((o) => o.roomUnitId !== '')
  @IsUUID('4')
  roomUnitId?: string;

  @IsOptional() @IsString() @Length(0, 80)
  storageLocation?: string;

  @IsOptional() @IsString() @Length(0, 80)
  guestName?: string;

  @IsOptional() @IsString() @Length(0, 20)
  guestPhone?: string;

  @IsOptional() @IsString() @Length(0, 1000)
  notes?: string;

  @IsOptional() @IsString() @Length(0, 120)
  returnedTo?: string;

  @IsOptional()
  @IsEnum(LostFoundStatus)
  status?: LostFoundStatus;
}
