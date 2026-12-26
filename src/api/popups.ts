import { apiEnvelope } from './client';
import type { Schemas } from './types';

export type Popup = Schemas['AppPopupItem'];
export type PopupWrite = Schemas['AppPopupWrite'];
export type PopupPage = Schemas['AppPopupPage'];

const base = '/api/v1/admin/popups';

export function listPopups(query: { page: number; limit: number }, signal?: AbortSignal) {
  return apiEnvelope<Schemas['AppPopupListResponse']>(base, { query, signal });
}

export function createPopup(body: PopupWrite) {
  return apiEnvelope<Schemas['AppPopupResponse']>(base, { method: 'POST', body });
}

export function updatePopup(id: string, body: PopupWrite) {
  return apiEnvelope<Schemas['AppPopupResponse']>(`${base}/${id}`, { method: 'PUT', body });
}

export function deletePopup(id: string) {
  return apiEnvelope<Schemas['AppPopupDeleteResponse']>(`${base}/${id}`, { method: 'DELETE' });
}
