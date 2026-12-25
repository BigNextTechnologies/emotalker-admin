import type { Schemas } from '@/api/types';

const CALLER_SESSION = 'a1b2c3d4-0000-4000-8000-000000000001';
const HOST_SESSION = 'a1b2c3d4-0000-4000-8000-000000000002';
const HOST_ID = 'h0000000-0000-4000-8000-000000000001';

/** Two phones in one call: the host's phone never gets the microphone. */
export function seedCallDiagnostics(callId: string, callerId: string): Schemas['AdminCallDiagnosticsData'] {
  const t = (s: number) => new Date(Date.UTC(2026, 11, 24, 12, 30, s)).toISOString();
  const line = (seq: number, role: 'caller' | 'host', s: number, level: string, category: string, message: string, details: Record<string, unknown> | null = null) => ({
    id: `d0000000-0000-4000-8000-${String(seq + (role === 'host' ? 100 : 0)).padStart(12, '0')}`,
    session_id: role === 'caller' ? CALLER_SESSION : HOST_SESSION,
    role,
    seq,
    level,
    category,
    message,
    details,
    logged_at: t(s),
    received_at: t(s + 4),
  });
  return {
    call_id: callId,
    call_type: 'video',
    status: 'ended',
    end_reason: 'caller_hangup',
    created_at: t(0),
    connected_at: t(6),
    ended_at: t(40),
    caller: { user_id: callerId, name: 'Asha Nair', email: 'asha@example.com' },
    host: { user_id: HOST_ID, name: 'Host One', email: 'host1@example.com' },
    sessions: [
      { session_id: CALLER_SESSION, role: 'caller', user_id: callerId, platform: 'ios', os_version: 'iOS 26.2', app_version: '1.0.0+80', device_model: 'Apple iPhone18,3', first_logged_at: t(0), last_logged_at: t(40), line_count: 3, error_count: 0, warning_count: 0 },
      { session_id: HOST_SESSION, role: 'host', user_id: HOST_ID, platform: 'android', os_version: 'Android 15 (API 35)', app_version: '1.0.0+78', device_model: 'samsung SM-A155F', first_logged_at: t(2), last_logged_at: t(9), line_count: 3, error_count: 1, warning_count: 0 },
    ],
    lines: [
      line(1, 'caller', 0, 'info', 'call', 'Call screen opened: started_here=true, call_type=video.'),
      line(1, 'host', 2, 'info', 'permission', 'Permissions before asking: microphone=denied, camera=granted'),
      line(2, 'caller', 6, 'info', 'livekit', 'Connected to LiveKit room.'),
      line(2, 'host', 7, 'error', 'permission', 'Permissions for the call: microphone=not allowed, camera=allowed'),
      line(3, 'host', 9, 'info', 'lifecycle', 'Call screen closed.'),
      line(3, 'caller', 40, 'info', 'call', 'Call screen closed.', { reason: 'caller_hangup' }),
    ],
    truncated: false,
  };
}
