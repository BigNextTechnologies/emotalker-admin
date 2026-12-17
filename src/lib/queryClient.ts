import { QueryClient } from '@tanstack/react-query';
import { isApiError } from '@/api/errors';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Retry only network blips and 5xx, never 4xx (401 is handled by apiFetch).
        retry: (count, error) => count < 2 && (!isApiError(error) || error.isNetwork || error.status >= 500),
      },
      mutations: { retry: false },
    },
  });
}
