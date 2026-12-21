import { env } from './env';

/**
 * Feature flags. Off by default.
 * - reports: moderation pages. The backend still guards /admin/reports with app-user tokens
 *   (see BACKEND_GAPS.md #2), so with an admin-panel token they answer 401/403.
 */
export const features = {
  reports: env.featureReports,
} as const;

export type Feature = keyof typeof features;
