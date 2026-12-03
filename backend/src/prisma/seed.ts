import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PasswordHasher } from '@nestjs/authentication';
import {
  OptionSide,
  OptionType,
  PrismaClient,
  StrategyType,
} from '@prisma/client';
import mongoose from 'mongoose';
import { parseOptionChainCsv } from '../chains/csv-parser.js';
import { ChainSnapshotSchema } from '../chains/schemas/chain-snapshot.schema.js';

const DEMO_EMAIL = process.env.DEMO_USER_EMAIL ?? 'demo@optionlens.dev';
const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD ?? 'Demo@1234';
const DEMO_NAME = process.env.DEMO_USER_NAME ?? 'Demo Trader';

async function resolveSampleCsvPath(): Promise<string> {
  const candidates = [
    path.resolve(import.meta.dirname, '../../samples/nifty_chain.csv'),
    path.resolve(import.meta.dirname, '../../../samples/nifty_chain.csv'),
    path.resolve(process.cwd(), 'samples/nifty_chain.csv'),
    path.resolve(process.cwd(), '../samples/nifty_chain.csv'),
  ];

  for (const candidate of candidates) {
    try {
      await readFile(candidate, 'utf8');
      return candidate;
    } catch {
      // Try next location
    }
  }

  throw new Error('Could not locate samples/nifty_chain.csv for seeding.');
}

async function seed(): Promise<void> {
  const prisma = new PrismaClient();
  const hasher = new PasswordHasher();

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email: DEMO_EMAIL },
    });

    const user =
      existingUser ??
      (await prisma.user.create({
        data: {
          name: DEMO_NAME,
          email: DEMO_EMAIL,
          passwordHash: await hasher.hash(DEMO_PASSWORD),
        },
      }));

    console.log(
      existingUser
        ? `Demo user already exists (${user.email})`
        : `Created demo user (${user.email})`,
    );

    const strategyCount = await prisma.strategy.count({
      where: { userId: user.id },
    });

    if (strategyCount === 0) {
      await prisma.strategy.create({
        data: {
          name: 'NIFTY Bull Call Spread (Sample)',
          type: StrategyType.BULL_CALL_SPREAD,
          underlying: 'NIFTY',
          expiry: new Date('2026-12-31T15:30:00+05:30'),
          userId: user.id,
          legs: {
            create: [
              {
                side: OptionSide.BUY,
                optionType: OptionType.CALL,
                strike: 24000,
                premium: 200,
                lots: 1,
                lotSize: 75,
              },
              {
                side: OptionSide.SELL,
                optionType: OptionType.CALL,
                strike: 24200,
                premium: 100,
                lots: 1,
                lotSize: 75,
              },
            ],
          },
        },
      });
      console.log('Seeded sample Bull Call Spread strategy.');
    }

    const mongoUri = process.env.MONGO_URI;
    if (mongoUri) {
      await mongoose.connect(mongoUri);
      const ChainModel =
        mongoose.models.ChainSnapshot ??
        mongoose.model('ChainSnapshot', ChainSnapshotSchema);

      const existingChains = await ChainModel.countDocuments({
        userId: user.id,
      });

      if (existingChains === 0) {
        const csvPath = await resolveSampleCsvPath();
        const csvContent = await readFile(csvPath, 'utf8');
        const parsed = parseOptionChainCsv(csvContent);

        if (parsed.ok) {
          await ChainModel.create({
            userId: user.id,
            symbol: parsed.data.symbol,
            expiry: parsed.data.expiry,
            spot: 24000,
            lotSize: 75,
            snapshotTime: new Date('2026-12-03T11:30:00+05:30'),
            rows: parsed.data.rows,
          });
          console.log('Seeded sample NIFTY chain snapshot in MongoDB.');
        }
      }
      await mongoose.disconnect();
    }
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
