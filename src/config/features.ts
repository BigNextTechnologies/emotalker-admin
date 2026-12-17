import { env } from './env';

/**
 * Feature flags. Both default to off.
 * - reports: moderation pages. The backend still guards /admin/reports with app-user tokens
 *   (see BACKEND_GAPS.md #2), so with an admin-panel token they answer 401/403.
 * - payouts: typed API stubs for the planned host payout endpoints (BACKEND_GAPS.md #7).
 *   The Payouts "Coming soon" page shows regardless; the flag only enables the stubs.
 */
export const features = {
  reports: env.featureReports,
  payouts: env.featurePayouts,
} as const;

export type Feature = keyof typeof features;
