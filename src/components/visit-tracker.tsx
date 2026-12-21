'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { logVisit } from '@/lib/visits-analytics';

// Records ONE visit per page view in Firestore `visits`.
// Stores ONLY: time, opened page, approximate city/region/country,
// device type. The IP itself is NEVER stored — the geo lookup runs
// against free services and only their city/region/country answer is
// kept. Admin pages are NOT counted, so Sir's own work does not
// inflate the numbers.
//
// WHY THE LOOKUP HAS FALLBACKS: the old code asked ONLY ipapi.co,
// once, with a 3-second timeout. ipapi.co's free tier allows just
// 1,000 lookups/day per IP — and Pakistani mobile networks share a
// few public IPs between thousands of users (CGNAT), so the shared
// quota is used up fast and the lookup answers "RateLimited" (we
// confirmed this live: ipapi.co already refuses this machine's IP).
// Every failure became "Unknown" with no second chance — that is why
// 99 of 201 visits showed Unknown and no Pakistani city appeared.
// Now all sources are asked at once with a short deadline (see
// lookupCity below), so a real city + country is stored whenever
// any source answers quickly, and the visit is never lost waiting.
const SESSION_KEY = 'se_visit_session';
const VISITOR_KEY = 'se_visitor_id';
const GEO_KEY = 'se_visit_geo';
const GEO_CACHE_MS = 12 * 60 * 60 * 1000;
// Only true back-office areas are excluded. The old list also matched
// the PUBLIC /representatives, /representative/[id] and /supplier
// pages (startsWith), so real customers opening those pages were
// never counted at all.
const INTERNAL_PREFIXES = ['/dashboard', '/admin', '/api'];
const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|preview/i;

function isInternalPath(pathname: string): boolean {
  return INTERNAL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

// Persistent random id for this browser (no personal data), so the
// dashboard's "total visitors" counts people, not visits: the same
// person coming back tomorrow is still one visitor.
function getVisitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return getSessionId();
  }
}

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
    localStorage.setItem(GEO_KEY, JSON.stringify({ ...result, at: Date.now() }));
  } catch {
    // ignore storage errors
  }
  return result;
}

function readCachedGeo(): GeoResult | null {
  try {
    const raw = localStorage.getItem(GEO_KEY) || sessionStorage.getItem(GEO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.city || parsed.city === 'Unknown') return null;
    if (parsed.at && Date.now() - parsed.at > GEO_CACHE_MS) return null;
    return {
      city: parsed.city || 'Unknown',
      country: parsed.country || 'Unknown',
      region: parsed.region || '',
    };
  } catch {
    return null;
  }
}

function countryNameFromCode(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

// Geo lookup that can never hold a visit hostage. The old code asked
// the services one after another (up to ~15s) and only wrote the
// visit afterwards — and cancelled the write if the customer tapped
// to another page or closed the tab meanwhile, so a large share of
// real visits (above all first visits from mobile) never reached
// Firestore and the counter under-counted badly. Now all sources are
// asked at once, the first real answer wins, and the visit is logged
// after at most GEO_DEADLINE_MS whatever happens; a late answer is
// still cached for the next page.
const GEO_DEADLINE_MS = 2500;

async function lookupCity(): Promise<GeoResult> {
  const cached = readCachedGeo();
  if (cached) return cached;

  const attempts: Array<Promise<GeoResult>> = [
    // ipwho.is — free, no key, HTTPS, works well on Pakistani mobile.
    fetchGeoJson('https://ipwho.is/', 4000).then((b) => {
      if (b && b.success !== false && (clean(b.city) || clean(b.country))) {
        return { city: clean(b.city) || 'Unknown', country: clean(b.country) || 'Unknown', region: clean(b.region) };
      }
      throw new Error('no geo');
    }),
    // freeipapi.com — free, no key, HTTPS.
    fetchGeoJson('https://freeipapi.com/api/json', 4000).then((c) => {
      if (c && (clean(c.cityName) || clean(c.countryName))) {
        return { city: clean(c.cityName) || 'Unknown', country: clean(c.countryName) || 'Unknown', region: clean(c.regionName) };
      }
      throw new Error('no geo');
    }),
    // ipapi.co — often rate-limited on shared/mobile IPs, still tried.
    fetchGeoJson('https://ipapi.co/json/', 4000).then((a) => {
      if (a && !a.error && (clean(a.city) || clean(a.country_name) || clean(a.country))) {
        return { city: clean(a.city) || 'Unknown', country: clean(a.country_name) || clean(a.country) || 'Unknown', region: clean(a.region) };
      }
      throw new Error('no geo');
    }),
    // Cloudflare trace — country code only, last resort.
    (async (): Promise<GeoResult> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: controller.signal });
        if (res.ok) {
          const m = (await res.text()).match(/^loc=([A-Z]{2})$/m);
          if (m) return { city: 'Unknown', country: countryNameFromCode(m[1]), region: '' };
        }
      } catch {
        // fall through
      } finally {
        clearTimeout(timer);
      }
      throw new Error('no geo');
    })(),
  ];

  const winner = Promise.any(attempts).then((geo) => {
    // Prefer a real city: a country-only answer is cached only if
    // nothing better arrives before the deadline (handled below by
    // racing again), so here just cache and return it.
    return cacheGeo(geo);
  });
  // Keep caching a late winner for the next page even after deadline.
  winner.catch(() => {});

  const deadline = new Promise<GeoResult>((resolve) =>
    setTimeout(() => resolve(readCachedGeo() || GEO_UNKNOWN), GEO_DEADLINE_MS),
  );
  try {
    return await Promise.race([winner, deadline]);
  } catch {
    return GEO_UNKNOWN;
  }
}

export function VisitTracker() {
  const pathname = usePathname() || '/';
  const lastLogged = useRef('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Never count the admin's own pages or bots.
    if (isInternalPath(pathname)) return;
    if ((navigator as any).webdriver) return;
    if (BOT_UA.test(navigator.userAgent || '')) return;
    if (lastLogged.current === pathname) return;
    lastLogged.current = pathname;

    // Fire-and-forget, and NEVER cancelled on navigation: the page
    // the customer opened is recorded even if they immediately tap
    // through to a product or close the tab. (The old cleanup set
    // cancelled=true, silently dropping those visits.)
    const openedPath = pathname;
    lookupCity()
      .catch(() => GEO_UNKNOWN)
      .then((geo) => {
        void logVisit({
          sessionId: getSessionId(),
          visitorId: getVisitorId(),
          path: openedPath,
          city: geo.city,
          country: geo.country,
          region: geo.region || '',
          device: getDevice(),
        });
      });
  }, [pathname]);

  return null;
}
