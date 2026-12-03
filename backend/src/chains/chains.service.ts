import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { yearsToExpiry } from '../engine/index.js';
import { parseOptionChainCsv } from './csv-parser.js';
import { UploadChainDto } from './dto/upload-chain.dto.js';
import {
  ChainSnapshot,
  ChainSnapshotDocument,
} from './schemas/chain-snapshot.schema.js';

export interface UploadedCsvFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class ChainsService {
  constructor(
    @InjectModel(ChainSnapshot.name)
    private readonly chainModel: Model<ChainSnapshotDocument>,
  ) {}

  async uploadChain(
    userId: string,
    dto: UploadChainDto,
    file?: UploadedCsvFile,
  ): Promise<ChainSnapshotDocument> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('A non-empty CSV file is required.');
    }

    const csvText = file.buffer.toString('utf8');
    const parsed = parseOptionChainCsv(csvText);
    if (!parsed.ok) {
      throw new BadRequestException({
        message: 'CSV validation failed',
        errors: parsed.errors,
      });
    }

    // Validate T > 0 against 15:30 IST expiry (throws EngineValidationError -> 400 via filter)
    const snapshotDate = new Date(dto.snapshotTime);
    yearsToExpiry(parsed.data.expiry, snapshotDate);

    return this.chainModel.create({
      userId,
      symbol: parsed.data.symbol,
      expiry: parsed.data.expiry,
      spot: dto.spot,
      lotSize: dto.lotSize,
      snapshotTime: snapshotDate,
      rows: parsed.data.rows,
    });
  }

  async findAllForUser(userId: string) {
    return this.chainModel
      .find({ userId })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  async findOneForUser(userId: string, chainId: string) {
    const chain = await this.chainModel
      .findOne({ _id: chainId, userId })
      .lean()
      .exec();

    if (!chain) {
      throw new NotFoundException('Option chain snapshot not found.');
    }

    return chain;
  }
}
