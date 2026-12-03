import type { Greeks, LegAnalysis, PayoffLimit } from '../engine/index.js';

export const EXPLAIN_SERVICE = Symbol('EXPLAIN_SERVICE');

export interface ExplainInput {
  symbol?: string;
  expiry?: string;
  spot: number;
  legs: LegAnalysis[];
  netGreeks: Greeks;
  maxProfit: PayoffLimit;
  maxLoss: PayoffLimit;
  breakevens: number[];
}

export interface ExplainService {
  readonly providerName: 'mock' | 'llm';
  explain(input: ExplainInput): Promise<string>;
}
