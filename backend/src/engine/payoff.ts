import { EngineLegInput, ExactPayoffSummary, PayoffLimit } from './types.js';

const ZERO_EPS = 1e-9;
const DEDUP_EPS = 1e-6;

function cleanZero(value: number): number {
  return Math.abs(value) < ZERO_EPS ? 0 : value;
}

/** Intrinsic value of one option contract at expiry for spot S. */
export function intrinsicValueAtSpot(
  optionType: EngineLegInput['optionType'],
  strike: number,
  spot: number,
): number {
  return optionType === 'CALL'
    ? Math.max(spot - strike, 0)
    : Math.max(strike - spot, 0);
}

/** Expiry P&L in rupees for a single leg at underlying price S. */
export function legExpiryPnlAtSpot(leg: EngineLegInput, spot: number): number {
  const sign = leg.side === 'BUY' ? 1 : -1;
  const intrinsic = intrinsicValueAtSpot(leg.optionType, leg.strike, spot);
  return sign * (intrinsic - leg.premium) * leg.lots * leg.lotSize;
}

/** Total strategy expiry P&L in rupees at underlying price S. */
export function strategyExpiryPnlAtSpot(
  legs: EngineLegInput[],
  spot: number,
): number {
  let total = 0;
  for (const leg of legs) {
    total += legExpiryPnlAtSpot(leg, spot);
  }
  return cleanZero(total);
}

function pushUniqueBreakeven(list: number[], value: number): void {
  const cleaned = cleanZero(value);
  if (list.some((existing) => Math.abs(existing - cleaned) <= DEDUP_EPS)) {
    return;
  }
  list.push(cleaned);
}

/**
 * Exact piecewise-linear analysis of expiry payoff across kinks [0, ...sortedUniqueStrikes]
 * plus the right-tail slope beyond the highest strike. Never relies on grid sampling.
 */
export function computeExactPayoffSummary(
  legs: EngineLegInput[],
): ExactPayoffSummary {
  const uniqueStrikes = Array.from(new Set(legs.map((leg) => leg.strike))).sort(
    (a, b) => a - b,
  );

  const breakpoints =
    uniqueStrikes[0] === 0 ? uniqueStrikes : [0, ...uniqueStrikes];

  const values = breakpoints.map((s) => strategyExpiryPnlAtSpot(legs, s));

  // Beyond the highest strike, all puts expire worthless; only calls have slope (+1 per long unit, -1 per short unit)
  let rightSlope = 0;
  for (const leg of legs) {
    if (leg.optionType === 'CALL') {
      const sign = leg.side === 'BUY' ? 1 : -1;
      rightSlope += sign * leg.lots * leg.lotSize;
    }
  }
  rightSlope = cleanZero(rightSlope);

  const finiteMax = Math.max(...values);
  const finiteMin = Math.min(...values);

  const maxProfit: PayoffLimit =
    rightSlope > 0 ? 'Unlimited' : cleanZero(finiteMax);
  const maxLoss: PayoffLimit =
    rightSlope < 0 ? 'Unlimited' : cleanZero(finiteMin);

  const breakevens: number[] = [];

  for (let i = 0; i < breakpoints.length - 1; i++) {
    const x0 = breakpoints[i];
    const x1 = breakpoints[i + 1];
    const y0 = values[i];
    const y1 = values[i + 1];

    if (y0 === 0 && y1 === 0) {
      // Flat zero segment: no single crossing point inside (x0, x1)
      continue;
    }
    if (y0 === 0) {
      pushUniqueBreakeven(breakevens, x0);
      continue;
    }
    if (y1 === 0) {
      pushUniqueBreakeven(breakevens, x1);
      continue;
    }
    if ((y0 < 0 && y1 > 0) || (y0 > 0 && y1 < 0)) {
      const crossing = x0 - (y0 * (x1 - x0)) / (y1 - y0);
      pushUniqueBreakeven(breakevens, crossing);
    }
  }

  // Check the open-ended right tail (lastStrike, +infinity)
  const lastStrike = breakpoints[breakpoints.length - 1];
  const lastValue = values[values.length - 1];

  if (rightSlope !== 0) {
    if (lastValue === 0) {
      pushUniqueBreakeven(breakevens, lastStrike);
    } else if (
      (lastValue < 0 && rightSlope > 0) ||
      (lastValue > 0 && rightSlope < 0)
    ) {
      const rightCrossing = lastStrike - lastValue / rightSlope;
      pushUniqueBreakeven(breakevens, rightCrossing);
    }
  }

  breakevens.sort((a, b) => a - b);

  return { maxProfit, maxLoss, breakevens };
}
