'use client';

import React from 'react';
import type { Requirement } from '@/lib/types';
import { edgeProfiles } from './order-form';
import { PrintLayout } from './PrintLayout';
import { OrderQrCode } from './order-qrcode';
import costsJson from '@/lib/costs.json';
import { toNumber } from '@/lib/utils';

/**
 * Stone Expert — shared detailed bill / quotation.
 *
 * ONE design, used by EVERY calculator's quotation (client self-made or via
 * the voice assistant) and by the admin order view (PreviewDialog, tab 1).
 * Layout follows Sir's own bill (Stone_Expert_Quotation___Bill —
 * Indian Red Ruby): header + material photo with sizes below, Section 1
 * itemized measurement breakdown (pieces with full detail), Section 2
 * commercial costing, 70/20/10 payment schedule, terms, bank details.
 *
 * RATES: everything comes from the app (variant prices, stored calculator
 * figures). The PDF's printed rates are NOT reused — e.g. the PDF shows
 * Indian Red Ruby at 1,650; the live app price comes from Firestore
 * (list rate + 20%, never hardcoded here), and the PDF's
 * 10,000 delivery lump sum is replaced by Sir's rule:
 *   trips = ceil(gross sqft / 200), delivery = trips × PKR 6,000
 *   (Suzuki, Rawalpindi / Islamabad only).
 * WASTAGE: vanity ~20%, all other materials 15% (admin settings).
 * Wastage is shown ONLY here, on the bill. The production challan lists
 * the full material with NO wastage.
 * BANK: no payment numbers on the bill — Sir will add the company bank
 * account only after it is registered in the company's name (decided
 * 2026-12-07). Payment details are shared on WhatsApp after confirmation.
 * The business contact 03003634052 stays in the header and footer.
 */

interface BillProps {
  name: string;
  phone: string;
  address: string;
  details: string; // Quotation / order number
  date: string;
  requirements: Requirement[];
  letterheadUrl: string;
  total: number;
  deliveryCost: number;
  subTotal: number;
  loadLocation?: string;
  loadSize?: string;
}

const PKR = (n: number) =>
  `PKR ${(Math.round(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const num = (v: any) => {
  const n = parseFloat(String(v ?? ''));
  return isNaN(n) ? 0 : n;
};

/**
 * A4 PRINT RULES — the bill must print exactly as it looks on screen.
 * There was no print CSS at all, so on A4 the product photo was cut in
 * half across the page break and sections split mid-way. Every block
 * below is kept whole: if it does not fit on the current page, the
 * whole block moves to the next one. Chrome ignores break-inside: avoid
 * only when a block is taller than one page, so a long measurement
 * table still flows — its rows never split and its header repeats.
 */
const PRINT_CSS = `
@media print {
  @page {
    size: A4;
    margin: 12mm;
  }
  .stone-expert-bill {
    color: #000;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .stone-expert-bill .bill-block,
  .stone-expert-bill .bill-photo-item,
  .stone-expert-bill table,
  .stone-expert-bill tr,
  .stone-expert-bill img {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .stone-expert-bill thead {
    display: table-header-group;
  }
  .stone-expert-bill h2 {
    break-after: avoid;
    page-break-after: avoid;
  }
  .stone-expert-bill img {
    max-width: 100%;
  }
}
`;

/**
 * Absolute URL for the product photo. next/image renders a lazy-loaded
 * srcset image that does not survive the print render — in the
 * downloaded bill PDF (Q-285711) the photo area came out blank. A plain
 * <img> with the absolute URL is already loaded on screen, so it prints
 * from the browser cache instead of disappearing.
 */
const absoluteImageUrl = (u: string) => {
  if (!u) return u;
  if (/^https?:\/\//i.test(u)) return u;
  if (typeof window !== 'undefined' && u.startsWith('/')) return `${window.location.origin}${u}`;
  return u;
};

/** Convert a stored length/width value to inches, by the unit it was stored in. */
const toInches = (v: any, unit?: string) => {
  const n = num(v);
  const u = (unit || 'inches').toLowerCase();
  if (u.startsWith('feet') || u === 'ft' || u === 'foot') return n * 12;
  if (u.startsWith('cm')) return n * 0.393701;
  if (u.startsWith('mm')) return n * 0.0393701;
  return n; // inches
};

const areaSqFt = (lIn: number, wIn: number) => (lIn * wIn) / 144;

const fmtDim = (v: any) => {
  const n = num(v);
  return n ? String(Number(n.toFixed(2))) : '';
};

interface PieceRow {
  description: string;
  qty: string;
  dimensions: string;
  unitArea: number | null;
  totalArea: number | null;
  golaRft: number | null;
}

interface ReqBill {
  req: Requirement;
  materialName: string;
  imageUrl: string;
  variantLabel: string;
  rate: number;
  isFixedPrice: boolean;
  rows: PieceRow[];
  netSqFt: number;
  wastagePct: number;
  wastageSqFt: number;
  grossSqFt: number;
  materialCost: number;
  edgeRft: number;
  edgeCost: number;
  extras: { label: string; amount: number }[];
  labourRate: number | null;
  labourLabel: string;
  labourCost: number;
  /** Full charge for this item on the bill: material + edge + extras + labour. */
  total: number;
}

/** Fixing labour for a calculator type — top of Sir's quoted range, labelled with the range. */
export function labourFor(type: string, netSqFt: number): { rate: number; label: string } | null {
  const fr: any = (costsJson as any).fixingRates || {};
  if (type === 'simple') {
    // simpleFloor is stored as an object { min: 60, max: 60 } in
    // costs.json, not a bare number — reading it as a number made the
    // rate the whole object and the labour (and the bill total) NaN.
    const sf: any = fr.simpleFloor;
    const rate = typeof sf === 'number' ? sf : (sf?.max ?? sf?.min ?? 60);
    return { rate, label: 'Fixing & installation labour — simple floor (Rs. 60/sqft)' };
  }
  if (type === 'floor') {
    const min = fr.gangsawFloor?.min ?? 250;
    const max = fr.gangsawFloor?.max ?? 350;
    return { rate: max, label: `Fixing & installation labour — gangsaw sheet floor (range Rs. ${min}–${max}/sqft, book-match at the higher end)` };
  }
  if (type === 'stairs' || type === 'kitchen' || type === 'vanity' || type === 'window-sill') {
    const min = fr.counterSillCopingStairs?.min ?? 150;
    const max = fr.counterSillCopingStairs?.max ?? 200;
    return { rate: max, label: `Fixing & installation labour — 6-sutar counter / sill / coping / stairs (range Rs. ${min}–${max}/sqft)` };
  }
  return null;
}

export function buildReqBill(req: Requirement): ReqBill {
  const details: any = req.details || {};
  const marble: any = req.marble || {};
  const variant: any = req.variant || marble?.variants?.[0] || null;
  const rate = num(variant?.price ?? details.rate ?? details.slabConfig?.ratePerSqFt ?? 0);
  const materialName = marble?.name || details?.materialName || req.name || 'Custom Stone';
  const imageUrl =
    marble?.imageUrl || req.fixingMaterial?.imageUrl || details?.slabImageUrl || '';
  const variantLabel = variant
    ? `${variant.size || ''}${variant.thickness ? ` (${variant.thickness})` : ''}`.trim() || 'Standard'
    : 'Standard';
  const isFixedPrice =
    ['Vanity', 'Inlay', 'Antique'].includes((marble?.materialType || '').trim()) ||
    Boolean(details?.isPerPiece);

  const rows: PieceRow[] = [];
  let netSqFt = 0;
  let wastagePct = (costsJson as any).wastagePercentage ?? 15;
  let wastageSqFt = 0;
  let grossSqFt = 0;
  let materialCost = 0;
  let edgeRft = 0;
  let edgeCost = 0;
  const extras: { label: string; amount: number }[] = [];

  if (req.type === 'vanity') {
    const vanities: any[] = details.vanities || [];
    const unit = details.selectedUnit || 'inches';
    for (const v of vanities) {
      const c: any = v.calculations || {};
      const lIn = toInches(v.length, unit);
      const wIn = toInches(v.width, unit);
      const backsplashSides = v.backsplash
        ? (Array.isArray(v.backsplashSides) && v.backsplashSides.length > 0
            ? v.backsplashSides.join(', ')
            : 'back')
        : '';
      const sides = [v.selectedEdges?.front && 'front', v.selectedEdges?.right && 'right', v.selectedEdges?.left && 'left']
        .filter(Boolean)
        .join(', ');
      rows.push({
        description: `Vanity Top — ${v.name || materialName}${sides ? ` · Latak: ${sides}` : ''}${backsplashSides ? ` · Backsplash: ${backsplashSides}` : ''}`,
        qty: '1',
        dimensions: `${fmtDim(v.length)}" × ${fmtDim(v.width)}"`,
        unitArea: num(c.totalArea) || areaSqFt(lIn, wIn),
        totalArea: num(c.totalArea) || areaSqFt(lIn, wIn),
        golaRft: num(c.edgeRft) + num(c.lutakRft) || null,
      });
      netSqFt += num(c.totalArea);
      wastageSqFt += num(c.wastage);
      grossSqFt += num(c.finalSqFt);
      materialCost += num(c.materialCost);
      edgeRft += num(c.edgeRft) + num(c.lutakRft);
      edgeCost += num(c.edgeCost) + num(c.lutakCost);
      if (num(c.sinkCost) > 0) extras.push({ label: `Sink cutout (${(v.sinks || []).length || 1} pc)`, amount: num(c.sinkCost) });
      if (num(c.cuttingCost) > 0) extras.push({ label: 'Cutting', amount: num(c.cuttingCost) });
      wastagePct = num(c.wastagePercentage) || (costsJson as any).vanityWastagePercentage || 20;
    }
    if (vanities.length === 0) {
      // Voice-filled but not yet saved in the designer: no per-piece
      // breakdown exists yet — show one row from the filled size.
      const lFt = num(details.lengthFt);
      const wFt = num(details.widthFt);
      rows.push({
        description: `Vanity Top — ${materialName}`,
        qty: '1',
        dimensions: lFt && wFt ? `${fmtDim(lFt * 12)}" × ${fmtDim(wFt * 12)}"` : '',
        unitArea: num(details.totalSqFt) || null,
        totalArea: num(details.totalSqFt) || null,
        golaRft: null,
      });
      netSqFt = num(details.totalSqFt);
      grossSqFt = num(details.finalSqFt);
      wastageSqFt = num(details.wastage);
      wastagePct = num(details.wastagePercentage) || (costsJson as any).vanityWastagePercentage || 20;
      materialCost = num(details.materialCost) || req.total || 0;
    }
  } else if (req.type === 'kitchen') {
    const unit = details.selectedUnit || 'inches';
    // Only the pieces the chosen layout actually uses are real pieces.
    // The designer keeps default 96"x24" left/right pieces in state even
    // for a straight counter, so listing all three printed two phantom
    // 16 sqft rows while the calculator's own net area counted the top
    // only — the rows summed to 54.50 against a 22.50 subtotal.
    // Quotations saved before the layout field existed keep the old
    // behaviour (list every sized piece).
    const layout = details.layout as string | undefined;
    const hasLeft = !layout || layout === 'l-shape-left' || layout === 'u-shape';
    const hasRight = !layout || layout === 'l-shape-right' || layout === 'u-shape';
    const pieces: { label: string; l: any; w: any }[] = [
      { label: 'Kitchen Top', l: details.topPiece?.length, w: details.topPiece?.width },
    ];
    if (hasLeft) pieces.push({ label: 'Left Piece', l: details.leftPiece?.length, w: details.leftPiece?.width });
    if (hasRight) pieces.push({ label: 'Right Piece', l: details.rightPiece?.length, w: details.rightPiece?.width });
    for (const p of pieces) {
      if (num(p.l) > 0 && num(p.w) > 0) {
        const lIn = toInches(p.l, unit);
        const wIn = toInches(p.w, unit);
        rows.push({
          description: `${p.label} — ${materialName}`,
          qty: '1',
          dimensions: `${fmtDim(p.l)}" × ${fmtDim(p.w)}"`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn),
          golaRft: null,
        });
      }
    }
    // L/U shapes: the corner square belongs to both the top and the side
    // piece in the drawing, so the calculator counts it once (net area).
    // Show the shared corner as a deduction row so the table adds up to
    // the net area exactly instead of overstating it.
    const topWIn = toInches(details.topPiece?.width, unit);
    const cornerDeduction = (sideW: any, sideL: any, sideLabel: string) => {
      if (num(sideL) <= 0 || num(sideW) <= 0 || topWIn <= 0) return;
      const overlap = (topWIn * toInches(sideW, unit)) / 144;
      if (overlap <= 0) return;
      rows.push({
        description: `Less: shared corner — top × ${sideLabel} (counted once)`,
        qty: '1',
        dimensions: `${fmtDim(details.topPiece?.width)}" × ${fmtDim(sideW)}"`,
        unitArea: -overlap,
        totalArea: -overlap,
        golaRft: null,
      });
    };
    if (hasLeft) cornerDeduction(details.leftPiece?.width, details.leftPiece?.length, 'left');
    if (hasRight) cornerDeduction(details.rightPiece?.width, details.rightPiece?.length, 'right');
    for (const isl of details.islands || []) {
      if (num(isl.length) > 0 && num(isl.width) > 0) {
        const lIn = toInches(isl.length, unit);
        const wIn = toInches(isl.width, unit);
        rows.push({
          description: `Island — ${materialName}`,
          qty: '1',
          dimensions: `${fmtDim(isl.length)}" × ${fmtDim(isl.width)}"`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn),
          golaRft: null,
        });
      }
    }
    netSqFt = num(details.totalSqFt);
    wastagePct = num(details.wastagePercentage) || (costsJson as any).wastagePercentage || 15;
    wastageSqFt = netSqFt * (wastagePct / 100);
    grossSqFt = num(details.finalSqFt) || netSqFt + wastageSqFt;
    materialCost = num(details.materialCost);
    const profile = (edgeProfiles as any)[details.profileType];
    const profilePrice = num(profile?.price);
    edgeCost = num(details.edgeProfileCost);
    edgeRft = profilePrice > 0 ? edgeCost / profilePrice : 0;
    if (num(details.sinkCost) > 0) extras.push({ label: 'Sink cutout', amount: num(details.sinkCost) });
    if (num(details.stoveCost) > 0) extras.push({ label: 'Stove cutout', amount: num(details.stoveCost) });
  } else if (req.type === 'stairs') {
    const dimRows: any[] = details.dimensionRows || details.stairSegments || [];
    for (const row of dimRows) {
      if (num(row.length) > 0 && num(row.width) > 0) {
        const lIn = toInches(row.length, 'inches');
        const wIn = toInches(row.width, 'inches');
        const qty = num(row.quantity) || 1;
        rows.push({
          description: `Step Tread — ${materialName}`,
          qty: String(qty),
          dimensions: `${fmtDim(row.length)}" × ${fmtDim(row.width)}"`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn) * qty,
          golaRft: null,
        });
      }
      const riser = row.riser;
      if (riser && num(riser.length) > 0 && num(riser.width) > 0) {
        const lIn = toInches(riser.length, 'inches');
        const wIn = toInches(riser.width, 'inches');
        const qty = num(riser.quantity) || 1;
        rows.push({
          description: `  ↳ Step Riser — ${materialName}`,
          qty: String(qty),
          dimensions: `${fmtDim(riser.length)}" × ${fmtDim(riser.width)}"`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn) * qty,
          golaRft: null,
        });
      }
      if (riser?.hasSkirting && num(riser.skirtingLength) > 0) {
        rows.push({
          description: `  ↳ Stair Skirting (${riser.skirtingType === 'two-sided' ? '2-Sided' : '1-Sided'})`,
          qty: String(num(row.quantity) || 1),
          dimensions: `6" × ${fmtDim(riser.skirtingLength)}"`,
          unitArea: (6 * toInches(riser.skirtingLength, 'inches')) / 144,
          totalArea: ((6 * toInches(riser.skirtingLength, 'inches')) / 144) * (num(row.quantity) || 1),
          golaRft: null,
        });
      }
    }
    for (const winder of details.winders || []) {
      if (num(winder.width) > 0 && num(winder.length) > 0) {
        const lIn = toInches(winder.length, 'inches');
        const wIn = toInches(winder.width, 'inches');
        const isMain = winder.isMainLanding || winder.turnDirection === 'u-right' || winder.turnDirection === 'u-left';
        rows.push({
          description: `${isMain ? 'Stair Landing (Chowki)' : 'Winder Chowki'} (${winder.type || '1-step'}) — ${materialName}`,
          qty: '1',
          dimensions: `${fmtDim(winder.width)}" × ${fmtDim(winder.length)}"`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn),
          golaRft: null,
        });
      }
    }
    netSqFt = num(details.totalSqFt);
    wastagePct = num(details.wastagePercentage) || (costsJson as any).wastagePercentage || 15;
    wastageSqFt = num(details.wastage);
    grossSqFt = num(details.finalSqFt);
    materialCost = num(details.marbleTotal);
    // Stair edge costs are stored as details.edgeProfilingCosts
    // ({ [profileType]: { rft, cost }, [jointType]: { rft, cost } }) —
    // profileRft / edgeCost are NOT stored as top-level fields.
    const epc: Record<string, { rft: number; cost: number }> =
      (details.edgeProfilingCosts && typeof details.edgeProfilingCosts === 'object')
        ? details.edgeProfilingCosts
        : {};
    if (Object.keys(epc).length > 0) {
      edgeRft = Object.values(epc).reduce((a, e: any) => a + num(e?.rft), 0);
      edgeCost = Object.values(epc).reduce((a, e: any) => a + num(e?.cost), 0);
    } else {
      edgeRft = num(details.profileRft) + num(details.latakRft);
      edgeCost = num(details.edgeCost) + num(details.latakJointCost);
    }
  } else if (req.type === 'floor') {
    const unit = details.selectedUnit || 'feet';
    for (const room of details.rooms || []) {
      if (num(room.length) > 0 && num(room.width) > 0) {
        const lIn = toInches(room.length, unit);
        const wIn = toInches(room.width, unit);
        rows.push({
          description: `Floor — ${room.name || 'Room'} — ${materialName}`,
          qty: '1',
          dimensions: `${fmtDim(room.length)} × ${fmtDim(room.width)} ${unit}`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn),
          golaRft: null,
        });
      }
    }
    netSqFt = num(details.totalFloorArea);
    wastagePct = num(details.wastagePercentage) || (costsJson as any).wastagePercentage || 15;
    wastageSqFt = num(details.floorWastage) || netSqFt * (wastagePct / 100);
    grossSqFt = num(details.finalFloorSqFt) || netSqFt + wastageSqFt;
    // Floor stores floorMaterialCost / skirtingMaterialCost (not materialCost).
    materialCost = num(details.floorMaterialCost) || (grossSqFt * rate);
    if (num(details.skirtingRft) > 0) {
      rows.push({
        description: `Skirting — ${materialName}`,
        qty: '1',
        dimensions: `${num(details.skirtingRft).toFixed(2)} RFT`,
        unitArea: null,
        totalArea: null,
        golaRft: num(details.skirtingRft),
      });
      const skirtingTotal = num(details.skirtingMaterialCost) + num(details.skirtingPolishCost);
      if (skirtingTotal > 0) extras.push({ label: 'Skirting (material + polish)', amount: skirtingTotal });
    }
  } else if (req.type === 'window-sill') {
    for (const row of details.windowSillRows || []) {
      if (num(row.length) > 0 && num(row.width) > 0) {
        const lIn = toInches(row.length, 'inches');
        const wIn = toInches(row.width, 'inches');
        const qty = num(row.quantity) || 1;
        rows.push({
          description: `Window Sill — ${materialName}`,
          qty: String(qty),
          dimensions: `${fmtDim(row.width)}" × ${fmtDim(row.length)}"`,
          unitArea: areaSqFt(lIn, wIn),
          totalArea: areaSqFt(lIn, wIn) * qty,
          golaRft: null,
        });
      }
    }
    netSqFt = num(details.totalSqFt) || num(details.area);
    wastagePct = num(details.wastagePercentage) || (costsJson as any).wastagePercentage || 15;
    wastageSqFt = num(details.wastage) || netSqFt * (wastagePct / 100);
    grossSqFt = num(details.finalSqFt) || netSqFt + wastageSqFt;
    // Window-sill stores marbleTotal (not materialCost) and edge costs as
    // edgeProfilingCosts { [type]: { rft, cost } }.
    materialCost = num(details.marbleTotal) || num(details.materialCost) || (grossSqFt * rate);
    const wsEpc: Record<string, { rft: number; cost: number }> =
      (details.edgeProfilingCosts && typeof details.edgeProfilingCosts === 'object')
        ? details.edgeProfilingCosts
        : {};
    if (Object.keys(wsEpc).length > 0) {
      edgeRft = Object.values(wsEpc).reduce((a, e: any) => a + num(e?.rft), 0);
      edgeCost = Object.values(wsEpc).reduce((a, e: any) => a + num(e?.cost), 0);
    }
  } else if (req.type === 'simple') {
    // Simple calculator stores length/width in its selectedUnit (feet by
    // default); a voice fill also writes lengthFt/widthFt (feet).
    const unit = details.selectedUnit || 'feet';
    const lIn = num(details.lengthFt) > 0 ? num(details.lengthFt) * 12 : toInches(details.length, unit);
    const wIn = num(details.widthFt) > 0 ? num(details.widthFt) * 12 : toInches(details.width, unit);
    const area = num(details.totalArea) || num(details.totalSqFt) || areaSqFt(lIn, wIn);
    rows.push({
      description: `${materialName} — ${req.name || 'Simple'}`,
      qty: '1',
      dimensions: lIn && wIn ? `${fmtDim(lIn)}" × ${fmtDim(wIn)}"` : '',
      unitArea: area || null,
      totalArea: area || null,
      golaRft: null,
    });
    if (num(details.skirtingRft) > 0) {
      rows.push({
        description: `Skirting — ${materialName}`,
        qty: '1',
        dimensions: `${num(details.skirtingRft).toFixed(2)} RFT`,
        unitArea: null,
        totalArea: null,
        golaRft: num(details.skirtingRft),
      });
      if (num(details.skirtingPolishCost) > 0) extras.push({ label: 'Skirting polish', amount: num(details.skirtingPolishCost) });
    }
    netSqFt = area;
    wastagePct = num(details.wastagePercentage) || (costsJson as any).wastagePercentage || 15;
    wastageSqFt = num(details.wastage) || netSqFt * (wastagePct / 100);
    grossSqFt = num(details.finalSqFt) || netSqFt + wastageSqFt;
    materialCost = num(details.materialCost) || (grossSqFt * rate);
  } else if (req.type === 'fixing_material') {
    const fm: any = req.fixingMaterial || {};
    rows.push({
      description: `${fm.name || req.name}`,
      qty: `${req.quantity || 1} ${fm.unit || 'pc'}`,
      dimensions: `${PKR(num(fm.price))}/${fm.unit || 'pc'}`,
      unitArea: null,
      totalArea: null,
      golaRft: null,
    });
    materialCost = req.total || 0;
  } else if (req.type === 'labor_quote') {
    rows.push({
      description: `Labour — ${req.name}`,
      qty: '1',
      dimensions: '',
      unitArea: null,
      totalArea: null,
      golaRft: null,
    });
    materialCost = 0;
  } else {
    // Generic fallback: one row with the stored totals.
    netSqFt = num(details.totalSqFt) || num(details.totalArea) || 0;
    grossSqFt = num(details.finalSqFt) || netSqFt;
    wastageSqFt = num(details.wastage) || 0;
    materialCost = num(details.materialCost) || req.total || 0;
    rows.push({
      description: `${materialName} — ${req.name || req.type}`,
      qty: '1',
      dimensions: '',
      unitArea: netSqFt || null,
      totalArea: netSqFt || null,
      golaRft: null,
    });
  }

  // Representative manual sections: their one extra-charges line (e.g.
  // "Latak / Bullnose / Polish") rides in details.repExtraCharges, so
  // the A4 bill shows it exactly as the rep typed it. Customer
  // requirements never set this field, so their bills are unaffected.
  if (num(details.repExtraCharges) > 0) {
    extras.push({
      label: details.repExtraLabel || 'Extra charges',
      amount: num(details.repExtraCharges),
    });
  }

  // Labour (fixing & installation) — separate line, as on Sir's bill.
  // Not added for fixing_material (the product itself) or labor_quote
  // (the requirement IS the labour), and never for a fixed-price vanity
  // sold per piece (no area to charge labour on).
  let labourRate: number | null = null;
  let labourLabel = '';
  let labourCost = 0;
  if (req.type !== 'fixing_material' && req.type !== 'labor_quote' && !(isFixedPrice && req.type === 'vanity')) {
    const lab = labourFor(req.type, netSqFt);
    if (lab && netSqFt > 0) {
      labourRate = lab.rate;
      labourLabel = lab.label;
      labourCost = netSqFt * lab.rate;
    }
  }
  // Fixed-price vanity: material cost is the fixed per-piece price, and
  // wastage does not apply (no area is charged).
  if (isFixedPrice && req.type === 'vanity') {
    netSqFt = num(details.totalSqFt) || 0;
    wastageSqFt = 0;
    wastagePct = 0;
    grossSqFt = netSqFt;
  }

  // Whole-PKR rounding (audit defect 11 class): every money component is
  // rounded HERE, once, and the total is the sum of the rounded lines —
  // so the printed lines always add up to the printed total exactly.
  // (Display-only rounding with toLocaleString rounded each line and the
  // total independently, which could show e.g. 3,985 + 248 = 4,232.)
  materialCost = Math.round(materialCost);
  edgeCost = Math.round(edgeCost);
  extras.forEach((e) => {
    e.amount = Math.round(e.amount);
  });
  labourCost = Math.round(labourCost);

  // The item's full charge on the bill — material + edge profiling +
  // extras + fixing labour. This is the single number the Place Order
  // total is built from, so the customer is charged exactly what the
  // bill shows (delivery is added once, at the quotation level).
  const total =
    materialCost + edgeCost + extras.reduce((a, e) => a + e.amount, 0) + labourCost;

  return {
    req, materialName, imageUrl, variantLabel, rate, isFixedPrice, rows,
    netSqFt, wastagePct, wastageSqFt, grossSqFt, materialCost,
    edgeRft, edgeCost, extras, labourRate, labourLabel, labourCost, total,
  };
}

/** What one requirement actually costs on the bill (material + edge + extras + fixing labour, before delivery). */
export function billTotalForRequirement(req: Requirement): number {
  return buildReqBill(req).total;
}

/**
 * SINGLE SOURCE OF TRUTH for what a quotation costs.
 * The detailed bill and the Place Order total are both built from this —
 * material + edge profiling + extras + fixing labour, plus one delivery
 * charge. The calculators' stored req.total does NOT include fixing
 * labour (labour is only computed here), which is why the bill used to
 * show PKR 4,500 more than Place Order charged for the same quotation.
 */
export function calculateBillTotals(requirements: Requirement[], deliveryCost = 0) {
  const reqBills = requirements.map(buildReqBill);

  // Delivery — Sir's rule, on every calculator the same way:
  // one Suzuki trip carries up to 200 sqft in Rawalpindi/Islamabad,
  // PKR 6,000 per trip; above 200 sqft it splits into more trips.
  const totalGrossSqFt = reqBills.reduce((a, b) => a + (b.isFixedPrice ? 0 : b.grossSqFt), 0);
  const perTrip = (costsJson as any).deliveryCostPerTrip ?? 6000;
  const { trips: computedTrips, cost: computedDelivery } = deliveryFor(totalGrossSqFt);
  // A saved order already carries its delivery charge — use it as-is.
  const delivery = deliveryCost > 0 ? deliveryCost : computedDelivery;
  const trips = deliveryCost > 0 ? Math.max(1, Math.round(deliveryCost / perTrip)) : computedTrips;

  const materialTotal = reqBills.reduce((a, b) => a + b.materialCost, 0);
  const edgeTotal = reqBills.reduce((a, b) => a + b.edgeCost, 0);
  const extrasTotal = reqBills.reduce((a, b) => a + b.extras.reduce((x, e) => x + e.amount, 0), 0);
  const labourTotal = reqBills.reduce((a, b) => a + b.labourCost, 0);
  const grandTotal = materialTotal + edgeTotal + extrasTotal + labourTotal + delivery;

  return { reqBills, materialTotal, edgeTotal, extrasTotal, labourTotal, delivery, trips, grandTotal };
}

/**
 * Delivery — Sir's rule, shared by the bill and every calculator preview:
 * one Suzuki trip carries up to 200 sqft in Rawalpindi/Islamabad,
 * PKR 6,000 per trip; above 200 sqft it splits into more trips.
 * Rates come from costs.json (deliveryCostPerTrip / sqftPerDeliveryTrip).
 */
export function deliveryFor(grossSqFt: number): { trips: number; cost: number } {
  const perTrip = (costsJson as any).deliveryCostPerTrip ?? 6000;
  const sqftPerTrip = (costsJson as any).sqftPerDeliveryTrip ?? 200;
  const trips = grossSqFt > 0 ? Math.max(1, Math.ceil(grossSqFt / sqftPerTrip)) : 0;
  return { trips, cost: trips * perTrip };
}

export interface QuotePreviewLine {
  label: string;
  detail: string;
  amount: number;
}

export interface QuotePreview {
  /** Material + edge + extras — exactly the calculator's saved item total. */
  lines: QuotePreviewLine[];
  itemSubtotal: number;
  labourCost: number;
  labourLabel: string;
  labourDetail: string;
  deliveryTrips: number;
  deliveryCost: number;
  deliveryDetail: string;
  /** What the bill charges for this item: subtotal + labour + delivery. */
  billTotal: number;
}

/**
 * Itemised preview for ONE calculator item, built from the SAME labour and
 * delivery maths as calculateBillTotals above — so the breakdown a customer
 * sees in the calculator can never disagree with the bill (audit defect 9).
 * The saved quotation total stays the item subtotal (material + edge +
 * extras); labour and delivery are added by the bill, and shown here so
 * every rupee is visible before saving. All money is whole PKR, rounded
 * once per line, and the bill total is the sum of the rounded lines.
 */
export function quotePreview(
  type: string,
  input: {
    netSqFt: number;
    grossSqFt: number;
    materialCost: number;
    edgeCost: number;
    extras: { label: string; amount: number }[];
    isFixedPrice?: boolean;
    materialLabel?: string;
    materialDetail?: string;
    edgeLabel?: string;
    edgeDetail?: string;
  }
): QuotePreview {
  // NaN guard (live "PKR NaN" fix): every input is coerced to a finite
  // number first, so a bad live value (e.g. a variant price saved as the
  // string "3,000") can never NaN the bill total — it degrades to 0.
  const materialCost = Math.round(toNumber(input.materialCost));
  const edgeCost = Math.round(toNumber(input.edgeCost));
  const netSqFt = toNumber(input.netSqFt);
  const grossSqFt = toNumber(input.grossSqFt);
  const extras = input.extras
    .map((e) => ({ label: e.label, amount: Math.round(toNumber(e.amount)) }))
    .filter((e) => e.amount !== 0);
  const lines: QuotePreviewLine[] = [
    {
      label: input.materialLabel || 'Marble / material',
      detail: input.materialDetail || '',
      amount: materialCost,
    },
  ];
  if (edgeCost !== 0) {
    lines.push({
      label: input.edgeLabel || 'Edge profiling',
      detail: input.edgeDetail || '',
      amount: edgeCost,
    });
  }
  lines.push(...extras);
  const itemSubtotal = lines.reduce((a, l) => a + l.amount, 0);

  let labourCost = 0;
  let labourLabel = '';
  let labourDetail = '';
  if (!input.isFixedPrice && netSqFt > 0) {
    const lab = labourFor(type, netSqFt);
    if (lab) {
      labourCost = Math.round(netSqFt * lab.rate);
      labourLabel = lab.label;
      labourDetail = `${netSqFt.toFixed(2)} sq.ft @ PKR ${lab.rate.toLocaleString()}/sq.ft`;
    }
  }
  // Fixed-price (per-piece) items carry no delivery sqft on the bill.
  const delivery = input.isFixedPrice ? { trips: 0, cost: 0 } : deliveryFor(grossSqFt);
  const perTrip = (costsJson as any).deliveryCostPerTrip ?? 6000;
  const deliveryDetail =
    delivery.trips > 0
      ? `${delivery.trips} trip${delivery.trips > 1 ? 's' : ''} × PKR ${perTrip.toLocaleString()} (1 trip per 200 sq.ft)`
      : '';
  const billTotal = itemSubtotal + labourCost + delivery.cost;
  return {
    lines,
    itemSubtotal,
    labourCost,
    labourLabel,
    labourDetail,
    deliveryTrips: delivery.trips,
    deliveryCost: delivery.cost,
    deliveryDetail,
    billTotal,
  };
}

/**
 * The itemised breakdown card every calculator renders under its diagram —
 * same lines, same order, same totals as the bill (defect 9). Shows the
 * area working when the calculator passes it, then material / edge /
 * extras, the item subtotal (the saved quotation total), fixing labour,
 * delivery, and the full bill total.
 */
export function QuoteBreakdown({
  preview,
  isUr,
  areaWorking,
}: {
  preview: QuotePreview;
  isUr?: boolean;
  areaWorking?: React.ReactNode;
}) {
  if (preview.itemSubtotal <= 0 && preview.billTotal <= 0) return null;
  // NaN guard: a bad amount must never print as "PKR NaN" — show 0.
  const row = (label: string, detail: string, amount: number, bold = false, key?: string) => (
    <div key={key ?? label} className="flex items-baseline justify-between gap-3 text-xs sm:text-sm tabular-nums">
      <span className={bold ? 'font-bold' : 'text-slate-600 dark:text-slate-300'}>
        {label}
        {detail ? <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">{detail}</span> : null}
      </span>
      <span className={bold ? 'font-extrabold whitespace-nowrap' : 'font-semibold whitespace-nowrap'}>
        PKR {(Math.round(amount) || 0).toLocaleString()}
      </span>
    </div>
  );
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 space-y-1.5">
      <p className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">
        {isUr ? 'قیمت کی تفصیل — ہر روپیہ' : 'Price breakdown — every rupee itemised'}
      </p>
      {areaWorking}
      {preview.lines.map((l, i) => row(l.label, l.detail, l.amount, false, `${l.label}-${i}`))}
      <div className="border-t border-slate-200 dark:border-slate-700 pt-1.5">
        {row(
          isUr ? 'آئٹم کا ٹوٹل (کوٹیشن میں محفوظ ہوتا ہے)' : 'Item total (saved to quotation)',
          '',
          preview.itemSubtotal,
          true
        )}
      </div>
      {preview.labourCost > 0 &&
        row(
          isUr ? 'فکسنگ لیبر' : 'Fixing labour',
          preview.labourLabel ? `${preview.labourLabel} — ${preview.labourDetail}` : preview.labourDetail,
          preview.labourCost
        )}
      {preview.deliveryCost > 0 &&
        row(
          isUr ? 'ڈیلیوری (سوزوکی، راولپنڈی / اسلام آباد)' : 'Delivery (Suzuki, Rawalpindi / Islamabad)',
          preview.deliveryDetail,
          preview.deliveryCost
        )}
      <div className="border-t border-slate-200 dark:border-slate-700 pt-1.5">
        {row(
          isUr ? 'بل کا مکمل ٹوٹل (لیبر + ڈیلیوری سمیت)' : 'Full bill total (incl. labour + delivery)',
          isUr
            ? 'آخری ڈیلیوری پورے کوٹیشن پر بنتی ہے — ایک سے زیادہ آئٹم ہوں تو ٹرپ آپس میں مل سکتے ہیں۔'
            : 'Final delivery is worked out on the whole quotation — trips may be shared across items.',
          preview.billTotal,
          true
        )}
      </div>
    </div>
  );
}

export const StoneExpertBill = React.forwardRef<HTMLDivElement, BillProps>((props, ref) => {
  const { requirements = [], letterheadUrl, deliveryCost = 0 } = props;

  // Same totals the Place Order button charges — one calculation, both surfaces.
  const { reqBills, delivery, trips, grandTotal } = calculateBillTotals(requirements, deliveryCost);
  const perTrip = (costsJson as any).deliveryCostPerTrip ?? 6000;
  const sqftPerTrip = (costsJson as any).sqftPerDeliveryTrip ?? 200;

  const materialNames = Array.from(new Set(reqBills.map((b) => b.materialName))).join(' • ');
  const scopeOfWork = Array.from(
    new Set(
      reqBills.map((b) => {
        switch (b.req.type) {
          case 'stairs': return 'Steps, Risers & Edge Fixing';
          case 'vanity': return 'Vanity Top & Backsplash';
          case 'kitchen': return 'Kitchen Top';
          case 'floor': return 'Flooring';
          case 'window-sill': return 'Window Sill';
          case 'simple': return 'Flooring';
          case 'fixing_material': return 'Fixing Material & Tools';
          case 'labor_quote': return 'Labour';
          default: return b.req.name || b.req.type;
        }
      })
    )
  ).join(' • ');
  const edgeTreatments = Array.from(
    new Set(
      reqBills.map((b) => {
        const d: any = b.req.details || {};
        const profileKey = d.profileType || d.globalProfileType || (b.req.type === 'vanity' ? (d.vanities?.[0]?.profileType) : undefined);
        const profileName = profileKey ? ((edgeProfiles as any)[profileKey]?.name || profileKey) : '';
        return profileName;
      }).filter(Boolean)
    )
  ).join(', ');

  if (requirements.length === 0) {
    return (
      <div ref={ref} className="print-page stone-expert-bill" data-print-page>
        <style>{PRINT_CSS}</style>
        <PrintLayout letterheadUrl={letterheadUrl}>
          <p className="text-center">No items found for this bill.</p>
        </PrintLayout>
      </div>
    );
  }

  let rowNo = 0;

  return (
    <div ref={ref} className="print-page stone-expert-bill" data-print-page>
      <style>{PRINT_CSS}</style>
      <PrintLayout letterheadUrl={letterheadUrl}>
        <div className="flex flex-col min-h-full text-gray-900">
          {/* ===== Header — as on Sir's bill ===== */}
          <header className="bill-block">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-extrabold tracking-wide">STONE EXPERT</h1>
                <p className="text-xs font-semibold text-gray-700 mt-1">
                  Premium Granite &amp; Marble Processing, Edge Profiling &amp; Fixing Specialists
                </p>
                <p className="text-xs text-gray-700 mt-2">Location: Rawalpindi / Islamabad</p>
                <p className="text-xs text-gray-700">Phone / WhatsApp: 03003634052</p>
                <p className="text-xs text-gray-700 mt-1">
                  <strong>Account Holder:</strong> Fida Hussain
                </p>
              </div>
              <div className="text-right shrink-0">
                <OrderQrCode orderId={props.details} size={75} showLabel={false} className="border-0 p-0 shadow-none bg-transparent ml-auto" />
                <p className="text-[10px] text-gray-500 mt-0.5">SCAN FOR RECORD</p>
              </div>
            </div>
            <table className="w-full mt-4 text-sm">
              <tbody>
                <tr>
                  <td className="w-1/2 align-top">
                    <h2 className="mb-1 text-xs font-bold uppercase tracking-wider text-gray-600">Client Name:</h2>
                    <p className="font-bold text-base">{props.name || '—'}</p>
                    <p className="text-gray-700 text-xs">{props.address}</p>
                    <p className="text-gray-700 text-xs">Phone: {props.phone}</p>
                    {(props.loadLocation || props.loadSize) && (
                      <div className="mt-2 pt-2 border-t border-dashed border-gray-300 text-xs text-gray-700">
                        {props.loadLocation && <p><strong>Load Location:</strong> {props.loadLocation}</p>}
                        {props.loadSize && <p><strong>Load Size:</strong> {props.loadSize}</p>}
                      </div>
                    )}
                  </td>
                  <td className="w-1/2 align-top text-right">
                    <p><strong className="text-xs uppercase tracking-wider text-gray-600">Invoice / Quote No:</strong> {props.details}</p>
                    <p><strong className="text-xs uppercase tracking-wider text-gray-600">Date:</strong> {props.date ? new Date(props.date).toLocaleDateString('en-GB') : ''}</p>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="mt-3 text-xs text-gray-700 space-y-0.5 border-t border-gray-200 pt-2">
              <p><strong>Material Specified:</strong> {materialNames}</p>
              <p><strong>Scope of Work:</strong> {scopeOfWork}</p>
              {edgeTreatments && <p><strong>Edge Treatment:</strong> {edgeTreatments}</p>}
            </div>
          </header>

          {/* ===== Material photo, sizes below it ===== */}
          <div className="mt-4 flex flex-wrap gap-4 bill-block bill-photo-block">
            {reqBills.map((b) => (
              <div key={b.req.id} className="w-40 bill-photo-item">
                {b.imageUrl ? (
                  <img src={absoluteImageUrl(b.imageUrl)} alt={b.materialName} width={160} height={120} referrerPolicy="no-referrer" className="rounded-md object-cover w-40 h-28" />
                ) : (
                  <div className="w-40 h-28 rounded-md bg-slate-900 border border-amber-500/30 flex items-center justify-center text-[10px] font-bold text-amber-300 text-center px-2">
                    Coming Soon
                  </div>
                )}
                <p className="text-xs font-bold mt-1">{b.materialName}</p>
                <p className="text-[11px] text-gray-600">
                  {b.variantLabel}
                  {b.rate > 0 ? ` · ${PKR(b.rate)}${b.isFixedPrice ? '/piece' : '/sqft'}` : ''}
                </p>
                {b.rows[0]?.dimensions && (
                  <p className="text-[11px] text-gray-600">Size: {b.rows[0].dimensions}</p>
                )}
              </div>
            ))}
          </div>

          {/* ===== Section 1 — Itemized measurement breakdown ===== */}
          <main className="mt-5 bill-block">
            <h2 className="text-sm font-bold uppercase tracking-wide border-b-2 border-black pb-1">
              Section 1 — Itemized Measurement Breakdown
            </h2>
            <table className="w-full text-left text-xs border-collapse mt-2">
              <thead className="bg-gray-100">
                <tr className="border-b-2 border-black">
                  <th className="p-1.5 border font-bold">#</th>
                  <th className="p-1.5 border font-bold">Description</th>
                  <th className="p-1.5 border font-bold text-center">Qty</th>
                  <th className="p-1.5 border font-bold text-center">Dimensions (Inches)</th>
                  <th className="p-1.5 border font-bold text-center">Unit Area (Sq.Ft)</th>
                  <th className="p-1.5 border font-bold text-center">Total Area (Sq.Ft)</th>
                  <th className="p-1.5 border font-bold text-center">Gola Edge (RFT)</th>
                </tr>
              </thead>
              <tbody>
                {reqBills.map((b) => (
                  <React.Fragment key={b.req.id}>
                    {b.rows.map((r) => {
                      rowNo += 1;
                      return (
                        <tr key={`${b.req.id}-${rowNo}`} className="border-b">
                          <td className="p-1.5 border text-center">{rowNo}</td>
                          <td className="p-1.5 border font-semibold">{r.description}</td>
                          <td className="p-1.5 border text-center">{r.qty}</td>
                          <td className="p-1.5 border text-center">{r.dimensions || '—'}</td>
                          <td className="p-1.5 border text-center">{r.unitArea !== null ? r.unitArea.toFixed(2) : '—'}</td>
                          <td className="p-1.5 border text-center">{r.totalArea !== null ? r.totalArea.toFixed(2) : '—'}</td>
                          <td className="p-1.5 border text-center">{r.golaRft !== null ? r.golaRft.toFixed(2) : '—'}</td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
                <tr className="border-t-2 border-black bg-gray-50">
                  <td className="p-1.5 border" colSpan={5}>
                    <strong>Subtotal</strong>
                  </td>
                  <td className="p-1.5 border text-center font-bold">
                    {reqBills.reduce((a, b) => a + b.netSqFt, 0).toFixed(2)} Sq.Ft
                  </td>
                  <td className="p-1.5 border text-center font-bold">
                    {reqBills.reduce((a, b) => a + b.edgeRft, 0).toFixed(2)} RFT
                  </td>
                </tr>
              </tbody>
            </table>
          </main>

          {/* ===== Section 2 — Commercial & financial costing summary ===== */}
          <section className="mt-5 bill-block">
            <h2 className="text-sm font-bold uppercase tracking-wide border-b-2 border-black pb-1">
              Section 2 — Commercial &amp; Financial Costing Summary
            </h2>
            <table className="w-full text-xs mt-2">
              <tbody>
                {reqBills.map((b) => (
                  <React.Fragment key={`cost-${b.req.id}`}>
                    {b.isFixedPrice ? (
                      <tr>
                        <td className="py-1 pr-2">
                          {b.materialName} — {b.variantLabel} (fixed per-piece price)
                        </td>
                        <td className="py-1 text-right whitespace-nowrap font-semibold text-blue-600">
                          {PKR(b.materialCost)}
                        </td>
                      </tr>
                    ) : (
                      <>
                        <tr>
                          <td className="py-1 pr-2">
                            {b.materialName} — {b.variantLabel} · Net {b.netSqFt.toFixed(2)} Sq.Ft
                            {b.wastagePct > 0 && (
                              <> + {b.wastagePct}% wastage {b.wastageSqFt.toFixed(2)} Sq.Ft = Gross {b.grossSqFt.toFixed(2)} Sq.Ft</>
                            )}
                          </td>
                          <td className="py-1 text-right whitespace-nowrap">
                            {b.grossSqFt.toFixed(2)} Sq.Ft @ {PKR(b.rate)}/sqft
                          </td>
                          <td className="py-1 text-right whitespace-nowrap font-semibold text-blue-600">
                            {PKR(b.materialCost)}
                          </td>
                        </tr>
                      </>
                    )}
                    {b.edgeCost > 0 && (
                      <tr>
                        <td className="py-1 pr-2" colSpan={2}>
                          Gola Edge Profiling &amp; Rounding — {b.edgeRft.toFixed(2)} RFT
                        </td>
                        <td className="py-1 text-right whitespace-nowrap font-semibold text-blue-600">
                          {PKR(b.edgeCost)}
                        </td>
                      </tr>
                    )}
                    {b.extras.map((e, i) => (
                      <tr key={`ex-${b.req.id}-${i}`}>
                        <td className="py-1 pr-2" colSpan={2}>{e.label}</td>
                        <td className="py-1 text-right whitespace-nowrap font-semibold text-blue-600">{PKR(e.amount)}</td>
                      </tr>
                    ))}
                    {b.labourCost > 0 && (
                      <tr>
                        <td className="py-1 pr-2" colSpan={2}>
                          {b.labourLabel} — {b.netSqFt.toFixed(2)} Sq.Ft @ {PKR(b.labourRate || 0)}/sqft
                        </td>
                        <td className="py-1 text-right whitespace-nowrap font-semibold text-blue-600">
                          {PKR(b.labourCost)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                <tr>
                  <td className="py-1 pr-2" colSpan={2}>
                    Transportation &amp; Safe Material Delivery (Suzuki — 1 trip carries up to {sqftPerTrip} Sq.Ft, Rawalpindi / Islamabad)
                    {trips > 0 && <> · {trips} trip{trips > 1 ? 's' : ''} × {PKR(perTrip)}</>}
                  </td>
                  <td className="py-1 text-right whitespace-nowrap font-semibold text-blue-600">
                    {PKR(delivery)}
                  </td>
                </tr>
                <tr className="border-t-2 border-gray-400 bill-total-row">
                  <td className="pt-2 font-bold uppercase tracking-wider text-sm" colSpan={2}>Grand Total:</td>
                  <td className="pt-2 font-bold text-xl text-right text-blue-600">{PKR(grandTotal)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* ===== Payment schedule + terms + bank ===== */}
          <section className="mt-5 text-xs">
            <div className="bill-block">
            <h2 className="text-sm font-bold uppercase tracking-wide border-b-2 border-black pb-1">Payment Schedule</h2>
            <table className="w-full mt-2">
              <tbody>
                <tr>
                  <td className="py-1">70% Advance</td>
                  <td className="py-1 text-right font-semibold">{PKR(grandTotal * 0.7)}</td>
                </tr>
                <tr>
                  <td className="py-1">20% On Delivery</td>
                  <td className="py-1 text-right font-semibold">{PKR(grandTotal * 0.2)}</td>
                </tr>
                <tr>
                  <td className="py-1">10% Final Retention</td>
                  <td className="py-1 text-right font-semibold">{PKR(grandTotal * 0.1)}</td>
                </tr>
              </tbody>
            </table>
            </div>

            <div className="bill-block">
            <h2 className="text-sm font-bold uppercase tracking-wide border-b-2 border-black pb-1 mt-4">Terms &amp; Conditions</h2>
            <ul className="list-disc pl-5 mt-2 space-y-1 text-gray-700">
              <li>Fixing scope is labour only. Bonding &amp; civil materials (Cement, Sand, Epoxy Glue, Dowel Pins / Clips) must be provided by the client.</li>
              <li>Jurisdiction &amp; territory strictly Rawalpindi &amp; Islamabad. Outside destinations carry extra transit / mobilization charges.</li>
              <li>This quotation is valid for 7 days. Prices are subject to change.</li>
            </ul>
            </div>
          </section>

          <footer className="mt-6 pt-4 border-t border-gray-300 bill-block">
            <div className="flex items-end justify-between gap-6 text-xs">
              <div>
                <p className="font-bold">Prepared By: Stone Expert</p>
                <p className="mt-6 border-t border-gray-400 pt-1">Signature</p>
              </div>
              <div className="text-right">
                <p className="font-bold">Client Approval: {props.name || '—'}</p>
                <p className="mt-6 border-t border-gray-400 pt-1">Signature</p>
              </div>
            </div>
            <div className="mt-6 text-center text-xs text-gray-500">
              <p>Stone Expert — Rawalpindi / Islamabad | Contact: 03003634052 | stoneexpert.net</p>
            </div>
          </footer>
        </div>
      </PrintLayout>
    </div>
  );
});

StoneExpertBill.displayName = 'StoneExpertBill';
