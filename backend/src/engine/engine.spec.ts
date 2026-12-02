import {
  analyseStrategy,
  blackScholesGreeks,
  blackScholesPrice,
  computeExactPayoffSummary,
  EngineLegInput,
  EngineValidationError,
  normCdf,
  scaleGreeks,
  solveImpliedVolatility,
  yearsToExpiry,
} from './index.js';

describe('Pricing & Payoff Engine', () => {
  describe('yearsToExpiry (IST 15:30 boundary)', () => {
    it('computes exact calendar days / 365 to 15:30 IST regardless of UTC input', () => {
      // Expiry: 2026-12-10 15:30:00+05:30 === 2026-12-10T10:00:00.000Z
      // Snapshot: 2026-12-03 15:30:00+05:30 === 7 full calendar days before expiry
      const t = yearsToExpiry('2026-12-10', '2026-12-03T15:30:00+05:30');
      expect(t).toBeCloseTo(7 / 365, 12);

      // Same instant expressed in UTC (10:00Z)
      const tUtc = yearsToExpiry('2026-12-10', '2026-12-03T10:00:00.000Z');
      expect(tUtc).toBeCloseTo(7 / 365, 12);
    });

    it('rejects snapshot at or after expiry (T <= 0)', () => {
      // Exactly 15:30 IST on expiry day (10:00Z) -> T = 0
      expect(() =>
        yearsToExpiry('2026-12-10', '2026-12-10T10:00:00.000Z'),
      ).toThrow(EngineValidationError);

      // 1 minute past expiry -> T < 0
      expect(() =>
        yearsToExpiry('2026-12-10', '2026-12-10T15:31:00+05:30'),
      ).toThrow(EngineValidationError);
    });

    it('rejects impossible calendar dates', () => {
      expect(() => yearsToExpiry('2026-02-30', '2026-02-01T10:00:00Z')).toThrow(
        EngineValidationError,
      );
    });
  });

  describe('normCdf & Put-Call Parity', () => {
    it('matches standard normal reference values and symmetry', () => {
      expect(normCdf(0)).toBe(0.5);
      expect(normCdf(1)).toBeCloseTo(0.8413447460685429, 12);
      expect(normCdf(-1)).toBeCloseTo(0.15865525393145707, 12);
      expect(normCdf(1.959963984540054)).toBeCloseTo(0.975, 12);
      expect(normCdf(2.5) + normCdf(-2.5)).toBeCloseTo(1, 14);
    });

    it('satisfies put-call parity C - P = S - K * exp(-rT) across parameter sets', () => {
      const cases = [
        {
          spot: 24000,
          strike: 24000,
          timeToExpiry: 7 / 365,
          rate: 0.065,
          volatility: 0.16,
        },
        {
          spot: 24150,
          strike: 23800,
          timeToExpiry: 30 / 365,
          rate: 0.065,
          volatility: 0.25,
        },
        {
          spot: 23500,
          strike: 24500,
          timeToExpiry: 90 / 365,
          rate: 0.05,
          volatility: 0.35,
        },
        {
          spot: 100,
          strike: 105,
          timeToExpiry: 0.5,
          rate: 0.08,
          volatility: 0.2,
        },
      ];

      for (const c of cases) {
        const call = blackScholesPrice({ ...c, optionType: 'CALL' });
        const put = blackScholesPrice({ ...c, optionType: 'PUT' });
        const rhs = c.spot - c.strike * Math.exp(-c.rate * c.timeToExpiry);
        expect(call - put).toBeCloseTo(rhs, 10);
      }
    });
  });

  describe('solveImpliedVolatility', () => {
    it('recovers a known volatility (sigma = 0.20 and 0.45) for calls and puts', () => {
      const spot = 24000;
      const strike = 24200;
      const timeToExpiry = 14 / 365;
      const rate = 0.065;

      for (const sigma of [0.2, 0.45]) {
        const callPrice = blackScholesPrice({
          spot,
          strike,
          timeToExpiry,
          rate,
          volatility: sigma,
          optionType: 'CALL',
        });
        const callIv = solveImpliedVolatility({
          marketPrice: callPrice,
          spot,
          strike,
          timeToExpiry,
          rate,
          optionType: 'CALL',
        });
        expect(callIv.ok).toBe(true);
        if (callIv.ok) {
          expect(callIv.iv).toBeCloseTo(sigma, 6);
        }

        const putPrice = blackScholesPrice({
          spot,
          strike,
          timeToExpiry,
          rate,
          volatility: sigma,
          optionType: 'PUT',
        });
        const putIv = solveImpliedVolatility({
          marketPrice: putPrice,
          spot,
          strike,
          timeToExpiry,
          rate,
          optionType: 'PUT',
        });
        expect(putIv.ok).toBe(true);
        if (putIv.ok) {
          expect(putIv.iv).toBeCloseTo(sigma, 6);
        }
      }
    });

    it('marks below-intrinsic quotes without throwing', () => {
      // Deep ITM call: S = 24500, K = 24000 -> discounted intrinsic > 500
      const res = solveImpliedVolatility({
        marketPrice: 400,
        spot: 24500,
        strike: 24000,
        timeToExpiry: 14 / 365,
        rate: 0.065,
        optionType: 'CALL',
      });
      expect(res).toEqual({ ok: false, reason: 'BELOW_INTRINSIC' });
    });

    it('marks above-upper-bound quotes without throwing', () => {
      const res = solveImpliedVolatility({
        marketPrice: 25000,
        spot: 24000,
        strike: 24000,
        timeToExpiry: 14 / 365,
        rate: 0.065,
        optionType: 'CALL',
      });
      expect(res).toEqual({ ok: false, reason: 'ABOVE_UPPER_BOUND' });
    });
  });

  describe('Greeks signs & scaling', () => {
    it('flips all Greek signs for SELL legs and scales by lots * lotSize', () => {
      const perUnit = blackScholesGreeks({
        spot: 24000,
        strike: 24000,
        timeToExpiry: 14 / 365,
        rate: 0.065,
        volatility: 0.18,
        optionType: 'CALL',
      });

      expect(perUnit.delta).toBeGreaterThan(0.5);
      expect(perUnit.gamma).toBeGreaterThan(0);
      expect(perUnit.vega).toBeGreaterThan(0);
      expect(perUnit.theta).toBeLessThan(0);

      const longPos = scaleGreeks(perUnit, 'BUY', 2, 75);
      const shortPos = scaleGreeks(perUnit, 'SELL', 2, 75);

      expect(longPos.delta).toBeCloseTo(perUnit.delta * 150, 10);
      expect(shortPos.delta).toBeCloseTo(-perUnit.delta * 150, 10);
      expect(shortPos.gamma).toBeCloseTo(-perUnit.gamma * 150, 10);
      expect(shortPos.theta).toBeGreaterThan(0); // Time decay benefits short call
      expect(shortPos.vega).toBeCloseTo(-perUnit.vega * 150, 10);
    });
  });

  describe('Exact expiry payoff (hand-worked cases)', () => {
    it('Iron Condor: exact max profit, max loss, and both breakevens', () => {
      // Hand calculation (1 lot, lotSize = 75):
      //   BUY  23600 PE @ 40
      //   SELL 23800 PE @ 90
      //   SELL 24200 CE @ 85
      //   BUY  24400 CE @ 35
      // Net credit = (90 - 40) + (85 - 35) = 50 + 50 = 100 per unit
      // Max profit (between 23800 and 24200) = 100 * 75 = +7500
      // Wing width = 200; Max loss (<= 23600 or >= 24400) = -(200 - 100) * 75 = -7500
      // Lower breakeven = 23800 - 100 = 23700
      // Upper breakeven = 24200 + 100 = 24300
      const legs: EngineLegInput[] = [
        {
          side: 'BUY',
          optionType: 'PUT',
          strike: 23600,
          premium: 40,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'PUT',
          strike: 23800,
          premium: 90,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24200,
          premium: 85,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24400,
          premium: 35,
          lots: 1,
          lotSize: 75,
        },
      ];

      const summary = computeExactPayoffSummary(legs);
      expect(summary.maxProfit).toBe(7500);
      expect(summary.maxLoss).toBe(-7500);
      expect(summary.breakevens).toEqual([23700, 24300]);
    });

    it('Short Straddle: shows "Unlimited" max loss and exact breakevens', () => {
      // Hand calculation (1 lot, lotSize = 75):
      //   SELL 24000 CE @ 150
      //   SELL 24000 PE @ 120
      // Net credit = 270 per unit -> Max profit at S = 24000 is 270 * 75 = 20250
      // Right-tail slope beyond 24000 is -75 -> Max loss is 'Unlimited'
      // Breakevens = 24000 - 270 = 23730 and 24000 + 270 = 24270
      const legs: EngineLegInput[] = [
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24000,
          premium: 150,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'PUT',
          strike: 24000,
          premium: 120,
          lots: 1,
          lotSize: 75,
        },
      ];

      const summary = computeExactPayoffSummary(legs);
      expect(summary.maxProfit).toBe(20250);
      expect(summary.maxLoss).toBe('Unlimited');
      expect(summary.breakevens).toEqual([23730, 24270]);
    });

    it('Bull Call Spread (README hand-worked example): exact debit, max profit, max loss, breakeven', () => {
      // Hand calculation (1 lot, lotSize = 75):
      //   BUY  24000 CE @ 200
      //   SELL 24200 CE @ 100
      // Net debit = (200 - 100) * 75 = 7500 -> Max loss = -7500
      // Max profit = (24200 - 24000 - 100) * 75 = 7500
      // Breakeven = 24000 + 100 = 24100
      const legs: EngineLegInput[] = [
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24000,
          premium: 200,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24200,
          premium: 100,
          lots: 1,
          lotSize: 75,
        },
      ];

      const summary = computeExactPayoffSummary(legs);
      expect(summary.maxProfit).toBe(7500);
      expect(summary.maxLoss).toBe(-7500);
      expect(summary.breakevens).toEqual([24100]);
    });

    it('Long Call: shows "Unlimited" max profit', () => {
      // BUY 24000 CE @ 150, 1 lot * 75 -> Max loss = -11250, Breakeven = 24150
      const legs: EngineLegInput[] = [
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24000,
          premium: 150,
          lots: 1,
          lotSize: 75,
        },
      ];

      const summary = computeExactPayoffSummary(legs);
      expect(summary.maxProfit).toBe('Unlimited');
      expect(summary.maxLoss).toBe(-11250);
      expect(summary.breakevens).toEqual([24150]);
    });
  });

  describe('analyseStrategy end-to-end', () => {
    it('computes IV, net Greeks, exact payoff, and today curve (near 0 at current spot)', () => {
      const result = analyseStrategy({
        spot: 24050,
        expiryDate: '2026-12-17',
        snapshotTime: '2026-12-03T15:30:00+05:30',
        riskFreeRate: 0.065,
        legs: [
          {
            side: 'BUY',
            optionType: 'CALL',
            strike: 24000,
            premium: 220,
            lots: 1,
            lotSize: 75,
          },
          {
            side: 'SELL',
            optionType: 'CALL',
            strike: 24200,
            premium: 115,
            lots: 1,
            lotSize: 75,
          },
        ],
      });

      expect(result.hasMissingIv).toBe(false);
      expect(result.timeToExpiryYears).toBeCloseTo(14 / 365, 12);
      expect(result.maxProfit).toBe(7125); // (200 - 105) * 75
      expect(result.maxLoss).toBe(-7875); // -105 * 75
      expect(result.breakevens).toEqual([24105]);
      expect(
        result.legs.every((l) => l.ivStatus === 'OK' && l.iv !== null),
      ).toBe(true);

      // At current spot, BS(solved IV) == entry premium, so theoretical today P&L ~ 0
      const atSpotPoint = result.payoffCurve.find((p) => p.spot === 24050);
      expect(atSpotPoint).toBeDefined();
      expect(atSpotPoint?.todayPnl).not.toBeNull();
      expect(atSpotPoint?.todayPnl ?? 999).toBeCloseTo(0, 2);
    });

    it('flags invalid-IV legs without crashing and still produces exact expiry payoff', () => {
      const result = analyseStrategy({
        spot: 24500,
        expiryDate: '2026-12-17',
        snapshotTime: '2026-12-03T15:30:00+05:30',
        legs: [
          // Deep ITM call priced below intrinsic (400 < ~560)
          {
            side: 'BUY',
            optionType: 'CALL',
            strike: 24000,
            premium: 400,
            lots: 1,
            lotSize: 75,
          },
          {
            side: 'SELL',
            optionType: 'CALL',
            strike: 24600,
            premium: 150,
            lots: 1,
            lotSize: 75,
          },
        ],
      });

      expect(result.hasMissingIv).toBe(true);
      expect(result.legs[0].ivStatus).toBe('BELOW_INTRINSIC');
      expect(result.legs[0].iv).toBeNull();
      expect(result.legs[0].greeks).toBeNull();
      expect(result.legs[1].ivStatus).toBe('OK');
      expect(result.legs[1].greeks).not.toBeNull();
      // Expiry payoff is unaffected by IV failure: (600 - 250) * 75 = 26250, loss = -250 * 75 = -18750
      expect(result.maxProfit).toBe(26250);
      expect(result.maxLoss).toBe(-18750);
      expect(result.breakevens).toEqual([24250]);
    });
  });
});
