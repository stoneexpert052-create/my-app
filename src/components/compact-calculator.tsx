'use client';

import React, { useState, useRef, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  Calculator,
  ChefHat,
  Bath,
  DraftingCompass,
  Wind,
  Ruler,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import type { Marble, MarbleVariant } from '@/lib/types';
import { useLanguage } from '@/context/language-context';
import { useCalculation } from '@/context/calculation-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { SimpleCalculator } from '@/components/simple-calculator';
import {
  CalculatorVoiceGuide,
  type GuidedCalculatorType,
} from '@/components/calculator-voice-guide';
import { cn } from '@/lib/utils';
import { isTileVariant } from '@/lib/slab-width';

const CalculatorFallback = () => (
  <div className="p-8 text-center text-sm text-muted-foreground animate-pulse">
    Loading calculator...
  </div>
);

const KitchenDesigner = dynamic(
  () => import('@/components/kitchen-designer').then((m) => m.KitchenDesigner),
  { ssr: false, loading: CalculatorFallback }
);
const VanityDesigner = dynamic(
  () => import('@/components/vanity-designer').then((m) => m.VanityDesigner),
  { ssr: false, loading: CalculatorFallback }
);
const StairDesigner = dynamic(
  () => import('@/components/stair-designer').then((m) => m.StairDesigner),
  { ssr: false, loading: CalculatorFallback }
);
const OrderForm = dynamic(
  () => import('@/components/order-form').then((m) => m.OrderForm),
  { ssr: false, loading: CalculatorFallback }
);
const FloorPlanner = dynamic(
  () => import('@/components/floor-planner').then((m) => m.FloorPlanner),
  { ssr: false, loading: CalculatorFallback }
);

export type CompactCalcTab = 'simple' | 'kitchen' | 'vanity' | 'stairs' | 'window-sill' | 'floor';

/** Calculators a 12x24 4-sutar tile can never be used in — it is only 12x24. */
const RESTRICTED_TILE_CALCS: CompactCalcTab[] = ['kitchen', 'vanity', 'stairs', 'window-sill'];

/** Plain names for the "not available for this" message, per calculator. */
const TILE_CALC_LABELS: Record<CompactCalcTab, { en: string; ur: string }> = {
  simple: { en: 'simple area', ur: 'سادہ حساب' },
  kitchen: { en: 'kitchen top', ur: 'کچن ٹاپ' },
  vanity: { en: 'vanity', ur: 'وینٹی' },
  stairs: { en: 'stairs', ur: 'سیڑھیوں' },
  'window-sill': { en: 'window sill', ur: 'کھڑکی کی سِل' },
  floor: { en: 'floor', ur: 'فرش' },
};

const CALCULATOR_TABS: Array<{
  id: CompactCalcTab;
  labelEn: string;
  labelUr: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'simple', labelEn: 'Simple Area', labelUr: 'سادہ کیلکولیٹر', icon: Calculator },
  { id: 'kitchen', labelEn: 'Kitchen', labelUr: 'کچن کاؤنٹر', icon: ChefHat },
  { id: 'vanity', labelEn: 'Vanity', labelUr: 'باتھ روم وینٹی', icon: Bath },
  { id: 'stairs', labelEn: 'Stairs', labelUr: 'سیڑھیاں', icon: DraftingCompass },
  { id: 'window-sill', labelEn: 'Window Sill', labelUr: 'کھڑکی سِل', icon: Wind },
  { id: 'floor', labelEn: 'Floor Rooms', labelUr: 'کمرہ فلورنگ', icon: Ruler },
];

interface CompactCalculatorProps {
  marble: Marble;
  variant: MarbleVariant;
  /** Tab to open on (product page). Ignored when lockedType is set. */
  initialTab?: CompactCalcTab;
  /** Order dialog: one fixed calculator, no tab bar. */
  lockedType?: CompactCalcTab | null;
  /** Order dialog: the requirement's saved details (sizes + notes). */
  initialState?: any;
  onSave: (data: {
    total: number;
    details: any;
    variant?: MarbleVariant;
    /** Which calculator was saved (product page needs it for the requirement type). */
    type: CompactCalcTab;
  }) => void;
  onCancel: () => void;
  /** Product page: "Open Full Quotation" action after a save. */
  onViewQuotation?: () => void;
  /** Show the customer's requirements (فرمائشیں) box. Default true. */
  showNotes?: boolean;
}

/**
 * THE one calculator (Sir: سمٹا ہوا — compact and tidy, not scattered).
 * One compact tab row, one voice guide, one workspace, one save — shared
 * by the product page and the order-page edit dialog, so both places
 * always behave the same. Under the tabs sits one simple box where the
 * customer's own requirements (فرمائشیں — what the customer asked for)
 * are written down; it is kept in the calculation context (and
 * localStorage) and attached to every saved item as details.customerNotes.
 * All correctness rules live in the designers and the shared bill maths
 * (live prices, delivery 6000/200 sqft, wastage vanity 20% / others 15%,
 * one bill design, challan in inches, tile restriction) — this shell
 * only switches, saves and carries the notes.
 */
export function CompactCalculator({
  marble,
  variant,
  initialTab = 'simple',
  lockedType = null,
  initialState = null,
  onSave,
  onCancel,
  onViewQuotation,
  showNotes = true,
}: CompactCalculatorProps) {
  const { language } = useLanguage();
  const { customerNotes, setCustomerNotes } = useCalculation();
  const { toast } = useToast();

  const validVariant = useMemo<MarbleVariant>(() => {
    // The selected variant must exist in the CURRENT variants list — a
    // variant from the stale seed copy (old price) is not valid once the
    // live variants arrive.
    if (variant && variant.id && marble.variants?.some((v) => v.id === variant.id)) return variant;
    if (marble.variants && marble.variants.length > 0) return marble.variants[0];
    return {
      id: `${marble.id}-default`,
      size: 'Standard',
      thickness: '6-Sutar',
      price: 0,
    };
  }, [marble, variant]);

  // A 12x24 4-sutar tile can never be used for kitchen tops, stairs,
  // vanities or window sills — it is only 12x24. Those four calculator
  // tabs are greyed out for it; tapping one shows a short message that
  // disappears by itself instead of opening the calculator.
  const isTileMaterial = isTileVariant(validVariant, marble.materialType);
  const isRestrictedCalc = (tab: CompactCalcTab): boolean =>
    isTileMaterial && RESTRICTED_TILE_CALCS.includes(tab);

  const [activeCalc, setActiveCalc] = useState<CompactCalcTab>(() =>
    lockedType || (isRestrictedCalc(initialTab) ? 'simple' : initialTab)
  );
  const [savedNotice, setSavedNotice] = useState<{
    calcLabel: string;
    total: number;
  } | null>(null);
  const calcBodyRef = useRef<HTMLDivElement | null>(null);

  // Locked mode (editing a saved item): show the notes saved with that
  // item, so the customer / representative sees what was asked for.
  const lockedNotesApplied = useRef(false);
  useEffect(() => {
    if (lockedType && !lockedNotesApplied.current && initialState?.customerNotes) {
      lockedNotesApplied.current = true;
      setCustomerNotes(String(initialState.customerNotes));
    }
    // Once on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showTileMessage = (tab: CompactCalcTab) => {
    const label = TILE_CALC_LABELS[tab];
    toast({
      title:
        language === 'ur'
          ? `یہ چھوٹی ٹائل ${label.ur} کے لیے موجود نہیں ہے`
          : `This small tile is not available for ${label.en}`,
      description:
        language === 'ur'
          ? 'یہ ٹائل صرف بارہ چوبیس کی ہے، اس سے یہ چیز نہیں بن سکتی۔'
          : 'This tile is only 12×24, so it cannot be used for this.',
    });
  };

  // If the page was opened (e.g. by the voice assistant or a link) asking
  // for a calculator this tile cannot be used in, it opens on Simple
  // instead — and the message is shown once so the customer knows why.
  const initialTabWasRestricted = useRef(isRestrictedCalc(initialTab));
  useEffect(() => {
    if (!lockedType && initialTabWasRestricted.current) {
      initialTabWasRestricted.current = false;
      showTileMessage(initialTab);
    }
    // Once on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCalculation = (data: {
    total: number;
    details: any;
    variant?: MarbleVariant;
  }) => {
    // Backstop: a 12x24 4-sutar tile can never enter a kitchen / vanity /
    // stairs / window-sill quotation, even if the calculator was opened
    // another way. The tabs are greyed out for it; this blocks the save.
    if (isTileMaterial && RESTRICTED_TILE_CALCS.includes(activeCalc)) {
      showTileMessage(activeCalc);
      return;
    }
    const notes = customerNotes.trim();
    onSave({
      total: data.total,
      variant: data.variant || validVariant,
      type: activeCalc,
      details: {
        ...(data.details || {}),
        // The customer's own requirements ride along with the saved item,
        // so the order (and admin) shows what was asked for.
        customerNotes: notes || undefined,
      },
    });

    const tabMeta = CALCULATOR_TABS.find((t) => t.id === activeCalc);
    const label =
      language === 'ur' ? tabMeta?.labelUr || activeCalc : tabMeta?.labelEn || activeCalc;
    setSavedNotice({
      calcLabel: label,
      total: Math.round(data.total || 0),
    });
  };

  const commonProps = {
    marble,
    variant: validVariant,
    initialState,
    onSave: handleSaveCalculation,
    onCancel: () => {
      setSavedNotice(null);
      onCancel();
    },
  };

  return (
    <div className="space-y-3">
      {/* One compact tab row — a single tidy row, not a scattered grid. */}
      {!lockedType && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {CALCULATOR_TABS.map((tab) => {
            const IconComp = tab.icon;
            const isActive = activeCalc === tab.id;
            const restricted = isRestrictedCalc(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                aria-disabled={restricted || undefined}
                onClick={() => {
                  if (restricted) {
                    showTileMessage(tab.id);
                    return;
                  }
                  setActiveCalc(tab.id);
                  setSavedNotice(null);
                }}
                className={cn(
                  'flex flex-col items-center justify-center text-center px-3 py-2 rounded-xl border-2 transition-all min-w-[92px] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  restricted
                    ? 'bg-muted/40 text-muted-foreground border-border opacity-60 cursor-not-allowed'
                    : isActive
                      ? 'bg-primary text-primary-foreground border-primary shadow-md cursor-pointer'
                      : 'bg-card text-foreground border-border hover:border-primary/60 hover:bg-muted/40 cursor-pointer'
                )}
              >
                <IconComp
                  className={cn(
                    'w-5 h-5 mb-1 shrink-0',
                    restricted
                      ? 'text-muted-foreground'
                      : isActive
                        ? 'text-primary-foreground'
                        : 'text-primary'
                  )}
                />
                <span className="text-xs font-extrabold leading-tight whitespace-nowrap">
                  {language === 'ur' ? tab.labelUr : tab.labelEn}
                </span>
                {restricted && (
                  <span className="text-[10px] leading-tight font-bold text-muted-foreground">
                    {language === 'ur' ? 'اس کے لیے نہیں' : 'Not for this'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Customer's requirements (فرمائشیں) — one simple box: what the
          customer asked for, written down in their own words. */}
      {showNotes && (
        <div className="rounded-xl border border-border bg-muted/30 px-3 py-2.5">
          <label
            htmlFor="customer-notes"
            className="block text-xs sm:text-sm font-extrabold text-foreground"
          >
            {language === 'ur'
              ? 'گاہک کی فرمائشیں — گاہک نے جو کہا، یہاں لکھیں'
              : 'Customer requirements — write down what the customer asked for'}
          </label>
          <textarea
            id="customer-notes"
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            rows={2}
            placeholder={
              language === 'ur'
                ? 'مثلاً: سیڑھیوں پر لٹک چاہیے، کچن میں سنک بائیں طرف…'
                : 'e.g. latak on the stairs, sink on the left of the kitchen…'
            }
            className="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary resize-y"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {language === 'ur'
              ? 'یہ باتیں محفوظ ہونے والے آرڈر کے ساتھ لگ جاتی ہیں۔'
              : 'These notes are saved along with the order.'}
          </p>
        </div>
      )}

      {/* Interactive Voiceover & Step-by-Step Guide */}
      <CalculatorVoiceGuide
        calculatorType={activeCalc as GuidedCalculatorType}
        containerRef={calcBodyRef}
      />

      {/* Saved Confirmation Bar */}
      {savedNotice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="font-extrabold text-sm text-foreground">
              {language === 'ur'
                ? `${savedNotice.calcLabel} آپ کے کوٹیشن میں محفوظ ہو گیا — PKR ${savedNotice.total.toLocaleString()}`
                : `${savedNotice.calcLabel} Saved to Quotation — PKR ${savedNotice.total.toLocaleString()}`}
            </p>
          </div>
          {onViewQuotation && (
            <Button
              type="button"
              onClick={onViewQuotation}
              className="min-h-[40px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 gap-2"
            >
              <span>{language === 'ur' ? 'مکمل کوٹیشن اور آرڈر' : 'Open Full Quotation'}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          )}
        </div>
      )}

      {/* Active Calculator Workspace */}
      <div
        ref={calcBodyRef}
        className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden p-2 sm:p-4"
      >
        {activeCalc === 'simple' && (
          <SimpleCalculator key={`simple-${validVariant.id}`} {...commonProps} />
        )}
        {activeCalc === 'kitchen' && (
          <KitchenDesigner key={`kitchen-${validVariant.id}`} {...commonProps} />
        )}
        {activeCalc === 'vanity' && (
          <VanityDesigner key={`vanity-${validVariant.id}`} {...commonProps} />
        )}
        {activeCalc === 'stairs' && (
          <StairDesigner key={`stairs-${validVariant.id}`} {...commonProps} />
        )}
        {activeCalc === 'window-sill' && (
          <OrderForm
            key={`window-sill-${validVariant.id}`}
            {...commonProps}
            applicationType="window-sill"
          />
        )}
        {activeCalc === 'floor' && (
          <FloorPlanner key={`floor-${validVariant.id}`} {...commonProps} />
        )}
      </div>
    </div>
  );
}
