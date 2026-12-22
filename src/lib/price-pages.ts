/**
 * Live rate data for the SEO marble/granite price pages.
 *
 * RATE RULE — rates are NEVER hard-coded here and the bundled
 * `marbles-data.json` is NOT the source of truth. Rates come from the
 * live Firestore collection `marbles` — the same place Sir edits rates
 * in the admin panel — so when he changes a rate there, the next page
 * load (after the 60-second revalidation window) shows the new rate
 * with no code push. This mirrors the server-safe pattern in
 * `src/lib/product-seo.ts` (resolveProductForSeo): same named Firestore
 * database, same public-read rules, no 'use client' imports.
 *
 * FALLBACK — only if the Firestore list read fails or times out
 * (8 s — a price page must never hang on a slow live read; the app's
 * ~4.4 MB collection) does the page fall back to the bundled catalogue,
 * and the page then says so on screen ("saved catalogue" note). The
 * fallback shows older rates, never invented ones.
 *
 * Fixing labour rates and delivery charges below are Sir's own rules
 * (given 2026-12-01 / 2026-12-05). They stay as written until Sir
 * himself changes them — they are not product rates.
 */
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, collection, getDocs, type Firestore } from 'firebase/firestore';
import { firebaseConfig } from '@/firebase/config';
import { getBundledMarbles } from '@/lib/instant-catalog';
import { groupCatalogForDisplay, hasRealPhoto, pricedVariantsBySize } from '@/lib/size-rates';
import type { Marble } from '@/lib/types';

export type PriceRow = {
  name: string;
  id: string;
  kind: string;
  startingPrice: number;
  sizeLabel: string;
  /** Every priced size, smallest first (24, 36, 48, 52, gangsaw last). */
  sizeRates: Array<{ size: string; price: number }>;
  bestUse: string;
  hasPhoto: boolean;
};

export type PriceSource = 'live' | 'bundled';

export type PriceData = {
  rows: PriceRow[];
  source: PriceSource;
  fetchedAt: string;
};

let priceFirestore: Firestore | null = null;

function getPriceFirestore(): Firestore | null {
  try {
    const app: FirebaseApp = getApps().length
      ? getApp()
      : initializeApp(firebaseConfig as Record<string, string>);
    if (!priceFirestore) {
      const dbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
      priceFirestore =
        dbId && dbId !== '(default)' ? getFirestore(app, dbId) : getFirestore(app);
    }
    return priceFirestore;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) =>
      setTimeout(() => reject(new Error('Live marble list read timed out')), ms),
    ),
  ]);
}

type RawMarble = {
  id: string;
  name?: unknown;
  materialType?: unknown;
  origin?: unknown;
  uses?: unknown;
  isDeleted?: unknown;
  isHidden?: unknown;
  variants?: unknown;
};

function toRow(m: RawMarble): PriceRow | null {
  if (typeof m.name !== 'string' || !m.name.trim()) return null;
  if (m.isDeleted === true || m.isHidden === true) return null;
  const variants = Array.isArray(m.variants) ? m.variants : [];
  // All size rates, smallest size first — never only the biggest size.
  const sizeRates = pricedVariantsBySize(
    variants as Array<{ id: string; size: string; thickness: string; price: number | null }>,
  ).map((v) => ({
    // Size + thickness together: a 24" 6-sutar counter rate must never
    // read like a 12x24 4-sutar tile rate (Sir, 2026-12-22).
    size:
      [(v.size || '').trim(), (v.thickness || '').trim()].filter(Boolean).join(' ') ||
      'Standard',
    price: v.price as number,
  }));
  const best = sizeRates[0] ? { price: sizeRates[0].price, size: sizeRates[0].size } : null;
  if (!best) return null;
  const materialType = typeof m.materialType === 'string' ? m.materialType : 'Marble';
  const origin = typeof m.origin === 'string' ? m.origin : '';
  // materialType in live data varies: 'Marble', 'Local Marble',
  // 'Imported Marble', 'Granite', 'Local Granite', 'Imported Granite',
  // plus non-stone types (Vanity, Tiles, Corian, …) which these price
  // pages do not list. Match by substring, not exact equality.
  const lower = materialType.toLowerCase();
  const kind = lower.includes('granite')
    ? 'Granite'
    : lower.includes('marble')
      ? origin === 'Imported'
        ? 'Imported Marble'
        : 'Local Marble'
      : materialType;
  return {
    name: m.name.trim(),
    id: m.id,
    kind,
    startingPrice: best.price,
    sizeLabel: best.size,
    sizeRates,
    bestUse: typeof m.uses === 'string' && m.uses.trim() ? m.uses.trim() : kind,
    hasPhoto: hasRealPhoto({ imageUrl: typeof (m as { imageUrl?: unknown }).imageUrl === 'string' ? (m as { imageUrl: string }).imageUrl : '' }),
  };
}

/** Live list from Firestore `marbles`, falling back to the bundled catalogue. */
export async function getPriceData(): Promise<PriceData> {
  const fetchedAt = new Date().toISOString();
  try {
    const db = getPriceFirestore();
    if (!db) throw new Error('Firestore unavailable');
    const snap = await withTimeout(getDocs(collection(db, 'marbles')), 8000);
    const rows = groupCatalogForDisplay(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as unknown as Marble[],
    )
      .map((d) => toRow(d as unknown as RawMarble))
      .filter((r): r is PriceRow => r !== null)
      .sort((a, b) => Number(b.hasPhoto) - Number(a.hasPhoto) || a.startingPrice - b.startingPrice);
    if (rows.length === 0) throw new Error('Live marble list came back empty');
    return { rows, source: 'live', fetchedAt };
  } catch {
    // Fallback only — Firestore unreachable or too slow. Bundled rates
    // may be older; the page labels them as the saved catalogue.
    const rows = groupCatalogForDisplay(getBundledMarbles())
      .map((m) => toRow(m as unknown as RawMarble))
      .filter((r): r is PriceRow => r !== null)
      .sort((a, b) => Number(b.hasPhoto) - Number(a.hasPhoto) || a.startingPrice - b.startingPrice);
    return { rows, source: 'bundled', fetchedAt };
  }
}

export function marbleRows(data: PriceData): PriceRow[] {
  return data.rows.filter((r) => r.kind === 'Local Marble' || r.kind === 'Imported Marble');
}

export function graniteRows(data: PriceData): PriceRow[] {
  return data.rows.filter((r) => r.kind === 'Granite');
}

/** Sir's own fixing labour rates (given 2026-12-01). Client provides marble. */
export const FIXING_RATES = [
  { work: 'Simple floor, 12x24, 4-sutar', rate: 'PKR 60 / sq ft' },
  { work: 'Counter slab, window sill, coping, stairs (6-sutar)', rate: 'PKR 150–200 / sq ft' },
  { work: 'Flooring with big gangsaw sheet', rate: 'PKR 250–350 / sq ft' },
  { work: 'Mechanical fixing (labour only)', rate: 'PKR 200–250 / sq ft' },
  { work: 'Mechanical fixing with ordinary clips', rate: 'PKR 300–350 / sq ft' },
  { work: 'Big gangsaw sheet on a wall (labour only)', rate: 'PKR 350–500 / sq ft' },
];

/** Sir's own delivery rule (given 2026-12-05). */
export const DELIVERY_TEXT =
  'One Suzuki trip costs a fixed PKR 6,000 in Rawalpindi and Islamabad and carries up to 200 sq ft of marble (1–200 sq ft = one trip). Above 200 sq ft the fare splits into more trips at the same per-trip rate — for example, over 200 sq ft = two trips = PKR 12,000. Trips = ceil(total sq ft / 200); delivery = trips × PKR 6,000.';

export const CONTACT = {
  name: 'Stone Expert',
  address: 'Plot # 375-A, Potohar Road, I-9/3, Islamabad',
  phone: '0300-3634052',
  whatsapp: '0339-9991052',
};

export function formatPkr(n: number): string {
  return `PKR ${n.toLocaleString('en-PK')}`;
}
