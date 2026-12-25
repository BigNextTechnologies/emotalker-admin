import { apiEnvelope } from './client';
import type { Schemas } from './types';

export type CallDiagnostics = Schemas['AdminCallDiagnosticsData'];
export type DiagnosticLine = Schemas['AdminDiagnosticLine'];
export type DiagnosticSession = Schemas['AdminDiagnosticSession'];
export type DiagnosticParty = Schemas['AdminDiagnosticParty'];

/** Everything both phones recorded during one call, oldest line first. */
export function getCallDiagnostics(callId: string, signal?: AbortSignal) {
  return apiEnvelope<Schemas['AdminCallDiagnosticsResponse']>(`/api/v1/admin/calls/${callId}/diagnostics`, { signal });
}
