import {
  EngineValidationError,
  Greeks,
  OptionSide,
  OptionType,
} from './types.js';

export interface BlackScholesParams {
  spot: number;
  strike: number;
  timeToExpiry: number;
  rate: number;
  volatility: number;
  optionType: OptionType;
}

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

/** Standard normal probability density function phi(x). */
export function normPdf(x: number): number {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
}

/**
 * Standard normal cumulative distribution function N(x).
 * Uses a converging Taylor expansion for |x| <= 7 and a continued fraction
 * tail expansion for |x| > 7, achieving near IEEE-754 machine precision.
 */
export function normCdf(x: number): number {
  if (x === 0) {
    return 0.5;
  }
  if (x < 0) {
    return 1 - normCdf(-x);
  }
  if (x > 10) {
    return 1;
  }

  const pdf = normPdf(x);

  if (x <= 7) {
    // N(x) = 0.5 + phi(x) * sum_{k=0..inf} x^(2k+1) / (1 * 3 * ... * (2k+1))
    let term = x;
    let sum = term;
    const x2 = x * x;
    for (let k = 1; k < 200; k++) {
      term *= x2 / (2 * k + 1);
      const nextSum = sum + term;
      if (nextSum === sum) {
        break;
      }
      sum = nextSum;
    }
    return Math.min(1, 0.5 + pdf * sum);
  }

  // Tail continued fraction for large x: 1 - N(x) = phi(x) / (x + 1/(x + 2/(x + ...)))
  let cf = x;
  for (let n = 20; n >= 1; n--) {
    cf = x + n / cf;
  }
  return 1 - pdf / cf;
}

function computeD1D2(params: Omit<BlackScholesParams, 'optionType'>): {
  d1: number;
  d2: number;
  sqrtT: number;
} {
  const { spot, strike, timeToExpiry, rate, volatility } = params;
  if (spot <= 0 || strike <= 0 || timeToExpiry <= 0 || volatility <= 0) {
    throw new EngineValidationError(
      'Black-Scholes inputs spot, strike, timeToExpiry, and volatility must be positive.',
    );
  }

  const sqrtT = Math.sqrt(timeToExpiry);
  const volSqrtT = volatility * sqrtT;
  const d1 =
    (Math.log(spot / strike) +
      (rate + 0.5 * volatility * volatility) * timeToExpiry) /
    volSqrtT;
  const d2 = d1 - volSqrtT;

  return { d1, d2, sqrtT };
}

/**
 * European Black-Scholes option price (no dividends):
 *   Call = S*N(d1) - K*e^(-rT)*N(d2)
 *   Put  = K*e^(-rT)*N(-d2) - S*N(-d1)
 */
export function blackScholesPrice(params: BlackScholesParams): number {
  const { spot, strike, timeToExpiry, rate, optionType } = params;
  const { d1, d2 } = computeD1D2(params);
  const discountedStrike = strike * Math.exp(-rate * timeToExpiry);

  if (optionType === 'CALL') {
    return spot * normCdf(d1) - discountedStrike * normCdf(d2);
  }
  return discountedStrike * normCdf(-d2) - spot * normCdf(-d1);
}

/**
 * Per-unit Black-Scholes Greeks (before multiplying by sign * lots * lotSize):
 * - Delta: change per ₹1 spot move
 * - Gamma: change in delta per ₹1 spot move
 * - Vega : change per 1 percentage point (0.01) move in IV
 * - Theta: change per calendar day (annual theta / 365)
 */
export function blackScholesGreeks(params: BlackScholesParams): Greeks {
  const { spot, strike, timeToExpiry, rate, volatility, optionType } = params;
  const { d1, d2, sqrtT } = computeD1D2(params);

  const nd1 = normCdf(d1);
  const pdfD1 = normPdf(d1);
  const discountedStrike = strike * Math.exp(-rate * timeToExpiry);

  const delta = optionType === 'CALL' ? nd1 : nd1 - 1;
  const gamma = pdfD1 / (spot * volatility * sqrtT);
  const vega = (spot * pdfD1 * sqrtT) / 100;

  const commonThetaTerm = -(spot * pdfD1 * volatility) / (2 * sqrtT);
  const annualTheta =
    optionType === 'CALL'
      ? commonThetaTerm - rate * discountedStrike * normCdf(d2)
      : commonThetaTerm + rate * discountedStrike * normCdf(-d2);
  const theta = annualTheta / 365;

  return { delta, gamma, theta, vega };
}

/** Scales per-unit Greeks by position sign (+1 BUY, -1 SELL) and total quantity. */
export function scaleGreeks(
  perUnit: Greeks,
  side: OptionSide,
  lots: number,
  lotSize: number,
): Greeks {
  const factor = (side === 'BUY' ? 1 : -1) * lots * lotSize;
  return {
    delta: perUnit.delta * factor,
    gamma: perUnit.gamma * factor,
    theta: perUnit.theta * factor,
    vega: perUnit.vega * factor,
  };
}
