'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { logVisit } from '@/lib/visits-analytics';

// Records ONE visit per page view in Firestore `visits`.
// Stores ONLY: time, opened page, approximate city/country, device type.
// The IP itself is NEVER stored — the geo lookup runs against a free
// service (ipapi.co) and only its city/country answer is kept. If the
// lookup fails, city is saved as "Unknown" and the page is never left
// blank. Admin / supplier / representative pages are NOT counted, so
// Sir's own work does not inflate the numbers.
const SESSION_KEY = 'se_visit_session';
const GEO_KEY = 'se_visit_geo';
const INTERNAL_PREFIXES = ['/dashboard', '/admin', '/supplier', '/representative', '/api'];

function getSessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return `s-${Date.now()}`;
  }
}

function getDevice(): 'mobile' | 'computer' {
  if (typeof navigator === 'undefined') return 'computer';
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? 'mobile'
    : 'computer';
}

async function lookupCity(): Promise<{ city: string; country: string }> {
  try {
    const cached = sessionStorage.getItem(GEO_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.city) return parsed;
    }
  } catch {
    // ignore bad cache
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('geo lookup failed');
    const data = await res.json();
    const result = {
      city: (data?.city as string) || 'Unknown',
      country: (data?.country_name as string) || 'Unknown',
    };
    try {
      sessionStorage.setItem(GEO_KEY, JSON.stringify(result));
    } catch {
      // ignore storage errors
    }
    return result;
  } catch {
    return { city: 'Unknown', country: 'Unknown' };
  }
}

export function VisitTracker() {
  const pathname = usePathname() || '/';
  const lastLogged = useRef('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Never count the admin's own pages or bots.
    if (INTERNAL_PREFIXES.some((p) => pathname.startsWith(p))) return;
    if ((navigator as any).webdriver) return;
    if (lastLogged.current === pathname) return;
    lastLogged.current = pathname;

    // Fire-and-forget: the page NEVER waits for the geo lookup or the
    // Firestore write. Nothing here blocks rendering or navigation.
    let cancelled = false;
    lookupCity().then((geo) => {
      if (cancelled) return;
      void logVisit({
        sessionId: getSessionId(),
        path: pathname,
        city: geo.city,
        country: geo.country,
        device: getDevice(),
      });
    });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return null;
}
