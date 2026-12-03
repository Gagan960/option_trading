# OptionLens

OptionLens is a full-stack European index options strategy analyser built with **Next.js 16 (App Router + Tailwind + Recharts)**, **NestJS 12**, **PostgreSQL (Prisma)**, **MongoDB (Mongoose)**, and a **pure TypeScript pricing & payoff engine**.

---

## Quick Start (Docker Compose)

Prerequisites: Docker Desktop (or Docker Engine + Compose plugin).

1. Start all four services (`postgres`, `mongo`, `api`, `web`) with one command:

```bash
docker compose up --build
```

No manual migration or seed steps are needed. On boot, the `api` container waits for PostgreSQL and MongoDB healthchecks, runs `npx prisma migrate deploy`, executes the idempotent seed script (`node dist/prisma/seed.js`), and starts the NestJS server.

2. Open the web app at **http://localhost:3000** (API runs at **http://localhost:4000**).

### Demo Credentials & Sample Files
- **Demo login**: `demo@optionlens.dev` / `Demo@1234` (one-click fill button on `/login`)
- **Pre-seeded data**: 1 NIFTY option chain snapshot (`2026-12-31`, spot `24000`, lot size `75`) and 1 saved `NIFTY Bull Call Spread (Sample)` strategy.
- **Sample CSVs** in [`samples/`](./samples):
  - `samples/nifty_chain.csv` — valid 22-row NIFTY chain (`23500`–`24500` CE/PE, including `23500 CE @ 450` as a below-intrinsic edge case).
  - `samples/bad_chain.csv` — invalid CSV (`bid > ask`, negative LTP, bad option type `CALL`, duplicate `24000 CE`) to demonstrate row-level validation errors.

---

## Local Development (Without Docker for `api`/`web`)

1. Copy `.env.example` to `.env` (and `backend/.env` if running CLI commands inside `backend/`):
   ```bash
   cp .env.example .env
   ```
2. Start databases only:
   ```bash
   docker compose up -d postgres mongo
   ```
3. Run Backend (`backend/`):
   ```bash
   cd backend
   npm install
   npx prisma migrate deploy
   npm run build
   npm run seed
   npm test          # runs all Jest unit tests in one command
   npm run lint      # ESLint (type-checked)
   npm run start:dev
   ```
4. Run Frontend (`frontend/`):
   ```bash
   cd frontend
   npm install
   npm run lint
   npm run dev
   ```

---

## Architecture Notes

### Repository Layout
- `backend/src/engine/` — **Pure TypeScript pricing & payoff engine** (zero NestJS, Prisma, Mongoose, or HTTP imports).
- `backend/src/auth/` — JWT signup/login/me using `@nestjs/authentication` (`PasswordHasher` scrypt with timing-safe verification + global guard) and `@nestjs/jwt`.
- `backend/src/chains/` — Multipart CSV parser/validator (`CE`/`PE` mapped to `CALL`/`PUT` in one place) + MongoDB `ChainSnapshot` storage.
- `backend/src/strategies/` — PostgreSQL/Prisma CRUD (`1–4` legs enforced by DTO) + chain-backed presets (`long-straddle`, `bull-call-spread`, `iron-condor`, `short-straddle`, `bear-put-spread`).
- `backend/src/analysis/` — Calls the pure engine against an uploaded chain and stores `ResultSnapshot` documents in MongoDB.
- `backend/src/explain/` — `ExplainService` interface with `MockExplainService` (default, requires no API key) and `LlmExplainService`, switched via `EXPLAIN_PROVIDER`, with the prompt isolated in `backend/src/explain/prompt.ts`.
- `backend/src/common/` — Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) and `AllExceptionsFilter` returning `{ statusCode, message, errors?, path, timestamp }`.
- `frontend/src/app/` — Next.js App Router pages (`/login`, `/signup`, `/upload`, `/builder`, `/results`) and Recharts payoff visualization.

### Why PostgreSQL + MongoDB?
- **PostgreSQL (Prisma)** holds relational entities with strict foreign keys and exact numeric precision (`User`, `Strategy`, `StrategyLeg`).
- **MongoDB (Mongoose)** stores self-contained snapshots (`ChainSnapshot` with embedded option rows and `ResultSnapshot` with engine inputs, payoff curve points, and computed Greeks) that are written and read as single documents.

### Decimals, Rounding, and Time Zones
- **Decimals & rounding**: PostgreSQL stores `strike` and `premium` as `Decimal(12, 2)`. At the API boundary they serialize to JSON numbers; inside `src/engine/`, calculations run in IEEE-754 `float64` (`number`) to avoid intermediate rounding error in Black–Scholes, bisection IV, and linear interpolation. Values are formatted/rounded only at the presentation layer (UI cards, tables, and prompt inputs).
- **Time zones**: All timestamps (`snapshotTime`, `createdAt`) are stored in UTC. Market expiry is always constructed with an explicit India Standard Time offset (`${expiryDate}T15:30:00+05:30`, i.e., `10:00:00Z`), never relying on the container or host OS timezone. Time to expiry is `T = (expiryIstMs - snapshotMs) / (365 * 86,400,000)`. Snapshots with `T <= 0` are rejected (`HTTP 400`).

### Testing & Linting Choices
- **Jest (`ts-jest` in ESM mode)**: Matches the assignment requirement for Jest unit tests (`npm test` in `backend/` runs all 49 unit tests across 10 suites).
- **ESLint + Prettier**: Enforces strict type-checked linting (`@typescript-eslint/no-floating-promises`, no unsafe `any`) and consistent formatting across backend and frontend.

---

## How the Engine Works

1. **Time to Expiry (`src/engine/time.ts`)**: Parses `expiryDate` as `15:30:00+05:30` (IST) and computes calendar years `T = (expiry - snapshot) / (365 days)`. Rejects `T <= 0`.
2. **Black–Scholes & Greeks (`src/engine/blackScholes.ts`)**: Computes European call/put prices with no dividends and configurable `r` (default `6.5%` = `0.065`) using a high-precision normal CDF approximation. Scales per-unit Delta, Gamma, Theta (per calendar day, `/ 365`), and Vega (per 1 percentage-point IV move, `/ 100`) by `sign × lots × lotSize` (`+1` BUY, `-1` SELL).
3. **Implied Volatility (`src/engine/iv.ts`)**: Checks European no-arbitrage bounds (`[max(S - K·e^(-rT), 0), S]` for calls; `[max(K·e^(-rT) - S, 0), K·e^(-rT)]` for puts) and runs bisection on `[1e-4, 5.0]` (200 iterations max, `1e-8` tolerance). Never throws: invalid/illiquid quotes return `{ ok: false, reason }` (`BELOW_INTRINSIC`, `ABOVE_UPPER_BOUND`, `NO_CONVERGENCE`), which flags the leg and excludes it from Greeks and the "Today" curve while keeping exact expiry payoff intact.
4. **Exact Expiry Payoff (`src/engine/payoff.ts`)**: Evaluates total strategy P&L at the exact piecewise-linear breakpoints `[0, ...sortedUniqueStrikes]` and computes the right-tail slope beyond the top strike (`Σ sign × qty` over CALL legs only) to detect `"Unlimited"` profit or loss. Breakevens are solved via exact linear interpolation across zero-crossings—never read off a sampled grid.

### Hand-Worked Example (reproduced from `samples/nifty_chain.csv`)
Using `samples/nifty_chain.csv` (`NIFTY`, `expiry = 2026-12-31`, `spot = 24000`, `lotSize = 75`), **Bull Call Spread (1 lot)**:
- **Leg 1**: `BUY 1 lot 24000 CE @ ₹200` (paid `200 × 75 = ₹15,000`)
- **Leg 2**: `SELL 1 lot 24200 CE @ ₹100` (received `100 × 75 = ₹7,500`)

Calculations by hand:
- **Net premium (debit)**: `(200 − 100) × 75 = ₹7,500` paid
- **Max loss** (at any spot `S <= 24000`): both calls expire worthless → `-₹7,500`
- **Max profit** (at any spot `S >= 24200`): `24000 CE` is worth `S - 24000` and `24200 CE` owes `S - 24200`, leaving the `200`-point spread width minus `100` net debit → `(200 − 100) × 75 = +₹7,500`
- **Breakeven**: `24000 + 100 = 24,100` (at `24,100`, `24000 CE` pays `100`, exactly recovering the `100` net debit)

Running `POST /analysis` on `samples/nifty_chain.csv` with these two legs outputs `maxProfit: 7500`, `maxLoss: -7500`, and `breakevens: [24100]`.

---

## Known Limitations & Future Improvements

1. **Refresh tokens / token revocation**: Access tokens are stateless JWTs without a refresh-token store or blocklist. For production, add rotating refresh tokens backed by PostgreSQL or Redis (via `@nestjs/authentication`'s `AuthenticationStorage`) and short-lived access tokens (`15m`).
2. **Static CSV snapshots vs. live market ticks**: Option chains are uploaded manually via CSV rather than streamed from a broker feed. Live streaming would ingest ticks into Redis, compute per-strike Greeks once per tick, and push deltas over SSE/WebSockets.
3. **Interactive IV / Days-to-Expiry simulation slider**: Not included in the v1 UI to keep scope focused on the core flows. Since `src/engine/` is pure TypeScript, this could be added either as a client-side engine bundle or a stateless `POST /analysis/simulate` endpoint with debounced slider updates.
4. **Live LLM testing without API key**: `EXPLAIN_PROVIDER` defaults to `mock` (`MockExplainService`) so the app works offline and in Docker with zero keys. Setting `EXPLAIN_PROVIDER=llm` and `LLM_API_KEY` enables OpenAI-compatible completions.
5. **Cloud deployment**: Ready for deployment (Vercel for `frontend/`, Render or Railway for `backend/`, Neon/Supabase for PostgreSQL, MongoDB Atlas for MongoDB) using the environment variables documented in `.env.example`.
