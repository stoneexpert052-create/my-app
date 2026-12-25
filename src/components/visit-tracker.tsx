'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { logVisit } from '@/lib/visits-analytics';

// Records ONE visit per page view in Firestore `visits`.
// Stores ONLY: time, opened page, approximate city/region/country,
// device type. The IP itself is NEVER stored — the geo lookup runs
// against free services and only their city/region/country answer is
// kept. Admin / supplier / representative pages are NOT counted, so
// Sir's own work does not inflate the numbers.
//
// WHY THE LOOKUP HAS FALLBACKS: the old code asked ONLY ipapi.co,
// once, with a 3-second timeout. ipapi.co's free tier allows just
// 1,000 lookups/day per IP — and Pakistani mobile networks share a
// few public IPs between thousands of users (CGNAT), so the shared
// quota is used up fast and the lookup answers "RateLimited" (we
// confirmed this live: ipapi.co already refuses this machine's IP).
// Every failure became "Unknown" with no second chance — that is why
// 99 of 201 visits showed Unknown and no Pakistani city appeared.
// Now the lookup tries three services in turn (ipapi.co, then
// ipwho.is, then freeipapi.com — all free, no key, HTTPS) and, as a
// last resort, takes the country code from Cloudflare's trace, so a
// real city + country is stored whenever any source answers.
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

type GeoResult = { city: string; country: string; region: string };

const GEO_UNKNOWN: GeoResult = { city: 'Unknown', country: 'Unknown', region: '' };

// One geo attempt: returns the parsed JSON, or null on timeout /
// non-200 / bad JSON. Never throws.
async function fetchGeoJson(url: string, ms: number): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function clean(value: unknown): string {
  const s = typeof value === 'string' ? value.trim() : '';
  return s && s.toLowerCase() !== 'unknown' ? s : '';
}

function cacheGeo(result: GeoResult): GeoResult {
  try {
    sessionStorage.setItem(GEO_KEY, JSON.stringify(result));
  } catch {
    // ignore storage errors
  }
  return result;
}

function countryNameFromCode(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

async function lookupCity(): Promise<GeoResult> {
  try {
    const cached = sessionStorage.getItem(GEO_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.city) {
        return {
          city: parsed.city || 'Unknown',
          country: parsed.country || 'Unknown',
          region: parsed.region || '',
        };
      }
    }
  } catch {
    // ignore bad cache
  }

  // 1) ipapi.co — primary. Often rate-limited on shared/mobile IPs.
  const a = await fetchGeoJson('https://ipapi.co/json/', 4000);
  if (a && !a.error) {
    const city = clean(a.city);
    const country = clean(a.country_name) || clean(a.country);
    if (city || country) {
      return cacheGeo({
        city: city || 'Unknown',
        country: country || 'Unknown',
        region: clean(a.region),
      });
    }
  }

  // 2) ipwho.is — free, no key, HTTPS, generous limits; works well on
  // Pakistani mobile networks.
  const b = await fetchGeoJson('https://ipwho.is/', 4000);
  if (b && b.success !== false) {
    const city = clean(b.city);
    const country = clean(b.country);
    if (city || country) {
      return cacheGeo({
        city: city || 'Unknown',
        country: country || 'Unknown',
        region: clean(b.region),
      });
    }
  }

  // 3) freeipapi.com — free, no key, HTTPS.
  const c = await fetchGeoJson('https://freeipapi.com/api/json', 4000);
  if (c) {
    const city = clean(c.cityName);
    const country = clean(c.countryName);
    if (city || country) {
      return cacheGeo({
        city: city || 'Unknown',
        country: country || 'Unknown',
        region: clean(c.regionName),
      });
    }
  }

  // 4) Last resort — Cloudflare's trace gives the country code only.
  // At least the country is recorded instead of a fully Unknown row.
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('https://www.cloudflare.com/cdn-cgi/trace', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const text = await res.text();
      const m = text.match(/^loc=([A-Z]{2})$/m);
      if (m) {
        return cacheGeo({
          city: 'Unknown',
          country: countryNameFromCode(m[1]),
          region: '',
        });
      }
    }
  } catch {
    // ignore — falls through to Unknown below
  }

  return GEO_UNKNOWN;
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
        region: geo.region || '',
        device: getDevice(),
      });
    });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return null;
}
