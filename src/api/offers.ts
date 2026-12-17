import { apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

// Offer routes return their models directly (no {success,message,data} envelope).
const base = '/api/v1/admin/offers';

export type OfferAnalytics = Schemas['OfferAnalyticsData'];
export type OfferSettings = Schemas['OfferSettingsData'];
export type OfferSettingsUpdate = Schemas['OfferSettingsUpdate'];
export type OfferRule = Schemas['OfferRuleData'];
export type OfferRuleUpdate = Schemas['OfferRuleUpdate'];
export type Campaign = Schemas['PromotionalOfferData'];
export type UserOffer = Schemas['AdminUserOfferData'];
export type UserOfferPage = Schemas['AdminUserOfferPage'];
export type OfferEvent = Schemas['OfferEventData'];
export type OfferPreview = Schemas['OfferUserPreviewData'];
export type OfferGeneration = Schemas['OfferGenerationData'];

export const getAnalytics = (query: QueryOf<`${typeof base}/analytics`, 'get'>, signal?: AbortSignal) =>
  apiFetch<OfferAnalytics>(`${base}/analytics`, { query, signal });

export const getSettings = (signal?: AbortSignal) => apiFetch<OfferSettings>(`${base}/settings`, { signal });

export const updateSettings = (body: OfferSettingsUpdate) =>
  apiFetch<OfferSettings>(`${base}/settings`, { method: 'PATCH', body });

export const listRules = (signal?: AbortSignal) => apiFetch<OfferRule[]>(`${base}/rules`, { signal });

export const updateRule = (ruleKey: string, body: OfferRuleUpdate) =>
  apiFetch<OfferRule>(`${base}/rules/${encodeURIComponent(ruleKey)}`, { method: 'PATCH', body });

export const listCampaigns = (query: QueryOf<`${typeof base}/campaigns`, 'get'>, signal?: AbortSignal) =>
  apiFetch<Campaign[]>(`${base}/campaigns`, { query, signal });

export const updateCampaign = (id: string, body: Schemas['PromotionalOfferUpdate']) =>
  apiFetch<Campaign>(`${base}/campaigns/${id}`, { method: 'PATCH', body });

export const listUserOffers = (query: QueryOf<`${typeof base}/user-offers`, 'get'>, signal?: AbortSignal) =>
  apiFetch<UserOfferPage>(`${base}/user-offers`, { query, signal });

export const listOfferEvents = (offerId: string, signal?: AbortSignal) =>
  apiFetch<OfferEvent[]>(`${base}/user-offers/${offerId}/events`, { signal });

export const previewUserOffers = (userId: string, signal?: AbortSignal) =>
  apiFetch<OfferPreview>(`${base}/users/${userId}/preview`, { signal });

export const generateUserOffer = (userId: string) =>
  apiFetch<OfferGeneration>(`${base}/users/${userId}/generate`, { method: 'POST' });
