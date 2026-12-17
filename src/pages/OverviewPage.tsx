import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { listUsers, type UserListQuery } from '@/api/users';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/common/PageHeader';
import { visibleNav } from '@/components/layout/nav';
import { daysAgoUTC, formatNumber, utcDateString } from '@/lib/format';
import { cn } from '@/lib/utils';
import { NoPagesYet } from './NoPagesYet';

function useUserCount(key: string, query: Omit<UserListQuery, 'page' | 'limit'>, enabled: boolean) {
  return useQuery({
    queryKey: ['users', 'count', key, query],
    queryFn: ({ signal }) => listUsers({ ...query, page: 1, limit: 1 }, signal),
    select: (r) => r.data.pagination.total,
    enabled,
    staleTime: 60_000,
  });
}

function Kpi({ label, value, loading, error, to, hero }: { label: string; value?: number; loading: boolean; error: boolean; to: string; hero?: boolean }) {
  return (
    <Link
      to={to}
      className={cn(
        'group relative block overflow-hidden rounded-card border border-line bg-surface p-5 shadow-card transition-colors hover:border-soft/40',
        hero && 'border-transparent bg-brand text-white',
      )}
    >
      <p className={cn('text-sm font-bold', hero ? 'text-white/90' : 'text-soft')}>{label}</p>
      <div className="mt-2 font-display text-4xl font-extrabold tabular">
        {loading ? <Skeleton className={cn('h-10 w-24', hero && 'bg-white/30')} /> : error ? <span className="text-2xl">—</span> : formatNumber(value)}
      </div>
      <ArrowRight className={cn('absolute right-4 top-5 size-4 opacity-0 transition-opacity group-hover:opacity-100', hero ? 'text-white' : 'text-soft')} aria-hidden />
    </Link>
  );
}

export function OverviewPage() {
  const { can, me } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const canUsers = can('users.read');
  const today = utcDateString();
  const weekStart = daysAgoUTC(6);

  const total = useUserCount('total', {}, canUsers);
  const blocked = useUserCount('blocked', { status: 'blocked' }, canUsers);
  const signedToday = useUserCount('today', { signup_from: today }, canUsers);
  const signedWeek = useUserCount('week', { signup_from: weekStart }, canUsers);

  const sections = visibleNav(can);
  if (sections.length === 0) return <NoPagesYet />;

  return (
    <>
      <PageHeader title="Overview" description={`Welcome back${me?.name ? `, ${me.name.split(' ')[0]}` : ''}.`} />

      {canUsers && (
        <>
          <form
            role="search"
            className="mb-6 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const s = q.trim();
              navigate(s ? `/users?search=${encodeURIComponent(s)}` : '/users');
            }}
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find a user by name, email, phone or ID"
                aria-label="Search users"
                className="pl-10"
              />
            </div>
            <Button type="submit" variant="primary">
              Search
            </Button>
          </form>

          <section aria-label="User numbers" className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi hero label="Total users" value={total.data} loading={total.isLoading} error={total.isError} to="/users" />
            <Kpi label="Blocked users" value={blocked.data} loading={blocked.isLoading} error={blocked.isError} to="/users?status=blocked" />
            <Kpi label="Signed up today (UTC)" value={signedToday.data} loading={signedToday.isLoading} error={signedToday.isError} to={`/users?signup_from=${today}`} />
            <Kpi label="Signed up in the last 7 days" value={signedWeek.data} loading={signedWeek.isLoading} error={signedWeek.isError} to={`/users?signup_from=${weekStart}`} />
          </section>
        </>
      )}

      <section aria-labelledby="shortcuts">
        <h2 id="shortcuts" className="mb-3 font-display text-lg font-bold">
          Go to
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((s) => {
            const Icon = s.icon;
            return (
              <Card key={s.to} className="p-0">
                <Link to={s.to} className="flex min-h-16 items-center gap-3 rounded-card px-5 py-4 font-bold hover:bg-cream/[.04]">
                  <span className="inline-flex size-10 items-center justify-center rounded-control bg-rose/[.12] text-rose">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {s.label}
                  <ArrowRight className="ml-auto size-4 text-soft" aria-hidden />
                </Link>
              </Card>
            );
          })}
        </div>
      </section>
    </>
  );
}
