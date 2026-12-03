import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Model } from 'mongoose';
import type { ChainsService } from '../chains/chains.service.js';
import { EngineValidationError } from '../engine/index.js';
import { AnalysisService } from './analysis.service.js';
import type { ResultSnapshotDocument } from './schemas/result-snapshot.schema.js';

describe('AnalysisService', () => {
  const sampleChain = {
    _id: '507f1f77bcf86cd799439011',
    userId: 'user-1',
    symbol: 'NIFTY',
    expiry: '2026-12-17',
    spot: 24050,
    lotSize: 75,
    snapshotTime: new Date('2026-12-10T10:00:00Z'),
    rows: [
      {
        strike: 24000,
        type: 'CALL' as const,
        ltp: 200,
        bid: 198,
        ask: 202,
        oi: 100000,
      },
      {
        strike: 24200,
        type: 'CALL' as const,
        ltp: 100,
        bid: 98,
        ask: 102,
        oi: 120000,
      },
    ],
  };

  let chainsServiceMock: {
    findOneForUser: jest.Mock<() => Promise<typeof sampleChain>>;
  };
  let configServiceMock: {
    get: jest.Mock<(key: string) => string | undefined>;
  };
  let resultModelMock: {
    create: jest.Mock<(doc: unknown) => Promise<unknown>>;
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let service: AnalysisService;

  beforeEach(() => {
    chainsServiceMock = {
      findOneForUser: jest.fn(() => Promise.resolve(sampleChain)),
    };
    configServiceMock = {
      get: jest.fn((key: string) =>
        key === 'RISK_FREE_RATE' ? '0.065' : undefined,
      ),
    };
    resultModelMock = {
      create: jest.fn((doc) =>
        Promise.resolve({
          _id: '507f1f77bcf86cd799439099',
          ...(doc as object),
        }),
      ),
      find: jest.fn(),
      findOne: jest.fn(),
    };

    service = new AnalysisService(
      chainsServiceMock as unknown as ChainsService,
      configServiceMock as unknown as ConfigService,
      resultModelMock as unknown as Model<ResultSnapshotDocument>,
    );
  });

  it('runs the pure engine against a chain snapshot, resolves missing premiums from LTP, and saves ResultSnapshot', async () => {
    const saved = (await service.runAndSave('user-1', {
      chainId: '507f1f77bcf86cd799439011',
      legs: [
        { side: 'BUY', optionType: 'CALL', strike: 24000, lots: 1 },
        { side: 'SELL', optionType: 'CALL', strike: 24200, lots: 1 },
      ],
    })) as {
      _id: string;
      results: { maxProfit: number; maxLoss: number; breakevens: number[] };
    };

    expect(saved._id).toBe('507f1f77bcf86cd799439099');
    expect(saved.results.maxProfit).toBe(7500);
    expect(saved.results.maxLoss).toBe(-7500);
    expect(saved.results.breakevens).toEqual([24100]);
  });

  it('throws BadRequestException when premium is omitted and strike/type is missing from chain', async () => {
    await expect(
      service.runAndSave('user-1', {
        chainId: '507f1f77bcf86cd799439011',
        legs: [{ side: 'BUY', optionType: 'PUT', strike: 23900, lots: 1 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('propagates EngineValidationError when chain snapshotTime is past expiry', async () => {
    chainsServiceMock.findOneForUser.mockResolvedValue({
      ...sampleChain,
      snapshotTime: new Date('2026-12-17T11:00:00Z'), // 16:30 IST > 15:30 IST
    });

    await expect(
      service.runAndSave('user-1', {
        chainId: '507f1f77bcf86cd799439011',
        legs: [{ side: 'BUY', optionType: 'CALL', strike: 24000, lots: 1 }],
      }),
    ).rejects.toThrow(EngineValidationError);
  });

  it('throws NotFoundException when result snapshot does not exist for user', async () => {
    resultModelMock.findOne.mockReturnValue({
      lean: () => ({ exec: () => Promise.resolve(null) }),
    });

    await expect(
      service.findOneForUser('user-1', '507f1f77bcf86cd799439099'),
    ).rejects.toThrow(NotFoundException);
  });
});
