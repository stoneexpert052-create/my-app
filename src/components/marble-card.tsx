'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { Marble } from '@/lib/types';
import { Calculator, Gem, Truck, Globe, ShoppingCart, Flame, Maximize2, Clock, ImageOff } from 'lucide-react';
import { Badge } from './ui/badge';
import { formatSaleBadgeText } from '@/lib/utils';
import { useFullscreenImage, buildProductGallery } from '@/context/fullscreen-image-context';
import { getSeoImageUrl, getSeoImageAlt } from '@/lib/seo';
import { isSeedPlaceholderImageUrl } from '@/lib/instant-catalog';
import { LoadingSpinner, isImageAlreadyLoaded, markImageLoaded } from '@/components/loading-spinner';
import { pricedVariantsBySize } from '@/lib/size-rates';
import React, { useState, useEffect } from 'react';

// --- Shared product search / link helpers (audit defects 3, 4, 5, 6) ---
// Kept here (imported by home + products pages) so the same matching rules
// run everywhere instead of three different substring checks drifting apart.

/** Live Firestore document ids keep their (misspelled) spelling — the
 *  record itself is admin data and must not be renamed from code. These
 *  aliases let the correctly-spelled public link resolve to the real record.
 *  e.g. /product-detail/red-ruby-new opens the Red Ruby New record whose
 *  document id is still `red-rubby-new`. A true 301 needs the doc renamed
 *  in Firestore (admin), which code cannot do. */
export const PRODUCT_ID_ALIASES: Record<string, string> = {
  'red-ruby-new': 'red-rubby-new',
  'indian-red-ruby': 'red-rubby-new',
};

export function resolveProductId(id: string | undefined | null): string {
  const raw = (id || '').trim();
  return PRODUCT_ID_ALIASES[raw.toLowerCase()] || raw;
}

/** Canonical public link for a product: correctly-spelled alias when one
 *  exists, otherwise the record id itself. */
export function getProductDetailHref(id: string): string {
  const alias = Object.keys(PRODUCT_ID_ALIASES).find(
    (key) => PRODUCT_ID_ALIASES[key] === id
  );
  return `/product-detail/${alias || id}`;
}

/** Normalise a search string so common misspellings still find the stone:
 *  "Ziarat White" must find "Ziarat Whait", "red ruby" must find the
 *  record spelled "red-rubby-new". */
export function normalizeSearchText(value: string | undefined | null): string {
  return (value || '')
    .toLowerCase()
    .replace(/whait/g, 'white')
    .replace(/rubby/g, 'ruby')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extra names a query may mean. Key and values are matched after
 *  normalisation. "Indian Red Ruby" is the stone sold as "Red Ruby New"
 *  (36" granite, app rate 1,725) — there is no separate live record. */
const SEARCH_ALIASES: Record<string, string[]> = {
  'indian red ruby': ['red ruby new', 'red-rubby-new'],
  'red ruby': ['red ruby new'],
};

/** True when any of the given texts matches the query, after normalising
 *  both sides and expanding known aliases. */
export function matchesProductSearch(
  haystacks: Array<string | undefined | null>,
  query: string | undefined | null
): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const hay = haystacks.map((h) => normalizeSearchText(h)).join(' | ');
  if (hay.includes(q)) return true;
  const aliases = SEARCH_ALIASES[q] || [];
  return aliases.some((a) => hay.includes(normalizeSearchText(a)));
}

/** A description that is really a supplier-portal stub ("Quick portal
 *  submission by …", written by the portal at submit time) is not a
 *  description at all — display code must treat it as missing. */
export function isPlaceholderDescription(description: string | undefined | null): boolean {
  const text = (description || '').trim();
  return text === '' || /quick portal submission/i.test(text);
}

/** One-line size label for a variant, e.g. "Counter 2CM" / "Gangsaw 2 CM".
 *  Sir's rule: a price is never shown bare — its size travels with it. */
export function formatVariantLabel(variant: { size?: string; thickness?: string } | null | undefined): string {
  if (!variant) return '';
  return `${(variant.size || '').split('(')[0].trim()}${variant.thickness ? ` ${variant.thickness}` : ''}`.trim();
}

/** First priced variant in size order (24" before 36/48/52, gangsaw
 *  last) — the top rate on the card, so the card and the calculator's
 *  default rate agree (Sir, 2026-12-22: smallest size first). */
export function cheapestPricedVariant(marble: Marble) {
  return pricedVariantsBySize(marble.variants)[0] || null;
}

export function hasPricedVariant(marble: Marble): boolean {
  return cheapestPricedVariant(marble) !== null;
}

/** Proper description built from the product's own data, used when the
 *  stored description is empty or a portal stub (audit defect 6). Never
 *  invents a rate: every price shown comes from the product's variants. */
export function buildProductDescription(marble: Marble): string {
  const type = marble.materialType || 'stone';
  const origin = marble.origin === 'Imported' ? 'imported' : 'local';
  const priced = (marble.variants || []).filter(
    (v) => typeof v.price === 'number' && v.price > 0
  );
  const unit = ['Vanity', 'Inlay', 'Antique'].includes(marble.materialType) ? 'pc' : 'sqft';
  const formats =
    priced.length > 0
      ? ` Available in ${priced
          .map(
            (v) =>
              `${formatVariantLabel(v) || 'Standard'} at PKR ${v.price.toLocaleString()}/${unit}`
          )
          .join('; ')}.`
      : ' Rates are being updated — please ask on WhatsApp for the live rate.';
  const uses = marble.uses ? ` Best for ${marble.uses}.` : '';
  return `${marble.name} — ${origin} ${type} from Stone Expert, Islamabad.${formats}${uses}`;
}

export function getDisplayDescription(marble: Marble): string {
  return isPlaceholderDescription(marble.description)
    ? buildProductDescription(marble)
    : (marble.description as string);
}

interface MarbleCardProps {
  marble: Marble;
  onImageClick?: (marble: Marble) => void;
  onDesignClick?: (id: string) => void;
  itemNumber?: number;
  /**
   * True once the first live catalog load has settled. While it is false
   * the card may still be showing the bundled seed copy, whose picture for
   * many products is a generic house photo — show the loading spinner
   * instead of that photo until the real picture arrives.
   */
  catalogReady?: boolean;
}

export const MarbleCard = React.memo(function MarbleCard({ marble, onImageClick, onDesignClick, itemNumber, catalogReady = true }: MarbleCardProps) {
  const { openGallery } = useFullscreenImage();
  const OriginIcon = marble.origin === 'Local' ? Truck : Globe;
  const isPerPiece = ['Vanity', 'Inlay', 'Antique'].includes(marble.materialType);

  // The bundled seed copy uses a generic house photo for many products.
  // It is NOT the product photo: while the live catalog is still loading,
  // show the spinner instead of it; once live data has settled, treat it
  // as "no real photo" (Coming Soon) so the house photo never appears.
  const isPlaceholderImage = isSeedPlaceholderImageUrl(marble.imageUrl);
  const hasRealImage = Boolean(
    marble.imageUrl &&
    marble.imageUrl.trim() !== '' &&
    !marble.imageUrl.includes('placehold.co') &&
    !isPlaceholderImage
  );
  const imageUrl = hasRealImage
    ? getSeoImageUrl(marble.imageUrl, marble.name, { productId: marble.id })
    : '';
  const imageAlt = getSeoImageAlt(marble.name, marble.materialType);

  // While the picture is still downloading, show a round spinner + a short
  // line instead of a stuck building/house photo, so the customer knows
  // the picture is still loading. On failure show a plain empty state.
  // An image that already loaded once this session (hero, another card)
  // never shows the spinner again — it is cached, not loading.
  const [imgLoading, setImgLoading] = useState(() => !isImageAlreadyLoaded(imageUrl));
  const [imgError, setImgError] = useState(false);
  useEffect(() => {
    setImgLoading(!isImageAlreadyLoaded(imageUrl));
    setImgError(false);
  }, [imageUrl]);

  const prices = marble.variants?.map(v => v.price).filter((p): p is number => typeof p === 'number' && p > 0) || [];
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  // The cheapest variant — its size belongs next to the price, because one
  // stone has several prices, one per size (e.g. Counter 950, Gangsaw 1800).
  const minVariant = marble.variants?.filter(v => typeof v.price === 'number' && v.price > 0)
    .sort((a, b) => a.price - b.price)[0] || null;
  const minVariantLabel = minVariant
    ? `${(minVariant.size || '').split('(')[0].trim()}${minVariant.thickness ? ` ${minVariant.thickness}` : ''}`.trim()
    : '';
  const isComingSoonCard = !hasRealImage && !minPrice;
  // A stone with no priced variant (price 0 / Coming Soon) must never
  // enter an order: its card offers no calculator or quotation button,
  // only a disabled Coming Soon button (audit defect 21).
  const isBuyable = minPrice !== null && !marble.isComingSoon;
  // Split tile/counter cards link to the same record, opened on their
  // own side only (Sir, 2026-12-22: sections must not mix).
  const detailHref =
    getProductDetailHref(marble.sourceId || marble.id) +
    (marble.displayGroup ? `?group=${marble.displayGroup}` : '');

  return (
    <>
      <Card className="group flex h-full w-full flex-col overflow-hidden border border-border/80 bg-card transition-all duration-300 ease-in-out hover:shadow-2xl hover:-translate-y-1.5 hover:border-primary/30">
        
        {/* Material Image or Coming Soon Visual */}
        <Link 
          href={detailHref}
          prefetch={false}
          className="aspect-square w-full overflow-hidden relative block bg-slate-950"
        >
          {isPlaceholderImage && !catalogReady ? (
            <div className="h-full w-full flex items-center justify-center bg-slate-950">
              <LoadingSpinner size="md" label="تصویر لوڈ ہو رہی ہے…" labelClassName="text-white/85" />
            </div>
          ) : hasRealImage && !imgError ? (
            <>
              <Image
                src={imageUrl}
                alt={imageAlt}
                width={600}
                height={600}
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                loading="lazy"
                decoding="async"
                data-ai-hint={marble.imageHint}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
                unoptimized={imageUrl.startsWith('data:') || imageUrl.startsWith('/api/stone-image/')}
                onLoad={() => {
                  markImageLoaded(imageUrl);
                  setImgLoading(false);
                }}
                onError={() => {
                  setImgLoading(false);
                  setImgError(true);
                }}
              />
              {imgLoading && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 pointer-events-none">
                  <LoadingSpinner size="md" label="تصویر لوڈ ہو رہی ہے…" labelClassName="text-white/85" />
                </div>
              )}
            </>
          ) : imgError ? (
            <div className="h-full w-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-slate-950">
              <ImageOff className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-bold text-white/85">تصویر نہیں کھلی</p>
              <p className="text-xs text-muted-foreground" dir="rtl">انٹرنیٹ چیک کر کے دوبارہ کھولیں</p>
            </div>
          ) : (
            <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-900 via-zinc-900 to-slate-950 relative">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(245,158,11,0.16),transparent_65%)]" />
              <div className="relative z-10 flex flex-col items-center gap-2.5">
                <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shadow-lg">
                  <Clock className="h-7 w-7 text-amber-400" />
                </div>
                <div className="space-y-1">
                  <p className="text-base sm:text-lg font-black tracking-wider uppercase text-amber-300">
                    Coming Soon
                  </p>
                  <p className="text-sm font-bold text-amber-100/90" dir="rtl">
                    کمنگ سون
                  </p>
                </div>
                <span className="text-[10px] font-semibold tracking-wider uppercase text-slate-400">
                  Photo &amp; Rate Updating Soon
                </span>
              </div>
            </div>
          )}
          
          {/* Top-Left Category Overlay Badge */}
          <div className="absolute top-3 left-3 z-10 pointer-events-none">
            <Badge className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wide uppercase py-1 px-2.5 bg-black/75 text-white border border-white/10 rounded-full shadow-md">
              <Gem className="h-3 w-3 text-primary" />
              <span>{marble.materialType === '12x24 Tiles' ? 'Marble Tiles' : marble.materialType}</span>
            </Badge>
          </div>

          {/* Top-Right Origin Overlay Badge */}
          <div className="absolute top-3 right-3 z-10 pointer-events-none">
            <Badge className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wide uppercase py-1 px-2.5 bg-black/75 text-white border border-white/10 rounded-full shadow-md">
              <OriginIcon className="h-3 w-3 text-primary" />
              <span>{marble.origin}</span>
            </Badge>
          </div>

          {/* Sale & Discount Overlay Badge */}
          {minPrice && (marble.onSale || (typeof marble.discount === 'number' && marble.discount > 0)) && (
            <div className="absolute top-10 left-3 z-10 pointer-events-none">
              <Badge className="flex items-center gap-1 text-[10px] font-black tracking-wider uppercase py-1 px-2.5 bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 text-white border border-white/20 rounded-full shadow-lg">
                <Flame className="h-3 w-3 fill-amber-300 text-amber-200" />
                <span>
                  {formatSaleBadgeText({
                    discount: marble.discount,
                    discountType: marble.discountType,
                    saleBadgeText: marble.saleBadgeText,
                    isUrdu: false
                  })}
                </span>
              </Badge>
            </div>
          )}

          {/* Gradient Overlay and Product Name at the Bottom */}
          <div className="absolute bottom-0 left-0 w-full p-4 pt-12 pb-4 bg-gradient-to-t from-black/95 via-black/55 to-transparent flex flex-col gap-1 z-10">
            <h3 className="font-headline text-lg sm:text-xl font-black text-white leading-tight tracking-tight drop-shadow-md group-hover:text-primary transition-colors duration-300">
              {marble.name}
            </h3>
            <span className="text-[10px] text-primary font-bold uppercase tracking-widest opacity-90 group-hover:opacity-100 transition-opacity">
              {isComingSoonCard ? 'Coming Soon • کمنگ سون' : 'Click to View Details'}
            </span>
          </div>

          {/* Quick Fullscreen Gallery Lightbox Button (only when real image exists and loaded) */}
          {hasRealImage && !imgError && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openGallery(buildProductGallery(imageUrl, marble.name, marble.gallery), 0);
              }}
              title={`View ${marble.name} full-size gallery`}
              aria-label={`View ${marble.name} full-size gallery`}
              className="absolute bottom-3.5 right-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-lg bg-black/75 text-white border border-white/15 shadow-md transition-colors hover:bg-primary hover:text-primary-foreground cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Subtle Hover Overlay */}
          <div className="absolute inset-0 bg-black/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
        </Link>

        {/* Compact pricing below the larger image */}
        <CardContent className="flex-grow p-4 pt-4 flex flex-col justify-end">
          <div className="space-y-3">
            {(() => {
              const isSale = !!(marble.onSale || (typeof marble.discount === 'number' && marble.discount > 0));
              const discountVal = typeof marble.discount === 'number' ? marble.discount : 0;
              const applySale = (price: number) => isSale
                ? (marble.discountType === 'fixed' ? Math.max(1, price - discountVal) : Math.round(price * (1 - discountVal / 100)))
                : price;
              // Sir (2026-12-22): show EVERY size rate, 24" on top, then
              // 36/48/52/56, gangsaw below — a card showing only the
              // biggest size's rate sends the customer away.
              const sizeRates = pricedVariantsBySize(marble.variants);
              if (sizeRates.length > 0) {
                return (
                  <div className={`rounded-xl border px-3.5 py-2 ${isSale ? 'border-red-500/30 bg-red-500/10 dark:bg-red-950/30' : 'border-primary/10 bg-primary/5'}`}>
                    <div className="flex items-center justify-between pb-1">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                        {marble.displayGroup === 'tile'
                          ? 'Tile 12×24 — 4-Sutar Rates'
                          : marble.displayGroup === 'counter'
                            ? 'Counter / Slab — 6-Sutar Rates'
                            : isSale ? 'Sale — Size-wise Rates' : 'Size-wise Rates'}
                      </span>
                      <span className="text-[10px] font-bold text-muted-foreground" dir="rtl">
                        {marble.displayGroup === 'tile'
                          ? 'ٹائل 4 سوتار ریٹ'
                          : marble.displayGroup === 'counter'
                            ? 'کاؤنٹر 6 سوتار ریٹ'
                            : 'سائز کے حساب سے ریٹ'}
                      </span>
                    </div>
                    <ul className="divide-y divide-border/50">
                      {sizeRates.map((v, i) => (
                        <li key={v.id || i} className="flex items-center justify-between py-1">
                          <span className="text-[11px] font-bold text-muted-foreground">
                            {formatVariantLabel(v) || 'Standard'}
                          </span>
                          <span className={`whitespace-nowrap text-sm font-extrabold ${isSale ? 'text-red-600 dark:text-red-400' : 'text-primary'}`}>
                            {isSale && (
                              <span className="mr-1.5 text-[10px] font-semibold text-muted-foreground line-through">
                                PKR {(v.price as number).toLocaleString()}
                              </span>
                            )}
                            PKR {applySale(v.price as number).toLocaleString()}
                            {!isPerPiece ? ' / sqft' : ' / pc'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              }
              return (
                <div className="flex items-center justify-between py-2 px-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10">
                  <span className="text-[11px] text-amber-700 dark:text-amber-300 font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Coming Soon
                  </span>
                  <span className="text-xs font-extrabold text-amber-800 dark:text-amber-200" dir="rtl">
                    کمنگ سون
                  </span>
                </div>
              );
            })()}
          </div>
        </CardContent>

        <CardFooter className="p-4 pt-0">
          {!isBuyable ? (
            <Button
              disabled
              className="w-full font-bold text-sm h-11 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 hover:bg-amber-500/15"
            >
              <Clock className="mr-2 h-4 w-4" />
              Coming Soon • کمنگ سون
            </Button>
          ) : onDesignClick ? (
            <Button 
              className="w-full font-bold text-sm h-11 group-hover:bg-primary group-hover:text-primary-foreground transition-all flex items-center justify-center cursor-pointer rounded-xl"
              onClick={() => onDesignClick(marble.id)}
            >
              {isPerPiece ? <ShoppingCart className="mr-2 h-4 w-4" /> : <Calculator className="mr-2 h-4 w-4" />}
              {isPerPiece ? 'Add to Quotation' : 'Design & Calculate'}
            </Button>
          ) : (
            <Button asChild className="w-full font-bold text-sm h-11 group-hover:bg-primary group-hover:text-primary-foreground transition-all rounded-xl">
              <Link href={`${detailHref}#product-calculators`} prefetch={false} className="flex items-center justify-center">
                {isPerPiece ? <ShoppingCart className="mr-2 h-4 w-4" /> : <Calculator className="mr-2 h-4 w-4" />}
                {isPerPiece ? 'Add to Quotation' : 'Details & Calculators'}
              </Link>
            </Button>
          )}
        </CardFooter>
      </Card>
    </>
  );
});
