# OptionLens – Handoff for the next agent (Antigravity)

Project folder: `C:\Users\Hp\Desktop\option assigment`
Assignment: "Full Stack Developer – Round 1" (Part A build, Part B code review, Part C written answers).
Snapshot date of this handoff: 2026-12-02. Check the exact assignment deadline with the candidate (72h from receiving it).

> NOTE: The shared ChatGPT conversation ("Explain Assignment") could not be read, because the page is JavaScript-rendered. Everything below comes from inspecting the actual files on disk. If the ChatGPT chat contained design decisions (naming, API shapes, etc.) that are not visible in the code, ask the candidate to paste them.

---

## 0. Rules that drive every decision

- The candidate must be able to explain every function line by line. Keep code simple, readable and commented where the math is non-obvious.
- Whole project must be **strict TypeScript**; `docker compose up` must start everything with no other manual steps.
- Engine = **pure TypeScript module** (no DB, no HTTP, no Nest imports).
- Honest scope cuts beat hidden gaps. Anything not built goes into README "Known limitations" with how it would be built.
- Never commit real keys. Provide `.env.example`.

---

## 1. What is DONE (verified from files)

### Backend (`/backend`, NestJS, ESM)
- NestJS app scaffolded; `src/main.ts` enables CORS for `http://localhost:3000`, listens on port **4000** (hard-coded).
- `ConfigModule.forRoot({ isGlobal: true })` set up.
- **MongoDB** wired through `MongooseModule.forRootAsync` using `MONGO_URI` (connection only; **no schemas yet**).
- **PostgreSQL via Prisma 6** wired: `PrismaModule` + `PrismaService` (connects on init).
- Prisma schema written and **first migration applied** (`20261201163449_init`):
  - `User` (id uuid, name, email unique, passwordHash, timestamps)
  - `Strategy` (name, type enum, underlying default NIFTY, expiry?, userId FK cascade)
  - `StrategyLeg` (strategyId FK cascade, side BUY/SELL, optionType CALL/PUT, strike Decimal(12,2), premium Decimal(12,2), lots Int, lotSize Int)
  - Enums: `StrategyType` (BULL_CALL_SPREAD, BEAR_PUT_SPREAD, LONG_STRADDLE, SHORT_STRADDLE, IRON_CONDOR, CUSTOM), `OptionSide`, `OptionType`.
- Tooling present: Vitest (unit + e2e configs), oxlint, Prettier, `strict: true` in tsconfig.
- `.env` exists and is git-ignored (contents not inspected).
- NestJS agent skill docs are in `.claude/skills` and `.agents/skills` (useful reference).

### Frontend (`/frontend`, Next.js 16 App Router + Tailwind 4)
- Fresh `create-next-app` scaffold only. `page.tsx` is still the default Next.js welcome page. No chart library installed.

### Infra
- `docker-compose.yml` has only **postgres:16** and **mongo:7** with volumes (dev credentials `optionlens / optionlens_dev`).

---

## 2. What is NOT done (everything else)

Effectively the **entire product logic** is missing. Only DB plumbing exists.

| Area | Status |
|---|---|
| Auth (signup/login, JWT, bcrypt, guard) | Not started |
| DTO validation, global exception filter | Not started |
| CSV chain upload + row validation | Not started |
| Mongo schemas (chain snapshot, result snapshot) | Not started |
| Pricing/payoff engine | Not started |
| Engine unit tests | Not started (only sample `app.controller.spec.ts`) |
| Strategy CRUD + presets | Not started |
| Explain service (LLM + mock) | Not started |
| All frontend pages | Not started |
| Dockerfiles + `api`/`web` services in compose | Not started |
| `.env.example`, sample CSV, demo user seed | Not started |
| README, REVIEW.md, ANSWERS.md, AI_USAGE.md | Not started |
| Deployment, screen recording, git repo + commit history | Not started (no `.git` seen in listing; confirm) |

---

## 3. Problems in the current setup to fix early

1. **Test runner mismatch**: assignment says "Jest tests"; project uses **Vitest**. Either switch to Jest (safest) or document the choice in README. Candidate must pick; recommend Jest to match the spec literally. Must run with one command (`npm test`).
2. **Lint mismatch**: assignment requires **ESLint + Prettier**; project uses **oxlint**. Add ESLint (typescript-eslint, strict) and keep Prettier.
3. **`@nestjs/observe` / `ObserveModule`** in `app.module.ts` uses placeholder keys (`YOUR_APP_KEY`). It is irrelevant to the assignment and a risk in Docker. Remove it (and the `createObserveModule` export) unless the candidate wants it.
4. Port and CORS origin hard-coded in `main.ts`; move to config (`PORT`, `WEB_ORIGIN`).
5. `StrategyLeg` stores only `premium`; also store the leg's `expiry`-independent fields needed to recompute: keep as is, but consider adding `iv` is NOT stored (computed). OK to leave. Strategy `expiry` is nullable; make the engine input explicit instead (see §5).
6. The schema uses `CALL/PUT`; the CSV uses `CE/PE`. Map explicitly in one place (CSV parser).
7. No global `ValidationPipe`. Add `class-validator` + `class-transformer` (or Zod via Standard Schema as the Nest agent doc suggests).
8. Docker compose lacks `api` and `web` services, Dockerfiles, healthchecks, and automatic `prisma migrate deploy` on API start.

---

## 4. Target architecture

```
repo/
  docker-compose.yml        # web, api, postgres, mongo
  .env.example
  README.md  REVIEW.md  ANSWERS.md  AI_USAGE.md
  samples/nifty_chain.csv
  backend/
    Dockerfile
    prisma/ (schema, migrations, seed.ts)
    src/
      engine/               # PURE TS - no imports from nest/prisma/mongoose
        types.ts
        time.ts             # yearsToExpiry()
        blackScholes.ts     # price, greeks, normCdf/normPdf
        iv.ts               # solver
        payoff.ts           # exact payoff, breakevens, max P/L
        strategy.ts         # analyse(): glue -> full result
        *.spec.ts
      auth/                 # signup, login, JwtStrategy/guard, DTOs
      chains/               # CSV parse/validate + Mongoose schema + controller
      strategies/           # Prisma CRUD, presets
      analysis/             # calls engine, stores result snapshot in Mongo
      explain/              # ExplainService interface, llm.provider, mock.provider, prompt.ts
      common/               # AllExceptionsFilter, config
  frontend/
    Dockerfile
    src/app/ (login, signup, upload, builder, results)
    src/lib/api.ts
```

Key choices to document in README: engine purity, Postgres for relational data (users/strategies/legs), Mongo for snapshots (chains/results), float64 in engine with rounding only at presentation boundary, Decimal in DB.

---

## 5. Engine specification (exact rules from the assignment)

### 5.1 Time to expiry
`T = (expiry 15:30 IST − snapshotTime) in ms / (365 × 86,400,000)`
- Expiry instant = `${expiryDate}T15:30:00+05:30` (explicit offset; never rely on server timezone).
- If `T <= 0` → reject snapshot (HTTP 400 with clear message).
- Store timestamps in UTC; convert at the edges. Document this in README ("time zones").

### 5.2 Black–Scholes (no dividends, r from config, default 0.065)
```
d1 = [ln(S/K) + (r + σ²/2)T] / (σ√T),   d2 = d1 − σ√T
Call = S·N(d1) − K·e^(−rT)·N(d2)
Put  = K·e^(−rT)·N(−d2) − S·N(−d1)
```
Implement `normCdf` with a high-accuracy approximation (e.g. Abramowitz–Stegun 7.1.26 is ~1e-7; prefer a W. J. Cody / erf-based one for ~1e-15 if put–call parity test uses tight tolerance).

### 5.3 Implied volatility (per leg, from LTP)
- Bisection (simple, robust, easy to explain) on σ ∈ [1e-4, 5], tolerance ~1e-8, max ~200 iterations. (Newton–Raphson optional with bisection fallback.)
- Return a discriminated result, **never throw**:
  `{ ok: true, iv } | { ok: false, reason: 'BELOW_INTRINSIC' | 'ABOVE_UPPER_BOUND' | 'NO_CONVERGENCE' }`
- Bounds: call lower bound `max(S − K·e^(−rT), 0)`, upper `S`; put lower `max(K·e^(−rT) − S, 0)`, upper `K·e^(−rT)`. If LTP outside → mark leg.
- A leg with no IV is flagged in the output (`ivStatus`), excluded from Greeks and from the "today" curve (or priced at intrinsic) – decide and document. Expiry payoff still works because it only needs strikes and premiums.

### 5.4 Greeks (per unit, then scaled)
```
Delta: call N(d1), put N(d1) − 1
Gamma: φ(d1) / (S σ √T)
Vega : S φ(d1) √T / 100            (per 1 IV point)
Theta: call [−S φ(d1) σ / (2√T) − r K e^(−rT) N(d2)] / 365
       put  [−S φ(d1) σ / (2√T) + r K e^(−rT) N(−d2)] / 365   (per calendar day)
```
Position Greeks = per-unit Greek × `sign × lots × lotSize` where `sign = +1 BUY, −1 SELL`. Net Greeks = sum over legs.

### 5.5 Expiry payoff (exact, not sampled)
Per leg at spot `S`: `intrinsic = max(S−K,0)` (call) or `max(K−S,0)` (put); `P&L = sign × (intrinsic − premium) × lots × lotSize`.
- Payoff is piecewise linear with kinks only at strikes. Evaluate total payoff at breakpoints `[0, ...sortedUniqueStrikes]` and use the **slope beyond the highest strike** to decide the right tail:
  - slope = Σ over CALL legs of `sign × qty` (puts are 0 beyond the top strike).
  - slope > 0 → max profit **"Unlimited"**; slope < 0 → max loss **"Unlimited"**; slope = 0 → flat.
- Max profit / max loss = max/min of payoff over breakpoints (plus tail rule above). Remember the left tail at S = 0 is finite.
- Breakevens: for each consecutive pair of breakpoints, if payoff changes sign, solve linear interpolation exactly; handle an exact zero at a breakpoint (avoid duplicates); handle the right tail (zero crossing beyond the last strike using slope); handle flat zero segments (report as no single breakeven / document).
- For the chart, generate a sampled series (e.g. strikes ± 10–15%) **but the numbers shown (max P/L, breakevens) come from the exact method**.

### 5.6 "P&L today" curve
Theoretical strategy value now = Σ `sign × BS(S, K, T, r, ivLeg) × qty` minus entry cost (Σ `sign × premium × qty`), across a spot range, drawn next to the expiry payoff. Legs without IV are handled per §5.3.

### 5.7 Required unit tests (compute expected values by hand, put the working in comments)
1. **Iron condor**: max profit, max loss, both breakevens.
2. **Short straddle**: max loss is `"Unlimited"`.
3. **IV solver** recovers a known σ (price with σ=0.2, solve, expect ≈0.2); also a below-intrinsic case returns `ok:false`.
4. **Put–call parity**: `C − P = S − K·e^(−rT)` across several (S, K, T, σ).
Plus recommended: bull call spread hand-example, time-to-expiry (incl. rejection at/after expiry), Greeks sign for sold legs.

### 5.8 Hand-worked example to put in README ("How the engine works")
Bull call spread, 1 lot, lot size 75: BUY 24000 CE @ 200, SELL 24200 CE @ 100.
- Net premium = (200 − 100) = 100 per unit debit → 100 × 75 = **₹7,500** paid.
- Max profit = (24200 − 24000) − 100 = 100 per unit → **₹7,500**.
- Max loss = net debit = **₹7,500**.
- Breakeven = 24000 + 100 = **24,100**.
(Use real numbers from the sample CSV when it exists, and make sure the app reproduces them.)

---

## 6. API design (suggested)

| Method | Route | Notes |
|---|---|---|
| POST | `/auth/signup` | name, email, password → hashed (bcrypt/argon2) |
| POST | `/auth/login` | returns JWT |
| GET | `/auth/me` | guarded |
| POST | `/chains` (multipart) | CSV file + `spot`, `lotSize`, `snapshotTime`; validates rows; stores in Mongo |
| GET | `/chains`, `/chains/:id` | user's snapshots |
| GET | `/strategies`, `POST /strategies`, `GET/PUT/DELETE /strategies/:id` | Prisma; 1–4 legs enforced by DTO |
| GET | `/strategies/presets/:name?chainId=` | long straddle, bull call spread, iron condor, pre-filled from chain |
| POST | `/analysis` | body: chainId + legs → engine result, stored as Mongo result snapshot |
| POST | `/explain` | body: legs + results → text via ExplainService |

**CSV validation (must show which row failed):** columns `symbol,expiry,strike,type,ltp,bid,ask,oi`; reject `bid > ask`, negative prices, duplicate `strike+type`, bad type (not CE/PE), bad number/date. Return `[{ row, field, message }]`.

**Global error filter:** uniform JSON `{ statusCode, message, errors?, path, timestamp }`.

### Mongo schemas
- `ChainSnapshot`: `userId, symbol, expiry, spot, lotSize, snapshotTime, rows[{strike,type,ltp,bid,ask,oi}], createdAt`
- `ResultSnapshot`: `userId, chainSnapshotId, strategyId?, legs, engineInput (spot, T, r), results (payoff, breakevens, maxProfit, maxLoss, greeks, legIVs), createdAt`

### Explain service
- `interface ExplainService { explain(input): Promise<string> }`, with `LlmExplainService` and `MockExplainService`, chosen by env `EXPLAIN_PROVIDER=mock|llm` (default `mock`; fall back to mock if no API key).
- Prompt in its own file (`explain/prompt.ts`). Requirements: only use provided numbers, explain direction for SOLD legs correctly, beginner tone, cover bet / worst case / time and volatility effect, **no investment advice**. Candidate must paste this exact prompt into ANSWERS.md Q3 along with one bad output and the fix, so save a real bad output when testing.

---

## 7. Frontend plan (Next.js App Router)

Read `frontend/node_modules/next/dist/docs/` first (see `frontend/AGENTS.md`: this Next version has breaking changes).
Pages: `/login`, `/signup`, `/upload` (form + CSV + row-error display), `/builder` (1–4 legs, presets, save), `/results` (payoff chart expiry + today, legs table with IV + Greeks + IV status, net Greeks, max profit, max loss, breakevens, "Explain this strategy" button).
Needs: loading and error states everywhere, token storage + auth redirect, chart library (e.g. Recharts or Chart.js) and "Unlimited" rendering.
Pick **at most one** nice-to-have (recommended: IV/days slider that updates the today curve, because the engine is client-callable only if exposed; otherwise call API with debounce – or probability of profit).

---

## 8. Part B – REVIEW.md head start (verified analysis of the supplied code)

Mistakes found in `buildPositions` / `dayPnl`:

1. **Average price is a simple average**, `(avg + price)/2`, not quantity-weighted → wrong cost basis, wrong realised/unrealised P&L. Correct: `(avg·|qty| + price·|added|) / (|qty| + |added|)`.
2. **Realised P&L sign is wrong for short positions**: `(price − avg) × closing` is right only for longs. Closing a short should be `(avg − price) × closing`. A profitable short covered at a lower price shows as a loss.
3. **Position flip not handled**: when a fill is larger than the open position, the leftover opens a position in the opposite direction at the fill price, but `avgPrice` keeps the old value.
4. **Stale `avgPrice` when a position returns to zero**: next fill averages with the old price instead of resetting.
5. **Charges turnover omits lot size**: `price × lots` should be `price × lots × LOT_SIZE` → STT understated ~75x.
6. **STT is charged on BUY and SELL**; for options STT applies on the **sell-side premium** only. Also missing exchange transaction charges, SEBI fee, stamp duty (buy side) and GST on brokerage/fees.
7. **Hard-coded `LOT_SIZE = 75`** for every symbol (BANKNIFTY and others differ; lot sizes also change over time) → wrong quantities and P&L for non-NIFTY symbols. Lot size should come from contract data per symbol.
8. **Missing LTP → `NaN`**: `ltp[p.symbol]` undefined gives `NaN` unrealised, which propagates to `total`.
9. **Fills not sorted by time and `time` never parsed/validated** (broker times carry `+05:30`); average cost and realised P&L depend on fill order. Also no filtering to "today" in IST.
10. **No de-duplication by `id`**: a re-delivered fill double counts position and charges.
11. **Brokerage per fill, not per order**: partial fills of one order would each be charged ₹20.
12. **Rounding and floats**: each component rounded separately and `total` rounded from unrounded sums can differ from the sum of displayed parts; money should use integer paise or Decimal.
13. **Expired contracts** still marked to LTP rather than settled at intrinsic value; symbols are free-text strings with no parsed expiry/strike/type.

Suggested ranking of the most dangerous (candidate should justify their own #1): the **short-position realised P&L sign (#2)** flips profit and loss and directly causes "a losing day looks like a winning one" (or vice versa); next the weighted average (#1) and position flip (#3), then charges (#5, #6), then NaN (#8).

Unit test for #2 (Vitest/Jest): SELL 1 lot @ 100 then BUY 1 lot @ 80 → realised must be **+(100−80)×75 = +1500**; current code returns −1500.

Part B item 5 (AI honesty): the candidate must state truthfully whether AI was used and whether it found everything.

---

## 9. Part C – ANSWERS.md checklist (100–250 words each, candidate's own words)

1. System design: compute Greeks **once per strike** (shared), not per user; push via WebSocket/SSE, per-strategy subscriptions; cache chain snapshot + per-strike Greeks in Redis, users' P&L computed by summing cached per-strike Greeks × quantities; throttle to ~1/s.
2. Delta mismatch ~20%: list causes (spot vs futures, r, dividends, IV source/skew, time-to-expiry convention/calendar vs trading days, lot size/quantity, stale prices, IV per leg vs single), and a debugging procedure (reproduce with broker inputs, vary one input at a time).
3. Prompt engineering: exact prompt text from `prompt.ts`, one real bad output + fix.
4. Volatility smile/skew: explain, why one IV for all strikes misprices and distorts Greeks, how OptionLens handles it (per-leg IV already); **link ≥ 2 sources actually read**.
5. Non-expert (<150 words, no jargon): selling naked straddles – small frequent gains vs rare, very large losses, margin calls, gap risk.

---

## 10. Ordered task list for Antigravity

1. Repo hygiene: init git (if missing), `.gitignore`, `.env.example`, ESLint + Prettier, decide Jest vs Vitest (§3), remove Observe module.
2. Engine module + all unit tests (§5) – **do this first and get tests green**.
3. Auth module (signup/login/JWT/guard, bcrypt), global ValidationPipe, global exception filter.
4. Chains module: CSV parser + validation errors + Mongo schema + upload endpoint.
5. Strategies module (Prisma CRUD, max 4 legs, presets).
6. Analysis module (engine + Mongo result snapshot); Explain module (interface, mock, LLM, prompt file).
7. Seed script: demo user + `samples/nifty_chain.csv` (include realistic NIFTY strikes with a few edge rows for testing; keep a separate `bad_chain.csv` for validation demo).
8. Frontend: auth, upload, builder, results, charts, loading/error states.
9. Dockerfiles for `api` and `web`; compose with healthchecks; API runs `prisma migrate deploy` then seed on start; verify `docker compose up` from a clean clone.
10. Docs: README (setup, architecture, decimals/rounding/time zones, known limitations, "How the engine works" with the hand example), REVIEW.md, ANSWERS.md, AI_USAGE.md (3–5 prompts + at least one real AI mistake the candidate caught; ask the candidate for real examples, do not invent them).
11. Deploy (Vercel for web; Render/Railway for API; Neon/Supabase Postgres; Mongo Atlas), add demo login to README.
12. Candidate records 5–7 min English screen recording; send repo, live link, docs in one email to HR before the deadline.

## 11. Definition of done (check before submitting)

- [ ] `docker compose up` on a clean clone starts web, api, postgres, mongo with no manual steps
- [ ] `npm test` in backend runs all engine tests green with one command
- [ ] All 7 must-have features work end to end; "Unlimited" shown correctly; IV failure shown per leg without crashing
- [ ] Engine folder has zero Nest/DB/HTTP imports
- [ ] Mock explain provider works without any API key
- [ ] README has the by-hand bull call spread and the app reproduces the same numbers
- [ ] REVIEW.md, ANSWERS.md, AI_USAGE.md complete and honest
- [ ] No secrets committed (`.env` ignored; `.env.example` present)
- [ ] Demo login + sample CSV available in the deployed app
