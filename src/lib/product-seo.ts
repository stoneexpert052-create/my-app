/**
 * Server-safe product resolver for per-product SEO metadata.
 *
 * Used ONLY by `generateMetadata` in `src/app/product-detail/[id]/layout.tsx`.
 * Deliberately does NOT import `src/lib/admin-actions.ts` (it starts with
 * 'use client') or any client-only code.
 *
 * Resolution order (mirrors what the product page itself shows):
 *   1. Bundled `marbles-data.json` / `fixing-materials-data.json`
 *      (via the SSR-safe getters in `src/lib/instant-catalog`).
 *   2. A single Firestore document read for products created in the admin
 *      panel (e.g. Baltic Red, Black Granite, Tassus White). The Firestore
 *      document id IS the id used in the product URL, so no slug guessing.
 *   3. null on any miss/error — metadata always falls back to generic
 *      (never break the page).
 */
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, doc, getDoc, type Firestore } from 'firebase/firestore';
import { firebaseConfig } from '@/firebase/config';
import { getBundledMarbles, getBundledFixingMaterials } from '@/lib/instant-catalog';
import { applyKnownProductPhoto } from '@/lib/product-photos';
import type { Marble } from '@/lib/types';

export type SeoProduct = {
  id: string;
  name: string;
  materialType: string;
  category?: string;
  description: string;
  imageUrl: string;
  type: 'stone' | 'fixing';
};

let seoFirestore: Firestore | null = null;

function getSeoFirestore(): Firestore | null {
  try {
    const app: FirebaseApp = getApps().length
      ? getApp()
      : initializeApp(firebaseConfig as Record<string, string>);
    if (!seoFirestore) {
      const dbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
      seoFirestore =
        dbId && dbId !== '(default)' ? getFirestore(app, dbId) : getFirestore(app);
    }
    return seoFirestore;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) =>
      setTimeout(() => reject(new Error('SEO Firestore read timed out')), ms)
    ),
  ]);
}

export async function resolveProductForSeo(id: string): Promise<SeoProduct | null> {
  const cleanId = decodeURIComponent(id || '').trim();
  if (!cleanId) return null;

  // 1. Bundled catalogue (covers all ~134 products + fixing materials).
  const stone = getBundledMarbles().find((m) => m.id === cleanId);
  if (stone) {
    return {
      id: stone.id,
      name: stone.name,
      materialType: stone.materialType || 'Marble',
      category: stone.category,
      description: stone.description || '',
      imageUrl: stone.imageUrl || '',
      type: 'stone',
    };
  }

  const fixing = getBundledFixingMaterials().find((f) => f.id === cleanId);
  if (fixing) {
    return {
      id: fixing.id,
      name: fixing.name,
      materialType: fixing.category || 'Chemical',
      category: fixing.category,
      description: fixing.description || '',
      imageUrl: fixing.imageUrl || '',
      type: 'fixing',
    };
  }

  // 2. Firestore-only products (created in the admin panel).
  try {
    const db = getSeoFirestore();
    if (!db) return null;

    const snap = await withTimeout(getDoc(doc(db, 'marbles', cleanId)), 3000);
    if (snap.exists()) {
      const d = snap.data() as Record<string, unknown>;
      if (!d.isDeleted && typeof d.name === 'string' && d.name) {
        return {
          id: snap.id,
          name: d.name,
          materialType: typeof d.materialType === 'string' ? d.materialType : 'Marble',
          category: typeof d.category === 'string' ? d.category : undefined,
          description: typeof d.description === 'string' ? d.description : '',
          imageUrl: applyKnownProductPhoto({ id: snap.id, name: d.name, imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '', gallery: [] } as Marble).imageUrl,
          type: 'stone',
        };
      }
      return null;
    }

    const fixSnap = await withTimeout(getDoc(doc(db, 'fixing_materials', cleanId)), 3000);
    if (fixSnap.exists()) {
      const d = fixSnap.data() as Record<string, unknown>;
      if (!d.isDeleted && typeof d.name === 'string' && d.name) {
        return {
          id: fixSnap.id,
          name: d.name,
          materialType: typeof d.category === 'string' ? d.category : 'Chemical',
          category: typeof d.category === 'string' ? d.category : undefined,
          description: typeof d.description === 'string' ? d.description : '',
          imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '',
          type: 'fixing',
        };
      }
    }
  } catch {
    // Offline / timeout / permissions — fall back to generic metadata.
    return null;
  }

  return null;
}
