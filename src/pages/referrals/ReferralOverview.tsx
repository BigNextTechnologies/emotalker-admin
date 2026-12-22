import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getReferralStats, type ReferralStats } from '@/api/referrals';
import { useCan } from '@/auth/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Coins } from '@/components/common/Money';
import { EmptyState, ErrorState } from '@/components/common/States';
import { formatNumber, formatPercent } from '@/lib/format';
import { CHART_COLORS } from '@/pages/offers/OffersAnalytics';

const PERIODS = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
] as const;

const SERIES = [
  { key: 'links_opened', label: 'Links opened' },
  { key: 'registrations', label: 'Sign-ups' },
  { key: 'rewarded', label: 'Rewarded' },
] as const;

function Tile({ label, children, hero, hint }: { label: string; children: ReactNode; hero?: boolean; hint?: ReactNode }) {
  return (
    <Card className={hero ? 'border-transparent bg-brand p-4 text-white' : 'p-4'}>
      <p className={hero ? 'text-xs font-bold uppercase tracking-wide text-white/90' : 'text-xs font-bold uppercase tracking-wide text-mute'}>{label}</p>
      <div className="mt-1.5 font-display text-2xl font-extrabold tabular">{children}</div>
      {hint && <div className={hero ? 'mt-1 text-xs text-white/90' : 'mt-1 text-xs text-soft'}>{hint}</div>}
    </Card>
  );
}

const FUNNEL: { key: keyof ReferralStats['funnel']; label: string }[] = [
  { key: 'links_created', label: 'Links created' },
  { key: 'links_shared', label: 'Shared' },
  { key: 'links_opened', label: 'Opened' },
  { key: 'installs_attributed', label: 'Installs' },
  { key: 'registrations', label: 'Sign-ups' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'rewarded', label: 'Rewarded' },
];

export function ReferralOverview({ onReview }: { onReview: () => void }) {
  const [days, setDays] = useState<number>(30);
  const canUsers = useCan('users.read');
  // Whole minutes so the query key stays stable between renders.
  const [now] = useState(() => {
    const d = new Date();
    d.setSeconds(0, 0);
    return d;
  });
  const query = { date_from: new Date(now.getTime() - days * 86_400_000).toISOString(), date_to: now.toISOString() };
  const q = useQuery({ queryKey: ['referrals', 'stats', query], queryFn: ({ signal }) => getReferralStats(query, signal) });
  const s = q.data;

  return (
    <div className="space-y-4">
      <div className="max-w-xs space-y-1.5">
        <Label htmlFor="ref-period">Period</Label>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger id="ref-period" aria-label="Period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => (
              <SelectItem key={p.days} value={String(p.days)}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {q.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      ) : q.error || !s ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </Card>
      ) : (
        <>
          <section aria-label="Referral totals" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Coins awarded" hero>
              <Coins value={s.funnel.coins_awarded} className="text-2xl" />
            </Tile>
            <Tile label="Rewarded referrals">{formatNumber(s.funnel.rewarded)}</Tile>
            <Tile label="Sign-up to reward">{formatPercent(s.funnel.registration_to_reward_rate)}</Tile>
            <Tile
              label="Held for review"
              hint={
                s.funnel.held_for_review > 0 ? (
                  <button type="button" onClick={onReview} className="font-bold text-rose hover:underline">
                    Review them
                  </button>
                ) : (
                  'Nothing waiting'
                )
              }
            >
              <span className={s.funnel.held_for_review > 0 ? 'text-marigold' : ''}>{formatNumber(s.funnel.held_for_review)}</span>
            </Tile>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Funnel</CardTitle>
            </CardHeader>
            <CardContent>
              <ol aria-label="Referral funnel" className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {FUNNEL.map((f) => (
                  <li key={f.key} className="rounded-control border border-line px-3 py-2">
                    <p className="text-xs text-soft">{f.label}</p>
                    <p className="font-display text-lg font-extrabold tabular">{formatNumber(s.funnel[f.key])}</p>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-xs text-soft">
                Also in this period: {formatNumber(s.funnel.rejected)} rejected, {formatNumber(s.funnel.expired)} expired.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Day by day</CardTitle>
            </CardHeader>
            <CardContent>
              {s.daily.length === 0 ? (
                <EmptyState title="No referral activity in this period" hint="Pick a longer period." />
              ) : (
                <div className="h-72" role="img" aria-label="Line chart of links opened, sign-ups and rewarded referrals per day.">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={s.daily}>
                      <CartesianGrid vertical={false} stroke="#47295E" strokeOpacity={0.6} />
                      <XAxis dataKey="date" tick={{ fill: '#C9B5D3', fontSize: 12 }} axisLine={{ stroke: '#47295E' }} tickLine={false} minTickGap={24} />
                      <YAxis allowDecimals={false} tick={{ fill: '#9F88A9', fontSize: 12 }} axisLine={false} tickLine={false} width={44} />
                      <Tooltip
                        contentStyle={{ background: '#2A1238', border: '1px solid #47295E', borderRadius: 12, color: '#FFF3E8' }}
                        labelStyle={{ color: '#FFF3E8', fontWeight: 700 }}
                        itemStyle={{ color: '#FFF3E8' }}
                        formatter={(v: number) => formatNumber(v)}
                      />
                      <Legend wrapperStyle={{ color: '#C9B5D3', fontSize: 12, paddingTop: 8 }} iconType="circle" />
                      {SERIES.map((x, i) => (
                        <Line key={x.key} type="monotone" dataKey={x.key} name={x.label} stroke={CHART_COLORS[i]} strokeWidth={2} dot={false} />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Top referrers</CardTitle>
            </CardHeader>
            <CardContent>
              {s.top_referrers.length === 0 ? (
                <EmptyState title="No referrers in this period" />
              ) : (
                <div className="overflow-x-auto scrollbar-thin">
                  <table className="w-full text-sm tabular">
                    <caption className="sr-only">Top referrers</caption>
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-bold uppercase tracking-wide text-mute">
                        <th scope="col" className="py-2 pr-4">Referrer</th>
                        <th scope="col" className="py-2 pr-4 text-right">Referred</th>
                        <th scope="col" className="py-2 pr-4 text-right">Rewarded</th>
                        <th scope="col" className="py-2 text-right">Coins earned</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.top_referrers.map((t) => (
                        <tr key={t.user_id} className="border-b border-line/60 last:border-0">
                          <th scope="row" className="py-2 pr-4 text-left font-bold">
                            {canUsers ? (
                              <Link to={`/users/${t.user_id}`} className="text-rose hover:underline">
                                {t.name || 'No name'}
                              </Link>
                            ) : (
                              t.name || 'No name'
                            )}
                          </th>
                          <td className="py-2 pr-4 text-right">{formatNumber(t.referrals)}</td>
                          <td className="py-2 pr-4 text-right">{formatNumber(t.rewarded)}</td>
                          <td className="py-2 text-right">
                            <Coins value={t.coins_earned} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
