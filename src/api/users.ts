import { apiEnvelope, apiFetch } from './client';
import type { QueryOf, Schemas } from './types';

export type UserListQuery = QueryOf<'/api/v1/admin/users', 'get'>;
export type UserListItem = Schemas['AdminAppUserListItem'];
export type UserListData = Schemas['AdminAppUserListData'];
export type UserDetail = Schemas['AdminAppUserDetail'];
export type UserCall = Schemas['AdminUserCallItem'];
export type UserTransaction = Schemas['AdminUserTransactionItem'];
export type UserUpdate = Schemas['AdminUserUpdateRequest'];
export type Pagination = Schemas['CallHistoryPagination'];

const base = '/api/v1/admin/users';

export function listUsers(query: UserListQuery, signal?: AbortSignal) {
  return apiEnvelope<Schemas['AdminAppUserListResponse']>(base, { query, signal });
}

/** Same filters as the list; returns the CSV as a Blob. */
export async function exportUsers(query: Omit<UserListQuery, 'page' | 'limit'>): Promise<Blob> {
  const res = await apiFetch<Response>(`${base}/export`, {
    query,
    raw: true,
  });
  return res.blob();
}

export function getUser(id: string, signal?: AbortSignal) {
  return apiEnvelope<Schemas['AdminAppUserDetailResponse']>(`${base}/${id}`, { signal });
}

export function getUserCalls(id: string, query: QueryOf<'/api/v1/admin/users/{user_id}/calls', 'get'>, signal?: AbortSignal) {
  return apiEnvelope<Schemas['AdminUserCallResponse']>(`${base}/${id}/calls`, { query, signal });
}

export function getUserTransactions(
  id: string,
  query: QueryOf<'/api/v1/admin/users/{user_id}/transactions', 'get'>,
  signal?: AbortSignal,
) {
  return apiEnvelope<Schemas['AdminUserTransactionResponse']>(`${base}/${id}/transactions`, { query, signal });
}

export function updateUser(id: string, body: UserUpdate) {
  return apiEnvelope<Schemas['AdminUserMutationResponse']>(`${base}/${id}`, { method: 'PATCH', body });
}

export function blockUser(id: string, body: Schemas['AdminUserBlockRequest']) {
  return apiEnvelope<Schemas['AdminUserMutationResponse']>(`${base}/${id}/block`, { method: 'POST', body });
}

/** The spec defines no request body for unblock. */
export function unblockUser(id: string) {
  return apiEnvelope<Schemas['AdminUserMutationResponse']>(`${base}/${id}/unblock`, { method: 'POST' });
}

export async function deleteUser(id: string) {
  const res = await apiFetch<Schemas['AdminUserDeleteResponse']>(`${base}/${id}`, { method: 'DELETE' });
  return { message: res.message };
}
