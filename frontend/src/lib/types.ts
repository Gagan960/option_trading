export type OptionSide = 'BUY' | 'SELL';
export type OptionType = 'CALL' | 'PUT';
export type StrategyType =
  | 'BULL_CALL_SPREAD'
  | 'BEAR_PUT_SPREAD'
  | 'LONG_STRADDLE'
  | 'SHORT_STRADDLE'
  | 'IRON_CONDOR'
  | 'CUSTOM';

export type IvStatus =
  | 'OK'
  | 'BELOW_INTRINSIC'
  | 'ABOVE_UPPER_BOUND'
  | 'NO_CONVERGENCE';

export type PayoffLimit = number | 'Unlimited';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  accessToken: string;
  user: SafeUser;
}

export interface CsvRowError {
  row: number;
  field: string;
  message: string;
}

export interface ChainRow {
  strike: number;
  type: OptionType;
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
}

export interface ChainSnapshot {
  _id: string;
  userId: string;
  symbol: string;
  expiry: string;
  spot: number;
  lotSize: number;
  snapshotTime: string;
  rows: ChainRow[];
  createdAt: string;
}

export interface StrategyLegInput {
  side: OptionSide;
  optionType: OptionType;
  strike: number;
  premium: number;
  lots: number;
  lotSize: number;
}

export interface Strategy {
  id: string;
  name: string;
  type: StrategyType;
  underlying: string;
  expiry: string | null;
  userId: string;
  legs: Array<StrategyLegInput & { id: string; strategyId: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface StrategyPresetResult {
  name: string;
  type: StrategyType;
  underlying: string;
  expiry: string;
  lotSize: number;
  legs: StrategyLegInput[];
}

export interface Greeks {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export interface LegAnalysis extends StrategyLegInput {
  sign: 1 | -1;
  quantity: number;
  iv: number | null;
  ivStatus: IvStatus;
  greeks: Greeks | null;
}

export interface PayoffPoint {
  spot: number;
  expiryPnl: number;
  todayPnl: number | null;
}

export interface ResultSnapshot {
  _id: string;
  userId: string;
  chainSnapshotId: string;
  strategyId: string | null;
  symbol: string;
  expiry: string;
  lotSize: number;
  legs: StrategyLegInput[];
  engineInput: {
    spot: number;
    timeToExpiryYears: number;
    riskFreeRate: number;
    snapshotTime: string;
  };
  results: {
    legs: LegAnalysis[];
    netGreeks: Greeks;
    maxProfit: PayoffLimit;
    maxLoss: PayoffLimit;
    breakevens: number[];
    payoffCurve: PayoffPoint[];
    hasMissingIv: boolean;
  };
  createdAt: string;
}

export interface ExplainResponse {
  provider: 'mock' | 'llm';
  explanation: string;
}
