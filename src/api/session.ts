/**
 * Admin session tokens.
 * - Access token: memory only.
 * - Refresh token: sessionStorage, so closing the tab ends the session.
 *   (An httpOnly cookie would be safer; it needs a backend change. See README.)
 * The backend rotates refresh tokens on every refresh: the old one is revoked, so refreshes
 * must be single-flight or parallel 401s would race and log the admin out.
 */
import { env } from '@/config/env';
import type { Schemas } from './types';
import { ApiError, networkError, toApiError } from './errors';

type TokenPair = Schemas['TokenPair'];

export const REFRESH_KEY = 'emotalker_admin_rt';
/** Refresh this many seconds before the access token expires. */
export const PROACTIVE_REFRESH_LEAD_S = 60;

export type SessionEvent = { type: 'expired' } | { type: 'refreshed' } | { type: 'cleared' };

let accessToken: string | null = null;
let accessExpiresAt = 0;
let refreshPromise: Promise<string> | null = null;
let proactiveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(e: SessionEvent) => void>();

export function onSessionEvent(listener: (e: SessionEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(e: SessionEvent) {
  listeners.forEach((l) => l(e));
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getAccessExpiresAt(): number {
  return accessExpiresAt;
}

export function getRefreshToken(): string | null {
  try {
    return sessionStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function hasRefreshToken(): boolean {
  return Boolean(getRefreshToken());
}

export function isRefreshing(): boolean {
  return refreshPromise !== null;
}

function schedule(expiresInSeconds: number) {
  if (proactiveTimer) clearTimeout(proactiveTimer);
  const delayMs = Math.max(5, expiresInSeconds - PROACTIVE_REFRESH_LEAD_S) * 1000;
  proactiveTimer = setTimeout(() => {
    proactiveTimer = null;
    // Errors are handled inside refreshSession (expiry event) or retried on the next 401.
    refreshSession().catch(() => undefined);
  }, delayMs);
}

export function setTokens(pair: TokenPair) {
  accessToken = pair.access_token;
  accessExpiresAt = Date.now() + pair.expires_in * 1000;
  try {
    sessionStorage.setItem(REFRESH_KEY, pair.refresh_token);
  } catch {
    /* storage unavailable: the session lasts until the access token expires */
  }
  schedule(pair.expires_in);
}

export function clearSession() {
  accessToken = null;
  accessExpiresAt = 0;
  if (proactiveTimer) clearTimeout(proactiveTimer);
  proactiveTimer = null;
  try {
    sessionStorage.removeItem(REFRESH_KEY);
  } catch {
    /* ignore */
  }
  emit({ type: 'cleared' });
}

/**
 * Exchanges the stored refresh token for a new pair. Concurrent callers share one request.
 * Any HTTP failure ends the session (emits `expired`); a network failure does not.
 */
export function refreshSession(): Promise<string> {
  if (refreshPromise) return refreshPromise;
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    return Promise.reject(new ApiError({ status: 401, message: 'Your session has ended. Sign in again.' }));
  }

  refreshPromise = (async () => {
    let res: Response;
    try {
      res = await fetch(`${env.apiBaseUrl}/api/v1/admin/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    } catch {
      throw networkError();
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const err = toApiError(res.status, body, res.headers.get('Retry-After'));
      clearSession();
      emit({ type: 'expired' });
      throw new ApiError({ status: 401, message: 'Your session has ended. Sign in again.', detail: err.detail });
    }
    const pair = (await res.json()) as TokenPair;
    setTokens(pair);
    emit({ type: 'refreshed' });
    return pair.access_token;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

/** Test helper: forget everything without emitting events. */
export function __resetSessionForTests() {
  accessToken = null;
  accessExpiresAt = 0;
  refreshPromise = null;
  if (proactiveTimer) clearTimeout(proactiveTimer);
  proactiveTimer = null;
  listeners.clear();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
}
