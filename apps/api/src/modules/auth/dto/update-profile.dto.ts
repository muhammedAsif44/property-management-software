import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class UpdateProfileDto {
  @IsString({ message: 'Enter your name' })
  @Length(2, 80, { message: 'Name must be 2 to 80 characters' })
  @Matches(/\S/, { message: 'Enter your name' })
  fullName!: string;

  @IsOptional()
  @IsString()
  @Length(0, 20)
  phone?: string;
}
