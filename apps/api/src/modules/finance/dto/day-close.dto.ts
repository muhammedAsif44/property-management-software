import { IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CloseDayDto {
  @IsOptional()
  @IsUUID('4')
  propertyId?: string;

  /** YYYY-MM-DD, today or earlier. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date must be YYYY-MM-DD' })
  date!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Counted cash must be a number with up to 2 decimals' })
  @Min(0, { message: 'Counted cash cannot be negative' })
  @Max(100000000, { message: 'Counted cash is too large' })
  countedCash!: number;

  @IsOptional() @IsString() @Length(0, 300)
  note?: string;
}

export class ReopenDayDto {
  @IsString()
  @Length(3, 200, { message: 'Give a reason in 3 to 200 characters' })
  reason!: string;
}
