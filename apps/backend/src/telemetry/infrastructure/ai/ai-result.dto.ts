import { IsArray, IsIn, IsString, MaxLength } from 'class-validator';

export class AIResultDto {
  @IsString()
  @MaxLength(1000)
  summary!: string;

  @IsArray()
  @IsString({ each: true })
  observed!: string[];

  @IsArray()
  @IsString({ each: true })
  likelyCauses!: string[];

  @IsArray()
  @IsString({ each: true })
  affectedServices!: string[];

  @IsArray()
  @IsString({ each: true })
  evidence!: string[];

  @IsArray()
  @IsString({ each: true })
  recommendedChecks!: string[];

  @IsIn(['low', 'medium', 'high'])
  confidence!: 'low' | 'medium' | 'high';
}
