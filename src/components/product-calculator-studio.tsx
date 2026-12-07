'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ShoppingCart, ArrowRight } from 'lucide-react';
import type { Marble, MarbleVariant, RequirementType } from '@/lib/types';
import { useLanguage } from '@/context/language-context';
import { useCalculation } from '@/context/calculation-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { CompactCalculator, type CompactCalcTab } from '@/components/compact-calculator';
import { isTileVariant } from '@/lib/slab-width';

interface ProductCalculatorStudioProps {
  marble: Marble;
  selectedVariant: MarbleVariant;
  initialTab?: CompactCalcTab;
}

/**
 * Product-page calculator section. The calculator itself is the ONE
 * compact calculator (CompactCalculator) — this file only keeps the
 * section heading, the "View Quotation" button, and the save that adds
 * the item to the quotation. The order page's edit dialog uses the same
 * CompactCalculator, so both places always behave the same.
 */
export function ProductCalculatorStudio({
  marble,
  selectedVariant,
  initialTab = 'simple',
}: ProductCalculatorStudioProps) {
  const router = useRouter();
  const { language } = useLanguage();
  const { addRequirement, updateRequirement, requirements } = useCalculation();
  const { toast } = useToast();

  const validVariant = useMemo<MarbleVariant>(() => {
    if (selectedVariant && selectedVariant.id && marble.variants?.some(v => v.id === selectedVariant.id)) return selectedVariant;
    if (marble.variants && marble.variants.length > 0) return marble.variants[0];
    return {
      id: `${marble.id}-default`,
      size: 'Standard',
      thickness: '6-Sutar',
      price: 0,
    };
  }, [marble, selectedVariant]);

  const handleSaveCalculation = (data: {
    total: number;
    details: any;
    variant?: MarbleVariant;
    type: CompactCalcTab;
  }) => {
    const reqType = data.type as RequirementType;
    const targetVariant = data.variant || validVariant;
    // Backstop: a 12x24 4-sutar tile can never enter a kitchen / vanity /
    // stairs / window-sill quotation. The shell blocks it too; this is
    // the second guard, here where the requirement is created.
    const isTileMaterial = isTileVariant(targetVariant, marble.materialType);
    if (
      isTileMaterial &&
      (['kitchen', 'vanity', 'stairs', 'window-sill'] as string[]).includes(reqType)
    ) {
      toast({
        title:
          language === 'ur'
            ? 'یہ چھوٹی ٹائل اس کے لیے موجود نہیں ہے'
            : 'This small tile is not available for this',
      });
      return;
    }
    // Zero-price guard: a material with no rate is Coming Soon — it must
    // never enter the quotation with a zero rate.
    if ((targetVariant.price ?? 0) <= 0) {
      toast({
        variant: 'destructive',
        title:
          language === 'ur'
            ? 'کمنگ سون — اس مواد کی قیمت ابھی نہیں لگی'
            : 'Coming Soon — this material has no rate yet',
        description:
          language === 'ur'
            ? `${marble.name} کی قیمت ابھی نہیں لگی، اس لیے اسے کوٹیشن میں شامل نہیں کیا جا سکتا۔`
            : `${marble.name} has no rate set yet, so it cannot be added to the quotation.`,
      });
      return;
    }
    const reqId = addRequirement(reqType, marble, targetVariant);
    updateRequirement(reqId, {
      total: Math.round(data.total || 0),
      details: data.details,
      variant: targetVariant,
    });

    toast({
      title:
        language === 'ur'
          ? 'کوٹیشن میں شامل ہو گیا! (Added to Quotation)'
          : 'Added to Your Quotation!',
      description:
        language === 'ur'
          ? `${marble.name} — کل رقم: PKR ${Math.round(data.total || 0).toLocaleString()}`
          : `${marble.name} — PKR ${Math.round(data.total || 0).toLocaleString()} saved.`,
    });
  };

  return (
    <section
      id="product-calculators"
      className="mt-10 pt-8 border-t border-border space-y-6 scroll-mt-24"
    >
      {/* Section Heading */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            {language === 'ur'
              ? 'اس پتھر کے تمام آسان کیلکولیٹرز'
              : 'All-in-One Guided Stone Calculators'}
          </p>
          <h2 className="font-headline text-2xl md:text-3xl font-black tracking-tight text-foreground">
            {language === 'ur'
              ? `${marble.name} — قیمت اور پیمائش معلوم کریں`
              : `Calculate ${marble.name} Cost Instantly`}
          </h2>
          <p className="text-sm text-muted-foreground max-w-2xl">
            {language === 'ur'
              ? 'اپنی ضرورت کے مطابق نیچے سے کوئی بھی کیلکولیٹر چنیں (سادہ، کچن، وینٹی، سیڑھیاں، کھڑکی یا فلور) اور وائس گائیڈ کے ساتھ آسانی سے مکمل قیمت معلوم کریں۔'
              : 'Choose what you are building below (Simple Area, Kitchen, Vanity, Stairs, Window Sill, or Floor). The voice & step guide shows you exactly what to enter.'}
          </p>
        </div>

        {requirements.length > 0 && (
          <Button
            type="button"
            size="lg"
            onClick={() => router.push(`/order/${marble.id}`)}
            className="min-h-[48px] px-5 font-extrabold gap-2 shrink-0 shadow-md"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>
              {language === 'ur'
                ? `کوٹیشن دیکھیں (${requirements.length})`
                : `View Quotation (${requirements.length})`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* THE one compact calculator — tabs, voice guide, workspace and the
          customer's requirements box, all in one tidy place. */}
      <CompactCalculator
        marble={marble}
        variant={validVariant}
        initialTab={initialTab}
        onSave={handleSaveCalculation}
        onCancel={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onViewQuotation={() => router.push(`/order/${marble.id}`)}
      />
    </section>
  );
}
