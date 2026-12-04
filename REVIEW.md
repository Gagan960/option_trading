# Part B – Code Review (`REVIEW.md`)

## 1. What the code is trying to do (plain English)

A trading desk receives a list of executed orders (**fills**—each fill has `id`, `symbol`, `side` `BUY`/`SELL`, `lots`, `price`, and `time`). This code tries to summarize the day's trading into:

- **Positions (`buildPositions`)**: for each option contract, how many units are currently held (positive = long, negative = short) and at what average entry price.
- **Realised P&L**: profit or loss already locked in by closing part or all of a position.
- **Unrealised P&L**: paper profit or loss on the still-open position using the latest market price (`ltp`).
- **Charges**: brokerage and STT (Securities Transaction Tax).
- **Day total (`dayPnl`)**: `realised + unrealised - charges`, rounded to whole rupees.

---

## 2. Problems found

| # | Where (code) | Why it is wrong in options terms | What the trader sees on screen |
| --- | --- | --- | --- |
| 1 | `buildPositions`: `pos.avgPrice = (pos.avgPrice + f.price) / 2` | Simple average instead of quantity-weighted average. Buying 1 lot @ 100 then 9 lots @ 200 gives `150` instead of `190`. | Wrong cost basis, so both unrealised and realised P&L are wrong. |
| 2 | `buildPositions` reducing branch: `pos.realised += (f.price - pos.avgPrice) * closing` | Only right for closing a long. Closing a short earns `avgPrice - f.price`. The sign is flipped for short positions. | A profitable short (sold @ 100, bought back @ 80) shows `-₹1,500` instead of `+₹1,500`. A losing day can look like a winning one. |
| 3 | Same reducing branch: `pos.qty += signed` with no flip handling | When a closing fill is larger than the open position, the leftover opens a new position in the opposite direction at `f.price`, but `avgPrice` keeps the old value. | Wrong entry price and wrong P&L on the flipped position. |
| 4 | `pos.qty === 0` branch averages with stale `pos.avgPrice` | When a position closes to zero and is later re-opened, `avgPrice` was never reset, so the new trade averages with the old closed trade's `avgPrice`. | Re-entered positions display a bogus average price. |
| 5 | `dayPnl`: `const turnover = f.price * f.lots` | Turnover must be `price * lots * lotSize`. Multiplying only by `lots` omits the contract multiplier (`75`). | STT charges are understated ~75×, making net P&L look artificially better. |
| 6 | `dayPnl`: `charges += turnover * STT_RATE` on every fill | For Indian options, STT is charged on the **sell-side** premium only, not on BUY fills. Also missing exchange transaction charges, SEBI fee, stamp duty (buy side), and GST. | Charges are inaccurate in both directions, making net P&L untrustworthy. |
| 7 | `const LOT_SIZE = 75` hard-coded for all symbols | Contracts like `BANKNIFTY` (explicitly in `Fill.symbol` comments) have different lot sizes, and lot sizes change over time. | Wrong quantities, P&L, and charges for every non-NIFTY symbol. |
| 8 | `unrealised += (ltp[p.symbol] - p.avgPrice) * p.qty` | If `ltp` has no entry for an open symbol (`undefined`), subtraction produces `NaN`, which contaminates `unrealised` and `total`. | Screen shows `NaN` or breaks total P&L. |
| 9 | `for (const f of fills)` uses array order; `f.time` is never parsed | Average cost and realised P&L depend on chronological order; broker fills can arrive out of order, and fills aren't filtered to "today" in IST (`+05:30`). | Different P&L on re-runs and stale prior-day fills mixed in. |
| 10 | `Fill.id` is never checked for duplicates | A re-delivered webhook/API fill is counted twice. | Doubled positions, doubled P&L, and doubled charges. |
| 11 | `charges += BROKERAGE_PER_ORDER` inside `for (const f of fills)` | Brokerage is per order, not per partial fill. One order split across multiple fills gets charged ₹20 multiple times. | Charges overstated on split fills. |
| 12 | `Math.round` on each part independently, floats for money | Rounding `realised`, `unrealised`, `charges`, and `total` separately can make displayed `realised + unrealised - charges` differ from `total` by ₹1+. | Numbers on screen do not add up cleanly. |
| 13 | Open positions always marked to `ltp[p.symbol]` | Expired options settle at intrinsic value rather than a stale LTP, and free-text `symbol` strings never parse expiry/strike/type. | Expired contracts continue showing wrong unrealised P&L. |

---

## 3. Ranking (most to least dangerous for a trader)

1. **#2 Wrong realised P&L sign for short positions** *(most dangerous)*
2. **#1 Unweighted average price**
3. **#3 Position flip not handled**
4. **#5 Charges ignore lot size**
5. **#6 STT applied to both sides & other statutory charges missing**
6. **#7 Hard-coded `LOT_SIZE = 75`**
7. **#8 `NaN` on missing LTP**
8. **#9 & #10 Unsorted fills, missing IST day filter, and no duplicate `id` check**
9. **#4, #11, #12, #13 Stale `avgPrice` after zero, brokerage per fill, rounding mismatch, expired contracts**

**Why #2 is the most dangerous:** Option sellers carry the largest downside risk. Because the reducing branch flips the sign on short positions, a losing short cover is reported as a profit and a winning cover is reported as a loss. Worse, the code compiles and outputs plausible-looking rupee figures—literally causing a trader to mistake a losing day for a winning one.

---

## 4. Unit test that would have caught the #1 mistake

```ts
import { buildPositions } from './fills';

describe('realised P&L on short positions', () => {
  it('SELL @ 100 then BUY @ 80 (1 lot of 75) must realise +1500', () => {
    const fills = [
      {
        id: '1',
        symbol: 'NIFTY 29DEC 24000 CE',
        side: 'SELL' as const,
        lots: 1,
        price: 100,
        time: '2026-12-01T09:20:15+05:30',
      },
      {
        id: '2',
        symbol: 'NIFTY 29DEC 24000 CE',
        side: 'BUY' as const,
        lots: 1,
        price: 80,
        time: '2026-12-01T09:40:00+05:30',
      },
    ];

    const pos = buildPositions(fills).get('NIFTY 29DEC 24000 CE')!;
    // Sold at 100, bought back at 80 => profit (100 - 80) * 75 = +1500
    expect(pos.qty).toBe(0);
    expect(pos.realised).toBe(1500); // buggy code returns -1500
  });
});
```

**Fix:** `pos.realised += Math.sign(pos.qty) * (f.price - pos.avgPrice) * closing;` (giving `(price - avg)` when closing a long and `(avg - price)` when closing a short).

---

## 5. AI usage for this part

I used AI (Claude) to help review `buildPositions` and `dayPnl`, verify the short-position realised P&L sign bug, and surface additional edge cases (unweighted average price, missing lot size in STT turnover, duplicate `Fill.id`, `NaN` on missing LTP, and brokerage per fill vs. per order). I then traced small concrete examples by hand—such as the `SELL @ 100 / BUY @ 80` test case above—and edited the explanations myself so I can defend every point directly.
