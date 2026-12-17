import { NavLink } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { OVERVIEW, visibleNav, type NavItem } from './nav';

function Item({ item, compact, onNavigate }: { item: NavItem; compact: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      aria-label={compact ? item.label : undefined}
      title={compact ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-bold transition-colors',
          compact && 'justify-center px-0',
          isActive ? 'bg-rose/[.14] text-cream shadow-[inset_3px_0_0_#FF4D6D]' : 'text-soft hover:bg-cream/[.05] hover:text-cream',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('size-5 shrink-0', isActive ? 'text-rose' : 'text-mute group-hover:text-soft')} aria-hidden />
          {!compact && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
}

/** `compact` = icon rail (768–1023px). */
export function SidebarContent({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { can } = useAuth();
  const items = [OVERVIEW, ...visibleNav(can)];
  return (
    <div className="flex h-full flex-col bg-deep">
      <div className={cn('flex h-16 items-center border-b border-line px-5', compact && 'justify-center px-0')}>
        {compact ? (
          <img src="/brand/emotalker-mark.svg" alt="EmoTalker Admin" className="size-8" />
        ) : (
          <img src="/brand/emotalker-logo-horizontal-dark.svg" alt="EmoTalker" className="h-7 w-auto" />
        )}
      </div>
      <nav aria-label="Main" className={cn('flex-1 space-y-1 overflow-y-auto p-3', compact && 'px-2')}>
        {items.map((item) => (
          <Item key={item.to} item={item} compact={compact} onNavigate={onNavigate} />
        ))}
      </nav>
      {!compact && <p className="border-t border-line px-5 py-4 text-xs text-mute">by BigNext Technologies</p>}
    </div>
  );
}
