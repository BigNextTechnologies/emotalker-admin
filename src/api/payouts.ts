/**
 * Host earnings and payouts. All amounts are rupees (₹), never coins.
 * - /admin/payouts: hosts' payout requests. Approving sends real money through Cashfree Payouts.
 * - /admin/host-earnings: read-only balances per host and each host's earnings ledger.
 */
import { apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

export type Payout = Schemas['AdminPayoutData'];
export type PayoutStatus = Payout['status'];
export type PayoutPagination = Schemas['Pagination'];
export type HostEarningsRow = Schemas['HostEarningsRow'];
export type HostEarningsList = Schemas['HostEarningsListData'];
export type HostEarningsDetail = Schemas['HostEarningsDetailData'];
export type HostEarningEntry = Schemas['HostEarningEntry'];
export type HostEarningsSort = NonNullable<QueryOf<'/api/v1/admin/host-earnings', 'get'>['sort']>;

export const PAYOUT_STATUSES: PayoutStatus[] = ['PENDING_APPROVAL', 'PROCESSING', 'PAID', 'FAILED', 'REJECTED', 'CANCELLED', 'REVERSED'];

const payouts = '/api/v1/admin/payouts';
const earnings = '/api/v1/admin/host-earnings';

export async function listPayouts(query: QueryOf<'/api/v1/admin/payouts', 'get'>, signal?: AbortSignal) {
  const res = await apiFetch<Schemas['AdminPayoutListResponse']>(payouts, { query, signal });
  return { items: res.data, pagination: res.pagination };
}

export async function getPayout(id: string, signal?: AbortSignal): Promise<Payout> {
  return (await apiFetch<Schemas['AdminPayoutResponse']>(`${payouts}/${id}`, { signal })).data;
}

/** Sends the money. The result is PROCESSING, PAID or FAILED; FAILED returns the amount to the host. */
export async function approvePayout(id: string): Promise<Payout> {
  return (await apiFetch<Schemas['AdminPayoutResponse']>(`${payouts}/${id}/approve`, { method: 'POST' })).data;
}

/** The host sees the reason. */
export async function rejectPayout(id: string, reason: string): Promise<Payout> {
  const body: Schemas['PayoutRejectRequest'] = { reason };
  return (await apiFetch<Schemas['AdminPayoutResponse']>(`${payouts}/${id}/reject`, { method: 'POST', body })).data;
}

/** Re-checks the transfer with Cashfree. Never resends money. */
export async function refreshPayout(id: string): Promise<Payout> {
  return (await apiFetch<Schemas['AdminPayoutResponse']>(`${payouts}/${id}/refresh`, { method: 'POST' })).data;
}

export async function listHostEarnings(query: QueryOf<'/api/v1/admin/host-earnings', 'get'>, signal?: AbortSignal): Promise<HostEarningsList> {
  return (await apiFetch<Schemas['HostEarningsListResponse']>(earnings, { query, signal })).data;
}

/** 404 when the user has no host profile. */
export async function getHostEarnings(userId: string, signal?: AbortSignal): Promise<HostEarningsDetail> {
  return (await apiFetch<Schemas['HostEarningsDetailResponse']>(`${earnings}/${userId}`, { signal })).data;
}

export async function listHostEarningEntries(
  userId: string,
  query: QueryOf<'/api/v1/admin/host-earnings/{user_id}/entries', 'get'>,
  signal?: AbortSignal,
) {
  const res = await apiFetch<Schemas['HostEarningEntriesResponse']>(`${earnings}/${userId}/entries`, { query, signal });
  return { items: res.data, pagination: res.pagination };
}
