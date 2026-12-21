/**
 * Referral program (/api/v1/admin/referrals).
 * Settings are live: reward amounts apply to rewards credited from now on. Approving a held
 * referral credits both users once; the backend refuses a second approval with 409.
 */
import { apiFetch } from './client';
import type { BodyOf, QueryOf, Schemas } from './types';

export type ReferralSettings = Schemas['ReferralSettingsData'];
export type ReferralSettingsUpdate = BodyOf<'/api/v1/admin/referrals/settings', 'patch'>;
export type ReferralItem = Schemas['AdminReferralItem'];
export type ReferralDetail = Schemas['AdminReferralDetail'];
export type ReferralList = Schemas['AdminReferralList'];
export type ReferralStats = Schemas['AdminReferralStats'];
export type ReferralStatus = ReferralItem['status'];
export type ReferralListQuery = QueryOf<'/api/v1/admin/referrals', 'get'>;
export type QualificationEvent = ReferralSettings['qualification_event'];

export const REFERRAL_STATUSES: ReferralStatus[] = ['registered', 'qualified', 'rewarded', 'rejected', 'expired', 'pending'];
export const ATTRIBUTION_SOURCES = ['install_referrer', 'link', 'manual', 'signup'] as const;

const base = '/api/v1/admin/referrals';

export function getReferralSettings(signal?: AbortSignal) {
  return apiFetch<ReferralSettings>(`${base}/settings`, { signal });
}

export function updateReferralSettings(body: ReferralSettingsUpdate) {
  return apiFetch<ReferralSettings>(`${base}/settings`, { method: 'PATCH', body });
}

export function getReferralStats(query: QueryOf<'/api/v1/admin/referrals/stats', 'get'>, signal?: AbortSignal) {
  return apiFetch<ReferralStats>(`${base}/stats`, { query, signal });
}

export function listReferrals(query: ReferralListQuery, signal?: AbortSignal) {
  return apiFetch<ReferralList>(base, { query, signal });
}

export function getReferral(id: string, signal?: AbortSignal) {
  return apiFetch<ReferralDetail>(`${base}/${id}`, { signal });
}

/** Credits both users once. Only for referrals held for review (status qualified). */
export function approveReferral(id: string) {
  return apiFetch<ReferralDetail>(`${base}/${id}/approve`, { method: 'POST' });
}

/** Internal reason; users never see it. Rewarded referrals cannot be rejected. */
export function rejectReferral(id: string, reason: string) {
  const body: Schemas['AdminReferralRejectRequest'] = { reason };
  return apiFetch<ReferralDetail>(`${base}/${id}/reject`, { method: 'POST', body });
}

/** Same filters as the list; returns the CSV as a Blob. */
export async function exportReferrals(query: Omit<ReferralListQuery, 'page' | 'limit'>): Promise<Blob> {
  const res = await apiFetch<Response>(`${base}/export.csv`, { query, raw: true });
  return res.blob();
}
