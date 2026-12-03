import type {
  AuthResponse,
  ChainSnapshot,
  ExplainResponse,
  ResultSnapshot,
  SafeUser,
  Strategy,
  StrategyLegInput,
  StrategyPresetResult,
  StrategyType,
} from './types';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'optionlens_token';
const USER_STORAGE_KEY = 'optionlens_user';

export class ApiError extends Error {
  readonly statusCode: number;
  readonly errors?: unknown[];

  constructor(statusCode: number, message: string, errors?: unknown[]) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getStoredUser(): SafeUser | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SafeUser;
  } catch {
    return null;
  }
}

export function saveAuthSession(auth: AuthResponse): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, auth.accessToken);
  window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(auth.user));
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(USER_STORAGE_KEY);
}

interface FetchOptions extends RequestInit {
  skipAuthRedirect?: boolean;
}

async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const { skipAuthRedirect, headers, ...rest } = options;
  const token = getStoredToken();
  const isFormData = rest.body instanceof FormData;

  const mergedHeaders: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(headers as Record<string, string> | undefined),
  };

  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      0,
      `Could not reach the OptionLens API at ${API_BASE_URL}. Ensure the backend server is running.`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuthRedirect) {
      clearAuthSession();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('optionlens:unauthorized'));
      }
    }

    const message =
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      `Request failed with status ${response.status}`;
    const errors =
      parsed && Array.isArray(parsed.errors) ? parsed.errors : undefined;

    throw new ApiError(response.status, message, errors);
  }

  return (parsed ?? {}) as T;
}

export const api = {
  signup(payload: { name: string; email: string; password: string }) {
    return apiFetch<AuthResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    });
  },

  login(payload: { email: string; password: string }) {
    return apiFetch<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    });
  },

  me() {
    return apiFetch<SafeUser>('/auth/me');
  },

  uploadChain(formData: FormData) {
    return apiFetch<ChainSnapshot>('/chains', {
      method: 'POST',
      body: formData,
    });
  },

  listChains() {
    return apiFetch<ChainSnapshot[]>('/chains');
  },

  getChain(chainId: string) {
    return apiFetch<ChainSnapshot>(`/chains/${chainId}`);
  },

  listStrategies() {
    return apiFetch<Strategy[]>('/strategies');
  },

  createStrategy(payload: {
    name: string;
    type: StrategyType;
    underlying?: string;
    expiry?: string;
    legs: StrategyLegInput[];
  }) {
    return apiFetch<Strategy>('/strategies', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteStrategy(id: string) {
    return apiFetch<void>(`/strategies/${id}`, {
      method: 'DELETE',
    });
  },

  getPreset(presetName: string, chainId: string) {
    return apiFetch<StrategyPresetResult>(
      `/strategies/presets/${encodeURIComponent(presetName)}?chainId=${encodeURIComponent(chainId)}`,
    );
  },

  runAnalysis(payload: {
    chainId: string;
    strategyId?: string;
    legs: StrategyLegInput[];
  }) {
    return apiFetch<ResultSnapshot>('/analysis', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listAnalyses() {
    return apiFetch<ResultSnapshot[]>('/analysis');
  },

  getAnalysis(resultId: string) {
    return apiFetch<ResultSnapshot>(`/analysis/${resultId}`);
  },

  explainStrategy(resultId: string) {
    return apiFetch<ExplainResponse>('/explain', {
      method: 'POST',
      body: JSON.stringify({ resultId }),
    });
  },
};
