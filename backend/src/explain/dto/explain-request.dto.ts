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
  IsString,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class ExplainGreeksDto {
  @IsNumber()
  delta!: number;

  @IsNumber()
  gamma!: number;

  @IsNumber()
  theta!: number;

  @IsNumber()
  vega!: number;
}

export class ExplainLegDto {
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

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsNumber()
  iv!: number | null;

  @IsString()
  ivStatus!: 'OK' | 'BELOW_INTRINSIC' | 'ABOVE_UPPER_BOUND' | 'NO_CONVERGENCE';

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @ValidateNested()
  @Type(() => ExplainGreeksDto)
  greeks!: ExplainGreeksDto | null;
}

export class ExplainRequestDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsMongoId()
  resultId?: string;

  @ValidateIf((o: ExplainRequestDto) => o.resultId === undefined)
  @IsNumber()
  @IsPositive()
  spot?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  symbol?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  expiry?: string;

  @ValidateIf((o: ExplainRequestDto) => o.resultId === undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => ExplainLegDto)
  legs?: ExplainLegDto[];

  @ValidateIf((o: ExplainRequestDto) => o.resultId === undefined)
  @ValidateNested()
  @Type(() => ExplainGreeksDto)
  netGreeks?: ExplainGreeksDto;

  @ValidateIf((o: ExplainRequestDto) => o.resultId === undefined)
  maxProfit?: number | 'Unlimited';

  @ValidateIf((o: ExplainRequestDto) => o.resultId === undefined)
  maxLoss?: number | 'Unlimited';

  @ValidateIf((o: ExplainRequestDto) => o.resultId === undefined)
  @IsArray()
  @IsNumber({}, { each: true })
  breakevens?: number[];
}
