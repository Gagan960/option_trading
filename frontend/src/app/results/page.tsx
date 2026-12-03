'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { PayoffChart } from '@/components/PayoffChart';
import { api, ApiError } from '@/lib/api';
import type { PayoffLimit, ResultSnapshot } from '@/lib/types';

function formatLimit(value: PayoffLimit): string {
  if (value === 'Unlimited') return 'Unlimited';
  const sign = value < 0 ? '-' : value > 0 ? '+' : '';
  return `${sign}₹${Math.abs(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;
}

function ResultsContent() {
  const searchParams = useSearchParams();
  const resultId = searchParams.get('id');

  const [snapshot, setSnapshot] = useState<ResultSnapshot | null>(null);
  const [recentList, setRecentList] = useState<ResultSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [explaining, setExplaining] = useState(false);
  const [explainText, setExplainText] = useState<string | null>(null);
  const [explainProvider, setExplainProvider] = useState<string | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      setExplainText(null);
      setExplainError(null);
      try {
        const list = await api.listAnalyses();
        if (!active) return;
        setRecentList(list);

        if (resultId) {
          const item = await api.getAnalysis(resultId);
          if (active) setSnapshot(item);
        } else if (list.length > 0) {
          setSnapshot(list[0]);
        } else {
          setSnapshot(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Failed to load analysis results.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [resultId]);

  async function handleExplain() {
    if (!snapshot) return;
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await api.explainStrategy(snapshot._id);
      setExplainText(res.explanation);
      setExplainProvider(res.provider);
    } catch (err) {
      setExplainError(
        err instanceof ApiError
          ? err.message
          : 'Failed to generate explanation.',
      );
    } finally {
      setExplaining(false);
    }
  }

  if (loading) {
    return <p className="py-12 text-sm text-slate-500">Loading analysis...</p>;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-xl font-bold text-slate-900">
          No Analysis Results Yet
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Build a strategy and click &ldquo;Analyse Strategy&rdquo; to inspect
          payoffs, IV, and Greeks.
        </p>
        <Link
          href="/builder"
          className="mt-4 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Go to Strategy Builder
        </Link>
      </div>
    );
  }

  const { results, engineInput } = snapshot;
  const daysToExpiry = (engineInput.timeToExpiryYears * 365).toFixed(2);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {snapshot.symbol} Strategy Results
          </h1>
          <p className="text-xs text-slate-600 tabular-nums">
            Expiry {snapshot.expiry} · Spot {engineInput.spot} · T ={' '}
            {daysToExpiry} days ({engineInput.timeToExpiryYears.toFixed(4)} yrs)
            · r = {(engineInput.riskFreeRate * 100).toFixed(2)}%
          </p>
        </div>

        <div className="flex items-center gap-2">
          {recentList.length > 1 && (
            <select
              value={snapshot._id}
              onChange={(e) => {
                const picked = recentList.find((x) => x._id === e.target.value);
                if (picked) {
                  setSnapshot(picked);
                  setExplainText(null);
                  setExplainError(null);
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              {recentList.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.symbol} {item.expiry} · {item.legs.length} leg(s) (
                  {new Date(item.createdAt).toLocaleTimeString()})
                </option>
              ))}
            </select>
          )}
          <Link
            href="/builder"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to Builder
          </Link>
        </div>
      </div>

      {results.hasMissingIv && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          One or more legs could not solve Implied Volatility (for example, LTP
          is below intrinsic value). Those legs are flagged below and excluded
          from Greeks and the theoretical &ldquo;Today&rdquo; curve, while the
          exact expiry payoff remains accurate.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Max Profit</div>
          <div
            className={`mt-1 text-xl font-bold tabular-nums ${
              results.maxProfit === 'Unlimited' || results.maxProfit > 0
                ? 'text-emerald-700'
                : 'text-slate-900'
            }`}
          >
            {formatLimit(results.maxProfit)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Max Loss</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-rose-700">
            {formatLimit(results.maxLoss)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Exact Breakeven(s)
          </div>
          <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">
            {results.breakevens.length > 0
              ? results.breakevens
                  .map((b) =>
                    b.toLocaleString('en-IN', { maximumFractionDigits: 2 }),
                  )
                  .join(' / ')
              : 'None'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Net Greeks (Position)
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-2 text-xs tabular-nums">
            <span>
              Δ: <strong>{results.netGreeks.delta.toFixed(2)}</strong>
            </span>
            <span>
              Γ: <strong>{results.netGreeks.gamma.toFixed(4)}</strong>
            </span>
            <span>
              Θ/d: <strong>{results.netGreeks.theta.toFixed(2)}</strong>
            </span>
            <span>
              ν/1%: <strong>{results.netGreeks.vega.toFixed(2)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Payoff Chart (Expiry vs. P&amp;L Today)
          </h2>
          {(results.maxProfit === 'Unlimited' ||
            results.maxLoss === 'Unlimited') && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              Tail:{' '}
              {results.maxProfit === 'Unlimited'
                ? 'Unlimited upside'
                : 'Unlimited downside'}
            </span>
          )}
        </div>
        <PayoffChart
          data={results.payoffCurve}
          spot={engineInput.spot}
          breakevens={results.breakevens}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Legs Breakdown (IV &amp; Position Greeks)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2">Side</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Strike</th>
                <th className="px-3 py-2">Premium</th>
                <th className="px-3 py-2">Qty</th>
                <th className="px-3 py-2">IV</th>
                <th className="px-3 py-2">IV Status</th>
                <th className="px-3 py-2">Delta</th>
                <th className="px-3 py-2">Gamma</th>
                <th className="px-3 py-2">Theta/day</th>
                <th className="px-3 py-2">Vega/1%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.legs.map((leg, i) => (
                <tr key={i}>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        leg.side === 'BUY'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {leg.side}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-medium">
                    {leg.optionType === 'CALL' ? 'CE' : 'PE'}
                  </td>
                  <td className="px-3 py-2 font-semibold">{leg.strike}</td>
                  <td className="px-3 py-2">₹{leg.premium}</td>
                  <td className="px-3 py-2">
                    {leg.lots} × {leg.lotSize}
                  </td>
                  <td className="px-3 py-2 font-medium">
                    {leg.iv !== null ? `${(leg.iv * 100).toFixed(2)}%` : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        leg.ivStatus === 'OK'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {leg.ivStatus}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {leg.greeks ? leg.greeks.delta.toFixed(2) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    {leg.greeks ? leg.greeks.gamma.toFixed(4) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    {leg.greeks ? leg.greeks.theta.toFixed(2) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    {leg.greeks ? leg.greeks.vega.toFixed(2) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Plain-English Explanation
            </h2>
            <p className="text-xs text-slate-500">
              Summarises bet direction, worst case, and time/volatility impact
              using only the computed numbers above.
            </p>
          </div>
          <button
            type="button"
            disabled={explaining}
            onClick={() => void handleExplain()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {explaining ? 'Explaining...' : 'Explain this strategy'}
          </button>
        </div>

        {explainError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {explainError}
          </div>
        )}

        {explainText && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800 whitespace-pre-line">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Strategy Summary
              </span>
              {explainProvider && (
                <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Provider: {explainProvider}
                </span>
              )}
            </div>
            {explainText}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ResultsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <p className="py-12 text-sm text-slate-500">Loading analysis...</p>
        }
      >
        <ResultsContent />
      </Suspense>
    </AppShell>
  );
}
