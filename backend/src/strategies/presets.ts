import { BadRequestException } from '@nestjs/common';
import { OptionSide, OptionType, StrategyType } from '@prisma/client';
import type { ChainRow } from '../chains/schemas/chain-snapshot.schema.js';

export interface PresetLeg {
  side: OptionSide;
  optionType: OptionType;
  strike: number;
  premium: number;
  lots: number;
  lotSize: number;
}

export interface StrategyPresetResult {
  name: string;
  type: StrategyType;
  underlying: string;
  expiry: string;
  lotSize: number;
  legs: PresetLeg[];
}

const PRESET_ALIAS_MAP: Record<string, StrategyType> = {
  'long-straddle': StrategyType.LONG_STRADDLE,
  long_straddle: StrategyType.LONG_STRADDLE,
  'short-straddle': StrategyType.SHORT_STRADDLE,
  short_straddle: StrategyType.SHORT_STRADDLE,
  'bull-call-spread': StrategyType.BULL_CALL_SPREAD,
  bull_call_spread: StrategyType.BULL_CALL_SPREAD,
  'bear-put-spread': StrategyType.BEAR_PUT_SPREAD,
  bear_put_spread: StrategyType.BEAR_PUT_SPREAD,
  'iron-condor': StrategyType.IRON_CONDOR,
  iron_condor: StrategyType.IRON_CONDOR,
};

const PRESET_DISPLAY_NAME: Record<StrategyType, string> = {
  [StrategyType.LONG_STRADDLE]: 'Long Straddle',
  [StrategyType.SHORT_STRADDLE]: 'Short Straddle',
  [StrategyType.BULL_CALL_SPREAD]: 'Bull Call Spread',
  [StrategyType.BEAR_PUT_SPREAD]: 'Bear Put Spread',
  [StrategyType.IRON_CONDOR]: 'Iron Condor',
  [StrategyType.CUSTOM]: 'Custom Strategy',
};

function findClosestStrikeIndex(rows: ChainRow[], spot: number): number {
  let bestIdx = 0;
  let bestDiff = Math.abs(rows[0].strike - spot);
  for (let i = 1; i < rows.length; i++) {
    const diff = Math.abs(rows[i].strike - spot);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function toLeg(
  row: ChainRow,
  side: OptionSide,
  lotSize: number,
  lots = 1,
): PresetLeg {
  return {
    side,
    optionType: row.type,
    strike: row.strike,
    premium: row.ltp,
    lots,
    lotSize,
  };
}

/**
 * Builds 1-4 pre-filled strategy legs from an uploaded option chain snapshot.
 */
export function buildPresetFromChain(
  presetKey: string,
  chain: {
    symbol: string;
    expiry: string;
    spot: number;
    lotSize: number;
    rows: ChainRow[];
  },
): StrategyPresetResult {
  const normalizedKey = presetKey.trim().toLowerCase();
  const strategyType = PRESET_ALIAS_MAP[normalizedKey];
  if (!strategyType) {
    throw new BadRequestException(
      `Unknown preset "${presetKey}". Supported presets: long-straddle, short-straddle, bull-call-spread, bear-put-spread, iron-condor.`,
    );
  }

  const calls = chain.rows
    .filter((r) => r.type === 'CALL')
    .sort((a, b) => a.strike - b.strike);
  const puts = chain.rows
    .filter((r) => r.type === 'PUT')
    .sort((a, b) => a.strike - b.strike);

  const callByStrike = new Map(calls.map((c) => [c.strike, c]));
  const putByStrike = new Map(puts.map((p) => [p.strike, p]));

  let legs: PresetLeg[] = [];

  if (
    strategyType === StrategyType.LONG_STRADDLE ||
    strategyType === StrategyType.SHORT_STRADDLE
  ) {
    const shared = calls.filter((c) => putByStrike.has(c.strike));
    if (shared.length === 0) {
      throw new BadRequestException(
        'Chain has no strike with both CE and PE rows for a straddle.',
      );
    }
    const atmCall = shared[findClosestStrikeIndex(shared, chain.spot)];
    const atmPut = putByStrike.get(atmCall.strike)!;
    const side: OptionSide =
      strategyType === StrategyType.LONG_STRADDLE ? 'BUY' : 'SELL';

    legs = [
      toLeg(atmCall, side, chain.lotSize),
      toLeg(atmPut, side, chain.lotSize),
    ];
  } else if (strategyType === StrategyType.BULL_CALL_SPREAD) {
    if (calls.length < 2) {
      throw new BadRequestException(
        'Chain must contain at least 2 CE strikes for a bull call spread.',
      );
    }
    const atmIdx = findClosestStrikeIndex(calls, chain.spot);
    const longIdx = atmIdx === calls.length - 1 ? atmIdx - 1 : atmIdx;
    const shortIdx = Math.min(calls.length - 1, longIdx + 1);

    legs = [
      toLeg(calls[longIdx], 'BUY', chain.lotSize),
      toLeg(calls[shortIdx], 'SELL', chain.lotSize),
    ];
  } else if (strategyType === StrategyType.BEAR_PUT_SPREAD) {
    if (puts.length < 2) {
      throw new BadRequestException(
        'Chain must contain at least 2 PE strikes for a bear put spread.',
      );
    }
    const atmIdx = findClosestStrikeIndex(puts, chain.spot);
    const longIdx = atmIdx === 0 ? 1 : atmIdx;
    const shortIdx = Math.max(0, longIdx - 1);

    legs = [
      toLeg(puts[longIdx], 'BUY', chain.lotSize),
      toLeg(puts[shortIdx], 'SELL', chain.lotSize),
    ];
  } else if (strategyType === StrategyType.IRON_CONDOR) {
    const otmPuts = puts.filter((p) => p.strike < chain.spot);
    const otmCalls = calls.filter((c) => c.strike > chain.spot);

    // Fallback to lowest/highest strikes if spot lies near an edge of the uploaded chain
    const putPool = otmPuts.length >= 2 ? otmPuts : puts;
    const callPool = otmCalls.length >= 2 ? otmCalls : calls;

    if (putPool.length < 2 || callPool.length < 2) {
      throw new BadRequestException(
        'Chain needs at least 2 PE strikes and 2 CE strikes to build an iron condor.',
      );
    }

    const shortPut = putPool[putPool.length - 1];
    const longPut = putPool[putPool.length - 2];
    const shortCall = callPool[0];
    const longCall = callPool[1];

    if (shortPut.strike >= shortCall.strike) {
      throw new BadRequestException(
        'Chain does not have separated OTM put and call strikes for an iron condor.',
      );
    }

    legs = [
      toLeg(longPut, 'BUY', chain.lotSize),
      toLeg(shortPut, 'SELL', chain.lotSize),
      toLeg(shortCall, 'SELL', chain.lotSize),
      toLeg(longCall, 'BUY', chain.lotSize),
    ];
  }

  void callByStrike;

  return {
    name: `${chain.symbol} ${PRESET_DISPLAY_NAME[strategyType]}`,
    type: strategyType,
    underlying: chain.symbol,
    expiry: chain.expiry,
    lotSize: chain.lotSize,
    legs,
  };
}
