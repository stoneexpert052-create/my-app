// Client-side live catalog snapshot for the direct Gemini Live connection.
//
// The old /api/live-ws relay (server.ts) built this snapshot on the server
// and pushed it to the browser. That relay never runs on Firebase App
// Hosting, so the browser now loads the same live Firestore data itself
// with the client SDK (named database, public read) and falls back to the
// bundled instant catalog if Firestore is unreachable.
//
// Mirrors server.ts loadLiveAppSnapshot / fallbackData field-for-field so
// the assistant's knowledge stays identical. No API key or secret here.

import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/init';
import {
  getBundledBusinessConfig,
  getBundledCostsConfig,
  getBundledFixingMaterials,
  getBundledMarbles,
  getBundledServiceProviders,
} from '@/lib/instant-catalog';
import initialOrders from '@/lib/orders-data.json';
import type {
  CatalogFixing,
  CatalogMarble,
  CatalogPartnerCompany,
  CatalogRepresentative,
  CatalogServiceProvider,
  FullAppSnapshot,
} from '@/lib/live-concierge-logic';

export interface LiveOrderSummary {
  id: string;
  customerName: string;
  customerPhone?: string;
  marbleName: string;
  quantity?: number;
  totalPrice: number;
  status: string;
  date: string;
}

export interface LiveSnapshot {
  app: FullAppSnapshot;
  orders: LiveOrderSummary[];
}

function stripBase64Url(url?: string): string {
  const s = (url || '').trim();
  if (!s || s.startsWith('data:')) return '';
  return s;
}

function stripMarbleHeavyFields(m: any): CatalogMarble {
  return {
    id: String(m.id || ''),
    name: String(m.name || ''),
    materialType: String(m.materialType || 'Marble'),
    category: m.category ? String(m.category) : undefined,
    origin: m.origin ? String(m.origin) : 'Local',
    uses: m.uses ? String(m.uses) : '',
    characteristics: m.characteristics ? String(m.characteristics) : '',
    description: m.description ? String(m.description).slice(0, 320) : '',
    imageUrl: stripBase64Url(m.imageUrl),
    stockStatus: m.stockStatus ? String(m.stockStatus) : 'in_stock',
    onSale: Boolean(m.onSale),
    discount: Number(m.discount) || 0,
    isHidden: Boolean(m.isHidden),
    variants: Array.isArray(m.variants)
      ? m.variants.map((v: any, i: number) => ({
          id: String(v?.id || `v-${i}`),
          size: String(v?.size || 'Standard'),
          thickness: String(v?.thickness || ''),
          price: Number(v?.price) || 0,
        }))
      : [],
  };
}

function stripFixingHeavyFields(f: any): CatalogFixing {
  return {
    id: String(f.id || ''),
    name: String(f.name || ''),
    category: String(f.category || 'Chemical'),
    price: Number(f.price) || 0,
    unit: f.unit ? String(f.unit) : 'unit',
    description: f.description ? String(f.description).slice(0, 280) : '',
    stockStatus: f.stockStatus ? String(f.stockStatus) : 'in_stock',
    isHidden: Boolean(f.isHidden),
    onSale: Boolean(f.onSale),
    discount: Number(f.discount) || 0,
    imageUrl: stripBase64Url(f.imageUrl),
  };
}

// Same public defaults the server relay used when Firestore was empty.
const DEFAULT_REPS: CatalogRepresentative[] = [
  {
    id: 'rep-fayyaz-hussain-dha2',
    nameEn: 'Fayyaz Hussain',
    nameUr: 'فیاض حسین',
    phone: '0303-5190554',
    whatsapp: '923035190554',
    regionEn: 'Islamabad DHA Phase 2 & Surrounding Areas',
    regionUr: 'اسلام آباد ڈی ایچ اے ٹو اور اس کے آس پاس کے علاقے',
    cities: ['Islamabad', 'DHA Phase 2', 'Potohar Road I-9/3', 'Bahria Town', 'Rawalpindi'],
    designationEn: 'Regional Representative & Coordinator (DHA 2)',
    officeAddressEn: 'Plot # 375-A, Potohar Road, I-9/3, Islamabad',
    isActive: true,
  },
];

const DEFAULT_PARTNERS: CatalogPartnerCompany[] = [
  {
    id: 'partner_pak_royal',
    nameEn: 'Pak Royal Marbles',
    nameUr: 'پاک رائل ماربلز',
    descriptionEn: 'Premium Ziarat White & Badal Grey marble quarry processors.',
    isWorkingWith: true,
  },
  {
    id: 'partner_topsun_stone',
    nameEn: 'Topsun Stone Industries',
    nameUr: 'ٹاپ سن اسٹون انڈسٹریز',
    descriptionEn: 'Official distributor for imported Italian Granite, Onyx, and quartz.',
    isWorkingWith: true,
  },
  {
    id: 'partner_national_granite',
    nameEn: 'National Granite & Marble',
    nameUr: 'نیشنل گرینائٹ اینڈ ماربل',
    descriptionEn: 'Heavy duty commercial black granite slab cutting & edge profiling.',
    isWorkingWith: true,
  },
];

function buildFallbackSnapshot(): LiveSnapshot {
  const businessConfig = getBundledBusinessConfig() as Record<string, any>;
  const costsConfig = getBundledCostsConfig() as Record<string, any>;
  const bundledOrders = (Array.isArray(initialOrders) ? initialOrders : []) as any[];
  return {
    app: {
      marbles: getBundledMarbles().map(stripMarbleHeavyFields),
      fixingMaterials: getBundledFixingMaterials().map(stripFixingHeavyFields),
      serviceProviders: getBundledServiceProviders().map((p: any) => ({
        id: String(p.id || ''),
        name: String(p.name || ''),
        service: String(p.service || 'Service Provider'),
        phone: String(p.phone || ''),
        status: p.status ? String(p.status) : 'active',
        rating: Number(p.rating) || 5,
        jobs: Array.isArray(p.jobs)
          ? p.jobs.map((j: any) => ({
              id: j?.id ? String(j.id) : undefined,
              title: String(j?.title || ''),
              price: Number(j?.price) || 0,
              unit: String(j?.unit || 'sqft'),
            }))
          : [],
      })) as CatalogServiceProvider[],
      representatives: DEFAULT_REPS,
      partnerCompanies: DEFAULT_PARTNERS,
      costsConfig,
      businessConfig,
      buildYourHome: undefined,
      renovation: undefined,
      quotationItems: [],
      quotationTotalPKR: 0,
      activeProduct: null,
    },
    orders: bundledOrders.map((o: any) => ({
      id: String(o.id || ''),
      customerName: String(o.customerName || 'Customer'),
      customerPhone: o.customerPhone ? String(o.customerPhone) : '',
      marbleName: String(o.marbleName || ''),
      quantity: Number(o.quantity) || 0,
      totalPrice: Number(o.totalPrice) || 0,
      status: String(o.status || 'Pending'),
      date: String(o.date || o.updatedAt || ''),
    })),
  };
}

const LIVE_SNAPSHOT_TTL_MS = 60_000;
let liveSnapshotCache: { data: LiveSnapshot; fetchedAt: number } | null = null;
let liveSnapshotInFlight: Promise<LiveSnapshot> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/**
 * Loads the live app snapshot from Firestore (named database, client SDK).
 * Falls back to the bundled instant catalog when Firestore is unreachable,
 * so the assistant still knows the products. Cached 60s, in-flight deduped.
 */
export function fetchLiveAppSnapshot(forceRefresh = false): Promise<LiveSnapshot> {
  const now = Date.now();
  if (!forceRefresh && liveSnapshotCache && now - liveSnapshotCache.fetchedAt < LIVE_SNAPSHOT_TTL_MS) {
    return Promise.resolve(liveSnapshotCache.data);
  }
  if (liveSnapshotInFlight) return liveSnapshotInFlight;

  liveSnapshotInFlight = (async () => {
    const fallback = buildFallbackSnapshot();
    let db: ReturnType<typeof initializeFirebase>['firestore'] | null = null;
    try {
      db = initializeFirebase().firestore;
    } catch {
      db = null;
    }
    if (!db) return fallback;

    try {
      const [
        marblesSnap,
        fixingsSnap,
        providersSnap,
        repsSnap,
        partnersSnap,
        ordersSnap,
        homepageDoc,
        homepageContentDoc,
        costsDoc,
        buildRatesDoc,
        renovationDoc,
      ] = await withTimeout(
        Promise.all([
          getDocs(collection(db, 'marbles')).catch(() => null),
          getDocs(collection(db, 'fixing_materials')).catch(() => null),
          getDocs(collection(db, 'service_providers')).catch(() => null),
          getDocs(collection(db, 'representatives')).catch(() => null),
          getDocs(collection(db, 'partner_companies')).catch(() => null),
          getDocs(collection(db, 'orders')).catch(() => null),
          getDoc(doc(db, 'config', 'homepage')).catch(() => null),
          getDoc(doc(db, 'config', 'homepage_content')).catch(() => null),
          getDoc(doc(db, 'config', 'costs')).catch(() => null),
          getDoc(doc(db, 'config', 'build_your_home_rates')).catch(() => null),
          getDoc(doc(db, 'settings', 'renovation_rates')).catch(() => null),
        ]),
        8000,
        [null, null, null, null, null, null, null, null, null, null, null]
      );

      const liveMarbles: CatalogMarble[] = [];
      marblesSnap?.forEach((d) => {
        const raw = d.data();
        if (raw && typeof raw.name === 'string' && raw.name.trim()) {
          liveMarbles.push(stripMarbleHeavyFields({ id: d.id, ...raw }));
        }
      });

      const liveFixings: CatalogFixing[] = [];
      fixingsSnap?.forEach((d) => {
        const raw = d.data();
        if (raw && typeof raw.name === 'string' && raw.name.trim()) {
          liveFixings.push(stripFixingHeavyFields({ id: d.id, ...raw }));
        }
      });

      const liveProviders: CatalogServiceProvider[] = [];
      providersSnap?.forEach((d) => {
        const raw = d.data();
        if (raw && typeof raw.name === 'string' && raw.name.trim()) {
          liveProviders.push({
            id: d.id,
            name: String(raw.name),
            service: String(raw.service || 'Service Provider'),
            phone: String(raw.phone || ''),
            status: raw.status ? String(raw.status) : 'active',
            rating: Number(raw.rating) || 5,
            jobs: Array.isArray(raw.jobs)
              ? raw.jobs.map((j: any) => ({
                  id: j?.id ? String(j.id) : undefined,
                  title: String(j?.title || ''),
                  price: Number(j?.price) || 0,
                  unit: String(j?.unit || 'sqft'),
                }))
              : [],
          });
        }
      });

      const liveReps: CatalogRepresentative[] = [];
      repsSnap?.forEach((d) => {
        const raw = d.data();
        if (raw && (raw.nameEn || raw.nameUr)) {
          liveReps.push({
            id: d.id,
            nameEn: String(raw.nameEn || raw.nameUr || ''),
            nameUr: raw.nameUr ? String(raw.nameUr) : '',
            phone: String(raw.phone || ''),
            whatsapp: raw.whatsapp ? String(raw.whatsapp) : '',
            regionEn: String(raw.regionEn || raw.regionUr || ''),
            regionUr: raw.regionUr ? String(raw.regionUr) : '',
            cities: Array.isArray(raw.cities) ? raw.cities.map(String) : [],
            designationEn: raw.designationEn ? String(raw.designationEn) : '',
            officeAddressEn: raw.officeAddressEn ? String(raw.officeAddressEn) : '',
            isActive: raw.isActive !== false,
          });
        }
      });

      const livePartners: CatalogPartnerCompany[] = [];
      partnersSnap?.forEach((d) => {
        const raw = d.data();
        if (raw && (raw.nameEn || raw.nameUr)) {
          livePartners.push({
            id: d.id,
            nameEn: String(raw.nameEn || raw.nameUr || ''),
            nameUr: raw.nameUr ? String(raw.nameUr) : '',
            descriptionEn: raw.descriptionEn ? String(raw.descriptionEn) : '',
            isWorkingWith: raw.isWorkingWith !== false,
            websiteUrl: raw.websiteUrl ? String(raw.websiteUrl) : '',
          });
        }
      });

      const liveOrders: LiveOrderSummary[] = [];
      ordersSnap?.forEach((d) => {
        const raw = d.data();
        if (raw) {
          liveOrders.push({
            id: String(raw.id || d.id),
            customerName: String(raw.customerName || 'Customer'),
            customerPhone: raw.customerPhone
              ? String(raw.customerPhone)
              : raw.calculationDetails?.customerInfo?.phone
                ? String(raw.calculationDetails.customerInfo.phone)
                : '',
            marbleName: String(raw.marbleName || ''),
            quantity: Number(raw.quantity) || 0,
            totalPrice: Number(raw.totalPrice) || 0,
            status: String(raw.status || 'Pending'),
            date: String(raw.date || raw.updatedAt || ''),
          });
        }
      });

      const mergedBusinessConfig: Record<string, any> = {
        ...fallback.app.businessConfig,
        ...(homepageDoc?.exists() ? homepageDoc.data() : {}),
      };
      delete mergedBusinessConfig.logoUrl;
      delete mergedBusinessConfig.letterheadUrl;

      const mergedCostsConfig: Record<string, any> = {
        ...fallback.app.costsConfig,
        ...(costsDoc?.exists() ? costsDoc.data() : {}),
      };

      const data: LiveSnapshot = {
        app: {
          ...fallback.app,
          marbles: liveMarbles.length > 0 ? liveMarbles : fallback.app.marbles,
          fixingMaterials: liveFixings.length > 0 ? liveFixings : fallback.app.fixingMaterials,
          serviceProviders: liveProviders.length > 0 ? liveProviders : fallback.app.serviceProviders,
          representatives: liveReps.length > 0 ? liveReps : fallback.app.representatives,
          partnerCompanies: livePartners.length > 0 ? livePartners : fallback.app.partnerCompanies,
          businessConfig: mergedBusinessConfig,
          costsConfig: mergedCostsConfig,
          buildYourHome: buildRatesDoc?.exists() ? buildRatesDoc.data() : undefined,
          renovation: renovationDoc?.exists() ? renovationDoc.data() : undefined,
          quotationItems: [],
          quotationTotalPKR: 0,
          activeProduct: null,
        },
        orders: liveOrders.length > 0 ? liveOrders : fallback.orders,
      };

      liveSnapshotCache = { data, fetchedAt: Date.now() };
      return data;
    } catch (err) {
      console.warn('[LiveSnapshot] Firestore snapshot failed, using bundled catalog:', err);
      return liveSnapshotCache?.data || fallback;
    } finally {
      liveSnapshotInFlight = null;
    }
  })();

  return liveSnapshotInFlight;
}
