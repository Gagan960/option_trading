export type OptionSide = 'BUY' | 'SELL';
export type OptionType = 'CALL' | 'PUT';

export interface EngineLegInput {
  id?: string;
  side: OptionSide;
  optionType: OptionType;
  strike: number;
  premium: number;
  lots: number;
  lotSize: number;
}

export type IvFailureReason =
  'BELOW_INTRINSIC' | 'ABOVE_UPPER_BOUND' | 'NO_CONVERGENCE';

export type IvStatus = 'OK' | IvFailureReason;

export type IvResult =
  { ok: true; iv: number } | { ok: false; reason: IvFailureReason };

export interface Greeks {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export interface LegAnalysis extends EngineLegInput {
  sign: 1 | -1;
  quantity: number;
  iv: number | null;
  ivStatus: IvStatus;
  /** Scaled position Greeks (per-unit Greek * sign * lots * lotSize), or null if IV failed. */
  greeks: Greeks | null;
}

export type PayoffLimit = number | 'Unlimited';

export interface PayoffPoint {
  spot: number;
  expiryPnl: number;
  /** Theoretical P&L today across legs with valid IV, or null if no leg has valid IV. */
  todayPnl: number | null;
}

export interface ExactPayoffSummary {
  /** Best-case expiry P&L in rupees, or 'Unlimited'. */
  maxProfit: PayoffLimit;
  /** Worst-case expiry P&L in rupees (typically <= 0), or 'Unlimited'. */
  maxLoss: PayoffLimit;
  /** Sorted exact underlying prices at expiry where P&L equals zero. */
  breakevens: number[];
}

export interface StrategyAnalysisInput {
  spot: number;
  /** Expiry date in YYYY-MM-DD (interpreted as 15:30:00+05:30 IST). */
  expiryDate: string;
  snapshotTime: Date | string;
  /** Annual continuously-compounded risk-free rate as decimal (default 0.065). */
  riskFreeRate?: number;
  legs: EngineLegInput[];
  /** Number of uniform spot grid points to sample for the chart (default 81). */
  spotRangePoints?: number;
}

export interface StrategyAnalysisResult {
  spot: number;
  timeToExpiryYears: number;
  riskFreeRate: number;
  legs: LegAnalysis[];
  netGreeks: Greeks;
  maxProfit: PayoffLimit;
  maxLoss: PayoffLimit;
  breakevens: number[];
  payoffCurve: PayoffPoint[];
  hasMissingIv: boolean;
}

export class EngineValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineValidationError';
  }
}
