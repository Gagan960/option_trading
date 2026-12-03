'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { api, ApiError, saveAuthSession } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const auth = await api.login({ email, password });
      saveAuthSession(auth);
      router.push('/upload');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to log in right now.',
      );
    } finally {
      setLoading(false);
    }
  }

  function fillDemo() {
    setEmail('demo@optionlens.dev');
    setPassword('Demo@1234');
    setError(null);
  }

  return (
    <AppShell requireAuth={false}>
      <div className="mx-auto max-w-md py-10">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Log in</h1>
          <p className="mt-1 text-sm text-slate-600">
            Sign in to access your uploaded option chains and strategies.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Log in'}
            </button>
          </form>

          <div className="mt-4 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={fillDemo}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Fill Demo Credentials (demo@optionlens.dev)
            </button>
          </div>

          <p className="mt-4 text-center text-sm text-slate-600">
            New here?{' '}
            <Link
              href="/signup"
              className="font-medium text-emerald-700 hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </AppShell>
  );
}
