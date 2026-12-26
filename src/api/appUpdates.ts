import { apiEnvelope } from './client';
import type { Schemas } from './types';

export type AppUpdatePolicy = Schemas['AppVersionPolicyItem'];
export type AppUpdatePolicyWrite = Schemas['AppVersionPolicyWrite'];
export type AppPlatform = AppUpdatePolicy['platform'];

const base = '/api/v1/admin/app-versions';

export function listAppUpdatePolicies(signal?: AbortSignal) {
  return apiEnvelope<Schemas['AppVersionPolicyListResponse']>(base, { signal });
}

export function saveAppUpdatePolicy(platform: AppPlatform, body: AppUpdatePolicyWrite) {
  return apiEnvelope<Schemas['AppVersionPolicyResponse']>(`${base}/${platform}`, { method: 'PUT', body });
}
