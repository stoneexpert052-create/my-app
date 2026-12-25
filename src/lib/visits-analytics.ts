// Visitors Analytics + Search Ranking — Stone Expert admin
// ------------------------------------------------------------------
// Privacy first: a visit stores ONLY date/time, opened page, city /
// country (approximate, from a free geo lookup — the IP itself is
// NEVER stored) and device type (mobile / computer). No name, no
// phone, no full IP, no exact location.
// Search ranking is a FULL list — rank 1 = most searched, then 2, 3,
// 4 ... to the end. No Top-10 cut, no limit.

import { collection, getDocs, query, orderBy, addDoc, limit } from 'firebase/firestore';
import { getDb, logFetchError } from './admin-actions';

// ------------------------------------------------------------------
// Types
// ------------------------------------------------------------------
export interface VisitLog {
  id: string;
  sessionId: string; // random per-browser-session id (not personal)
  path: string; // page that was opened, e.g. /product-detail/xyz
  city: string; // approximate city, or "Unknown"
  country: string; // country, or "Unknown"
  region?: string; // approximate region/province, e.g. Punjab (may be missing on old rows)
  device: 'mobile' | 'computer';
  timestamp: string; // ISO string
}

export interface SearchLogLike {
  id?: string;
  term: string;
  rawTerm?: string;
  found?: boolean;
  source?: string;
  timestamp: string;
}

export interface SearchRankRow {
  rank: number;
  term: string; // lower-cased key used for grouping
  displayTerm: string; // as the customer typed it
  total: number; // searched this many times in total
  today: number; // searched today
  last7: number; // searched in the last 7 days
  rangeCount: number; // searched inside the selected date range
  foundCount: number; // how many of those searches found a product
  found: boolean; // true if the product was found at least once
  voiceCount: number;
  textCount: number;
  lastSearched: string;
}

export interface VisitStats {
  todayVisitors: number; // unique sessions today
  yesterdayVisitors: number; // unique sessions yesterday
  last7Visitors: number; // unique sessions in the last 7 days
  totalVisitors: number; // unique sessions all time
  todayPageViews: number;
  rangePageViews: number;
  topPages: Array<{ path: string; views: number }>;
  topCities: Array<{ city: string; country: string; region: string; visits: number }>;
}

// ------------------------------------------------------------------
// Small helpers
// ------------------------------------------------------------------
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('timed out')), ms),
    ),
  ]);
}

export function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// ------------------------------------------------------------------
// Visit recording (called from the public storefront)
// ------------------------------------------------------------------
export async function logVisit(visit: {
  sessionId: string;
  path: string;
  city: string;
  country: string;
  region?: string;
  device: 'mobile' | 'computer';
}): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await addDoc(collection(db, 'visits'), {
      sessionId: visit.sessionId,
      path: visit.path || '/',
      city: visit.city || 'Unknown',
      country: visit.country || 'Unknown',
      region: visit.region || '',
      device: visit.device,
      timestamp: new Date().toISOString(),
    });
  } catch (e) {
    // Analytics must never break the shop — fail silently.
    console.warn('Visit log failed:', e);
  }
}

// Performance: only the 500 most recent visits are read — same limit
// as the searches page. The whole collection is NEVER read at once,
// and ranking/counting happens only when an admin page is open.
export async function getVisitLogs(): Promise<VisitLog[]> {
  const db = getDb();
  if (!db) return [];
  try {
    const q = query(
      collection(db, 'visits'),
      orderBy('timestamp', 'desc'),
      limit(500),
    );
    const snap = await withTimeout(getDocs(q), 5000);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<VisitLog, 'id'>),
    }));
  } catch (e) {
    logFetchError('Error getting visit logs', e);
    try {
      // Fallback also stays limited to 500 — never read the whole collection.
      const snap = await withTimeout(
        getDocs(query(collection(db, 'visits'), limit(500))),
        4000,
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<VisitLog, 'id'>),
      }));
      return list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    } catch (err) {
      logFetchError('Fallback error getting visit logs', err);
      return [];
    }
  }
}

// ------------------------------------------------------------------
// Search ranking — FULL list, most searched first, no limit.
// Rank 1 = most searched, rank 2 = next, and so on to the last row.
// ------------------------------------------------------------------
export function buildSearchRanking(
  logs: SearchLogLike[],
  rangeDays: number = 30,
  now: Date = new Date(),
): SearchRankRow[] {
  const todayKey = dayKey(now);
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const rangeAgo = new Date(now);
  rangeAgo.setDate(rangeAgo.getDate() - rangeDays);

  const map: Record<
    string,
    {
      term: string;
      displayTerm: string;
      total: number;
      today: number;
      last7: number;
      rangeCount: number;
      foundCount: number;
      voiceCount: number;
      textCount: number;
      lastSearched: string;
    }
  > = {};

  logs.forEach((log) => {
    const key = (log.term || log.rawTerm || '').trim().toLowerCase();
    if (!key) return;
    if (!map[key]) {
      map[key] = {
        term: key,
        displayTerm: (log.rawTerm || log.term || key).trim(),
        total: 0,
        today: 0,
        last7: 0,
        rangeCount: 0,
        foundCount: 0,
        voiceCount: 0,
        textCount: 0,
        lastSearched: log.timestamp || '',
      };
    }
    const row = map[key];
    const t = log.timestamp ? new Date(log.timestamp) : null;
    row.total += 1;
    if (log.found === true) row.foundCount += 1;
    if (log.source === 'voice') row.voiceCount += 1;
    else row.textCount += 1;
    if (t && !isNaN(t.getTime())) {
      if (dayKey(t) === todayKey) row.today += 1;
      if (t >= sevenDaysAgo) row.last7 += 1;
      if (t >= rangeAgo) row.rangeCount += 1;
      if (!row.lastSearched || t > new Date(row.lastSearched)) {
        row.lastSearched = log.timestamp;
      }
    }
  });

  // Most searched first; ties broken by most recent search.
  const ranked = Object.values(map).sort(
    (a, b) => b.total - a.total || b.lastSearched.localeCompare(a.lastSearched),
  );

  return ranked.map((row, i) => ({
    ...row,
    rank: i + 1,
    found: row.foundCount > 0,
  }));
}

// ------------------------------------------------------------------
// Visit stats — visitors = unique sessions, page views = all records
// ------------------------------------------------------------------
export function buildVisitStats(
  visits: VisitLog[],
  rangeDays: number = 7,
  now: Date = new Date(),
): VisitStats {
  const todayStart = startOfDay(now);
  const yesterday = new Date(todayStart);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayEnd = todayStart;
  const sevenDaysAgo = new Date(todayStart);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const rangeAgo = new Date(todayStart);
  rangeAgo.setDate(rangeAgo.getDate() - rangeDays);

  const uniqueSessions = (list: VisitLog[]) =>
    new Set(list.map((v) => v.sessionId || v.id)).size;

  const todayList = visits.filter((v) => {
    const t = new Date(v.timestamp);
    return !isNaN(t.getTime()) && t >= todayStart;
  });
  const yesterdayList = visits.filter((v) => {
    const t = new Date(v.timestamp);
    return !isNaN(t.getTime()) && t >= yesterday && t < yesterdayEnd;
  });
  const last7List = visits.filter((v) => {
    const t = new Date(v.timestamp);
    return !isNaN(t.getTime()) && t >= sevenDaysAgo;
  });
  const rangeList = visits.filter((v) => {
    const t = new Date(v.timestamp);
    return !isNaN(t.getTime()) && t >= rangeAgo;
  });

  const countBy = (list: VisitLog[], keyFn: (v: VisitLog) => string) => {
    const m: Record<string, number> = {};
    list.forEach((v) => {
      const k = keyFn(v);
      m[k] = (m[k] || 0) + 1;
    });
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .map(([key, views]) => ({ key, views }));
  };

  const topPages = countBy(rangeList, (v) => v.path || '/').map((p) => ({
    path: p.key,
    views: p.views,
  }));

  const topCities = countBy(
    rangeList,
    (v) => `${v.city || 'Unknown'}|||${v.region || ''}|||${v.country || 'Unknown'}`,
  ).map((c) => {
    const [city, region, country] = c.key.split('|||');
    return { city, region: region || '', country, visits: c.views };
  });

  return {
    todayVisitors: uniqueSessions(todayList),
    yesterdayVisitors: uniqueSessions(yesterdayList),
    last7Visitors: uniqueSessions(last7List),
    totalVisitors: uniqueSessions(visits),
    todayPageViews: todayList.length,
    rangePageViews: rangeList.length,
    topPages,
    topCities,
  };
}
