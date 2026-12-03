'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { api, ApiError } from '@/lib/api';
import type { ChainSnapshot, CsvRowError } from '@/lib/types';

function isCsvRowError(item: unknown): item is CsvRowError {
  return (
    typeof item === 'object' &&
    item !== null &&
    'row' in item &&
    'field' in item &&
    'message' in item
  );
}

export default function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [spot, setSpot] = useState('24000');
  const [lotSize, setLotSize] = useState('75');
  const [snapshotLocal, setSnapshotLocal] = useState('2026-12-03T11:30');
  const [uploading, setUploading] = useState(false);
  const [loadingChains, setLoadingChains] = useState(true);
  const [chains, setChains] = useState<ChainSnapshot[]>([]);
  const [selectedChain, setSelectedChain] = useState<ChainSnapshot | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<CsvRowError[]>([]);
  const [stringErrors, setStringErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadChains() {
      try {
        const list = await api.listChains();
        if (active) {
          setChains(list);
          setSelectedChain(list[0] ?? null);
        }
      } catch (err) {
        if (active && err instanceof ApiError) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoadingChains(false);
        }
      }
    }
    void loadChains();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setRowErrors([]);
    setStringErrors([]);
    setSuccessMsg(null);

    if (!file) {
      setError('Please select a CSV file.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('spot', spot);
    formData.append('lotSize', lotSize);
    // Treat the entered wall-clock date/time as IST (+05:30) explicitly
    formData.append('snapshotTime', `${snapshotLocal}:00+05:30`);

    setUploading(true);
    try {
      const created = await api.uploadChain(formData);
      setChains((prev) => [created, ...prev]);
      setSelectedChain(created);
      setSuccessMsg(
        `Uploaded ${created.symbol} (${created.expiry}) with ${created.rows.length} rows.`,
      );
      setFile(null);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors) {
          const rows = err.errors.filter(isCsvRowError);
          const msgs = err.errors
            .filter((item) => !isCsvRowError(item))
            .map((item) => String(item));
          setRowErrors(rows);
          setStringErrors(msgs);
        }
      } else {
        setError('Upload failed.');
      }
    } finally {
      setUploading(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-slate-900">
            Upload Option Chain
          </h1>
          <p className="text-sm text-slate-600">
            Required CSV columns:{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono">
              symbol,expiry,strike,type,ltp,bid,ask,oi
            </code>
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              New Snapshot
            </h2>

            <div>
              <label
                htmlFor="csvFile"
                className="block text-sm font-medium text-slate-700"
              >
                Option Chain CSV
              </label>
              <input
                id="csvFile"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-emerald-700 hover:file:bg-emerald-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="spot"
                  className="block text-sm font-medium text-slate-700"
                >
                  Spot Price
                </label>
                <input
                  id="spot"
                  type="number"
                  step="0.01"
                  required
                  min="0.01"
                  value={spot}
                  onChange={(e) => setSpot(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="lotSize"
                  className="block text-sm font-medium text-slate-700"
                >
                  Lot Size
                </label>
                <input
                  id="lotSize"
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={lotSize}
                  onChange={(e) => setLotSize(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="snapshotTime"
                className="block text-sm font-medium text-slate-700"
              >
                Snapshot Time (IST +05:30)
              </label>
              <input
                id="snapshotTime"
                type="datetime-local"
                required
                value={snapshotLocal}
                onChange={(e) => setSnapshotLocal(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Must be strictly before 15:30 IST on the CSV expiry date.
              </p>
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {uploading ? 'Validating & Uploading...' : 'Upload Chain CSV'}
            </button>

            {successMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {successMsg}
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                <div className="font-semibold">{error}</div>
                {stringErrors.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-xs">
                    {stringErrors.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {rowErrors.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-rose-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-rose-100 text-rose-900">
                    <tr>
                      <th className="px-2.5 py-1.5">Row</th>
                      <th className="px-2.5 py-1.5">Field</th>
                      <th className="px-2.5 py-1.5">Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100 bg-white">
                    {rowErrors.map((errItem, idx) => (
                      <tr key={idx}>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-rose-700">
                          {errItem.row}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-slate-700">
                          {errItem.field}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-700">
                          {errItem.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  Saved Chain Snapshots
                </h2>
                {selectedChain && (
                  <Link
                    href={`/builder?chainId=${selectedChain._id}`}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Open in Builder →
                  </Link>
                )}
              </div>

              {loadingChains ? (
                <p className="mt-4 text-sm text-slate-500">
                  Loading snapshots...
                </p>
              ) : chains.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">
                  No chain snapshots uploaded yet. Upload a CSV on the left to
                  begin.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {chains.map((c) => {
                    const isSelected = selectedChain?._id === c._id;
                    return (
                      <div
                        key={c._id}
                        onClick={() => setSelectedChain(c)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/60'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <span className="font-semibold text-slate-900">
                            {c.symbol}
                          </span>{' '}
                          <span className="text-slate-600">
                            Expiry {c.expiry}
                          </span>
                          <div className="text-xs text-slate-500 tabular-nums">
                            Spot {c.spot} · Lot {c.lotSize} · {c.rows.length}{' '}
                            rows
                          </div>
                        </div>
                        <Link
                          href={`/builder?chainId=${c._id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Use Chain
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedChain && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">
                  Chain Rows Preview ({selectedChain.symbol}{' '}
                  {selectedChain.expiry})
                </h3>
                <div className="mt-3 max-h-72 overflow-y-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="sticky top-0 bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-3 py-2">Strike</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">LTP</th>
                        <th className="px-3 py-2">Bid</th>
                        <th className="px-3 py-2">Ask</th>
                        <th className="px-3 py-2">OI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedChain.rows.map((r, i) => (
                        <tr key={`${r.strike}-${r.type}-${i}`}>
                          <td className="px-3 py-1.5 font-medium">
                            {r.strike}
                          </td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 font-semibold ${
                                r.type === 'CALL'
                                  ? 'bg-sky-50 text-sky-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {r.type === 'CALL' ? 'CE' : 'PE'}
                            </span>
                          </td>
                          <td className="px-3 py-1.5">{r.ltp}</td>
                          <td className="px-3 py-1.5">{r.bid}</td>
                          <td className="px-3 py-1.5">{r.ask}</td>
                          <td className="px-3 py-1.5">
                            {r.oi.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
