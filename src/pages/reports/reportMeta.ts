import type { ModerationAction, ReportReason, ReportStatus } from '@/api/types';

export const REPORT_STATUSES: ReportStatus[] = ['pending', 'under_review', 'resolved', 'dismissed'];
// underage_user first: it's a child-safety report.
export const REPORT_REASONS: ReportReason[] = ['underage_user', 'harassment', 'abusive_language', 'inappropriate_behavior', 'spam', 'fraud', 'fake_profile', 'other'];
export const MODERATION_ACTIONS: { value: ModerationAction; label: string; hint: string }[] = [
  { value: 'warning', label: 'Warn the user', hint: 'Sends a warning and resolves the report.' },
  { value: 'temporary_suspension', label: 'Suspend until…', hint: 'Suspends the account until the date you pick.' },
  { value: 'permanent_deactivation', label: 'Deactivate permanently', hint: 'Switches the account off for good.' },
  { value: 'dismiss', label: 'Dismiss', hint: 'No violation found.' },
  { value: 'close', label: 'Close', hint: 'Close without further action.' },
];

/** Within pending reports, child-safety reports come first. Stable otherwise. */
export function sortReports<T extends { status: string; reason: string }>(items: T[]): T[] {
  const rank = (r: T) => (r.status === 'pending' && r.reason === 'underage_user' ? 0 : 1);
  return items.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r);
}

/** datetime-local value (interpreted as IST) → ISO with +05:30. */
export function istLocalToIso(local: string): string {
  return `${local.length === 16 ? `${local}:00` : local}+05:30`;
}
