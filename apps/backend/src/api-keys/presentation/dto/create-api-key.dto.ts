import {
  IsDateString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateApiKeyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[a-zA-Z0-9 _-]+$/, {
    message: 'name must be alphanumeric with spaces, dashes, underscores',
  })
  name!: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
