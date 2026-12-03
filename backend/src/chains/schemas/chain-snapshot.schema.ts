import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import type { OptionType } from '../../engine/index.js';

@Schema({ _id: false })
export class ChainRow {
  @Prop({ type: Number, required: true })
  strike!: number;

  @Prop({ type: String, required: true, enum: ['CALL', 'PUT'] })
  type!: OptionType;

  @Prop({ type: Number, required: true })
  ltp!: number;

  @Prop({ type: Number, required: true })
  bid!: number;

  @Prop({ type: Number, required: true })
  ask!: number;

  @Prop({ type: Number, required: true })
  oi!: number;
}

export const ChainRowSchema = SchemaFactory.createForClass(ChainRow);

@Schema({ timestamps: true, collection: 'chain_snapshots' })
export class ChainSnapshot {
  @Prop({ type: String, required: true, index: true })
  userId!: string;

  @Prop({ type: String, required: true })
  symbol!: string;

  @Prop({ type: String, required: true })
  expiry!: string;

  @Prop({ type: Number, required: true })
  spot!: number;

  @Prop({ type: Number, required: true })
  lotSize!: number;

  @Prop({ type: Date, required: true })
  snapshotTime!: Date;

  @Prop({ type: [ChainRowSchema], required: true })
  rows!: ChainRow[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type ChainSnapshotDocument = HydratedDocument<ChainSnapshot>;
export const ChainSnapshotSchema = SchemaFactory.createForClass(ChainSnapshot);
