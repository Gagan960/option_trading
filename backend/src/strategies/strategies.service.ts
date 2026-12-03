import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ChainsService } from '../chains/chains.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateStrategyDto } from './dto/create-strategy.dto.js';
import { UpdateStrategyDto } from './dto/update-strategy.dto.js';
import { buildPresetFromChain, StrategyPresetResult } from './presets.js';

type StrategyWithLegs = Prisma.StrategyGetPayload<{
  include: { legs: true };
}>;

export interface SerializedStrategyLeg {
  id: string;
  strategyId: string;
  side: StrategyWithLegs['legs'][number]['side'];
  optionType: StrategyWithLegs['legs'][number]['optionType'];
  strike: number;
  premium: number;
  lots: number;
  lotSize: number;
  createdAt: Date;
}

export interface SerializedStrategy {
  id: string;
  name: string;
  type: StrategyWithLegs['type'];
  underlying: string;
  expiry: Date | null;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  legs: SerializedStrategyLeg[];
}

function serializeStrategy(strategy: StrategyWithLegs): SerializedStrategy {
  return {
    id: strategy.id,
    name: strategy.name,
    type: strategy.type,
    underlying: strategy.underlying,
    expiry: strategy.expiry,
    userId: strategy.userId,
    createdAt: strategy.createdAt,
    updatedAt: strategy.updatedAt,
    legs: strategy.legs.map((leg) => ({
      id: leg.id,
      strategyId: leg.strategyId,
      side: leg.side,
      optionType: leg.optionType,
      strike: Number(leg.strike),
      premium: Number(leg.premium),
      lots: leg.lots,
      lotSize: leg.lotSize,
      createdAt: leg.createdAt,
    })),
  };
}

@Injectable()
export class StrategiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chainsService: ChainsService,
  ) {}

  async create(
    userId: string,
    dto: CreateStrategyDto,
  ): Promise<SerializedStrategy> {
    const created = await this.prisma.strategy.create({
      data: {
        name: dto.name.trim(),
        type: dto.type,
        underlying: dto.underlying?.trim().toUpperCase() ?? 'NIFTY',
        expiry: dto.expiry ? new Date(dto.expiry) : null,
        userId,
        legs: {
          create: dto.legs.map((leg) => ({
            side: leg.side,
            optionType: leg.optionType,
            strike: leg.strike,
            premium: leg.premium,
            lots: leg.lots,
            lotSize: leg.lotSize,
          })),
        },
      },
      include: {
        legs: {
          orderBy: { strike: 'asc' },
        },
      },
    });

    return serializeStrategy(created);
  }

  async findAllForUser(userId: string): Promise<SerializedStrategy[]> {
    const strategies = await this.prisma.strategy.findMany({
      where: { userId },
      include: {
        legs: {
          orderBy: { strike: 'asc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return strategies.map(serializeStrategy);
  }

  async findOneForUser(
    userId: string,
    strategyId: string,
  ): Promise<SerializedStrategy> {
    const strategy = await this.prisma.strategy.findFirst({
      where: { id: strategyId, userId },
      include: {
        legs: {
          orderBy: { strike: 'asc' },
        },
      },
    });

    if (!strategy) {
      throw new NotFoundException('Strategy not found.');
    }

    return serializeStrategy(strategy);
  }

  async updateForUser(
    userId: string,
    strategyId: string,
    dto: UpdateStrategyDto,
  ): Promise<SerializedStrategy> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.strategy.findFirst({
        where: { id: strategyId, userId },
        select: { id: true },
      });

      if (!existing) {
        throw new NotFoundException('Strategy not found.');
      }

      if (dto.legs) {
        await tx.strategyLeg.deleteMany({
          where: { strategyId },
        });
      }

      return tx.strategy.update({
        where: { id: strategyId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.underlying !== undefined
            ? { underlying: dto.underlying.trim().toUpperCase() }
            : {}),
          ...(dto.expiry !== undefined ? { expiry: new Date(dto.expiry) } : {}),
          ...(dto.legs !== undefined
            ? {
                legs: {
                  create: dto.legs.map((leg) => ({
                    side: leg.side,
                    optionType: leg.optionType,
                    strike: leg.strike,
                    premium: leg.premium,
                    lots: leg.lots,
                    lotSize: leg.lotSize,
                  })),
                },
              }
            : {}),
        },
        include: {
          legs: {
            orderBy: { strike: 'asc' },
          },
        },
      });
    });

    return serializeStrategy(updated);
  }

  async removeForUser(userId: string, strategyId: string): Promise<void> {
    const result = await this.prisma.strategy.deleteMany({
      where: { id: strategyId, userId },
    });

    if (result.count === 0) {
      throw new NotFoundException('Strategy not found.');
    }
  }

  async getPreset(
    userId: string,
    presetName: string,
    chainId: string,
  ): Promise<StrategyPresetResult> {
    const chain = await this.chainsService.findOneForUser(userId, chainId);
    return buildPresetFromChain(presetName, chain);
  }
}
