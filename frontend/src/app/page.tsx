'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { getStoredToken } from '@/lib/api';

export default function HomePage() {
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setHasSession(Boolean(getStoredToken()));
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <AppShell requireAuth={false}>
      <div className="mx-auto max-w-4xl py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <span className="inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            European Index Options Analyser
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Build, price, and stress-test multi-leg options strategies.
          </h1>
          <p className="mt-3 text-base text-slate-600">
            Upload a NIFTY option chain CSV, assemble 1–4 leg strategies or load
            presets, compute per-leg Implied Volatility and Black–Scholes Greeks,
            and inspect exact expiry payoffs alongside theoretical today curves.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {hasSession ? (
              <>
                <Link
                  href="/upload"
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Upload Option Chain
                </Link>
                <Link
                  href="/builder"
                  className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Open Strategy Builder
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Log in (or use Demo Account)
                </Link>
                <Link
                  href="/signup"
                  className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              1. Upload Chain
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Validates every CSV row (bid/ask spread, negative prices,
              duplicates, CE/PE mapping) and checks expiry against 15:30 IST.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              2. Build Strategy
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Combine 1–4 legs manually or pre-fill Long Straddle, Bull Call
              Spread, and Iron Condor presets from your chain.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              3. Analyse & Explain
            </div>
            <p className="mt-2 text-sm text-slate-600">
              View exact breakevens, max profit/loss, per-leg IV &amp; Greeks,
              expiry vs. today curves, and plain-English strategy explanations.
            </p>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
