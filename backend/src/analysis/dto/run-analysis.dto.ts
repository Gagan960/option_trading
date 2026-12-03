import { OptionSide, OptionType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNumber,
  IsPositive,
  IsUUID,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class AnalysisLegDto {
  @IsEnum(OptionSide)
  side!: OptionSide;

  @IsEnum(OptionType)
  optionType!: OptionType;

  @IsNumber()
  @IsPositive()
  strike!: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsNumber()
  @Min(0)
  premium?: number;

  @IsInt()
  @Min(1)
  lots!: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  lotSize?: number;
}

export class RunAnalysisDto {
  @IsMongoId()
  chainId!: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  strategyId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => AnalysisLegDto)
  legs!: AnalysisLegDto[];
}
