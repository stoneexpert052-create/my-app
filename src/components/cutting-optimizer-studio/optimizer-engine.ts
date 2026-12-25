import type {
  CutPartInput,
  CutStep,
  DefectZone,
  EdgeFinishes,
  EdgeProfileType,
  FreeRect,
  OptimizationStrategy,
  OptimizationSummary,
  OptimizedSlabResult,
  PlacedPiece,
  StockSlabConfig,
  StockTexturePreset,
  UnitType,
} from './types';

export const PART_PALETTE = [
  '#0284C7',
  '#0F766E',
  '#D97706',
  '#4F46E5',
  '#059669',
  '#DC2626',
  '#7C3AED',
  '#0369A1',
  '#B45309',
  '#0D9488',
];

export const STOCK_SLAB_TEXTURES: StockTexturePreset[] = [
  {
    id: 'preset-calacatta-white',
    labelUr: 'کالا کاٹا / زیارت سفید',
    labelEn: 'Calacatta White',
    imageUrl: '/images/slabs/calacatta-white.jpg',
    defaultRatePerSqFt: 580,
    edgeColor: '#c9c4ba',
    edgeHighlight: '#e8e4dc',
    baseColor: '#d9d5cd',
    category: 'Marble',
  },
  {
    id: 'preset-black-gold',
    labelUr: 'بلیک اینڈ گولڈ (پورٹرورو)',
    labelEn: 'Black & Gold',
    imageUrl: '/images/slabs/black-gold.jpg',
    defaultRatePerSqFt: 650,
    edgeColor: '#1f1d1a',
    edgeHighlight: '#4a4337',
    baseColor: '#181818',
    category: 'Marble',
  },
  {
    id: 'preset-botticino-cream',
    labelUr: 'بوٹیچینو کریم',
    labelEn: 'Botticino Cream',
    imageUrl: '/images/slabs/botticino-cream.jpg',
    defaultRatePerSqFt: 420,
    edgeColor: '#bca98d',
    edgeHighlight: '#dac9b0',
    baseColor: '#ccbba0',
    category: 'Marble',
  },
  {
    id: 'preset-emerald-granite',
    labelUr: 'ایمرالڈ گرین گرینائٹ',
    labelEn: 'Emerald Granite',
    imageUrl: '/images/slabs/emerald-granite.jpg',
    defaultRatePerSqFt: 720,
    edgeColor: '#1c2b27',
    edgeHighlight: '#365048',
    baseColor: '#1a2723',
    category: 'Granite',
  },
  {
    id: 'preset-emperador-brown',
    labelUr: 'ایمپریڈور براؤن',
    labelEn: 'Dark Emperador',
    imageUrl: '/images/slabs/emperador-brown.jpg',
    defaultRatePerSqFt: 540,
    edgeColor: '#453226',
    edgeHighlight: '#6b4f3d',
    baseColor: '#3a291f',
    category: 'Marble',
  },
];

export const STRATEGY_META: Record<
  OptimizationStrategy,
  { labelUr: string; labelEn: string; descUr: string }
> = {
  auto: {
    labelUr: 'آٹو بیسٹ (کم ویسٹ)',
    labelEn: 'Auto Best',
    descUr: 'خودکار طور پر سب سے کم ضیاع والا نقشہ چنتا ہے',
  },
  balanced: {
    labelUr: 'بیسٹ فٹ (متوازن)',
    labelEn: 'Best Fit',
    descUr: 'بچنے والے ٹکڑوں کو بڑا اور کارآمد رکھتا ہے',
  },
  guillotine_long: {
    labelUr: 'سیدھی لمبی کٹائی',
    labelEn: 'Long Rip Cuts',
    descUr: 'لمبائی کے رخ سیدھی مشین کٹائی کے لیے بہترین',
  },
  guillotine_short: {
    labelUr: 'سیدھی چوڑی کٹائی',
    labelEn: 'Cross Cuts',
    descUr: 'چوڑائی کے رخ سیدھی کٹائی (سیڑھیوں کے لیے بہترین)',
  },
  vein_lock: {
    labelUr: 'رگ / وین لاک',
    labelEn: 'Vein Lock',
    descUr: 'تمام پیس ایک ہی رگ کے رخ میں رکھتا ہے (گھماتا نہیں)',
  },
};

export const EDGE_PROFILE_META: Record<
  EdgeProfileType,
  { labelUr: string; labelEn: string; shortCode: string; ratePerRft: number; stroke: string }
> = {
  none: { labelUr: 'کوئی نہیں (کچا کنارا)', labelEn: 'Raw', shortCode: '-', ratePerRft: 0, stroke: 'transparent' },
  flat_polish: { labelUr: 'فلیٹ پالش', labelEn: 'Flat Polish', shortCode: 'FP', ratePerRft: 45, stroke: '#38bdf8' },
  half_bullnose: { labelUr: 'ہاف بلنوز / گولا', labelEn: 'Half Bullnose', shortCode: 'HB', ratePerRft: 75, stroke: '#f59e0b' },
  full_bullnose: { labelUr: 'فل بلنوز / ڈبل گولا', labelEn: 'Full Bullnose', shortCode: 'FB', ratePerRft: 110, stroke: '#fb923c' },
  chamfer: { labelUr: 'چیمفر / بیول', labelEn: 'Chamfer', shortCode: 'CH', ratePerRft: 60, stroke: '#a78bfa' },
  molding: { labelUr: 'ڈبل مولڈنگ / گوٹ', labelEn: 'Double Molding', shortCode: 'DM', ratePerRft: 140, stroke: '#34d399' },
  latak: { labelUr: 'مائٹرڈ لٹک / ایپرن', labelEn: 'Mitred Latak', shortCode: 'LT', ratePerRft: 180, stroke: '#f43f5e' },
};

export function getDefaultEdgeFinishes(): EdgeFinishes {
  return { top: 'none', right: 'none', bottom: 'none', left: 'none' };
}

const UNIT_TO_INCHES: Record<UnitType, number> = {
  in: 1,
  ft: 12,
  mm: 1 / 25.4,
  cm: 1 / 2.54,
};

export function toSqFt(areaInSelectedUnit: number, unit: UnitType): number {
  const factor = UNIT_TO_INCHES[unit] || 1;
  return (areaInSelectedUnit * factor * factor) / 144;
}

export function toFt(linearInSelectedUnit: number, unit: UnitType): number {
  const factor = UNIT_TO_INCHES[unit] || 1;
  return (linearInSelectedUnit * factor) / 12;
}

export function formatDim(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) return '0';
  return Number(n.toFixed(decimals)).toString();
}

export function convertLinearValue(value: number, from: UnitType, to: UnitType): number {
  if (!Number.isFinite(value) || value === 0 || from === to) return value;
  const inches = value * (UNIT_TO_INCHES[from] || 1);
  const target = inches / (UNIT_TO_INCHES[to] || 1);
  return Number(target.toFixed(2));
}

export function calcPieceEdgeRftAndCost(
  piece: { width: number; height: number; edgeFinishes?: EdgeFinishes },
  unit: UnitType
): { polishRft: number; polishCostPKR: number } {
  const ef = piece.edgeFinishes;
  if (!ef) return { polishRft: 0, polishCostPKR: 0 };
  const sides: Array<[EdgeProfileType, number]> = [
    [ef.top, piece.width],
    [ef.bottom, piece.width],
    [ef.left, piece.height],
    [ef.right, piece.height],
  ];
  let rft = 0;
  let cost = 0;
  for (const [profile, len] of sides) {
    if (profile && profile !== 'none' && len > 0) {
      const lenFt = toFt(len, unit);
      rft += lenFt;
      cost += lenFt * (EDGE_PROFILE_META[profile]?.ratePerRft || 0);
    }
  }
  return { polishRft: rft, polishCostPKR: Math.round(cost) };
}

interface RawRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Subtract defect/crack rectangles from the initial usable slab region
 * by splitting into maximal non-overlapping horizontal/vertical strips.
 */
function subtractDefectsFromRect(base: RawRect, defects: DefectZone[], kerf: number): RawRect[] {
  if (!defects || defects.length === 0) return [base];

  let rects: RawRect[] = [base];
  for (const d of defects) {
    const dx1 = d.x - kerf * 0.5;
    const dy1 = d.y - kerf * 0.5;
    const dx2 = d.x + d.width + kerf * 0.5;
    const dy2 = d.y + d.height + kerf * 0.5;

    const nextRects: RawRect[] = [];
    for (const r of rects) {
      const rx1 = r.x;
      const ry1 = r.y;
      const rx2 = r.x + r.width;
      const ry2 = r.y + r.height;

      const overlaps = rx1 < dx2 - 1e-6 && rx2 > dx1 + 1e-6 && ry1 < dy2 - 1e-6 && ry2 > dy1 + 1e-6;
      if (!overlaps) {
        nextRects.push(r);
        continue;
      }

      // Split into up to 4 non-overlapping slabs around the defect zone
      const topH = Math.min(ry2, dy1) - ry1;
      if (topH > 0.5) {
        nextRects.push({ x: rx1, y: ry1, width: r.width, height: topH });
      }
      const botY = Math.max(ry1, dy2);
      const botH = ry2 - botY;
      if (botH > 0.5) {
        nextRects.push({ x: rx1, y: botY, width: r.width, height: botH });
      }
      const midY1 = Math.max(ry1, dy1);
      const midY2 = Math.min(ry2, dy2);
      const midH = midY2 - midY1;
      if (midH > 0.5) {
        const leftW = Math.min(rx2, dx1) - rx1;
        if (leftW > 0.5) {
          nextRects.push({ x: rx1, y: midY1, width: leftW, height: midH });
        }
        const rightX = Math.max(rx1, dx2);
        const rightW = rx2 - rightX;
        if (rightW > 0.5) {
          nextRects.push({ x: rightX, y: midY1, width: rightW, height: midH });
        }
      }
    }
    rects = nextRects;
  }

  return rects.filter((r) => r.width > 1 && r.height > 1);
}

/**
 * Derive an ordered, de-duplicated guillotine saw-cut guide for a slab.
 */
function generateCutSteps(
  placedPieces: PlacedPiece[],
  slabL: number,
  slabW: number,
  usableX: number,
  usableY: number,
  kerf: number,
  unit: UnitType
): CutStep[] {
  if (placedPieces.length === 0) return [];
  const rawCuts: Array<{ axis: 'vertical' | 'horizontal'; coord: number; start: number; end: number }> = [];
  const eps = 0.08;
  const maxX = slabL - usableX;
  const maxY = slabW - usableY;

  for (const p of placedPieces) {
    // Vertical cuts at piece left/right if inside usable area
    if (p.x > usableX + eps) {
      rawCuts.push({ axis: 'vertical', coord: p.x - kerf * 0.5, start: p.y, end: p.y + p.height });
    }
    if (p.x + p.width < maxX - eps) {
      rawCuts.push({ axis: 'vertical', coord: p.x + p.width + kerf * 0.5, start: p.y, end: p.y + p.height });
    }
    // Horizontal cuts at piece top/bottom if inside usable area
    if (p.y > usableY + eps) {
      rawCuts.push({ axis: 'horizontal', coord: p.y - kerf * 0.5, start: p.x, end: p.x + p.width });
    }
    if (p.y + p.height < maxY - eps) {
      rawCuts.push({ axis: 'horizontal', coord: p.y + p.height + kerf * 0.5, start: p.x, end: p.x + p.width });
    }
  }

  // Merge collinear / adjacent segments
  const mergeAxis = (axis: 'vertical' | 'horizontal') => {
    const items = rawCuts
      .filter((c) => c.axis === axis)
      .sort((a, b) => a.coord - b.coord || a.start - b.start);
    const groups: Array<{ coord: number; segments: Array<[number, number]> }> = [];
    for (const c of items) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(last.coord - c.coord) <= Math.max(0.25, kerf + 0.12)) {
        last.segments.push([c.start, c.end]);
      } else {
        groups.push({ coord: c.coord, segments: [[c.start, c.end]] });
      }
    }

    const merged: Array<{ axis: 'vertical' | 'horizontal'; coord: number; start: number; end: number }> = [];
    for (const g of groups) {
      g.segments.sort((a, b) => a[0] - b[0]);
      let [curS, curE] = g.segments[0];
      for (let i = 1; i < g.segments.length; i++) {
        const [ns, ne] = g.segments[i];
        if (ns <= curE + Math.max(0.5, kerf * 2)) {
          curE = Math.max(curE, ne);
        } else {
          merged.push({ axis, coord: g.coord, start: curS, end: curE });
          curS = ns;
          curE = ne;
        }
      }
      merged.push({ axis, coord: g.coord, start: curS, end: curE });
    }
    return merged;
  };

  const ordered = [...mergeAxis('horizontal'), ...mergeAxis('vertical')];
  return ordered.map((c, idx) => {
    const len = Math.max(0, c.end - c.start);
    const x1 = c.axis === 'vertical' ? c.coord : c.start;
    const y1 = c.axis === 'vertical' ? c.start : c.coord;
    const x2 = c.axis === 'vertical' ? c.coord : c.end;
    const y2 = c.axis === 'vertical' ? c.end : c.coord;
    return {
      stepNumber: idx + 1,
      axis: c.axis,
      x1,
      y1,
      x2,
      y2,
      lengthInUnit: len,
      lengthFt: toFt(len, unit),
      note:
        c.axis === 'horizontal'
          ? `افقی کٹائی (${formatDim(c.coord)} ${unit} پر)`
          : `عمودی کٹائی (${formatDim(c.coord)} ${unit} پر)`,
    };
  });
}

export interface RunOptimizationOptions {
  strategy?: OptimizationStrategy;
  defectZones?: DefectZone[];
}

function runSingleStrategy(
  slabConfig: StockSlabConfig,
  parts: CutPartInput[],
  unit: UnitType,
  strategy: Exclude<OptimizationStrategy, 'auto'>,
  defectZones: DefectZone[]
): OptimizationSummary {
  const slabL = Math.max(1, Number(slabConfig.length) || 0);
  const slabW = Math.max(1, Number(slabConfig.width) || 0);
  const kerf = Math.max(0, Number(slabConfig.kerf) || 0);
  const trim = Math.max(0, Number(slabConfig.edgeTrim) || 0);
  const minOffL = Math.max(0, Number(slabConfig.minOffcutLength) || 12);
  const minOffW = Math.max(0, Number(slabConfig.minOffcutWidth) || 12);
  const availableSlabs = Math.max(1, Math.min(100, Math.floor(Number(slabConfig.quantity) || 1)));
  const rate = Math.max(0, Number(slabConfig.ratePerSqFt) || 0);

  if (slabConfig.length <= 0 || slabConfig.width <= 0) {
    return {
      slabs: [],
      unplacedPieces: [],
      totalSlabsUsed: 0,
      totalSlabsAvailable: availableSlabs,
      extraSlabsNeeded: 0,
      totalPiecesRequested: 0,
      totalPiecesPlaced: 0,
      totalSlabAreaSqFt: 0,
      totalUsedAreaSqFt: 0,
      totalUsableOffcutAreaSqFt: 0,
      totalScrapWasteAreaSqFt: 0,
      overallYieldPercent: 0,
      overallWastePercent: 0,
      estimatedTotalSlabCostPKR: 0,
      estimatedNetUsedCostPKR: 0,
      estimatedWasteCostPKR: 0,
      totalCutRft: 0,
      totalPolishRft: 0,
      estimatedPolishCostPKR: 0,
      strategyUsed: strategy,
    };
  }

  interface ExpandedItem {
    instanceId: string;
    partId: string;
    pieceIndex: number;
    label: string;
    length: number;
    width: number;
    allowRotation: boolean;
    isMirroredBookmatch: boolean;
    bookmatchTag?: string;
    priority: 'high' | 'normal';
    color: string;
    edgeFinishes?: EdgeFinishes;
    notes?: string;
  }

  const expanded: ExpandedItem[] = [];
  parts.forEach((p, idx) => {
    const qty = Math.max(0, Math.min(300, Math.floor(Number(p.quantity) || 0)));
    const l = Number(p.length) || 0;
    const w = Number(p.width) || 0;
    if (qty <= 0 || l <= 0 || w <= 0) return;
    const color = p.color || PART_PALETTE[idx % PART_PALETTE.length];
    const forceVeinLock = strategy === 'vein_lock';
    for (let i = 1; i <= qty; i++) {
      const isMirrored = !!p.isBookmatchedPair && i % 2 === 0;
      const pairNum = Math.ceil(i / 2);
      expanded.push({
        instanceId: `${p.id}_${i}`,
        partId: p.id,
        pieceIndex: i,
        label: p.label || `Piece ${idx + 1}`,
        length: l,
        width: w,
        allowRotation: forceVeinLock || p.isBookmatchedPair ? false : !!p.allowRotation,
        isMirroredBookmatch: isMirrored,
        bookmatchTag: p.isBookmatchedPair
          ? isMirrored
            ? `BM-${pairNum}B`
            : `BM-${pairNum}A`
          : undefined,
        priority: p.priority || 'normal',
        color,
        edgeFinishes: p.edgeFinishes,
        notes: p.notes,
      });
    }
  });

  // Sort based on strategy
  expanded.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
    if (strategy === 'guillotine_long') {
      const diffL = Math.max(b.length, b.width) - Math.max(a.length, a.width);
      if (Math.abs(diffL) > 0.001) return diffL;
      return b.length * b.width - a.length * a.width;
    }
    if (strategy === 'guillotine_short') {
      const diffW = Math.min(b.length, b.width) - Math.min(a.length, a.width);
      if (Math.abs(diffW) > 0.001) return diffW;
      return b.length * b.width - a.length * a.width;
    }
    const diffArea = b.length * b.width - a.length * a.width;
    if (Math.abs(diffArea) > 0.001) return diffArea;
    return Math.max(b.length, b.width) - Math.max(a.length, a.width);
  });

  const totalPiecesRequested = expanded.length;
  const unplacedPieces: OptimizationSummary['unplacedPieces'] = [];
  const queue: ExpandedItem[] = [];

  for (const item of expanded) {
    const fitsNormal = item.length <= slabL + 1e-6 && item.width <= slabW + 1e-6;
    const fitsRot = item.allowRotation && item.width <= slabL + 1e-6 && item.length <= slabW + 1e-6;
    if (!fitsNormal && !fitsRot) {
      unplacedPieces.push({
        partId: item.partId,
        label: `${item.label} #${item.pieceIndex}`,
        length: item.length,
        width: item.width,
        reason: `سلیب سائز (${formatDim(slabL)}×${formatDim(slabW)} ${unit}) سے بڑا ہے`,
      });
    } else {
      queue.push(item);
    }
  }

  const slabs: OptimizedSlabResult[] = [];
  const maxSlabsCap = Math.max(availableSlabs, 60);
  let slabIdx = 1;
  let globalPieceNum = 1;

  while (queue.length > 0 && slabIdx <= maxSlabsCap) {
    const needsFullBoundary = queue.some(
      (it) => it.length > slabL - 2 * trim + 1e-6 || it.width > slabW - 2 * trim + 1e-6
    );
    const effTrim = needsFullBoundary ? 0 : trim;
    const usableL = Math.max(0, slabL - 2 * effTrim);
    const usableW = Math.max(0, slabW - 2 * effTrim);

    // Filter defects relevant to this slab (0/undefined = all slabs)
    const activeDefects = defectZones.filter(
      (d) => !d.slabIndex || d.slabIndex === 0 || d.slabIndex === slabIdx
    );

    const freeRects: RawRect[] = subtractDefectsFromRect(
      { x: effTrim, y: effTrim, width: usableL, height: usableW },
      activeDefects,
      kerf
    );
    const placedPieces: PlacedPiece[] = [];
    let localNum = 1;
    let placedAny = true;

    while (placedAny && queue.length > 0) {
      placedAny = false;
      let bestQ = -1;
      let bestR = -1;
      let bestRot = false;
      let bestScore = Infinity;

      for (let q = 0; q < queue.length; q++) {
        const cand = queue[q];
        if (bestQ !== -1 && queue[bestQ].priority === 'high' && cand.priority !== 'high') break;

        for (let r = 0; r < freeRects.length; r++) {
          const rect = freeRects[r];
          const scoreFit = (pw: number, ph: number) => {
            const shortSide = Math.min(rect.width - pw, rect.height - ph);
            const areaFit = rect.width * rect.height - pw * ph;
            if (strategy === 'guillotine_long') {
              return (rect.height - ph) * 800 + shortSide * 200 + rect.y * 2 + rect.x * 0.2;
            }
            if (strategy === 'guillotine_short') {
              return (rect.width - pw) * 800 + shortSide * 200 + rect.x * 2 + rect.y * 0.2;
            }
            return shortSide * 1000 + areaFit * 0.01 + rect.y * 0.1 + rect.x * 0.05;
          };

          if (cand.length <= rect.width + 1e-6 && cand.width <= rect.height + 1e-6) {
            const score = scoreFit(cand.length, cand.width);
            if (score < bestScore) {
              bestScore = score;
              bestQ = q;
              bestR = r;
              bestRot = false;
            }
          }
          if (cand.allowRotation && cand.width <= rect.width + 1e-6 && cand.length <= rect.height + 1e-6) {
            const score = scoreFit(cand.width, cand.length);
            if (score < bestScore) {
              bestScore = score;
              bestQ = q;
              bestR = r;
              bestRot = true;
            }
          }
        }
      }

      if (bestQ !== -1 && bestR !== -1) {
        placedAny = true;
        const chosen = queue.splice(bestQ, 1)[0];
        const rect = freeRects.splice(bestR, 1)[0];
        const pw = bestRot ? chosen.width : chosen.length;
        const ph = bestRot ? chosen.length : chosen.width;

        placedPieces.push({
          instanceId: chosen.instanceId,
          pieceCode: `S${slabIdx}-P${localNum}`,
          globalPieceNumber: globalPieceNum,
          partId: chosen.partId,
          pieceIndex: chosen.pieceIndex,
          label: chosen.label,
          x: rect.x,
          y: rect.y,
          width: pw,
          height: ph,
          originalLength: chosen.length,
          originalWidth: chosen.width,
          rotated: bestRot,
          isMirroredBookmatch: chosen.isMirroredBookmatch,
          bookmatchTag: chosen.bookmatchTag,
          color: chosen.color,
          slabIndex: slabIdx,
          edgeFinishes: chosen.edgeFinishes,
          notes: chosen.notes,
        });
        localNum++;
        globalPieceNum++;

        const remRightW = rect.width - pw - kerf;
        const remBotH = rect.height - ph - kerf;
        const splitHorizontalFirst =
          strategy === 'guillotine_long'
            ? true
            : strategy === 'guillotine_short'
              ? false
              : remRightW * rect.height < rect.width * remBotH;

        if (splitHorizontalFirst) {
          if (remRightW > 0.1) {
            freeRects.push({
              x: rect.x + pw + kerf,
              y: rect.y,
              width: remRightW,
              height: ph,
            });
          }
          if (remBotH > 0.1) {
            freeRects.push({
              x: rect.x,
              y: rect.y + ph + kerf,
              width: rect.width,
              height: remBotH,
            });
          }
        } else {
          if (remBotH > 0.1) {
            freeRects.push({
              x: rect.x,
              y: rect.y + ph + kerf,
              width: pw,
              height: remBotH,
            });
          }
          if (remRightW > 0.1) {
            freeRects.push({
              x: rect.x + pw + kerf,
              y: rect.y,
              width: remRightW,
              height: rect.height,
            });
          }
        }
      }
    }

    if (placedPieces.length === 0) {
      while (queue.length > 0) {
        const leftover = queue.shift()!;
        unplacedPieces.push({
          partId: leftover.partId,
          label: `${leftover.label} #${leftover.pieceIndex}`,
          length: leftover.length,
          width: leftover.width,
          reason:
            activeDefects.length > 0
              ? `کریک / ڈیفیکٹ ایریا کی وجہ سے سلیب پر فٹ نہیں ہو سکا`
              : `سلیب میں فٹ نہیں ہو سکا (${formatDim(slabL)}×${formatDim(slabW)} ${unit})`,
        });
      }
      break;
    }

    const totalSlabAreaSqFt = toSqFt(slabL * slabW, unit);
    const usedAreaSqFt = placedPieces.reduce((s, p) => s + toSqFt(p.width * p.height, unit), 0);
    const classifiedFree: FreeRect[] = freeRects.map((fr) => {
      const fitsMin =
        (fr.width >= minOffL && fr.height >= minOffW) ||
        (fr.height >= minOffL && fr.width >= minOffW);
      return { ...fr, isUsableOffcut: fitsMin };
    });
    const usableOffcutAreaSqFt = classifiedFree
      .filter((f) => f.isUsableOffcut)
      .reduce((s, f) => s + toSqFt(f.width * f.height, unit), 0);
    const scrapWasteAreaSqFt = Math.max(0, totalSlabAreaSqFt - usedAreaSqFt - usableOffcutAreaSqFt);
    const yieldPercent = totalSlabAreaSqFt > 0 ? Math.min(100, (usedAreaSqFt / totalSlabAreaSqFt) * 100) : 0;
    const wastePercent = Math.max(0, 100 - yieldPercent);

    const cutSteps = generateCutSteps(placedPieces, slabL, slabW, effTrim, effTrim, kerf, unit);
    const totalCutRft = cutSteps.reduce((s, c) => s + c.lengthFt, 0);
    const totalPolishRft = placedPieces.reduce(
      (s, p) => s + calcPieceEdgeRftAndCost(p, unit).polishRft,
      0
    );

    slabs.push({
      slabIndex: slabIdx,
      slabLength: slabL,
      slabWidth: slabW,
      usableX: effTrim,
      usableY: effTrim,
      usableLength: usableL,
      usableWidth: usableW,
      kerf,
      edgeTrim: effTrim,
      placedPieces,
      freeRects: classifiedFree,
      defectZones: activeDefects,
      cutSteps,
      totalCutRft,
      totalPolishRft,
      totalSlabAreaSqFt,
      usedAreaSqFt,
      usableOffcutAreaSqFt,
      scrapWasteAreaSqFt,
      yieldPercent,
      wastePercent,
    });
    slabIdx++;
  }

  const totalSlabsUsed = slabs.length;
  const totalSlabAreaSqFt = slabs.reduce((s, sl) => s + sl.totalSlabAreaSqFt, 0);
  const totalUsedAreaSqFt = slabs.reduce((s, sl) => s + sl.usedAreaSqFt, 0);
  const totalUsableOffcutAreaSqFt = slabs.reduce((s, sl) => s + sl.usableOffcutAreaSqFt, 0);
  const totalScrapWasteAreaSqFt = slabs.reduce((s, sl) => s + sl.scrapWasteAreaSqFt, 0);
  const totalCutRft = slabs.reduce((s, sl) => s + (sl.totalCutRft || 0), 0);
  const totalPolishRft = slabs.reduce((s, sl) => s + (sl.totalPolishRft || 0), 0);
  const estimatedPolishCostPKR = slabs.reduce(
    (sum, sl) =>
      sum + sl.placedPieces.reduce((ps, p) => ps + calcPieceEdgeRftAndCost(p, unit).polishCostPKR, 0),
    0
  );
  const overallYieldPercent =
    totalSlabAreaSqFt > 0 ? Math.min(100, (totalUsedAreaSqFt / totalSlabAreaSqFt) * 100) : 0;
  const overallWastePercent = Math.max(0, 100 - overallYieldPercent);

  return {
    slabs,
    unplacedPieces,
    totalSlabsUsed,
    totalSlabsAvailable: availableSlabs,
    extraSlabsNeeded: Math.max(0, totalSlabsUsed - availableSlabs),
    totalPiecesRequested,
    totalPiecesPlaced: totalPiecesRequested - unplacedPieces.length,
    totalSlabAreaSqFt,
    totalUsedAreaSqFt,
    totalUsableOffcutAreaSqFt,
    totalScrapWasteAreaSqFt,
    overallYieldPercent,
    overallWastePercent,
    estimatedTotalSlabCostPKR: Math.round(totalSlabAreaSqFt * rate),
    estimatedNetUsedCostPKR: Math.round(totalUsedAreaSqFt * rate),
    estimatedWasteCostPKR: Math.round(Math.max(0, totalSlabAreaSqFt - totalUsedAreaSqFt) * rate),
    totalCutRft,
    totalPolishRft,
    estimatedPolishCostPKR,
    strategyUsed: strategy,
  };
}

export function runSlabOptimization(
  slabConfig: StockSlabConfig,
  parts: CutPartInput[],
  unit: UnitType,
  options?: RunOptimizationOptions
): OptimizationSummary {
  const strategy = options?.strategy || 'balanced';
  const defectZones = options?.defectZones || [];

  if (strategy !== 'auto') {
    return runSingleStrategy(slabConfig, parts, unit, strategy, defectZones);
  }

  const candidates: Array<Exclude<OptimizationStrategy, 'auto'>> = [
    'balanced',
    'guillotine_long',
    'guillotine_short',
  ];
  let best = runSingleStrategy(slabConfig, parts, unit, candidates[0], defectZones);
  for (let i = 1; i < candidates.length; i++) {
    const res = runSingleStrategy(slabConfig, parts, unit, candidates[i], defectZones);
    const betterPlaced = res.totalPiecesPlaced > best.totalPiecesPlaced;
    const samePlacedFewerSlabs =
      res.totalPiecesPlaced === best.totalPiecesPlaced && res.totalSlabsUsed < best.totalSlabsUsed;
    const sameSlabsHigherYield =
      res.totalPiecesPlaced === best.totalPiecesPlaced &&
      res.totalSlabsUsed === best.totalSlabsUsed &&
      res.overallYieldPercent > best.overallYieldPercent + 0.05;
    if (betterPlaced || samePlacedFewerSlabs || sameSlabsHigherYield) {
      best = res;
    }
  }
  return best;
}

export function generateCutSheetCsv(
  summary: OptimizationSummary,
  slabConfig: StockSlabConfig,
  unit: UnitType
): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines: string[] = [
    ['Slab', 'Piece Code', 'Label', `Length (${unit})`, `Width (${unit})`, 'Area (Sq.Ft)', 'Rotated', 'Bookmatch', 'Polish Edges', 'X', 'Y']
      .map(esc)
      .join(','),
  ];

  for (const sl of summary.slabs) {
    for (const p of sl.placedPieces) {
      const edges = p.edgeFinishes
        ? (['top', 'bottom', 'left', 'right'] as const)
            .filter((k) => p.edgeFinishes?.[k] && p.edgeFinishes[k] !== 'none')
            .map((k) => `${k}:${EDGE_PROFILE_META[p.edgeFinishes![k]].shortCode}`)
            .join(' ')
        : '';
      lines.push(
        [
          `Slab ${sl.slabIndex} (${formatDim(sl.slabLength)}x${formatDim(sl.slabWidth)} ${unit})`,
          p.pieceCode,
          p.label,
          formatDim(p.width),
          formatDim(p.height),
          toSqFt(p.width * p.height, unit).toFixed(2),
          p.rotated ? 'Yes' : 'No',
          p.bookmatchTag || '',
          edges,
          formatDim(p.x),
          formatDim(p.y),
        ]
          .map(esc)
          .join(',')
      );
    }
  }
  lines.push('');
  lines.push(
    [
      'SUMMARY',
      slabConfig.materialName,
      `Slabs: ${summary.totalSlabsUsed}`,
      `Yield: ${summary.overallYieldPercent.toFixed(1)}%`,
      `Used SqFt: ${summary.totalUsedAreaSqFt.toFixed(2)}`,
      `Cut RFT: ${(summary.totalCutRft || 0).toFixed(1)}`,
      `Polish RFT: ${(summary.totalPolishRft || 0).toFixed(1)}`,
    ]
      .map(esc)
      .join(',')
  );
  return lines.join('\n');
}

export interface QuickPreset {
  id: string;
  labelUr: string;
  labelEn: string;
  parts: Array<Omit<CutPartInput, 'id' | 'color'>>;
}

export const QUICK_CUT_PRESETS: QuickPreset[] = [
  {
    id: 'kitchen',
    labelUr: 'کچن کاؤنٹر',
    labelEn: 'Kitchen',
    parts: [
      {
        label: 'Main Counter Top (مین ٹاپ)',
        length: 96,
        width: 24,
        quantity: 1,
        allowRotation: false,
        priority: 'high',
        installZone: 'counter',
        edgeFinishes: { top: 'none', right: 'half_bullnose', bottom: 'half_bullnose', left: 'none' },
      },
      {
        label: 'L-Side Counter (سائیڈ ٹاپ)',
        length: 60,
        width: 24,
        quantity: 1,
        allowRotation: false,
        priority: 'high',
        installZone: 'counter',
        edgeFinishes: { top: 'none', right: 'none', bottom: 'half_bullnose', left: 'half_bullnose' },
      },
      { label: 'Backsplash (بیک سلیش)', length: 96, width: 6, quantity: 1, allowRotation: true, priority: 'normal', installZone: 'wall' },
      { label: 'Front Latak (فرنٹ لٹک)', length: 96, width: 3, quantity: 1, allowRotation: true, priority: 'normal', installZone: 'counter' },
    ],
  },
  {
    id: 'stairs',
    labelUr: 'سیڑھیاں (16 اسٹیپ)',
    labelEn: 'Stairs',
    parts: [
      {
        label: 'Stair Step (ٹپہ)',
        length: 42,
        width: 12,
        quantity: 16,
        allowRotation: true,
        priority: 'high',
        installZone: 'stairs',
        edgeFinishes: { top: 'none', right: 'none', bottom: 'molding', left: 'none' },
      },
      { label: 'Stair Riser (رائزر)', length: 42, width: 6, quantity: 16, allowRotation: true, priority: 'normal', installZone: 'stairs' },
    ],
  },
  {
    id: 'vanity',
    labelUr: 'باتھ روم وینٹی',
    labelEn: 'Vanity',
    parts: [
      {
        label: 'Vanity Top (وینٹی ٹاپ)',
        length: 48,
        width: 22,
        quantity: 2,
        allowRotation: false,
        priority: 'high',
        installZone: 'counter',
        edgeFinishes: { top: 'none', right: 'flat_polish', bottom: 'latak', left: 'flat_polish' },
      },
      { label: 'Front Drop Latak (فرنٹ لٹک)', length: 48, width: 5, quantity: 2, allowRotation: true, priority: 'normal', installZone: 'counter' },
      { label: 'Side Apron (سائیڈ لٹک)', length: 22, width: 5, quantity: 4, allowRotation: true, priority: 'normal', installZone: 'counter' },
    ],
  },
  {
    id: 'floor',
    labelUr: 'فلور سلیبز (24×48)',
    labelEn: 'Flooring',
    parts: [
      { label: 'Floor Bookmatch Panel', length: 48, width: 24, quantity: 8, allowRotation: false, isBookmatchedPair: true, priority: 'high', installZone: 'floor' },
      { label: 'Skirting (اسکرٹنگ)', length: 48, width: 4, quantity: 8, allowRotation: true, priority: 'normal', installZone: 'wall' },
    ],
  },
  {
    id: 'window_sill',
    labelUr: 'کھڑکی کی سِل',
    labelEn: 'Window Sills',
    parts: [
      {
        label: 'Large Window Sill (بڑی کھڑکی)',
        length: 60,
        width: 10,
        quantity: 4,
        allowRotation: true,
        priority: 'high',
        installZone: 'wall',
        edgeFinishes: { top: 'none', right: 'flat_polish', bottom: 'half_bullnose', left: 'flat_polish' },
      },
      {
        label: 'Standard Sill (چھوٹی کھڑکی)',
        length: 48,
        width: 10,
        quantity: 4,
        allowRotation: true,
        priority: 'normal',
        installZone: 'wall',
        edgeFinishes: { top: 'none', right: 'flat_polish', bottom: 'half_bullnose', left: 'flat_polish' },
      },
    ],
  },
];
