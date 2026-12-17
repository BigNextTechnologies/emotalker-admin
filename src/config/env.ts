const raw = import.meta.env;

function bool(value: string | undefined): boolean {
  return value === 'true' || value === '1';
}

export const env = {
  apiBaseUrl: (raw.VITE_API_BASE_URL ?? '').replace(/\/$/, ''),
  envLabel: (raw.VITE_ENV_LABEL ?? '').trim().toUpperCase(),
  useMocks: raw.DEV && bool(raw.VITE_USE_MOCKS),
  featureReports: bool(raw.VITE_FEATURE_REPORTS),
  featurePayouts: bool(raw.VITE_FEATURE_PAYOUTS),
};
