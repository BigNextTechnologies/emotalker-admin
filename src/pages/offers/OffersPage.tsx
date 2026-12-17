import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/common/PageHeader';
import { useCan } from '@/auth/AuthProvider';
import { OffersAnalytics } from './OffersAnalytics';
import { OffersSettings } from './OffersSettings';
import { OffersRules } from './OffersRules';
import { OffersCampaigns } from './OffersCampaigns';
import { OffersUserOffers } from './OffersUserOffers';

const TABS = ['analytics', 'settings', 'rules', 'campaigns', 'user-offers'] as const;
type Tab = (typeof TABS)[number];

export function OffersPage() {
  const [params, setParams] = useSearchParams();
  const canManage = useCan('offers.manage');
  const raw = params.get('tab');
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : 'analytics';
  return (
    <>
      <PageHeader title="Offers" description={canManage ? 'Personalised coin offers: results, engine settings, rules and campaigns.' : 'Personalised coin offers. Your role can view but not change them.'} />
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'analytics' ? {} : { tab: v })}>
        <TabsList>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="user-offers">User offers</TabsTrigger>
        </TabsList>
        <TabsContent value="analytics"><OffersAnalytics /></TabsContent>
        <TabsContent value="settings"><OffersSettings /></TabsContent>
        <TabsContent value="rules"><OffersRules /></TabsContent>
        <TabsContent value="campaigns"><OffersCampaigns /></TabsContent>
        <TabsContent value="user-offers"><OffersUserOffers /></TabsContent>
      </Tabs>
    </>
  );
}
