import { OptionSide, OptionType } from '@prisma/client';
import { IsEnum, IsInt, IsNumber, IsPositive, Min } from 'class-validator';

export class StrategyLegDto {
  @IsEnum(OptionSide)
  side!: OptionSide;

  @IsEnum(OptionType)
  optionType!: OptionType;

  @IsNumber()
  @IsPositive()
  strike!: number;

  @IsNumber()
  @Min(0)
  premium!: number;

  @IsInt()
  @Min(1)
  lots!: number;

  @IsInt()
  @Min(1)
  lotSize!: number;
}
