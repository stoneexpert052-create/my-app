'use client';

import Image from 'next/image';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tag, Clock } from 'lucide-react';

/**
 * Placeholder card for a fixing section that has no products yet
 * (e.g. Tools — no cutting disc / grinder listed yet). It renders the same
 * card shape as FixingMaterialCard with the app's grey placeholder image and
 * a "Coming Soon" badge, so the section is visible instead of empty or
 * hidden. It is NOT a link, has NO price and NO buy button — it can never
 * be purchased.
 */
export function ComingSoonFixingCard({ category, language }: { category: string; language: 'en' | 'ur' }) {
  const title = category === 'Tool' ? (language === 'ur' ? 'ٹولز' : 'Tools') : category;
  return (
    <Card className="group flex h-full w-full flex-col overflow-hidden border border-border/80 bg-card">
      <div className="aspect-square overflow-hidden block relative w-full bg-slate-950">
        <Image
          src="https://placehold.co/600x600?text=Coming+Soon"
          alt={`${category} — Coming Soon`}
          width={600}
          height={600}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
        <div className="absolute top-3 left-3 z-10 pointer-events-none">
          <Badge className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wide uppercase py-1 px-2.5 bg-black/75 text-white border border-white/10 rounded-full shadow-md">
            <Tag className="h-3 w-3 text-primary" />
            <span>{category}</span>
          </Badge>
        </div>
        <div className="absolute top-3 right-3 z-10 pointer-events-none">
          <Badge className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wide uppercase py-1 px-2.5 bg-amber-500 text-slate-950 border border-amber-400/50 rounded-full shadow-md">
            <Clock className="h-3 w-3" />
            <span>{language === 'ur' ? 'کمنگ سون' : 'Coming Soon'}</span>
          </Badge>
        </div>
        <div className="absolute bottom-0 left-0 w-full p-4 pt-12 pb-4 bg-gradient-to-t from-black/95 via-black/55 to-transparent flex flex-col gap-1 z-10">
          <h3 className="font-headline text-lg sm:text-xl font-black text-white leading-tight tracking-tight drop-shadow-md">
            {title}
          </h3>
          <span className="text-[10px] text-primary font-bold uppercase tracking-widest opacity-90">
            {language === 'ur' ? 'کمنگ سون • جلد دستیاب' : 'Coming Soon'}
          </span>
        </div>
      </div>
      <div className="p-4 text-center">
        <p className="text-sm text-muted-foreground font-medium">
          {language === 'ur'
            ? 'اس سیکشن میں پروڈکٹس جلد شامل کیے جائیں گے۔'
            : 'Products for this section will be added soon.'}
        </p>
      </div>
    </Card>
  );
}
