import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { buildRoutes } from '@/App';
import { createQueryClient } from '@/lib/queryClient';
import { setTokens } from '@/api/session';
import { db } from '@/mocks/server';
import type { Role } from '@/auth/permissions';

/** Sign in as the first active mock admin with this role (tokens issued by the mock backend). */
export function signInAs(role: Role) {
  const admin = db.admins.find((a) => a.role === role && a.is_active)!;
  setTokens(db.issue(admin.id));
  return admin;
}

export function renderApp(path: string) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 0 } });
  const router = createMemoryRouter(buildRoutes(queryClient), { initialEntries: [path] });
  const utils = render(<RouterProvider router={router} />);
  return { ...utils, router, queryClient };
}
