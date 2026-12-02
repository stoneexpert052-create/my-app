import fs from 'node:fs';
import path from 'node:path';
import type { Marble, FixingMaterial } from './types';

export interface ServerCatalogStore {
  marbles: Record<string, Partial<Marble> & { id: string }>;
  fixingMaterials: Record<string, Partial<FixingMaterial> & { id: string }>;
  deletedMarbleIds: string[];
  deletedFixingIds: string[];
  updatedAt: string;
}

const STORE_FILE_PATH = path.resolve(process.cwd(), '.stone-expert-catalog.json');

const EMPTY_STORE: ServerCatalogStore = {
  marbles: {},
  fixingMaterials: {},
  deletedMarbleIds: [],
  deletedFixingIds: [],
  updatedAt: '',
};

export function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 2_200_000;
  }
  return false;
}

export function sanitizeImageFields<T extends Record<string, any>>(item: T): T {
  const copy: Record<string, any> = { ...item };
  if ('imageUrl' in copy && !isSafeImageUrl(copy.imageUrl)) {
    delete copy.imageUrl;
  }
  if (Array.isArray(copy.gallery)) {
    copy.gallery = copy.gallery.filter((g: any) => g && isSafeImageUrl(g.url));
  }
  return copy as T;
}

export function readServerCatalogStore(): ServerCatalogStore {
  try {
    if (!fs.existsSync(STORE_FILE_PATH)) {
      return { ...EMPTY_STORE, marbles: {}, fixingMaterials: {}, deletedMarbleIds: [], deletedFixingIds: [] };
    }
    const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      marbles: parsed?.marbles && typeof parsed.marbles === 'object' ? parsed.marbles : {},
      fixingMaterials:
        parsed?.fixingMaterials && typeof parsed.fixingMaterials === 'object' ? parsed.fixingMaterials : {},
      deletedMarbleIds: Array.isArray(parsed?.deletedMarbleIds) ? parsed.deletedMarbleIds : [],
      deletedFixingIds: Array.isArray(parsed?.deletedFixingIds) ? parsed.deletedFixingIds : [],
      updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch (err) {
    console.warn('[ServerCatalogStore] Read failed, returning empty store:', err);
    return { ...EMPTY_STORE, marbles: {}, fixingMaterials: {}, deletedMarbleIds: [], deletedFixingIds: [] };
  }
}

export function writeServerCatalogStore(store: ServerCatalogStore): void {
  try {
    const tmpPath = `${STORE_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store), 'utf8');
    fs.renameSync(tmpPath, STORE_FILE_PATH);
  } catch (err) {
    console.warn('[ServerCatalogStore] Write failed:', err);
  }
}

export function upsertServerMarble(id: string, data: Partial<Marble>): ServerCatalogStore {
  const cleanId = id.trim();
  const store = readServerCatalogStore();
  const existing = store.marbles[cleanId] || { id: cleanId };
  const sanitized = sanitizeImageFields(data);
  store.marbles[cleanId] = {
    ...existing,
    ...sanitized,
    id: cleanId,
    updatedAt: sanitized.updatedAt || new Date().toISOString(),
  };
  store.deletedMarbleIds = store.deletedMarbleIds.filter((d) => d !== cleanId);
  store.updatedAt = new Date().toISOString();
  writeServerCatalogStore(store);
  return store;
}

export function deleteServerMarble(id: string): ServerCatalogStore {
  const cleanId = id.trim();
  const store = readServerCatalogStore();
  delete store.marbles[cleanId];
  if (!store.deletedMarbleIds.includes(cleanId)) {
    store.deletedMarbleIds.push(cleanId);
  }
  store.updatedAt = new Date().toISOString();
  writeServerCatalogStore(store);
  return store;
}

export function upsertServerFixingMaterial(id: string, data: Partial<FixingMaterial>): ServerCatalogStore {
  const cleanId = id.trim();
  const store = readServerCatalogStore();
  const existing = store.fixingMaterials[cleanId] || { id: cleanId };
  const sanitized = sanitizeImageFields(data);
  store.fixingMaterials[cleanId] = {
    ...existing,
    ...sanitized,
    id: cleanId,
    updatedAt: (sanitized as any).updatedAt || new Date().toISOString(),
  };
  store.deletedFixingIds = store.deletedFixingIds.filter((d) => d !== cleanId);
  store.updatedAt = new Date().toISOString();
  writeServerCatalogStore(store);
  return store;
}

export function deleteServerFixingMaterial(id: string): ServerCatalogStore {
  const cleanId = id.trim();
  const store = readServerCatalogStore();
  delete store.fixingMaterials[cleanId];
  if (!store.deletedFixingIds.includes(cleanId)) {
    store.deletedFixingIds.push(cleanId);
  }
  store.updatedAt = new Date().toISOString();
  writeServerCatalogStore(store);
  return store;
}

export function mergeMarblesWithStore(baseList: Marble[], store: ServerCatalogStore): Marble[] {
  const deletedSet = new Set(store.deletedMarbleIds || []);
  const result = baseList
    .filter((m) => !deletedSet.has(m.id))
    .map((m) => {
      const override = store.marbles[m.id];
      if (!override) return m;
      const merged = { ...m, ...override };
      if (!merged.imageUrl || !String(merged.imageUrl).trim()) {
        merged.imageUrl = m.imageUrl;
      }
      return merged;
    });

  const existingIds = new Set(result.map((m) => m.id));
  for (const [id, override] of Object.entries(store.marbles || {})) {
    if (deletedSet.has(id) || existingIds.has(id)) continue;
    if (override && override.name) {
      result.unshift(override as Marble);
    }
  }
  return result;
}

export function mergeFixingsWithStore(baseList: FixingMaterial[], store: ServerCatalogStore): FixingMaterial[] {
  const deletedSet = new Set(store.deletedFixingIds || []);
  const result = baseList
    .filter((f) => !deletedSet.has(f.id))
    .map((f) => {
      const override = store.fixingMaterials[f.id];
      if (!override) return f;
      const merged = { ...f, ...override };
      if (!merged.imageUrl || !String(merged.imageUrl).trim()) {
        merged.imageUrl = f.imageUrl;
      }
      return merged;
    });

  const existingIds = new Set(result.map((f) => f.id));
  for (const [id, override] of Object.entries(store.fixingMaterials || {})) {
    if (deletedSet.has(id) || existingIds.has(id)) continue;
    if (override && override.name) {
      result.unshift(override as FixingMaterial);
    }
  }
  return result;
}
