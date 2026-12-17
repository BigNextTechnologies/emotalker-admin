import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

type Parser<T> = (raw: string | null) => T;

export const str: Parser<string | undefined> = (r) => r || undefined;
export const int =
  (fallback: number, opts: { min?: number; max?: number; allowed?: readonly number[] } = {}): Parser<number> =>
  (r) => {
    const n = r ? Number.parseInt(r, 10) : NaN;
    if (!Number.isFinite(n)) return fallback;
    if (opts.allowed && !opts.allowed.includes(n)) return fallback;
    if (opts.min !== undefined && n < opts.min) return fallback;
    if (opts.max !== undefined && n > opts.max) return fallback;
    return n;
  };
export const oneOf =
  <const V extends string>(values: readonly V[]): Parser<V | undefined> =>
  (r) =>
    values.includes(r as V) ? (r as V) : undefined;
export const oneOfDefault =
  <const V extends string>(values: readonly V[], fallback: V): Parser<V> =>
  (r) =>
    values.includes(r as V) ? (r as V) : fallback;
export const bool: Parser<boolean | undefined> = (r) => (r === 'true' ? true : r === 'false' ? false : undefined);
export const date: Parser<string | undefined> = (r) => (r && /^\d{4}-\d{2}-\d{2}$/.test(r) ? r : undefined);
export const dateTime: Parser<string | undefined> = (r) => (r && !Number.isNaN(Date.parse(r)) ? r : undefined);

type Schema = Record<string, Parser<unknown>>;
type Values<S extends Schema> = { [K in keyof S]: ReturnType<S[K]> };

/**
 * Typed URL search-param state. Every filter lives in the URL so views are shareable.
 * `set` drops empty values and resets `page` to 1 unless the update sets page itself.
 */
export function useUrlState<S extends Schema>(schema: S) {
  const [params, setParams] = useSearchParams();

  const values = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const [k, parse] of Object.entries(schema)) out[k] = parse(params.get(k));
    return out as Values<S>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const set = useCallback(
    (patch: Partial<{ [K in keyof S]: ReturnType<S[K]> | null }>, opts: { replace?: boolean } = {}) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === undefined || v === null || v === '') next.delete(k);
            else next.set(k, String(v));
          }
          if (!('page' in patch) && 'page' in schema) next.delete('page');
          return next;
        },
        { replace: opts.replace },
      );
    },
    [setParams, schema],
  );

  const reset = useCallback(() => setParams(new URLSearchParams()), [setParams]);
  return [values, set, reset] as const;
}
