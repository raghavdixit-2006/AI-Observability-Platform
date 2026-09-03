import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateProjectDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'slug must match ^[a-z0-9-]+$',
  })
  slug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  description?: string;
}
