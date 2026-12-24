import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { ALLOWED_ACTIONS, campaignAction, getCampaign, updateCampaign, type Campaign, type CampaignAction } from '@/api/campaigns';
import { isApiError } from '@/api/errors';
import { useCan } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Coins } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/States';
import { toastError } from '@/lib/forms';
import { oneOfDefault, useUrlState } from '@/lib/urlState';
import { CampaignAnalyticsTab } from './CampaignAnalyticsTab';
import { CampaignExpensesTab } from './CampaignExpensesTab';
import { CampaignForm } from './CampaignForm';
import { CampaignLinksTab } from './CampaignLinksTab';
import { CampaignActivityTab, CampaignReferralsTab } from './CampaignReferralsTab';
import { ACTION_LABELS, CampaignStatusPill, TYPE_LABELS } from './labels';

const TABS = ['analytics', 'links', 'settings', 'expenses', 'referrals', 'activity'] as const;
const urlSchema = { tab: oneOfDefault(TABS, 'analytics') };

const ACTION_TEXT: Record<CampaignAction, { title: string; body: string; danger?: boolean }> = {
  activate: {
    title: 'Activate this campaign?',
    body: 'New users who sign up with its code or links become campaign referrals and can earn the rewards set now.',
  },
  pause: {
    title: 'Pause this campaign?',
    body: 'New sign-ups are no longer accepted. Referrals already accepted can still qualify and be rewarded. You can change the code while paused.',
  },
  complete: {
    title: 'Complete this campaign?',
    body: 'It stops accepting sign-ups. Accepted referrals can still qualify within their window. You can reactivate it later.',
  },
  archive: {
    title: 'Archive this campaign?',
    body: 'It becomes read-only and is hidden from the list. This cannot be undone. Accepted referrals can still qualify.',
    danger: true,
  },
};

function Summary({ c }: { c: Campaign }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-soft">
      <CampaignStatusPill status={c.status} />
      <span>{TYPE_LABELS[c.campaign_type]}</span>
      <span className="font-mono text-cream">{c.referral_code ?? 'No code'}</span>
      <span>
        Reward account <Coins value={c.referrer_reward_enabled ? c.referrer_reward_coins : 0} /> · New user <Coins value={c.friend_reward_enabled ? c.friend_reward_coins : 0} />
      </span>
      {c.status === 'active' && !c.accepting_referrals && <span className="text-marigold">Active but outside its dates</span>}
    </div>
  );
}

export function CampaignDetailPage() {
  const { campaignId = '' } = useParams();
  const [f, set] = useUrlState(urlSchema);
  const qc = useQueryClient();
  const canManage = useCan('marketing.manage');
  const canReferrals = useCan('referrals.read');
  const [pending, setPending] = useState<CampaignAction | null>(null);
  const q = useQuery({ queryKey: ['campaigns', 'detail', campaignId], queryFn: ({ signal }) => getCampaign(campaignId, signal) });
  const c = q.data;

  const saved = (updated: Campaign) => {
    qc.setQueryData(['campaigns', 'detail', campaignId], updated);
    void qc.invalidateQueries({ queryKey: ['campaigns', 'list'] });
  };

  if (q.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (q.error || !c) {
    return (
      <Card>
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Card>
    );
  }

  const actions = ALLOWED_ACTIONS[c.status];

  return (
    <>
      <Link to="/campaigns" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-soft hover:text-cream">
        <ArrowLeft className="size-4" aria-hidden /> All campaigns
      </Link>
      <PageHeader
        title={c.name}
        actions={
          canManage && actions.length > 0 ? (
            <>
              {actions.map((a) => (
                <Button key={a} variant={a === 'activate' ? 'primary' : a === 'archive' ? 'subtle' : 'ghost'} onClick={() => setPending(a)}>
                  {ACTION_LABELS[a]}
                </Button>
              ))}
            </>
          ) : undefined
        }
      >
        <div className="mt-2">
          <Summary c={c} />
        </div>
      </PageHeader>

      <Tabs value={f.tab} onValueChange={(v) => set({ tab: v === 'analytics' ? undefined : (v as (typeof TABS)[number]) })}>
        <TabsList>
          <TabsTrigger value="analytics">Results</TabsTrigger>
          <TabsTrigger value="links">Links and QR codes</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="expenses">Expenses</TabsTrigger>
          {canReferrals && <TabsTrigger value="referrals">Referrals</TabsTrigger>}
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="analytics">
          <CampaignAnalyticsTab campaign={c} />
        </TabsContent>
        <TabsContent value="links">
          <CampaignLinksTab campaign={c} onSaved={saved} />
        </TabsContent>
        <TabsContent value="settings">
          {c.status === 'active' && (
            <p role="note" className="mb-4 rounded-control border border-lilac/40 bg-lilac/[.08] p-3 text-sm">
              Changes apply to people who sign up from now on. Referrals already accepted keep the rewards and rules they joined under.
            </p>
          )}
          <CampaignForm
            key={c.updated_at}
            campaign={c}
            submitLabel="Save changes"
            onSubmit={async (body) => {
              const updated = await updateCampaign(c.id, body);
              saved(updated);
              toast.success('Campaign saved.');
            }}
          />
        </TabsContent>
        <TabsContent value="expenses">
          <CampaignExpensesTab campaign={c} />
        </TabsContent>
        {canReferrals && (
          <TabsContent value="referrals">
            <CampaignReferralsTab campaign={c} />
          </TabsContent>
        )}
        <TabsContent value="activity">
          <CampaignActivityTab campaign={c} />
        </TabsContent>
      </Tabs>

      {pending && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={ACTION_TEXT[pending].title}
          description={ACTION_TEXT[pending].body}
          confirmLabel={ACTION_LABELS[pending]}
          danger={ACTION_TEXT[pending].danger}
          onConfirm={async () => {
            try {
              const updated = await campaignAction(c.id, pending);
              saved(updated);
              toast.success(`Campaign ${updated.status}.`);
            } catch (e) {
              toastError(e, `${ACTION_LABELS[pending]} failed`);
              if (isApiError(e) && e.status === 409) void q.refetch();
              throw e;
            }
          }}
        />
      )}
    </>
  );
}
