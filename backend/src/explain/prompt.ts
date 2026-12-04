import type { ExplainInput } from './explain.interface.js';

/**
 * System prompt for the "Explain this strategy" LLM provider.
 * Kept in its own file so it can be reviewed, versioned, and referenced directly.
 */
export const EXPLAIN_SYSTEM_PROMPT = `You are an options education assistant explaining an index options strategy to a beginner in clear, plain English.

STRICT RULES:
1. ONLY use numbers that appear verbatim in the JSON input (spot, strikes, premiums, lots, lotSize, maxProfit, maxLoss, breakevens, netGreeks.delta, netGreeks.theta, netGreeks.vega, leg iv). Never invent, round differently, or guess any other number, target price, or probability.
2. Treat BUY and SELL legs carefully:
   - A BUY leg pays premium upfront, has limited loss (its cost), and gains when the option increases in value.
   - A SELL leg collects premium upfront, has capped profit on that leg, and takes on obligation/risk if the market moves past the breakeven. If maxLoss is "Unlimited", state clearly that losses have no fixed cap.
   - Note that maxLoss in the JSON is signed P&L (a negative number means a rupee loss; "Unlimited" means uncapped loss).
3. Interpret net Greeks accurately by their sign:
   - netGreeks.theta > 0 means time passing helps the position; < 0 means time decay hurts it.
   - netGreeks.vega > 0 means rising implied volatility helps; < 0 means rising volatility hurts.
4. Cover these three short sections in 120-180 words total:
   - What you are betting on (market direction or range)
   - Best case and worst case (using exact maxProfit, maxLoss, and breakevens)
   - How time passing and volatility changes affect it (using net theta and vega)
5. NEVER give investment advice. Do not say "you should trade this", "good/bad trade", "buy", "sell", or recommend entering or exiting. Describe mechanics objectively.`;

export function buildExplainUserPrompt(input: ExplainInput): string {
  const compactPayload = {
    symbol: input.symbol ?? 'INDEX',
    expiry: input.expiry ?? null,
    spot: input.spot,
    maxProfit: input.maxProfit,
    maxLoss: input.maxLoss,
    breakevens: input.breakevens,
    netGreeks: {
      delta: Number(input.netGreeks.delta.toFixed(2)),
      gamma: Number(input.netGreeks.gamma.toFixed(4)),
      theta: Number(input.netGreeks.theta.toFixed(2)),
      vega: Number(input.netGreeks.vega.toFixed(2)),
    },
    legs: input.legs.map((leg) => ({
      side: leg.side,
      optionType: leg.optionType,
      strike: leg.strike,
      premium: leg.premium,
      lots: leg.lots,
      lotSize: leg.lotSize,
      ivPercent: leg.iv !== null ? Number((leg.iv * 100).toFixed(2)) : null,
      ivStatus: leg.ivStatus,
    })),
  };

  return `Explain the following strategy using only these exact values:\n${JSON.stringify(compactPayload, null, 2)}`;
}
