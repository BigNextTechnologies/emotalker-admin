import { lazy, Suspense, useState, type ReactNode } from 'react';
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthProvider';
import { RequireAuth, RequirePermission } from '@/auth/guards';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/common/States';
import { TooltipProvider } from '@/components/ui/tooltip';
import { features } from '@/config/features';
import { LoginPage } from '@/pages/LoginPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { UsersListPage } from '@/pages/users/UsersListPage';
import { UserDetailPage } from '@/pages/users/UserDetailPage';
import { AdminsPage } from '@/pages/admins/AdminsPage';
import { AuditLogsPage } from '@/pages/audit/AuditLogsPage';
import { PayoutsPage } from '@/pages/payouts/PayoutsPage';
import { MyAccountPage } from '@/pages/MyAccountPage';

// Recharts is heavy; load Offers on demand.
const OffersPage = lazy(() => import('@/pages/offers/OffersPage').then((m) => ({ default: m.OffersPage })));
const ReferralsPage = lazy(() => import('@/pages/referrals/ReferralsPage').then((m) => ({ default: m.ReferralsPage })));
const CampaignsPage = lazy(() => import('@/pages/campaigns/CampaignsPage').then((m) => ({ default: m.CampaignsPage })));
const CampaignNewPage = lazy(() => import('@/pages/campaigns/CampaignsPage').then((m) => ({ default: m.CampaignNewPage })));
const CampaignDetailPage = lazy(() => import('@/pages/campaigns/CampaignDetailPage').then((m) => ({ default: m.CampaignDetailPage })));
const InvoicesPage = lazy(() => import('@/pages/invoices/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const CallLogsPage = lazy(() => import('@/pages/calls/CallLogsPage').then((m) => ({ default: m.CallLogsPage })));
const NotificationsPage = lazy(() => import('@/pages/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const PopupsPage = lazy(() => import('@/pages/popups/PopupsPage').then((m) => ({ default: m.PopupsPage })));
const AppUpdatesPage = lazy(() => import('@/pages/settings/AppUpdatesPage').then((m) => ({ default: m.AppUpdatesPage })));
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));

const lazyEl = (el: ReactNode) => <Suspense fallback={<PageLoader />}>{el}</Suspense>;

function Root({ queryClient }: { queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider delayDuration={300}>
          <Outlet />
          <Toaster
            theme="dark"
            position="top-right"
            closeButton
            toastOptions={{ classNames: { toast: '!bg-surface !border-line !text-cream !rounded-control !font-sans', description: '!text-soft' } }}
          />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export function buildRoutes(queryClient: QueryClient): RouteObject[] {
  return [
    {
      element: <Root queryClient={queryClient} />,
      children: [
        { path: '/login', element: <LoginPage /> },
        {
          element: (
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          ),
          children: [
            { index: true, element: <OverviewPage /> },
            { path: 'users', element: <RequirePermission anyOf={['users.read']}><UsersListPage /></RequirePermission> },
            { path: 'users/:id', element: <RequirePermission anyOf={['users.read']}><UserDetailPage /></RequirePermission> },
            { path: 'calls/:callId/logs', element: <RequirePermission anyOf={['call_logs.read']}>{lazyEl(<CallLogsPage />)}</RequirePermission> },
            { path: 'admins', element: <RequirePermission anyOf={['admins.read']}><AdminsPage /></RequirePermission> },
            { path: 'audit-logs', element: <RequirePermission anyOf={['audit_logs.read']}><AuditLogsPage /></RequirePermission> },
            { path: 'offers', element: <RequirePermission anyOf={['offers.read', 'offers.manage']}>{lazyEl(<OffersPage />)}</RequirePermission> },
            ...(features.reports
              ? [{ path: 'reports', element: <RequirePermission anyOf={['reports.view']}>{lazyEl(<ReportsPage />)}</RequirePermission> }]
              : []),
            { path: 'notifications', element: <RequirePermission anyOf={['notifications.read']}>{lazyEl(<NotificationsPage />)}</RequirePermission> },
            { path: 'popups', element: <RequirePermission anyOf={['popups.read']}>{lazyEl(<PopupsPage />)}</RequirePermission> },
            {
              path: 'settings/app-updates',
              element: <RequirePermission anyOf={['app_updates.read']}>{lazyEl(<AppUpdatesPage />)}</RequirePermission>,
            },
            { path: 'invoices', element: <RequirePermission anyOf={['invoices.read']}>{lazyEl(<InvoicesPage />)}</RequirePermission> },
            { path: 'referrals', element: <RequirePermission anyOf={['referrals.read']}>{lazyEl(<ReferralsPage />)}</RequirePermission> },
            { path: 'campaigns', element: <RequirePermission anyOf={['marketing.read']}>{lazyEl(<CampaignsPage />)}</RequirePermission> },
            { path: 'campaigns/new', element: <RequirePermission anyOf={['marketing.manage']}>{lazyEl(<CampaignNewPage />)}</RequirePermission> },
            { path: 'campaigns/:campaignId', element: <RequirePermission anyOf={['marketing.read']}>{lazyEl(<CampaignDetailPage />)}</RequirePermission> },
            { path: 'payouts', element: <RequirePermission anyOf={['payouts.read']}><PayoutsPage /></RequirePermission> },
            { path: 'me', element: <MyAccountPage /> },
            { path: '*', element: <NotFoundPage /> },
          ],
        },
      ],
    },
  ];
}

export function App({ queryClient }: { queryClient: QueryClient }) {
  const [router] = useState(() => createBrowserRouter(buildRoutes(queryClient)));
  return <RouterProvider router={router} />;
}
