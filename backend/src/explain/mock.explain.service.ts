import { Injectable } from '@nestjs/common';
import type { PayoffLimit } from '../engine/index.js';
import type { ExplainInput, ExplainService } from './explain.interface.js';

function formatLimit(limit: PayoffLimit): string {
  if (limit === 'Unlimited') {
    return 'Unlimited';
  }
  const rounded = Math.round(limit * 100) / 100;
  return rounded < 0 ? `-₹${Math.abs(rounded)}` : `₹${rounded}`;
}

function describeDirectionalBet(input: ExplainInput): string {
  const { netGreeks, legs, breakevens } = input;
  const hasSell = legs.some((l) => l.side === 'SELL');
  const hasBuy = legs.some((l) => l.side === 'BUY');

  if (Math.abs(netGreeks.delta) < 10) {
    if (hasSell && breakevens.length >= 2) {
      return `This position is roughly market-neutral (net delta ${netGreeks.delta.toFixed(2)}) and benefits if ${input.symbol ?? 'the index'} stays between the breakevens (${breakevens.map((b) => b.toFixed(2)).join(' and ')}) until expiry.`;
    }
    if (hasBuy && !hasSell && breakevens.length >= 2) {
      return `This position has low directional bias (net delta ${netGreeks.delta.toFixed(2)}) and benefits from a large price move outside ${breakevens.map((b) => b.toFixed(2)).join(' and ')}.`;
    }
    return `This position has near-neutral directional exposure (net delta ${netGreeks.delta.toFixed(2)}) around spot ${input.spot}.`;
  }

  if (netGreeks.delta > 0) {
    return `This position has positive directional exposure (net delta ${netGreeks.delta.toFixed(2)}), so it benefits when ${input.symbol ?? 'the index'} moves upward above spot ${input.spot}.`;
  }

  return `This position has negative directional exposure (net delta ${netGreeks.delta.toFixed(2)}), so it benefits when ${input.symbol ?? 'the index'} moves downward below spot ${input.spot}.`;
}

@Injectable()
export class MockExplainService implements ExplainService {
  readonly providerName = 'mock' as const;

  explain(input: ExplainInput): Promise<string> {
    const legSummary = input.legs
      .map(
        (l) =>
          `${l.side} ${l.lots}x ${l.strike} ${l.optionType === 'CALL' ? 'CE' : 'PE'} @ ₹${l.premium}`,
      )
      .join(', ');

    const soldLegs = input.legs.filter((l) => l.side === 'SELL');
    const soldNote =
      soldLegs.length > 0
        ? `Because you have ${soldLegs.length} sold leg(s), you collect premium upfront, which caps profit on those legs and creates obligation if the market moves sharply against them.`
        : `All legs are bought options, so you paid premium upfront and cannot lose more than your net cost.`;

    const breakevenText =
      input.breakevens.length > 0
        ? input.breakevens.map((b) => b.toFixed(2)).join(', ')
        : 'none';

    const worstCaseText =
      input.maxLoss === 'Unlimited'
        ? 'Worst case is Unlimited loss if the index keeps moving away from your short strike(s).'
        : `Worst case P&L at expiry is ${formatLimit(input.maxLoss)}.`;

    const bestCaseText =
      input.maxProfit === 'Unlimited'
        ? 'Best case profit is Unlimited.'
        : `Best case P&L at expiry is ${formatLimit(input.maxProfit)}.`;

    const thetaAbs = Math.abs(input.netGreeks.theta).toFixed(2);
    const thetaText =
      input.netGreeks.theta >= 0
        ? `Time passing works in your favor: net theta is +₹${thetaAbs}/day, adding value as expiry approaches if spot stays steady.`
        : `Time passing works against you: net theta is -₹${thetaAbs}/day, eroding option value each calendar day.`;

    const vegaAbs = Math.abs(input.netGreeks.vega).toFixed(2);
    const vegaText =
      input.netGreeks.vega >= 0
        ? `Higher volatility helps: net vega is +₹${vegaAbs} per 1% IV rise.`
        : `Lower volatility helps (rising volatility hurts): net vega is -₹${vegaAbs} per 1% IV rise.`;

    const explanation = [
      `Position (${legSummary}) at spot ${input.spot}:`,
      `• What you are betting on: ${describeDirectionalBet(input)} ${soldNote}`,
      `• Best & worst case: ${bestCaseText} ${worstCaseText} Breakeven(s): ${breakevenText}.`,
      `• Time & volatility: ${thetaText} ${vegaText}`,
      `Note: This is an automated educational summary of the provided numbers, not investment advice.`,
    ].join('\n');

    return Promise.resolve(explanation);
  }
}
