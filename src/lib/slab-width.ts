import type { Marble, MarbleVariant } from '@/lib/types';

/**
 * Slab-width reference for the 6-sutar counter calculators
 * (kitchen, stairs, vanity, window sill).
 *
 * Kitchen, stairs, vanity and window sills use 6-sutar counter material.
 * The standard counter slab is 24 inches wide (depth) by 96 or 120 inches
 * long. A piece whose width/depth is larger than the slab width will NOT
 * come out of the selected material in one piece.
 */

/** Standard 6-sutar counter slab width, inches. */
export const STANDARD_COUNTER_SLAB_WIDTH_IN = 24;

/**
 * Slab width in inches for the selected variant, parsed from its size
 * string — e.g. "Counters (24\" x 96\")" -> 24, "Tiles (12\" x 24\")" -> 12.
 * When the size carries no dimensions ("Slabs", "Standard", ...), the
 * standard 24-inch counter width is used as the reference instead.
 */
export function getSlabWidthInches(variant?: MarbleVariant | null): {
  slabWidthIn: number;
  fromVariant: boolean;
} {
  const size = variant?.size || '';
  const m = size.match(/(\d+(?:\.\d+)?)\s*(?:["\u201d]|in\b|inch)?\s*[x\u00d7]\s*(\d+(?:\.\d+)?)/i);
  if (m) {
    const w = parseFloat(m[1]);
    if (w > 0) return { slabWidthIn: w, fromVariant: true };
  }
  return { slabWidthIn: STANDARD_COUNTER_SLAB_WIDTH_IN, fromVariant: false };
}

/** A marble has a rate when at least one of its variants is priced above zero. */
export function hasPricedVariant(marble?: Marble | null): boolean {
  return !!marble?.variants?.some((v) => (v.price ?? 0) > 0);
}

/** First priced variant of a marble, if any — the rate a selection should use. */
export function getPricedVariant(marble?: Marble | null): MarbleVariant | undefined {
  return marble?.variants?.find((v) => (v.price ?? 0) > 0);
}

/** Format inches without trailing zeros (25, 25.5). */
export function formatInches(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/**
 * A 12x24 4-sutar tile variant — the small tile that can never be used for
 * kitchen tops, stairs, vanities or window sills (it is only 12x24).
 *
 * Identified from the data, never from a product name:
 * - a 12x24 (or 12") size is a tile whatever its thickness, or
 * - a 4-sutar variant of a 12x24 Tiles product (its size may carry no
 *   dimensions, e.g. "Standard").
 * A 24" 6-sutar variant of the same product is a counter-slab piece, not
 * a tile, so it is NOT restricted — the slab-width warning covers it.
 */
export function isTileVariant(
  variant?: MarbleVariant | null,
  materialType?: string,
): boolean {
  const size = (variant?.size || '').trim();
  const thickness = (variant?.thickness || '').trim();
  const is4Sutar = /^\s*4(?!\d)/.test(thickness);
  const m = size.match(
    /(\d+(?:\.\d+)?)\s*(?:["\u201d]|in\b|inch)?\s*[x\u00d7]\s*(\d+(?:\.\d+)?)/i,
  );
  if (m && parseFloat(m[1]) === 12 && parseFloat(m[2]) === 24) return true;
  const lone = size.match(/^\s*(\d+(?:\.\d+)?)\s*(?:["\u201d]|in\b|inch)?\s*$/i);
  if (lone && parseFloat(lone[1]) === 12) return true;
  if (materialType === '12x24 Tiles' && is4Sutar) return true;
  return false;
}
