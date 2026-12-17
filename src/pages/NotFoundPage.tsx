import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/common/PageHeader';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" />
      <EmptyState
        title="Nothing at this address"
        hint="The link may be old or mistyped."
        action={
          <Button asChild variant="ghost" size="sm">
            <Link to="/">Back to overview</Link>
          </Button>
        }
      />
    </>
  );
}
