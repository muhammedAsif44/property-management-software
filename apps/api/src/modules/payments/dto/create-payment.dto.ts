import { IsNotEmpty, IsNumber, IsOptional, IsEnum, IsString } from 'class-validator';
import { PaymentMode, PaymentGateway } from '@prisma/client';

export class CreatePaymentDto {
  @IsNotEmpty()
  @IsNumber()
  amount!: number; // Can be negative for refunds

  @IsOptional()
  @IsEnum(PaymentMode)
  mode?: PaymentMode;

  @IsOptional()
  @IsString()
  gatewayTransactionId?: string;

  /** Set when the money came through an online gateway; a separate gateway record is kept. */
  @IsOptional()
  @IsEnum(PaymentGateway)
  gateway?: PaymentGateway;

  /** Raw gateway response, stored on the gateway record only. */
  @IsOptional()
  gatewayPayload?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  referenceNote?: string;
}
