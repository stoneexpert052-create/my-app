import { Suspense } from 'react';
import { marbles } from '@/lib/data';
import CompareClient from './compare-client';

export const dynamicParams = true;

export async function generateStaticParams(): Promise<{ marbleId: string }[]> {
  const uniqueIds = new Set<string>();

  for (const marble of marbles) {
    const id = marble?.id ? String(marble.id).trim() : '';
    if (id) {
      uniqueIds.add(id);
    }
  }

  for (const fallbackId of ['general-supplies-order', '1', '2']) {
    uniqueIds.add(fallbackId);
  }

  return Array.from(uniqueIds, (marbleId) => ({ marbleId }));
}

export default async function ComparePage({
  params,
}: {
  params: Promise<{ marbleId: string }> | { marbleId: string };
}) {
  const resolvedParams = await Promise.resolve(params);
  return (
    <Suspense fallback={<div className="min-h-screen w-full bg-muted/30" />}>
      <CompareClient marbleId={resolvedParams?.marbleId} />
    </Suspense>
  );
}
