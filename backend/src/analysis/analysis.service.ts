import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ChainsService } from '../chains/chains.service.js';
import { analyseStrategy, type EngineLegInput } from '../engine/index.js';
import { RunAnalysisDto } from './dto/run-analysis.dto.js';
import {
  ResultSnapshot,
  ResultSnapshotDocument,
} from './schemas/result-snapshot.schema.js';

@Injectable()
export class AnalysisService {
  constructor(
    private readonly chainsService: ChainsService,
    private readonly configService: ConfigService,
    @InjectModel(ResultSnapshot.name)
    private readonly resultModel: Model<ResultSnapshotDocument>,
  ) {}

  async runAndSave(userId: string, dto: RunAnalysisDto) {
    const chain = await this.chainsService.findOneForUser(userId, dto.chainId);

    const rawRate = this.configService.get<string>('RISK_FREE_RATE');
    const parsedRate = rawRate !== undefined ? Number(rawRate) : 0.065;
    const riskFreeRate = Number.isFinite(parsedRate) ? parsedRate : 0.065;

    const engineLegs: EngineLegInput[] = dto.legs.map((leg) => {
      let premium = leg.premium;
      if (premium === undefined) {
        const match = chain.rows.find(
          (row) => row.strike === leg.strike && row.type === leg.optionType,
        );
        if (!match) {
          throw new BadRequestException(
            `No ${leg.optionType} row found at strike ${leg.strike} in the selected chain.`,
          );
        }
        premium = match.ltp;
      }

      return {
        side: leg.side,
        optionType: leg.optionType,
        strike: leg.strike,
        premium,
        lots: leg.lots,
        lotSize: leg.lotSize ?? chain.lotSize,
      };
    });

    const analysis = analyseStrategy({
      spot: chain.spot,
      expiryDate: chain.expiry,
      snapshotTime: chain.snapshotTime,
      riskFreeRate,
      legs: engineLegs,
    });

    return this.resultModel.create({
      userId,
      chainSnapshotId: dto.chainId,
      strategyId: dto.strategyId ?? null,
      symbol: chain.symbol,
      expiry: chain.expiry,
      lotSize: chain.lotSize,
      legs: engineLegs,
      engineInput: {
        spot: analysis.spot,
        timeToExpiryYears: analysis.timeToExpiryYears,
        riskFreeRate: analysis.riskFreeRate,
        snapshotTime: chain.snapshotTime,
      },
      results: {
        legs: analysis.legs,
        netGreeks: analysis.netGreeks,
        maxProfit: analysis.maxProfit,
        maxLoss: analysis.maxLoss,
        breakevens: analysis.breakevens,
        payoffCurve: analysis.payoffCurve,
        hasMissingIv: analysis.hasMissingIv,
      },
    });
  }

  async findAllForUser(userId: string) {
    return this.resultModel
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean()
      .exec();
  }

  async findOneForUser(userId: string, resultId: string) {
    const snapshot = await this.resultModel
      .findOne({ _id: resultId, userId })
      .lean()
      .exec();

    if (!snapshot) {
      throw new NotFoundException('Analysis snapshot not found.');
    }

    return snapshot;
  }
}
