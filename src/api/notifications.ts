import { apiEnvelope } from './client';
import type { Schemas } from './types';

export type Notification = Schemas['PushBroadcastItem'];
export type NotificationCreate = Schemas['PushBroadcastCreate'];
export type NotificationAudience = Schemas['PushAudience'];
export type AudienceCount = Schemas['PushAudienceCount'];
export type NotificationPage = Schemas['PushBroadcastPage'];
export type LinkOption = Schemas['PushLinkOption'];

const base = '/api/v1/admin/notifications';

export function listNotifications(query: { page: number; limit: number }, signal?: AbortSignal) {
  return apiEnvelope<Schemas['PushBroadcastListResponse']>(base, { query, signal });
}

export function getNotification(id: string, signal?: AbortSignal) {
  return apiEnvelope<Schemas['PushBroadcastResponse']>(`${base}/${id}`, { signal });
}

export function notificationLinks(signal?: AbortSignal) {
  return apiEnvelope<Schemas['PushLinksResponse']>(`${base}/links`, { signal });
}

/** Counts who a notification would reach. Sends nothing. */
export function countAudience(body: NotificationAudience, signal?: AbortSignal) {
  return apiEnvelope<Schemas['PushAudienceResponse']>(`${base}/audience`, { method: 'POST', body, signal });
}

export function sendNotification(body: NotificationCreate) {
  return apiEnvelope<Schemas['PushBroadcastResponse']>(base, { method: 'POST', body });
}
