import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { AnalysisService } from '../analysis/analysis.service.js';
import type { LegAnalysis, PayoffLimit } from '../engine/index.js';
import {
  EXPLAIN_SERVICE,
  type ExplainInput,
  type ExplainService,
} from './explain.interface.js';
import { ExplainRequestDto } from './dto/explain-request.dto.js';

function isValidPayoffLimit(value: unknown): value is PayoffLimit {
  return (
    value === 'Unlimited' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

@Controller('explain')
export class ExplainController {
  constructor(
    @Inject(EXPLAIN_SERVICE)
    private readonly explainService: ExplainService,
    private readonly analysisService: AnalysisService,
  ) {}

  @Post()
  @HttpCode(200)
  async explain(
    @CurrentUser('id') userId: string,
    @Body() dto: ExplainRequestDto,
  ) {
    let input: ExplainInput;

    if (dto.resultId) {
      const snapshot = await this.analysisService.findOneForUser(
        userId,
        dto.resultId,
      );
      input = {
        symbol: snapshot.symbol,
        expiry: snapshot.expiry,
        spot: snapshot.engineInput.spot,
        legs: snapshot.results.legs,
        netGreeks: snapshot.results.netGreeks,
        maxProfit: snapshot.results.maxProfit,
        maxLoss: snapshot.results.maxLoss,
        breakevens: snapshot.results.breakevens,
      };
    } else {
      if (
        dto.spot === undefined ||
        !dto.legs ||
        !dto.netGreeks ||
        !isValidPayoffLimit(dto.maxProfit) ||
        !isValidPayoffLimit(dto.maxLoss) ||
        !dto.breakevens
      ) {
        throw new BadRequestException(
          'Provide either resultId or full analysis results (spot, legs, netGreeks, maxProfit, maxLoss, breakevens).',
        );
      }

      const legs: LegAnalysis[] = dto.legs.map((leg) => ({
        side: leg.side,
        optionType: leg.optionType,
        strike: leg.strike,
        premium: leg.premium,
        lots: leg.lots,
        lotSize: leg.lotSize,
        sign: leg.side === 'BUY' ? 1 : -1,
        quantity: leg.lots * leg.lotSize,
        iv: leg.iv,
        ivStatus: leg.ivStatus,
        greeks: leg.greeks,
      }));

      input = {
        symbol: dto.symbol,
        expiry: dto.expiry,
        spot: dto.spot,
        legs,
        netGreeks: dto.netGreeks,
        maxProfit: dto.maxProfit,
        maxLoss: dto.maxLoss,
        breakevens: dto.breakevens,
      };
    }

    const explanation = await this.explainService.explain(input);
    return {
      provider: this.explainService.providerName,
      explanation,
    };
  }
}
