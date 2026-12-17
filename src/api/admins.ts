import { apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

export type AdminAccount = Schemas['AdminPublic'];
export type AuditEntry = Schemas['AuditEntry'];
export type AuditQuery = QueryOf<'/api/v1/admin/audit-logs', 'get'>;

export function listAdmins(signal?: AbortSignal) {
  return apiFetch<AdminAccount[]>('/api/v1/admin/admins', { signal });
}

export function createAdmin(body: Schemas['AdminCreate']) {
  return apiFetch<AdminAccount>('/api/v1/admin/admins', { method: 'POST', body });
}

export function updateAdmin(id: string, body: Schemas['AdminUpdate']) {
  return apiFetch<AdminAccount>(`/api/v1/admin/admins/${id}`, { method: 'PATCH', body });
}

export function resetAdminPassword(id: string, body: Schemas['PasswordReset']) {
  return apiFetch<Schemas['MessageResponse']>(`/api/v1/admin/admins/${id}/password-reset`, { method: 'POST', body });
}

export function listAuditLogs(query: AuditQuery, signal?: AbortSignal) {
  return apiFetch<AuditEntry[]>('/api/v1/admin/audit-logs', { query, signal });
}
