import { useQuery } from '@tanstack/react-query';
import { Check, LogOut } from 'lucide-react';
import { getMe } from '@/api/auth';
import { useAuth } from '@/auth/AuthProvider';
import { PERMISSION_DESCRIPTIONS, permissionsFor, roleLabel } from '@/auth/permissions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/common/PageHeader';
import { ActivePill, Pill } from '@/components/common/Pill';
import { IdChip } from '@/components/common/CopyButton';
import { ErrorState } from '@/components/common/States';
import { Skeleton } from '@/components/ui/skeleton';

export function MyAccountPage() {
  const { logout } = useAuth();
  const q = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => getMe(signal) });
  const me = q.data;
  const perms = permissionsFor(me?.role);
  return (
    <>
      <PageHeader title="My account" actions={<Button onClick={() => void logout()}><LogOut /> Log out of this device</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            {q.isLoading ? <Skeleton className="h-32" /> : q.error || !me ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-soft">Name</dt><dd className="font-bold">{me.name}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-soft">Email</dt><dd className="break-all">{me.email}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-soft">Role</dt><dd><Pill tone="lilac">{roleLabel(me.role)}</Pill></dd></div>
                <div className="flex justify-between gap-4"><dt className="text-soft">Status</dt><dd><ActivePill active={me.is_active} /></dd></div>
                <div className="flex justify-between gap-4"><dt className="text-soft">Admin ID</dt><dd><IdChip id={me.id} /></dd></div>
              </dl>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>What your role can do</CardTitle></CardHeader>
          <CardContent>
            {perms.length === 0 ? (
              <p className="text-sm text-soft">Your role can't do anything in the panel yet. Ask a super admin.</p>
            ) : (
              <ul className="space-y-2">
                {perms.map((p) => (
                  <li key={p} className="flex gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-lagoon" aria-hidden />{PERMISSION_DESCRIPTIONS[p]}</li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-mute">Passwords are reset by a super admin. Your session ends when you close this tab or after 30 minutes without activity.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
