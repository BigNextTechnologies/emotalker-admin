import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { getUser, type UserDetail } from '@/api/users';
import { isApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/States';
import { UserStatusPill } from '@/components/common/Pill';
import { Coins } from '@/components/common/Money';
import { ExactTime, RelativeTime } from '@/components/common/DateTime';
import { CopyButton, IdChip } from '@/components/common/CopyButton';
import { formatISTDate, formatNumber, humanize } from '@/lib/format';
import { languageLabel } from '@/lib/language';
import { cn, initials, UUID_RE } from '@/lib/utils';
import { UserActions } from './UserActions';
import { UserCallsTab, UserReportsTab, UserTransactionsTab } from './UserActivity';
import { UserHostEarningsCard } from './UserHostEarningsCard';
import { UserKycCard } from './UserKycCard';
import { UserInvoicesCard } from './UserInvoicesCard';
import { UserOffersCard } from './UserOffersCard';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-2 last:border-0">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children ?? <span className="text-mute">—</span>}</dd>
    </div>
  );
}

function Stat({ label, children, tone }: { label: string; children: ReactNode; tone?: 'marigold' }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-mute">{label}</p>
      <div className={cn('mt-1.5 font-display text-2xl font-extrabold tabular', tone === 'marigold' && 'text-marigold')}>{children}</div>
    </Card>
  );
}

function Header({ user }: { user: UserDetail }) {
  const deleted = user.status === 'deleted';
  return (
    <Card className="mb-4">
      <CardContent className="flex flex-col gap-5 md:flex-row md:items-start">
        {user.profile_picture && !deleted ? (
          <img src={user.profile_picture} alt="" className="size-20 shrink-0 rounded-full border border-line object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span aria-hidden className="inline-flex size-20 shrink-0 items-center justify-center rounded-full bg-brand font-display text-3xl font-extrabold text-white">
            {initials(user.name ?? user.email)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={cn('font-display text-2xl font-extrabold', deleted && 'text-mute line-through')}>{user.name || 'No name'}</h2>
            <UserStatusPill status={user.status} />
          </div>
          {user.username && <p className="text-sm text-soft">@{user.username}</p>}
          <dl className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-1">
              <dt className="sr-only">Email</dt>
              <dd className="break-all">{user.email}</dd>
              <CopyButton value={user.email} label="Copy email" />
            </div>
            <div>
              <dt className="sr-only">Phone</dt>
              <dd>{user.phone ?? <span className="text-mute">No phone</span>}</dd>
            </div>
            <div>
              <dt className="inline text-soft">Language: </dt>
              <dd className="inline">{languageLabel(user.preferred_language)}</dd>
            </div>
            <div>
              <dt className="inline text-soft">ID: </dt>
              <dd className="inline">
                <IdChip id={user.id} />
              </dd>
            </div>
            <div>
              <dt className="inline text-soft">Signed up: </dt>
              <dd className="inline">
                <ExactTime value={user.created_at} />
              </dd>
            </div>
            <div>
              <dt className="inline text-soft">Last login: </dt>
              <dd className="inline">
                <RelativeTime value={user.last_login_at} />
              </dd>
            </div>
          </dl>
        </div>
        <UserActions user={user} />
      </CardContent>
    </Card>
  );
}

export function UserDetailPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const validId = UUID_RE.test(id);
  const q = useQuery({ queryKey: ['users', 'detail', id], queryFn: ({ signal }) => getUser(id, signal), enabled: validId });
  const user = q.data?.data;

  const back = (
    <Link to="/users" className="mb-3 inline-flex items-center gap-1.5 text-sm font-bold text-soft hover:text-cream">
      <ArrowLeft className="size-4" aria-hidden /> Users
    </Link>
  );

  if (!validId || (isApiError(q.error) && q.error.status === 404)) {
    return (
      <>
        {back}
        <PageHeader title="User not found" />
        <EmptyState title="No user with this ID" hint="It may have been mistyped." />
      </>
    );
  }
  if (q.isLoading) {
    return (
      <>
        {back}
        <PageHeader title="User" />
        <Skeleton className="mb-4 h-40 rounded-card" />
        <div className="grid gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      </>
    );
  }
  if (q.error || !user) {
    return (
      <>
        {back}
        <PageHeader title="User" />
        <Card>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </Card>
      </>
    );
  }

  const deleted = user.status === 'deleted';
  return (
    <>
      {back}
      <PageHeader title={user.name || user.email} />
      <Header user={user} />

      <section aria-label="Totals" className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Wallet balance" tone="marigold">
          <Coins value={user.wallet_balance_coins} className="text-2xl" />
        </Stat>
        <Stat label="Calls">{formatNumber(user.call_count)}</Stat>
        <Stat label="Call minutes">{formatNumber(Math.round(user.call_minutes * 10) / 10)}</Stat>
        <Stat label="Reports against">{formatNumber(user.reports_against_user_count)}</Stat>
      </section>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent>
            <dl>
              <Row label="Gender">{user.gender ? humanize(user.gender) : null}</Row>
              <Row label="Date of birth">{user.date_of_birth ? formatISTDate(user.date_of_birth) : null}</Row>
              <Row label="Bio">{user.bio}</Row>
              <Row label="Picture">
                {user.profile_picture ? (
                  <a href={user.profile_picture} target="_blank" rel="noreferrer noopener" className="font-bold text-rose hover:underline">
                    Open image
                  </a>
                ) : null}
              </Row>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Referrals</CardTitle>
          </CardHeader>
          <CardContent>
            <dl>
              <Row label="Active codes">
                {user.referral.active_codes.length ? <span className="font-mono">{user.referral.active_codes.join(', ')}</span> : null}
              </Row>
              <Row label="Referred by">
                {user.referral.referred_by_user_id ? (
                  <Link to={`/users/${user.referral.referred_by_user_id}`} className="font-bold text-rose hover:underline">
                    Open referrer
                  </Link>
                ) : null}
              </Row>
              <Row label="People referred">
                {formatNumber(user.referral.referred_users_count)}
                {can('referrals.read') && (
                  <>
                    {' · '}
                    <Link to={`/referrals?tab=all&search=${user.id}`} className="font-bold text-rose hover:underline">
                      See referrals
                    </Link>
                  </>
                )}
              </Row>
            </dl>
          </CardContent>
        </Card>
      </div>

      {can('kyc_documents.read') && (
        <div className="mb-4">
          <UserKycCard userId={user.id} />
        </div>
      )}

      {can('payouts.read') && (
        <div className="mb-4 empty:hidden">
          <UserHostEarningsCard userId={user.id} />
        </div>
      )}

      {can('invoices.read') && (
        <div className="mb-4">
          <UserInvoicesCard userId={user.id} />
        </div>
      )}

      {(can('offers.read') || can('offers.manage')) && (
        <div className="mb-4">
          <UserOffersCard userId={user.id} deleted={deleted} />
        </div>
      )}

      <Card>
        <Tabs defaultValue="calls">
          <TabsList className="px-3">
            <TabsTrigger value="calls">Calls</TabsTrigger>
            <TabsTrigger value="transactions">Transactions</TabsTrigger>
            <TabsTrigger value="reports">Reports</TabsTrigger>
          </TabsList>
          <TabsContent value="calls" className="pt-0">
            <UserCallsTab userId={user.id} />
          </TabsContent>
          <TabsContent value="transactions" className="pt-0">
            <UserTransactionsTab userId={user.id} />
          </TabsContent>
          <TabsContent value="reports" className="pt-0">
            <UserReportsTab userId={user.id} count={user.reports_against_user_count} />
          </TabsContent>
        </Tabs>
      </Card>
    </>
  );
}
