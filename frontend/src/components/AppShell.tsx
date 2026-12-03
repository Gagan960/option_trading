'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clearAuthSession, getStoredToken, getStoredUser } from '@/lib/api';
import type { SafeUser } from '@/lib/types';

const NAV_LINKS = [
  { href: '/upload', label: 'Upload Chain' },
  { href: '/builder', label: 'Strategy Builder' },
  { href: '/results', label: 'Results' },
];

export function AppShell({
  children,
  requireAuth = true,
}: {
  children: React.ReactNode;
  requireAuth?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SafeUser | null>(null);
  const [authChecked, setAuthChecked] = useState(!requireAuth);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const token = getStoredToken();
      if (!token) {
        if (active) {
          setUser(null);
          setAuthChecked(true);
          if (requireAuth) {
            router.replace('/login');
          }
        }
        return;
      }

      const cached = getStoredUser();
      if (active && cached) {
        setUser(cached);
      }

      try {
        const freshUser = await api.me();
        if (active) {
          setUser(freshUser);
          setAuthChecked(true);
        }
      } catch {
        if (active) {
          clearAuthSession();
          setUser(null);
          setAuthChecked(true);
          if (requireAuth) {
            router.replace('/login');
          }
        }
      }
    }

    void verifySession();

    function onUnauthorized() {
      if (active) {
        setUser(null);
        if (requireAuth) {
          router.replace('/login');
        }
      }
    }

    window.addEventListener('optionlens:unauthorized', onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener('optionlens:unauthorized', onUnauthorized);
    };
  }, [requireAuth, router]);

  function handleLogout() {
    clearAuthSession();
    setUser(null);
    router.push('/login');
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">
                OL
              </span>
              <span>OptionLens</span>
            </Link>

            {user && (
              <nav className="hidden sm:flex items-center gap-1">
                {NAV_LINKS.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <span className="hidden md:inline text-sm text-slate-600">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Sign out
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>

        {user && (
          <nav className="flex sm:hidden border-t border-slate-100 px-4 py-2 gap-2 overflow-x-auto">
            {NAV_LINKS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {requireAuth && !authChecked ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500">
            Checking session...
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
