import { apiEnvelope } from './client';
import type { QueryOf, Schemas } from './types';

// NOTE: these routes currently require an *app-user* token with role "admin", not the
// admin-panel token (BACKEND_GAPS.md #2). We never refresh-and-retry their 401s, because the
// refresh would succeed and the retry would still fail.
const base = '/api/v1/admin/reports';
const opts = { retryOn401: false } as const;

export type ReportListQuery = QueryOf<'/api/v1/admin/reports', 'get'>;
export type ReportListItem = Schemas['AdminReportListItem'];
export type ReportDetail = Schemas['AdminReportDetail'];
export type ReportAction = Schemas['ReportModerationActionData'];
export type ReportPagination = Schemas['ReportPagination'];
export type ReportUpdate = Schemas['AdminReportUpdate'];
export type ModerationRequest = Schemas['ReportModerationRequest'];

export async function listReports(query: ReportListQuery, signal?: AbortSignal) {
  // List responses put `pagination` beside `data` (not inside it).
  const { data, raw } = await apiEnvelope<Schemas['AdminReportListResponse']>(base, { ...opts, query, signal });
  return { items: data, pagination: raw.pagination };
}

export function getReport(id: string, signal?: AbortSignal) {
  return apiEnvelope<Schemas['AdminReportDetailResponse']>(`${base}/${id}`, { ...opts, signal });
}

export function updateReport(id: string, body: ReportUpdate) {
  return apiEnvelope<Schemas['AdminReportUpdateResponse']>(`${base}/${id}`, { ...opts, method: 'PATCH', body });
}

export function moderateReport(id: string, body: ModerationRequest) {
  return apiEnvelope<Schemas['ReportModerationResponse']>(`${base}/${id}/moderate`, { ...opts, method: 'POST', body });
}

export async function listReportActions(id: string, query: { page?: number; limit?: number }, signal?: AbortSignal) {
  const { data, raw } = await apiEnvelope<Schemas['ReportModerationHistoryResponse']>(`${base}/${id}/actions`, {
    ...opts,
    query,
    signal,
  });
  return { items: data, pagination: raw.pagination };
}
