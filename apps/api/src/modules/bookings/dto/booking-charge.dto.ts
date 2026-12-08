import { IsEnum, IsInt, IsNumber, IsString, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { BookingChargeCategory } from '@prisma/client';

export class CreateBookingChargeDto {
  @IsEnum(BookingChargeCategory, { message: 'Pick what the charge is for' })
  category!: BookingChargeCategory;

  @IsString()
  @Length(2, 120, { message: 'Describe the charge in 2 to 120 characters' })
  description!: string;

  @Type(() => Number)
  @IsInt({ message: 'Quantity must be a whole number' })
  @Min(1, { message: 'Quantity must be at least 1' })
  @Max(999, { message: 'Quantity is too large' })
  quantity: number = 1;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Price must be a number with up to 2 decimals' })
  @Min(0.01, { message: 'Price must be more than 0' })
  @Max(1000000, { message: 'Price is too large' })
  unitPrice!: number;
}

export class VoidBookingChargeDto {
  @IsString()
  @Length(3, 200, { message: 'Give a reason in 3 to 200 characters' })
  reason!: string;
}
