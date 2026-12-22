'use client';

export const dynamic = "force-dynamic";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Header } from '@/components/header';
import { useLanguage } from '@/context/language-context';
import {
  getMarbles,
  getFixingMaterials,
} from '@/lib/admin-actions';
import {
  getBundledMarbles,
  getBundledFixingMaterials,
  getClientInstantMarbles,
  getClientInstantFixingMaterials,
  isSeedPlaceholderImageUrl,
} from '@/lib/instant-catalog';
import type { Marble, MarbleVariant, FixingMaterial } from '@/lib/types';
import { ProductCalculatorStudio } from '@/components/product-calculator-studio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import Image from 'next/image';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Gem, 
  Globe, 
  Truck, 
  Tag, 
  Calculator, 
  ShoppingCart, 
  FileText, 
  Maximize2, 
  CheckCircle, 
  Activity, 
  Layers, 
  Ruler,
  Flame,
  Clock,
  ImageOff
} from 'lucide-react';
import { formatSaleBadgeText } from '@/lib/utils';
import { useFullscreenImage, buildProductGallery } from '@/context/fullscreen-image-context';
import { getSeoImageUrl, getSeoImageAlt, SITE_URL } from '@/lib/seo';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingSpinner, isImageAlreadyLoaded, markImageLoaded } from '@/components/loading-spinner';
import {
  resolveProductId,
  cheapestPricedVariant,
  hasPricedVariant,
  getDisplayDescription,
} from '@/components/marble-card';
import { groupedRecordFor, recordForDisplayGroup, variantsBySize } from '@/lib/size-rates';

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { language } = useLanguage();
  const { openGallery } = useFullscreenImage();
  const id = params?.id as string;
  // Correctly-spelled links (e.g. /product-detail/red-ruby-new) resolve to
  // the live record, whose document id is still the misspelled
  // `red-rubby-new` — the record itself is admin data, not renamed here.
  const resolvedId = resolveProductId(id);

  const initialMatch = useMemo(() => {
    if (!resolvedId) return null;
    const stone = groupedRecordFor(getBundledMarbles(), resolvedId);
    if (stone) return { item: stone as Marble | FixingMaterial, type: 'stone' as const };
    const fixing = getBundledFixingMaterials().find(f => f.id === resolvedId);
    if (fixing) return { item: fixing as Marble | FixingMaterial, type: 'fixing' as const };
    return null;
  }, [resolvedId]);

  const [requestedCalc, setRequestedCalc] = useState<string>('simple');
  const [requestedLightbox, setRequestedLightbox] = useState<boolean>(false);
  const lightboxTriggeredRef = useRef<boolean>(false);
  const [item, setItem] = useState<Marble | FixingMaterial | null>(() => initialMatch?.item || null);
  const [itemType, setItemType] = useState<'stone' | 'fixing' | null>(() => initialMatch?.type || null);
  const [isLoading, setIsLoading] = useState(() => !initialMatch);
  // liveReady: true once the first live Firestore load has settled. Until
  // then the page shows the bundled seed copy, whose picture for many
  // products is a generic house photo — the gallery shows the loading
  // spinner instead of that photo until the real picture arrives.
  const [liveReady, setLiveReady] = useState(false);
  const [activeImage, setActiveImage] = useState<string>(() => initialMatch?.item?.imageUrl || '');
  // Default variant = the cheapest priced one — the same variant the card
  // advertises as "Starting Price", so the card price and the calculator's
  // default rate agree (audit defect 4: Ziarat card 1,200 Counter vs
  // calculator defaulting to 1,800 Gangsaw, the first variant in the list).
  const [selectedVariant, setSelectedVariant] = useState<MarbleVariant | null>(() =>
    initialMatch?.type === 'stone'
      ? cheapestPricedVariant(initialMatch.item as Marble) ||
        (initialMatch.item as Marble).variants?.[0] ||
        null
      : null
  );

  // Main picture loading state: while the picture downloads, show a round
  // spinner + "تصویر لوڈ ہو رہی ہے…" instead of a stuck building/house
  // photo. On failure show a plain empty state, never the house photo.
  // A picture that already loaded once this session never shows the
  // spinner again, and an 8s safety timer clears it so it can never stick
  // on loading forever (audit defect 7).
  const [mainImgLoading, setMainImgLoading] = useState(
    () => !isImageAlreadyLoaded(initialMatch?.item?.imageUrl)
  );
  const [mainImgError, setMainImgError] = useState(false);
  const [thumbLoaded, setThumbLoaded] = useState<Record<number, boolean>>({});
  useEffect(() => {
    setMainImgLoading(!isImageAlreadyLoaded(item?.imageUrl) && !isImageAlreadyLoaded(activeImage));
    setMainImgError(false);
    setThumbLoaded({});
    const timer = setTimeout(() => setMainImgLoading(false), 8000);
    return () => clearTimeout(timer);
  }, [item?.imageUrl, activeImage]);

  // Tile (4-sutar) vs counter (6-sutar) side this page was opened from
  // (Sir, 2026-12-22): show only that side's variants, never mixed.
  const displayGroupRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const group = sp.get('group');
      if (group === 'tile' || group === 'counter') {
        displayGroupRef.current = group;
        setItem((prev) =>
          prev && 'variants' in prev
            ? recordForDisplayGroup(prev as Marble, group)
            : prev
        );
        setSelectedVariant((prev) => {
          const stone =
            initialMatch?.type === 'stone'
              ? recordForDisplayGroup(initialMatch.item as Marble, group)
              : null;
          return (
            (prev ? stone?.variants.find((v) => v.id === prev.id) : null) ||
            (stone ? cheapestPricedVariant(stone) : null) ||
            prev
          );
        });
      }
      const calcParam = sp.get('calc');
      if (calcParam) setRequestedCalc(calcParam);
      if (sp.get('lightbox') === '1') {
        setRequestedLightbox(true);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    lightboxTriggeredRef.current = false;

    const applyFound = (marbles: Marble[], fixingMaterials: FixingMaterial[]) => {
      if (!active) return false;
      const grouped = groupedRecordFor(marbles, resolvedId);
      const foundMarble = grouped
        ? recordForDisplayGroup(grouped, displayGroupRef.current)
        : undefined;
      if (foundMarble) {
        setItem(foundMarble);
        setItemType('stone');
        setActiveImage(prev => prev || foundMarble.imageUrl);
        if (foundMarble.variants && foundMarble.variants.length > 0) {
          // Re-resolve the selected variant against the FRESH variants on
          // every refresh: the seed copy and the live copy carry different
          // prices (and sometimes different ids), so a stale variant kept
          // the calculator on the old price (Ziarat: 1500 vs live 1800/1200).
          // A variant the customer has already picked is kept; otherwise
          // the default is the cheapest priced variant — the one the card
          // advertises — so card and calculator never disagree (defect 4).
          setSelectedVariant(prev =>
            (prev ? foundMarble.variants.find(v => v.id === prev.id) : null) ||
            cheapestPricedVariant(foundMarble) ||
            foundMarble.variants[0]
          );
        }
        setIsLoading(false);
        return true;
      }
      const foundFixing = fixingMaterials.find(f => f.id === resolvedId);
      if (foundFixing) {
        setItem(foundFixing);
        setItemType('fixing');
        setActiveImage(prev => prev || foundFixing.imageUrl);
        setIsLoading(false);
        return true;
      }
      return false;
    };

    async function loadProduct() {
      if (!resolvedId) return;

      // Instant render from local/memory snapshot (0ms skeleton delay)
      const instantMatched = applyFound(
        getClientInstantMarbles(),
        getClientInstantFixingMaterials()
      );
      if (!instantMatched) {
        setIsLoading(true);
      }

      try {
        const [marbles, fixingMaterials] = await Promise.all([
          getMarbles(),
          getFixingMaterials()
        ]);
        applyFound(marbles, fixingMaterials);
      } catch (error) {
        console.error("Failed to load product details:", error);
      } finally {
        if (active) {
          setIsLoading(false);
          setLiveReady(true);
        }
      }
    }
    loadProduct();
    return () => {
      active = false;
    };
  }, [resolvedId]);

  // Auto-open fullscreen lightbox when requested via Live Voice (?lightbox=1)
  useEffect(() => {
    if (!requestedLightbox || !item || lightboxTriggeredRef.current) return;
    const hasImg = Boolean(item.imageUrl && item.imageUrl.trim() !== '' && !item.imageUrl.includes('placehold.co') && !isSeedPlaceholderImageUrl(item.imageUrl));
    if (!hasImg) return;
    lightboxTriggeredRef.current = true;
    const isStoneItem = itemType === 'stone';
    const stone = item as Marble;
    const rawGallery = buildProductGallery(
      item.imageUrl,
      item.name,
      isStoneItem ? stone.gallery : undefined
    );
    const seoGallery = rawGallery.map((g, idx) => ({
      ...g,
      url: getSeoImageUrl(g.url, item.name, { productId: item.id, galleryIndex: idx }),
      alt: getSeoImageAlt(idx > 0 ? `${item.name} Photo ${idx + 1}` : item.name),
    }));
    if (seoGallery.length > 0) {
      openGallery(seoGallery, 0);
    }
  }, [requestedLightbox, item, itemType, openGallery]);

  // Update browser tab title dynamically for strong product-level SEO
  useEffect(() => {
    if (item?.name && typeof document !== 'undefined') {
      document.title = `Stone Expert - ${item.name} | Marble Price in Islamabad, Rawalpindi & Pakistan`;
    }
  }, [item?.name]);

  // Localized dictionaries
  const labels = useMemo(() => {
    if (language === 'ur') {
      return {
        back: 'واپس جائیں',
        materialType: 'مٹیریل کی قسم',
        origin: 'اصل ملک / جگہ',
        description: 'تفصیل',
        bestUses: 'بہترین استعمال',
        characteristics: 'خصوصیات',
        pricing: 'قیمتوں کی تفصیل',
        price: 'قیمت',
        unit: 'اکائی',
        calculate: 'ڈیزائن اور قیمت معلوم کریں',
        quotation: 'کوٹیشن تیار کریں',
        specifications: 'مصنوعات کی تفصیلات',
        size: 'سائز',
        thickness: 'موٹائی',
        gallery: 'مزید تصاویر',
        dataSheet: 'ڈیٹا شیٹ ڈاؤن لوڈ کریں',
        notFound: 'پروڈکٹ نہیں مل سکی۔',
        viewCatalog: 'کیٹلاگ دیکھیں',
        perPiece: 'فی پیس',
        perSqft: 'فی اسکوائر فٹ'
      };
    }
    return {
      back: 'Back to Catalogue',
      materialType: 'Material Type',
      origin: 'Origin',
      description: 'Description',
      bestUses: 'Best Uses',
      characteristics: 'Characteristics',
      pricing: 'Formats & Pricing',
      price: 'Price',
      unit: 'Unit',
      calculate: 'Design & Calculate',
      quotation: 'Create Quotation',
      specifications: 'Specifications',
      size: 'Size',
      thickness: 'Thickness',
      gallery: 'Gallery Images',
      dataSheet: 'Download Data Sheet',
      notFound: 'Product not found.',
      viewCatalog: 'View All Products',
      perPiece: '/pc',
      perSqft: '/sqft'
    };
  }, [language]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen w-full flex-col">
        <Header />
        <main className="flex-grow container max-w-6xl mx-auto px-4 py-24 space-y-8">
          <div className="flex items-center space-x-2">
            <Skeleton className="h-9 w-32" />
          </div>
          {/* Round loading circle + a clear line, so the customer knows
              at once that the page is still opening. */}
          <div className="flex justify-center">
            <LoadingSpinner size="md" label="Stone Expert کھل رہا ہے…" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12">
            <Skeleton className="aspect-square w-full rounded-2xl" />
            <div className="space-y-6">
              <Skeleton className="h-6 w-1/4" />
              <Skeleton className="h-12 w-3/4" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="flex min-h-screen w-full flex-col">
        <Header />
        <main className="flex-grow container max-w-4xl mx-auto px-4 py-24 text-center flex flex-col items-center justify-center space-y-6">
          <div className="p-4 bg-destructive/10 text-destructive rounded-full">
            <Gem className="h-12 w-12" />
          </div>
          <h1 className="text-2xl font-bold font-headline">{labels.notFound}</h1>
          <Button asChild rounded-xl>
            <Link href="/products">{labels.viewCatalog}</Link>
          </Button>
        </main>
      </div>
    );
  }

  const isStone = itemType === 'stone';
  const stoneItem = item as Marble;
  const fixingItem = item as FixingMaterial;
  const isPerPiece = isStone && ['Vanity', 'Inlay', 'Antique'].includes(stoneItem.materialType);

  const productMinPrice = isStone
    ? Math.min(
        ...(stoneItem.variants
          ?.map(v => v.price)
          .filter((p): p is number => typeof p === 'number' && p > 0) || [0])
      )
    : fixingItem.price || 0;

  // Display description: a stored portal stub ("Quick portal submission
  // by …") is replaced by a description built from the product's own
  // data — name, material, origin and priced formats (audit defect 6).
  // For Red Ruby New this correctly says granite (materialType Granite,
  // defect 5). The live record itself is unchanged (admin data).
  const displayDescription = isStone
    ? getDisplayDescription(stoneItem)
    : item.description || '';

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `Stone Expert - ${item.name}`,
    description:
      displayDescription ||
      `${item.name} available at factory rates from Stone Expert — Best Marble Factory, Supplier, Fixer & Granite Polisher in Islamabad, Rawalpindi and Pakistan.`,
    brand: {
      '@type': 'Brand',
      name: 'Stone Expert',
    },
    image: getSeoImageUrl(item.imageUrl, item.name, { productId: item.id, absolute: true }),
    url: `${SITE_URL}/product-detail/${encodeURIComponent(item.id)}`,
    offers:
      productMinPrice > 0
        ? {
            '@type': 'Offer',
            priceCurrency: 'PKR',
            price: productMinPrice,
            availability: 'https://schema.org/InStock',
            seller: {
              '@type': 'Organization',
              name: 'Stone Expert Islamabad',
            },
          }
        : undefined,
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <Header />
      <main className="flex-grow mt-20 md:mt-28">
        <div className="container max-w-6xl mx-auto px-4 py-6">
          
          {/* Back Button */}
          <Button
            variant="ghost"
            size="sm"
            className="mb-8 rounded-full font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all gap-2"
            onClick={() => router.back()}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{labels.back}</span>
          </Button>

          {/* Core Content Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-16 items-start">
            
            {/* Left Column: Full-size Image Showcase */}
            {(() => {
              // The bundled seed copy uses a generic house photo for many
              // products. It is NOT the product photo: while the live data
              // is still loading, show the spinner instead of it; once live
              // data has settled, treat it as "no real photo" (Coming Soon)
              // so the house photo never appears.
              const isPlaceholderImage = isSeedPlaceholderImageUrl(item.imageUrl);
              const hasRealImage = Boolean(
                item.imageUrl &&
                item.imageUrl.trim() !== '' &&
                !item.imageUrl.includes('placehold.co') &&
                !isPlaceholderImage
              );
              const rawGalleryItems = hasRealImage
                ? buildProductGallery(
                    item.imageUrl,
                    item.name,
                    isStone ? stoneItem.gallery : undefined
                  )
                : [];
              const galleryItems = rawGalleryItems.map((g, idx) => ({
                ...g,
                url: getSeoImageUrl(g.url, item.name, {
                  productId: item.id,
                  galleryIndex: idx,
                }),
                alt: getSeoImageAlt(
                  idx > 0 ? `${item.name} Photo ${idx + 1}` : item.name,
                  isStone ? stoneItem.materialType : fixingItem.category
                ),
              }));
              const activeSeoImage = activeImage
                ? getSeoImageUrl(activeImage, item.name, { productId: item.id })
                : galleryItems[0]?.url || '';
              const activeIndex = Math.max(
                0,
                galleryItems.findIndex(
                  (g, idx) => g.url === activeSeoImage || rawGalleryItems[idx]?.url === activeImage
                )
              );

              if (isPlaceholderImage && !liveReady) {
                return (
                  <div className="space-y-4">
                    <div className="relative aspect-square md:aspect-[4/3] w-full overflow-hidden rounded-2xl border shadow-lg bg-slate-950 flex items-center justify-center">
                      <LoadingSpinner size="lg" label="تصویر لوڈ ہو رہی ہے…" labelClassName="text-white/85" />
                    </div>
                  </div>
                );
              }

              if (!hasRealImage) {
                return (
                  <div className="space-y-4">
                    <div className="relative aspect-square md:aspect-[4/3] w-full overflow-hidden rounded-2xl border border-amber-500/30 shadow-lg bg-gradient-to-br from-slate-900 via-zinc-900 to-slate-950 flex flex-col items-center justify-center p-8 text-center">
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(245,158,11,0.18),transparent_65%)]" />
                      <div className="relative z-10 flex flex-col items-center gap-3">
                        <div className="h-16 w-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shadow-lg">
                          <Clock className="h-8 w-8 text-amber-400" />
                        </div>
                        <p className="text-2xl font-black uppercase tracking-wider text-amber-300">
                          Coming Soon
                        </p>
                        <p className="text-lg font-bold text-amber-100" dir="rtl">
                          کمنگ سون — تصویر اور ریٹ جلد شامل کیے جائیں گے
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  <div
                    className="relative aspect-square md:aspect-[4/3] w-full overflow-hidden bg-muted rounded-2xl border shadow-lg cursor-pointer group/showcase"
                    onClick={() => openGallery(galleryItems, activeIndex)}
                    title="Click to view full screen"
                  >
                    <Image
                      src={galleryItems[activeIndex]?.url || activeSeoImage}
                      alt={getSeoImageAlt(item.name, isStone ? stoneItem.materialType : fixingItem.category)}
                      fill
                      priority
                      className="object-cover transition-transform duration-500 group-hover/showcase:scale-103"
                      referrerPolicy="no-referrer"
                      unoptimized={
                        (galleryItems[activeIndex]?.url || activeSeoImage).startsWith('data:') ||
                        (galleryItems[activeIndex]?.url || activeSeoImage).startsWith('/api/stone-image/')
                      }
                      onLoad={() => {
                        markImageLoaded(galleryItems[activeIndex]?.url || activeSeoImage);
                        markImageLoaded(activeSeoImage);
                        setMainImgLoading(false);
                      }}
                      onError={() => {
                        setMainImgLoading(false);
                        setMainImgError(true);
                      }}
                    />
                    {mainImgLoading && !mainImgError && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/60 pointer-events-none">
                        <LoadingSpinner size="lg" label="تصویر لوڈ ہو رہی ہے…" labelClassName="text-white/85" />
                      </div>
                    )}
                    {mainImgError && (
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-muted text-center p-6">
                        <ImageOff className="h-10 w-10 text-muted-foreground" />
                        <p className="text-sm font-bold">تصویر نہیں کھلی</p>
                        <p className="text-xs text-muted-foreground" dir="rtl">انٹرنیٹ چیک کر کے دوبارہ کھولیں</p>
                      </div>
                    )}
                    <div className="absolute top-4 right-4 bg-black/70 backdrop-blur-md text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 opacity-90 group-hover/showcase:opacity-100 group-hover/showcase:bg-black/85 transition-all shadow-md">
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>
                        {language === 'ur' ? 'فل اسکرین دیکھیں' : 'View Lightbox'}
                        {galleryItems.length > 1 ? ` (${activeIndex + 1}/${galleryItems.length})` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Multi-image Gallery Thumbnails if available */}
                  {galleryItems.length > 1 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {labels.gallery} ({galleryItems.length})
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {language === 'ur' ? 'بڑی تصویر کے لیے کلک کریں' : 'Click any photo for full size'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2.5 p-2.5 bg-muted/40 rounded-xl border">
                        {galleryItems.map((img, idx) => (
                          <button
                            key={`${img.url}-${idx}`}
                            type="button"
                            onClick={() => {
                              setActiveImage(rawGalleryItems[idx]?.url || img.url);
                              openGallery(galleryItems, idx);
                            }}
                            title={img.caption || `Stone Expert - ${item.name} photo ${idx + 1}`}
                            className={`relative h-16 w-24 rounded-lg overflow-hidden border-2 transition-all shrink-0 group/thumb cursor-pointer ${
                              activeIndex === idx
                                ? 'border-primary scale-105 shadow-md'
                                : 'border-transparent opacity-80 hover:opacity-100 hover:border-primary/50'
                            }`}
                          >
                            <Image
                              src={img.url}
                              alt={img.alt || getSeoImageAlt(item.name)}
                              fill
                              className="object-cover transition-transform duration-300 group-hover/thumb:scale-105"
                              referrerPolicy="no-referrer"
                              unoptimized={
                                img.url.startsWith('data:') || img.url.startsWith('/api/stone-image/')
                              }
                              onLoad={() => setThumbLoaded((prev) => ({ ...prev, [idx]: true }))}
                            />
                            {!thumbLoaded[idx] && (
                              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 pointer-events-none">
                                <LoadingSpinner size="sm" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/35 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center">
                              <Maximize2 className="h-4 w-4 text-white drop-shadow" />
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Right Column: Detailed Product Information */}
            <div className="space-y-6 lg:space-y-8">
              {/* Product Header Badges and Title */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="bg-primary/10 text-primary font-bold text-xs py-1 px-3.5 rounded-full border border-primary/10 flex items-center gap-1.5">
                    <Gem className="h-3.5 w-3.5" />
                    <span>{isStone ? (stoneItem.materialType === '12x24 Tiles' ? 'Marble Tiles' : stoneItem.materialType) : fixingItem.category}</span>
                  </Badge>
                  {isStone && (
                    <Badge variant="outline" className="border-border text-muted-foreground font-semibold text-xs py-1 px-3.5 rounded-full flex items-center gap-1.5">
                      {stoneItem.origin === 'Local' ? <Truck className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
                      <span>{stoneItem.origin}</span>
                    </Badge>
                  )}
                  {/* Dynamic Sale Badge */}
                  {(() => {
                    const isSale = !!(item && ((item as any).onSale || (typeof (item as any).discount === 'number' && (item as any).discount > 0)));
                    if (!isSale) return null;
                    const discountVal = typeof (item as any).discount === 'number' ? (item as any).discount : 0;
                    const discountType = (item as any).discountType || 'percentage';
                    const badgeText = formatSaleBadgeText({
                      discount: discountVal,
                      discountType,
                      saleBadgeText: (item as any).saleBadgeText,
                      isUrdu: language === 'ur'
                    });
                    return (
                      <Badge className="bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 text-white font-black text-xs py-1 px-3.5 rounded-full border border-white/20 shadow-md flex items-center gap-1.5 animate-pulse">
                        <Flame className="h-3.5 w-3.5 fill-amber-300 text-amber-200" />
                        <span>{badgeText}</span>
                      </Badge>
                    );
                  })()}
                </div>
                <h1 className="font-headline text-3xl md:text-4xl lg:text-5xl font-extrabold tracking-tight text-foreground leading-tight">
                  {item.name}
                </h1>
              </div>

              {/* Description Box */}
              <div className="space-y-3 pt-6 border-t border-border/60">
                <h3 className="text-sm font-bold uppercase tracking-wider text-primary/80">
                  {labels.description}
                </h3>
                <p className="text-foreground/90 text-sm md:text-base leading-relaxed whitespace-pre-line bg-muted/20 p-4 rounded-xl border border-border/40 font-medium">
                  {displayDescription || (language === 'ur' ? 'یہ بہترین کوالٹی کا پریمیم مٹیریل ہے جو خوبصورتی اور پائیداری کا امتزاج فراہم کرتا ہے۔' : 'Premium selected materials chosen specifically for ultimate durability, refined style, and professional grade application.')}
                </p>
              </div>

              {/* Stone Specific fields: Characteristics and Uses */}
              {isStone && (stoneItem.uses || stoneItem.characteristics) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-6 border-t border-border/60">
                  {stoneItem.uses && (
                    <div className="space-y-2 p-4 bg-muted/10 rounded-xl border border-border/30">
                      <h4 className="text-xs font-extrabold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                        <CheckCircle className="h-3.5 w-3.5 text-primary" />
                        <span>{labels.bestUses}</span>
                      </h4>
                      <p className="text-sm text-foreground font-semibold">{stoneItem.uses}</p>
                    </div>
                  )}
                  {stoneItem.characteristics && (
                    <div className="space-y-2 p-4 bg-muted/10 rounded-xl border border-border/30">
                      <h4 className="text-xs font-extrabold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-primary" />
                        <span>{labels.characteristics}</span>
                      </h4>
                      <p className="text-sm text-foreground font-semibold">{stoneItem.characteristics}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Formats & Pricing for Stone */}
              {isStone && (
                <div className="space-y-3 pt-6 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-primary/80">
                      {labels.pricing}
                      {stoneItem.displayGroup === 'tile'
                        ? ' — Tile 12×24 (4-Sutar)'
                        : stoneItem.displayGroup === 'counter'
                          ? ' — Counter / Slab (6-Sutar)'
                          : ''}
                    </h3>
                    {(() => {
                      const isSale = !!(stoneItem.onSale || (typeof stoneItem.discount === 'number' && stoneItem.discount > 0));
                      if (!isSale) return null;
                      const discountVal = typeof stoneItem.discount === 'number' ? stoneItem.discount : 0;
                      const isFixed = stoneItem.discountType === 'fixed';
                      return (
                        <span className="text-xs font-black text-red-600 dark:text-red-400 bg-red-500/10 px-2.5 py-0.5 rounded-full border border-red-500/30 flex items-center gap-1">
                          <Flame className="h-3 w-3" />
                          {isFixed ? `PKR ${discountVal.toLocaleString()} OFF` : `${discountVal}% OFF`}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="space-y-2.5">
                    {stoneItem.variants && stoneItem.variants.length > 0 ? (
                      variantsBySize(stoneItem.variants).map((variant, idx) => {
                        const isSale = !!(stoneItem.onSale || (typeof stoneItem.discount === 'number' && stoneItem.discount > 0));
                        const discountVal = typeof stoneItem.discount === 'number' ? stoneItem.discount : 0;
                        const originalPrice = variant.price || 0;
                        const discountedPrice = (isSale && originalPrice > 0)
                          ? (stoneItem.discountType === 'fixed' ? Math.max(1, originalPrice - discountVal) : Math.round(originalPrice * (1 - discountVal / 100)))
                          : originalPrice;

                        const isSelectedVar = selectedVariant?.id === variant.id;
                        return (
                          <button
                            type="button"
                            key={variant.id || idx}
                            onClick={() => setSelectedVariant(variant)}
                            className={`w-full text-left flex items-center justify-between py-3 px-5 rounded-xl border transition-all shadow-xs cursor-pointer ${
                              isSelectedVar
                                ? 'border-primary bg-primary/10 ring-1 ring-primary'
                                : 'border-border/80 bg-card hover:bg-muted/20 hover:border-primary/40'
                            }`}
                          >
                            <div className="flex flex-col space-y-0.5">
                              <span className="font-bold text-foreground text-sm md:text-base">{(variant.size || '').split('(')[0].trim()}</span>
                              <span className="text-xs text-muted-foreground font-bold uppercase tracking-wider">{variant.thickness}</span>
                            </div>
                            <div className="flex flex-col items-end">
                              {originalPrice > 0 ? (
                                isSale ? (
                                  <div className="flex flex-col items-end">
                                    <span className="text-xs text-muted-foreground line-through font-semibold tabular-nums">
                                      PKR {originalPrice.toLocaleString()}
                                    </span>
                                    <span className="font-black text-red-600 dark:text-red-400 text-base md:text-lg tabular-nums">
                                      PKR {discountedPrice.toLocaleString()}
                                      {isPerPiece ? <span className="text-xs font-medium"> /pc</span> : <span className="text-xs font-medium"> /sqft</span>}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="font-extrabold text-primary text-base md:text-lg tabular-nums">
                                    PKR {originalPrice.toLocaleString()}
                                    {isPerPiece ? <span className="text-xs text-muted-foreground font-medium"> /pc</span> : <span className="text-xs text-muted-foreground font-medium"> /sqft</span>}
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-extrabold text-sm">
                                  <Clock className="h-3.5 w-3.5" />
                                  {language === 'ur' ? 'کمنگ سون' : 'Coming Soon'}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <div className="py-4 text-center text-amber-700 dark:text-amber-300 text-sm font-bold">
                        {language === 'ur' ? 'کمنگ سون (ریٹ جلد شامل کیا جائے گا)' : 'Coming Soon'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Price block for Fixing Material */}
              {!isStone && (
                <div className="space-y-3 pt-6 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-primary/80">
                      {labels.pricing}
                    </h3>
                    {(() => {
                      const isSale = !!(fixingItem.onSale || (typeof fixingItem.discount === 'number' && fixingItem.discount > 0));
                      if (!isSale) return null;
                      const discountVal = typeof fixingItem.discount === 'number' ? fixingItem.discount : 0;
                      const isFixed = fixingItem.discountType === 'fixed';
                      return (
                        <span className="text-xs font-black text-red-600 dark:text-red-400 bg-red-500/10 px-2.5 py-0.5 rounded-full border border-red-500/30 flex items-center gap-1">
                          <Flame className="h-3 w-3" />
                          {isFixed ? `PKR ${discountVal.toLocaleString()} OFF` : `${discountVal}% OFF`}
                        </span>
                      );
                    })()}
                  </div>
                  {(() => {
                    const isSale = !!(fixingItem.onSale || (typeof fixingItem.discount === 'number' && fixingItem.discount > 0));
                    const discountVal = typeof fixingItem.discount === 'number' ? fixingItem.discount : 0;
                    const originalPrice = fixingItem.price || 0;
                    const discountedPrice = (isSale && originalPrice > 0)
                      ? (fixingItem.discountType === 'fixed' ? Math.max(1, originalPrice - discountVal) : Math.round(originalPrice * (1 - discountVal / 100)))
                      : originalPrice;

                    return (
                      <div className="flex items-center justify-between py-4 px-6 bg-primary/5 border border-primary/25 rounded-xl">
                        <span className="text-sm text-foreground font-bold">{labels.price}</span>
                        <div className="flex flex-col items-end">
                          {originalPrice <= 0 ? (
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-base text-amber-700 dark:text-amber-300">
                              <Clock className="h-4 w-4" />
                              {language === 'ur' ? 'کمنگ سون' : 'Coming Soon'}
                            </span>
                          ) : isSale ? (
                            <>
                              <span className="text-xs text-muted-foreground line-through font-semibold">
                                PKR {originalPrice.toLocaleString()}
                              </span>
                              <span className="font-extrabold text-2xl text-red-600 dark:text-red-400">
                                PKR {discountedPrice.toLocaleString()}
                                <span className="text-sm font-semibold text-muted-foreground"> / {fixingItem.unit}</span>
                              </span>
                            </>
                          ) : (
                            <span className="font-extrabold text-2xl text-primary">
                              PKR {originalPrice.toLocaleString()}
                              <span className="text-sm font-semibold text-muted-foreground"> / {fixingItem.unit}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Call-to-Action Action Buttons */}
              {/* Zero-price / Coming Soon stones never enter an order: no
                  calculator and no quotation link, only a disabled Coming
                  Soon button (audit defect 21). */}
              <div className="pt-8 border-t border-border/60 flex flex-col sm:flex-row gap-3">
                {isStone && !hasPricedVariant(stoneItem) ? (
                  <Button
                    type="button"
                    size="lg"
                    disabled
                    className="flex-1 font-bold h-12 rounded-xl gap-2 text-base bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 hover:bg-amber-500/15"
                  >
                    <Clock className="h-5 w-5" />
                    <span>
                      {language === 'ur'
                        ? 'کمنگ سون — ریٹ جلد شامل کیا جائے گا'
                        : 'Coming Soon — rates will be added soon'}
                    </span>
                  </Button>
                ) : isStone ? (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => {
                        const el = document.getElementById('product-calculators');
                        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="flex-1 font-bold h-12 shadow-md hover:shadow-lg transition-all rounded-xl gap-2 text-base"
                    >
                      <Calculator className="h-5 w-5" />
                      <span>
                        {language === 'ur'
                          ? 'نیچے کیلکولیٹر کھولیں'
                          : 'Use Calculators Below'}
                      </span>
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      size="lg"
                      className="font-bold h-12 rounded-xl gap-2 text-sm"
                    >
                      <Link href={`/order/${stoneItem.id}`}>
                        <ShoppingCart className="h-4 w-4" />
                        <span>{language === 'ur' ? 'مکمل کوٹیشن پیج' : 'Full Quotation Page'}</span>
                      </Link>
                    </Button>
                  </>
                ) : (
                  <>
                    {fixingItem.dataSheetUrl && (
                      <Button asChild variant="outline" size="lg" className="font-bold h-12 rounded-xl gap-2">
                        <a href={fixingItem.dataSheetUrl} target="_blank" rel="noopener noreferrer">
                          <FileText className="h-5 w-5 text-primary" />
                          <span>{labels.dataSheet}</span>
                        </a>
                      </Button>
                    )}
                    <Button asChild size="lg" className="flex-1 font-bold h-12 shadow-md hover:shadow-lg transition-all rounded-xl gap-2 text-base">
                      <Link href="/order/general-supplies-order">
                        <Calculator className="h-5 w-5" />
                        <span>{labels.quotation}</span>
                      </Link>
                    </Button>
                  </>
                )}
              </div>

            </div>

          </div>

          {/* Embedded Guided All-in-One Stone Calculators right inside this Full-Screen Product Page */}
          {/* Gated: a stone with no priced variant (price 0 / Coming Soon)
              gets a notice instead of calculators, so it can never enter
              an order (audit defect 21). */}
          {isStone && hasPricedVariant(stoneItem) ? (
            <ProductCalculatorStudio
              marble={stoneItem}
              selectedVariant={
                selectedVariant ||
                stoneItem.variants?.[0] || {
                  id: `${stoneItem.id}-default`,
                  size: 'Standard',
                  thickness: '6-Sutar',
                  price: 0,
                }
              }
              initialTab={
                (['simple', 'kitchen', 'vanity', 'stairs', 'window-sill', 'floor'].includes(
                  requestedCalc
                )
                  ? requestedCalc
                  : 'simple') as 'simple' | 'kitchen' | 'vanity' | 'stairs' | 'window-sill' | 'floor'
              }
            />
          ) : isStone ? (
            <div id="product-calculators" className="mt-10 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-6 text-center space-y-2 scroll-mt-28">
              <p className="text-lg font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                {language === 'ur' ? 'کمنگ سون' : 'Coming Soon'}
              </p>
              <p className="text-sm font-semibold text-muted-foreground">
                {language === 'ur'
                  ? 'اس پروڈکٹ کا ریٹ ابھی شامل نہیں ہوا — کیلکولیٹر ریٹ آتے ہی کھل جائے گا۔ ریٹ کے لیے واٹس ایپ پر رابطہ کریں۔'
                  : 'This product has no rate yet — calculators will open as soon as the rate is added. Ask on WhatsApp for the live rate.'}
              </p>
            </div>
          ) : null}

        </div>
      </main>
    </div>
  );
}
