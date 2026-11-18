import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class PredictLogDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  message: string;
}
