'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { clearDataCaches } from '@/lib/admin-actions';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // Recovery must not re-render the same stale state: clear the catalog
  // caches (in-memory + localStorage) so the retry re-fetches live data
  // instead of re-throwing on the same bad document.
  const handleRetry = () => {
    try {
      clearDataCaches('marbles');
      clearDataCaches('fixingMaterials');
      clearDataCaches('serviceProviders');
    } catch {}
    reset();
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 text-center">
      <h1 className="text-3xl font-bold mb-2">Something went wrong!</h1>
      <p className="text-muted-foreground mb-4">An unexpected error occurred.</p>
      <div className="flex items-center gap-3">
        <Button onClick={handleRetry} variant="default">
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Return Home</Link>
        </Button>
      </div>
    </div>
  );
}
