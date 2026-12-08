import { IsEnum, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ExpenseCategory, PaymentMode } from '@prisma/client';

export class CreateExpenseDto {
  @IsOptional()
  @IsUUID('4')
  propertyId?: string;

  @IsEnum(ExpenseCategory, { message: 'Pick a category' })
  category!: ExpenseCategory;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Amount must be a number with up to 2 decimals' })
  @Min(0.01, { message: 'Amount must be more than 0' })
  @Max(100000000, { message: 'Amount is too large' })
  amount!: number;

  /** YYYY-MM-DD */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date must be YYYY-MM-DD' })
  paidOn!: string;

  @IsOptional()
  @IsEnum(PaymentMode)
  mode?: PaymentMode;

  @IsOptional() @IsString() @Length(0, 80)
  payee?: string;

  @IsOptional() @IsString() @Length(0, 300)
  note?: string;
}
