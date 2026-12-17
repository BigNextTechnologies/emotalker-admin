import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider';
import type { Permission } from './permissions';

/** Renders children only if the signed-in admin's role has the permission. */
export function Can({ permission, children, fallback = null }: { permission: Permission; children: ReactNode; fallback?: ReactNode }) {
  const { can } = useAuth();
  return <>{can(permission) ? children : fallback}</>;
}
