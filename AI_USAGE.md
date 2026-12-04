# AI Usage Log (`AI_USAGE.md`)

## Tools Used

| Tool | What I used it for |
| --- | --- |
| **ChatGPT** | Initial project scaffolding and the domain primer (what options, strikes, IV, and Greeks are). |
| **Antigravity (AI coding agent)** | Step-by-step pair programming: NestJS/Next.js scaffolding, boilerplate, and drafting unit tests. |
| **Claude** | Explaining the finished codebase in plain English, reviewing the Part B fills code, and drafting `REVIEW.md` and `ANSWERS.md`, which I then read, edited, and can explain myself. |

## What I Verified Myself (and What I Did Not)

- I hand-checked the bull call spread numbers (net debit `₹7,500`, max profit `₹7,500`, max loss `-₹7,500`, breakeven `24,100`) and the iron condor / short straddle results, and I ran the Jest suite with `npm test`.
- I ran `docker compose up --build` on my machine and tested the deployed app (Render + Vercel).
- I did not independently re-derive every Black–Scholes formula from first principles; I checked them against the standard definitions and through the put–call parity and IV-recovery tests.

---

## 5 Most Useful Prompts

1. **Auditing before coding**
   > *"Help me do this assignment step by step... Do Step 0 only: audit the project against the handoff, list differences and risks, and show me the exact plan for Step 1."*

   Surfaced the Vitest vs. Jest and oxlint vs. ESLint mismatches, the missing `.gitignore`, and Next.js 16 `cacheComponents` quirks before any feature code was written.

2. **Understanding the domain in plain English**
   > *"Explain the project in very layman language as I know nothing about trading — tell me everything written on the UI, what it means, and how our project works."*

   Turned `CE`/`PE`, `bid`/`ask`, `LTP`, `IV`, `delta`/`gamma`/`theta`/`vega`, `"Unlimited"` risk, and presets like the iron condor into concrete examples, so I can explain every number and chart line.

3. **Building the pure engine**
   > *"Write a pure TS Black–Scholes pricer, bisection IV solver, and exact piecewise-linear payoff/breakeven module with Jest tests, with zero NestJS/DB imports."*

   Produced `backend/src/engine/` with hand-worked tests (iron condor, short straddle, bull call spread, IV recovery, put–call parity, IST `15:30` expiry validation).

4. **Reviewing the Part B fills code**
   > *"Review this fills code and list every mistake in position, P&L or charges logic. Rank them by danger for a trader."*

   Helped me confirm the wrong realised-P&L sign on short positions and find the extra issues (unweighted average, missing lot size in charges, `NaN` on missing LTP, duplicate fills). I traced small examples by hand to check each one.

5. **Deployment and monorepo setup**
   > *"What do I need to deploy this on Vercel and Render, what env vars need to change, and why did both GitHub repos get pushed the same code?"*

   Explained why both remotes received the root monorepo, and led to the multi-origin / trailing-slash CORS handling and the Render (`backend/Dockerfile`) and Vercel (`frontend` root directory) configuration.

---

## Places Where the AI Was Wrong (How I Noticed and Fixed It)

1. **Missing `.js` extension and floating promise in `backend/src/main.ts`**
   - **AI produced:** `import { AppModule } from './app.module';` and a bare `bootstrap();`.
   - **How I noticed:** `npx tsc --noEmit` failed with `TS2307: Cannot find module './app.module'`, and the linter flagged `no-floating-promises`.
   - **Fix:** Updated to `'./app.module.js'` (NodeNext ESM needs the runtime extension) and `void bootstrap();`.

2. **Wrong import path and missing type in `chain-snapshot.schema.ts`**
   - **AI produced:** `import type { OptionType } from '../engine/index.js'` (one level too shallow) and `@Prop({ required: true, enum: ['CALL', 'PUT'] })` with no `type: String`.
   - **How I noticed:** `npm test` threw `Cannot determine a type for the "ChainRow.type" field`, and `npm run build` failed with `TS2307`.
   - **Fix:** Changed path to `'../../engine/index.js'`, and added explicit `type: String` / `Number` / `Date` on every `@Prop`.

3. **`prisma generate` failing in the Docker build**
   - **AI produced:** A `backend/Dockerfile` running `RUN npx prisma generate && npm run build` with no `DATABASE_URL`, assuming `generate` does not read env vars.
   - **How I noticed:** `docker compose up --build` failed with `PrismaConfigEnvError: Missing required environment variable: DATABASE_URL`, because `prisma.config.ts` calls `env("DATABASE_URL")`.
   - **Fix:** Passed a harmless build-only placeholder `DATABASE_URL` for `prisma generate`, with the real URL injected only at runtime.

4. **Unrealistic sample option-chain data (domain-level mistake)**
   - **AI produced:** `samples/nifty_chain.csv` where `23600 CE` (`₹530`) is priced higher than `23500 CE` (`₹450`), and where `24000 CE` and `PE` prices do not satisfy put–call parity (`C − P = 25`, while `S − K·e^(−rT)` is about `120`). In a real market, call prices fall as the strike rises.
   - **How I noticed:** Reviewing the project against put–call parity and option monotonicity rules.
   - **Decision:** Kept it as clearly labelled synthetic test data and kept the deliberate below-intrinsic row (`23500 CE @ 450`) to exercise the IV-failure path. Real broker data should replace it for live use.

5. **Prompt text mismatch in `backend/src/explain/prompt.ts`**
   - **AI produced:** A rule saying `"Cover these four short sections"` while listing only three (bet, best/worst case, time and volatility).
   - **How I noticed:** A line-by-line review of `backend/src/explain/prompt.ts`.
   - **Fix:** Updated `"four"` to `"three"` in `backend/src/explain/prompt.ts`.
