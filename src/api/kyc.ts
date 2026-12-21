import { apiFetch } from './client';
import type { Schemas } from './types';

export type UserKyc = Schemas['AdminKycData'];

const base = '/api/v1/admin/kyc/users';

/** Latest PAN and UPI verification for a user. Never-started users get kyc_status NOT_STARTED. */
export async function getUserKyc(userId: string, signal?: AbortSignal): Promise<UserKyc> {
  const res = await apiFetch<Schemas['AdminKycResponse']>(`${base}/${userId}`, { signal });
  return res.data;
}

/** The DigiLocker PAN PDF. Each call is written to the admin audit log, so fetch it only on request. */
export async function getPanDocument(userId: string): Promise<Blob> {
  const res = await apiFetch<Response>(`${base}/${userId}/pan-document`, { raw: true });
  return res.blob();
}
