/** Typed error for every failed API call. status 0 means the request never reached the server. */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;
  /** 422 validation messages keyed by field name (the last element of FastAPI's `loc`). */
  readonly fieldErrors: Record<string, string>;
  readonly retryAfterSeconds?: number;

  constructor(opts: {
    status: number;
    message: string;
    detail?: unknown;
    fieldErrors?: Record<string, string>;
    retryAfterSeconds?: number;
  }) {
    super(opts.message);
    this.name = 'ApiError';
    this.status = opts.status;
    this.detail = opts.detail;
    this.fieldErrors = opts.fieldErrors ?? {};
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }

  get isNetwork() {
    return this.status === 0;
  }
  get isUnauthorized() {
    return this.status === 401;
  }
  get isForbidden() {
    return this.status === 403;
  }
  get isRateLimited() {
    return this.status === 429;
  }
  get isConflict() {
    return this.status === 409;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

interface ValidationItem {
  loc?: (string | number)[];
  msg?: string;
}

const FALLBACK: Record<number, string> = {
  400: 'The request was not accepted.',
  401: 'Your session has ended. Sign in again.',
  403: "You don't have access to this.",
  404: 'Not found.',
  409: 'This conflicts with the current state. Refresh and try again.',
  422: 'Some fields need attention.',
  429: 'Too many requests. Wait a moment and try again.',
  500: 'The server had a problem. Try again shortly.',
  503: 'The service is unavailable right now. Try again shortly.',
};

/**
 * Turns a FastAPI error body into an ApiError.
 * Handles `{detail: string}`, `{detail: [{loc,msg}]}` (422) and `{success:false,message}`.
 */
export function toApiError(status: number, body: unknown, retryAfterHeader?: string | null): ApiError {
  let message = FALLBACK[status] ?? `Request failed (HTTP ${status}).`;
  const fieldErrors: Record<string, string> = {};
  let detail: unknown = body;

  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    detail = b.detail ?? body;
    if (typeof b.detail === 'string' && b.detail.trim()) {
      message = b.detail;
    } else if (Array.isArray(b.detail)) {
      const items = b.detail as ValidationItem[];
      for (const item of items) {
        const loc = (item.loc ?? []).filter((p) => p !== 'body' && p !== 'query' && p !== 'path');
        const field = loc.length ? String(loc[loc.length - 1]) : '';
        if (item.msg) {
          if (field && !fieldErrors[field]) fieldErrors[field] = item.msg;
        }
      }
      const first = items.find((i) => i.msg)?.msg;
      if (first) message = first;
    } else if (typeof b.message === 'string' && b.message.trim()) {
      message = b.message;
    }
  } else if (typeof body === 'string' && body.trim() && body.length < 300) {
    message = body;
  }

  const retry = retryAfterHeader ? Number(retryAfterHeader) : undefined;
  return new ApiError({
    status,
    message,
    detail,
    fieldErrors,
    retryAfterSeconds: Number.isFinite(retry) ? retry : undefined,
  });
}

export function networkError(): ApiError {
  return new ApiError({ status: 0, message: "Can't reach the server. Check your connection and retry." });
}

export function errorMessage(e: unknown): string {
  if (isApiError(e)) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}
