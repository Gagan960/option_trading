import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Model } from 'mongoose';
import { EngineValidationError } from '../engine/index.js';
import { ChainsService } from './chains.service.js';
import type { ChainSnapshotDocument } from './schemas/chain-snapshot.schema.js';

describe('ChainsService', () => {
  let chainModelMock: {
    create: jest.Mock<(doc: unknown) => Promise<unknown>>;
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let service: ChainsService;

  beforeEach(() => {
    chainModelMock = {
      create: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
    };
    service = new ChainsService(
      chainModelMock as unknown as Model<ChainSnapshotDocument>,
    );
  });

  const makeCsvFile = (content: string) => ({
    originalname: 'nifty.csv',
    mimetype: 'text/csv',
    size: Buffer.byteLength(content),
    buffer: Buffer.from(content, 'utf8'),
  });

  it('stores a valid chain snapshot in MongoDB', async () => {
    const csv =
      'symbol,expiry,strike,type,ltp,bid,ask,oi\nNIFTY,2026-12-17,24000,CE,200,198,202,50000\n';
    chainModelMock.create.mockImplementation((doc) =>
      Promise.resolve({
        _id: '507f1f77bcf86cd799439011',
        ...(doc as object),
      }),
    );

    const result = await service.uploadChain(
      'user-1',
      {
        spot: 24050,
        lotSize: 75,
        snapshotTime: '2026-12-10T10:00:00+05:30',
      },
      makeCsvFile(csv),
    );

    expect(chainModelMock.create).toHaveBeenCalledTimes(1);
    const savedArg = chainModelMock.create.mock.calls[0][0] as {
      userId: string;
      symbol: string;
      expiry: string;
      spot: number;
      lotSize: number;
      rows: unknown[];
    };
    expect(savedArg.userId).toBe('user-1');
    expect(savedArg.symbol).toBe('NIFTY');
    expect(savedArg.expiry).toBe('2026-12-17');
    expect(savedArg.rows).toHaveLength(1);
    expect(result).toHaveProperty('_id', '507f1f77bcf86cd799439011');
  });

  it('rejects snapshotTime at or after expiry 15:30 IST with EngineValidationError', async () => {
    const csv =
      'symbol,expiry,strike,type,ltp,bid,ask,oi\nNIFTY,2026-12-17,24000,CE,200,198,202,50000\n';

    await expect(
      service.uploadChain(
        'user-1',
        {
          spot: 24050,
          lotSize: 75,
          snapshotTime: '2026-12-17T15:30:00+05:30',
        },
        makeCsvFile(csv),
      ),
    ).rejects.toThrow(EngineValidationError);
  });

  it('throws BadRequestException with row errors when CSV fails validation', async () => {
    const badCsv =
      'symbol,expiry,strike,type,ltp,bid,ask,oi\nNIFTY,2026-12-17,24000,CE,200,210,202,50000\n';

    await expect(
      service.uploadChain(
        'user-1',
        {
          spot: 24050,
          lotSize: 75,
          snapshotTime: '2026-12-10T10:00:00+05:30',
        },
        makeCsvFile(badCsv),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when chain does not belong to user or is missing', async () => {
    chainModelMock.findOne.mockReturnValue({
      lean: () => ({ exec: () => Promise.resolve(null) }),
    });

    await expect(
      service.findOneForUser('user-1', '507f1f77bcf86cd799439011'),
    ).rejects.toThrow(NotFoundException);
  });
});
