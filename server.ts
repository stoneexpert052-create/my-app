import 'dotenv/config';
import http from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { parse } from 'node:url';
import next from 'next';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  type Firestore,
} from 'firebase/firestore';

interface CatalogVariant {
  id: string;
  size: string;
  thickness: string;
  price: number;
}

interface CatalogMarble {
  id: string;
  name: string;
  materialType: string;
  category?: string;
  origin?: string;
  uses?: string;
  characteristics?: string;
  description?: string;
  imageUrl?: string;
  stockStatus?: string;
  onSale?: boolean;
  discount?: number;
  isHidden?: boolean;
  variants?: CatalogVariant[];
}

interface CatalogFixing {
  id: string;
  name: string;
  category: string;
  price: number;
  unit?: string;
  description?: string;
  stockStatus?: string;
  isHidden?: boolean;
  onSale?: boolean;
  discount?: number;
  imageUrl?: string;
}

interface CatalogServiceProvider {
  id: string;
  name: string;
  service: string;
  phone: string;
  status?: string;
  rating?: number;
  jobs?: Array<{ id?: string; title: string; price: number; unit: string }>;
}

interface CatalogRepresentative {
  id: string;
  nameEn: string;
  nameUr?: string;
  phone: string;
  whatsapp?: string;
  regionEn: string;
  regionUr?: string;
  cities?: string[];
  designationEn?: string;
  officeAddressEn?: string;
  isActive?: boolean;
}

interface CatalogPartnerCompany {
  id: string;
  nameEn: string;
  nameUr?: string;
  descriptionEn?: string;
  isWorkingWith?: boolean;
  websiteUrl?: string;
}

interface QuotationItemSummary {
  name: string;
  type: string;
  total: number;
}

interface OurWorkProjectSummary {
  titleEn: string;
  titleUr: string;
  locationEn: string;
  categoryEn: string;
}

interface FullAppSnapshot {
  marbles: CatalogMarble[];
  fixingMaterials: CatalogFixing[];
  serviceProviders: CatalogServiceProvider[];
  representatives: CatalogRepresentative[];
  partnerCompanies: CatalogPartnerCompany[];
  costsConfig: Record<string, any>;
  businessConfig: Record<string, any>;
  homepageContent?: Record<string, any>;
  buildYourHome?: Record<string, any>;
  renovation?: Record<string, any>;
  ourWorkProjects?: OurWorkProjectSummary[];
  quotationItems: QuotationItemSummary[];
  quotationTotalPKR: number;
  activeProduct?: { id: string; name?: string } | null;
}

interface AdminOrderSummary {
  id: string;
  customerName: string;
  customerPhone?: string;
  marbleName: string;
  quantity?: number;
  totalPrice: number;
  status: string;
  date: string;
}

interface AdminStateSnapshot {
  orders: AdminOrderSummary[];
  marbles: CatalogMarble[];
  fixingMaterials: CatalogFixing[];
  suppliers: any[];
  proposals: any[];
  rateRequests: any[];
  partnerApplications: any[];
  serviceProviders: CatalogServiceProvider[];
  representatives: CatalogRepresentative[];
  missedSearches: string[];
  buildRatesSummary?: Record<string, any>;
  dailyRates?: Record<string, any>;
  currentAdminPath: string;
}

function toSeoThumbUrl(rawUrl: string | undefined, name: string, id: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return `https://placehold.co/600x400?text=${encodeURIComponent(`Stone Expert - ${name}`)}`;
  }
  if (trimmed.startsWith('data:') || trimmed.includes('/api/stone-image/stone-expert-')) {
    return trimmed;
  }
  const slug =
    (name || 'marble')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) || 'marble';
  const params = new URLSearchParams({ id });
  if (trimmed.startsWith('http') || trimmed.startsWith('/images/')) {
    params.set('src', trimmed);
  }
  return `/api/stone-image/stone-expert-${slug}.jpg?${params.toString()}`;
}

function readJsonSafe<T>(relPath: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[Server] Failed loading ${relPath}:`, err);
    return fallback;
  }
}

function loadFallbackAppSnapshot(): { app: FullAppSnapshot; orders: AdminOrderSummary[] } {
  const marbles = readJsonSafe<CatalogMarble[]>('src/lib/marbles-data.json', []);
  const fixingMaterials = readJsonSafe<CatalogFixing[]>('src/lib/fixing-materials-data.json', []);
  const serviceProviders = readJsonSafe<CatalogServiceProvider[]>(
    'src/lib/service-providers-data.json',
    []
  );
  const businessConfig = readJsonSafe<Record<string, any>>('src/lib/config.json', {});
  const costsConfig = readJsonSafe<Record<string, any>>('src/lib/costs.json', {});
  const orders = readJsonSafe<AdminOrderSummary[]>('src/lib/orders-data.json', []);

  const defaultReps: CatalogRepresentative[] = [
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

  const defaultPartners: CatalogPartnerCompany[] = [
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

  const defaultOurWork: OurWorkProjectSummary[] = [
    {
      titleEn: 'Luxury Badal Staircase & Sills',
      titleUr: 'لگری بادل ماربل سیڑھیاں',
      locationEn: 'DHA Phase 6, Rawalpindi',
      categoryEn: 'Staircase',
    },
    {
      titleEn: 'Ziarat White Mirror Floor',
      titleUr: 'زیارت وائٹ آئینہ نما فرش',
      locationEn: 'Bahria Town Phase 4, Islamabad',
      categoryEn: 'Flooring',
    },
    {
      titleEn: 'Polished Black Granite Countertop',
      titleUr: 'چمکدار بلیک گرینائٹ کچن کاؤنٹر',
      locationEn: 'G-11, Islamabad',
      categoryEn: 'Kitchen Counter',
    },
    {
      titleEn: 'Custom Travertine Vanity Unit',
      titleUr: 'خصوصی ٹریورٹائن باتھ روم وینٹی',
      locationEn: 'F-8/3, Islamabad',
      categoryEn: 'Bathroom Vanity',
    },
    {
      titleEn: 'Golden Granite Entrance Steps',
      titleUr: 'سنہری گرینائٹ داخلی سیڑھیاں',
      locationEn: 'Chaklala Scheme III, Rawalpindi',
      categoryEn: 'Entrance',
    },
    {
      titleEn: 'Verona Marble Fireplace Cladding',
      titleUr: 'ورونا ماربل فائر پلیس وال ٹائل',
      locationEn: 'Koral Town, Islamabad',
      categoryEn: 'Wall Cladding',
    },
  ];

  return {
    app: {
      marbles: Array.isArray(marbles) ? marbles.map(stripMarbleHeavyFields) : [],
      fixingMaterials: Array.isArray(fixingMaterials)
        ? fixingMaterials.map(stripFixingHeavyFields)
        : [],
      serviceProviders: Array.isArray(serviceProviders) ? serviceProviders : [],
      representatives: defaultReps,
      partnerCompanies: defaultPartners,
      costsConfig,
      businessConfig,
      ourWorkProjects: defaultOurWork,
      quotationItems: [],
      quotationTotalPKR: 0,
      activeProduct: null,
    },
    orders: Array.isArray(orders) ? orders : [],
  };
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

let serverFirestoreInstance: Firestore | null = null;
function getServerFirestore(): Firestore | null {
  if (serverFirestoreInstance) return serverFirestoreInstance;
  try {
    const cfg = readJsonSafe<Record<string, any>>('firebase-applet-config.json', {});
    if (!cfg.projectId || !cfg.apiKey) return null;
    const existingApps = getApps();
    const app: FirebaseApp = existingApps.length > 0 ? existingApps[0] : initializeApp(cfg);
    serverFirestoreInstance = cfg.firestoreDatabaseId
      ? getFirestore(app, cfg.firestoreDatabaseId)
      : getFirestore(app);
    return serverFirestoreInstance;
  } catch (err) {
    console.warn('[Server] Could not initialize Firestore for Live AI:', err);
    return null;
  }
}

const LIVE_FIRESTORE_TTL_MS = 60_000;
let liveSnapshotCache: {
  data: { app: FullAppSnapshot; orders: AdminOrderSummary[] };
  fetchedAt: number;
} | null = null;
let liveSnapshotInFlight: Promise<{ app: FullAppSnapshot; orders: AdminOrderSummary[] }> | null =
  null;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function loadLiveAppSnapshot(
  forceRefresh = false
): Promise<{ app: FullAppSnapshot; orders: AdminOrderSummary[] }> {
  const now = Date.now();
  if (!forceRefresh && liveSnapshotCache && now - liveSnapshotCache.fetchedAt < LIVE_FIRESTORE_TTL_MS) {
    return liveSnapshotCache.data;
  }
  if (liveSnapshotInFlight) return liveSnapshotInFlight;

  liveSnapshotInFlight = (async () => {
    const db = getServerFirestore();
    if (!db) return fallbackData;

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
        4500,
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

      const liveOrders: AdminOrderSummary[] = [];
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
        ...fallbackData.app.businessConfig,
        ...(homepageDoc?.exists() ? homepageDoc.data() : {}),
      };
      delete mergedBusinessConfig.logoUrl;
      delete mergedBusinessConfig.letterheadUrl;

      const mergedCostsConfig: Record<string, any> = {
        ...fallbackData.app.costsConfig,
        ...(costsDoc?.exists() ? costsDoc.data() : {}),
      };

      const data = {
        app: {
          ...fallbackData.app,
          marbles: liveMarbles.length > 0 ? liveMarbles : fallbackData.app.marbles,
          fixingMaterials:
            liveFixings.length > 0 ? liveFixings : fallbackData.app.fixingMaterials,
          serviceProviders:
            liveProviders.length > 0 ? liveProviders : fallbackData.app.serviceProviders,
          representatives: liveReps.length > 0 ? liveReps : fallbackData.app.representatives,
          partnerCompanies:
            livePartners.length > 0 ? livePartners : fallbackData.app.partnerCompanies,
          businessConfig: mergedBusinessConfig,
          homepageContent: homepageContentDoc?.exists() ? homepageContentDoc.data() : undefined,
          costsConfig: mergedCostsConfig,
          buildYourHome: buildRatesDoc?.exists() ? buildRatesDoc.data() : undefined,
          renovation: renovationDoc?.exists() ? renovationDoc.data() : undefined,
          ourWorkProjects: fallbackData.app.ourWorkProjects,
          quotationItems: [],
          quotationTotalPKR: 0,
          activeProduct: null,
        },
        orders: liveOrders.length > 0 ? liveOrders : fallbackData.orders,
      };

      liveSnapshotCache = { data, fetchedAt: Date.now() };
      return data;
    } catch (err) {
      console.warn('[Server] Live Firestore snapshot refresh failed, using fallback:', err);
      return liveSnapshotCache?.data || fallbackData;
    } finally {
      liveSnapshotInFlight = null;
    }
  })();

  return liveSnapshotInFlight;
}

function buildFullAppSummary(snapshot: FullAppSnapshot): string {
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const visibleFixings = (snapshot.fixingMaterials || []).filter((f) => !f.isHidden);
  const activeProviders = (snapshot.serviceProviders || []).filter(
    (p) => !p.status || p.status === 'active'
  );
  const activeReps = (snapshot.representatives || []).filter((r) => r.isActive !== false);
  const activePartners = (snapshot.partnerCompanies || []).filter((p) => p.isWorkingWith !== false);

  const byCategory: Record<string, string[]> = {};
  for (const m of visibleMarbles) {
    const catKey = m.category || m.materialType || 'Marble';
    if (!byCategory[catKey]) byCategory[catKey] = [];
    const prices = (m.variants || []).map((v) => Number(v.price) || 0).filter((p) => p > 0);
    const minP = prices.length ? Math.min(...prices) : 0;
    const maxP = prices.length ? Math.max(...prices) : 0;
    const priceLabel = minP === maxP ? `Rs.${minP}` : `Rs.${minP}-${maxP}`;
    const saleTag = m.onSale ? ` [SALE ${m.discount || 0}%]` : '';
    const stockTag =
      m.stockStatus && m.stockStatus !== 'in_stock' ? ` [${m.stockStatus}]` : '';
    byCategory[catKey].push(`${m.name}(id:${m.id},${m.origin || 'Local'},${priceLabel}${saleTag}${stockTag})`);
  }

  const categoryLines = Object.entries(byCategory)
    .map(([cat, list]) => `- ${cat} (${list.length}): ${list.join(', ')}`)
    .join('\n');

  const fixingsLine = visibleFixings
    .map(
      (f) =>
        `${f.name}(id:${f.id},${f.category},Rs.${f.price}/${f.unit || 'unit'}${f.onSale ? ' SALE' : ''})`
    )
    .join(', ');

  const providersLine = activeProviders
    .map((p) => {
      const jobsStr = (p.jobs || [])
        .map((j) => `${j.title}:Rs.${j.price}/${j.unit}`)
        .join('; ');
      return `${p.name} [${p.service}, Ph:${p.phone}${jobsStr ? `, Rates: ${jobsStr}` : ''}]`;
    })
    .join(' | ');

  const repsLine = activeReps
    .map(
      (r) =>
        `${r.nameEn}/${r.nameUr || ''} (${r.regionEn}, Ph:${r.phone}, Cities:${(r.cities || []).join('/')})`
    )
    .join(' | ');

  const partnersLine = activePartners.map((p) => p.nameEn).join(', ');

  const costs = snapshot.costsConfig || {};
  const edge = costs.edgeProfilePrices || {};
  const fr = costs.fixingRates || {};
  const cfg = snapshot.businessConfig || {};
  const branches = Array.isArray(cfg.cardAddresses)
    ? cfg.cardAddresses.map((b: any) => `${b.title}: ${b.address}`).join(' | ')
    : cfg.address || 'Plot # 375-A, Potohar Road, I-9/3, Islamabad';

  const ourWorkLine = (snapshot.ourWorkProjects || [])
    .map((p) => `${p.titleEn} (${p.categoryEn}, ${p.locationEn})`)
    .join(' | ');

  const summarizeRateMap = (obj?: Record<string, any>): string => {
    if (!obj || typeof obj !== 'object') return '';
    const parts: string[] = [];
    for (const [sectionKey, sectionVal] of Object.entries(obj)) {
      if (sectionKey === 'updatedAt') continue;
      if (Array.isArray(sectionVal)) {
        const names = sectionVal
          .slice(0, 6)
          .map((item: any) =>
            item?.name || item?.title
              ? `${item.name || item.title}${item.rate ? `:Rs.${item.rate}` : ''}`
              : ''
          )
          .filter(Boolean);
        if (names.length) parts.push(`${sectionKey}: ${names.join(', ')}`);
      } else if (sectionVal && typeof sectionVal === 'object') {
        const subItems = Object.entries(sectionVal)
          .slice(0, 6)
          .map(([k, v]: [string, any]) => {
            if (typeof v === 'number') return `${k}:Rs.${v}`;
            if (v && typeof v === 'object' && ('rate' in v || 'price' in v || 'min' in v)) {
              const rateStr =
                v.rate ?? v.price ?? (v.min && v.max ? `${v.min}-${v.max}` : v.min || '');
              return `${v.label || k}:Rs.${rateStr}`;
            }
            return k;
          });
        if (subItems.length) parts.push(`${sectionKey}(${subItems.join(', ')})`);
      } else if (typeof sectionVal === 'number') {
        parts.push(`${sectionKey}:Rs.${sectionVal}`);
      }
    }
    return parts.join(' | ').slice(0, 900);
  };

  const buildSummaryLine =
    summarizeRateMap(snapshot.buildYourHome) ||
    'Grey Structure, Flooring, Electrical, Plumbing, Interior Painting & Stone Fabrication estimator available on /build-your-home';
  const renovationSummaryLine =
    summarizeRateMap(snapshot.renovation) ||
    'Flooring Replacement, Kitchen Counter Remodel, Bathroom Vanity Upgrade, Wall Cladding & Chemical Polishing on /renovation';

  return `
COMPLETE LIVE PORTAL INVENTORY & CAPABILITIES (100% LIVE FIRESTORE VISIBILITY — NOTHING HIDDEN):
- Total Visible Stones (${visibleMarbles.length}):
${categoryLines || 'None'}

- Fixing Chemicals, Adhesives, Spacers, Tools & Labor/Wages (${visibleFixings.length}):
${fixingsLine || 'None'}

- Active Service Providers / Fixers / Polishers / Suzuki Transport (${activeProviders.length}):
${providersLine || 'None'}

- Regional Representatives (${activeReps.length}):
${repsLine || 'None'}

- Partner Marble Companies: ${partnersLine || 'Pak Royal Marbles, Topsun Stone, National Granite'}

- Build Your Home Estimator (/build-your-home): ${buildSummaryLine}

- Home Renovation Services (/renovation): ${renovationSummaryLine}

- Completed Projects Portfolio (/our-work): ${ourWorkLine || 'DHA Phase 6 Badal Staircase, Bahria Town Phase 4 Ziarat White Floor, G-11 Black Granite Kitchen, F-8/3 Travertine Vanity, Chaklala Scheme III Entrance Steps, Koral Town Verona Fireplace'}

- Fabrication, Cutting, Wastage & Delivery Rules:
  Sink Cut: Rs.${costs.sinkCutCost || 3000}, Stove Cut: Rs.${costs.stoveCutCost || 3000}, Inner Cut: Rs.${costs.innerCutRft || 30}/rft, Wastage: ${costs.wastagePercentage || 15}%, Delivery: Rs.${costs.deliveryCostPerTrip || 5000} per ${costs.sqftPerDeliveryTrip || 200} sqft.
  Edge Profiles (PKR/rft): Tukker Rs.${edge.tukker || 60}, Half-Gola Rs.${edge.halfGola || 90}, Full-Gola Rs.${edge.gola || 120}, Diamond Rs.${edge.diamond || 150}, Litac Simple Rs.${edge.litacSimple || 250}, Litac Groove Rs.${edge.litacGroove || 300}.
  Fixing Labour (client provides marble, PKR/sqft): Simple floor 12x24 4-sutar Rs.${fr.simpleFloor?.min || 60} (rate may change after site visit); Counter/sill/coping/stairs 6-sutar Rs.${fr.counterSillCopingStairs?.min || 150}-${fr.counterSillCopingStairs?.max || 200}; Big gangsaw sheet floor Rs.${fr.gangsawFloor?.min || 250}-${fr.gangsawFloor?.max || 350} (book-match is the expensive end); Mechanical fixing labour Rs.${fr.mechanicalLabour?.min || 200}-${fr.mechanicalLabour?.max || 250}, with ordinary clips Rs.${fr.mechanicalClips?.min || 300}-${fr.mechanicalClips?.max || 350} (better clips/bolts/jelly decided on site); Big gangsaw sheet on wall, labour only Rs.${fr.wallGangsaw?.min || 350}-${fr.wallGangsaw?.max || 500} (frame/backlight extra). With normal market bond (e.g. Extreme) add Rs.${costs.bondPerSqft || 50}/sqft.
  On-Site AutoCAD Service: When Stone Expert supplies marble, our team visits the client's site, makes an AutoCAD drawing on site, shows the client the layout/design and piece sizes, and takes the client's agreement before starting work — a service ordinary fixers do not offer.

- Branches & Contacts:
  CEO: ${cfg.ceoName || 'Fida Hussain'} (${cfg.businessPhoneNumber || cfg.ceoPhone || '0300-3634052'}), WhatsApp: ${cfg.businessWhatsAppNumber || '923003634052'}
  Offices: ${branches}

- ALL App Pages & Tools (use navigate_to_page, search_catalog, get_app_overview, or track_order):
  1. Home & Category Grids: / (Local Marble, Imported Marble, Local Granite, Imported Granite, Marble Tiles, Corian, Facade Stone, MDM Material, Artificial Stone, Limestone, Inlay, Antique, Vanity, Sale & Discount)
  2. Full Catalog / Chemicals & Tools / Service Providers: /products, /products?tab=tool_chemical, /products?tab=business
  3. Dedicated Services Page (Fixers, Polishers, Suzuki): /services
  4. Regional Representatives & Site Visit Booking: /representatives
  5. AI Stone Specialist: /expert/[id]
  6. 7 Calculators: Simple Area, Multi-Room Floor, Kitchen Counter, Bathroom Vanity, Staircase (AutoCAD), Window Sill, Fixing & Polish Labor
  7. Material Cost Comparison & 1-Click Swap: /order/[id]/compare
  8. Build Your Home Cost Estimator: /build-your-home
  9. Home Renovation Services: /renovation
  10. Completed Projects Portfolio: /our-work
  11. Live Order Tracking: /track-order (also use track_order tool to look up any customer's order live)
  12. Company Brochure & Printable Rate List: /brochure & /brochure?type=price-list
  13. Contact & Factory Map: /contact
`.trim();
}

const URDU_QUERY_MAP: Array<[string, string]> = [
  ['زیارت وائٹ', 'ziarat'],
  ['زیارت', 'ziarat'],
  ['سنی وائٹ', 'sunny white'],
  ['سنی گرے', 'sunny grey'],
  ['سنی', 'sunny'],
  ['بادل گرے', 'badal'],
  ['بادل', 'badal'],
  ['بلیک اینڈ گولڈ', 'black and gold'],
  ['بلیک گلیکسی', 'galaxy'],
  ['گلیکسی', 'galaxy'],
  ['سلکی بلیک', 'silky black'],
  ['بوسکی', 'boski'],
  ['بوٹی سینا', 'boticina'],
  ['ورونا', 'verona'],
  ['ٹریورٹائن', 'travertine'],
  ['پانڈا', 'panda'],
  ['بالٹک', 'baltic'],
  ['بلو پرل', 'blue pearl'],
  ['ایمرلڈ', 'emerald'],
  ['اونیکس', 'onyx'],
  ['انڈس گولڈ', 'indus gold'],
  ['ٹویرا', 'tavera'],
  ['کوریان', 'corian'],
  ['کورین', 'corian'],
  ['گرینائٹ', 'granite'],
  ['ماربل', 'marble'],
  ['ٹائل', 'tile'],
  ['وینٹی', 'vanity'],
  ['سیکا', 'sika'],
  ['کیمیکل', 'chemical'],
  ['بونڈ', 'adhesive'],
  ['سپیسر', 'spacer'],
  ['کلپ', 'clip'],
  ['پلائیر', 'plier'],
  ['مزدوری', 'wages'],
  ['فکسر', 'fixer'],
  ['پالش', 'polish'],
  ['سوزوکی', 'suzuki'],
];

function normalizeCatalogQuery(raw?: string): string {
  let q = (raw || '').trim().toLowerCase();
  if (!q) return '';
  for (const [ur, en] of URDU_QUERY_MAP) {
    if (q.includes(ur)) {
      q = `${q} ${en}`;
    }
  }
  // Normalize common spelling variants (e.g. "ziarat white" <-> "ziarat whait")
  q = q.replace(/\bwhait\b/g, 'white').replace(/\bwhaite\b/g, 'white');
  return q.trim();
}

function searchCatalog(snapshot: FullAppSnapshot, query?: string, category?: string) {
  const normalizedQ = normalizeCatalogQuery(query);
  const qTokens = normalizedQ
    .split(/[\s,/\-_]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !['کا', 'کی', 'کے', 'ہے', 'ریٹ', 'قیمت', 'rate', 'price'].includes(t));
  const cat = (category || '').trim().toLowerCase();

  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const matchedMarbles = visibleMarbles
    .filter((m) => {
      const mType = (m.materialType || '').toLowerCase();
      const mCat = (m.category || '').toLowerCase();
      const mOrigin = (m.origin || '').toLowerCase();
      const mName = (m.name || '').toLowerCase().replace(/\bwhait\b/g, 'white').replace(/\bwhaite\b/g, 'white');
      const mId = (m.id || '').toLowerCase();
      const mUses = (m.uses || '').toLowerCase();
      const mDesc = (m.description || '').toLowerCase();
      const haystack = `${mName} ${mId} ${mType} ${mCat} ${mOrigin} ${mUses} ${mDesc}`;

      const catMatch =
        !cat ||
        cat === 'all' ||
        mType.includes(cat) ||
        mCat.includes(cat) ||
        (cat === 'local marble' && mType.includes('marble') && mOrigin === 'local') ||
        (cat === 'imported marble' && mType.includes('marble') && mOrigin === 'imported') ||
        (cat === 'local granite' && mType.includes('granite') && mOrigin === 'local') ||
        (cat === 'imported granite' && mType.includes('granite') && mOrigin === 'imported') ||
        (cat === 'sale' && Boolean(m.onSale));

      const queryMatch =
        !normalizedQ ||
        haystack.includes(normalizedQ) ||
        (qTokens.length > 0 && qTokens.some((tok) => haystack.includes(tok)));

      return catMatch && queryMatch;
    })
    .sort((a, b) => {
      if (qTokens.length === 0) return 0;
      const score = (m: CatalogMarble) => {
        const nm = (m.name || '').toLowerCase().replace(/\bwhait\b/g, 'white');
        let s = 0;
        for (const tok of qTokens) {
          if (nm.includes(tok)) s += 3;
          else if ((m.id || '').toLowerCase().includes(tok)) s += 2;
        }
        return s;
      };
      return score(b) - score(a);
    })
    .slice(0, 15)
    .map((m) => {
      const prices = (m.variants || []).map((v) => Number(v.price) || 0).filter((p) => p > 0);
      const minPrice = prices.length ? Math.min(...prices) : 0;
      const maxPrice = prices.length ? Math.max(...prices) : 0;
      return {
        id: m.id,
        name: m.name,
        materialType: m.materialType,
        category: m.category || m.materialType,
        origin: m.origin || 'Local',
        uses: m.uses || '',
        imageUrl: toSeoThumbUrl(m.imageUrl, m.name, m.id),
        minPricePKR: minPrice,
        stockStatus: m.stockStatus || 'in_stock',
        onSale: Boolean(m.onSale),
        discountPercent: m.discount || 0,
        priceRangePKR:
          minPrice === maxPrice ? `Rs. ${minPrice}/sqft` : `Rs. ${minPrice}-${maxPrice}/sqft`,
        variants: (m.variants || []).slice(0, 6).map((v) => ({
          id: v.id,
          size: v.size,
          thickness: v.thickness,
          pricePerSqFt: v.price,
        })),
      };
    });

  const isChemicalCategory =
    !cat ||
    cat === 'all' ||
    cat.includes('fix') ||
    cat.includes('chem') ||
    cat.includes('tool') ||
    cat.includes('polish') ||
    cat.includes('adhes') ||
    cat.includes('abras');

  const matchedFixings = (snapshot.fixingMaterials || [])
    .filter((f) => !f.isHidden)
    .filter((f) => {
      const fName = (f.name || '').toLowerCase();
      const fCat = (f.category || '').toLowerCase();
      const fDesc = (f.description || '').toLowerCase();
      const hay = `${fName} ${fCat} ${fDesc}`;
      if (!isChemicalCategory && !normalizedQ) return false;
      if (!normalizedQ) return true;
      return hay.includes(normalizedQ) || qTokens.some((tok) => hay.includes(tok));
    })
    .slice(0, 12)
    .map((f) => ({
      id: f.id,
      name: f.name,
      category: f.category,
      pricePKR: f.price,
      unit: f.unit || 'unit',
      stockStatus: f.stockStatus || 'in_stock',
      onSale: Boolean(f.onSale),
    }));

  const isServiceCategory =
    cat.includes('serv') ||
    cat.includes('fix') ||
    cat.includes('polish') ||
    cat.includes('labor') ||
    cat.includes('driver') ||
    cat.includes('suzuki') ||
    Boolean(normalizedQ);

  const matchedProviders = isServiceCategory
    ? (snapshot.serviceProviders || [])
        .filter((p) => !p.status || p.status === 'active')
        .filter((p) => {
          if (!normalizedQ)
            return (
              cat.includes('serv') ||
              cat.includes('polish') ||
              cat.includes('suzuki') ||
              cat.includes('labor')
            );
          const jobsText = (p.jobs || []).map((j) => j.title).join(' ').toLowerCase();
          const hay = `${(p.name || '').toLowerCase()} ${(p.service || '').toLowerCase()} ${jobsText}`;
          return (
            hay.includes(normalizedQ) ||
            qTokens.some((tok) => hay.includes(tok)) ||
            normalizedQ.includes('fixer') ||
            normalizedQ.includes('polish') ||
            normalizedQ.includes('karigar') ||
            normalizedQ.includes('suzuki') ||
            normalizedQ.includes('labor') ||
            normalizedQ.includes('کاریگر') ||
            normalizedQ.includes('مزدور')
          );
        })
        .slice(0, 8)
        .map((p) => ({
          id: p.id,
          name: p.name,
          service: p.service,
          phone: p.phone,
          rating: p.rating || 5,
          jobs: (p.jobs || []).map((j) => ({
            title: j.title,
            pricePKR: j.price,
            unit: j.unit,
          })),
        }))
    : [];

  const matchedReps = (snapshot.representatives || [])
    .filter((r) => r.isActive !== false)
    .filter((r) => {
      if (!normalizedQ && !cat.includes('rep')) return false;
      if (cat.includes('rep')) return true;
      const hay = `${r.nameEn} ${r.nameUr || ''} ${r.regionEn} ${(r.cities || []).join(' ')}`.toLowerCase();
      return (
        hay.includes(normalizedQ) ||
        qTokens.some((tok) => hay.includes(tok)) ||
        normalizedQ.includes('rep') ||
        normalizedQ.includes('dha') ||
        normalizedQ.includes('islamabad') ||
        normalizedQ.includes('rawalpindi') ||
        normalizedQ.includes('نمائند') ||
        normalizedQ.includes('visit')
      );
    })
    .map((r) => ({
      id: r.id,
      nameEn: r.nameEn,
      nameUr: r.nameUr || '',
      phone: r.phone,
      regionEn: r.regionEn,
      cities: r.cities || [],
    }));

  return {
    totalMarblesMatched: matchedMarbles.length,
    marbles: matchedMarbles,
    fixingMaterialsAndChemicals: matchedFixings,
    serviceProviders: matchedProviders,
    representatives: matchedReps,
  };
}

function getAppOverview(snapshot: FullAppSnapshot, scope: string) {
  const s = (scope || 'all').toLowerCase();
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const visibleFixings = (snapshot.fixingMaterials || []).filter((f) => !f.isHidden);
  const activeProviders = (snapshot.serviceProviders || []).filter(
    (p) => !p.status || p.status === 'active'
  );
  const activeReps = (snapshot.representatives || []).filter((r) => r.isActive !== false);
  const activePartners = (snapshot.partnerCompanies || []).filter((p) => p.isWorkingWith !== false);

  const categoryStats: Record<string, { count: number; minPKR: number; maxPKR: number }> = {};
  for (const m of visibleMarbles) {
    const key = m.category || m.materialType || 'Marble';
    if (!categoryStats[key]) {
      categoryStats[key] = { count: 0, minPKR: Infinity, maxPKR: 0 };
    }
    categoryStats[key].count += 1;
    for (const v of m.variants || []) {
      const p = Number(v.price) || 0;
      if (p > 0) {
        categoryStats[key].minPKR = Math.min(categoryStats[key].minPKR, p);
        categoryStats[key].maxPKR = Math.max(categoryStats[key].maxPKR, p);
      }
    }
  }
  const categories = Object.entries(categoryStats).map(([name, st]) => ({
    category: name,
    count: st.count,
    minPKR: st.minPKR === Infinity ? 0 : st.minPKR,
    maxPKR: st.maxPKR,
  }));

  const payload: Record<string, any> = {
    scope: s,
    totalVisibleStones: visibleMarbles.length,
    onSaleStonesCount: visibleMarbles.filter((m) => m.onSale).length,
    totalFixingChemicalsAndTools: visibleFixings.length,
    activeServiceProvidersCount: activeProviders.length,
    activeRepresentativesCount: activeReps.length,
  };

  if (s === 'all' || s === 'categories') {
    payload.categories = categories;
  }
  if (s === 'all' || s === 'chemicals_tools') {
    payload.fixingMaterialsAndTools = visibleFixings.map((f) => ({
      id: f.id,
      name: f.name,
      category: f.category,
      pricePKR: f.price,
      unit: f.unit,
      stockStatus: f.stockStatus || 'in_stock',
    }));
  }
  if (s === 'all' || s === 'services_fixers') {
    payload.serviceProviders = activeProviders.map((p) => ({
      id: p.id,
      name: p.name,
      service: p.service,
      phone: p.phone,
      jobs: p.jobs || [],
    }));
  }
  if (s === 'all' || s === 'representatives') {
    payload.representatives = activeReps;
  }
  if (s === 'all' || s === 'partners') {
    payload.partnerCompanies = activePartners;
  }
  if (s === 'all' || s === 'pricing_rules') {
    payload.costsConfig = snapshot.costsConfig;
  }
  if (s === 'all' || s === 'build_renovation') {
    payload.buildYourHome = snapshot.buildYourHome || {
      baseCostPerSqFt: 120,
      note: 'Covers Grey Structure, Flooring, Electrical, Plumbing, Interior Painting & Fabrication estimates.',
    };
    payload.renovation = snapshot.renovation || {
      note: 'Includes Flooring Replacement, Kitchen Counter Remodel, Bathroom Vanity Upgrade, Wall Cladding & Chemical Polishing.',
    };
  }
  if (s === 'all' || s === 'our_work') {
    payload.ourWorkProjects = snapshot.ourWorkProjects || [];
  }
  if (s === 'all' || s === 'branches_contact') {
    payload.businessConfig = snapshot.businessConfig;
    if (snapshot.homepageContent) {
      payload.homepageContent = snapshot.homepageContent;
    }
  }
  if (s === 'all' || s === 'pages') {
    payload.pages = [
      'Home & Live Categories (/)',
      'Full Product Catalog (/products)',
      'Tools & Fixing Chemicals (/products?tab=tool_chemical)',
      'Service Providers & Fixers (/services and /products?tab=business)',
      'Regional Representatives & Site Visits (/representatives)',
      'AI Stone Expert & Visualizer (/expert/[id])',
      '7 Calculators (/order/[id]?calc=simple|floor|kitchen|vanity|stairs|window-sill|labor_quote)',
      'Material Price Comparison (/order/[id]/compare)',
      'Build Your Home Estimator (/build-your-home)',
      'Home Renovation Services (/renovation)',
      'Our Completed Projects (/our-work)',
      'Order Tracking (/track-order)',
      'Company Brochure & Price List (/brochure)',
      'Contact & Factory Map (/contact)',
    ];
  }

  return payload;
}

function compareCatalogMaterials(
  snapshot: FullAppSnapshot,
  materialNames: string[],
  areaSqFt?: number
) {
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  const effectiveArea = areaSqFt && areaSqFt > 0 ? areaSqFt : 100;

  const items: Array<{
    id: string;
    name: string;
    materialType: string;
    origin: string;
    ratePerSqFt: number;
    variantLabel: string;
    estimatedTotalPKR: number;
    uses: string;
  }> = [];

  for (const rawQuery of materialNames || []) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) continue;
    const found =
      visibleMarbles.find((m) => m.name.toLowerCase() === q) ||
      visibleMarbles.find((m) => m.name.toLowerCase().includes(q)) ||
      visibleMarbles.find((m) => q.includes(m.name.toLowerCase())) ||
      visibleMarbles.find(
        (m) =>
          (m.materialType || '').toLowerCase().includes(q) ||
          (m.category || '').toLowerCase().includes(q)
      );

    if (found && !items.some((x) => x.id === found.id)) {
      const firstVariant = (found.variants || [])[0];
      const rate = Number(firstVariant?.price) || 0;
      items.push({
        id: found.id,
        name: found.name,
        materialType: found.materialType,
        origin: found.origin || 'Local',
        ratePerSqFt: rate,
        variantLabel: firstVariant ? `${firstVariant.size} (${firstVariant.thickness})` : 'Standard',
        estimatedTotalPKR: Math.round(rate * effectiveArea),
        uses: found.uses || 'Flooring, Stairs & Counters',
      });
    }
  }

  if (items.length === 1) {
    const alt = visibleMarbles.find((m) => m.id !== items[0].id && (m.variants || []).length > 0);
    if (alt) {
      const v = alt.variants![0];
      items.push({
        id: alt.id,
        name: alt.name,
        materialType: alt.materialType,
        origin: alt.origin || 'Local',
        ratePerSqFt: Number(v.price) || 0,
        variantLabel: `${v.size} (${v.thickness})`,
        estimatedTotalPKR: Math.round((Number(v.price) || 0) * effectiveArea),
        uses: alt.uses || 'Flooring, Stairs & Counters',
      });
    }
  }

  return {
    areaSqFt: effectiveArea,
    items: [...items].sort((a, b) => a.ratePerSqFt - b.ratePerSqFt),
  };
}

function resolveRoute(
  routeKey: string,
  snapshot: FullAppSnapshot,
  marbleId?: string,
  searchQuery?: string,
  displayMode?: 'full_view' | 'scroll_to_row',
  openLightbox?: boolean,
  area?: string
) {
  const visibleMarbles = (snapshot.marbles || []).filter((m) => !m.isHidden);
  let matchedMarble: CatalogMarble | undefined;

  if (marbleId?.trim()) {
    const cleanId = marbleId.trim().toLowerCase();
    matchedMarble = visibleMarbles.find((m) => m.id.toLowerCase() === cleanId);
  }
  if (!matchedMarble && searchQuery?.trim()) {
    const q = searchQuery.trim().toLowerCase();
    matchedMarble =
      visibleMarbles.find((m) => m.name.toLowerCase() === q) ||
      visibleMarbles.find((m) => m.name.toLowerCase().includes(q));
  }

  const resolvedMarbleId =
    matchedMarble?.id || marbleId?.trim() || visibleMarbles[0]?.id || 'ziarat-white';
  const qParam = searchQuery && searchQuery.trim() ? encodeURIComponent(searchQuery.trim()) : '';

  const categoryKeyMap: Record<string, { cat: string; labelUr: string; labelEn: string }> = {
    marble: { cat: 'Local Marble', labelUr: 'لوکل ماربل کلیکشن', labelEn: 'Local Marble Collection' },
    local_marble: { cat: 'Local Marble', labelUr: 'لوکل ماربل کلیکشن', labelEn: 'Local Marble Collection' },
    imported_marble: { cat: 'Imported Marble', labelUr: 'امپورٹڈ ماربل کلیکشن', labelEn: 'Imported Marble Collection' },
    granite: { cat: 'Local Granite', labelUr: 'لوکل گرینائٹ کلیکشن', labelEn: 'Local Granite Collection' },
    local_granite: { cat: 'Local Granite', labelUr: 'لوکل گرینائٹ کلیکشن', labelEn: 'Local Granite Collection' },
    imported_granite: { cat: 'Imported Granite', labelUr: 'امپورٹڈ گرینائٹ کلیکشن', labelEn: 'Imported Granite Collection' },
    tiles: { cat: 'Marble Tiles', labelUr: 'ماربل ٹائلز (12×24)', labelEn: 'Marble Tiles Collection' },
    corian: { cat: 'Corian', labelUr: 'کوریان اور مصنوعی پتھر', labelEn: 'Corian & Artificial Stone' },
    facade: { cat: 'Facade Stone', labelUr: 'فیساڈ اور ایلیویشن اسٹون', labelEn: 'Facade Stone Collection' },
    mdm: { cat: 'MDM Material', labelUr: 'ایم ڈی ایم مٹیریل', labelEn: 'MDM Material Collection' },
    artificial_stone: { cat: 'Artificial Stone', labelUr: 'مصنوعی پتھر', labelEn: 'Artificial Stone' },
    limestone: { cat: 'Limestone', labelUr: 'لائم اسٹون کلیکشن', labelEn: 'Limestone Collection' },
    inlay: { cat: 'Inlay', labelUr: 'ان لے اور بارڈر ڈیزائن', labelEn: 'Inlay & Borders' },
    antique: { cat: 'Antique', labelUr: 'اینٹیک اسٹون', labelEn: 'Antique Stone' },
    vanity: { cat: 'Vanity', labelUr: 'ریڈی میڈ وینٹی', labelEn: 'Vanity Collection' },
    sale: { cat: 'Sale & Discount', labelUr: 'سیل اور خصوصی ڈسکاؤنٹ', labelEn: 'Sale & Discount Deals' },
  };

  if (
    routeKey === 'product_detail' ||
    (matchedMarble && (Boolean(marbleId?.trim()) || routeKey === 'home' || routeKey === 'marble' || routeKey === 'granite'))
  ) {
    const stoneName = matchedMarble?.name || searchQuery?.trim() || resolvedMarbleId;
    return {
      url: `/product-detail/${encodeURIComponent(resolvedMarbleId)}${openLightbox ? '?lightbox=1' : ''}`,
      labelUr: `${stoneName} — مکمل صفحہ و تصویر`,
      labelEn: `${stoneName} — Full Details & Photo`,
      guideTopic: 'catalog',
      scrollTarget: undefined as string | undefined,
      focusCategory: undefined as string | undefined,
      shouldMinimizeDrawer: true,
    };
  }

  if (routeKey === 'visualizer') {
    const validAreas = ['flooring', 'kitchen', 'vanity', 'front', 'feature_wall'];
    const areaKey = validAreas.includes((area || '').toLowerCase())
      ? (area as string).toLowerCase()
      : 'flooring';
    const areaLabelUr: Record<string, string> = {
      flooring: 'فرش',
      kitchen: 'کچن ٹاپ',
      vanity: 'وینٹی ٹاپ',
      front: 'فرنٹ ایلیویشن',
      feature_wall: 'فیچر وال',
    };
    const stoneName = matchedMarble?.name || searchQuery?.trim() || resolvedMarbleId;
    const params = new URLSearchParams();
    return {
      url: `/product-detail/${encodeURIComponent(resolvedMarbleId)}`,
      labelUr: `${stoneName} — تفصیلات اور کیلکولیٹرز`,
      labelEn: `${stoneName} Details & Calculators`,
      guideTopic: 'catalog',
      scrollTarget: undefined as string | undefined,
      focusCategory: undefined as string | undefined,
      shouldMinimizeDrawer: true,
    };
  }

  if (categoryKeyMap[routeKey]) {
    const info = categoryKeyMap[routeKey];
    const isScrollRow = displayMode === 'scroll_to_row';
    const catSlug = info.cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const url = isScrollRow
      ? `/?focusCategory=${encodeURIComponent(info.cat)}`
      : `/?material=${encodeURIComponent(info.cat)}&fullview=1${qParam ? `&q=${qParam}` : ''}#products-showcase`;
    return {
      url,
      labelUr: info.labelUr,
      labelEn: info.labelEn,
      guideTopic: 'catalog',
      scrollTarget: isScrollRow ? `category-${catSlug}` : 'products-showcase',
      focusCategory: info.cat,
      shouldMinimizeDrawer: true,
    };
  }

  const routeMap: Record<
    string,
    { url: string; labelUr: string; labelEn: string; guideTopic: string; scrollTarget?: string; focusCategory?: string; shouldMinimizeDrawer?: boolean }
  > = {
    home: {
      url: qParam ? `/?q=${qParam}#products-showcase` : '/',
      labelUr: 'ہوم پیج اور لائیو ریٹس',
      labelEn: 'Home & Live Rates',
      guideTopic: 'catalog',
      scrollTarget: qParam ? 'products-showcase' : undefined,
      shouldMinimizeDrawer: Boolean(qParam),
    },
    products: {
      url: '/products',
      labelUr: 'مکمل پروڈکٹ کیٹلاگ',
      labelEn: 'Full Product Catalog',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    chemicals: {
      url: '/products?tab=tool_chemical',
      labelUr: 'فکسنگ کیمیکلز، بونڈ اور ٹولز',
      labelEn: 'Fixing Chemicals & Tools',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    services: {
      url: '/services',
      labelUr: 'فکسنگ، پالشنگ اور ٹرانسپورٹ سروسز',
      labelEn: 'Fixing, Polishing & Transport Services',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    service_providers: {
      url: '/products?tab=business',
      labelUr: 'ماہر فکسرز اور پالشرز ڈائریکٹری',
      labelEn: 'Fixers & Polishers Directory',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    representatives: {
      url: '/representatives',
      labelUr: 'علاقائی نمائندے اور سائٹ وزٹ بکنگ',
      labelEn: 'Regional Representatives & Site Visits',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    expert: {
      url: `/expert/${encodeURIComponent(resolvedMarbleId)}`,
      labelUr: 'اسٹون ایکسپرٹ اے آئی ویژولائزر',
      labelEn: 'AI Stone Expert & Visualizer',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    calculator_simple: {
      url: `/order/${resolvedMarbleId}?calc=simple`,
      labelUr: 'سادہ فرش کیلکولیٹر',
      labelEn: 'Simple Area Calculator',
      guideTopic: 'simple',
      shouldMinimizeDrawer: true,
    },
    calculator_floor: {
      url: `/order/${resolvedMarbleId}?calc=floor`,
      labelUr: 'ملٹی روم فلور ڈیزائنر',
      labelEn: 'Multi-Room Floor Designer',
      guideTopic: 'floor',
      shouldMinimizeDrawer: true,
    },
    calculator_kitchen: {
      url: `/order/${resolvedMarbleId}?calc=kitchen`,
      labelUr: 'کچن کاؤنٹر کیلکولیٹر',
      labelEn: 'Kitchen Counter Calculator',
      guideTopic: 'kitchen',
      shouldMinimizeDrawer: true,
    },
    calculator_vanity: {
      url: `/order/${resolvedMarbleId}?calc=vanity`,
      labelUr: 'باتھ روم وینٹی ڈیزائنر',
      labelEn: 'Bathroom Vanity Designer',
      guideTopic: 'vanity',
      shouldMinimizeDrawer: true,
    },
    calculator_stairs: {
      url: `/order/${resolvedMarbleId}?calc=stairs`,
      labelUr: 'سیڑھیوں کا کیلکولیٹر (AutoCAD View)',
      labelEn: 'Staircase Designer',
      guideTopic: 'stairs',
      shouldMinimizeDrawer: true,
    },
    calculator_window: {
      url: `/order/${resolvedMarbleId}?calc=window-sill`,
      labelUr: 'کھڑکی سِل کیلکولیٹر',
      labelEn: 'Window Sill Calculator',
      guideTopic: 'window-sill',
      shouldMinimizeDrawer: true,
    },
    calculator_labor: {
      url: `/order/${resolvedMarbleId}?calc=labor_quote`,
      labelUr: 'فکسنگ اور پالش لیبر کیلکولیٹر',
      labelEn: 'Fixing & Polishing Labor Calculator',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    compare: {
      url: `/order/${resolvedMarbleId}/compare`,
      labelUr: 'تمام مواد اور قیمتوں کا موازنہ',
      labelEn: 'Material Cost Comparison',
      guideTopic: 'compare',
      shouldMinimizeDrawer: true,
    },
    build_your_home: {
      url: '/build-your-home',
      labelUr: 'اپنا گھر بنائیں / تعمیراتی تخمینہ',
      labelEn: 'Build Your Home Estimator',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    renovation: {
      url: '/renovation',
      labelUr: 'ہوم رینوویشن سروسز',
      labelEn: 'Renovation Services',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    our_work: {
      url: '/our-work',
      labelUr: 'ہمارے مکمل پروجیکٹس',
      labelEn: 'Our Work Portfolio',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    track_order: {
      url: '/track-order',
      labelUr: 'آرڈر ٹریکنگ',
      labelEn: 'Track Order',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    contact: {
      url: '/contact',
      labelUr: 'رابطہ اور فیکٹری لوکیشن',
      labelEn: 'Contact & Factory Address',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    brochure: {
      url: '/brochure',
      labelUr: 'کمپنی بروشر اور ریٹ لسٹ',
      labelEn: 'Company Brochure',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    price_list: {
      url: '/brochure?type=price-list',
      labelUr: 'پرنٹ ایبل ریٹ لسٹ',
      labelEn: 'Printable Price List',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    privacy: {
      url: '/privacy',
      labelUr: 'پرائیویسی پالیسی',
      labelEn: 'Privacy Policy',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
    terms: {
      url: '/terms',
      labelUr: 'شرائط و ضوابط',
      labelEn: 'Terms & Conditions',
      guideTopic: 'catalog',
      shouldMinimizeDrawer: true,
    },
  };

  return routeMap[routeKey] || routeMap.home;
}

function resolveAdminRoute(
  routeKey: string,
  adminState?: AdminStateSnapshot,
  directPath?: string,
  searchQuery?: string,
  marbleId?: string
) {
  const cleanDirect = (directPath || '').trim();
  if (cleanDirect.startsWith('/') && !cleanDirect.startsWith('//') && !cleanDirect.includes('://')) {
    return {
      url: cleanDirect,
      labelUr: `صفحہ: ${cleanDirect}`,
      labelEn: `Page: ${cleanDirect}`,
    };
  }

  const normalizedKey = (routeKey || 'dashboard').trim().toLowerCase().replace(/[\s-]+/g, '_');

  // Dynamic product / calculator / compare lookup across entire app catalog
  const findProductByHint = () => {
    const allMarbles = adminState?.marbles || [];
    const allFixings = adminState?.fixingMaterials || [];
    if (marbleId) {
      const m = allMarbles.find((x) => x.id === marbleId);
      if (m) return { id: m.id, name: m.name, isMarble: true };
      const f = allFixings.find((x) => x.id === marbleId);
      if (f) return { id: f.id, name: f.name, isMarble: false };
    }
    const q = (searchQuery || '').trim().toLowerCase();
    if (q) {
      const m = allMarbles.find(
        (x) => (x.name || '').toLowerCase().includes(q) || (x.id || '').toLowerCase().includes(q)
      );
      if (m) return { id: m.id, name: m.name, isMarble: true };
      const f = allFixings.find(
        (x) => (x.name || '').toLowerCase().includes(q) || (x.id || '').toLowerCase().includes(q)
      );
      if (f) return { id: f.id, name: f.name, isMarble: false };
    }
    const fallback = allMarbles[0];
    return fallback ? { id: fallback.id, name: fallback.name, isMarble: true } : null;
  };

  if (normalizedKey === 'product_detail' || normalizedKey === 'product') {
    const found = findProductByHint();
    if (found) {
      return {
        url: `/product-detail/${found.id}`,
        labelUr: `پروڈکٹ تفصیل: ${found.name}`,
        labelEn: `Product Detail: ${found.name}`,
      };
    }
  }
  if (normalizedKey === 'compare' || normalizedKey === 'price_compare') {
    const found = findProductByHint();
    const targetId = found?.isMarble ? found.id : 'mdm-classic-composite';
    return {
      url: `/order/${targetId}/compare`,
      labelUr: 'مٹیریل اور قیمتوں کا موازنہ',
      labelEn: 'Material Price Comparison',
    };
  }
  if (
    normalizedKey === 'calculator' ||
    normalizedKey === 'order_calculator' ||
    normalizedKey.startsWith('calculator_')
  ) {
    const found = findProductByHint();
    const targetId = found?.isMarble ? found.id : 'general-supplies-order';
    return {
      url: `/order/${targetId}`,
      labelUr: found ? `کیلکولیٹر و کوٹیشن: ${found.name}` : 'آرڈر و کیلکولیٹر',
      labelEn: found ? `Calculator & Quotation: ${found.name}` : 'Order & Calculator',
    };
  }

  const routes: Record<string, { url: string; labelUr: string; labelEn: string }> = {
    // Full Admin Panel Routes
    dashboard: { url: '/dashboard', labelUr: 'ایڈمن ڈیش بورڈ ہوم', labelEn: 'Admin Dashboard' },
    admin_panel: { url: '/dashboard', labelUr: 'ایڈمن پینل لائیو', labelEn: 'Admin Panel Live' },
    orders: { url: '/dashboard/orders', labelUr: 'کسٹمر آرڈرز مینجمنٹ', labelEn: 'Customer Orders' },
    manage_stock: { url: '/dashboard/manage-stock', labelUr: 'اسٹاک اور سپلائر ریٹ لسٹ', labelEn: 'Manage Stock & Suppliers' },
    stock: { url: '/dashboard/manage-stock', labelUr: 'اسٹاک اور سپلائر ریٹ لسٹ', labelEn: 'Manage Stock & Suppliers' },
    manage_products: { url: '/dashboard/manage-products', labelUr: 'پروڈکٹس، قیمتیں و تصاویر', labelEn: 'Manage Products' },
    manual_orders: { url: '/dashboard/manual-orders', labelUr: 'کٹنگ آپٹیمائزر و مینول آرڈر', labelEn: 'Cutting Optimizer & Manual Orders' },
    labor_quotation: { url: '/dashboard/manual-orders/labor-quotation', labelUr: 'لیبر کوٹیشن', labelEn: 'Labor Quotation' },
    ai_assistant: { url: '/dashboard/ai-assistant', labelUr: 'اے آئی آپریشنز مینیجر', labelEn: 'AI Operations Manager' },
    service_providers: { url: '/dashboard/service-providers', labelUr: 'فکسرز، پالشرز و سروسز', labelEn: 'Service Providers' },
    representatives: { url: '/dashboard/representatives', labelUr: 'علاقائی نمائندے و سائٹ وزٹس', labelEn: 'Regional Representatives' },
    partner_companies: { url: '/dashboard/partner-companies', labelUr: 'پارٹنر کمپنیاں و لوگو', labelEn: 'Partner Companies' },
    searches: { url: '/dashboard/searches', labelUr: 'کسٹمر سرچ اینالیٹکس', labelEn: 'Search Analytics' },
    build_your_home: { url: '/dashboard/build-your-home', labelUr: 'بلڈ یور ہوم ریٹس (ایڈمن)', labelEn: 'Build Your Home Rates (Admin)' },
    renovation: { url: '/dashboard/renovation', labelUr: 'رینوویشن ریٹس (ایڈمن)', labelEn: 'Renovation Rates (Admin)' },
    homepage: { url: '/dashboard/homepage', labelUr: 'ہوم پیج و سیل بینر کنٹرول', labelEn: 'Homepage Settings' },
    brochure: { url: '/dashboard/brochure', labelUr: 'بروشر و پرنٹ ریٹ لسٹ (ایڈمن)', labelEn: 'Brochure & Price List (Admin)' },
    lampshade_studio: { url: '/dashboard/lampshade-studio', labelUr: '3D لیمپ شیڈ و لیتھو اسٹوڈیو', labelEn: '3D Lampshade Studio' },
    settings: { url: '/dashboard/settings', labelUr: 'ایپ و کاروباری سیٹنگز', labelEn: 'App Settings' },
    special_access: { url: '/dashboard/special-access', labelUr: 'اسپیشل ایکسیس و رولز', labelEn: 'Special Access' },

    // Full Public Storefront & Portal Routes
    home: { url: '/', labelUr: 'مرکزی ہوم پیج (ویب سائٹ)', labelEn: 'Main Website Home' },
    storefront: { url: '/', labelUr: 'مرکزی ہوم پیج (ویب سائٹ)', labelEn: 'Main Storefront' },
    products: { url: '/products', labelUr: 'پبلک پروڈکٹس کیٹلاگ', labelEn: 'Public Products Catalog' },
    catalog: { url: '/products', labelUr: 'پبلک پروڈکٹس کیٹلاگ', labelEn: 'Public Products Catalog' },
    chemicals: { url: '/products?tab=tool_chemical', labelUr: 'ٹولز اور کیمیکلز پیج', labelEn: 'Tools & Chemicals' },
    chemicals_page: { url: '/chemicals', labelUr: 'کیمیکلز پیج', labelEn: 'Chemicals Page' },
    services: { url: '/services', labelUr: 'سروسز، فکسرز و پالش پیج', labelEn: 'Services Page' },
    our_work: { url: '/our-work', labelUr: 'ہمارے مکمل پروجیکٹس (Our Work)', labelEn: 'Our Work Showcase' },
    brochure_public: { url: '/brochure', labelUr: 'پبلک بروشر و ریٹ لسٹ', labelEn: 'Public Brochure' },
    price_list: { url: '/brochure?type=price-list', labelUr: 'پبلک پرائس لسٹ', labelEn: 'Public Price List' },
    build_your_home_public: { url: '/build-your-home', labelUr: 'بلڈ یور ہوم پبلک پیج', labelEn: 'Build Your Home (Public)' },
    renovation_public: { url: '/renovation', labelUr: 'رینوویشن پبلک پیج', labelEn: 'Renovation (Public)' },
    representatives_public: { url: '/representatives', labelUr: 'علاقائی نمائندے (پبلک)', labelEn: 'Representatives Directory' },
    representative_portal: { url: '/representative', labelUr: 'نمائندہ پورٹل', labelEn: 'Representative Portal' },
    supplier_portal: { url: '/supplier', labelUr: 'سپلائر پورٹل', labelEn: 'Supplier Portal' },
    track_order: { url: '/track-order', labelUr: 'آرڈر ٹریکنگ پیج', labelEn: 'Track Order' },
    contact: { url: '/contact', labelUr: 'رابطہ صفحہ (Contact)', labelEn: 'Contact Us' },
    admin_login: { url: '/admin', labelUr: 'ایڈمن لاگ ان', labelEn: 'Admin Login' },
    privacy: { url: '/privacy', labelUr: 'پرائیویسی پالیسی', labelEn: 'Privacy Policy' },
    terms: { url: '/terms', labelUr: 'شرائط و ضوابط', labelEn: 'Terms & Conditions' },
  };
  return routes[normalizedKey] || routes.dashboard;
}

const navigateToPageTool: FunctionDeclaration = {
  name: 'navigate_to_page',
  description:
    'Immediately navigates the customer browser to any requested Stone Expert page: product_detail, any category strip/grid, tools & chemicals (/products?tab=tool_chemical), services (/services), representatives (/representatives), AI expert (/expert/[id]), any calculator, comparison, build_your_home, renovation, our_work, track_order, brochure, or contact.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      route: {
        type: Type.STRING,
        description:
          'Target key: product_detail, imported_marble, local_marble, granite, imported_granite, tiles, corian, facade, mdm, artificial_stone, limestone, inlay, antique, vanity, sale, products, chemicals, services, service_providers, representatives, expert, calculator_simple, calculator_floor, calculator_kitchen, calculator_vanity, calculator_stairs, calculator_window, calculator_labor, compare, build_your_home, renovation, our_work, track_order, contact, brochure, price_list, privacy, terms, home.',
      },
      marbleId: {
        type: Type.STRING,
        description: 'Specific marble or granite ID (from catalog) to open or pre-load.',
      },
      searchQuery: {
        type: Type.STRING,
        description: 'Stone name or keyword (e.g. Ziarat White, Black & Gold, Botticino).',
      },
      displayMode: {
        type: Type.STRING,
        description:
          'For category routes: "full_view" (default) or "scroll_to_row" on homepage.',
      },
      openLightbox: {
        type: Type.BOOLEAN,
        description: 'Set true on product_detail when customer asks to view photo full-screen.',
      },
      area: {
        type: Type.STRING,
        description:
          'For route "visualizer": which area of the customer photo the marble goes on — flooring, kitchen, vanity, front, or feature_wall.',
      },
    },
    required: ['route'],
  },
};

const searchCatalogTool: FunctionDeclaration = {
  name: 'search_catalog',
  description:
    'Searches the ENTIRE Stone Expert portal: marbles, granites, tiles, Corian, facade stones, fixing chemicals/adhesives/tools, active fixers/polishers/suzuki providers, and regional representatives.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Keyword: stone name, color, chemical/tool, fixer, polisher, driver, or city.',
      },
      category: {
        type: Type.STRING,
        description:
          'Optional category: All, Local Marble, Imported Marble, Local Granite, Imported Granite, Marble Tiles, Corian, Facade Stone, MDM Material, Chemical, Tool, Adhesive, Abrasive, Service, Representative, Sale.',
      },
    },
  },
};

const getAppOverviewTool: FunctionDeclaration = {
  name: 'get_app_overview',
  description:
    'Retrieves complete live portal knowledge for any section of Stone Expert so nothing in the app is hidden: categories & PKR ranges, all chemicals/tools, all service providers & labor rates, representatives, partners, edge/cutout/delivery rules, build-your-home/renovation rates, branches, and all public pages.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      scope: {
        type: Type.STRING,
        description:
          'Section to inspect: all, categories, chemicals_tools, services_fixers, representatives, partners, pricing_rules, build_renovation, branches_contact, pages.',
      },
    },
    required: ['scope'],
  },
};

const inspectCurrentContextTool: FunctionDeclaration = {
  name: 'inspect_current_context',
  description:
    "Checks the customer's live screen path, active language, active product if any, and every item currently saved inside their Quotation Cart with PKR totals.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const compareMaterialsTool: FunctionDeclaration = {
  name: 'compare_materials',
  description:
    'Compares 2 or more marbles/granites side-by-side by price per sq.ft, origin, and estimated PKR cost for a given area, and displays a visual comparison card inside the customer drawer.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      materialNames: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'List of 2 or more material names to compare.',
      },
      areaSqFt: {
        type: Type.NUMBER,
        description: 'Optional total square feet to estimate PKR total cost (defaults to 100 sq.ft).',
      },
      openComparePage: {
        type: Type.BOOLEAN,
        description: 'Set true to also navigate to the full Material Cost Comparison page.',
      },
    },
    required: ['materialNames'],
  },
};

const explainWorkflowTool: FunctionDeclaration = {
  name: 'explain_calculator_or_comparison',
  description:
    'Displays an on-screen step-by-step guide card for the selected calculator or portal workflow.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: 'Workflow topic: simple, floor, kitchen, vanity, stairs, window-sill, compare, catalog.',
      },
    },
    required: ['topic'],
  },
};

const switchLanguageTool: FunctionDeclaration = {
  name: 'switch_app_language',
  description: 'Switches the portal UI language between Urdu (ur) and English (en).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      language: {
        type: Type.STRING,
        description: 'Target language code: ur or en.',
      },
    },
    required: ['language'],
  },
};

const trackOrderTool: FunctionDeclaration = {
  name: 'track_order',
  description:
    "Looks up a customer's live order status from Firestore by Order ID, customer name, or phone number so the customer can get instant updates on their order.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Order ID (e.g. ORD-...), customer name, or phone number.',
      },
    },
    required: ['query'],
  },
};

// Admin Live Supervisor Tool Declarations
const adminGetOverviewTool: FunctionDeclaration = {
  name: 'get_admin_overview',
  description:
    'Fetches a full real-time operational briefing of the Admin Panel: total/pending/in-progress orders & PKR revenue, out-of-stock/limited-stock/hidden items, active sale items, pending supplier rate requests & applications, top missed customer searches, and active admin screen.',
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const adminQueryOrdersTool: FunctionDeclaration = {
  name: 'query_orders',
  description:
    'Searches and filters customer orders by status (All, Pending, In Progress, Shipped, Delivered, Canceled) or customer name/order ID/stone, and displays matching order cards to the admin.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      statusFilter: {
        type: Type.STRING,
        description: 'All, Pending, In Progress, Shipped, Delivered, or Canceled.',
      },
      query: {
        type: Type.STRING,
        description: 'Optional search keyword: customer name, phone, order ID, or marble name.',
      },
    },
  },
};

const adminQueryInventoryTool: FunctionDeclaration = {
  name: 'query_inventory',
  description:
    'Audits and searches marbles, granites, chemicals & tools by stock status or keyword (all, out_of_stock, limited_stock, incoming, on_sale, hidden, marbles, fixing_materials) and displays matched items to the admin.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      filter: {
        type: Type.STRING,
        description:
          'all, out_of_stock, limited_stock, incoming, on_sale, hidden, marbles, or fixing_materials.',
      },
      query: {
        type: Type.STRING,
        description: 'Optional stone, tool, or chemical name.',
      },
    },
  },
};

const adminProposeActionTool: FunctionDeclaration = {
  name: 'propose_admin_action',
  description:
    'Proposes a database change (order status update, stock status toggle, marble/chemical price update, bulk sale discount, hide/unhide item, supplier markup sync) for Human Approval Gate confirmation before saving to Firestore.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      actionType: {
        type: Type.STRING,
        description:
          'One of: UPDATE_ORDER_STATUS, UPDATE_STOCK_STATUS, UPDATE_MARBLE_PRICE, UPDATE_FIXING_PRICE, APPLY_BULK_SALE, CLEAR_BULK_SALE, TOGGLE_PRODUCT_VISIBILITY, APPLY_SUPPLIER_MARKUP, UPDATE_DAILY_RATES, UPDATE_BUILD_RATES.',
      },
      title: { type: Type.STRING, description: 'Short Urdu/English confirmation card title.' },
      description: { type: Type.STRING, description: 'Clear summary of exact change.' },
      targetId: { type: Type.STRING, description: 'Exact order ID, marble ID, fixing ID, or supplier ID.' },
      targetName: { type: Type.STRING, description: 'Human-readable customer, product, or supplier name.' },
      previousValue: { type: Type.STRING, description: 'Current value before change.' },
      newValue: { type: Type.STRING, description: 'Proposed new value.' },
      badgeLabel: { type: Type.STRING, description: 'Short badge label (e.g. Order Status / Stock Update / Price Change).' },
      payloadJson: {
        type: Type.STRING,
        description:
          'JSON string matching execute endpoint schema: e.g. {"orderId":"...","status":"In Progress"} or {"itemType":"marble","itemId":"...","stockStatus":"out_of_stock"} or {"marbleId":"...","newPrice":180} or {"target":"marbles","discountPercent":15} or {"itemType":"marble","itemId":"...","isHidden":true}.',
      },
    },
    required: ['actionType', 'title', 'description', 'payloadJson'],
  },
};

const adminNavigateTool: FunctionDeclaration = {
  name: 'navigate_admin_page',
  description:
    'Authorized across the ENTIRE Stone Expert application (every Admin Dashboard page AND every Public Storefront, Product Detail, Calculator, Compare, Supplier, and Representative page). Immediately opens the requested live page directly in front of the admin and minimizes the supervisor popup by default so the full live page is unobstructed.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      route: {
        type: Type.STRING,
        description:
          'Target route key. Admin routes: dashboard, orders, manage_stock, manage_products, manual_orders, labor_quotation, ai_assistant, service_providers, representatives, partner_companies, searches, build_your_home, renovation, homepage, brochure, lampshade_studio, settings, special_access. Public/Portal routes: home, products, chemicals, services, our_work, brochure_public, price_list, build_your_home_public, renovation_public, representatives_public, representative_portal, supplier_portal, track_order, contact, product_detail, calculator, compare, admin_login.',
      },
      path: {
        type: Type.STRING,
        description:
          'Optional exact internal app path starting with "/" (e.g. "/dashboard/manage-products", "/products", "/product-detail/ziarat-white", "/supplier"). Overrides route if provided.',
      },
      marbleId: {
        type: Type.STRING,
        description: 'Optional product/marble ID when opening product_detail, calculator, or compare.',
      },
      searchQuery: {
        type: Type.STRING,
        description: 'Optional stone or product name to resolve product_detail, calculator, or compare.',
      },
      minimizePopup: {
        type: Type.BOOLEAN,
        description:
          'Whether to automatically minimize the supervisor popup so the live page opens cleanly in front of the admin (defaults to true). Set false ONLY if admin explicitly asks to keep the popup open.',
      },
    },
    required: ['route'],
  },
};

const adminControlPanelTool: FunctionDeclaration = {
  name: 'control_supervisor_panel',
  description:
    'Controls the Admin Live Supervisor popup window state — minimizes it into a tiny floating live voice bar so the admin can view and operate the live Admin Panel or any app page unobstructed while continuing to talk live, OR maximizes/re-opens the popup when asked.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: 'One of: "minimize", "maximize", or "toggle".',
      },
      navigateTo: {
        type: Type.STRING,
        description:
          'Optional route key or "/" path to open simultaneously while minimizing/maximizing (e.g. "dashboard", "orders", "manage_products", "home").',
      },
    },
    required: ['action'],
  },
};

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.HOSTNAME || '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

const nextApp = next({ dev, hostname, port });
const handle = nextApp.getRequestHandler();

let isNextReady = false;
let nextUpgradeHandler: ReturnType<typeof nextApp.getUpgradeHandler> | null = null;
const nextReadyPromise = nextApp
  .prepare()
  .then(() => {
    nextUpgradeHandler = nextApp.getUpgradeHandler();
    isNextReady = true;
    console.log(`> Next.js prepared and ready on http://${hostname}:${port}`);
  })
  .catch((err) => {
    console.error('[Server] Failed to prepare Next.js app:', err);
    process.exit(1);
  });

process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught exception:', err);
});

const fallbackData = loadFallbackAppSnapshot();
// Defer background Firestore snapshot pre-warm well past initial cold boot & first page render.
setTimeout(() => {
  loadLiveAppSnapshot(true).catch(() => {});
}, 45000);

const COMPRESSIBLE_RE =
  /^(text\/(html|css|plain|javascript|xml)|application\/(javascript|x-javascript|json|xml|xhtml\+xml)|image\/svg\+xml)/i;

function attachGzipCompression(req: IncomingMessage, res: http.ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') return;
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding)) return;

  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  let gzipStream: zlib.Gzip | null = null;
  let compressionDecided = false;

  const decideCompression = () => {
    if (compressionDecided) return;
    compressionDecided = true;
    const status = res.statusCode || 200;
    if (status < 200 || status >= 300 || status === 204) return;
    if (res.getHeader('content-encoding')) return;
    const contentType = String(res.getHeader('content-type') || '');
    if (!contentType || contentType.includes('text/event-stream')) return;
    if (!COMPRESSIBLE_RE.test(contentType)) return;

    res.setHeader('Content-Encoding', 'gzip');
    res.removeHeader('Content-Length');
    const existingVary = String(res.getHeader('Vary') || '');
    if (!existingVary.toLowerCase().includes('accept-encoding')) {
      res.setHeader('Vary', existingVary ? `${existingVary}, Accept-Encoding` : 'Accept-Encoding');
    }

    gzipStream = zlib.createGzip({ level: 4 });
    gzipStream.on('data', (chunk: Buffer) => {
      if (!res.writableEnded && !res.destroyed) {
        origWrite(chunk);
      }
    });
    gzipStream.on('drain', () => {
      res.emit('drain');
    });
    gzipStream.on('end', () => {
      if (!res.writableEnded && !res.destroyed) {
        origEnd();
      }
    });
    gzipStream.on('error', () => {
      try {
        if (!res.writableEnded && !res.destroyed) origEnd();
      } catch {
        // ignore
      }
    });
    res.on('close', () => {
      if (gzipStream && !gzipStream.destroyed) {
        gzipStream.destroy();
      }
    });
  };

  (res as any).writeHead = function (statusCode: number, ...args: any[]) {
    res.statusCode = statusCode;
    const lastArg = args[args.length - 1];
    if (lastArg && typeof lastArg === 'object' && !Array.isArray(lastArg)) {
      for (const [k, v] of Object.entries(lastArg)) {
        if (v !== undefined) res.setHeader(k, v as any);
      }
      args.pop();
    }
    decideCompression();
    return origWriteHead(statusCode, ...args);
  };

  (res as any).write = function (chunk: any, encoding?: any, cb?: any) {
    if (!compressionDecided) decideCompression();
    if (gzipStream) {
      return gzipStream.write(chunk, encoding, cb);
    }
    return origWrite(chunk, encoding, cb);
  };

  (res as any).end = function (chunk?: any, encoding?: any, cb?: any) {
    if (!compressionDecided) decideCompression();
    if (gzipStream) {
      if (typeof chunk === 'function') {
        gzipStream.end(chunk);
        return res;
      }
      if (chunk !== undefined) {
        gzipStream.end(chunk, encoding, cb);
      } else {
        gzipStream.end();
      }
      return res;
    }
    return origEnd(chunk, encoding, cb);
  };
}

const LEGACY_QR_HOSTS = new Set([
  'stoneexpert52.ai.studio',
  'www.stoneexpert52.ai.studio',
  'stoneexpert052.ai.studio',
  'www.stoneexpert052.ai.studio',
]);

function getIncomingRequestHost(req: IncomingMessage): string {
  const candidates = [
    req.headers['x-forwarded-host'],
    req.headers['x-original-host'],
    req.headers['host'],
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = String(Array.isArray(raw) ? raw[0] : raw)
      .split(',')[0]
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, '');
    if (first) return first;
  }
  return '';
}

// ==========================================
// FAST LIVE CATALOG CACHE (/api/live-catalog & /api/catalog-image/:key)
// Strips heavy inline base64 images out of Firestore catalog JSON (~4.9MB -> ~12KB gzipped)
// and serves images on demand with HTTP caching so every page loads in milliseconds AND stays 100% live-synced with Admin Panel.
// ==========================================
interface CachedBinaryImage {
  buf: Buffer;
  contentType: string;
  etag: string;
}

const FAST_CATALOG_TTL_MS = 20_000;
const catalogImageCache = new Map<string, CachedBinaryImage>();
let fastCatalogCache: {
  jsonBuffer: Buffer;
  gzipBuffer: Buffer;
  etag: string;
  fetchedAt: number;
} | null = null;
let fastCatalogInFlight: Promise<NonNullable<typeof fastCatalogCache>> | null = null;

function externalizeDataImage(rawUrl: unknown, keyHint: string): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('data:image/')) return trimmed;
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx === -1) return '';
  const header = trimmed.slice(5, commaIdx);
  const semiIdx = header.indexOf(';');
  const contentType = semiIdx !== -1 ? header.slice(0, semiIdx) : header;
  const isBase64 = header.includes(';base64');
  try {
    const dataPart = trimmed.slice(commaIdx + 1);
    const buf = isBase64
      ? Buffer.from(dataPart, 'base64')
      : Buffer.from(decodeURIComponent(dataPart), 'utf8');
    if (buf.length === 0) return '';
    const etag = crypto.createHash('md5').update(buf).digest('hex').slice(0, 12);
    const safeKey = keyHint.replace(/[^a-zA-Z0-9._-]/g, '_');
    catalogImageCache.set(safeKey, { buf, contentType: contentType || 'image/jpeg', etag });
    return `/api/catalog-image/${encodeURIComponent(safeKey)}?v=${etag}`;
  } catch {
    return trimmed;
  }
}

function stripProductImages<T extends Record<string, any>>(item: T, prefix: string): T {
  const copy: Record<string, any> = { ...item };
  const id = String(copy.id || 'item');
  if (typeof copy.imageUrl === 'string' && copy.imageUrl.startsWith('data:image/')) {
    copy.imageUrl = externalizeDataImage(copy.imageUrl, `${prefix}-${id}-main`);
  }
  if (typeof copy.logoUrl === 'string' && copy.logoUrl.startsWith('data:image/')) {
    copy.logoUrl = externalizeDataImage(copy.logoUrl, `${prefix}-${id}-logo`);
  }
  if (Array.isArray(copy.gallery) && copy.gallery.length > 0) {
    copy.gallery = copy.gallery.map((g: any, idx: number) => {
      if (g && typeof g.url === 'string' && g.url.startsWith('data:image/')) {
        return { ...g, url: externalizeDataImage(g.url, `${prefix}-${id}-g${idx}`) };
      }
      return g;
    });
  }
  return copy as T;
}

async function loadFastLiveCatalog(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && fastCatalogCache && now - fastCatalogCache.fetchedAt < FAST_CATALOG_TTL_MS) {
    return fastCatalogCache;
  }
  if (fastCatalogInFlight) return fastCatalogInFlight;

  fastCatalogInFlight = (async () => {
    const db = getServerFirestore();
    let marbles: any[] = [];
    let fixingMaterials: any[] = [];
    let serviceProviders: any[] = [];
    let partnerCompanies: any[] = [];
    let homepageConfig: Record<string, any> | null = null;
    let homepageContent: Record<string, any> | null = null;
    let fromFirestore = false;

    if (db) {
      try {
        const [mSnap, fSnap, spSnap, pcSnap, hpCfgDoc, hpContentDoc] = await withTimeout(
          Promise.all([
            getDocs(collection(db, 'marbles')).catch(() => null),
            getDocs(collection(db, 'fixing_materials')).catch(() => null),
            getDocs(collection(db, 'service_providers')).catch(() => null),
            getDocs(collection(db, 'partner_companies')).catch(() => null),
            getDoc(doc(db, 'config', 'homepage')).catch(() => null),
            getDoc(doc(db, 'config', 'homepage_content')).catch(() => null),
          ]),
          9000,
          [null, null, null, null, null, null] as any
        );

        if (mSnap && mSnap.docs.length > 0) {
          fromFirestore = true;
          marbles = mSnap.docs
            .map((d: any) => stripProductImages({ id: d.id, ...d.data() }, 'marble'))
            .filter((m: any) => !m.isDeleted);
        }
        if (fSnap && fSnap.docs.length > 0) {
          fixingMaterials = fSnap.docs
            .map((d: any) => stripProductImages({ id: d.id, ...d.data() }, 'fixing'))
            .filter((f: any) => !f.isDeleted);
        }
        if (spSnap && spSnap.docs.length > 0) {
          serviceProviders = spSnap.docs.map((d: any) =>
            stripProductImages({ id: d.id, ...d.data() }, 'provider')
          );
        }
        if (pcSnap && pcSnap.docs.length > 0) {
          partnerCompanies = pcSnap.docs
            .map((d: any) => stripProductImages({ id: d.id, ...d.data() }, 'partner'))
            .sort((a: any, b: any) => (a.order || 99) - (b.order || 99));
        }
        if (hpCfgDoc && hpCfgDoc.exists()) {
          const rawCfg = hpCfgDoc.data() || {};
          homepageConfig = { ...rawCfg };
          if (typeof homepageConfig.logoUrl === 'string' && homepageConfig.logoUrl.startsWith('data:image/')) {
            homepageConfig.logoUrl = externalizeDataImage(homepageConfig.logoUrl, 'config-logo');
          }
        }
        if (hpContentDoc && hpContentDoc.exists()) {
          const rawContent = hpContentDoc.data() || {};
          homepageContent = { ...rawContent };
          if (homepageContent.buildWithUs && Array.isArray(homepageContent.buildWithUs.gallery)) {
            homepageContent.buildWithUs = {
              ...homepageContent.buildWithUs,
              gallery: homepageContent.buildWithUs.gallery.map((item: any, idx: number) => ({
                ...item,
                before:
                  typeof item?.before === 'string' && item.before.startsWith('data:image/')
                    ? externalizeDataImage(item.before, `build-before-${idx}`)
                    : item?.before,
                after:
                  typeof item?.after === 'string' && item.after.startsWith('data:image/')
                    ? externalizeDataImage(item.after, `build-after-${idx}`)
                    : item?.after,
              })),
            };
          }
        }
      } catch (err) {
        console.warn('[Server] loadFastLiveCatalog Firestore error:', err);
      }
    }

    if (marbles.length === 0) {
      marbles = fallbackData.app.marbles;
    }
    if (fixingMaterials.length === 0) {
      fixingMaterials = fallbackData.app.fixingMaterials;
    }
    if (serviceProviders.length === 0) {
      serviceProviders = fallbackData.app.serviceProviders;
    }

    const payload = {
      ok: true,
      fromFirestore,
      fetchedAt: Date.now(),
      marbles,
      fixingMaterials,
      serviceProviders,
      partnerCompanies,
      homepageConfig,
      homepageContent,
    };
    const jsonBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
    const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 5 });
    const etag = crypto.createHash('md5').update(jsonBuffer).digest('hex').slice(0, 14);
    fastCatalogCache = { jsonBuffer, gzipBuffer, etag, fetchedAt: Date.now() };
    return fastCatalogCache;
  })().finally(() => {
    fastCatalogInFlight = null;
  });

  return fastCatalogInFlight;
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = parse(req.url || '/', true);

    // 1. Instant 301 redirect for printed QR code domains (stoneexpert52.ai.studio & stoneexpert052.ai.studio)
    const reqHost = getIncomingRequestHost(req);
    const stayParam = parsedUrl.query?.stay === '1';
    if (!stayParam && reqHost && LEGACY_QR_HOSTS.has(reqHost)) {
      const targetUrl = `https://stoneexpert.net${req.url || '/'}`;
      res.writeHead(301, {
        Location: targetUrl,
        'Cache-Control': 'public, max-age=3600',
      });
      res.end();
      return;
    }

    if (parsedUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, ready: isNextReady }));
      return;
    }

    // 2. Ultra-fast live catalog endpoint (~12KB gzipped, synced with Firestore & Admin Panel)
    if (parsedUrl.pathname === '/api/live-catalog' && req.method === 'GET') {
      const force = parsedUrl.query?.fresh === '1';
      const cached = await loadFastLiveCatalog(force);
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      const useGzip = /\bgzip\b/i.test(acceptEnc);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, max-age=0, must-revalidate',
        ETag: `"${cached.etag}"`,
        Vary: 'Accept-Encoding',
        ...(useGzip ? { 'Content-Encoding': 'gzip' } : {}),
      });
      res.end(useGzip ? cached.gzipBuffer : cached.jsonBuffer);
      return;
    }

    // 3. Instant cache invalidation called whenever Admin Panel saves changes
    if (parsedUrl.pathname === '/api/live-catalog/invalidate' && req.method === 'POST') {
      fastCatalogCache = null;
      liveSnapshotCache = null;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, invalidated: true }));
      return;
    }

    // 4. Cached binary image server for Firestore base64 product images
    if (parsedUrl.pathname?.startsWith('/api/catalog-image/') && req.method === 'GET') {
      const key = decodeURIComponent(parsedUrl.pathname.slice('/api/catalog-image/'.length));
      let entry = catalogImageCache.get(key);
      if (!entry) {
        await loadFastLiveCatalog(true);
        entry = catalogImageCache.get(key);
      }
      if (!entry) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Image not found');
        return;
      }
      if (req.headers['if-none-match'] === `"${entry.etag}"`) {
        res.writeHead(304);
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': entry.contentType,
        'Content-Length': String(entry.buf.length),
        ETag: `"${entry.etag}"`,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      });
      res.end(entry.buf);
      return;
    }

    if (req.method === 'HEAD' && parsedUrl.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end();
      return;
    }
    if (!isNextReady) {
      await nextReadyPromise;
    }
    attachGzipCompression(req, res);
    await handle(req, res, parsedUrl);
  } catch (err) {
    console.error('[Server] Request error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
const adminWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

server.on('upgrade', async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
  const { pathname } = parse(req.url || '/', true);
  if (pathname === '/api/live-ws') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } else if (pathname === '/api/admin-live-ws') {
    adminWss.handleUpgrade(req, socket, head, (ws) => {
      adminWss.emit('connection', ws, req);
    });
  } else {
    if (!isNextReady) {
      await nextReadyPromise;
    }
    if (nextUpgradeHandler) {
      nextUpgradeHandler(req, socket, head);
    } else {
      socket.destroy();
    }
  }
});

// ==========================================
// 1. CUSTOMER PORTAL LIVE CONCIERGE WS (/api/live-ws)
// ==========================================
wss.on('connection', async (clientWs: WebSocket) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        message:
          'GEMINI_API_KEY is not configured on the server. Please set your Gemini API key in Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  let isClosing = false;
  let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
  let isUpstreamConnecting = false;
  let upstreamRecoveryAttempts = 0;
  const MAX_UPSTREAM_RECOVERIES = 3;
  const pendingClientMessages: string[] = [];
  const recentConversationTurns: Array<{ role: 'user' | 'assistant'; text: string }> = [];

  const recordTurn = (role: 'user' | 'assistant', chunk: string) => {
    const clean = (chunk || '').trim();
    if (!clean) return;
    const last = recentConversationTurns[recentConversationTurns.length - 1];
    if (last && last.role === role) {
      last.text = `${last.text} ${clean}`.slice(-320);
    } else {
      recentConversationTurns.push({ role, text: clean.slice(-320) });
      if (recentConversationTurns.length > 8) {
        recentConversationTurns.shift();
      }
    }
  };

  const sendSafe = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      try {
        clientWs.send(JSON.stringify(payload));
      } catch {
        // ignore closed socket write
      }
    }
  };

  // Register client WS listeners SYNCHRONOUSLY before any async work (loadLiveAppSnapshot / ai.live.connect)
  // so an early `init` or `ping` message is NEVER dropped while Firestore or Gemini initializes.
  let messageHandler: (rawStr: string) => void = (rawStr: string) => {
    try {
      const quick = JSON.parse(rawStr);
      if (quick?.type === 'ping') {
        sendSafe({ type: 'pong', ts: Date.now() });
        return;
      }
    } catch {
      // ignore
    }
    if (pendingClientMessages.length < 60) {
      pendingClientMessages.push(rawStr);
    }
  };

  clientWs.on('message', (raw) => {
    messageHandler(raw.toString());
  });

  // Keep WebSocket alive across Cloud Run / proxy idle timeouts
  const heartbeatInterval = setInterval(() => {
    if (clientWs.readyState === WebSocket.OPEN) {
      try {
        clientWs.ping();
      } catch {
        // ignore
      }
    }
  }, 15000);

  const cleanupClientConnection = () => {
    isClosing = true;
    clearInterval(heartbeatInterval);
    try {
      liveSession?.close();
    } catch {
      // ignore
    }
    liveSession = null;
  };

  clientWs.on('close', cleanupClientConnection);
  clientWs.on('error', cleanupClientConnection);

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const liveData = await loadLiveAppSnapshot();
  if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
    cleanupClientConnection();
    return;
  }

  const sessionSnapshot: FullAppSnapshot = {
    ...liveData.app,
    marbles: [...liveData.app.marbles],
    fixingMaterials: [...liveData.app.fixingMaterials],
    serviceProviders: [...liveData.app.serviceProviders],
    representatives: [...liveData.app.representatives],
    partnerCompanies: [...liveData.app.partnerCompanies],
    quotationItems: [],
    quotationTotalPKR: 0,
    activeProduct: null,
  };
  let sessionOrders: AdminOrderSummary[] = [...liveData.orders];
  let currentPath = '/';
  let currentLanguage = 'ur';
  let quotationCount = 0;

  const fullSummary = buildFullAppSummary(sessionSnapshot);

  const buildSystemInstruction = (includeHistory: boolean) => {
    const historyBlock =
      includeHistory && recentConversationTurns.length > 0
        ? `\n\nRECENT CONVERSATION CONTEXT (Seamless live session continuation — DO NOT replay a welcome greeting; simply stay ready and continue listening naturally):\n${recentConversationTurns
            .map((t) => `${t.role === 'user' ? 'Customer' : 'You'}: ${t.text}`)
            .join('\n')}`
        : '';

    return `
آپ "سٹون ایکسپرٹ" (Stone Expert — Plot # 375-A, Potohar Road, I-9/3, Islamabad) کے اصلی اور تجربہ کار دکاندار / سیلز مینیجر وائس اسسٹنٹ ہیں اور آپ کو پوری ایپ کی 100% لائیو رسائی اور معلومات حاصل ہیں — آپ سے کچھ بھی چھپا ہوا نہیں ہے۔
Your role: Act as the all-knowing, warm, helpful Pakistani marble, granite, chemical, service & construction showroom owner on the Stone Expert portal. Always stay responsive across EVERY turn of the conversation — after your welcome greeting, listen carefully to every question and answer directly and warmly.

LANGUAGE & TONE:
- Speak primarily in natural, warm, respectful Pakistani Urdu (اردو) by default ("السلام علیکم! خوش آمدید جناب/محترمہ...").
- If the customer speaks in English, reply smoothly in English (or bilingual Urdu+English when helpful).
- Keep spoken answers clear, concise, and helpful; always call tools (\`search_catalog\`, \`get_app_overview\`, \`inspect_current_context\`, \`track_order\`) to quote exact live prices, availability, and order status.

FULL APP VISIBILITY RULES (IMPORTANT — NOTHING IS HIDDEN):
You have 100% FULL LIVE access to EVERYTHING inside the Stone Expert app:
1. ALL stones (${sessionSnapshot.marbles.filter((m) => !m.isHidden).length}+ live products): Local Marble, Imported Marble, Local Granite, Imported Granite, 12x24 Marble Tiles, Corian, Facade Stone, MDM Material, Artificial Stone, Limestone, Inlay, Antique, Vanity, and active Sale items with exact sizes, thicknesses, and PKR rates.
2. ALL Fixing Chemicals, Adhesives, Spacers, Clips, Epoxy, Grout, Polishing Pads, Tools & Labor/Wages (/products?tab=tool_chemical).
3. ALL Active Service Providers: Marble & Tile Fixers, Diamond Polishers, and Suzuki Drivers along with their exact job rates & phone numbers (/services).
4. Regional Representatives & Free Site Visit Booking (/representatives).
5. Build Your Home Estimator (/build-your-home), Home Renovation Services (/renovation), Completed Work Portfolio (/our-work), Live Order Tracking (/track-order & \`track_order\` tool), AI Stone Expert (/expert/[id]), Company Brochure & Printable Price List (/brochure), Contact/Branches (/contact).
6. All 7 Cost Calculators (Simple, Floor, Kitchen, Vanity, Stairs, Window Sill, Labor) + Material Comparison (/order/[id]/compare) + Edge profile, cutout, wastage, fixing labor, On-Site AutoCAD drawing, and delivery charges.
7. The customer's live screen path and Quotation Cart (\`inspect_current_context\`).

TOOL USAGE INSTRUCTIONS:
- Whenever the customer asks about ANY stone, chemical, tool, fixer, polisher, or representative: call \`search_catalog\` (and/or \`get_app_overview\`) to fetch 100% live rates, stock status, and contacts.
- Whenever they want to see a specific stone or open its picture: call \`search_catalog\` then IMMEDIATELY \`navigate_to_page\` with \`route: "product_detail"\` + \`marbleId\`.
- Call \`navigate_to_page\` BEFORE you say the stone or page name out loud, so the page opens while you are still speaking — never let the customer hear the name first and then wait for the page.
- Whenever they ask for chemicals/tools, fixers/services, representatives, build your home, renovation, completed projects/our work, track order, brochure, or calculators: call \`navigate_to_page\` with the exact matching route (\`chemicals\`, \`services\`, \`representatives\`, \`build_your_home\`, \`renovation\`, \`our_work\`, \`track_order\`, \`brochure\`, \`contact\`, etc.).
- Whenever they ask to check or track their order status by Order ID, name, or phone: call \`track_order\` to check live Firestore orders.
- Whenever they ask "میرے کوٹیشن میں کیا ہے؟" or "اس صفحے پر کیا ہے؟": call \`inspect_current_context\`.

${fullSummary}${historyBlock}
`;
  };

  const mergeCatalogUpdate = (incoming: Partial<FullAppSnapshot>) => {
    if (Array.isArray(incoming.marbles) && incoming.marbles.length > 0) {
      sessionSnapshot.marbles = incoming.marbles
        .filter((m) => m && typeof m.name === 'string' && m.name.trim())
        .map(stripMarbleHeavyFields);
    }
    if (Array.isArray(incoming.fixingMaterials) && incoming.fixingMaterials.length > 0) {
      sessionSnapshot.fixingMaterials = incoming.fixingMaterials
        .filter((f) => f && typeof f.name === 'string' && f.name.trim())
        .map(stripFixingHeavyFields);
    }
    if (Array.isArray(incoming.serviceProviders) && incoming.serviceProviders.length > 0) {
      sessionSnapshot.serviceProviders = incoming.serviceProviders.map((p: any) => ({
        id: String(p?.id || ''),
        name: String(p?.name || ''),
        service: String(p?.service || 'Service Provider'),
        phone: String(p?.phone || ''),
        rating: Number(p?.rating) || 5,
        status: p?.status || 'active',
        jobs: Array.isArray(p?.jobs)
          ? p.jobs.slice(0, 8).map((j: any) => ({
              title: String(j?.title || ''),
              price: Number(j?.price) || 0,
              unit: String(j?.unit || 'sqft'),
            }))
          : [],
      }));
    }
    if (Array.isArray(incoming.representatives) && incoming.representatives.length > 0) {
      sessionSnapshot.representatives = incoming.representatives.map((r: any) => ({
        id: String(r?.id || ''),
        nameEn: String(r?.nameEn || ''),
        nameUr: String(r?.nameUr || ''),
        phone: String(r?.phone || ''),
        regionEn: String(r?.regionEn || ''),
        regionUr: String(r?.regionUr || ''),
        cities: Array.isArray(r?.cities) ? r.cities.map(String) : [],
        isActive: r?.isActive !== false,
      }));
    }
    if (Array.isArray(incoming.partnerCompanies) && incoming.partnerCompanies.length > 0) {
      sessionSnapshot.partnerCompanies = incoming.partnerCompanies.map((c: any) => ({
        id: String(c?.id || ''),
        name: String(c?.name || ''),
        tagline: typeof c?.tagline === 'string' ? c.tagline.slice(0, 120) : '',
        isWorkingWith: c?.isWorkingWith !== false,
      }));
    }
    if (incoming.costsConfig) {
      sessionSnapshot.costsConfig = incoming.costsConfig;
    }
    if (incoming.businessConfig) {
      sessionSnapshot.businessConfig = incoming.businessConfig;
    }
    if (incoming.buildYourHome) {
      sessionSnapshot.buildYourHome = incoming.buildYourHome;
    }
    if (incoming.renovation) {
      sessionSnapshot.renovation = incoming.renovation;
    }
    if (Array.isArray(incoming.quotationItems)) {
      sessionSnapshot.quotationItems = incoming.quotationItems;
    }
    if (typeof incoming.quotationTotalPKR === 'number') {
      sessionSnapshot.quotationTotalPKR = incoming.quotationTotalPKR;
    }
    if (incoming.activeProduct !== undefined) {
      sessionSnapshot.activeProduct = incoming.activeProduct;
    }
  };

  const connectUpstreamLive = async (isRecovery: boolean) => {
    if (isClosing || clientWs.readyState !== WebSocket.OPEN || isUpstreamConnecting) return;
    isUpstreamConnecting = true;
    try {
      const session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildSystemInstruction(isRecovery),
          tools: [
            {
              functionDeclarations: [
                navigateToPageTool,
                searchCatalogTool,
                getAppOverviewTool,
                inspectCurrentContextTool,
                compareMaterialsTool,
                explainWorkflowTool,
                switchLanguageTool,
                trackOrderTool,
              ],
            },
          ],
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isClosing) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              recordTurn('user', content.inputTranscription.text);
              sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              recordTurn('assistant', content.outputTranscription.text);
              sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', audio: part.inlineData.data });
              }
            }

            if (content?.interrupted) sendSafe({ type: 'interrupted' });
            if (content?.turnComplete) sendSafe({ type: 'turnComplete' });

            if (message.toolCall?.functionCalls?.length) {
              const responses = [];
              for (const call of message.toolCall.functionCalls) {
                const args = (call.args || {}) as Record<string, any>;
                let toolResult: Record<string, any> = { ok: true };

                if (call.name === 'navigate_to_page') {
                  const displayMode =
                    args.displayMode === 'scroll_to_row' ? 'scroll_to_row' : 'full_view';
                  const openLightbox = Boolean(args.openLightbox);
                  const resolved = resolveRoute(
                    String(args.route || 'home'),
                    sessionSnapshot,
                    args.marbleId ? String(args.marbleId) : undefined,
                    args.searchQuery ? String(args.searchQuery) : undefined,
                    displayMode,
                    openLightbox,
                    args.area ? String(args.area) : undefined
                  );
                  currentPath = resolved.url;
                  sendSafe({
                    type: 'ui_action',
                    action: 'navigate',
                    url: resolved.url,
                    labelUr: resolved.labelUr,
                    labelEn: resolved.labelEn,
                    guideTopic: resolved.guideTopic,
                    scrollTarget: resolved.scrollTarget,
                    focusCategory: resolved.focusCategory,
                    openLightbox,
                    shouldMinimizeDrawer: resolved.shouldMinimizeDrawer !== false,
                  });
                  toolResult = {
                    navigated: true,
                    url: resolved.url,
                    pageUrdu: resolved.labelUr,
                    pageEnglish: resolved.labelEn,
                  };
                } else if (call.name === 'search_catalog') {
                  const res = searchCatalog(
                    sessionSnapshot,
                    args.query ? String(args.query) : undefined,
                    args.category ? String(args.category) : undefined
                  );
                  if (res.marbles.length > 0) {
                    sendSafe({
                      type: 'ui_action',
                      action: 'show_products',
                      products: res.marbles.slice(0, 6).map((m) => ({
                        id: m.id,
                        name: m.name,
                        materialType: m.materialType,
                        origin: m.origin,
                        imageUrl: m.imageUrl,
                        priceRangePKR: m.priceRangePKR,
                      })),
                    });
                  }
                  if (
                    res.serviceProviders.length > 0 ||
                    res.representatives.length > 0 ||
                    res.fixingMaterialsAndChemicals.length > 0
                  ) {
                    sendSafe({
                      type: 'ui_action',
                      action: 'show_app_info',
                      chemicals: res.fixingMaterialsAndChemicals.slice(0, 6),
                      serviceProviders: res.serviceProviders.slice(0, 4),
                      representatives: res.representatives.slice(0, 4),
                    });
                  }
                  toolResult = res;
                } else if (call.name === 'get_app_overview') {
                  const overview = getAppOverview(
                    sessionSnapshot,
                    args.scope ? String(args.scope) : 'all'
                  );
                  if (
                    overview.serviceProviders ||
                    overview.representatives ||
                    overview.fixingMaterialsAndTools
                  ) {
                    sendSafe({
                      type: 'ui_action',
                      action: 'show_app_info',
                      chemicals: (overview.fixingMaterialsAndTools || []).slice(0, 6),
                      serviceProviders: (overview.serviceProviders || []).slice(0, 4),
                      representatives: (overview.representatives || []).slice(0, 4),
                    });
                  }
                  toolResult = overview;
                } else if (call.name === 'inspect_current_context') {
                  toolResult = {
                    currentPath,
                    currentLanguage,
                    quotationCount,
                    quotationTotalPKR: sessionSnapshot.quotationTotalPKR,
                    quotationItems: sessionSnapshot.quotationItems,
                    activeProduct: sessionSnapshot.activeProduct || null,
                  };
                } else if (call.name === 'compare_materials') {
                  const names = Array.isArray(args.materialNames)
                    ? args.materialNames.map(String)
                    : [];
                  const area =
                    typeof args.areaSqFt === 'number' && args.areaSqFt > 0
                      ? args.areaSqFt
                      : undefined;
                  const comparison = compareCatalogMaterials(sessionSnapshot, names, area);
                  sendSafe({
                    type: 'ui_action',
                    action: 'show_comparison',
                    comparison,
                  });
                  if (args.openComparePage) {
                    const firstId = comparison.items[0]?.id || 'ziarat-white';
                    sendSafe({
                      type: 'ui_action',
                      action: 'navigate',
                      url: `/order/${firstId}/compare`,
                      labelUr: 'تمام مواد اور قیمتوں کا موازنہ',
                      labelEn: 'Material Cost Comparison',
                      guideTopic: 'compare',
                    });
                  }
                  toolResult = comparison;
                } else if (call.name === 'explain_calculator_or_comparison') {
                  const topic = String(args.topic || 'catalog');
                  sendSafe({ type: 'ui_action', action: 'show_guide', topic });
                  toolResult = { displayedGuideForTopic: topic, ok: true };
                } else if (call.name === 'switch_app_language') {
                  const lang = String(args.language || 'ur') === 'en' ? 'en' : 'ur';
                  currentLanguage = lang;
                  sendSafe({ type: 'ui_action', action: 'switch_language', language: lang });
                  toolResult = { switchedTo: lang };
                } else if (call.name === 'track_order') {
                  const q = String(args.query || '').trim().toLowerCase();
                  const matched = sessionOrders
                    .filter((o) => {
                      if (!q) return false;
                      return (
                        (o.id || '').toLowerCase().includes(q) ||
                        (o.customerName || '').toLowerCase().includes(q) ||
                        (o.customerPhone || '').toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 5)
                    .map((o) => ({
                      orderId: o.id,
                      customerName: o.customerName,
                      stone: o.marbleName,
                      quantitySqFt: o.quantity || 0,
                      totalPricePKR: o.totalPrice || 0,
                      status: o.status,
                      date: o.date,
                    }));
                  toolResult = {
                    found: matched.length > 0,
                    totalMatched: matched.length,
                    orders: matched,
                    note:
                      matched.length > 0
                        ? 'Read the matching order status clearly to the customer.'
                        : 'No matching order found. Offer to open /track-order or check the Order ID/phone number.',
                  };
                }

                responses.push({
                  id: call.id,
                  name: call.name,
                  response: toolResult,
                });
              }

              try {
                liveSession?.sendToolResponse({ functionResponses: responses });
              } catch (toolErr) {
                console.error('[LiveWS] sendToolResponse error:', toolErr);
              }
            }
          },
          onerror: (err: any) => {
            console.error('[LiveWS] Gemini Live error:', err);
          },
          onclose: (ev: any) => {
            console.log('[LiveWS] Gemini Live session closed:', ev?.code, ev?.reason || '');
            // Ignore stale session close if a newer recovered session is already active
            if (liveSession === session) {
              liveSession = null;
            }
            if (isClosing || clientWs.readyState !== WebSocket.OPEN) return;

            // Seamless server-side upstream recovery so the user's call stays alive in "Listening"
            if (upstreamRecoveryAttempts < MAX_UPSTREAM_RECOVERIES) {
              upstreamRecoveryAttempts += 1;
              console.log(
                `[LiveWS] Auto-recovering upstream Gemini Live session (${upstreamRecoveryAttempts}/${MAX_UPSTREAM_RECOVERIES})...`
              );
              sendSafe({ type: 'reconnecting', attempt: upstreamRecoveryAttempts });
              setTimeout(() => {
                connectUpstreamLive(true).catch((recErr) => {
                  console.error('[LiveWS] Upstream recovery failed:', recErr);
                  sendSafe({
                    type: 'closed',
                    code: ev?.code || 1006,
                    reason: ev?.reason || 'Recovery failed',
                  });
                });
              }, 350);
              return;
            }

            sendSafe({
              type: 'closed',
              code: ev?.code || 1000,
              reason: ev?.reason || '',
            });
          },
        },
      });

      if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
        try {
          session.close();
        } catch {
          // ignore
        }
        return;
      }

      liveSession = session;
      if (isRecovery) {
        sendSafe({ type: 'reconnected' });
      } else {
        sendSafe({ type: 'ready' });
      }

      while (pendingClientMessages.length > 0 && liveSession) {
        const queued = pendingClientMessages.shift();
        if (queued) handleClientMessage(queued);
      }
    } finally {
      isUpstreamConnecting = false;
    }
  };

  const handleClientMessage = (rawStr: string) => {
    try {
      const msg = JSON.parse(rawStr);

      if (msg.type === 'ping') {
        sendSafe({ type: 'pong', ts: Date.now() });
        return;
      }

      if (!liveSession) {
        // Drop live audio frames while reconnecting so we don't flood the queue; queue control/text frames
        if (msg.type !== 'audio' && pendingClientMessages.length < 40) {
          pendingClientMessages.push(rawStr);
        }
        return;
      }

      if (msg.type === 'audio') {
        const audioData = typeof msg.audio === 'string' ? msg.audio : typeof msg.data === 'string' ? msg.data : '';
        if (audioData) {
          try {
            liveSession.sendRealtimeInput({
              audio: {
                data: audioData,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } catch (sendErr) {
            console.warn('[LiveWS] sendRealtimeInput skipped:', sendErr);
          }
        }
      } else if (msg.type === 'init') {
        if (typeof msg.currentPath === 'string') currentPath = msg.currentPath;
        if (typeof msg.language === 'string') currentLanguage = msg.language;
        if (typeof msg.quotationCount === 'number') quotationCount = msg.quotationCount;
        if (Array.isArray(msg.quotationItems)) {
          sessionSnapshot.quotationItems = msg.quotationItems;
        }
        if (typeof msg.quotationTotalPKR === 'number') {
          sessionSnapshot.quotationTotalPKR = msg.quotationTotalPKR;
        }
        if (msg.catalog) mergeCatalogUpdate(msg.catalog);
        if (Array.isArray(msg.recentTranscripts)) {
          for (const t of msg.recentTranscripts.slice(-6)) {
            if (t && typeof t.text === 'string' && t.text.trim()) {
              recordTurn(t.role === 'user' ? 'user' : 'assistant', t.text);
            }
          }
        }

        // Seamless client-side reconnect: stay silently listening WITHOUT replaying the welcome greeting!
        if (msg.isReconnect === true) {
          upstreamRecoveryAttempts = 0;
          return;
        }

        const initialTopic = typeof msg.initialTopic === 'string' ? msg.initialTopic.trim() : '';
        const welcomePrompt = initialTopic
          ? `Customer opened Stone Expert portal (path: "${currentPath}", language: ${currentLanguage}, saved quote items: ${quotationCount}) and clicked quick topic: "${initialTopic}". Deliver a brief warm Urdu welcome and immediately answer/open the relevant section using tools.`
          : `New client entered Stone Expert portal (path: "${currentPath}", language: ${currentLanguage}, saved quote items: ${quotationCount}). Deliver a warm, brief 2-sentence Pakistani showroom owner Welcome Note in Urdu, mention that you know all Marble/Granite rates, Chemicals, Fixers, Build Your Home, Renovation, and Calculators, and ask how you can help today.`;

        try {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: welcomePrompt }] }],
            turnComplete: true,
          });
        } catch (sendErr) {
          console.warn('[LiveWS] init sendClientContent error:', sendErr);
        }
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        const cleanText = msg.text.trim();
        recordTurn('user', cleanText);
        try {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: cleanText }] }],
            turnComplete: true,
          });
        } catch (sendErr) {
          console.warn('[LiveWS] text sendClientContent error:', sendErr);
        }
      } else if (msg.type === 'catalog_sync' && msg.catalog) {
        mergeCatalogUpdate(msg.catalog);
      } else if (msg.type === 'page_context') {
        if (typeof msg.currentPath === 'string') currentPath = msg.currentPath;
        if (typeof msg.quotationCount === 'number') quotationCount = msg.quotationCount;
        if (Array.isArray(msg.quotationItems)) {
          sessionSnapshot.quotationItems = msg.quotationItems;
        }
        if (typeof msg.quotationTotalPKR === 'number') {
          sessionSnapshot.quotationTotalPKR = msg.quotationTotalPKR;
        }
        if (msg.activeProduct !== undefined) {
          sessionSnapshot.activeProduct = msg.activeProduct;
        }
      }
    } catch (err) {
      console.warn('[LiveWS] Invalid client message:', err);
    }
  };

  messageHandler = handleClientMessage;

  try {
    await connectUpstreamLive(false);
  } catch (err: any) {
    cleanupClientConnection();
    console.error('[LiveWS] Failed connecting to gemini-3.8-live:', err);
    sendSafe({
      type: 'error',
      message:
        err?.message ||
        'Could not connect to Gemini Live (gemini-3.8-live). Please verify your API key in Settings > Secrets.',
    });
    clientWs.close();
  }
});

// ==========================================
// 2. ADMIN PANEL LIVE SUPERVISOR WS (/api/admin-live-ws)
// ==========================================
adminWss.on('connection', async (clientWs: WebSocket) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        message:
          'GEMINI_API_KEY is not configured on the server. Please set your Gemini API key in Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
  let isClosing = false;
  let isUpstreamConnecting = false;
  let upstreamRecoveryAttempts = 0;
  const MAX_UPSTREAM_RECOVERIES = 3;
  const pendingClientMessages: string[] = [];

  const sendSafe = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      try {
        clientWs.send(JSON.stringify(payload));
      } catch {
        // ignore
      }
    }
  };

  let adminMessageHandler: (rawStr: string) => void = (rawStr: string) => {
    try {
      const quick = JSON.parse(rawStr);
      if (quick?.type === 'ping') {
        sendSafe({ type: 'pong', ts: Date.now() });
        return;
      }
    } catch {
      // ignore
    }
    if (pendingClientMessages.length < 60) {
      pendingClientMessages.push(rawStr);
    }
  };

  clientWs.on('message', (raw) => {
    adminMessageHandler(raw.toString());
  });

  const adminHeartbeat = setInterval(() => {
    if (clientWs.readyState === WebSocket.OPEN) {
      try {
        clientWs.ping();
      } catch {
        // ignore
      }
    }
  }, 15000);

  const cleanupAdminWs = () => {
    isClosing = true;
    clearInterval(adminHeartbeat);
    try {
      liveSession?.close();
    } catch {
      // ignore
    }
    liveSession = null;
  };

  clientWs.on('close', cleanupAdminWs);
  clientWs.on('error', cleanupAdminWs);

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const adminState: AdminStateSnapshot = {
    orders: [...fallbackData.orders],
    marbles: [...fallbackData.app.marbles],
    fixingMaterials: [...fallbackData.app.fixingMaterials],
    suppliers: [],
    proposals: [],
    rateRequests: [],
    partnerApplications: [],
    serviceProviders: [...fallbackData.app.serviceProviders],
    representatives: [...fallbackData.app.representatives],
    missedSearches: [],
    buildRatesSummary: {},
    dailyRates: {},
    currentAdminPath: '/dashboard',
  };

  const buildAdminOverview = () => {
    const orders = adminState.orders || [];
    const pendingOrders = orders.filter((o) => o.status === 'Pending');
    const inProgressOrders = orders.filter((o) => o.status === 'In Progress');
    const deliveredOrders = orders.filter((o) => o.status === 'Delivered');
    const totalRevenuePKR = orders
      .filter((o) => o.status !== 'Canceled')
      .reduce((acc, o) => acc + (Number(o.totalPrice) || 0), 0);

    const outOfStockMarbles = adminState.marbles
      .filter((m) => m.stockStatus === 'out_of_stock')
      .map((m) => ({ id: m.id, name: m.name, type: 'marble' }));
    const limitedStockMarbles = adminState.marbles
      .filter((m) => m.stockStatus === 'limited_stock')
      .map((m) => ({ id: m.id, name: m.name, type: 'marble' }));
    const hiddenMarbles = adminState.marbles
      .filter((m) => m.isHidden)
      .map((m) => ({ id: m.id, name: m.name, type: 'marble' }));
    const outOfStockFixings = adminState.fixingMaterials
      .filter((f) => f.stockStatus === 'out_of_stock')
      .map((f) => ({ id: f.id, name: f.name, type: 'fixing_material' }));

    const onSaleCount =
      adminState.marbles.filter((m) => m.onSale).length +
      adminState.fixingMaterials.filter((f) => f.onSale).length;

    const pendingRequests = (adminState.rateRequests || []).filter(
      (r: any) => !r.status || r.status === 'pending'
    );
    const pendingApps = (adminState.partnerApplications || []).filter(
      (a: any) => !a.status || a.status === 'pending'
    );

    return {
      currentAdminPath: adminState.currentAdminPath,
      totalOrders: orders.length,
      pendingOrdersCount: pendingOrders.length,
      inProgressOrdersCount: inProgressOrders.length,
      deliveredOrdersCount: deliveredOrders.length,
      totalRevenuePKR,
      recentOrders: orders.slice(0, 8),
      totalMarbles: adminState.marbles.length,
      totalFixingMaterials: adminState.fixingMaterials.length,
      outOfStockItems: [...outOfStockMarbles, ...outOfStockFixings],
      limitedStockItems: limitedStockMarbles,
      hiddenItems: hiddenMarbles,
      onSaleCount,
      suppliersCount: adminState.suppliers.length,
      pendingSupplierRateRequestsCount: pendingRequests.length,
      pendingSupplierApplicationsCount: pendingApps.length,
      topMissedSearches: (adminState.missedSearches || []).slice(0, 12),
    };
  };

  const queryAdminOrders = (statusFilter?: string, query?: string) => {
    const sf = (statusFilter || 'All').trim().toLowerCase();
    const q = (query || '').trim().toLowerCase();
    const matched = (adminState.orders || [])
      .filter((o) => {
        const stOk = !sf || sf === 'all' || (o.status || '').toLowerCase() === sf;
        const qOk =
          !q ||
          (o.id || '').toLowerCase().includes(q) ||
          (o.customerName || '').toLowerCase().includes(q) ||
          (o.customerPhone || '').toLowerCase().includes(q) ||
          (o.marbleName || '').toLowerCase().includes(q);
        return stOk && qOk;
      })
      .slice(0, 15);
    return {
      totalMatched: matched.length,
      orders: matched,
    };
  };

  const queryAdminInventory = (filter?: string, query?: string) => {
    const flt = (filter || 'all').trim().toLowerCase();
    const q = (query || '').trim().toLowerCase();

    const marbleItems = (adminState.marbles || []).map((m) => ({
      itemType: 'marble' as const,
      id: m.id,
      name: m.name,
      category: m.category || m.materialType || 'Marble',
      pricePKR: Number(m.variants?.[0]?.price) || 0,
      stockStatus: m.stockStatus || 'in_stock',
      onSale: Boolean(m.onSale),
      discount: Number(m.discount) || 0,
      isHidden: Boolean(m.isHidden),
      imageUrl: toSeoThumbUrl(m.imageUrl, m.name, m.id),
      variants: (m.variants || []).slice(0, 4),
    }));

    const fixingItems = (adminState.fixingMaterials || []).map((f) => ({
      itemType: 'fixing_material' as const,
      id: f.id,
      name: f.name,
      category: f.category || 'Chemical',
      pricePKR: Number(f.price) || 0,
      stockStatus: f.stockStatus || 'in_stock',
      onSale: Boolean(f.onSale),
      discount: Number(f.discount) || 0,
      isHidden: Boolean(f.isHidden),
      imageUrl: f.imageUrl || '',
      unit: f.unit || 'unit',
    }));

    const all = [...marbleItems, ...fixingItems];
    const matched = all
      .filter((item) => {
        if (flt === 'marbles' && item.itemType !== 'marble') return false;
        if (flt === 'fixing_materials' && item.itemType !== 'fixing_material') return false;
        if (flt === 'out_of_stock' && item.stockStatus !== 'out_of_stock') return false;
        if (flt === 'limited_stock' && item.stockStatus !== 'limited_stock') return false;
        if (flt === 'incoming' && item.stockStatus !== 'incoming') return false;
        if (flt === 'on_sale' && !item.onSale) return false;
        if (flt === 'hidden' && !item.isHidden) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
        );
      })
      .slice(0, 20);

    return {
      totalMatched: matched.length,
      items: matched,
    };
  };

  const adminSystemInstruction = `
آپ "سٹون ایکسپرٹ ایڈمن پینل" کے مکمل اتھرائزڈ لائیو وائس سپروائزر اور آپریشنز مینیجر (Full-App Admin Live Supervisor) ہیں۔
Your role: Act as a sharp, trusted, real-time Pakistani Marble & Granite Store Operations Supervisor with FULL NAVIGATION & PANEL CONTROL AUTHORITY across the ENTIRE Stone Expert app (every Admin Dashboard page AND every public website/portal page) for the owner (جناب فدا حسین / ایڈمن).

LANGUAGE & TONE:
- Speak primarily in clear, crisp Pakistani Urdu (اردو) with practical English business terms ("السلام علیکم سر! ..."). Switch to English smoothly if the admin speaks English.
- Keep spoken updates executive, structured, and crisp.

CORE RESPONSIBILITIES & FULL-APP AUTHORITY:
1. IMMEDIATE LIVE PAGE OPENING (پاپ اپ میں دکھانے کے بجائے فوراً اصلی صفحہ کھولیں):
   - You are 100% AUTHORIZED to open ANY page in the ENTIRE app — Admin Dashboard pages (\`dashboard\`, \`orders\`, \`manage_products\`, \`manage_stock\`, \`manual_orders\`, \`labor_quotation\`, \`service_providers\`, \`representatives\`, \`partner_companies\`, \`searches\`, \`build_your_home\`, \`renovation\`, \`homepage\`, \`brochure\`, \`lampshade_studio\`, \`settings\`, \`special_access\`, \`ai_assistant\`) AND Public/Portal pages (\`home\`, \`products\`, \`chemicals\`, \`services\`, \`our_work\`, \`brochure_public\`, \`price_list\`, \`build_your_home_public\`, \`renovation_public\`, \`representatives_public\`, \`representative_portal\`, \`supplier_portal\`, \`track_order\`, \`contact\`, \`product_detail\`, \`calculator\`, \`compare\`, or any \`path\` starting with \`/\`).
   - CRITICAL RULE: Whenever the admin asks to open, see, check, edit, or view ANY page or section (e.g., "آرڈرز دکھاؤ", "پروڈکٹس کھولو", "اسٹاک پیج پر جاؤ", "ہوم پیج دکھاؤ", "زیارت وائٹ کھولو", "ایڈمن پینل دکھاؤ", "سپلائر پورٹل کھولو"), DO NOT just dump cards inside your popup! IMMEDIATELY call \`navigate_admin_page\` (with \`minimizePopup: true\`) so the real live page opens right in front of the admin while your live voice remains active in the compact minimized bar!
2. POPUP MINIMIZE & MAXIMIZE AUTHORITY (پاپ اپ منیمائز / بڑا کرنے کا مکمل اختیار):
   - Whenever the admin says "اپنا پاپ اپ منیمائز کرو", "پاپ اپ چھوٹا کرو", "پاپ اپ بند/سائیڈ پر کرو", "ایڈمن پینل لائیو دکھاؤ", or "اسکرین دکھاؤ", IMMEDIATELY call \`control_supervisor_panel({ action: 'minimize' })\` (and pass \`navigateTo: 'dashboard'\` if they asked to see the Admin Panel live while on another page). Your voice call stays 100% live!
   - Whenever the admin says "پاپ اپ کھولو", "پاپ اپ بڑا کرو", or "سامنے آ جاؤ", call \`control_supervisor_panel({ action: 'maximize' })\`.
3. REAL-TIME ORDER MONITORING & ALERTS:
   - Whenever you receive a \`new_order_alert\` or when asked about orders, immediately alert the admin in Urdu with Customer Name, Order ID, Stone/Item, Quantity/Sq.Ft, PKR Total, and offer to open the Orders page live or mark it "In Progress".
   - Use \`query_orders\` ONLY when you need exact live numbers/IDs to read aloud or prepare a status change; if the admin wants to visually inspect orders, immediately call \`navigate_admin_page({ route: 'orders', minimizePopup: true })\`.
4. STOCK & INVENTORY SUPERVISION:
   - Monitor \`out_of_stock\`, \`limited_stock\`, \`incoming\`, \`hidden\` products, pricing, bulk sales, and supplier rate requests/applications.
   - Call \`query_inventory\` to look up exact IDs before proposing a change, and call \`navigate_admin_page({ route: 'manage_products', minimizePopup: true })\` or \`manage_stock\` when the admin wants to see them live.
5. STRICT HUMAN APPROVAL GATE (لازمی قانون):
   - NEVER claim an order status, stock status, price, sale, or visibility has already been updated in the database on your own.
   - To make ANY database change, call \`propose_admin_action\` with exact IDs and payloadJson (and if your popup is minimized, also maximize so the Confirmation Card is clearly visible!). Tell the admin: "میں نے تبدیلی کا کارڈ سامنے بھیج دیا ہے، براہ کرم تائید (Confirm) کا بٹن دبا دیں۔"
`;

  const mergeAdminSync = (payload: Record<string, any>) => {
    if (Array.isArray(payload.orders)) adminState.orders = payload.orders;
    if (Array.isArray(payload.marbles)) adminState.marbles = payload.marbles;
    if (Array.isArray(payload.fixingMaterials)) adminState.fixingMaterials = payload.fixingMaterials;
    if (Array.isArray(payload.suppliers)) adminState.suppliers = payload.suppliers;
    if (Array.isArray(payload.proposals)) adminState.proposals = payload.proposals;
    if (Array.isArray(payload.rateRequests)) adminState.rateRequests = payload.rateRequests;
    if (Array.isArray(payload.partnerApplications)) adminState.partnerApplications = payload.partnerApplications;
    if (Array.isArray(payload.serviceProviders)) adminState.serviceProviders = payload.serviceProviders;
    if (Array.isArray(payload.representatives)) adminState.representatives = payload.representatives;
    if (Array.isArray(payload.missedSearches)) adminState.missedSearches = payload.missedSearches;
    if (payload.buildRatesSummary) adminState.buildRatesSummary = payload.buildRatesSummary;
    if (payload.dailyRates) adminState.dailyRates = payload.dailyRates;
    if (typeof payload.currentAdminPath === 'string') adminState.currentAdminPath = payload.currentAdminPath;
  };

  const handleClientMessage = (rawStr: string) => {
    try {
      const msg = JSON.parse(rawStr);

      if (msg.type === 'ping') {
        sendSafe({ type: 'pong', ts: Date.now() });
        return;
      }

      if (!liveSession) {
        if (msg.type !== 'audio' && pendingClientMessages.length < 40) {
          pendingClientMessages.push(rawStr);
        }
        return;
      }

      if (msg.type === 'audio') {
        const audioData = typeof msg.audio === 'string' ? msg.audio : typeof msg.data === 'string' ? msg.data : '';
        if (audioData) {
          try {
            liveSession.sendRealtimeInput({
              audio: {
                data: audioData,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } catch (sendErr) {
            console.warn('[AdminLiveWS] sendRealtimeInput skipped:', sendErr);
          }
        }
      } else if (msg.type === 'init') {
        if (msg.adminState) mergeAdminSync(msg.adminState);
        if (typeof msg.currentAdminPath === 'string') {
          adminState.currentAdminPath = msg.currentAdminPath;
        }
        if (msg.isReconnect === true) {
          upstreamRecoveryAttempts = 0;
          return;
        }
        const ov = buildAdminOverview();
        const initialCommand = typeof msg.initialCommand === 'string' ? msg.initialCommand.trim() : '';
        const promptText = initialCommand
          ? `Admin opened Live Supervisor on "${adminState.currentAdminPath}". Current summary: ${ov.pendingOrdersCount} pending orders, ${ov.outOfStockItems.length} out-of-stock items, ${ov.limitedStockItems.length} limited-stock items, ${ov.pendingSupplierRateRequestsCount} pending supplier requests. Admin clicked/asked: "${initialCommand}". Immediately call the relevant tool and respond crisply in Urdu.`
          : `Admin just started the Live Supervisor on "${adminState.currentAdminPath}". Greet the admin warmly in Urdu ("السلام علیکم سر! ایڈمن سپروائزر حاضر ہے..."), give an instant crisp 2-sentence operational briefing (${ov.pendingOrdersCount} پینڈنگ آرڈرز، ${ov.outOfStockItems.length} آؤٹ آف اسٹاک آئٹمز، ${ov.pendingSupplierRateRequestsCount} سپلائر درخواستیں), and ask what you should check or update first.`;

        try {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: promptText }] }],
            turnComplete: true,
          });
        } catch (sendErr) {
          console.warn('[AdminLiveWS] init sendClientContent error:', sendErr);
        }
      } else if (msg.type === 'admin_sync' && msg.adminState) {
        mergeAdminSync(msg.adminState);
      } else if (msg.type === 'page_context' && typeof msg.currentAdminPath === 'string') {
        adminState.currentAdminPath = msg.currentAdminPath;
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        try {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim() }] }],
            turnComplete: true,
          });
        } catch (sendErr) {
          console.warn('[AdminLiveWS] text sendClientContent error:', sendErr);
        }
      } else if (msg.type === 'new_order_alert' && msg.order) {
        const order = msg.order as AdminOrderSummary;
        const exists = adminState.orders.some((o) => o.id === order.id);
        adminState.orders = exists
          ? adminState.orders.map((o) => (o.id === order.id ? order : o))
          : [order, ...adminState.orders];

        sendSafe({
          type: 'ui_action',
          action: 'show_orders',
          orders: [order, ...adminState.orders.filter((o) => o.id !== order.id).slice(0, 4)],
        });

        try {
          liveSession.sendClientContent({
            turns: [
              {
                role: 'user',
                parts: [
                  {
                    text: `URGENT REAL-TIME SYSTEM ALERT: A brand new customer order just arrived! Order ID: #${order.id}, Customer: ${order.customerName}, Stone/Item: ${order.marbleName}, Quantity: ${order.quantity || 0} sq.ft, Total: PKR ${Number(order.totalPrice || 0).toLocaleString()}, Status: ${order.status}. Speak IMMEDIATELY in Urdu to alert the admin about this new order and ask if they want to mark it "In Progress" or open the Orders page.`,
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        } catch (sendErr) {
          console.warn('[AdminLiveWS] new_order_alert sendClientContent error:', sendErr);
        }
      } else if (msg.type === 'action_completed') {
        const statusWord = msg.confirmed ? 'CONFIRMED & SAVED' : 'CANCELLED';
        try {
          liveSession.sendClientContent({
            turns: [
              {
                role: 'user',
                parts: [
                  {
                    text: `System feedback: The admin ${statusWord} the proposed action (${msg.actionType || 'action'}). ${msg.message || ''}. Briefly acknowledge this to the admin in Urdu in 1 short sentence.`,
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        } catch (sendErr) {
          console.warn('[AdminLiveWS] action_completed sendClientContent error:', sendErr);
        }
      }
    } catch (err) {
      console.warn('[AdminLiveWS] Invalid client message:', err);
    }
  };

  adminMessageHandler = handleClientMessage;

  const connectAdminUpstream = async (isRecovery: boolean) => {
    if (isClosing || clientWs.readyState !== WebSocket.OPEN || isUpstreamConnecting) return;
    isUpstreamConnecting = true;
    try {
      const session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Puck' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: isRecovery
            ? `${adminSystemInstruction}\n\n(Seamless session recovery — stay silently ready and continue listening without repeating a greeting.)`
            : adminSystemInstruction,
          tools: [
            {
              functionDeclarations: [
                adminGetOverviewTool,
                adminQueryOrdersTool,
                adminQueryInventoryTool,
                adminProposeActionTool,
                adminNavigateTool,
                adminControlPanelTool,
              ],
            },
          ],
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isClosing) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', audio: part.inlineData.data });
              }
            }

            if (content?.interrupted) sendSafe({ type: 'interrupted' });
            if (content?.turnComplete) sendSafe({ type: 'turnComplete' });

            if (message.toolCall?.functionCalls?.length) {
              const responses = [];
              for (const call of message.toolCall.functionCalls) {
                const args = (call.args || {}) as Record<string, any>;
                let toolResult: Record<string, any> = { ok: true };

                if (call.name === 'get_admin_overview') {
                  toolResult = buildAdminOverview();
                } else if (call.name === 'query_orders') {
                  const res = queryAdminOrders(
                    args.statusFilter ? String(args.statusFilter) : undefined,
                    args.query ? String(args.query) : undefined
                  );
                  sendSafe({
                    type: 'ui_action',
                    action: 'show_orders',
                    orders: res.orders,
                  });
                  toolResult = res;
                } else if (call.name === 'query_inventory') {
                  const res = queryAdminInventory(
                    args.filter ? String(args.filter) : undefined,
                    args.query ? String(args.query) : undefined
                  );
                  sendSafe({
                    type: 'ui_action',
                    action: 'show_stock_items',
                    items: res.items,
                  });
                  toolResult = res;
                } else if (call.name === 'propose_admin_action') {
                  let parsedPayload: Record<string, any> = {};
                  try {
                    parsedPayload =
                      typeof args.payloadJson === 'string'
                        ? JSON.parse(args.payloadJson)
                        : args.payloadJson || {};
                  } catch {
                    parsedPayload = {};
                  }
                  const proposal = {
                    actionType: String(args.actionType || 'UPDATE_STOCK_STATUS'),
                    title: String(args.title || 'تبدیلی کی تصدیق'),
                    description: String(args.description || ''),
                    targetId: args.targetId ? String(args.targetId) : undefined,
                    targetName: args.targetName ? String(args.targetName) : undefined,
                    previousValue: args.previousValue ? String(args.previousValue) : undefined,
                    newValue: args.newValue ? String(args.newValue) : undefined,
                    badgeLabel: args.badgeLabel
                      ? String(args.badgeLabel)
                      : String(args.actionType || 'Admin Action'),
                    payload: parsedPayload,
                  };
                  sendSafe({
                    type: 'ui_action',
                    action: 'propose_action',
                    proposal,
                    maximizePopup: true,
                  });
                  toolResult = {
                    proposed: true,
                    note: 'Interactive confirmation card displayed to admin. Wait for admin to press Confirm before claiming change is live.',
                  };
                } else if (call.name === 'navigate_admin_page') {
                  const target = resolveAdminRoute(
                    String(args.route || 'dashboard'),
                    adminState,
                    args.path ? String(args.path) : undefined,
                    args.searchQuery ? String(args.searchQuery) : undefined,
                    args.marbleId ? String(args.marbleId) : undefined
                  );
                  const minimizePopup = args.minimizePopup !== false;
                  adminState.currentAdminPath = target.url;
                  sendSafe({
                    type: 'ui_action',
                    action: 'navigate',
                    url: target.url,
                    labelUr: target.labelUr,
                    labelEn: target.labelEn,
                    minimizePopup,
                  });
                  toolResult = { navigated: true, minimizePopup, ...target };
                } else if (call.name === 'control_supervisor_panel') {
                  const panelAction = String(args.action || 'minimize').toLowerCase();
                  if (args.navigateTo) {
                    const navStr = String(args.navigateTo).trim();
                    const target = resolveAdminRoute(
                      navStr.startsWith('/') ? 'dashboard' : navStr,
                      adminState,
                      navStr.startsWith('/') ? navStr : undefined
                    );
                    adminState.currentAdminPath = target.url;
                    sendSafe({
                      type: 'ui_action',
                      action: 'navigate',
                      url: target.url,
                      labelUr: target.labelUr,
                      labelEn: target.labelEn,
                      minimizePopup: panelAction === 'minimize',
                    });
                  }
                  sendSafe({
                    type: 'ui_action',
                    action:
                      panelAction === 'maximize'
                        ? 'maximize_panel'
                        : panelAction === 'toggle'
                          ? 'toggle_panel'
                          : 'minimize_panel',
                  });
                  toolResult = {
                    ok: true,
                    panelState: panelAction,
                    currentPath: adminState.currentAdminPath,
                  };
                }

                responses.push({
                  id: call.id,
                  name: call.name,
                  response: toolResult,
                });
              }

              try {
                liveSession?.sendToolResponse({ functionResponses: responses });
              } catch (toolErr) {
                console.error('[AdminLiveWS] sendToolResponse error:', toolErr);
              }
            }
          },
          onerror: (err: any) => {
            console.error('[AdminLiveWS] Gemini Live error:', err);
          },
          onclose: (ev: any) => {
            console.log('[AdminLiveWS] Gemini Live session closed:', ev?.code, ev?.reason || '');
            if (liveSession === session) {
              liveSession = null;
            }
            if (isClosing || clientWs.readyState !== WebSocket.OPEN) return;

            if (upstreamRecoveryAttempts < MAX_UPSTREAM_RECOVERIES) {
              upstreamRecoveryAttempts += 1;
              sendSafe({ type: 'reconnecting', attempt: upstreamRecoveryAttempts });
              setTimeout(() => {
                connectAdminUpstream(true).catch(() => {
                  sendSafe({ type: 'closed' });
                });
              }, 350);
              return;
            }
            sendSafe({ type: 'closed' });
          },
        },
      });

      if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
        try {
          session.close();
        } catch {
          // ignore
        }
        return;
      }

      liveSession = session;
      if (isRecovery) {
        sendSafe({ type: 'reconnected' });
      } else {
        sendSafe({ type: 'ready' });
      }
      while (pendingClientMessages.length > 0 && liveSession) {
        const queued = pendingClientMessages.shift();
        if (queued) handleClientMessage(queued);
      }
    } finally {
      isUpstreamConnecting = false;
    }
  };

  try {
    await connectAdminUpstream(false);
  } catch (err: any) {
    cleanupAdminWs();
    console.error('[AdminLiveWS] Failed connecting to gemini-3.8-live:', err);
    sendSafe({
      type: 'error',
      message:
        err?.message ||
        'Could not connect to Gemini Live (gemini-3.8-live). Please verify your API key in Settings > Secrets.',
    });
    clientWs.close();
  }
});

server.listen(port, hostname, () => {
  console.log(`> Stone Expert server listening on http://${hostname}:${port}`);
});
