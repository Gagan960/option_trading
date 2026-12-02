import {
  blackScholesGreeks,
  blackScholesPrice,
  scaleGreeks,
} from './blackScholes.js';
import { solveImpliedVolatility } from './iv.js';
import {
  computeExactPayoffSummary,
  strategyExpiryPnlAtSpot,
} from './payoff.js';
import { yearsToExpiry } from './time.js';
import {
  EngineLegInput,
  EngineValidationError,
  Greeks,
  LegAnalysis,
  PayoffPoint,
  StrategyAnalysisInput,
  StrategyAnalysisResult,
} from './types.js';

const DEFAULT_RISK_FREE_RATE = 0.065;
const DEFAULT_SPOT_RANGE_POINTS = 81;
const SPOT_GRID_PADDING = 0.12;

function validateInputs(input: StrategyAnalysisInput): void {
  if (!Number.isFinite(input.spot) || input.spot <= 0) {
    throw new EngineValidationError('Spot price must be a positive number.');
  }
  if (!Array.isArray(input.legs) || input.legs.length === 0) {
    throw new EngineValidationError('Strategy must contain at least one leg.');
  }
  const r = input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE;
  if (!Number.isFinite(r) || r < 0) {
    throw new EngineValidationError('Risk-free rate must be non-negative.');
  }
  for (const leg of input.legs) {
    if (!Number.isFinite(leg.strike) || leg.strike <= 0) {
      throw new EngineValidationError('Each leg strike must be positive.');
    }
    if (!Number.isFinite(leg.premium) || leg.premium < 0) {
      throw new EngineValidationError('Each leg premium must be non-negative.');
    }
    if (!Number.isInteger(leg.lots) || leg.lots <= 0) {
      throw new EngineValidationError(
        'Each leg lots must be a positive integer.',
      );
    }
    if (!Number.isInteger(leg.lotSize) || leg.lotSize <= 0) {
      throw new EngineValidationError(
        'Each leg lotSize must be a positive integer.',
      );
    }
  }
}

function buildSpotGrid(
  spot: number,
  legs: EngineLegInput[],
  breakevens: number[],
  pointCount: number,
): number[] {
  const strikes = legs.map((l) => l.strike);
  const minRef = Math.min(spot, ...strikes);
  const maxRef = Math.max(spot, ...strikes);

  const minSpot = Math.max(1, minRef * (1 - SPOT_GRID_PADDING));
  const maxSpot = maxRef * (1 + SPOT_GRID_PADDING);
  const count = Math.max(11, pointCount);
  const step = (maxSpot - minSpot) / (count - 1);

  const rawPoints: number[] = [];
  for (let i = 0; i < count; i++) {
    rawPoints.push(Number((minSpot + i * step).toFixed(2)));
  }

  // Merge exact strikes, spot, and breakevens inside bounds so chart kinks are sharp
  for (const anchor of [spot, ...strikes, ...breakevens]) {
    if (anchor >= minSpot && anchor <= maxSpot) {
      rawPoints.push(Number(anchor.toFixed(2)));
    }
  }

  return Array.from(new Set(rawPoints)).sort((a, b) => a - b);
}

/**
 * Pure strategy analysis entrypoint:
 * 1. Validates inputs & computes time to expiry T (rejecting T <= 0).
 * 2. Solves per-leg IV via bisection (marking failed legs without crashing).
 * 3. Computes scaled per-leg and net Greeks across valid-IV legs.
 * 4. Computes exact expiry max profit, max loss, and breakevens.
 * 5. Builds the expiry P&L and theoretical "today" P&L curves.
 */
export function analyseStrategy(
  input: StrategyAnalysisInput,
): StrategyAnalysisResult {
  validateInputs(input);

  const riskFreeRate = input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE;
  const timeToExpiryYears = yearsToExpiry(input.expiryDate, input.snapshotTime);

  const netGreeks: Greeks = { delta: 0, gamma: 0, theta: 0, vega: 0 };
  let hasMissingIv = false;
  let validIvCount = 0;

  const analysedLegs: LegAnalysis[] = input.legs.map((leg) => {
    const sign: 1 | -1 = leg.side === 'BUY' ? 1 : -1;
    const quantity = leg.lots * leg.lotSize;

    const ivResult = solveImpliedVolatility({
      marketPrice: leg.premium,
      spot: input.spot,
      strike: leg.strike,
      timeToExpiry: timeToExpiryYears,
      rate: riskFreeRate,
      optionType: leg.optionType,
    });

    if (!ivResult.ok) {
      hasMissingIv = true;
      return {
        ...leg,
        sign,
        quantity,
        iv: null,
        ivStatus: ivResult.reason,
        greeks: null,
      };
    }

    validIvCount += 1;
    const perUnitGreeks = blackScholesGreeks({
      spot: input.spot,
      strike: leg.strike,
      timeToExpiry: timeToExpiryYears,
      rate: riskFreeRate,
      volatility: ivResult.iv,
      optionType: leg.optionType,
    });
    const positionGreeks = scaleGreeks(
      perUnitGreeks,
      leg.side,
      leg.lots,
      leg.lotSize,
    );

    netGreeks.delta += positionGreeks.delta;
    netGreeks.gamma += positionGreeks.gamma;
    netGreeks.theta += positionGreeks.theta;
    netGreeks.vega += positionGreeks.vega;

    return {
      ...leg,
      sign,
      quantity,
      iv: ivResult.iv,
      ivStatus: 'OK',
      greeks: positionGreeks,
    };
  });

  const { maxProfit, maxLoss, breakevens } = computeExactPayoffSummary(
    input.legs,
  );

  const spotGrid = buildSpotGrid(
    input.spot,
    input.legs,
    breakevens,
    input.spotRangePoints ?? DEFAULT_SPOT_RANGE_POINTS,
  );

  const payoffCurve: PayoffPoint[] = spotGrid.map((gridSpot) => {
    const expiryPnl = strategyExpiryPnlAtSpot(input.legs, gridSpot);

    let todayPnl: number | null = null;
    if (validIvCount > 0) {
      let sumToday = 0;
      for (const leg of analysedLegs) {
        if (leg.iv === null) {
          continue;
        }
        const theoretical = blackScholesPrice({
          spot: gridSpot,
          strike: leg.strike,
          timeToExpiry: timeToExpiryYears,
          rate: riskFreeRate,
          volatility: leg.iv,
          optionType: leg.optionType,
        });
        sumToday += leg.sign * (theoretical - leg.premium) * leg.quantity;
      }
      todayPnl = sumToday;
    }

    return { spot: gridSpot, expiryPnl, todayPnl };
  });

  return {
    spot: input.spot,
    timeToExpiryYears,
    riskFreeRate,
    legs: analysedLegs,
    netGreeks,
    maxProfit,
    maxLoss,
    breakevens,
    payoffCurve,
    hasMissingIv,
  };
}
