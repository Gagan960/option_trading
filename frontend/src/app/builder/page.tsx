'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { api, ApiError } from '@/lib/api';
import type {
  ChainSnapshot,
  OptionSide,
  OptionType,
  Strategy,
  StrategyLegInput,
  StrategyType,
} from '@/lib/types';

const PRESET_BUTTONS = [
  { slug: 'long-straddle', label: 'Long Straddle' },
  { slug: 'bull-call-spread', label: 'Bull Call Spread' },
  { slug: 'iron-condor', label: 'Iron Condor' },
  { slug: 'short-straddle', label: 'Short Straddle' },
  { slug: 'bear-put-spread', label: 'Bear Put Spread' },
];

function BuilderContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialChainId = searchParams.get('chainId');

  const [chains, setChains] = useState<ChainSnapshot[]>([]);
  const [selectedChainId, setSelectedChainId] = useState<string>('');
  const [savedStrategies, setSavedStrategies] = useState<Strategy[]>([]);
  const [activeStrategyId, setActiveStrategyId] = useState<string | undefined>(
    undefined,
  );

  const [strategyName, setStrategyName] = useState('Custom NIFTY Strategy');
  const [strategyType, setStrategyType] = useState<StrategyType>('CUSTOM');
  const [legs, setLegs] = useState<StrategyLegInput[]>([]);

  const [loading, setLoading] = useState(true);
  const [presetLoading, setPresetLoading] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const activeChain = useMemo(
    () => chains.find((c) => c._id === selectedChainId) ?? null,
    [chains, selectedChainId],
  );

  const uniqueStrikes = useMemo(() => {
    if (!activeChain) return [];
    return Array.from(new Set(activeChain.rows.map((r) => r.strike))).sort(
      (a, b) => a - b,
    );
  }, [activeChain]);

  function findChainLtp(
    chain: ChainSnapshot,
    strike: number,
    optionType: OptionType,
  ): number {
    const row = chain.rows.find(
      (r) => r.strike === strike && r.type === optionType,
    );
    return row ? row.ltp : 0;
  }

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [chainList, stratList] = await Promise.all([
          api.listChains(),
          api.listStrategies(),
        ]);
        if (!active) return;

        setChains(chainList);
        setSavedStrategies(stratList);

        const chosenChain =
          chainList.find((c) => c._id === initialChainId) ?? chainList[0];
        if (chosenChain) {
          setSelectedChainId(chosenChain._id);
          const atmRow =
            chosenChain.rows.find(
              (r) =>
                r.type === 'CALL' && r.strike >= chosenChain.spot,
            ) ?? chosenChain.rows[0];
          if (atmRow) {
            setLegs([
              {
                side: 'BUY',
                optionType: atmRow.type,
                strike: atmRow.strike,
                premium: atmRow.ltp,
                lots: 1,
                lotSize: chosenChain.lotSize,
              },
            ]);
          }
        }
      } catch (err) {
        if (active && err instanceof ApiError) {
          setError(err.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [initialChainId]);

  function handleChainChange(newChainId: string) {
    setSelectedChainId(newChainId);
    const nextChain = chains.find((c) => c._id === newChainId);
    if (!nextChain) return;
    setLegs((prev) =>
      prev.map((leg) => ({
        ...leg,
        lotSize: nextChain.lotSize,
        premium: findChainLtp(nextChain, leg.strike, leg.optionType) || leg.premium,
      })),
    );
  }

  async function applyPreset(slug: string) {
    if (!selectedChainId) return;
    setError(null);
    setStatusMsg(null);
    setPresetLoading(slug);
    try {
      const preset = await api.getPreset(slug, selectedChainId);
      setStrategyName(preset.name);
      setStrategyType(preset.type);
      setLegs(preset.legs);
      setActiveStrategyId(undefined);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not load preset.',
      );
    } finally {
      setPresetLoading(null);
    }
  }

  function updateLeg(idx: number, patch: Partial<StrategyLegInput>) {
    setLegs((prev) =>
      prev.map((leg, i) => {
        if (i !== idx) return leg;
        const next: StrategyLegInput = { ...leg, ...patch };
        if (
          activeChain &&
          (patch.strike !== undefined || patch.optionType !== undefined) &&
          patch.premium === undefined
        ) {
          const ltp = findChainLtp(activeChain, next.strike, next.optionType);
          if (ltp > 0) {
            next.premium = ltp;
          }
        }
        return next;
      }),
    );
  }

  function addLeg() {
    if (legs.length >= 4 || !activeChain) return;
    const defaultStrike = uniqueStrikes[Math.floor(uniqueStrikes.length / 2)] ?? 24000;
    const defaultType: OptionType = 'CALL';
    setLegs((prev) => [
      ...prev,
      {
        side: 'BUY',
        optionType: defaultType,
        strike: defaultStrike,
        premium: findChainLtp(activeChain, defaultStrike, defaultType),
        lots: 1,
        lotSize: activeChain.lotSize,
      },
    ]);
  }

  function removeLeg(idx: number) {
    if (legs.length <= 1) return;
    setLegs((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSaveStrategy() {
    if (!activeChain || legs.length === 0) return;
    setError(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const saved = await api.createStrategy({
        name: strategyName.trim() || 'Untitled Strategy',
        type: strategyType,
        underlying: activeChain.symbol,
        expiry: `${activeChain.expiry}T15:30:00+05:30`,
        legs,
      });
      setSavedStrategies((prev) => [saved, ...prev]);
      setActiveStrategyId(saved.id);
      setStatusMsg(`Saved "${saved.name}".`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to save strategy.',
      );
    } finally {
      setSaving(false);
    }
  }

  function loadSavedStrategy(strat: Strategy) {
    setStrategyName(strat.name);
    setStrategyType(strat.type);
    setActiveStrategyId(strat.id);
    setLegs(
      strat.legs.map((l) => ({
        side: l.side,
        optionType: l.optionType,
        strike: l.strike,
        premium: l.premium,
        lots: l.lots,
        lotSize: activeChain ? activeChain.lotSize : l.lotSize,
      })),
    );
    setStatusMsg(`Loaded "${strat.name}".`);
    setError(null);
  }

  async function handleDeleteStrategy(id: string) {
    setError(null);
    try {
      await api.deleteStrategy(id);
      setSavedStrategies((prev) => prev.filter((s) => s.id !== id));
      if (activeStrategyId === id) {
        setActiveStrategyId(undefined);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to delete strategy.',
      );
    }
  }

  async function handleAnalyse() {
    if (!selectedChainId || legs.length === 0) return;
    setError(null);
    setAnalysing(true);
    try {
      const res = await api.runAnalysis({
        chainId: selectedChainId,
        ...(activeStrategyId ? { strategyId: activeStrategyId } : {}),
        legs,
      });
      router.push(`/results?id=${res._id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to run analysis.',
      );
      setAnalysing(false);
    }
  }

  if (loading) {
    return <p className="py-12 text-sm text-slate-500">Loading builder...</p>;
  }

  if (chains.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-xl font-bold text-slate-900">
          No Option Chains Uploaded
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Upload an option chain CSV first so you can pick strikes and LTP
          prices.
        </p>
        <Link
          href="/upload"
          className="mt-4 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Go to Upload Page
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Strategy Builder
          </h1>
          <p className="text-sm text-slate-600">
            Configure 1–4 legs using live chain strikes or load a preset.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="chainSelect"
            className="text-xs font-medium text-slate-600"
          >
            Chain:
          </label>
          <select
            id="chainSelect"
            value={selectedChainId}
            onChange={(e) => handleChainChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium focus:border-emerald-500 focus:outline-none"
          >
            {chains.map((c) => (
              <option key={c._id} value={c._id}>
                {c.symbol} · {c.expiry} (Spot {c.spot}, Lot {c.lotSize})
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Presets (pre-filled from chain)
              </span>
              <div className="flex flex-wrap gap-2">
                {PRESET_BUTTONS.map((p) => (
                  <button
                    key={p.slug}
                    type="button"
                    disabled={presetLoading !== null}
                    onClick={() => void applyPreset(p.slug)}
                    className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    {presetLoading === p.slug ? 'Loading...' : p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Strategy Name
                </label>
                <input
                  type="text"
                  value={strategyName}
                  onChange={(e) => setStrategyName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Type
                </label>
                <select
                  value={strategyType}
                  onChange={(e) =>
                    setStrategyType(e.target.value as StrategyType)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="CUSTOM">Custom</option>
                  <option value="BULL_CALL_SPREAD">Bull Call Spread</option>
                  <option value="BEAR_PUT_SPREAD">Bear Put Spread</option>
                  <option value="LONG_STRADDLE">Long Straddle</option>
                  <option value="SHORT_STRADDLE">Short Straddle</option>
                  <option value="IRON_CONDOR">Iron Condor</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">Side</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2">Strike</th>
                    <th className="py-2 px-2">Premium (₹)</th>
                    <th className="py-2 px-2">Lots</th>
                    <th className="py-2 px-2">Lot Size</th>
                    <th className="py-2 pl-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {legs.map((leg, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2">
                        <select
                          value={leg.side}
                          onChange={(e) =>
                            updateLeg(idx, {
                              side: e.target.value as OptionSide,
                            })
                          }
                          className={`rounded-md border px-2 py-1 text-xs font-semibold ${
                            leg.side === 'BUY'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-rose-300 bg-rose-50 text-rose-800'
                          }`}
                        >
                          <option value="BUY">BUY</option>
                          <option value="SELL">SELL</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={leg.optionType}
                          onChange={(e) =>
                            updateLeg(idx, {
                              optionType: e.target.value as OptionType,
                            })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium"
                        >
                          <option value="CALL">CE (Call)</option>
                          <option value="PUT">PE (Put)</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={leg.strike}
                          onChange={(e) =>
                            updateLeg(idx, { strike: Number(e.target.value) })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums"
                        >
                          {uniqueStrikes.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          value={leg.premium}
                          onChange={(e) =>
                            updateLeg(idx, { premium: Number(e.target.value) })
                          }
                          className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={leg.lots}
                          onChange={(e) =>
                            updateLeg(idx, {
                              lots: Math.max(1, Math.floor(Number(e.target.value))),
                            })
                          }
                          className="w-16 rounded-md border border-slate-300 px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-2 text-xs text-slate-600 tabular-nums">
                        {leg.lotSize}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          disabled={legs.length <= 1}
                          onClick={() => removeLeg(idx)}
                          className="text-xs text-rose-600 hover:underline disabled:opacity-40 cursor-pointer"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={legs.length >= 4}
                onClick={addLeg}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                + Add Leg ({legs.length}/4)
              </button>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveStrategy()}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Strategy'}
                </button>
                <button
                  type="button"
                  disabled={analysing || legs.length === 0}
                  onClick={() => void handleAnalyse()}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {analysing ? 'Analysing...' : 'Analyse Strategy →'}
                </button>
              </div>
            </div>
          </div>
        </div>

        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Saved Strategies
          </h2>
          {savedStrategies.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No saved strategies yet. Build one on the left and click Save.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {savedStrategies.map((s) => (
                <div
                  key={s.id}
                  className={`rounded-lg border p-3 text-xs ${
                    activeStrategyId === s.id
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {s.name}
                      </div>
                      <div className="text-slate-500">
                        {s.underlying} · {s.legs.length} leg(s)
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => loadSavedStrategy(s)}
                        className="font-medium text-emerald-700 hover:underline cursor-pointer"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStrategy(s.id)}
                        className="font-medium text-rose-600 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function BuilderPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <p className="py-12 text-sm text-slate-500">Loading builder...</p>
        }
      >
        <BuilderContent />
      </Suspense>
    </AppShell>
  );
}
