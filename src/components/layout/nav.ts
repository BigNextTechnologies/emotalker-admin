import { ArrowUpCircle, Bell, ClipboardList, FileText, Flag, Gift, LayoutDashboard, Megaphone, MessageSquareHeart, Share2, ShieldCheck, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { Permission } from '@/auth/permissions';
import { features } from '@/config/features';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Any one of these grants access. */
  anyOf: Permission[];
  hidden?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/users', label: 'Users', icon: Users, anyOf: ['users.read'] },
  { to: '/reports', label: 'Reports', icon: Flag, anyOf: ['reports.view'], hidden: !features.reports },
  { to: '/offers', label: 'Offers', icon: Gift, anyOf: ['offers.read', 'offers.manage'] },
  { to: '/referrals', label: 'Referrals', icon: Share2, anyOf: ['referrals.read'] },
  { to: '/campaigns', label: 'Marketing campaigns', icon: Megaphone, anyOf: ['marketing.read'] },
  { to: '/notifications', label: 'Push notifications', icon: Bell, anyOf: ['notifications.read'] },
  { to: '/popups', label: 'App popups', icon: MessageSquareHeart, anyOf: ['popups.read'] },
  { to: '/settings/app-updates', label: 'Settings · App updates', icon: ArrowUpCircle, anyOf: ['app_updates.read'] },
  { to: '/invoices', label: 'Invoices', icon: FileText, anyOf: ['invoices.read'] },
  { to: '/payouts', label: 'Host payouts', icon: Wallet, anyOf: ['payouts.read'] },
  { to: '/admins', label: 'Admins', icon: ShieldCheck, anyOf: ['admins.read'] },
  { to: '/audit-logs', label: 'Audit logs', icon: ClipboardList, anyOf: ['audit_logs.read'] },
];

export const OVERVIEW: NavItem = { to: '/', label: 'Overview', icon: LayoutDashboard, anyOf: [] };

export function visibleNav(can: (p: Permission) => boolean): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.hidden && i.anyOf.some(can));
}
