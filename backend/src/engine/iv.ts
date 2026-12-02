import { blackScholesPrice } from './blackScholes.js';
import { IvResult, OptionType } from './types.js';

export interface SolveIvParams {
  marketPrice: number;
  spot: number;
  strike: number;
  timeToExpiry: number;
  rate: number;
  optionType: OptionType;
}

const MIN_VOL = 1e-4;
const MAX_VOL = 5.0;
const TOLERANCE = 1e-8;
const MAX_ITERATIONS = 200;

/**
 * Solves implied volatility from option LTP via bisection on [1e-4, 5.0].
 * Never throws: returns a discriminated IvResult so bad/illiquid quotes flag the leg.
 */
export function solveImpliedVolatility(params: SolveIvParams): IvResult {
  const { marketPrice, spot, strike, timeToExpiry, rate, optionType } = params;

  if (
    !Number.isFinite(marketPrice) ||
    !Number.isFinite(spot) ||
    !Number.isFinite(strike) ||
    !Number.isFinite(timeToExpiry) ||
    !Number.isFinite(rate) ||
    spot <= 0 ||
    strike <= 0 ||
    timeToExpiry <= 0
  ) {
    return { ok: false, reason: 'NO_CONVERGENCE' };
  }

  const discountedStrike = strike * Math.exp(-rate * timeToExpiry);
  const lowerBound =
    optionType === 'CALL'
      ? Math.max(spot - discountedStrike, 0)
      : Math.max(discountedStrike - spot, 0);
  const upperBound = optionType === 'CALL' ? spot : discountedStrike;

  // For volatility > 0, European option price is strictly between discounted intrinsic and upper bound
  if (marketPrice <= lowerBound) {
    return { ok: false, reason: 'BELOW_INTRINSIC' };
  }
  if (marketPrice >= upperBound) {
    return { ok: false, reason: 'ABOVE_UPPER_BOUND' };
  }

  let low = MIN_VOL;
  let high = MAX_VOL;

  const priceAt = (volatility: number): number =>
    blackScholesPrice({
      spot,
      strike,
      timeToExpiry,
      rate,
      volatility,
      optionType,
    });

  const fLow = priceAt(low) - marketPrice;
  const fHigh = priceAt(high) - marketPrice;

  if (fLow > 0) {
    return { ok: false, reason: 'BELOW_INTRINSIC' };
  }
  if (fHigh < 0) {
    return { ok: false, reason: 'NO_CONVERGENCE' };
  }

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const mid = 0.5 * (low + high);
    const diff = priceAt(mid) - marketPrice;

    if (Math.abs(diff) <= TOLERANCE || 0.5 * (high - low) <= TOLERANCE) {
      return { ok: true, iv: mid };
    }

    if (diff < 0) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return { ok: false, reason: 'NO_CONVERGENCE' };
}
