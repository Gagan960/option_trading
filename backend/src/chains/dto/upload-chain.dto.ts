import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsNumber, IsPositive, Min } from 'class-validator';

export class UploadChainDto {
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  spot!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  lotSize!: number;

  @IsISO8601({ strict: true })
  snapshotTime!: string;
}
