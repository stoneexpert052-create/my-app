'use client';

import { useEffect, useRef } from 'react';
import { logSearchTerm } from '@/lib/admin-actions';

// Records a customer search for the admin Search Analytics / ranking.
//
// Why this exists (2026-12-21): the admin panel looked "frozen" — the
// same first-day numbers for today / 7 days / 30 days. Live Firestore
// showed only 54 searches ever, latest 2026-12-20, because the ONLY
// logging call site was the header search form submit. The places
// customers actually search — the /products live filter, the sale
// popup search, the fixing-materials catalog — filter as you type and
// never logged anything.
//
// This hook logs the SETTLED term: after the customer stops typing for
// ~1.2s, once per distinct term per few minutes (sessionStorage), so
// keystrokes ("b", "bl", "bla"...) and re-renders never inflate counts.
const SETTLE_MS = 1200;
const DEDUPE_MS = 5 * 60 * 1000;
const MIN_TERM_LENGTH = 3;

export function useSearchLogger(
  term: string,
  found: boolean,
  ready: boolean = true,
  source: 'text' | 'voice' = 'text',
) {
  const foundRef = useRef(found);
  foundRef.current = found;

  useEffect(() => {
    if (!ready) return;
    const clean = (term || '').trim();
    if (clean.length < MIN_TERM_LENGTH) return;
    // Don't record searches typed inside the admin panel itself.
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard')) return;

    const timer = window.setTimeout(() => {
      const key = `search-logged:${source}:${clean.toLowerCase()}`;
      try {
        const last = Number(sessionStorage.getItem(key) || 0);
        if (Date.now() - last < DEDUPE_MS) return;
        sessionStorage.setItem(key, String(Date.now()));
      } catch {
        // sessionStorage unavailable — still log; worst case a repeat.
      }
      void logSearchTerm(clean, foundRef.current, source);
    }, SETTLE_MS);

    return () => window.clearTimeout(timer);
  }, [term, ready, source]);
}
