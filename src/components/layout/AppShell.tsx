import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { SidebarContent } from './Sidebar';
import { TopBar } from './TopBar';
import { PageTitleProvider } from './pageTitle';

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  return (
    <PageTitleProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2">
        Skip to content
      </a>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-[72px] shrink-0 border-r border-line md:block lg:hidden">
          <SidebarContent compact />
        </aside>
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-line lg:block">
          <SidebarContent />
        </aside>
        <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" aria-describedby={undefined}>
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </SheetContent>
        </Dialog>
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onOpenMenu={() => setMenuOpen(true)} />
          <main id="main" key={location.pathname} className="mx-auto w-full max-w-content flex-1 px-4 py-6 sm:px-6">
            <Outlet />
          </main>
        </div>
      </div>
    </PageTitleProvider>
  );
}
