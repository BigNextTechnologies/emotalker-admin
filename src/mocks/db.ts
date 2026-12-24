import { seedAdmins, seedAudit, seedCalls, seedHosts, seedInvoices, seedKyc, seedOffers, seedPayouts, seedReferrals, seedReferralSettings, seedReports, seedTransactions, seedUsers } from './data';
import { seedCampaigns } from './campaigns';

let counter = 0;

export function createMockDb() {
  const admins = seedAdmins();
  const users = seedUsers();
  const offers = seedOffers();
  const hosts = seedHosts(users);
  const live = users.filter((u) => u.status === 'active');
  const party = (u: (typeof users)[number]) => ({ user_id: u.id, name: u.name, email: u.email });
  const marketing = seedCampaigns(party(live[10]!), party(live[11]!), live.slice(20, 26).map(party));
  return {
    admins,
    users,
    audit: seedAudit(admins, users),
    reports: seedReports(users),
    kyc: seedKyc(users),
    hosts,
    payouts: seedPayouts(hosts, users),
    referrals: [...seedReferrals(users), ...marketing.referrals],
    marketingCampaigns: marketing.store,
    invoices: seedInvoices(users),
    referralSettings: seedReferralSettings(),
    calls: (id: string) => seedCalls(id),
    transactions: () => seedTransactions(),
    ...offers,
    /** access token → admin id */
    access: new Map<string, string>(),
    /** live refresh tokens → admin id (rotated on every refresh, like the backend) */
    refresh: new Map<string, string>(),
    /** When false, report routes answer 403 like the real backend does for admin-panel tokens. */
    reportsAcceptAdminTokens: false,
    issue(adminId: string) {
      counter += 1;
      const pair = { access_token: `mock-access-${counter}`, refresh_token: `mock-refresh-${counter}`, token_type: 'bearer', expires_in: 900 };
      this.access.set(pair.access_token, adminId);
      this.refresh.set(pair.refresh_token, adminId);
      return pair;
    },
    /** Test helper: make every access token invalid (as if expired). */
    expireAccessTokens() {
      this.access.clear();
    },
  };
}

export type MockDb = ReturnType<typeof createMockDb>;
