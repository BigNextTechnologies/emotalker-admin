/**
 * Host payouts: PLANNED, NOT BUILT. The backend has no payout admin endpoints yet
 * (BACKEND_GAPS.md #7). These typed stubs describe the endpoints the panel expects so the
 * pages can be built against them once they exist. All amounts are rupees, never coins.
 *
 * They are behind the `payouts` feature flag. With the flag off every call rejects without a
 * network request. Fake data exists only in MSW mocks (dev and tests), never in production builds.
 */
import { features } from '@/config/features';
import { apiFetch } from './client';
import { ApiError } from './errors';

const base = '/api/v1/admin/payouts';

export type PayoutStatus = 'scheduled' | 'processing' | 'paid' | 'failed';

// TODO(payouts): replace these hand-written types with generated ones once the spec has them.
export interface FlaggedHost {
  host_id: string;
  host_name: string | null;
  flag_reason: string;
  withheld_amount_inr: string;
  flagged_at: string;
}

export interface Payout {
  id: string;
  host_id: string;
  host_name: string | null;
  run_id: string;
  gross_amount_inr: string;
  tds_amount_inr: string;
  net_amount_inr: string;
  status: PayoutStatus;
  failure_reason: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface PayoutPage {
  items: Payout[];
  page: number;
  limit: number;
  total: number;
}

export interface PayoutRun {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  period_start: string;
  period_end: string;
  created_at: string;
}

function guard() {
  if (!features.payouts) {
    throw new ApiError({ status: 501, message: 'Payouts are not available yet.' });
  }
}

// TODO(payouts): GET /api/v1/admin/payouts/flagged-hosts
export async function listFlaggedHosts(signal?: AbortSignal): Promise<FlaggedHost[]> {
  guard();
  return apiFetch<FlaggedHost[]>(`${base}/flagged-hosts`, { signal });
}

// TODO(payouts): POST /api/v1/admin/payouts/hosts/{host_id}/withhold  { reason }
export async function withholdEarnings(hostId: string, reason: string): Promise<void> {
  guard();
  await apiFetch(`${base}/hosts/${hostId}/withhold`, { method: 'POST', body: { reason } });
}

// TODO(payouts): POST /api/v1/admin/payouts/hosts/{host_id}/release  { reason }
export async function releaseEarnings(hostId: string, reason: string): Promise<void> {
  guard();
  await apiFetch(`${base}/hosts/${hostId}/release`, { method: 'POST', body: { reason } });
}

// TODO(payouts): GET /api/v1/admin/payouts?status&page&limit
export async function listPayouts(
  query: { status?: PayoutStatus; page?: number; limit?: number },
  signal?: AbortSignal,
): Promise<PayoutPage> {
  guard();
  return apiFetch<PayoutPage>(base, { query, signal });
}

// TODO(payouts): POST /api/v1/admin/payouts/runs  { period_start, period_end }
export async function triggerPayoutRun(body: { period_start: string; period_end: string }): Promise<PayoutRun> {
  guard();
  return apiFetch<PayoutRun>(`${base}/runs`, { method: 'POST', body });
}
