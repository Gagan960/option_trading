# Part C – Written Answers (`ANSWERS.md`)

## 1. System design: live Greeks for 2,000 users

Compute Greeks **once per strike**, not per user. A Greek depends only on the option contract (spot, strike, expiry, IV, risk-free rate), so it is identical for everyone. That is about `2 underlyings × 200 strikes × 2 types = 800` options per second, which is tiny compute work. A user's position Greeks are then just `sign × lots × lotSize × cachedGreek`—a few multiplications per leg.

A market-data worker receives the tick, recomputes IV and Greeks only for the strikes that changed, and publishes them. For delivery, I would use WebSockets or Server-Sent Events with one channel per underlying, where users subscribe only to the strikes in their open strategies. The server batches updates to about once per second so browsers are not flooded.

**What to cache:** the latest chain and per-strike IV and Greeks in Redis (or in-memory), time to expiry (which changes slowly), and each strategy's leg list so it is not re-read from PostgreSQL on every tick. Payoff at expiry never changes while the legs stay the same, so cache it per strategy; only the "today" curve and net Greeks need updating live.

---

## 2. Problem solving: delta differs from the broker by about 20%

Delta depends on every pricing input, so I would check them systematically:

- **Spot:** the broker may use the futures price or a live tick, while OptionLens uses the uploaded snapshot spot.
- **Time to expiry:** calendar days (`/ 365`) versus trading days (`/ 252`), or a different expiry cutoff time.
- **Interest rate and dividends:** OptionLens uses `6.5%` and no dividends; the broker may use a different rate or dividend yield.
- **IV source:** OptionLens solves IV from each leg's LTP; the broker may use mid price (`(bid + ask) / 2`) or a smoothed volatility surface.
- **Stale or wide-spread LTP** on illiquid outer wings.
- **Quantity and signs:** lot size, number of lots, or a sold leg with a flipped sign.
- **Wrong contract:** different expiry date or strikes selected by mistake.

To isolate the cause, I would compare **leg by leg** (single-leg delta) instead of the net iron condor, because the first leg that disagrees points straight to the mismatched input. Then I would plug the broker's spot, IV, and time to expiry into our pricer and vary one input at a time until the numbers match.

---

## 3. Prompt engineering

The exact system prompt (from `backend/src/explain/prompt.ts`):

```text
You are an options education assistant explaining an index options strategy to a beginner in clear, plain English.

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
5. NEVER give investment advice. Do not say "you should trade this", "good/bad trade", "buy", "sell", or recommend entering or exiting. Describe mechanics objectively.
```

**How it prevents failures:** the model receives only a compact JSON summary computed by the engine, and Rule 1 forbids inventing or altering numbers. Rule 2 defines `BUY` vs. `SELL` mechanics and the signed `maxLoss` convention so sold legs are not described like long options. Rule 3 binds `theta`/`vega` signs to plain English, Rule 5 bans trade recommendations, and `LlmExplainService` uses `temperature: 0.2`.

**Note on testing & prompt fix:** In local/Docker runs without an external LLM API key, `EXPLAIN_PROVIDER=mock` uses `MockExplainService`, so no live third-party LLM completion was generated here. During a line-by-line review of `backend/src/explain/prompt.ts`, I also caught a prompt defect where Rule 4 instructed `"Cover these four short sections"` while listing only three bullets, and fixed it to `"three"`.

---

## 4. Research: the volatility smile / skew

Black–Scholes assumes a single constant volatility across all strikes. In real index options markets, plotting the implied volatility backed out of market option prices against strike produces a curve rather than a flat line: a **"smile"**, or for equity indices usually a **"skew"** where lower-strike puts carry higher IV than ATM or upside calls. Traders pay extra for downside crash protection, and real market drops happen more abruptly than a normal distribution assumes.

Using one flat IV for all strikes therefore misprices wings (underpricing OTM puts and distorting OTM calls) and skews Greeks, because Delta, Gamma, and Vega all depend on the IV plugged into Black–Scholes—an OTM put given too low an IV gets understated Delta and Vega.

OptionLens avoids most of this by solving IV **per leg** from each leg's own LTP and using that leg's IV for its Greeks and "today" curve. Its limitation is holding each leg's IV fixed as spot moves along the "today" curve (and excluding legs with invalid IV); a fuller model would fit and interpolate the smile across strikes.

**Sources:**
- [Investopedia — Volatility Smile](https://www.investopedia.com/terms/v/volatilitysmile.asp)
- [Wikipedia — Volatility Smile](https://en.wikipedia.org/wiki/Volatility_smile)

---

## 5. Explaining to a non-expert

Selling options is like running an insurance company. Most weeks nothing bad happens and you keep a small payment, so it feels safe. But you are promising to cover a big disaster, and the promise has no ceiling. If the market jumps or crashes sharply in one week, that single bad week can wipe out many months of small wins, and you can owe far more than you put in. Winning 80% of the time does not help if the other 20% costs five times more than a normal week earns. People who feel safe also tend to bet bigger over time, which makes the rare bad week even worse. Before doing this, always ask: what is the most I could lose in the worst week, and can I afford it?
