/**
 * Marketing referral campaigns (/api/v1/admin/marketing/campaigns).
 *
 * Each campaign has its own code, links, print batches, rewards (coins), qualification
 * rule and limits, separate from friends' referrals. A referral keeps the rewards and
 * rules it joined under, so editing a campaign never changes what earlier sign-ups earn.
 * Every write and export is audited by the server.
 */
import { apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

export type Campaign = Schemas['MarketingCampaignData'];
export type CampaignListItem = Schemas['MarketingCampaignListItem'];
export type CampaignList = Schemas['MarketingCampaignList'];
export type CampaignCreate = Schemas['MarketingCampaignCreate'];
export type CampaignUpdate = Schemas['MarketingCampaignUpdate'];
export type CampaignAnalytics = Schemas['CampaignAnalytics'];
export type CampaignBatch = Schemas['BatchData'];
export type CampaignExpense = Schemas['ExpenseData'];
export type CampaignEventList = Schemas['CampaignEventList'];
export type CodeAvailability = Schemas['CodeAvailability'];
export type CampaignStatus = Campaign['status'];
export type CampaignType = Campaign['campaign_type'];
export type RecipientMode = Campaign['reward_recipient_mode'];
export type CampaignQualification = Campaign['qualification_event'];
export type CampaignListQuery = QueryOf<'/api/v1/admin/marketing/campaigns', 'get'>;
export type AnalyticsGroup = NonNullable<QueryOf<'/api/v1/admin/marketing/campaigns/{campaign_id}/analytics', 'get'>['group_by']>;
export type CampaignAction = 'activate' | 'pause' | 'complete' | 'archive';

export const CAMPAIGN_STATUSES: CampaignStatus[] = ['draft', 'active', 'paused', 'completed', 'archived'];
export const CAMPAIGN_TYPES: CampaignType[] = ['qr_marketing', 'influencer', 'social_media', 'college', 'affiliate', 'offline', 'other'];
export const RECIPIENT_MODES: RecipientMode[] = ['designated_account', 'beneficiary_account', 'none'];
export const CAMPAIGN_QUALIFICATIONS: CampaignQualification[] = ['paid_call_purchased_coins', 'paid_call', 'first_purchase', 'registration'];

/** Which lifecycle actions the server allows from each status (archived is final). */
export const ALLOWED_ACTIONS: Record<CampaignStatus, CampaignAction[]> = {
  draft: ['activate', 'archive'],
  active: ['pause', 'complete', 'archive'],
  paused: ['activate', 'complete', 'archive'],
  completed: ['activate', 'archive'],
  archived: [],
};

/** Same rule as the server: 3–40 letters, digits, - or _, and never a user's 10-hex-character shape. */
export const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;
export const USER_CODE_RE = /^[0-9A-F]{10}$/;
export const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,59}$/;
export const UTM_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const base = '/api/v1/admin/marketing/campaigns';
const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

export async function listCampaigns(query: CampaignListQuery, signal?: AbortSignal): Promise<CampaignList> {
  return apiFetch<CampaignList>(base, { query, signal });
}

export async function getCampaign(id: string, signal?: AbortSignal): Promise<Campaign> {
  return apiFetch<Campaign>(one(id), { signal });
}

/** Creates a draft. Nothing is accepted until it is activated. */
export async function createCampaign(body: CampaignCreate): Promise<Campaign> {
  return apiFetch<Campaign>(base, { method: 'POST', body });
}

/** Changes only the fields sent; applies to referrals accepted afterwards. */
export async function updateCampaign(id: string, body: CampaignUpdate): Promise<Campaign> {
  return apiFetch<Campaign>(one(id), { method: 'PATCH', body });
}

export async function campaignAction(id: string, action: CampaignAction): Promise<Campaign> {
  return apiFetch<Campaign>(`${one(id)}/${action}`, { method: 'POST' });
}

export async function checkCode(code: string, campaignId?: string, signal?: AbortSignal): Promise<CodeAvailability> {
  return apiFetch<CodeAvailability>(`${base}/code-availability`, { query: { code, campaign_id: campaignId }, signal });
}

/** Draft or paused only. The old code stops working and is never reused. */
export async function changeCode(id: string, referralCode?: string): Promise<Campaign> {
  return apiFetch<Campaign>(`${one(id)}/code`, { method: 'POST', body: referralCode ? { referral_code: referralCode } : {} });
}

export async function addBatch(id: string, body: Schemas['BatchCreate']): Promise<CampaignBatch> {
  return apiFetch<CampaignBatch>(`${one(id)}/batches`, { method: 'POST', body });
}

export async function updateBatch(id: string, batchId: string, body: Schemas['BatchUpdate']): Promise<CampaignBatch> {
  return apiFetch<CampaignBatch>(`${one(id)}/batches/${encodeURIComponent(batchId)}`, { method: 'PATCH', body });
}

export async function addExpense(id: string, body: Schemas['ExpenseCreate']): Promise<CampaignExpense> {
  return apiFetch<CampaignExpense>(`${one(id)}/expenses`, { method: 'POST', body });
}

export async function voidExpense(id: string, expenseId: string, reason: string): Promise<CampaignExpense> {
  return apiFetch<CampaignExpense>(`${one(id)}/expenses/${encodeURIComponent(expenseId)}/void`, { method: 'POST', body: { reason } });
}

export async function getCampaignAnalytics(
  id: string,
  query: QueryOf<'/api/v1/admin/marketing/campaigns/{campaign_id}/analytics', 'get'>,
  signal?: AbortSignal,
): Promise<CampaignAnalytics> {
  return apiFetch<CampaignAnalytics>(`${one(id)}/analytics`, { query, signal });
}

export async function listCampaignEvents(
  id: string,
  query: QueryOf<'/api/v1/admin/marketing/campaigns/{campaign_id}/events', 'get'>,
  signal?: AbortSignal,
): Promise<CampaignEventList> {
  return apiFetch<CampaignEventList>(`${one(id)}/events`, { query, signal });
}

export async function listCampaignReferrals(
  id: string,
  query: QueryOf<'/api/v1/admin/marketing/campaigns/{campaign_id}/referrals', 'get'>,
  signal?: AbortSignal,
): Promise<Schemas['AdminReferralList']> {
  return apiFetch<Schemas['AdminReferralList']>(`${one(id)}/referrals`, { query, signal });
}

/** The server writes each export to the audit log. */
export async function exportCampaignCsv(id: string, query: QueryOf<'/api/v1/admin/marketing/campaigns/{campaign_id}/export.csv', 'get'>): Promise<Blob> {
  const res = await apiFetch<Response>(`${one(id)}/export.csv`, { query, raw: true });
  return res.blob();
}
