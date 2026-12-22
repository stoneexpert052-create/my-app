import type { Marble, FixingMaterial, ServiceProvider, Order } from './types';
import initialMarbles from '@/lib/marbles-data.json';
import initialFixingMaterials from '@/lib/fixing-materials-data.json';
import initialServiceProviders from '@/lib/service-providers-data.json';
import initialOrders from '@/lib/orders-data.json';
import businessConfig from '@/lib/config.json';
import costsConfig from '@/lib/costs.json';
import { applyKnownProductPhoto } from '@/lib/product-photos';

const BROKEN_IMAGE_URL = 'https://images.unsplash.com/photo-1502005229762-fc1b2b812ca5';
const VALID_IMAGE_URL = 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a';

// Generic Unsplash stand-in photos that are NOT the product and must never
// be shown as the product photo:
// - photo-1600585154340-be6161a56a0c: a modern house exterior — the seed
//   data used it as the fallback image for dozens of products, so the
//   house flashed on every card while the live catalog was still loading.
// - photo-1502005229762-fc1b2b812ca5: the older broken house photo.
// - photo-1584622650111-993a426fbf0a: the bathroom photo this file used to
//   replace the broken one — also a generic stand-in, not the stone.
// While the live catalog is still loading, cards show the loading spinner
// instead of these; once live data has settled they fall back to the
// "Coming Soon" empty state, never to the stand-in photo.
const SEED_PLACEHOLDER_IMAGE_IDS = [
  '1600585154340-be6161a56a0c',
  '1502005229762-fc1b2b812ca5',
  '1584622650111-993a426fbf0a',
];

export function isSeedPlaceholderImageUrl(url?: string): boolean {
  if (!url) return false;
  return SEED_PLACEHOLDER_IMAGE_IDS.some((id) => url.includes(id));
}

export function cleanMarbleImageUrl(url?: string): string {
  if (url && (url.includes(BROKEN_IMAGE_URL) || url.includes('502005229762-fc1b2b812ca5'))) {
    return url
      .replace(BROKEN_IMAGE_URL, VALID_IMAGE_URL)
      .replace('502005229762-fc1b2b812ca5', '1584622650111-993a426fbf0a');
  }
  return url || '';
}

const BUNDLED_MARBLES: Marble[] = (initialMarbles as Marble[]).map((m) =>
  applyKnownProductPhoto({ ...m, imageUrl: cleanMarbleImageUrl(m.imageUrl) }),
);

const BUNDLED_FIXING_MATERIALS: FixingMaterial[] = initialFixingMaterials as FixingMaterial[];
const BUNDLED_SERVICE_PROVIDERS: ServiceProvider[] = initialServiceProviders as ServiceProvider[];
const BUNDLED_ORDERS: Order[] = (Array.isArray(initialOrders) ? initialOrders : []) as Order[];

/**
 * Pure deterministic snapshot getters (safe for React SSR & initial hydration).
 * Never accesses window or localStorage so Server & Client HTML always match.
 */
export function getBundledMarbles(): Marble[] {
  return BUNDLED_MARBLES;
}

export function getBundledFixingMaterials(): FixingMaterial[] {
  return BUNDLED_FIXING_MATERIALS;
}

export function getBundledServiceProviders(): ServiceProvider[] {
  return BUNDLED_SERVICE_PROVIDERS;
}

export function getBundledBusinessConfig() {
  return businessConfig;
}

export function getBundledCostsConfig() {
  return costsConfig;
}

// Bumped to v9 (Batch 1 fix + 2026-12-07): STONETECH Heavy Duty Grout
// Sealer (Gallon + Quart) added to the bundled fixing-materials seed, so
// public search finds them on the offline fallback — devices must drop
// their stale saved copy once.
export const CATALOG_CACHE_VERSION = 'v9_seed_add_stonetech';

function ensureCatalogCacheVersion(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const current = localStorage.getItem('catalog_cache_version');
    if (current !== CATALOG_CACHE_VERSION) {
      localStorage.removeItem('cached_marbles_data');
      localStorage.removeItem('cached_fixing_materials_data');
      localStorage.setItem('catalog_cache_version', CATALOG_CACHE_VERSION);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Client-only snapshot getters that check versioned localStorage after mount/hydration
 * for instant display of recently synced Firebase products without re-injecting deleted items.
 */
export function getClientInstantMarbles(): Marble[] {
  if (ensureCatalogCacheVersion()) {
    try {
      const cached = localStorage.getItem('cached_marbles_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return parsed.map((m: Marble) =>
            applyKnownProductPhoto({ ...m, imageUrl: cleanMarbleImageUrl(m.imageUrl) }),
          );
        }
      }
    } catch {
      // Ignore invalid localStorage payload
    }
  }
  return BUNDLED_MARBLES;
}

export function getClientInstantFixingMaterials(): FixingMaterial[] {
  if (ensureCatalogCacheVersion()) {
    try {
      const cached = localStorage.getItem('cached_fixing_materials_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return parsed as FixingMaterial[];
        }
      }
    } catch {
      // Ignore invalid localStorage payload
    }
  }
  return BUNDLED_FIXING_MATERIALS;
}

export function getClientInstantServiceProviders(): ServiceProvider[] {
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('cached_service_providers_data');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as ServiceProvider[];
        }
      }
    } catch {
      // Ignore invalid localStorage payload
    }
  }
  return BUNDLED_SERVICE_PROVIDERS;
}

export function getClientInstantOrders(): Order[] {
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('stone_expert_orders_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as Order[];
        }
      }
    } catch {
      // Ignore invalid localStorage payload
    }
  }
  return BUNDLED_ORDERS;
}
