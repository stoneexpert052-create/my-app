import type { GalleryImage, Marble } from '@/lib/types';

/**
 * Owner-supplied product photos that live in the repo (Sir, 2026-12-22).
 *
 * The live Firestore record for Silver Tervertine has no real photo, and
 * only Sir's admin account can write that collection — so the photo is
 * applied as a display fallback here instead. If Sir later uploads a
 * real photo in admin, that photo wins and this fallback steps aside
 * (only the design-variation gallery entries are merged in).
 *
 * The design variations are crops / flips / rotations of Sir's own
 * uploaded texture photos, labelled as design variations — they show
 * how the same stone's bands can run in different layouts.
 */
type KnownPhoto = {
  imageUrl: string;
  gallery: GalleryImage[];
};

function designGallery(slug: string, label: string, urls: string[]): GalleryImage[] {
  return urls.map((url, i) => ({
    id: `${slug}-design-${i + 1}`,
    url,
    altText: `${label} — design variation ${i + 1}`,
    description: 'Design variation (band layout) of the same stone',
  }));
}

const KNOWN_PHOTOS: Record<string, KnownPhoto> = {
  'silver tervertine': {
    imageUrl: '/api/travertine-image/silver-travertine',
    gallery: designGallery('silver-travertine', 'Silver Travertine', [
      '/api/travertine-image/silver-travertine-design-1',
      '/api/travertine-image/silver-travertine-design-2',
      '/api/travertine-image/silver-travertine-design-3',
    ]),
  },
  'silver travertine': {
    imageUrl: '/api/travertine-image/silver-travertine',
    gallery: designGallery('silver-travertine', 'Silver Travertine', [
      '/api/travertine-image/silver-travertine-design-1',
      '/api/travertine-image/silver-travertine-design-2',
      '/api/travertine-image/silver-travertine-design-3',
    ]),
  },
  'red tervertine': {
    imageUrl: '/api/travertine-image/red-travertine',
    gallery: designGallery('red-travertine', 'Red Travertine', [
      '/api/travertine-image/red-travertine-design-1',
      '/api/travertine-image/red-travertine-design-2',
      '/api/travertine-image/red-travertine-design-3',
    ]),
  },
  'red travertine': {
    imageUrl: '/api/travertine-image/red-travertine',
    gallery: designGallery('red-travertine', 'Red Travertine', [
      '/api/travertine-image/red-travertine-design-1',
      '/api/travertine-image/red-travertine-design-2',
      '/api/travertine-image/red-travertine-design-3',
    ]),
  },
};

const PLACEHOLDER_IMAGE_IDS = [
  '1600585154340-be6161a56a0c',
  '1502005229762-fc1b2b812ca5',
  '1584622650111-993a426fbf0a',
];

function hasRealPhotoUrl(url?: string): boolean {
  const u = (url || '').trim();
  if (!u || u.includes('placehold.co')) return false;
  return !PLACEHOLDER_IMAGE_IDS.some((id) => u.includes(id));
}

function normalizeKey(value?: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Apply the owner-supplied photo/gallery fallback to a marble record. */
export function applyKnownProductPhoto<T extends Marble>(marble: T): T {
  const known =
    KNOWN_PHOTOS[normalizeKey(marble.name)] || KNOWN_PHOTOS[normalizeKey(marble.id)];
  if (!known) return marble;

  const existingGallery = Array.isArray(marble.gallery) ? marble.gallery : [];
  const gallery = [
    ...existingGallery,
    ...known.gallery.filter((g) => !existingGallery.some((e) => e?.url === g.url)),
  ];

  return {
    ...marble,
    imageUrl: hasRealPhotoUrl(marble.imageUrl) ? marble.imageUrl : known.imageUrl,
    gallery,
  };
}
