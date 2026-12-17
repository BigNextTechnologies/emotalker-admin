import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getAnalytics } from '@/api/offers';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Coins, Rupees } from '@/components/common/Money';
import { EmptyState, ErrorState } from '@/components/common/States';
import { formatNumber, formatPercent, humanize, istDayEnd, istDayStart } from '@/lib/format';

// Chart palette in the brief's fixed order. Validated: CVD and contrast pass on surface;
// marigold/lagoon sit above the lightness band, so the chart always has a legend, tooltip
// and the table below as a non-colour reading.
export const CHART_COLORS = ['#FF4D6D', '#FFB020', '#22B8A7', '#9B7BFF'] as const;
const SERIES = [
  { key: 'generated', label: 'Generated' },
  { key: 'viewed', label: 'Viewed' },
  { key: 'clicked', label: 'Clicked' },
  { key: 'converted', label: 'Converted' },
] as const;

function Tile({ label, children, hero }: { label: string; children: React.ReactNode; hero?: boolean }) {
  return (
    <Card className={hero ? 'border-transparent bg-brand p-4 text-white' : 'p-4'}>
      <p className={hero ? 'text-xs font-bold uppercase tracking-wide text-white/90' : 'text-xs font-bold uppercase tracking-wide text-mute'}>{label}</p>
      <div className="mt-1.5 font-display text-2xl font-extrabold tabular">{children}</div>
    </Card>
  );
}

export function OffersAnalytics() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const query = { date_from: from ? istDayStart(from) : undefined, date_to: to ? istDayEnd(to) : undefined };
  const q = useQuery({ queryKey: ['offers', 'analytics', query], queryFn: ({ signal }) => getAnalytics(query, signal) });
  const a = q.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="an-from">Generated from (IST)</Label>
          <Input id="an-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="an-to">Generated to (IST)</Label>
          <Input id="an-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto" />
        </div>
      </div>

      {q.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      ) : q.error ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </Card>
      ) : a ? (
        <>
          <section aria-label="Offer totals" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Revenue from offers" hero>
              <Rupees value={a.revenue} />
            </Tile>
            <Tile label="Generated">{formatNumber(a.total_generated)}</Tile>
            <Tile label="Converted">{formatNumber(a.converted)}</Tile>
            <Tile label="Active now">{formatNumber(a.active)}</Tile>
            <Tile label="Click-through (clicked / viewed)">{formatPercent(a.click_through_rate)}</Tile>
            <Tile label="Conversion (converted / viewed)">{formatPercent(a.conversion_rate)}</Tile>
            <Tile label="Bonus coins given">
              <Coins value={a.promotional_coins_distributed} className="text-2xl" />
            </Tile>
            <Tile label="Discount given">
              <Rupees value={a.discount_given} />
            </Tile>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Funnel by rule</CardTitle>
            </CardHeader>
            <CardContent>
              {a.rules.length === 0 ? (
                <EmptyState title="No offers in this range" hint="Pick a wider date range." />
              ) : (
                <>
                  <div className="h-72" role="img" aria-label="Bar chart of generated, viewed, clicked and converted offers per rule. The same numbers are in the table below.">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={a.rules.map((r) => ({ ...r, name: humanize(r.rule_key) }))} barGap={2} barCategoryGap="24%">
                        <CartesianGrid vertical={false} stroke="#47295E" strokeOpacity={0.6} />
                        <XAxis dataKey="name" tick={{ fill: '#C9B5D3', fontSize: 12 }} axisLine={{ stroke: '#47295E' }} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fill: '#9F88A9', fontSize: 12 }} axisLine={false} tickLine={false} width={44} />
                        <Tooltip
                          cursor={{ fill: 'rgba(255,243,232,.05)' }}
                          contentStyle={{ background: '#2A1238', border: '1px solid #47295E', borderRadius: 12, color: '#FFF3E8' }}
                          labelStyle={{ color: '#FFF3E8', fontWeight: 700 }}
                          itemStyle={{ color: '#FFF3E8' }}
                          formatter={(v: number) => formatNumber(v)}
                        />
                        <Legend wrapperStyle={{ color: '#C9B5D3', fontSize: 12, paddingTop: 8 }} iconType="circle" />
                        {SERIES.map((s, i) => (
                          <Bar key={s.key} dataKey={s.key} name={s.label} fill={CHART_COLORS[i]} radius={[4, 4, 0, 0]} maxBarSize={28} stroke="#2D1840" strokeWidth={2} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-5 overflow-x-auto scrollbar-thin">
                    <table className="w-full text-sm tabular">
                      <caption className="sr-only">Offer results per rule</caption>
                      <thead>
                        <tr className="border-b border-line text-left text-xs font-bold uppercase tracking-wide text-mute">
                          <th scope="col" className="py-2 pr-4">Rule</th>
                          <th scope="col" className="py-2 pr-4 text-right">Generated</th>
                          <th scope="col" className="py-2 pr-4 text-right">Viewed</th>
                          <th scope="col" className="py-2 pr-4 text-right">Clicked</th>
                          <th scope="col" className="py-2 pr-4 text-right">Converted</th>
                          <th scope="col" className="py-2 pr-4 text-right">CTR</th>
                          <th scope="col" className="py-2 pr-4 text-right">Conversion</th>
                          <th scope="col" className="py-2 pr-4 text-right">Revenue</th>
                          <th scope="col" className="py-2 text-right">Bonus coins</th>
                        </tr>
                      </thead>
                      <tbody>
                        {a.rules.map((r) => (
                          <tr key={r.rule_key} className="border-b border-line/60 last:border-0">
                            <th scope="row" className="py-2 pr-4 text-left font-bold">{humanize(r.rule_key)}</th>
                            <td className="py-2 pr-4 text-right">{formatNumber(r.generated)}</td>
                            <td className="py-2 pr-4 text-right">{formatNumber(r.viewed)}</td>
                            <td className="py-2 pr-4 text-right">{formatNumber(r.clicked)}</td>
                            <td className="py-2 pr-4 text-right">{formatNumber(r.converted)}</td>
                            <td className="py-2 pr-4 text-right">{formatPercent(r.click_through_rate)}</td>
                            <td className="py-2 pr-4 text-right">{formatPercent(r.conversion_rate)}</td>
                            <td className="py-2 pr-4 text-right"><Rupees value={r.revenue} /></td>
                            <td className="py-2 text-right"><Coins value={r.promotional_coins} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
