import { env } from '@/config/env';
import { getLanguage } from '@/lib/language';
import { ApiError, networkError, toApiError } from './errors';
import { getAccessToken, hasRefreshToken, isRefreshing, refreshSession } from './session';

export type QueryValue = string | number | boolean | null | undefined;

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: Record<string, QueryValue> | object;
  body?: unknown;
  signal?: AbortSignal;
  /** Send the admin bearer token. Default true. */
  auth?: boolean;
  /** On a 401, refresh once and retry. Default true. */
  retryOn401?: boolean;
  /** Return the Response instead of parsed JSON (for file downloads). */
  raw?: boolean;
}

export function buildUrl(path: string, query?: ApiRequest['query']): string {
  const url = `${env.apiBaseUrl}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query as Record<string, QueryValue>)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function send(path: string, opts: ApiRequest, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': getLanguage(),
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw networkError();
  }
}

async function currentToken(): Promise<string | null> {
  // Wait for an in-flight refresh so we never send a token that is being rotated out.
  if (isRefreshing() || (!getAccessToken() && hasRefreshToken())) {
    try {
      return await refreshSession();
    } catch {
      return getAccessToken();
    }
  }
  return getAccessToken();
}

/**
 * The one HTTP wrapper. Adds the bearer token and Accept-Language, parses JSON, throws ApiError.
 * A 401 triggers one shared refresh and one retry. If the refresh fails the session is cleared
 * and the auth layer sends the admin to /login.
 */
export async function apiFetch<T>(path: string, opts: ApiRequest = {}): Promise<T> {
  const useAuth = opts.auth ?? true;
  const token = useAuth ? await currentToken() : null;
  let res = await send(path, opts, token);

  if (res.status === 401 && useAuth && (opts.retryOn401 ?? true)) {
    const latest = getAccessToken();
    let retryToken: string | null = null;
    if (latest && latest !== token) {
      retryToken = latest; // someone else already refreshed
    } else if (hasRefreshToken()) {
      retryToken = await refreshSession(); // throws if the session is over
    }
    if (retryToken) res = await send(path, opts, retryToken);
  }

  if (!res.ok) {
    const body = await res
      .clone()
      .json()
      .catch(async () => res.text().catch(() => null));
    throw toApiError(res.status, body, res.headers.get('Retry-After'));
  }

  if (opts.raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** For endpoints answering `{success, message, data}`: returns data and the server message. */
export async function apiEnvelope<E extends { message: string; data?: unknown }>(
  path: string,
  opts: ApiRequest = {},
): Promise<{ data: E['data']; message: string; raw: E }> {
  const raw = await apiFetch<E>(path, opts);
  if (!raw || typeof raw !== 'object') {
    throw new ApiError({ status: 500, message: 'Unexpected response from the server.' });
  }
  return { data: raw.data, message: raw.message, raw };
}
