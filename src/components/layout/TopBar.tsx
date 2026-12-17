import { Link } from 'react-router-dom';
import { ChevronDown, Languages, LogOut, Menu, UserRound } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { roleLabel } from '@/auth/permissions';
import { env } from '@/config/env';
import { LANGUAGES, setLanguage, useLanguage, type LanguageCode } from '@/lib/language';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Pill } from '@/components/common/Pill';
import { initials } from '@/lib/utils';
import { usePageTitle } from './pageTitle';

function EnvBadge() {
  if (!env.envLabel) return null;
  const tone = env.envLabel === 'PRODUCTION' ? 'rose' : env.envLabel === 'STAGING' ? 'lilac' : 'mute';
  return (
    <Pill tone={tone} className="tracking-wider">
      {env.envLabel}
    </Pill>
  );
}

export function TopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { me, logout } = useAuth();
  const title = usePageTitle();
  const lang = useLanguage();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-deep/95 px-4 backdrop-blur md:px-6">
      <Button variant="subtle" size="icon" className="md:hidden" aria-label="Open menu" onClick={onOpenMenu}>
        <Menu />
      </Button>
      <p className="min-w-0 flex-1 truncate font-display text-lg font-bold">{title}</p>
      <EnvBadge />
      <Select value={lang} onValueChange={(v) => setLanguage(v as LanguageCode)}>
        <SelectTrigger className="min-h-10 w-auto gap-1.5 border-transparent bg-transparent px-2.5" aria-label="Language for server messages">
          <Languages className="size-4 text-soft" aria-hidden />
          <span className="hidden text-sm font-bold uppercase sm:inline">{lang}</span>
        </SelectTrigger>
        <SelectContent align="end" className="w-44">
          {LANGUAGES.map((l) => (
            <SelectItem key={l.code} value={l.code}>
              {l.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {me && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-h-11 items-center gap-2 rounded-control px-2 hover:bg-cream/[.06]"
              aria-label={`Account menu for ${me.name}`}
            >
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-brand font-display font-extrabold text-white">
                {initials(me.name)}
              </span>
              <span className="hidden text-left leading-tight lg:block">
                <span className="block max-w-40 truncate text-sm font-bold">{me.name}</span>
                <span className="block text-xs text-soft">{roleLabel(me.role)}</span>
              </span>
              <ChevronDown className="size-4 text-soft" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              <span className="block truncate font-bold text-cream">{me.name}</span>
              <Pill tone="lilac" className="mt-1">
                {roleLabel(me.role)}
              </Pill>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/me">
                <UserRound /> My account
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void logout()}>
              <LogOut /> Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </header>
  );
}
