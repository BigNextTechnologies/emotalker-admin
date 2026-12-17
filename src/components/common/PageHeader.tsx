import { useEffect, type ReactNode } from 'react';
import { usePageTitleSetter } from '@/components/layout/pageTitle';

export function PageHeader({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  const setTitle = usePageTitleSetter();
  useEffect(() => {
    setTitle(title);
    document.title = `${title} · EmoTalker Admin`;
  }, [title, setTitle]);
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] font-extrabold leading-tight text-cream">{title}</h1>
        {description && <p className="mt-1 text-sm text-soft">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
