'use client';

// ---------------------------------------------------------------------------
// Customer Cards — one card/account per customer, built from every order
// source (app self-order / representative site bill / Sir's admin manual
// order), plus the Sir-only audit (activity log + profit/loss) and the
// representative activity feed.
// ---------------------------------------------------------------------------
// Storage rules followed here (same pattern as admin-actions):
//  - Admin (stoneexpert052, signed in) writes customer_cards meta.
//  - Reps write rep_activity best-effort; a Firestore failure never blocks
//    the rep's work — the record stays in the local cache and is still
//    visible on that device. NOTE: if Firestore rules stay admin-write-only,
//    rep activity from a rep's phone will NOT reach Sir's admin panel until
//    the rules allow writes to `rep_activity` (same as `representative_jobs`
//    today). The admin side always merges the local cache too.
// ---------------------------------------------------------------------------

import {
  collection,
  getDocs,
  doc,
  setDoc,
  addDoc,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { getDb } from './admin-actions';
import type { Order, SiteVisitJob } from './types';

export type OrderSource = 'app' | 'representative' | 'admin';

export const SOURCE_LABELS: Record<OrderSource, { ur: string; en: string }> = {
  app: { ur: 'ایپ — کسٹمر نے خود کیا', en: 'App — customer self-order' },
  representative: { ur: 'نمائندہ — سائٹ پر گیا', en: 'Representative — site visit' },
  admin: { ur: 'ایڈمن — سر نے خود کیا', en: 'Admin — Sir placed it' },
};

export const SOURCE_BADGE_CLASS: Record<OrderSource, string> = {
  app: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  representative: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
  admin: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
};

// ---------------------------------------------------------------------------
// Phone + key helpers
// ---------------------------------------------------------------------------

/** Normalize a Pakistani phone so 0300…, +92 300… and 92 300… all match. */
export function normalizePhone(raw: string | undefined | null): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('92')) return '0' + digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits;
  if (digits.length === 10 && digits.startsWith('3')) return '0' + digits;
  return digits;
}

/** One customer = one key. Phone wins; name only when no usable phone. */
export function customerKey(name: string | undefined | null, phone: string | undefined | null): string {
  const p = normalizePhone(phone);
  if (p.length >= 10) return `phone:${p}`;
  const n = (name || '').trim().toLowerCase();
  return `name:${n || 'نامعلوم'}`;
}

// ---------------------------------------------------------------------------
// Order source detection (new orders carry calculationDetails.source;
// older orders are detected from id prefix / flags / applicationType).
// ---------------------------------------------------------------------------

export function detectOrderSource(order: Order): {
  source: OrderSource;
  representativeName?: string;
  representativeId?: string;
} {
  const cd: any = (order as any).calculationDetails || {};
  const s = cd.source as string | undefined;
  if (s === 'representative_portal' || s === 'representative') {
    return { source: 'representative', representativeName: cd.representativeName, representativeId: cd.representativeId };
  }
  if (s === 'admin' || s === 'admin_manual') return { source: 'admin' };
  if (s === 'app') return { source: 'app' };
  const appType = String((order as any).applicationType || '').toLowerCase();
  if (appType.includes('representative')) {
    return { source: 'representative', representativeName: cd.representativeName, representativeId: cd.representativeId };
  }
  if ((order.id || '').startsWith('REP-ORD-')) return { source: 'representative' };
  if ((order.id || '').startsWith('ORD-MAN-') || cd.isManualCuttingOrder) return { source: 'admin' };
  return { source: 'app' };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CardOrderEntry = {
  id: string;
  kind: 'order' | 'rep-job';
  date: string;
  marbleName: string;
  totalPrice: number;
  status: string;
  source: OrderSource;
  representativeName?: string;
  representativeId?: string;
  linkedOrderId?: string;
  order?: Order;
  job?: SiteVisitJob;
};

export type CustomerAuditEntry = {
  id: string;
  at: string; // ISO date
  by: string; // who did it (name)
  byRole: 'admin' | 'representative' | 'customer' | 'system';
  action: string; // Urdu label, e.g. 'آرڈر ہوا'
  detail?: string;
};

export type CustomerCardMeta = {
  key: string;
  name: string;
  phone: string;
  assignedRepresentativeId?: string;
  assignedRepresentativeName?: string;
  hiddenFromReps?: boolean;
  auditTrail?: CustomerAuditEntry[];
  updatedAt?: string;
};

export type CustomerCard = {
  key: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  entries: CardOrderEntry[];
  totalOrders: number;
  totalSpent: number;
  lastDate: string;
  sources: OrderSource[];
  broughtByRepresentativeId?: string;
  broughtByRepresentativeName?: string;
  assignedRepresentativeId?: string;
  assignedRepresentativeName?: string;
  hiddenFromReps: boolean;
  // --- Sir-only audit (filled only when includeAudit is true) ---
  earned: number;
  knownCosts: number;
  profit: number;
  costBreakdown: { delivery: number; cuttingLabor: number; wastage: number };
  auditTrail: CustomerAuditEntry[];
};

export type RepActivityType =
  | 'opened'
  | 'customer'
  | 'measurement'
  | 'bill_opened'
  | 'bill_saved';

export type RepActivity = {
  id: string;
  representativeId: string;
  representativeName: string;
  type: RepActivityType;
  customerName: string;
  customerPhone: string;
  summary: string;
  billTotal?: number;
  saved: boolean;
  createdAt: string;
};

export const ACTIVITY_LABELS: Record<RepActivityType, string> = {
  opened: 'ایپ کھولی (پورٹل کھولا)',
  customer: 'کسٹمر کا نام/فون ڈالا',
  measurement: 'پیمائش لکھ رہا ہے',
  bill_opened: 'بل کھولا',
  bill_saved: 'بل محفوظ کیا',
};

// ---------------------------------------------------------------------------
// Known-cost lines for profit/loss.
// No rates are invented here: only cost lines the app already recorded are
// counted — delivery (order total minus items subtotal), cutting labour
// (manual orders), and wastage value from rep-job sections
// ((finalSqFt − totalSqFt) × rate). If a card has no recorded cost lines,
// knownCosts is 0 and the UI must say so.
// ---------------------------------------------------------------------------

export function orderKnownCosts(order: Order): { delivery: number; cuttingLabor: number; wastage: number } {
  const cd: any = (order as any).calculationDetails || {};
  let delivery = 0;
  const reqs = Array.isArray(cd.requirements) ? cd.requirements : [];
  if (reqs.length > 0) {
    const itemsTotal = reqs.reduce((s: number, r: any) => s + (Number(r?.total) || 0), 0);
    delivery = Math.max(0, (Number(order.totalPrice) || 0) - itemsTotal);
  }
  const cuttingLabor = Number(cd.cuttingLaborPKR) || 0;
  let wastage = 0;
  const sections = Array.isArray(cd.sections) ? cd.sections : [];
  for (const sec of sections) {
    const wSqFt = Math.max(0, (Number(sec?.finalSqFt) || 0) - (Number(sec?.totalSqFt) || 0));
    wastage += wSqFt * (Number(sec?.ratePerSqFt) || 0);
  }
  return { delivery: Math.round(delivery), cuttingLabor: Math.round(cuttingLabor), wastage: Math.round(wastage) };
}

export function jobKnownCosts(job: SiteVisitJob): { delivery: number; cuttingLabor: number; wastage: number } {
  let wastage = 0;
  for (const sec of job.siteMeasurements || []) {
    const wSqFt = Math.max(0, (Number((sec as any)?.finalSqFt) || 0) - (Number((sec as any)?.totalSqFt) || 0));
    wastage += wSqFt * (Number((sec as any)?.ratePerSqFt) || 0);
  }
  return { delivery: 0, cuttingLabor: 0, wastage: Math.round(wastage) };
}

// ---------------------------------------------------------------------------
// Build cards from orders + rep jobs + meta (+ rep activity for the audit)
// ---------------------------------------------------------------------------

export function buildCustomerCards(
  orders: Order[],
  jobs: SiteVisitJob[],
  metaMap: Record<string, CustomerCardMeta>,
  activities: RepActivity[] = [],
  opts: { includeAudit?: boolean } = {},
): CustomerCard[] {
  const includeAudit = !!opts.includeAudit;
  const byKey = new Map<string, CustomerCard>();
  const orderIds = new Set((orders || []).map(o => o?.id).filter(Boolean));

  const ensure = (name: string, phone: string, address = '', city = ''): CustomerCard => {
    const key = customerKey(name, phone);
    let card = byKey.get(key);
    if (!card) {
      card = {
        key,
        name: (name || 'نامعلوم کسٹمر').trim(),
        phone: normalizePhone(phone),
        address: address || '',
        city: city || '',
        entries: [],
        totalOrders: 0,
        totalSpent: 0,
        lastDate: '',
        sources: [],
        hiddenFromReps: false,
        earned: 0,
        knownCosts: 0,
        profit: 0,
        costBreakdown: { delivery: 0, cuttingLabor: 0, wastage: 0 },
        auditTrail: [],
      };
      byKey.set(key, card);
    }
    if (address && !card.address) card.address = address;
    if (city && !card.city) card.city = city;
    return card;
  };

  // --- Orders (all sources) ---
  for (const order of orders || []) {
    if (!order || !order.id) continue;
    const cd: any = (order as any).calculationDetails || {};
    const ci = cd.customerInfo || {};
    const phone = ci.phone || (order as any).customerContact || '';
    const card = ensure(order.customerName || ci.name || 'نامعلوم کسٹمر', phone, ci.address || '', ci.city || '');
    const src = detectOrderSource(order);
    const costs = orderKnownCosts(order);
    const costTotal = costs.delivery + costs.cuttingLabor + costs.wastage;
    card.entries.push({
      id: order.id,
      kind: 'order',
      date: order.date || '',
      marbleName: order.marbleName || 'آرڈر',
      totalPrice: Number(order.totalPrice) || 0,
      status: order.status || 'Pending',
      source: src.source,
      representativeName: src.representativeName,
      representativeId: src.representativeId,
      order,
    });
    card.totalSpent += Number(order.totalPrice) || 0;
    card.earned += Number(order.totalPrice) || 0;
    card.knownCosts += costTotal;
    card.costBreakdown.delivery += costs.delivery;
    card.costBreakdown.cuttingLabor += costs.cuttingLabor;
    card.costBreakdown.wastage += costs.wastage;
    if (!card.sources.includes(src.source)) card.sources.push(src.source);
    if (src.source === 'representative' && src.representativeId && !card.broughtByRepresentativeId) {
      card.broughtByRepresentativeId = src.representativeId;
      card.broughtByRepresentativeName = src.representativeName || 'نمائندہ';
    }
    if (order.date && (!card.lastDate || order.date > card.lastDate)) card.lastDate = order.date;
    if (includeAudit) {
      card.auditTrail.push({
        id: `audit-order-${order.id}`,
        at: order.date || new Date().toISOString(),
        by: src.source === 'representative' ? (src.representativeName || 'نمائندہ') : src.source === 'admin' ? 'سر (ایڈمن)' : (order.customerName || 'کسٹمر'),
        byRole: src.source === 'representative' ? 'representative' : src.source === 'admin' ? 'admin' : 'customer',
        action: 'آرڈر ہوا',
        detail: `${order.marbleName || 'آرڈر'} — PKR ${(Number(order.totalPrice) || 0).toLocaleString()} (${SOURCE_LABELS[src.source].ur})`,
      });
    }
  }

  // --- Rep jobs (a job with no linked order yet is still a bill on the card) ---
  for (const job of jobs || []) {
    if (!job || !job.id) continue;
    const linkedId = job.linkedOrderId || '';
    const alreadyCounted = linkedId && orderIds.has(linkedId);
    const card = ensure(job.customerName, job.customerPhone, job.customerAddress || '', job.customerCity || '');
    if (!card.broughtByRepresentativeId && job.representativeId) {
      card.broughtByRepresentativeId = job.representativeId;
      card.broughtByRepresentativeName = job.representativeName || 'نمائندہ';
    }
    if (!card.sources.includes('representative')) card.sources.push('representative');
    if (!alreadyCounted) {
      const costs = jobKnownCosts(job);
      const costTotal = costs.delivery + costs.cuttingLabor + costs.wastage;
      card.entries.push({
        id: job.id,
        kind: 'rep-job',
        date: job.updatedAt || job.createdAt || '',
        marbleName: 'نمائندے کا سائٹ بل',
        totalPrice: Number(job.grandTotalPKR) || 0,
        status: job.status || 'assigned',
        source: 'representative',
        representativeName: job.representativeName,
        representativeId: job.representativeId,
        linkedOrderId: linkedId || undefined,
        job,
      });
      card.totalSpent += Number(job.grandTotalPKR) || 0;
      card.earned += Number(job.grandTotalPKR) || 0;
      card.knownCosts += costTotal;
      card.costBreakdown.wastage += costs.wastage;
      const d = job.updatedAt || job.createdAt || '';
      if (d && (!card.lastDate || d > card.lastDate)) card.lastDate = d;
    }
    if (includeAudit) {
      card.auditTrail.push({
        id: `audit-job-${job.id}`,
        at: job.updatedAt || job.createdAt || new Date().toISOString(),
        by: job.representativeName || 'نمائندہ',
        byRole: 'representative',
        action: alreadyCounted ? 'نمائندے کا بل آرڈر سے جڑا' : 'نمائندے نے بل بنایا',
        detail: `${job.customerName} — PKR ${(Number(job.grandTotalPKR) || 0).toLocaleString()} (حالت: ${job.status || '—'})`,
      });
    }
  }

  // --- Rep activity records (unsaved work too) ---
  if (includeAudit) {
    for (const act of activities || []) {
      const key = customerKey(act.customerName, act.customerPhone);
      const card = byKey.get(key);
      if (!card) continue;
      card.auditTrail.push({
        id: `audit-act-${act.id}`,
        at: act.createdAt,
        by: act.representativeName || 'نمائندہ',
        byRole: 'representative',
        action: `${ACTIVITY_LABELS[act.type]}${act.saved ? ' (محفوظ ہوا)' : ' (محفوظ نہیں ہوا)'}`,
        detail: act.summary || '',
      });
    }
  }

  // --- Admin meta: assignment, hide, and recorded admin actions ---
  for (const card of byKey.values()) {
    const meta = metaMap[card.key];
    if (meta) {
      card.assignedRepresentativeId = meta.assignedRepresentativeId;
      card.assignedRepresentativeName = meta.assignedRepresentativeName;
      card.hiddenFromReps = !!meta.hiddenFromReps;
      if (includeAudit && Array.isArray(meta.auditTrail)) {
        card.auditTrail.push(...meta.auditTrail);
      }
    }
    card.totalOrders = card.entries.length;
    card.entries.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    card.profit = card.earned - card.knownCosts;
    if (includeAudit) {
      card.auditTrail.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    } else {
      card.auditTrail = [];
    }
  }

  return Array.from(byKey.values()).sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''));
}

/** A rep sees a card only if it is assigned to them (and not hidden), or they brought the customer. */
export function isCardVisibleToRep(card: CustomerCard, repId: string): boolean {
  if (!repId) return false;
  if (card.broughtByRepresentativeId === repId) return true;
  if (card.hiddenFromReps) return false;
  return card.assignedRepresentativeId === repId;
}

// ---------------------------------------------------------------------------
// Customer-card meta store (admin writes; Firestore `customer_cards`)
// ---------------------------------------------------------------------------

const META_CACHE_KEY = 'stone_expert_customer_card_meta';
const META_COLLECTION = 'customer_cards';

function readMetaCache(): Record<string, CustomerCardMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(META_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export async function getCustomerCardMeta(): Promise<Record<string, CustomerCardMeta>> {
  const local = readMetaCache();
  const db = getDb();
  if (!db) return local;
  try {
    const snap = await getDocs(collection(db, META_COLLECTION));
    const merged: Record<string, CustomerCardMeta> = { ...local };
    snap.forEach(d => {
      const data = { key: d.id, ...(d.data() as any) } as CustomerCardMeta;
      if (data.key) merged[data.key] = data;
    });
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(META_CACHE_KEY, JSON.stringify(merged)); } catch {}
    }
    return merged;
  } catch {
    return local;
  }
}

export async function saveCustomerCardMeta(
  meta: CustomerCardMeta,
  auditEntry?: { by: string; action: string; detail?: string },
): Promise<{ success: boolean; error?: string }> {
  const entry: CustomerAuditEntry | undefined = auditEntry
    ? {
        id: `audit-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        at: new Date().toISOString(),
        by: auditEntry.by || 'سر (ایڈمن)',
        byRole: 'admin',
        action: auditEntry.action,
        detail: auditEntry.detail,
      }
    : undefined;
  const existing = readMetaCache()[meta.key];
  const next: CustomerCardMeta = {
    ...existing,
    ...meta,
    updatedAt: new Date().toISOString(),
    auditTrail: [...(existing?.auditTrail || []), ...(entry ? [entry] : [])].slice(-100),
  };
  if (typeof window !== 'undefined') {
    try {
      const cache = readMetaCache();
      cache[next.key] = next;
      localStorage.setItem(META_CACHE_KEY, JSON.stringify(cache));
    } catch {}
  }
  const db = getDb();
  if (!db) return { success: true };
  try {
    await setDoc(doc(db, META_COLLECTION, next.key), next, { merge: true });
    return { success: true };
  } catch (e: any) {
    return { success: true, error: e?.message || 'Firestore save failed — kept locally' };
  }
}

// ---------------------------------------------------------------------------
// Representative activity store (Firestore `rep_activity` + local cache)
// Best-effort: a failed Firestore write never blocks the rep.
// ---------------------------------------------------------------------------

const ACTIVITY_CACHE_KEY = 'stone_expert_rep_activity';
const ACTIVITY_COLLECTION = 'rep_activity';
const ACTIVITY_CACHE_MAX = 300;

function readActivityCache(): RepActivity[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ACTIVITY_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export async function logRepActivity(
  input: Omit<RepActivity, 'id' | 'createdAt'>,
): Promise<void> {
  const activity: RepActivity = {
    ...input,
    id: `ACT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      const existing = readActivityCache();
      localStorage.setItem(
        ACTIVITY_CACHE_KEY,
        JSON.stringify([activity, ...existing].slice(0, ACTIVITY_CACHE_MAX)),
      );
    } catch {}
  }
  const db = getDb();
  if (!db) return;
  try {
    await addDoc(collection(db, ACTIVITY_COLLECTION), activity);
  } catch {
    // Best-effort only: the local cache still keeps the record.
  }
}

export async function getRepActivity(): Promise<RepActivity[]> {
  const local = readActivityCache();
  const db = getDb();
  if (!db) {
    return local.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  try {
    const q = query(collection(db, ACTIVITY_COLLECTION), orderBy('createdAt', 'desc'), limit(300));
    const snap = await getDocs(q);
    const fromDb: RepActivity[] = [];
    snap.forEach(d => {
      const data = { id: d.id, ...(d.data() as any) } as RepActivity;
      if (data.representativeId) fromDb.push(data);
    });
    const merged = new Map<string, RepActivity>();
    local.forEach(a => { if (a?.id) merged.set(a.id, a); });
    fromDb.forEach(a => { if (a?.id) merged.set(a.id, a); });
    const sorted = Array.from(merged.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(ACTIVITY_CACHE_KEY, JSON.stringify(sorted.slice(0, ACTIVITY_CACHE_MAX))); } catch {}
    }
    return sorted;
  } catch {
    return local.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
}

/** Local-date key (YYYY-MM-DD) for "today" filtering. */
export function localDayKey(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayLocalKey(): string {
  return localDayKey(new Date().toISOString());
}
