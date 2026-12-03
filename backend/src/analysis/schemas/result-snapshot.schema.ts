import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { type HydratedDocument } from 'mongoose';
import type {
  EngineLegInput,
  Greeks,
  LegAnalysis,
  PayoffLimit,
  PayoffPoint,
} from '../../engine/index.js';

@Schema({ timestamps: true, collection: 'result_snapshots' })
export class ResultSnapshot {
  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true, index: true })
  chainSnapshotId!: string;

  @Prop({ type: String, required: false, default: null })
  strategyId!: string | null;

  @Prop({ type: String, required: true })
  symbol!: string;

  @Prop({ type: String, required: true })
  expiry!: string;

  @Prop({ type: Number, required: true })
  lotSize!: number;

  @Prop({ type: mongoose.Schema.Types.Mixed, required: true })
  legs!: EngineLegInput[];

  @Prop({ type: mongoose.Schema.Types.Mixed, required: true })
  engineInput!: {
    spot: number;
    timeToExpiryYears: number;
    riskFreeRate: number;
    snapshotTime: Date;
  };

  @Prop({ type: mongoose.Schema.Types.Mixed, required: true })
  results!: {
    legs: LegAnalysis[];
    netGreeks: Greeks;
    maxProfit: PayoffLimit;
    maxLoss: PayoffLimit;
    breakevens: number[];
    payoffCurve: PayoffPoint[];
    hasMissingIv: boolean;
  };

  createdAt?: Date;
  updatedAt?: Date;
}

export type ResultSnapshotDocument = HydratedDocument<ResultSnapshot>;
export const ResultSnapshotSchema =
  SchemaFactory.createForClass(ResultSnapshot);
