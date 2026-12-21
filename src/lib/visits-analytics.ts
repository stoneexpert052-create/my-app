// Visitors Analytics + Search Ranking — Stone Expert admin
// ------------------------------------------------------------------
// Privacy first: a visit stores ONLY date/time, opened page, city /
// country (approximate, from a free geo lookup — the IP itself is
// NEVER stored) and device type (mobile / computer). No name, no
// phone, no full IP, no exact location.
// Search ranking is a FULL list — rank 1 = most searched, then 2, 3,
// 4 ... to the end. No Top-10 cut, no limit.

import { collection, getDocs, query, orderBy, addDoc, limit, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { getDb, logFetchError } from './admin-actions';

// ------------------------------------------------------------------
// Types
// ------------------------------------------------------------------
export interface VisitLog {
  id: string;
  sessionId: string; // random per-browser-session id (not personal)
  visitorId?: string; // random per-browser id kept in localStorage, so a
  // returning person is counted once in "total visitors" (old rows lack it)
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
  visitorId?: string;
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
      visitorId: visit.visitorId || visit.sessionId,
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

// How many recent visit records the dashboard reads. This used to be
// 500, which silently capped "total visitors (all time)": once the
// shop passed 500 page views, older visitors fell out of the window
// and the total stopped growing (and could even shrink). Now the
// dashboard pages through up to VISIT_LOG_LIMIT records and says so
// honestly if even that is not the whole collection.
export const VISIT_LOG_LIMIT = 5000;
const VISIT_PAGE_SIZE = 500;

export interface VisitLogsResult {
  logs: VisitLog[];
  truncated: boolean; // true when more records exist beyond the limit
  limit: number;
}

export async function getVisitLogs(): Promise<VisitLogsResult> {
  const db = getDb();
  if (!db) return { logs: [], truncated: false, limit: VISIT_LOG_LIMIT };
  try {
    const logs: VisitLog[] = [];
    let cursor: QueryDocumentSnapshot | undefined;
    let truncated = false;
    while (logs.length < VISIT_LOG_LIMIT) {
      const pageSize = Math.min(VISIT_PAGE_SIZE, VISIT_LOG_LIMIT - logs.length);
      const q = cursor
        ? query(collection(db, 'visits'), orderBy('timestamp', 'desc'), startAfter(cursor), limit(pageSize))
        : query(collection(db, 'visits'), orderBy('timestamp', 'desc'), limit(pageSize));
      const snap = await withTimeout(getDocs(q), 8000);
      snap.docs.forEach((d) => logs.push({ id: d.id, ...(d.data() as Omit<VisitLog, 'id'>) }));
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
      if (logs.length >= VISIT_LOG_LIMIT) truncated = true;
    }
    return { logs, truncated, limit: VISIT_LOG_LIMIT };
  } catch (e) {
    logFetchError('Error getting visit logs', e);
    try {
      const snap = await withTimeout(
        getDocs(query(collection(db, 'visits'), limit(VISIT_PAGE_SIZE))),
        4000,
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<VisitLog, 'id'>),
      }));
      list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      return { logs: list, truncated: true, limit: VISIT_LOG_LIMIT };
    } catch (err) {
      logFetchError('Fallback error getting visit logs', err);
      return { logs: [], truncated: false, limit: VISIT_LOG_LIMIT };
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
  // Inclusive calendar-day windows: "last 7 days" = today + previous 6
  // days (the old code counted 8 days, and a 1-day "today" range
  // wrongly included all of yesterday).
  const sevenDaysAgo = startOfDay(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  const rangeAgo = startOfDay(now);
  rangeAgo.setDate(rangeAgo.getDate() - (Math.max(1, rangeDays) - 1));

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
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  const rangeAgo = new Date(todayStart);
  rangeAgo.setDate(rangeAgo.getDate() - (Math.max(1, rangeDays) - 1));

  // Visitors = distinct people (persistent visitorId), falling back to
  // the session id for rows recorded before visitorId existed.
  const uniqueSessions = (list: VisitLog[]) =>
    new Set(list.map((v) => v.visitorId || v.sessionId || v.id)).size;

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
