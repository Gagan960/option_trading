import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OptionSide, OptionType, Prisma, StrategyType } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { ChainsService } from '../chains/chains.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CreateStrategyDto } from './dto/create-strategy.dto.js';
import { buildPresetFromChain } from './presets.js';
import { StrategiesService } from './strategies.service.js';

describe('StrategiesService & Presets', () => {
  const sampleChain = {
    symbol: 'NIFTY',
    expiry: '2026-12-17',
    spot: 24010,
    lotSize: 75,
    rows: [
      {
        strike: 23800,
        type: 'CALL' as const,
        ltp: 320,
        bid: 318,
        ask: 322,
        oi: 50000,
      },
      {
        strike: 23800,
        type: 'PUT' as const,
        ltp: 45,
        bid: 44,
        ask: 46,
        oi: 120000,
      },
      {
        strike: 23900,
        type: 'CALL' as const,
        ltp: 240,
        bid: 238,
        ask: 242,
        oi: 60000,
      },
      {
        strike: 23900,
        type: 'PUT' as const,
        ltp: 75,
        bid: 73,
        ask: 77,
        oi: 150000,
      },
      {
        strike: 24000,
        type: 'CALL' as const,
        ltp: 170,
        bid: 168,
        ask: 172,
        oi: 200000,
      },
      {
        strike: 24000,
        type: 'PUT' as const,
        ltp: 115,
        bid: 113,
        ask: 117,
        oi: 210000,
      },
      {
        strike: 24100,
        type: 'CALL' as const,
        ltp: 110,
        bid: 108,
        ask: 112,
        oi: 180000,
      },
      {
        strike: 24100,
        type: 'PUT' as const,
        ltp: 175,
        bid: 173,
        ask: 177,
        oi: 90000,
      },
      {
        strike: 24200,
        type: 'CALL' as const,
        ltp: 65,
        bid: 63,
        ask: 67,
        oi: 190000,
      },
      {
        strike: 24200,
        type: 'PUT' as const,
        ltp: 250,
        bid: 248,
        ask: 252,
        oi: 70000,
      },
    ],
  };

  describe('buildPresetFromChain', () => {
    it('builds a Long Straddle at ATM strike (24000)', () => {
      const preset = buildPresetFromChain('long-straddle', sampleChain);
      expect(preset.type).toBe(StrategyType.LONG_STRADDLE);
      expect(preset.legs).toEqual([
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24000,
          premium: 170,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'BUY',
          optionType: 'PUT',
          strike: 24000,
          premium: 115,
          lots: 1,
          lotSize: 75,
        },
      ]);
    });

    it('builds a Bull Call Spread (BUY 24000 CE, SELL 24100 CE)', () => {
      const preset = buildPresetFromChain('bull-call-spread', sampleChain);
      expect(preset.type).toBe(StrategyType.BULL_CALL_SPREAD);
      expect(preset.legs).toEqual([
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24000,
          premium: 170,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24100,
          premium: 110,
          lots: 1,
          lotSize: 75,
        },
      ]);
    });

    it('builds a 4-leg Iron Condor around spot (24010)', () => {
      const preset = buildPresetFromChain('iron-condor', sampleChain);
      expect(preset.type).toBe(StrategyType.IRON_CONDOR);
      expect(preset.legs).toEqual([
        {
          side: 'BUY',
          optionType: 'PUT',
          strike: 23900,
          premium: 75,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'PUT',
          strike: 24000,
          premium: 115,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24100,
          premium: 110,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24200,
          premium: 65,
          lots: 1,
          lotSize: 75,
        },
      ]);
    });

    it('rejects unknown preset names and insufficient strikes', () => {
      expect(() => buildPresetFromChain('butterfly', sampleChain)).toThrow(
        BadRequestException,
      );
      expect(() =>
        buildPresetFromChain('iron-condor', {
          ...sampleChain,
          rows: sampleChain.rows.slice(0, 2),
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('CreateStrategyDto 1-4 legs validation', () => {
    it('rejects 0 legs or 5 legs and accepts 1-4 legs', async () => {
      const oneLeg = {
        side: OptionSide.BUY,
        optionType: OptionType.CALL,
        strike: 24000,
        premium: 170,
        lots: 1,
        lotSize: 75,
      };

      const emptyDto = plainToInstance(CreateStrategyDto, {
        name: 'Empty',
        type: StrategyType.CUSTOM,
        legs: [],
      });
      expect((await validate(emptyDto)).length).toBeGreaterThan(0);

      const fiveLegsDto = plainToInstance(CreateStrategyDto, {
        name: 'Too Many',
        type: StrategyType.CUSTOM,
        legs: [oneLeg, oneLeg, oneLeg, oneLeg, oneLeg],
      });
      expect((await validate(fiveLegsDto)).length).toBeGreaterThan(0);

      const validDto = plainToInstance(CreateStrategyDto, {
        name: 'Valid Single Leg',
        type: StrategyType.CUSTOM,
        legs: [oneLeg],
      });
      expect(await validate(validDto)).toHaveLength(0);
    });
  });

  describe('StrategiesService CRUD', () => {
    let prismaMock: {
      strategy: {
        create: jest.Mock<(args: unknown) => Promise<unknown>>;
        findMany: jest.Mock<(args: unknown) => Promise<unknown>>;
        findFirst: jest.Mock<(args: unknown) => Promise<unknown>>;
        update: jest.Mock<(args: unknown) => Promise<unknown>>;
        deleteMany: jest.Mock<(args: unknown) => Promise<{ count: number }>>;
      };
      strategyLeg: {
        deleteMany: jest.Mock<(args: unknown) => Promise<{ count: number }>>;
      };
      $transaction: jest.Mock<
        (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown>
      >;
    };
    let chainsServiceMock: {
      findOneForUser: jest.Mock;
    };
    let service: StrategiesService;

    beforeEach(() => {
      prismaMock = {
        strategy: {
          create: jest.fn(),
          findMany: jest.fn(),
          findFirst: jest.fn(),
          update: jest.fn(),
          deleteMany: jest.fn(),
        },
        strategyLeg: {
          deleteMany: jest.fn(),
        },
        $transaction: jest.fn((cb) => cb(prismaMock)),
      };
      chainsServiceMock = {
        findOneForUser: jest.fn(),
      };
      service = new StrategiesService(
        prismaMock as unknown as PrismaService,
        chainsServiceMock as unknown as ChainsService,
      );
    });

    it('creates a strategy and serializes Prisma Decimals to numbers', async () => {
      const now = new Date('2026-12-03T10:00:00Z');
      prismaMock.strategy.create.mockResolvedValue({
        id: 'strat-1',
        name: 'Bull Call',
        type: StrategyType.BULL_CALL_SPREAD,
        underlying: 'NIFTY',
        expiry: new Date('2026-12-17T00:00:00Z'),
        userId: 'user-1',
        createdAt: now,
        updatedAt: now,
        legs: [
          {
            id: 'leg-1',
            strategyId: 'strat-1',
            side: OptionSide.BUY,
            optionType: OptionType.CALL,
            strike: new Prisma.Decimal('24000.00'),
            premium: new Prisma.Decimal('170.50'),
            lots: 1,
            lotSize: 75,
            createdAt: now,
          },
        ],
      });

      const created = await service.create('user-1', {
        name: '  Bull Call ',
        type: StrategyType.BULL_CALL_SPREAD,
        legs: [
          {
            side: OptionSide.BUY,
            optionType: OptionType.CALL,
            strike: 24000,
            premium: 170.5,
            lots: 1,
            lotSize: 75,
          },
        ],
      });

      expect(created.name).toBe('Bull Call');
      expect(created.legs[0].strike).toBe(24000);
      expect(created.legs[0].premium).toBe(170.5);
    });

    it('throws NotFoundException when strategy is missing or owned by another user', async () => {
      prismaMock.strategy.findFirst.mockResolvedValue(null);
      await expect(service.findOneForUser('user-1', 'strat-x')).rejects.toThrow(
        NotFoundException,
      );

      prismaMock.strategy.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.removeForUser('user-1', 'strat-x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('updates strategy metadata and replaces legs atomically in a transaction', async () => {
      const now = new Date('2026-12-03T10:00:00Z');
      prismaMock.strategy.findFirst.mockResolvedValue({ id: 'strat-1' });
      prismaMock.strategyLeg.deleteMany.mockResolvedValue({ count: 2 });
      prismaMock.strategy.update.mockResolvedValue({
        id: 'strat-1',
        name: 'Updated',
        type: StrategyType.CUSTOM,
        underlying: 'NIFTY',
        expiry: null,
        userId: 'user-1',
        createdAt: now,
        updatedAt: now,
        legs: [
          {
            id: 'leg-2',
            strategyId: 'strat-1',
            side: OptionSide.SELL,
            optionType: OptionType.PUT,
            strike: new Prisma.Decimal('23900'),
            premium: new Prisma.Decimal('75'),
            lots: 2,
            lotSize: 75,
            createdAt: now,
          },
        ],
      });

      const updated = await service.updateForUser('user-1', 'strat-1', {
        name: 'Updated',
        legs: [
          {
            side: OptionSide.SELL,
            optionType: OptionType.PUT,
            strike: 23900,
            premium: 75,
            lots: 2,
            lotSize: 75,
          },
        ],
      });

      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
      expect(prismaMock.strategyLeg.deleteMany).toHaveBeenCalledWith({
        where: { strategyId: 'strat-1' },
      });
      expect(updated.legs[0].strike).toBe(23900);
      expect(updated.legs[0].lots).toBe(2);
    });
  });
});
