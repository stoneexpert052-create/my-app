'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Bath,
  Calculator,
  CheckCircle2,
  ChefHat,
  DraftingCompass,
  Plus,
  Receipt,
  Ruler,
  Scissors,
  Wind,
} from 'lucide-react';
import type { Marble, MarbleVariant } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SimpleCalculator } from '@/components/simple-calculator';
import { useToast } from '@/hooks/use-toast';
import type { BillRow, CutPartInput, UnitType } from './types';
import { PART_PALETTE } from './optimizer-engine';

const CalcLoader = () => (
  <div className="p-8 text-center text-xs text-muted-foreground animate-pulse">
    کیلکولیٹر لوڈ ہو رہا ہے...
  </div>
);

const KitchenDesigner = dynamic(
  () => import('@/components/kitchen-designer').then((m) => m.KitchenDesigner),
  { ssr: false, loading: CalcLoader }
);
const VanityDesigner = dynamic(
  () => import('@/components/vanity-designer').then((m) => m.VanityDesigner),
  { ssr: false, loading: CalcLoader }
);
const StairDesigner = dynamic(
  () => import('@/components/stair-designer').then((m) => m.StairDesigner),
  { ssr: false, loading: CalcLoader }
);
const OrderForm = dynamic(
  () => import('@/components/order-form').then((m) => m.OrderForm),
  { ssr: false, loading: CalcLoader }
);
const FloorPlanner = dynamic(
  () => import('@/components/floor-planner').then((m) => m.FloorPlanner),
  { ssr: false, loading: CalcLoader }
);

export type EmbeddedCalcType = 'simple' | 'kitchen' | 'vanity' | 'stairs' | 'window-sill' | 'floor';

const CALC_TABS: Array<{
  id: EmbeddedCalcType;
  labelUr: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'simple', labelUr: 'سادہ ایریا', labelEn: 'Simple', icon: Calculator },
  { id: 'kitchen', labelUr: 'کچن کاؤنٹر', labelEn: 'Kitchen', icon: ChefHat },
  { id: 'vanity', labelUr: 'وینٹی', labelEn: 'Vanity', icon: Bath },
  { id: 'stairs', labelUr: 'سیڑھیاں', labelEn: 'Stairs', icon: DraftingCompass },
  { id: 'window-sill', labelUr: 'کھڑکی سِل', labelEn: 'Window Sill', icon: Wind },
  { id: 'floor', labelUr: 'فلور / کمرے', labelEn: 'Floor', icon: Ruler },
];

interface SavedCalcEntry {
  id: string;
  calcType: EmbeddedCalcType;
  calcLabel: string;
  marbleName: string;
  areaSqFt: number;
  ratePerSqFt: number;
  totalPKR: number;
  dimensionsSummary: string;
  extractedParts: CutPartInput[];
}

interface CalculatorBridgeProps {
  marbles: Marble[];
  activeMaterialName: string;
  activeRatePerSqFt: number;
  unit: UnitType;
  onAddBillRow: (row: BillRow) => void;
  onAddCutParts: (parts: CutPartInput[]) => void;
  onOpenBillTab: () => void;
}

function extractAreaAndPartsFromCalc(
  calcType: EmbeddedCalcType,
  marbleName: string,
  total: number,
  details: any,
  variantPrice: number
): { areaSqFt: number; dimensionsSummary: string; parts: CutPartInput[] } {
  const rate = Math.max(1, Number(variantPrice) || 1);
  const parts: CutPartInput[] = [];

  // Try to read direct area fields returned by existing Stone Expert calculators
  const rawArea =
    Number(details?.totalArea) ||
    Number(details?.totalSqFt) ||
    Number(details?.areaSqFt) ||
    Number(details?.slabAreaSqFt) ||
    Number(details?.totalMarbleArea) ||
    0;

  let areaSqFt = rawArea > 0 ? rawArea : total > 0 ? Number((total / rate).toFixed(2)) : 0;
  let dimensionsSummary = 'Calculated Size';

  if (calcType === 'simple') {
    const l = Number(details?.length) || 0;
    const w = Number(details?.width) || 0;
    const u = details?.selectedUnit || 'feet';
    if (l > 0 && w > 0) {
      dimensionsSummary = `${l} × ${w} ${u}`;
      const factor = u === 'feet' ? 12 : u === 'cm' ? 1 / 2.54 : u === 'mm' ? 1 / 25.4 : 1;
      parts.push({
        id: `calc-simple-${Date.now()}`,
        label: `${marbleName} (${dimensionsSummary})`,
        length: Math.max(6, Math.round(l * factor)),
        width: Math.max(6, Math.round(w * factor)),
        quantity: 1,
        allowRotation: true,
        priority: 'high',
        color: PART_PALETTE[0],
      });
    }
  } else if (calcType === 'stairs') {
    const steps = Number(details?.steps || details?.numSteps || details?.stepCount) || 14;
    const stepL = Number(details?.stepLength || details?.length) || 42;
    const stepW = Number(details?.stepWidth || details?.treadWidth) || 12;
    dimensionsSummary = `${steps} Steps (${stepL}" × ${stepW}")`;
    parts.push({
      id: `calc-stair-step-${Date.now()}`,
      label: `Stair Step — ${marbleName}`,
      length: stepL,
      width: stepW,
      quantity: steps,
      allowRotation: true,
      installZone: 'stairs',
      priority: 'high',
      color: PART_PALETTE[1],
    });
    parts.push({
      id: `calc-stair-riser-${Date.now()}`,
      label: `Stair Riser — ${marbleName}`,
      length: stepL,
      width: Number(details?.riserHeight) || 6,
      quantity: steps,
      allowRotation: true,
      installZone: 'stairs',
      priority: 'normal',
      color: PART_PALETTE[2],
    });
  } else if (calcType === 'kitchen') {
    dimensionsSummary = `${areaSqFt.toFixed(1)} sq.ft Kitchen Counter`;
    const mainLen = Number(details?.counterLength || details?.length) || 96;
    const mainWid = Number(details?.counterWidth || details?.width) || 24;
    parts.push({
      id: `calc-kitchen-${Date.now()}`,
      label: `Kitchen Counter — ${marbleName}`,
      length: mainLen > 20 ? mainLen : mainLen * 12,
      width: mainWid > 10 ? mainWid : mainWid * 12,
      quantity: 1,
      allowRotation: false,
      installZone: 'counter',
      priority: 'high',
      color: PART_PALETTE[2],
    });
  } else if (calcType === 'vanity') {
    dimensionsSummary = `${areaSqFt.toFixed(1)} sq.ft Vanity Top`;
    parts.push({
      id: `calc-vanity-${Date.now()}`,
      label: `Vanity Top — ${marbleName}`,
      length: Number(details?.length) || 48,
      width: Number(details?.width) || 22,
      quantity: Number(details?.quantity) || 1,
      allowRotation: false,
      installZone: 'counter',
      priority: 'high',
      color: PART_PALETTE[3],
    });
  } else if (calcType === 'window-sill') {
    dimensionsSummary = `${areaSqFt.toFixed(1)} sq.ft Window Sills`;
    parts.push({
      id: `calc-sill-${Date.now()}`,
      label: `Window Sill — ${marbleName}`,
      length: 48,
      width: 10,
      quantity: Math.max(1, Math.round(areaSqFt / 3.33)),
      allowRotation: true,
      priority: 'normal',
      color: PART_PALETTE[4],
    });
  } else if (calcType === 'floor') {
    dimensionsSummary = `${areaSqFt.toFixed(1)} sq.ft Floor Rooms`;
    const tileCount = Math.max(1, Math.ceil(areaSqFt / 8));
    parts.push({
      id: `calc-floor-${Date.now()}`,
      label: `Floor Slab 24×48 — ${marbleName}`,
      length: 48,
      width: 24,
      quantity: Math.min(100, tileCount),
      allowRotation: true,
      installZone: 'floor',
      priority: 'high',
      color: PART_PALETTE[5],
    });
  }

  if (areaSqFt <= 0) areaSqFt = 1;
  return { areaSqFt: Number(areaSqFt.toFixed(2)), dimensionsSummary, parts };
}

export function CalculatorBridge({
  marbles,
  activeMaterialName,
  activeRatePerSqFt,
  onAddBillRow,
  onAddCutParts,
  onOpenBillTab,
}: CalculatorBridgeProps) {
  const { toast } = useToast();
  const [activeCalc, setActiveCalc] = useState<EmbeddedCalcType>('simple');
  const [selectedMarbleId, setSelectedMarbleId] = useState<string>(marbles[0]?.id || 'custom');
  const [customRate, setCustomRate] = useState<number>(activeRatePerSqFt || 450);
  const [searchQuery, setSearchQuery] = useState('');
  const [savedEntries, setSavedEntries] = useState<SavedCalcEntry[]>([]);

  const filteredMarbles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return marbles.slice(0, 60);
    return marbles.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 60);
  }, [marbles, searchQuery]);

  const activeMarble = useMemo<Marble>(() => {
    const found = marbles.find((m) => m.id === selectedMarbleId);
    if (found) return found;
    return {
      id: 'custom-slab-stone',
      name: activeMaterialName || 'Custom Stone / Marble',
      materialType: 'Marble',
      origin: 'Local',
      imageUrl: '/icon-192.png',
      variants: [
        {
          id: 'custom-v1',
          size: 'Standard Slab',
          thickness: '20mm (6-Sutar)',
          price: customRate || 450,
        },
      ],
    };
  }, [marbles, selectedMarbleId, activeMaterialName, customRate]);

  const activeVariant = useMemo<MarbleVariant>(() => {
    const v = activeMarble.variants?.[0];
    if (v) {
      return customRate > 0 && selectedMarbleId === 'custom'
        ? { ...v, price: customRate }
        : v;
    }
    return {
      id: `${activeMarble.id}-default`,
      size: 'Standard',
      thickness: '20mm',
      price: customRate || 450,
    };
  }, [activeMarble, customRate, selectedMarbleId]);

  const handleCalculatorSave = (data: {
    total: number;
    details: any;
    variant?: MarbleVariant;
  }) => {
    const usedVariant = data.variant || activeVariant;
    const rate = Number(usedVariant?.salePrice || usedVariant?.price || customRate || 450);
    const tabMeta = CALC_TABS.find((t) => t.id === activeCalc);
    const calcLabel = tabMeta ? `${tabMeta.labelUr} (${tabMeta.labelEn})` : activeCalc;

    const { areaSqFt, dimensionsSummary, parts } = extractAreaAndPartsFromCalc(
      activeCalc,
      activeMarble.name,
      Math.round(data.total || 0),
      data.details,
      rate
    );

    const entry: SavedCalcEntry = {
      id: `calc-entry-${Date.now()}`,
      calcType: activeCalc,
      calcLabel,
      marbleName: activeMarble.name,
      areaSqFt,
      ratePerSqFt: rate,
      totalPKR: Math.round(data.total || areaSqFt * rate),
      dimensionsSummary,
      extractedParts: parts,
    };

    setSavedEntries((prev) => [entry, ...prev]);

    // Auto-add directly into Tabular Bill so user gets instant value!
    onAddBillRow({
      id: `bill-calc-${Date.now()}`,
      description: `${activeMarble.name} — ${calcLabel}`,
      dimensions: dimensionsSummary,
      quantity: 1,
      areaSqFt,
      ratePerSqFt: Math.round(entry.totalPKR / Math.max(0.1, areaSqFt)),
      rowAdjustment: 0,
      source: 'calculator',
    });

    toast({
      title: 'حساب مکمل ہو کر ٹیبل بل میں شامل ہو گیا!',
      description: `${activeMarble.name} (${calcLabel}) — PKR ${entry.totalPKR.toLocaleString('en-US')}`,
    });
  };

  const commonProps = {
    marble: activeMarble,
    variant: activeVariant,
    initialState: null as any,
    onSave: handleCalculatorSave,
    onCancel: () => {},
  };

  return (
    <div className="w-full max-w-full min-w-0 space-y-4">
      {/* Stone Picker + Calculator Type Selector */}
      <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-bold text-muted-foreground block">
              پتھر تلاش کریں (Search Stone)
            </label>
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ماربل یا گرینائٹ کا نام..."
              className="h-9 text-xs"
            />
          </div>
          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-bold text-muted-foreground block">
              پتھر منتخب کریں (Select Material)
            </label>
            <select
              value={selectedMarbleId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedMarbleId(id);
                const found = marbles.find((m) => m.id === id);
                if (found?.variants?.[0]?.price) {
                  setCustomRate(Number(found.variants[0].price));
                }
              }}
              className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground"
            >
              <option value="custom">
                موجودہ سلیب ({activeMaterialName || 'Custom Stone'})
              </option>
              {filteredMarbles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} — PKR {Number(m.variants?.[0]?.price || 0).toLocaleString('en-US')}/sq.ft
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-muted-foreground block">
              کسٹم ریٹ (PKR / sq.ft)
            </label>
            <Input
              type="number"
              min={0}
              value={customRate || ''}
              onChange={(e) => setCustomRate(Number(e.target.value))}
              className="h-9 text-xs font-mono tabular-nums"
            />
          </div>
        </div>

        {/* 6 Crisp Calculator Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {CALC_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeCalc === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCalc(tab.id)}
                className={`px-2.5 py-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs'
                    : 'bg-muted/30 text-foreground border-border hover:bg-muted'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{tab.labelUr}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Saved Results Strip — Push to Bill or Cutting Optimizer */}
      {savedEntries.length > 0 && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>محفوظ کردہ حساب ({savedEntries.length}) — ٹیبل بل میں شامل ہو چکے ہیں</span>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={onOpenBillTab}
              className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>ٹیبل بل دیکھیں (View Bill)</span>
            </Button>
          </div>
          <div className="space-y-1.5">
            {savedEntries.slice(0, 4).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card border border-border px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-foreground">{entry.marbleName}</span>
                  <span className="text-muted-foreground"> · {entry.calcLabel} · {entry.dimensionsSummary}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                    PKR {entry.totalPKR.toLocaleString('en-US')}
                  </span>
                  {entry.extractedParts.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onAddCutParts(entry.extractedParts);
                        toast({
                          title: 'سائز کٹنگ آپٹیمائزر میں شامل ہو گئے',
                          description: `${entry.extractedParts.length} پیس گروپ کٹنگ لسٹ میں بھیج دیے گئے۔`,
                        });
                      }}
                      className="h-7 text-[11px] font-bold gap-1"
                    >
                      <Scissors className="h-3 w-3" />
                      <span>کٹنگ میں بھیجیں</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onAddBillRow({
                        id: `bill-calc-dup-${Date.now()}`,
                        description: `${entry.marbleName} — ${entry.calcLabel}`,
                        dimensions: entry.dimensionsSummary,
                        quantity: 1,
                        areaSqFt: entry.areaSqFt,
                        ratePerSqFt: Math.round(entry.totalPKR / Math.max(0.1, entry.areaSqFt)),
                        rowAdjustment: 0,
                        source: 'calculator',
                      });
                      toast({ title: 'دوبارہ بل میں شامل ہو گیا' });
                    }}
                    className="h-7 text-[11px] font-bold gap-1"
                  >
                    <Plus className="h-3 w-3" />
                    <span>بل</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Embedded Live Calculator Frame (strictly viewport-contained) */}
      <div className="w-full max-w-full min-w-0 rounded-xl border border-border bg-card p-2 sm:p-4 overflow-x-hidden">
        {activeCalc === 'simple' && (
          <SimpleCalculator key={`emb-simple-${activeMarble.id}-${activeVariant.price}`} {...commonProps} />
        )}
        {activeCalc === 'kitchen' && (
          <KitchenDesigner key={`emb-kitchen-${activeMarble.id}-${activeVariant.price}`} {...commonProps} />
        )}
        {activeCalc === 'vanity' && (
          <VanityDesigner key={`emb-vanity-${activeMarble.id}-${activeVariant.price}`} {...commonProps} />
        )}
        {activeCalc === 'stairs' && (
          <StairDesigner key={`emb-stairs-${activeMarble.id}-${activeVariant.price}`} {...commonProps} />
        )}
        {activeCalc === 'window-sill' && (
          <OrderForm
            key={`emb-sill-${activeMarble.id}-${activeVariant.price}`}
            {...commonProps}
            applicationType="window-sill"
          />
        )}
        {activeCalc === 'floor' && (
          <FloorPlanner key={`emb-floor-${activeMarble.id}-${activeVariant.price}`} {...commonProps} />
        )}
      </div>
    </div>
  );
}
