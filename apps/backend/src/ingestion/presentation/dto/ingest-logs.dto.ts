/* eslint-disable @typescript-eslint/no-unsafe-return */
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class IngestLogDto {
  @IsOptional()
  @IsISO8601()
  timestamp?: string;

  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsIn([
    'debug',
    'info',
    'warn',
    'warning',
    'error',
    'fatal',
    'critical',
    'panic',
  ])
  level!: string;

  @IsString()
  @MaxLength(8192)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  service?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  traceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  spanId?: string;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;
}

export class IngestLogsRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => IngestLogDto)
  logs!: IngestLogDto[];
}
