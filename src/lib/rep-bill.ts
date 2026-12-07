/**
 * Representative A4 bill — shared helpers for the rep portal.
 *
 * The rep's bill is ONE list of Requirements — the same shape the
 * customer calculators produce — so the ONE shared bill design
 * (StoneExpertBill) renders it. Two sources feed that list:
 *
 *  1. Calculator items: the rep uses the SAME compact calculator as
 *     customers. Each save appends a Requirement to the job.
 *  2. Legacy on-site sections: the rep's measurement table (rows of
 *     sizes under one material). sectionsToRequirements() converts each
 *     section into the Requirement shape buildReqBill() already knows
 *     how to render, so the A4 bill shows the same pieces, areas and
 *     money — no second bill design, no second totals path.
 *
 * BILL RULES (Sir's standing rules, same as the customer bill):
 *  - Rates come from the live catalog variant at the time the item was
 *    made — a rep can pick a marble, never type a rate.
 *  - Wastage: vanity 20%, all other materials 15% (admin setting in
 *    costs.json). A rep cannot change it.
 *  - Delivery: one Suzuki trip PKR 6,000 per 200 sq ft — handled by
 *    calculateBillTotals / deliveryFor in stone-expert-bill.
 *  - Wastage shows ONLY on the bill; the production challan lists the
 *    full material with no wastage.
 *
 * This file is pure (types + costs.json only) so it can be imported
 * anywhere without pulling in components.
 */

import type {
  Marble,
  MarbleVariant,
  Requirement,
  RequirementType,
  SiteMeasurementCategory,
  SiteMeasurementSection,
  SiteVisitJob,
} from '@/lib/types';
import costsJson from '@/lib/costs.json';

export const REP_WASTAGE_VANITY =
  (costsJson as any).vanityWastagePercentage ?? 20;
export const REP_WASTAGE_OTHER = (costsJson as any).wastagePercentage ?? 15;

/** Wastage for a measurement category — vanity 20%, everything else 15%. */
export function repWastageFor(category: SiteMeasurementCategory): number {
  return category === 'vanity' ? REP_WASTAGE_VANITY : REP_WASTAGE_OTHER;
}

const toInches = (v: number, unit: 'inches' | 'feet') =>
  unit === 'feet' ? v * 12 : v;

/** Area in sq ft of one row, from inches. */
const rowAreaSqFt = (wIn: number, lIn: number, qty: number) =>
  Number(((wIn * lIn * qty) / 144).toFixed(2));

/** Stable numeric id for a derived requirement (Requirement.id is a number). */
const hashId = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

const isRiserLabel = (label: string) => /riser|رائزر/i.test(label || '');
const isLandingLabel = (label: string) =>
  /landing|chowki|چوکی/i.test(label || '');
const isLeftLabel = (label: string) => /left|بائیں/i.test(label || '');
const isRightLabel = (label: string) => /right|دائیں/i.test(label || '');

function marbleForSection(
  section: SiteMeasurementSection,
  marbles: Marble[]
): { marble: Marble; variant: MarbleVariant } {
  const found = (marbles || []).find((m) => m.id === section.materialId);
  if (found) {
    const variant =
      found.variants?.find(
        (v) => typeof v.price === 'number' && v.price > 0
      ) || found.variants?.[0];
    return {
      marble: found,
      variant: variant
        ? { ...variant, price: section.ratePerSqFt || variant.price || 0 }
        : {
            id: `${found.id}-rep`,
            size: section.variantLabel || 'Standard',
            thickness: '6-Sutar',
            price: section.ratePerSqFt || 0,
          },
    };
  }
  // No catalog match (old job, or a free-typed material name): the bill
  // still shows the pieces at the quoted rate.
  const stub: Marble = {
    id: section.materialId || `rep-${section.id}`,
    name: section.materialName || 'Custom Stone',
    materialType: 'Marble',
    origin: 'Local',
    description: '',
    imageUrl: '',
    imageHint: '',
    uses: '',
    characteristics: '',
    variants: [],
    gallery: [],
  };
  return {
    marble: stub,
    variant: {
      id: `${stub.id}-v`,
      size: section.variantLabel || 'Standard',
      thickness: '6-Sutar',
      price: section.ratePerSqFt || 0,
    },
  };
}

type ConvertedReq = Requirement & { details: any };

function baseReq(
  section: SiteMeasurementSection,
  type: RequirementType,
  name: string,
  total: number,
  details: any,
  marble: Marble,
  variant: MarbleVariant,
  key: string
): ConvertedReq {
  return {
    id: hashId(`${section.id}:${key}`),
    type,
    name,
    total: Math.round(total || 0),
    details: {
      ...details,
      // Marks a requirement that came from a legacy measurement section
      // (not from the calculator) — the portal shows it read-only and
      // edits it in the measurement table below, never in the calculator.
      repConvertedSectionId: section.id,
    },
    marbleId: marble.id,
    variantId: variant.id,
    marble,
    variant,
  };
}

/**
 * Convert one legacy measurement section into the Requirement(s) the
 * shared bill renders. Money is exact: material cost = gross sq ft ×
 * the section's quoted rate, extra charges ride as repExtraCharges
 * (rendered by buildReqBill as one extras line), and fixing labour is
 * added by the bill itself, exactly as for calculator items.
 * Two label approximations, both area- and money-exact:
 *  - a kitchen "Backsplash" row has no piece slot in the bill, so it
 *    renders as an Island;
 *  - a feature-wall section renders as Simple pieces (there is no
 *    feature-wall calculator type).
 */
export function sectionToRequirements(
  section: SiteMeasurementSection,
  marbles: Marble[]
): Requirement[] {
  const rows = (section.rows || []).filter(
    (r) => (Number(r.width) || 0) > 0 && (Number(r.length) || 0) > 0
  );
  if (rows.length === 0) return [];

  const rate = Math.max(0, Number(section.ratePerSqFt) || 0);
  const pct = repWastageFor(section.category);
  const { marble, variant } = marbleForSection(section, marbles);
  const extra = Math.max(0, Number(section.extraCharges) || 0);
  const extraLabel = section.extraLabel || 'Extra charges';
  const withExtra = (details: any, first: boolean) =>
    first && extra > 0
      ? { ...details, repExtraCharges: extra, repExtraLabel: extraLabel }
      : details;

  const netOf = (area: number) => Number(area.toFixed(2));
  const grossOf = (net: number) => Number((net * (1 + pct / 100)).toFixed(2));

  if (section.category === 'stairs') {
    // Rows are classified by label: risers attach to the previous tread
    // (the bill shows them as "Step Riser"), landings become winders
    // (the bill shows "Stair Landing (Chowki)"), the rest are treads.
    const dimensionRows: any[] = [];
    const winders: any[] = [];
    for (const r of rows) {
      const lIn = toInches(Number(r.length) || 0, section.unit);
      const wIn = toInches(Number(r.width) || 0, section.unit);
      const qty = Math.max(0, Number(r.qty) || 0);
      if (isLandingLabel(r.label)) {
        winders.push({
          width: wIn,
          length: lIn,
          isMainLanding: true,
          type: '1-step',
        });
      } else if (isRiserLabel(r.label) && dimensionRows.length > 0) {
        dimensionRows[dimensionRows.length - 1].riser = {
          length: lIn,
          width: wIn,
          quantity: qty,
        };
      } else {
        dimensionRows.push({ length: lIn, width: wIn, quantity: qty });
      }
    }
    const net = netOf(
      rows.reduce(
        (s, r) =>
          s +
          rowAreaSqFt(
            toInches(Number(r.width) || 0, section.unit),
            toInches(Number(r.length) || 0, section.unit),
            Math.max(0, Number(r.qty) || 0)
          ),
        0
      )
    );
    const gross = grossOf(net);
    return [
      baseReq(
        section,
        'stairs',
        section.title || 'Stairs',
        gross * rate + extra,
        withExtra(
          {
            dimensionRows,
            winders,
            totalSqFt: net,
            finalSqFt: gross,
            wastage: Number((gross - net).toFixed(2)),
            wastagePercentage: pct,
            marbleTotal: Number((gross * rate).toFixed(2)),
          },
          true
        ),
        marble,
        variant,
        'stairs'
      ),
    ];
  }

  if (section.category === 'kitchen') {
    // First row is the top; left/right rows by label; the rest are
    // islands. The corner square belongs to both the top and a side
    // piece, so — exactly like the kitchen calculator — it is counted
    // once in the net area.
    let top: any = null;
    let left: any = null;
    let right: any = null;
    const islands: any[] = [];
    for (const r of rows) {
      const piece = {
        length: toInches(Number(r.length) || 0, section.unit),
        width: toInches(Number(r.width) || 0, section.unit),
      };
      if (!top) top = piece;
      else if (!left && isLeftLabel(r.label)) left = piece;
      else if (!right && isRightLabel(r.label)) right = piece;
      else islands.push(piece);
    }
    const area = (p: any) => (p ? (p.length * p.width) / 144 : 0);
    let net = area(top) + area(left) + area(right);
    if (top && left) net -= (top.width * left.width) / 144;
    if (top && right) net -= (top.width * right.width) / 144;
    for (const isl of islands) net += area(isl);
    net = netOf(net);
    const gross = grossOf(net);
    const layout = left && right ? 'u-shape' : left ? 'l-shape-left' : right ? 'l-shape-right' : 'straight';
    return [
      baseReq(
        section,
        'kitchen',
        section.title || 'Kitchen Countertop',
        gross * rate + extra,
        withExtra(
          {
            layout,
            selectedUnit: 'inches',
            topPiece: top,
            leftPiece: left || undefined,
            rightPiece: right || undefined,
            islands,
            totalSqFt: net,
            finalSqFt: gross,
            wastagePercentage: pct,
            materialCost: Number((gross * rate).toFixed(2)),
            profileType: 'none',
          },
          true
        ),
        marble,
        variant,
        'kitchen'
      ),
    ];
  }

  if (section.category === 'vanity') {
    const vanities = rows.map((r) => {
      const lIn = toInches(Number(r.length) || 0, section.unit);
      const wIn = toInches(Number(r.width) || 0, section.unit);
      const qty = Math.max(0, Number(r.qty) || 0);
      const area = rowAreaSqFt(wIn, lIn, qty);
      const finalSqFt = Number((area * (1 + pct / 100)).toFixed(2));
      return {
        name: r.label || 'Vanity Top',
        length: lIn,
        width: wIn,
        calculations: {
          totalArea: area,
          wastage: Number((finalSqFt - area).toFixed(2)),
          finalSqFt,
          materialCost: Number((finalSqFt * rate).toFixed(2)),
          edgeRft: 0,
          lutakRft: 0,
          edgeCost: 0,
          lutakCost: 0,
          sinkCost: 0,
          cuttingCost: 0,
          wastagePercentage: pct,
        },
      };
    });
    const net = netOf(vanities.reduce((s, v) => s + (v.calculations.totalArea || 0), 0));
    const gross = grossOf(net);
    return [
      baseReq(
        section,
        'vanity',
        section.title || 'Vanity',
        gross * rate + extra,
        withExtra(
          { vanities, selectedUnit: 'inches' },
          true
        ),
        marble,
        variant,
        'vanity'
      ),
    ];
  }

  if (section.category === 'window-sill') {
    const windowSillRows = rows.map((r) => ({
      length: toInches(Number(r.length) || 0, section.unit),
      width: toInches(Number(r.width) || 0, section.unit),
      quantity: Math.max(0, Number(r.qty) || 0),
    }));
    const net = netOf(
      rows.reduce(
        (s, r) =>
          s +
          rowAreaSqFt(
            toInches(Number(r.width) || 0, section.unit),
            toInches(Number(r.length) || 0, section.unit),
            Math.max(0, Number(r.qty) || 0)
          ),
        0
      )
    );
    const gross = grossOf(net);
    return [
      baseReq(
        section,
        'window-sill',
        section.title || 'Window Sill',
        gross * rate + extra,
        withExtra(
          {
            windowSillRows,
            totalSqFt: net,
            finalSqFt: gross,
            wastage: Number((gross - net).toFixed(2)),
            wastagePercentage: pct,
            marbleTotal: Number((gross * rate).toFixed(2)),
          },
          true
        ),
        marble,
        variant,
        'window-sill'
      ),
    ];
  }

  if (section.category === 'floor') {
    const rooms = rows.map((r) => ({
      name: r.label || 'Room',
      length: toInches(Number(r.length) || 0, section.unit),
      width: toInches(Number(r.width) || 0, section.unit),
    }));
    const net = netOf(
      rows.reduce(
        (s, r) =>
          s +
          rowAreaSqFt(
            toInches(Number(r.width) || 0, section.unit),
            toInches(Number(r.length) || 0, section.unit),
            Math.max(0, Number(r.qty) || 0)
          ),
        0
      )
    );
    const gross = grossOf(net);
    return [
      baseReq(
        section,
        'floor',
        section.title || 'Flooring',
        gross * rate + extra,
        withExtra(
          {
            rooms,
            selectedUnit: 'inches',
            totalFloorArea: net,
            floorWastage: Number((gross - net).toFixed(2)),
            finalFloorSqFt: gross,
            floorMaterialCost: Number((gross * rate).toFixed(2)),
            wastagePercentage: pct,
          },
          true
        ),
        marble,
        variant,
        'floor'
      ),
    ];
  }

  // 'simple' and 'feature-wall': one bill item per measured row, so the
  // row's own label survives as the item name.
  return rows.map((r, idx) => {
    const lIn = toInches(Number(r.length) || 0, section.unit);
    const wIn = toInches(Number(r.width) || 0, section.unit);
    const qty = Math.max(0, Number(r.qty) || 0);
    const area = rowAreaSqFt(wIn, lIn, qty);
    const gross = grossOf(area);
    return baseReq(
      section,
      'simple',
      r.label || section.title || 'Custom Piece',
      gross * rate + (idx === 0 ? extra : 0),
      withExtra(
        {
          selectedUnit: 'inches',
          length: lIn,
          width: wIn,
          totalArea: area,
          totalSqFt: area,
          finalSqFt: gross,
          wastage: Number((gross - area).toFixed(2)),
          wastagePercentage: pct,
          materialCost: Number((gross * rate).toFixed(2)),
        },
        idx === 0
      ),
      marble,
      variant,
      `simple-${r.id}`
    );
  });
}

/** Every section of a job, converted for the bill. */
export function sectionsToRequirements(
  sections: SiteMeasurementSection[],
  marbles: Marble[]
): Requirement[] {
  return (sections || []).flatMap((s) => sectionToRequirements(s, marbles));
}

/**
 * The job's whole bill, in bill order: calculator items first (in the
 * order the rep added them), then the converted on-site sections.
 */
export function mergedRepRequirements(
  job: SiteVisitJob,
  marbles: Marble[]
): Requirement[] {
  const calc = Array.isArray(job.requirements) ? job.requirements : [];
  return [...calc, ...sectionsToRequirements(job.siteMeasurements || [], marbles)];
}
