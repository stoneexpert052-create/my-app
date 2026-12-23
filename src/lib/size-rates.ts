import type { Marble, MarbleVariant } from '@/lib/types';
import { applyKnownProductPhoto } from '@/lib/product-photos';

/**
 * Size-wise rate display (Sir, 2026-12-22): a customer who sees only the
 * biggest size's rate walks away before checking the size. Every priced
 * size must be visible, smallest first: 24" on top, then 36", 48", 52",
 * 56", and gangsaw below all cut sizes.
 */

/** Sort rank for a variant size string. Cut widths rank by inches;
 *  gangsaw/slab always below cut sizes; unknown labels last. */
export function sizeRank(size: string | undefined | null): number {
  const s = (size || '').trim().toLowerCase();
  if (!s) return 9000;
  if (/gangsaw/.test(s)) return 5000;
  if (/slab/.test(s)) return 4000;
  // "12x24 Tile" / '12"x24"' — rank by the larger side's pair as tile.
  const pair = s.match(/(\d+(?:\.\d+)?)\s*(?:["”]|in|inch)?\s*[x×]\s*(\d+(?:\.\d+)?)/);
  if (pair) return Math.min(parseFloat(pair[1]), parseFloat(pair[2]));
  const lone = s.match(/(\d+(?:\.\d+)?)\s*(?:["”]|in\b|inch)/);
  if (lone) return parseFloat(lone[1]);
  if (/counter/.test(s)) return 24; // standard counter slab is 24" wide
  if (/tile/.test(s)) return 12;
  if (/standard/.test(s)) return 3000;
  if (/per piece|piece/.test(s)) return 6000;
  const bare = s.match(/^(\d+(?:\.\d+)?)$/);
  if (bare) return parseFloat(bare[1]);
  return 9000;
}

/** Priced variants sorted smallest size first, gangsaw last.
 *  Same size: cheaper first. Unpriced variants are dropped — a size
 *  with no real rate is never shown with an invented one. */
export function pricedVariantsBySize(
  variants: MarbleVariant[] | undefined | null,
): MarbleVariant[] {
  return (variants || [])
    .filter((v) => typeof v.price === 'number' && v.price > 0)
    .slice()
    .sort((a, b) => {
      const r = sizeRank(a.size) - sizeRank(b.size);
      if (r !== 0) return r;
      return (a.price as number) - (b.price as number);
    });
}

/** All variants (priced or not) in size order, for pickers. */
export function variantsBySize(
  variants: MarbleVariant[] | undefined | null,
): MarbleVariant[] {
  return (variants || []).slice().sort((a, b) => {
    const r = sizeRank(a.size) - sizeRank(b.size);
    if (r !== 0) return r;
    return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER);
  });
}

/**
 * One material split across two live records: Black Galaxy holds only
 * the 48" variant; its 24"/36" variants live on the Indian Galaxy
 * record (Al Majeed sheet line "Indian Galaxy", Sir confirmed the
 * Black Galaxy rate is on that line). Shown separately, the Black
 * Galaxy card advertises only PKR 3,240 and the customer leaves.
 * Display grouping merges the size list; records themselves are
 * admin data and are not renamed or deleted here.
 */
const ALIAS_GROUPS: Array<{ primaryId: string; memberIds: string[] }> = [
  { primaryId: 'galaxy', memberIds: ['galaxy', 'indian-galaxy'] },
];

function mergeVariants(members: Marble[]): MarbleVariant[] {
  const seen = new Set<string>();
  const out: MarbleVariant[] = [];
  for (const m of members) {
    for (const v of m.variants || []) {
      const key = `${(v.size || '').trim().toLowerCase()}|${(v.thickness || '').trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(v);
    }
  }
  return variantsBySize(out);
}

/** Merge alias-group records into the primary record for display.
 *  Other products pass through untouched (duplicates with the same
 *  name but different rates, e.g. Parlino, are NOT merged). */
export function groupCatalogForDisplay(marbles: Marble[]): Marble[] {
  let result = marbles.map((m) => applyKnownProductPhoto(m));
  for (const group of ALIAS_GROUPS) {
    const members = result.filter((m) => group.memberIds.includes(m.id));
    if (members.length < 2) continue;
    const primary = members.find((m) => m.id === group.primaryId) || members[0];
    const others = members.filter((m) => m.id !== primary.id);
    const merged: Marble = {
      ...primary,
      variants: mergeVariants(members),
      // Keep the other record's name searchable ("Indian Galaxy").
      description: [primary.description, ...others.map((m) => m.name)]
        .filter(Boolean)
        .join(' '),
    };
    result = result
      .filter((m) => !group.memberIds.includes(m.id) || m.id === primary.id)
      .map((m) => (m.id === primary.id ? merged : m));
  }
  // Tile (4-sutar 12x24) and counter (6-sutar) cards are separate
  // sections — split any record carrying both (Sir, 2026-12-22).
  return result.flatMap((m) => splitTileAndCounter(m));
}

/** If `id` belongs to an alias group, return the grouped display
 *  record built from the full catalogue; otherwise the record itself. */
export function groupedRecordFor(marbles: Marble[], id: string): Marble | undefined {
  const group = ALIAS_GROUPS.find((g) => g.memberIds.includes(id));
  if (!group) {
    const found = marbles.find((m) => m.id === id);
    return found ? applyKnownProductPhoto(found) : found;
  }
  const members = marbles.filter((m) => group.memberIds.includes(m.id));
  if (members.length === 0) return undefined;
  const primary = members.find((m) => m.id === group.primaryId) || members[0];
  const others = members.filter((m) => m.id !== primary.id);
  return {
    ...primary,
    variants: mergeVariants(members),
    description: [primary.description, ...others.map((m) => m.name)]
      .filter(Boolean)
      .join(' '),
  };
}

/**
 * Tile vs counter separation (Sir, 2026-12-22): 12x24 tiles are
 * 4-sutar and have their OWN section; 24"/36"/48" counter marble and
 * granite are 6-sutar and separate. One live record often carries
 * BOTH (e.g. Badal Grey: 12x24 tile PKR 160 + 24" counter PKR 240),
 * so a single size-wise list mixed the tile rate into the counter
 * card. Display splits such a record into two cards: the tile card
 * (Marble Tiles section, tile variants only) and the counter card
 * (its own section, counter/slab variants only). Records and rates
 * are untouched; this is display grouping only.
 *
 * Sir's sectioning, corrected 2026-12-22: the Marble Tiles row
 * contains ONLY 12x24 / 12x12 tiles of 4-sutar thickness. A 24"
 * marble that happens to be 4-sutar is counter material, NOT a
 * tile — the earlier "any 4-sutar marble" rule filled the tile row
 * with 24" marble (Fish Belly, Venus Gold, Karara White Natural…)
 * and pushed the real tiles behind them, so the row looked gone.
 * Everything else (24"/36"/48" counter, gangsaw, granite) stays
 * outside the tile row and may mix in its normal sections.
 */
const TILE_SECTION_TYPES = /marble|tile/i;
const NEVER_TILE_TYPES = /granite|facade|inlay|vanity|antique|corian/i;

export function isDisplayTileVariant(variant: MarbleVariant, marble: Marble): boolean {
  const type = marble.materialType || '';
  if (NEVER_TILE_TYPES.test(type)) return false;
  const thickness = (variant.thickness || '').trim();
  if (!/^\s*4(?!\d)/.test(thickness)) return false;
  const size = (variant.size || '').trim();
  const pair = size.match(
    /(\d+(?:\.\d+)?)\s*(?:["”]|in\b|inch)?\s*[x×]\s*(\d+(?:\.\d+)?)/i,
  );
  if (!pair) return false;
  const a = parseFloat(pair[1]);
  const b = parseFloat(pair[2]);
  return (a === 12 && (b === 24 || b === 12)) || (a === 24 && b === 12);
}

export function splitTileAndCounter(marble: Marble): Marble[] {
  const variants = marble.variants || [];
  if (variants.length === 0) return [marble];
  const tileVariants = variants.filter((v) => isDisplayTileVariant(v, marble));
  const counterVariants = variants.filter((v) => !isDisplayTileVariant(v, marble));
  const isTileType = /tile/i.test(marble.materialType || '');

  if (tileVariants.length > 0 && counterVariants.length > 0) {
    const counter: Marble = {
      ...marble,
      variants: counterVariants,
      displayGroup: 'counter',
      sourceId: marble.id,
      // A Tiles record's counter piece belongs with counter marble,
      // not in the tile section.
      ...(isTileType
        ? {
            materialType: 'Marble',
            category: marble.origin === 'Imported' ? 'Imported Marble' : 'Local Marble',
          }
        : {}),
    };
    const tile: Marble = {
      ...marble,
      id: `${marble.id}--tile`,
      variants: tileVariants,
      displayGroup: 'tile',
      sourceId: marble.id,
      materialType: '12x24 Tiles',
      category: 'Marble Tiles',
    };
    return [counter, tile];
  }

  // Tile-only marble/granite record (e.g. Sunny White): it belongs in
  // the tile section, not among counter marble. Facade/inlay/vanity
  // keep their own sections even when a size reads 12x24.
  if (
    tileVariants.length > 0 &&
    (isTileType || TILE_SECTION_TYPES.test(marble.materialType || ''))
  ) {
    return [
      {
        ...marble,
        variants: tileVariants,
        displayGroup: 'tile',
        sourceId: marble.id,
        materialType: '12x24 Tiles',
        category: 'Marble Tiles',
      },
    ];
  }

  // Counter-only record filed as Tiles: show it with counter marble.
  if (counterVariants.length > 0 && isTileType) {
    return [
      {
        ...marble,
        variants: counterVariants,
        displayGroup: 'counter',
        sourceId: marble.id,
        materialType: 'Marble',
        category: marble.origin === 'Imported' ? 'Imported Marble' : 'Local Marble',
      },
    ];
  }

  return [marble];
}

/** Keep only one side (tile or counter) of a record, for the product
 *  page opened from that section's card. No group = whole record. */
export function recordForDisplayGroup(
  marble: Marble,
  group: string | null | undefined,
): Marble {
  if (group !== 'tile' && group !== 'counter') return marble;
  const parts = splitTileAndCounter(marble);
  return parts.find((p) => p.displayGroup === group) || marble;
}

/** Generic stand-in photos that are not the product (mirrors
 *  isSeedPlaceholderImageUrl in instant-catalog; kept here so ordering
 *  code does not pull the bundled catalogue into every bundle). */
const PLACEHOLDER_IMAGE_IDS = [
  '1600585154340-be6161a56a0c',
  '1502005229762-fc1b2b812ca5',
  '1584622650111-993a426fbf0a',
];

/** True when the product has a real photo to show a customer. */
export function hasRealPhoto(marble: { imageUrl?: string } | null | undefined): boolean {
  const url = (marble?.imageUrl || '').trim();
  if (!url || url.includes('placehold.co')) return false;
  return !PLACEHOLDER_IMAGE_IDS.some((id) => url.includes(id));
}

/**
 * Photo products first, no-photo (Coming Soon) products at the very
 * end (Sir, 2026-12-22) — opening the app must not show empty cards
 * first. Stable: order inside each group is preserved, so an existing
 * sort (price/name/category) stays as the secondary order.
 */
export function photoFirst<T extends { imageUrl?: string }>(items: T[]): T[] {
  const withPhoto: T[] = [];
  const withoutPhoto: T[] = [];
  for (const item of items) {
    (hasRealPhoto(item) ? withPhoto : withoutPhoto).push(item);
  }
  return [...withPhoto, ...withoutPhoto];
}

/**
 * Size filter (Sir, 2026-12-23): customers search by the size they
 * need — 12" tile, 24"/36"/48" counter (lengths roughly 90-120",
 * 48" up to ~130"), or a gangsaw sheet (various sizes, e.g. 72x108).
 * Clicking a size shows every related material, local and imported
 * together (origin is on each card). Membership comes from the
 * variant size data only; the Marble Tiles section rule above is
 * unchanged — a 24" marble, even 4-sutar, is counter, never tile.
 */
export type SizeFilterId =
  | 'all'
  | 'tile12'
  | 'counter24'
  | 'counter36'
  | 'counter48'
  | 'gangsaw';

export const SIZE_FILTERS: Array<{
  id: SizeFilterId;
  labelEn: string;
  labelUr: string;
  hintEn: string;
  hintUr: string;
}> = [
  { id: 'all', labelEn: 'All Sizes', labelUr: 'تمام سائز', hintEn: 'Local + Imported', hintUr: 'لوکل + امپورٹڈ' },
  { id: 'tile12', labelEn: 'Tile 12"', labelUr: 'ٹائل 12 انچ', hintEn: '12x24 / 12x12 · 4-Sutar', hintUr: '12x24 / 12x12 · 4 سوتار' },
  { id: 'counter24', labelEn: 'Counter 24"', labelUr: 'کاؤنٹر 24 انچ', hintEn: 'Length 90-120"', hintUr: 'لمبائی 90-120 انچ' },
  { id: 'counter36', labelEn: 'Counter 36"', labelUr: 'کاؤنٹر 36 انچ', hintEn: 'Length 90-120"', hintUr: 'لمبائی 90-120 انچ' },
  { id: 'counter48', labelEn: 'Counter 48"', labelUr: 'کاؤنٹر 48 انچ', hintEn: 'Length 90-130"', hintUr: 'لمبائی 90-130 انچ' },
  { id: 'gangsaw', labelEn: 'Gangsaw Sheet', labelUr: 'گینگ سا شیٹ', hintEn: 'Various sizes e.g. 72x108"', hintUr: 'مختلف سائز، مثلاً 72x108' },
];

export function isSizeFilterId(value: string | null | undefined): value is SizeFilterId {
  return SIZE_FILTERS.some((f) => f.id === value);
}

function variantMatchesSizeFilter(
  variant: MarbleVariant,
  marble: Marble,
  filter: SizeFilterId,
): boolean {
  if (filter === 'all') return true;
  const size = (variant.size || '').trim().toLowerCase();
  if (!size) return false;
  const pair = size.match(/(\d+(?:\.\d+)?)\s*(?:["”]|in\b|inch)?\s*[x×]\s*(\d+(?:\.\d+)?)/);
  const lone = size.match(/^(\d+(?:\.\d+)?)\s*(?:["”]|in\b|inch|-inch)/);

  switch (filter) {
    case 'tile12': {
      // Strict tile rule first (12x24/12x12, 4-sutar); Sir also named
      // 12x30 / 12x48 tiles, so any 12"-wide 4-sutar marble tile
      // pair counts here — but a lone 24" never does.
      if (isDisplayTileVariant(variant, marble)) return true;
      if (!pair) return false;
      const a = parseFloat(pair[1]);
      const b = parseFloat(pair[2]);
      const thickness = (variant.thickness || '').trim();
      return (
        Math.min(a, b) === 12 &&
        /^\s*4(?!\d)/.test(thickness) &&
        !NEVER_TILE_TYPES.test(marble.materialType || '')
      );
    }
    case 'counter24':
      if (pair) return false;
      if (lone) return parseFloat(lone[1]) === 24;
      return /^counters?$/.test(size); // standard counter = 24" wide
    case 'counter36':
      if (pair) return false;
      if (lone) return parseFloat(lone[1]) === 36;
      return /36/.test(size) && /counter/.test(size);
    case 'counter48':
      if (pair) return false;
      return !!lone && parseFloat(lone[1]) === 48;
    case 'gangsaw':
      return /gangsaw|slabs?\b/.test(size);
  }
}

/** True when any variant of the (display) record is the chosen size. */
export function matchesSizeFilter(marble: Marble, filter: SizeFilterId): boolean {
  if (filter === 'all') return true;
  return (marble.variants || []).some((v) => variantMatchesSizeFilter(v, marble, filter));
}
