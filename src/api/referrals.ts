/**
 * Referral program admin (/api/v1/admin/referrals). Rewards are coins, never rupees.
 * Approving a held referral credits both wallets through the same idempotent path as
 * automatic rewards, so it can never pay twice. Every write and export is audited.
 */
import { apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

export type Referral = Schemas['AdminReferralItem'];
export type ReferralDetail = Schemas['AdminReferralDetail'];
export type ReferralStatus = Referral['status'];
export type ReferralStats = Schemas['AdminReferralStats'];
export type ReferralSettings = Schemas['ReferralSettingsData'];
export type ReferralSettingsUpdate = Schemas['ReferralSettingsUpdate'];
export type ReferralListQuery = QueryOf<'/api/v1/admin/referrals', 'get'>;
export type ReferralSource = NonNullable<ReferralListQuery['source']>;
export type ReferralSort = NonNullable<ReferralListQuery['sort_by']>;
export type QualificationEvent = ReferralSettings['qualification_event'];

export const REFERRAL_STATUSES: ReferralStatus[] = ['pending', 'registered', 'qualified', 'rewarded', 'rejected', 'expired'];
export const REFERRAL_SOURCES: ReferralSource[] = ['install_referrer', 'link', 'manual', 'signup', 'legacy_utm'];
export const QUALIFICATION_EVENTS: QualificationEvent[] = ['paid_call_purchased_coins', 'paid_call', 'first_purchase'];

const base = '/api/v1/admin/referrals';

export async function listReferrals(query: ReferralListQuery, signal?: AbortSignal): Promise<Schemas['AdminReferralList']> {
  return apiFetch<Schemas['AdminReferralList']>(base, { query, signal });
}

export async function getReferral(id: string, signal?: AbortSignal): Promise<ReferralDetail> {
  return apiFetch<ReferralDetail>(`${base}/${id}`, { signal });
}

/** Only for a qualified referral held for review. Credits both rewards. */
export async function approveReferral(id: string): Promise<ReferralDetail> {
  return apiFetch<ReferralDetail>(`${base}/${id}/approve`, { method: 'POST' });
}

/** Internal reason, 3–60 characters, never shown to users. Rewarded referrals can't be rejected. */
export async function rejectReferral(id: string, reason: string): Promise<ReferralDetail> {
  const body: Schemas['AdminReferralRejectRequest'] = { reason };
  return apiFetch<ReferralDetail>(`${base}/${id}/reject`, { method: 'POST', body });
}

export async function getReferralStats(query: QueryOf<'/api/v1/admin/referrals/stats', 'get'>, signal?: AbortSignal): Promise<ReferralStats> {
  return apiFetch<ReferralStats>(`${base}/stats`, { query, signal });
}

export async function getReferralSettings(signal?: AbortSignal): Promise<ReferralSettings> {
  return apiFetch<ReferralSettings>(`${base}/settings`, { signal });
}

/** Changes only the fields sent. null clears max_referrals_per_user and the campaign dates. */
export async function updateReferralSettings(body: ReferralSettingsUpdate): Promise<ReferralSettings> {
  return apiFetch<ReferralSettings>(`${base}/settings`, { method: 'PATCH', body });
}

/** The server writes each export to the audit log. */
export async function exportReferralsCsv(query: QueryOf<'/api/v1/admin/referrals/export.csv', 'get'>): Promise<Blob> {
  const res = await apiFetch<Response>(`${base}/export.csv`, { query, raw: true });
  return res.blob();
}
