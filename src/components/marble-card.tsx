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
import { LoadingSpinner } from '@/components/loading-spinner';
import React, { useState, useEffect } from 'react';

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
  const [imgLoading, setImgLoading] = useState(true);
  const [imgError, setImgError] = useState(false);
  useEffect(() => {
    setImgLoading(true);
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

  return (
    <>
      <Card className="group flex h-full w-full flex-col overflow-hidden border border-border/80 bg-card transition-all duration-300 ease-in-out hover:shadow-2xl hover:-translate-y-1.5 hover:border-primary/30">
        
        {/* Material Image or Coming Soon Visual */}
        <Link 
          href={`/product-detail/${marble.id}`}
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
                onLoad={() => setImgLoading(false)}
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
              
              if (minPrice) {
                const discountedMinPrice = isSale
                  ? (marble.discountType === 'fixed' ? Math.max(1, minPrice - discountVal) : Math.round(minPrice * (1 - discountVal / 100)))
                  : minPrice;

                if (isSale) {
                  return (
                    <div className="flex items-center justify-between py-2 px-3.5 rounded-xl border border-red-500/30 bg-red-500/10 dark:bg-red-950/30">
                      <div className="flex flex-col">
                        <span className="text-[10px] text-red-600 dark:text-red-400 font-extrabold uppercase tracking-wider flex items-center gap-1">
                          <Flame className="h-3 w-3 fill-red-500 text-red-500" /> Sale Price
                        </span>
                        {minVariantLabel && (
                          <span className="text-[10px] text-muted-foreground font-bold">{minVariantLabel}</span>
                        )}
                        <span className="text-[10px] text-muted-foreground line-through font-semibold">
                          PKR {minPrice.toLocaleString()}
                        </span>
                      </div>
                      <span className="font-black text-red-600 dark:text-red-400 text-sm sm:text-base whitespace-nowrap">
                        PKR {discountedMinPrice.toLocaleString()}
                        {!isPerPiece ? ' / sqft' : ' / pc'}
                      </span>
                    </div>
                  );
                }

                return (
                  <div className="flex items-center justify-between py-2 px-3.5 rounded-xl border border-primary/10 bg-primary/5">
                    <span className="text-[11px] text-muted-foreground font-bold uppercase tracking-wider">Starting Price{minVariantLabel ? ` · ${minVariantLabel}` : ''}</span>
                    <span className="font-extrabold text-primary text-sm whitespace-nowrap">
                      PKR {minPrice.toLocaleString()}
                      {!isPerPiece ? ' / sqft' : ' / pc'}
                    </span>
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
          {onDesignClick ? (
            <Button 
              className="w-full font-bold text-sm h-11 group-hover:bg-primary group-hover:text-primary-foreground transition-all flex items-center justify-center cursor-pointer rounded-xl"
              onClick={() => onDesignClick(marble.id)}
            >
              {isPerPiece ? <ShoppingCart className="mr-2 h-4 w-4" /> : <Calculator className="mr-2 h-4 w-4" />}
              {isPerPiece ? 'Add to Quotation' : 'Design & Calculate'}
            </Button>
          ) : (
            <Button asChild className="w-full font-bold text-sm h-11 group-hover:bg-primary group-hover:text-primary-foreground transition-all rounded-xl">
              <Link href={`/product-detail/${marble.id}#product-calculators`} prefetch={false} className="flex items-center justify-center">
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
