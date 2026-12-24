'use client';

/**
 * Cutting Optimizer — VIP WORKSPACE (2026-12-06, Sir's order).
 *
 * Morning order kept on the phone (stock on top, job buttons, diagram,
 * bill below; marble-photo view default, NO black screen). On desktop it
 * is the 3-column VIP workspace: left = block & slab stock, center =
 * locked canvas, right = measurements & bill. On a phone the three
 * panels stack in that same order and nothing runs off the screen.
 * From top to bottom:
 *   1. Title bar — plain title + Blade Kerf / Edge Trim + Photo / AutoCAD
 *      view toggle. AutoCAD mode is now a CLEAN LIGHT blueprint (white
 *      background, dark lines) — the black screen is gone.
 *   2. Stock strip — Add Stock button + marble thumbnails scrolling
 *      horizontally; clicking a stock loads it into the slab strip below.
 *   3. Job button line — Stairs, Kitchen, Window Sill, Flooring, Vanity.
 *   4. Measurements form — the job's own fields, above the diagram.
 *   5. Diagram box — slab preview, book-match / random, zoom, the slab
 *      cutting canvas (photo or light blueprint) and the remnants strip.
 *   6. Bill — the ONE shared calculation, with customer name + share.
 *
 * All of today's FUNCTIONAL work is kept on top of this old design:
 * floor-laying + border designs, challan loading into the optimizer,
 * in-panel manual-order calculators, in-admin bill editing, rep bill
 * editing (rate/wastage locked), and the Hub / customer-card / audit work.
 *
 * One shared bill calculation feeds BOTH the bill view and the order total,
 * so the two can never disagree again (old bug: bill 59,486 vs order 54,986).
 *
 * Honest limits (kept on purpose, nothing faked):
 *   - Phone-photo "auto-correction" is best-effort only: rotate + auto
 *     brightness/contrast on a canvas. True perspective correction needs a
 *     desktop tool, not a browser.
 *   - A PDF cannot be turned into a DWG inside a browser. The diagram is
 *     exported as DXF, which AutoCAD opens directly. No fake convert button.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CutPartInput,
  Marble,
  OptimizationSummary,
  StockSlabConfig,
  UnitType,
} from '@/components/cutting-optimizer-pro';
import type { ChallanLoad } from '@/lib/challan-to-optimizer';
import { BookmatchTwoSlabPanel } from '@/components/bookmatch-two-slab-panel';

// Re-exported so existing mount points keep importing their types from one place.
export type {
  StockSlabConfig,
  CutPartInput,
  OptimizationSummary,
  UnitType,
} from '@/components/cutting-optimizer-pro';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type JobId = 'stairs' | 'kitchen' | 'window_sill' | 'flooring' | 'vanity';
type ViewMode = 'photo' | 'cad';
type FloorPattern = 'bookmatch2' | 'bookmatch4' | 'random' | 'brick' | 'herringbone' | 'border' | 'medallion';

interface SimpleStockLot {
  id: string;
  blockNo: string;
  blockName: string;
  materialName: string;
  lotId: string;
  widthIn: number;
  lengthIn: number;
  quantity: number;
  ratePerSqFt: number;
  imageUrl: string | null;
}

interface SimplePiece {
  id: string;
  label: string;
  lengthIn: number;
  widthIn: number;
  qty: number;
  shape?: 'rect' | 'circle';
}

interface SimpleRoom {
  id: string;
  name: string;
  job: JobId;
  lotId: string;
}

interface Attachment {
  id: string;
  name: string;
  size: number;
  kind: 'pdf' | 'image' | 'cad' | 'other';
  url: string;
}

interface Remnant {
  id: string;
  label: string;
  widthIn: number;
  lengthIn: number;
  fromSlab: number;
}

// No-marble mode (Sir, 2026-12-06): work without any marble — a plain
// PDF-like diagram / bill. This lot is NEVER stored in the stock list.
const NO_MARBLE_LOT: SimpleStockLot = {
  id: 'no-marble',
  blockNo: '—',
  blockName: 'بغیر ماربل',
  materialName: 'بغیر ماربل — صرف ڈایاگرام / بل',
  lotId: '—',
  widthIn: 60,
  lengthIn: 110,
  quantity: 0,
  ratePerSqFt: 0,
  imageUrl: null,
};

interface SimpleOptimizerProps {
  marbles?: Marble[];
  onSendToManualOrder?: (payload: {
    materialName: string;
    lotId: string;
    unit: UnitType;
    slabConfig: StockSlabConfig;
    parts: CutPartInput[];
    summary: OptimizationSummary;
  }) => void;
  /** A challan opened in the optimizer: its pieces are loaded onto the diagram once. */
  initialChallanLoad?: ChallanLoad | null;
  /** Called after the challan load is applied, so the parent can clear it. */
  onChallanLoadApplied?: () => void;
  /** Way back: shown as a clear "واپس — مینوئل آرڈر" button at the top and
      bottom of the optimizer, so the user never gets stuck inside it. */
  onBack?: () => void;
}

// ---------------------------------------------------------------------------
// Stock — ONE list. Saved lots stay; new lots are APPENDED, never replace.
// Persisted in localStorage so a reload never loses old stock.
// ---------------------------------------------------------------------------

const STOCK_STORAGE_KEY = 'stone-expert-simple-stock-v1';
const SLAB_PHOTOS_KEY = 'stone-expert-simple-slab-photos-v1';

// REAL PHOTOS ONLY (2026-12-07): the old default Ziarat photo was a
// blank 904-byte off-white swatch (/images/snow-white-*.jpeg) and the
// fallback /images/ziarat_white_slab.png does not exist at all — that is
// why the side pictures looked odd. Those URLs are treated as "no photo"
// below. A lot with no photo uses the real product photo from the app
// catalogue (marbles prop, matched by name) when there is one; otherwise
// it shows a plain realistic white-marble swatch (light veins on white),
// never a wrong-marble photo.
const BLANK_PHOTO_URLS = new Set([
  '/images/snow-white-1761489249888.jpeg',
  '/images/ziarat_white_slab.png',
]);

// A small realistic white-marble swatch (SVG veins on white) for slabs
// with no real photo. Used as a data URI in <img> tags and as an SVG
// pattern fill in the slab canvas — light, no fake photo claimed.
const WHITE_MARBLE_SWATCH_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="#f4f2ee"/><path d="M-10 60 C 60 40, 120 90, 250 50" stroke="#cfc9bd" stroke-width="3" fill="none" opacity="0.7"/><path d="M-10 130 C 70 150, 150 110, 250 140" stroke="#ddd7ca" stroke-width="5" fill="none" opacity="0.8"/><path d="M-10 200 C 80 180, 160 220, 250 190" stroke="#c9c2b2" stroke-width="2" fill="none" opacity="0.6"/><path d="M40 -10 C 60 80, 30 160, 70 250" stroke="#d8d2c4" stroke-width="2" fill="none" opacity="0.6"/><path d="M180 -10 C 160 90, 200 150, 170 250" stroke="#cfc9bd" stroke-width="3" fill="none" opacity="0.5"/></svg>`
  );

function resolveLotPhoto(
  lot: SimpleStockLot,
  marbles: Marble[],
): string | null {
  if (lot.imageUrl && !BLANK_PHOTO_URLS.has(lot.imageUrl)) return lot.imageUrl;
  const name = lot.materialName.toLowerCase();
  const base = name.replace(/\s*\(.*\)\s*$/, '').trim();
  const hit = marbles.find((m) => {
    const mn = (m.name || '').toLowerCase();
    return mn && (mn === base || base.includes(mn) || mn.includes(base));
  });
  const url = (hit as any)?.imageUrl || (hit as any)?.image || null;
  return typeof url === 'string' && url.length > 0 ? url : null;
}

const DEFAULT_LOTS: SimpleStockLot[] = [
  {
    id: 'stock-default-zw-104',
    blockNo: 'B-104',
    blockName: 'زیارت وائٹ بلاک',
    materialName: 'Ziarat White Supreme',
    lotId: 'LOT-ZW-104',
    widthIn: 60,
    lengthIn: 110,
    quantity: 12,
    ratePerSqFt: 480,
    // No photo bundled: resolved at render from the real catalogue photo
    // (marbles prop) or the white-marble swatch — never the blank swatch.
    imageUrl: null,
  },
  {
    id: 'stock-default-bg-208',
    blockNo: 'B-208',
    blockName: 'بلیک اینڈ گولڈ بلاک',
    materialName: 'Black & Gold (Michael Angelo)',
    lotId: 'LOT-BG-208',
    widthIn: 58,
    lengthIn: 106,
    quantity: 8,
    ratePerSqFt: 650,
    imageUrl: '/images/black-and-gold-1761065357151.jpg',
  },
  {
    id: 'stock-default-offcut-1',
    blockNo: 'OFF-1',
    blockName: 'بچا ہوا پیس',
    materialName: 'Ziarat White Supreme (Leftover Piece)',
    lotId: 'OFFCUT-ZW-S1',
    widthIn: 24,
    lengthIn: 62,
    quantity: 2,
    ratePerSqFt: 350,
    imageUrl: null,
  },
];

const JOBS: Array<{ id: JobId; ur: string; en: string; icon: string }> = [
  { id: 'flooring', ur: 'فلورنگ', en: 'Flooring', icon: '🏠' },
  { id: 'kitchen', ur: 'کچن', en: 'Kitchen', icon: '🍳' },
  { id: 'stairs', ur: 'سیڑھی', en: 'Stairs', icon: '🪜' },
  { id: 'vanity', ur: 'وینٹی', en: 'Vanity', icon: '🚰' },
  { id: 'window_sill', ur: 'ونڈو سل', en: 'Window Sill', icon: '🪟' },
];

const JOB_PIECES: Record<Exclude<JobId, 'flooring'>, SimplePiece[]> = {
  stairs: [
    { id: 'st-step', label: 'سیڑھی سٹیپ', lengthIn: 42, widthIn: 12, qty: 10 },
    { id: 'st-riser', label: 'سیڑھی رائزر', lengthIn: 42, widthIn: 6, qty: 10 },
    { id: 'st-latak', label: 'لٹک (ہمیشہ بک میچ)', lengthIn: 42, widthIn: 2, qty: 10 },
  ],
  kitchen: [
    { id: 'kt-top', label: 'کچن ٹاپ', lengthIn: 72, widthIn: 26, qty: 1 },
    { id: 'kt-splash', label: 'بیک سپلیش', lengthIn: 72, widthIn: 6, qty: 1 },
  ],
  window_sill: [{ id: 'ws-sill', label: 'ونڈو سل', lengthIn: 48, widthIn: 8, qty: 1 }],
  vanity: [
    { id: 'vn-top', label: 'وینٹی ٹاپ', lengthIn: 36, widthIn: 22, qty: 1 },
    { id: 'vn-splash', label: 'بیک سپلیش', lengthIn: 36, widthIn: 6, qty: 1 },
  ],
};

const FLOOR_PATTERNS: Array<{ id: FloorPattern; ur: string; en: string }> = [
  { id: 'bookmatch2', ur: 'بک میچ 2 طرفہ', en: 'Book-Match 2-way' },
  { id: 'bookmatch4', ur: 'بک میچ 4 طرفہ (ڈائمنڈ)', en: 'Book-Match 4-way Diamond' },
  { id: 'random', ur: 'رینڈم / وین میچ', en: 'Random / Vein-Match' },
  { id: 'brick', ur: 'برک / رننگ بانڈ', en: 'Brick / Running Bond' },
  { id: 'herringbone', ur: 'ہرنگ بون', en: 'Herringbone' },
  { id: 'border', ur: 'بارڈر', en: 'Border' },
  { id: 'medallion', ur: 'میڈلین', en: 'Medallion' },
];

// 12x24 laying designs (diagram-side design picker). These map onto the
// existing pattern ids — the calculator's pattern buttons are untouched;
// this picker drives the same state from the diagram side, and always
// uses 12x24 tiles, because these are 12x24 laying designs.
const FLOOR_LAYING_DESIGNS: Array<{ id: FloorPattern; ur: string; en: string }> = [
  { id: 'random', ur: 'سیدھا اسٹیک', en: 'Straight Stack' },
  { id: 'brick', ur: 'برک / رننگ بانڈ', en: 'Brick / Running Bond' },
  { id: 'herringbone', ur: 'ہرنگ بون', en: 'Herringbone' },
  { id: 'bookmatch2', ur: 'بک میچ 2 طرفہ', en: 'Book-Match 2-way' },
  { id: 'bookmatch4', ur: 'بک میچ 4 طرفہ (ڈائمنڈ)', en: 'Book-Match 4-way (Diamond)' },
];

const PIECE_COLORS = ['#c8a24a', '#7a8b6f', '#a2675a', '#5f7a8a', '#8a6d5c', '#b8860b'];

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('photo read failed'));
    reader.readAsDataURL(file);
  });
}

// Best-effort phone-photo correction in the browser: rotate + auto
// brightness/contrast on a canvas. True perspective (keystone) correction
// is NOT possible here — that needs a desktop tool. Nothing is faked:
// the buttons below say exactly what they do.
function processPhoto(file: File, rotateDeg = 0): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const rad = (rotateDeg * Math.PI) / 180;
        const swap = rotateDeg % 180 !== 0;
        const canvas = document.createElement('canvas');
        canvas.width = swap ? img.height : img.width;
        canvas.height = swap ? img.width : img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no canvas');
        ctx.filter = 'contrast(1.08) brightness(1.04) saturate(1.05)';
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('photo load failed'));
    };
    img.src = url;
  });
}

function rotateDataUrl(dataUrl: string, deg: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const rad = (deg * Math.PI) / 180;
        const swap = deg % 180 !== 0;
        const canvas = document.createElement('canvas');
        canvas.width = swap ? img.height : img.width;
        canvas.height = swap ? img.width : img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no canvas');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error('photo load failed'));
    img.src = dataUrl;
  });
}

// Simple shelf packing: pieces row by row on each slab, kerf as the gap.
// Bookmatch styles (inside the diagram): diamond pairs two identical pieces
// side by side; butterfly stacks the pair; random packs pieces singly.
interface PlacedRect {
  piece: SimplePiece;
  xIn: number;
  yIn: number;
  wIn: number;
  lIn: number;
  pairId: number; // -1 = single piece, >0 = one bookmatch pair
}

interface PackedSlab {
  rects: PlacedRect[];
}

function packPieces(
  pieces: SimplePiece[],
  slabWIn: number,
  slabLIn: number,
  kerfIn: number,
  bookmatch: boolean,
  bmStyle: 'diamond' | 'butterfly',
  packOpts?: { brick?: boolean; herringbone?: boolean },
): { slabs: PackedSlab[]; unplaced: SimplePiece[] } {
  const expanded: SimplePiece[] = [];
  pieces.forEach((p) => {
    for (let i = 0; i < Math.max(1, p.qty); i++) expanded.push(p);
  });
  expanded.sort((a, b) => b.lengthIn * b.widthIn - a.lengthIn * a.widthIn);

  interface Block {
    w: number;
    l: number;
    pairId: number;
    rects: Array<{ piece: SimplePiece; dx: number; dy: number; w: number; l: number }>;
  }
  const blocks: Block[] = [];
  if (bookmatch) {
    const used = new Array<boolean>(expanded.length).fill(false);
    let pairCounter = 0;
    for (let i = 0; i < expanded.length; i++) {
      if (used[i]) continue;
      const p = expanded[i];
      let j = -1;
      for (let k = i + 1; k < expanded.length; k++) {
        if (!used[k] && expanded[k].id === p.id) {
          j = k;
          break;
        }
      }
      const w = p.widthIn + kerfIn;
      const l = p.lengthIn + kerfIn;
      if (j >= 0) {
        used[i] = true;
        used[j] = true;
        pairCounter += 1;
        if (bmStyle === 'butterfly') {
          blocks.push({
            w,
            l: 2 * l,
            pairId: pairCounter,
            rects: [
              { piece: p, dx: 0, dy: 0, w, l },
              { piece: p, dx: 0, dy: l, w, l },
            ],
          });
        } else {
          blocks.push({
            w: 2 * w,
            l,
            pairId: pairCounter,
            rects: [
              { piece: p, dx: 0, dy: 0, w, l },
              { piece: p, dx: w, dy: 0, w, l },
            ],
          });
        }
      } else {
        used[i] = true;
        blocks.push({
          w,
          l,
          pairId: -1,
          rects: [{ piece: p, dx: 0, dy: 0, w, l }],
        });
      }
    }
  } else {
    // Herringbone: every other tile turns 90° (swap width/length) so the
    // slab diagram shows the same herringbone the room plan shows.
    // (The room plan draws the 45° herringbone; the cut layout alternates
    // tile orientation — same tiles, same count, just turned.)
    expanded.forEach((p, i) => {
      const rotated = !!packOpts?.herringbone && i % 2 === 1;
      const w = (rotated ? p.lengthIn : p.widthIn) + kerfIn;
      const l = (rotated ? p.widthIn : p.lengthIn) + kerfIn;
      blocks.push({
        w,
        l,
        pairId: -1,
        rects: [{ piece: p, dx: 0, dy: 0, w, l }],
      });
    });
  }

  const slabs: PackedSlab[] = [];
  const unplaced: SimplePiece[] = [];
  blocks.forEach((b) => {
    if (b.w > slabWIn || b.l > slabLIn) {
      b.rects.forEach((r) => unplaced.push(r.piece));
      return;
    }
    for (let s = 0; s <= slabs.length; s++) {
      if (s === slabs.length) slabs.push({ rects: [] });
      const slab = slabs[s];
      const rows: Array<{ y: number; h: number; xEnd: number }> = [];
      slab.rects.forEach((pl) => {
        const row = rows.find((r) => Math.abs(r.y - pl.yIn) < 0.01);
        if (row) {
          row.xEnd = Math.max(row.xEnd, pl.xIn + pl.wIn);
          row.h = Math.max(row.h, pl.lIn);
        } else {
          rows.push({ y: pl.yIn, h: pl.lIn, xEnd: pl.xIn + pl.wIn });
        }
      });
      let placed = false;
      let px = 0;
      let py = 0;
      for (const row of rows) {
        if (row.h >= b.l && row.xEnd + b.w <= slabWIn) {
          px = row.xEnd;
          py = row.y;
          placed = true;
          break;
        }
      }
      if (!placed) {
        const maxY = rows.reduce((m, r) => Math.max(m, r.y + r.h), 0);
        if (maxY + b.l <= slabLIn) {
          // Brick / running bond: odd rows start half a tile in, exactly
          // like the room plan — the offset is visible in the slab diagram.
          const rowIndex = rows.length;
          const offset = packOpts?.brick && rowIndex % 2 === 1 ? b.w / 2 : 0;
          px = offset > 0 && offset + b.w <= slabWIn ? offset : 0;
          py = maxY;
          placed = true;
        }
      }
      if (placed) {
        b.rects.forEach((r) =>
          slab.rects.push({
            piece: r.piece,
            xIn: px + r.dx,
            yIn: py + r.dy,
            wIn: r.w,
            lIn: r.l,
            pairId: b.pairId,
          }),
        );
        return;
      }
    }
    b.rects.forEach((r) => unplaced.push(r.piece));
  });
  return { slabs: slabs.filter((s) => s.rects.length > 0), unplaced };
}

// Usable leftovers from each used slab: the strip on the right and the
// strip at the bottom that are still big enough to cut from.
function computeRemnants(slads: PackedSlab[], slabW: number, slabL: number): Remnant[] {
  const out: Remnant[] = [];
  slads.forEach((s, si) => {
    if (s.rects.length === 0) return;
    const maxX = Math.max(...s.rects.map((r) => r.xIn + r.wIn));
    const maxY = Math.max(...s.rects.map((r) => r.yIn + r.lIn));
    const rightW = Math.floor(slabW - maxX);
    if (rightW >= 6) {
      out.push({
        id: `rem-${si}-r`,
        label: `سلیب ${si + 1} — دایاں بچا ہوا`,
        widthIn: rightW,
        lengthIn: Math.floor(slabL),
        fromSlab: si + 1,
      });
    }
    const bottomL = Math.floor(slabL - maxY);
    if (bottomL >= 12 && Math.floor(maxX) >= 6) {
      out.push({
        id: `rem-${si}-b`,
        label: `سلیب ${si + 1} — نیچے بچا ہوا`,
        widthIn: Math.floor(maxX),
        lengthIn: bottomL,
        fromSlab: si + 1,
      });
    }
  });
  return out;
}

// Minimal DXF (AutoCAD) export of the current diagram: slab outlines +
// piece rectangles as LINE entities, with a TEXT label per piece.
// A PDF cannot be turned into a DWG inside a browser — that needs AutoCAD;
// this DXF is the honest CAD file for the diagram drawn here.
function buildDxf(rects: Array<{ x: number; y: number; w: number; l: number; label: string }>): string {
  const out: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    out.push('0', 'LINE', '8', 'CUTTING', '10', x1.toFixed(2), '20', y1.toFixed(2), '11', x2.toFixed(2), '21', y2.toFixed(2));
  };
  rects.forEach((r) => {
    line(r.x, r.y, r.x + r.w, r.y);
    line(r.x + r.w, r.y, r.x + r.w, r.y + r.l);
    line(r.x + r.w, r.y + r.l, r.x, r.y + r.l);
    line(r.x, r.y + r.l, r.x, r.y);
    if (r.label) {
      out.push(
        '0', 'TEXT', '8', 'CUTTING',
        '10', (r.x + r.w / 2).toFixed(2), '20', (r.y + r.l / 2).toFixed(2),
        '40', '4', '1', r.label,
      );
    }
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CuttingOptimizerSimple({ marbles = [], onSendToManualOrder, initialChallanLoad, onChallanLoadApplied, onBack }: SimpleOptimizerProps) {
  // --- View mode + kerf/trim ------------------------------------------------
  const [viewMode, setViewMode] = useState<ViewMode>('photo');
  const [kerfIn, setKerfIn] = useState(0.2);
  const [edgeTrimIn, setEdgeTrimIn] = useState(0.5);

  // Language + day/night for the whole optimizer (Sir, 2026-12-07): one
  // button at the top switches every label between Urdu and English; the
  // moon/sun button switches the background light/dark. Layout is
  // untouched — only the words and the colours change.
  const [optLang, setOptLang] = useState<'ur' | 'en'>('ur');
  const [night, setNight] = useState(false);
  const t = (ur: string, en: string) => (optLang === 'ur' ? ur : en);

  // --- ONE stock list (blocks / lots) --------------------------------------
  const [lots, setLots] = useState<SimpleStockLot[]>(DEFAULT_LOTS);
  const [stockLoaded, setStockLoaded] = useState(false);
  const [selectedLotId, setSelectedLotId] = useState<string>(DEFAULT_LOTS[0].id);
  const [activeSlabIdx, setActiveSlabIdx] = useState(0);
  const [slabPhotos, setSlabPhotos] = useState<Record<string, Record<number, string>>>({});
  const [showBlockForm, setShowBlockForm] = useState(false);
  const [stockNote, setStockNote] = useState('');

  // Block entry form (the single upload place for a block).
  const [newBlockNo, setNewBlockNo] = useState('');
  const [newBlockName, setNewBlockName] = useState('');
  const [newName, setNewName] = useState('');
  const [newWidth, setNewWidth] = useState(60);
  const [newLength, setNewLength] = useState(110);
  const [newQty, setNewQty] = useState(1);
  const [newRate, setNewRate] = useState(480);
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const blockPhotoRef = useRef<HTMLInputElement>(null);
  const slabPhotoRef = useRef<HTMLInputElement>(null);
  const [slabPhotoTarget, setSlabPhotoTarget] = useState<{ lotId: string; idx: number } | null>(null);

  // --- Job + category --------------------------------------------------------
  const [job, setJob] = useState<JobId>('flooring');
  const [bookmatch, setBookmatch] = useState(true);
  const [bmStyle, setBmStyle] = useState<'diamond' | 'butterfly'>('diamond');
  const [zoom, setZoom] = useState(1);

  // Challan opened in the optimizer (Sir, 2026-12-06): its pieces are loaded
  // onto the cutting diagram once; the banner stays until Sir clears it.
  const [challanBanner, setChallanBanner] = useState<ChallanLoad | null>(null);
  const challanAppliedRef = useRef(false);

  // Flooring: room + tile + pattern.
  const [roomLenFt, setRoomLenFt] = useState(14);
  const [roomWidFt, setRoomWidFt] = useState(12);
  const [tileSizeId, setTileSizeId] = useState<'12x24' | '24x24' | 'custom'>('12x24');
  const [tileW, setTileW] = useState(12);
  const [tileL, setTileL] = useState(24);
  const [pattern, setPattern] = useState<FloorPattern>('bookmatch2');
  // Border design for the floor planner (diagram-side picker only — the
  // calculator's own pattern buttons are untouched). Separate from the
  // laying pattern, so brick / herringbone can also have a border.
  const [floorBorder, setFloorBorder] = useState<'none' | 'border' | 'medallion'>('none');

  // Kitchen / vanity fields.
  const [kLen, setKLen] = useState(96);
  const [kDepth, setKDepth] = useState(26);
  const [kBacksplash, setKBacksplash] = useState(6);
  const [kApron, setKApron] = useState(0);
  const [kSink, setKSink] = useState(false);
  const [kHob, setKHob] = useState(false);
  const [kVein, setKVein] = useState<'length' | 'width'>('length');

  // Stairs fields. Latak is ALWAYS book-match (Sir's rule).
  const [stSteps, setStSteps] = useState(10);
  const [stTreadLen, setStTreadLen] = useState(42);
  const [stTreadDepth, setStTreadDepth] = useState(12);
  const [stRiserH, setStRiserH] = useState(6);
  const [stLatak, setStLatak] = useState(2);
  const [stSkirting, setStSkirting] = useState(false);
  const [stLanding, setStLanding] = useState(false);

  // Window sill fields.
  const [wLen, setWLen] = useState(48);
  const [wWid, setWWid] = useState(8);
  const [wBullnose, setWBullnose] = useState(true);
  const [wPolish, setWPolish] = useState(true);
  const [wQty, setWQty] = useState(1);

  // Pieces (non-flooring jobs) + one-piece form.
  const [pieces, setPieces] = useState<SimplePiece[]>(JOB_PIECES.stairs);
  const [pieceLen, setPieceLen] = useState(42);
  const [pieceWid, setPieceWid] = useState(12);
  const [pieceQty, setPieceQty] = useState(1);
  const [pieceName, setPieceName] = useState('');

  // No-marble mode: plain slab size just for the diagram (no marble, no rate).
  const [plainSlabW, setPlainSlabW] = useState(60);
  const [plainSlabL, setPlainSlabL] = useState(110);

  // Rooms — which room gets what job and which marble, with the diagram.
  const [rooms, setRooms] = useState<SimpleRoom[]>([
    { id: 'room-1', name: 'کمرہ 1: ڈرائنگ روم', job: 'flooring', lotId: DEFAULT_LOTS[0].id },
  ]);
  const [activeRoomId, setActiveRoomId] = useState('room-1');
  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0];

  // Attached drawings (AutoCAD / PDF / photo) — one attach place only.
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [previewAttId, setPreviewAttId] = useState<string | null>(null);
  const attachRef = useRef<HTMLInputElement>(null);

  // --- Bill ------------------------------------------------------------------
  const [customerName, setCustomerName] = useState('');
  const [rftRate, setRftRate] = useState(100);
  const [billingMode, setBillingMode] = useState<'marble' | 'cutting'>('marble');
  const [useRemnantsFirst, setUseRemnantsFirst] = useState(false);
  const [copied, setCopied] = useState(false);
  const billRef = useRef<HTMLDivElement>(null);
  const shareRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<HTMLDivElement>(null);
  const stockRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const svgWrapRef = useRef<HTMLDivElement>(null);

  // Load saved stock once (old stock stays; nothing is ever replaced here).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SimpleStockLot[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLots(parsed);
          setSelectedLotId(parsed[0].id);
          setRooms((prev) =>
            prev.map((r, i) => (i === 0 ? { ...r, lotId: parsed[0].id } : r)),
          );
        }
      }
      const photosRaw = window.localStorage.getItem(SLAB_PHOTOS_KEY);
      if (photosRaw) {
        const parsed = JSON.parse(photosRaw) as Record<string, Record<number, string>>;
        if (parsed && typeof parsed === 'object') setSlabPhotos(parsed);
      }
    } catch {
      // Corrupt save -> keep the defaults; old stock is never wiped by this.
    }
    setStockLoaded(true);
  }, []);

  // Persist every change (append-only by construction).
  useEffect(() => {
    if (!stockLoaded) return;
    try {
      window.localStorage.setItem(STOCK_STORAGE_KEY, JSON.stringify(lots));
    } catch {
      // Storage full/blocked: stock still works for this session.
    }
  }, [lots, stockLoaded]);

  // Challan opened in the optimizer: put its pieces / sizes on the cutting
  // diagram once, fitted into the available stock. Runs once per load.
  useEffect(() => {
    if (!initialChallanLoad || challanAppliedRef.current) return;
    challanAppliedRef.current = true;
    const load = initialChallanLoad;
    setJob(load.job);
    setBookmatch(load.bookMatch);
    if (load.job === 'flooring') {
      if (load.roomLenFt) setRoomLenFt(load.roomLenFt);
      if (load.roomWidFt) setRoomWidFt(load.roomWidFt);
    } else {
      setPieces(
        load.pieces.map((p) => ({
          id: p.id,
          label: p.label,
          lengthIn: p.lengthIn,
          widthIn: p.widthIn,
          qty: p.qty,
        })),
      );
    }
    if (load.customerName) setCustomerName(load.customerName);
    setChallanBanner(load);
    onChallanLoadApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialChallanLoad]);

  useEffect(() => {
    if (!stockLoaded) return;
    try {
      window.localStorage.setItem(SLAB_PHOTOS_KEY, JSON.stringify(slabPhotos));
    } catch {
      // Photos are large; if storage is full the session copy still works.
    }
  }, [slabPhotos, stockLoaded]);

  const isNoMarble = selectedLotId === NO_MARBLE_LOT.id;
  const selectedLot: SimpleStockLot = isNoMarble
    ? { ...NO_MARBLE_LOT, widthIn: plainSlabW, lengthIn: plainSlabL }
    : lots.find((l) => l.id === selectedLotId) ?? lots[0] ?? NO_MARBLE_LOT;
  const totalSlabs = lots.reduce((s, l) => s + l.quantity, 0);
  const totalSqFt = lots.reduce((s, l) => s + (l.widthIn * l.lengthIn * l.quantity) / 144, 0);

  // Photo of the active slab: its own photo first, then the lot's real
  // photo (catalogue match), then the plain white-marble swatch — never
  // the old blank swatch and never a missing file.
  const selectedLotPhoto = resolveLotPhoto(selectedLot, marbles);
  const activeSlabPhoto =
    slabPhotos[selectedLot.id]?.[activeSlabIdx] ?? selectedLotPhoto ?? WHITE_MARBLE_SWATCH_SVG;
  const slabCount = Math.min(selectedLot.quantity, 50);

  // Picking a stock also records it on the active room (room -> marble).
  const selectLot = (id: string) => {
    setSelectedLotId(id);
    setActiveSlabIdx(0);
    setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, lotId: id } : r)));
  };

  const lotName = (lotId: string) =>
    lotId === NO_MARBLE_LOT.id
      ? 'بغیر ماربل'
      : lots.find((l) => l.id === lotId)?.materialName ?? '—';

  // --- Stock actions: append only -------------------------------------------
  const saveNewBlock = () => {
    const name = newName.trim() || 'نیا ماربل';
    const lot: SimpleStockLot = {
      id: uid('lot'),
      blockNo: newBlockNo.trim() || `B-${Math.floor(100 + Math.random() * 900)}`,
      blockName: newBlockName.trim() || name,
      materialName: name,
      lotId: `LOT-${Math.floor(100 + Math.random() * 900)}`,
      widthIn: Math.max(12, newWidth || 60),
      lengthIn: Math.max(24, newLength || 110),
      quantity: Math.max(1, newQty || 1),
      ratePerSqFt: Math.max(0, newRate || 0),
      imageUrl: newPhoto,
    };
    // APPEND next to the old lots — the old list is never replaced.
    setLots((prev) => [...prev, lot]);
    selectLot(lot.id);
    setShowBlockForm(false);
    setNewBlockNo('');
    setNewBlockName('');
    setNewName('');
    setNewPhoto(null);
    setStockNote(`نیا بلاک شامل ہو گیا — ${name}۔ پرانا اسٹاک ویسے ہی موجود ہے۔`);
  };

  const applyMasterToAll = () => {
    if (!selectedLotPhoto) return;
    const next: Record<number, string> = {};
    for (let i = 0; i < selectedLot.quantity; i++) next[i] = selectedLotPhoto;
    setSlabPhotos((prev) => ({ ...prev, [selectedLot.id]: next }));
    setStockNote('ماسٹر تصویر تمام سلیبوں پر لگا دی گئی۔');
  };

  const rotateActiveSlabPhoto = async (deg: number) => {
    try {
      const rotated = await rotateDataUrl(activeSlabPhoto, deg);
      setSlabPhotos((prev) => ({
        ...prev,
        [selectedLot.id]: { ...(prev[selectedLot.id] ?? {}), [activeSlabIdx]: rotated },
      }));
    } catch {
      setStockNote('تصویر گھمانی نہیں جا سکی۔');
    }
  };

  const pickJob = (next: JobId) => {
    setJob(next);
    // The active room records which job goes in it.
    setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, job: next } : r)));
    if (next !== 'flooring') {
      setPieces(JOB_PIECES[next].map((p) => ({ ...p })));
    }
  };

  const activateRoom = (room: SimpleRoom) => {
    setActiveRoomId(room.id);
    setJob(room.job);
    setSelectedLotId(room.lotId);
    setActiveSlabIdx(0);
    if (room.job !== 'flooring') {
      setPieces(JOB_PIECES[room.job].map((p) => ({ ...p })));
    }
  };

  const addRoom = () => {
    const room: SimpleRoom = {
      id: uid('room'),
      name: `کمرہ ${rooms.length + 1}`,
      job,
      lotId: selectedLotId,
    };
    setRooms((prev) => [...prev, room]);
    setActiveRoomId(room.id);
  };

  // --- Category builders: smart form -> pieces -------------------------------
  const buildKitchenPieces = () => {
    const next: SimplePiece[] = [
      { id: 'kt-top', label: `${t('کچن ٹاپ', 'Kitchen Top')}${kSink ? ` (${t('سنک کٹ آؤٹ', 'Sink Cutout')})` : ''}${kHob ? ` (${t('ہوب کٹ آؤٹ', 'Hob Cutout')})` : ''}`, lengthIn: kLen, widthIn: kDepth, qty: 1 },
    ];
    if (kBacksplash > 0) next.push({ id: 'kt-splash', label: 'بیک سپلیش', lengthIn: kLen, widthIn: kBacksplash, qty: 1 });
    if (kApron > 0) next.push({ id: 'kt-apron', label: 'ایپرن / ڈراپ ایج', lengthIn: kLen, widthIn: kApron, qty: 1 });
    setPieces(next);
  };

  const buildVanityPieces = () => {
    const next: SimplePiece[] = [
      { id: 'vn-top', label: `${t('وینٹی ٹاپ', 'Vanity Top')}${kSink ? ` (${t('سنک کٹ آؤٹ', 'Sink Cutout')})` : ''}`, lengthIn: kLen, widthIn: kDepth, qty: 1 },
    ];
    if (kBacksplash > 0) next.push({ id: 'vn-splash', label: 'بیک سپلیش', lengthIn: kLen, widthIn: kBacksplash, qty: 1 });
    if (kApron > 0) next.push({ id: 'vn-apron', label: 'ایپرن / ڈراپ ایج', lengthIn: kLen, widthIn: kApron, qty: 1 });
    setPieces(next);
  };

  const buildStairsPieces = () => {
    const next: SimplePiece[] = [
      { id: 'st-step', label: 'سٹیپ (پائیدان)', lengthIn: stTreadLen, widthIn: stTreadDepth, qty: stSteps },
      { id: 'st-riser', label: 'رائزر (ٹھوکر)', lengthIn: stTreadLen, widthIn: stRiserH, qty: stSteps },
      { id: 'st-latak', label: 'لٹک (ہمیشہ بک میچ)', lengthIn: stTreadLen, widthIn: Math.max(1, stLatak), qty: stSteps },
    ];
    if (stSkirting) next.push({ id: 'st-skirt', label: t('اسکرٹنگ', 'Skirting'), lengthIn: stTreadLen, widthIn: 6, qty: stSteps });
    if (stLanding) next.push({ id: 'st-land', label: t('لینڈنگ سلیب', 'Landing Slab'), lengthIn: stTreadLen, widthIn: 24, qty: 1 });
    setPieces(next);
  };

  const buildWindowPieces = () => {
    setPieces([
      {
        id: 'ws-sill',
        label: `${t('ونڈو سل', 'Window Sill')}${wBullnose ? ` (${t('بل نوز', 'Bullnose')})` : ''}${wPolish ? ` (${t('پالش ایج', 'Polished Edge')})` : ''}`,
        lengthIn: wLen,
        widthIn: wWid,
        qty: wQty,
      },
    ]);
  };

  const applyJobPreset = (next: JobId) => {
    if (next === 'flooring') return;
    setPieces(JOB_PIECES[next].map((p) => ({ ...p })));
  };

  // VIP header steps: jump to a section with a smooth scroll. Step 3
  // ("Optimize Cut") also builds the job's pieces first when the diagram
  // is still empty, so the button always shows a result.
  const scrollToSection = (ref: { current: { scrollIntoView: (options?: ScrollIntoViewOptions) => void } | null }) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const handleOptimizeStep = () => {
    if (job !== 'flooring' && pieces.length === 0) applyJobPreset(job);
    scrollToSection(canvasRef);
  };

  // --- Flooring pieces: room size + tile size -> tiles ------------------------
  const floorPieces = useMemo(() => {
    if (job !== 'flooring') return [];
    const tw = tileSizeId === '12x24' ? 12 : tileSizeId === '24x24' ? 24 : tileW;
    const tl = tileSizeId === '12x24' ? 24 : tileSizeId === '24x24' ? 24 : tileL;
    const roomAreaSqFt = roomLenFt * roomWidFt;
    const tileAreaSqFt = (tw * tl) / 144;
    const count = Math.max(1, Math.ceil(roomAreaSqFt / tileAreaSqFt));
    const tiles: SimplePiece[] = [
      { id: 'fl-tile', label: `ٹائل ${tw}×${tl}`, lengthIn: tl, widthIn: tw, qty: count },
    ];
    // Border strips come from the pattern OR the diagram-side border design
    // picker (floorBorder), so brick / herringbone can also have a border.
    if (pattern === 'border' || floorBorder === 'border' || floorBorder === 'medallion') {
      const per = 2 * Math.ceil((roomLenFt * 12) / tl) + 2 * Math.ceil((roomWidFt * 12) / tl);
      tiles.push({ id: 'fl-border', label: 'بارڈر پٹی', lengthIn: tl, widthIn: 6, qty: per });
    }
    if (pattern === 'medallion' || floorBorder === 'medallion') {
      tiles.push({ id: 'fl-medallion', label: 'میڈلین', lengthIn: 24, widthIn: 24, qty: 1, shape: 'circle' });
    }
    return tiles;
  }, [job, roomLenFt, roomWidFt, tileSizeId, tileW, tileL, pattern, floorBorder]);

  // Room-layout diagram values — SAME tile size as floorPieces above, so
  // the room plan and the slab diagram below can never disagree.
  const floorRoom = useMemo(() => {
    const tw = tileSizeId === '12x24' ? 12 : tileSizeId === '24x24' ? 24 : tileW;
    const tl = tileSizeId === '12x24' ? 24 : tileSizeId === '24x24' ? 24 : tileL;
    const roomWIn = roomWidFt * 12;
    const roomLIn = roomLenFt * 12;
    const cols = Math.max(1, Math.ceil(roomWIn / tw));
    const rows = Math.max(1, Math.ceil(roomLIn / tl));
    return {
      tw,
      tl,
      roomWIn,
      roomLIn,
      cols,
      rows,
      drawCols: Math.min(cols, 30),
      drawRows: Math.min(rows, 30),
      capped: cols > 30 || rows > 30,
      diagCount: Math.ceil((roomWIn + roomLIn) / tw) + 1,
    };
  }, [tileSizeId, tileW, tileL, roomLenFt, roomWidFt]);

  const piecesForJob: SimplePiece[] = job === 'flooring' ? floorPieces : pieces;

  // Book-match for this job: flooring patterns decide it; stairs latak is
  // always book-match, so stairs keeps the toggle on by default.
  const bmForJob = job === 'flooring' ? pattern === 'bookmatch2' || pattern === 'bookmatch4' : bookmatch;
  const effectiveBmStyle: 'diamond' | 'butterfly' =
    job === 'flooring' && pattern === 'bookmatch4' ? 'butterfly' : bmStyle;

  // --- Packing + THE ONE shared bill calculation ------------------------------
  const usableW = Math.max(1, selectedLot.widthIn - edgeTrimIn * 2);
  const usableL = Math.max(1, selectedLot.lengthIn - edgeTrimIn * 2);
  const packed = useMemo(
    () =>
      packPieces(piecesForJob, usableW, usableL, kerfIn, bmForJob, effectiveBmStyle, {
        brick: job === 'flooring' && pattern === 'brick',
        herringbone: job === 'flooring' && pattern === 'herringbone',
      }),
    [piecesForJob, usableW, usableL, kerfIn, bmForJob, effectiveBmStyle, job, pattern],
  );

  const remnants = useMemo(
    () => computeRemnants(packed.slabs, selectedLot.widthIn, selectedLot.lengthIn),
    [packed, selectedLot.widthIn, selectedLot.lengthIn],
  );

  // THE ONE bill: this single object feeds the bill view AND the order
  // total, so the two can never disagree again.
  const bill = useMemo(() => {
    const cutRft = piecesForJob.reduce((s, p) => s + ((2 * (p.lengthIn + p.widthIn)) / 12) * p.qty, 0);
    const usedAreaSqFt = piecesForJob.reduce((s, p) => s + (p.lengthIn * p.widthIn * p.qty) / 144, 0);
    const slabsUsed = packed.slabs.length;
    const slabAreaSqFt = (selectedLot.widthIn * selectedLot.lengthIn) / 144;
    const materialCost =
      billingMode === 'cutting' || isNoMarble ? 0 : Math.round(slabsUsed * slabAreaSqFt * selectedLot.ratePerSqFt);
    const cuttingCost = Math.round(cutRft * rftRate);
    const grandTotal = materialCost + cuttingCost;
    return {
      slabsUsed,
      slabsLeft: Math.max(0, selectedLot.quantity - slabsUsed),
      cutRft,
      usedAreaSqFt,
      slabAreaSqFt,
      totalSlabAreaSqFt: slabsUsed * slabAreaSqFt,
      materialCost,
      cuttingCost,
      grandTotal,
      unplaced: packed.unplaced.length,
    };
  }, [piecesForJob, packed, selectedLot, billingMode, isNoMarble, rftRate]);

  const jobUr = JOBS.find((j) => j.id === job)?.ur ?? '';
  const jobEn = JOBS.find((j) => j.id === job)?.en ?? '';

  const billText = [
    'اسٹون ایکسپرٹ — بل',
    `گاہک: ${customerName || '—'}`,
    `کام: ${jobUr} — ${selectedLot.materialName}`,
    billingMode === 'cutting' || isNoMarble
      ? 'ماربل: نہیں — صرف کٹنگ کا بل'
      : `سلیب: ${bill.slabsUsed} × ${Math.round(bill.slabAreaSqFt)} فٹ × ${selectedLot.ratePerSqFt} روپے = ${bill.materialCost.toLocaleString()} روپے`,
    `کٹنگ: ${Math.round(bill.cutRft)} فٹ × ${rftRate} روپے = ${bill.cuttingCost.toLocaleString()} روپے`,
    `کل: ${bill.grandTotal.toLocaleString()} روپے`,
  ].join('\n');

  const sendToOrder = () => {
    if (!onSendToManualOrder) return;
    const cutParts: CutPartInput[] = piecesForJob.map((p, i) => ({
      id: p.id,
      label: p.label,
      length: p.lengthIn,
      width: p.widthIn,
      quantity: p.qty,
      allowRotation: true,
      isBookmatchedPair: bmForJob,
      installZone:
        job === 'stairs' ? ('stairs' as const)
        : job === 'kitchen' || job === 'vanity' ? ('counter' as const)
        : job === 'window_sill' ? ('wall' as const)
        : ('floor' as const),
      priority: 'normal' as const,
      color: PIECE_COLORS[i % PIECE_COLORS.length],
    }));
    const slabConfig: StockSlabConfig = {
      materialName: selectedLot.materialName,
      lotId: selectedLot.lotId,
      length: selectedLot.lengthIn,
      width: selectedLot.widthIn,
      quantity: selectedLot.quantity,
      kerf: kerfIn,
      edgeTrim: edgeTrimIn,
      minOffcutLength: 12,
      minOffcutWidth: 6,
      ratePerSqFt: selectedLot.ratePerSqFt,
    };
    // Summary comes from the SAME bill object the screen shows.
    const summary: OptimizationSummary = {
      slabs: [],
      unplacedPieces: [],
      totalSlabsUsed: bill.slabsUsed,
      totalSlabsAvailable: selectedLot.quantity,
      extraSlabsNeeded: Math.max(0, bill.slabsUsed - selectedLot.quantity),
      totalPiecesRequested: cutParts.reduce((s, p) => s + p.quantity, 0),
      totalPiecesPlaced: cutParts.reduce((s, p) => s + p.quantity, 0),
      totalSlabAreaSqFt: bill.totalSlabAreaSqFt,
      totalUsedAreaSqFt: bill.usedAreaSqFt,
      totalUsableOffcutAreaSqFt: 0,
      totalScrapWasteAreaSqFt: 0,
      overallYieldPercent:
        bill.totalSlabAreaSqFt > 0
          ? Math.min(100, (bill.usedAreaSqFt / bill.totalSlabAreaSqFt) * 100)
          : 0,
      overallWastePercent: 0,
      estimatedTotalSlabCostPKR: bill.materialCost,
      estimatedNetUsedCostPKR: bill.materialCost,
      estimatedWasteCostPKR: 0,
    };
    onSendToManualOrder({
      materialName: selectedLot.materialName,
      lotId: selectedLot.lotId,
      unit: 'in',
      slabConfig,
      parts: cutParts,
      summary,
    });
  };

  const addPiece = () => {
    const label = pieceName.trim() || `پیس ${pieces.length + 1}`;
    setPieces((prev) => [
      ...prev,
      {
        id: uid('piece'),
        label,
        lengthIn: Math.max(1, pieceLen || 1),
        widthIn: Math.max(1, pieceWid || 1),
        qty: Math.max(1, pieceQty || 1),
      },
    ]);
    setPieceName('');
  };

  const saveRemnantsToStock = () => {
    if (remnants.length === 0) return;
    setLots((prev) => [
      ...prev,
      ...remnants.map((r) => ({
        id: uid('lot'),
        blockNo: `OFF-${r.fromSlab}`,
        blockName: 'بچا ہوا پیس',
        materialName: `${selectedLot.materialName} (بچا ہوا پیس)`,
        lotId: `OFFCUT-${Math.floor(100 + Math.random() * 900)}`,
        widthIn: r.widthIn,
        lengthIn: r.lengthIn,
        quantity: 1,
        ratePerSqFt: selectedLot.ratePerSqFt,
        imageUrl: selectedLot.imageUrl,
      })),
    ]);
    setStockNote(`${remnants.length} بچے ہوئے پیس اسٹاک میں محفوظ ہو گئے — اگلے چھوٹے آرڈر میں پہلے یہی استعمال ہوں گے۔`);
  };

  // Remnants first: pick the smallest offcut lot that fits the biggest piece.
  const applyRemnantsFirst = (on: boolean) => {
    setUseRemnantsFirst(on);
    if (!on) return;
    const biggest = piecesForJob.reduce(
      (m, p) => Math.max(m, p.lengthIn * p.widthIn),
      0,
    );
    const offcuts = lots.filter((l) => l.materialName.includes('بچا ہوا'));
    const fitting = offcuts
      .filter((l) => l.widthIn * l.lengthIn >= biggest)
      .sort((a, b) => a.widthIn * a.lengthIn - b.widthIn * b.lengthIn);
    if (fitting.length > 0) {
      selectLot(fitting[0].id);
      setStockNote('بچا ہوا پیس پہلے چنا گیا — نیا سلیب نہیں کاٹا جائے گا۔');
    } else {
      setStockNote('کوئی بچا ہوا پیس اس سائز میں نہیں ہے — نیا سلیب استعمال ہو گا۔');
    }
  };

  // DXF (AutoCAD) export of the current diagram. A PDF cannot be turned
  // into a DWG inside a browser — that needs AutoCAD — so the diagram drawn
  // here is exported as DXF, which AutoCAD opens directly.
  const downloadDxf = () => {
    const rects: Array<{ x: number; y: number; w: number; l: number; label: string }> = [];
    packed.slabs.forEach((slab, si) => {
      const yOff = si * (selectedLot.lengthIn + 12);
      rects.push({ x: 0, y: yOff, w: selectedLot.widthIn, l: selectedLot.lengthIn, label: `Slab ${si + 1}` });
      slab.rects.forEach((r) =>
        rects.push({ x: r.xIn, y: yOff + r.yIn, w: r.wIn, l: r.lIn, label: r.piece.label }),
      );
    });
    if (rects.length === 0) {
      rects.push({ x: 0, y: 0, w: selectedLot.widthIn, l: selectedLot.lengthIn, label: 'Slab' });
    }
    const blob = new Blob([buildDxf(rects)], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stone-expert-${job}-cutting.dxf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Diagram as a PNG image (for WhatsApp sharing with the bill).
  const downloadDiagramPng = () => {
    const svg = svgWrapRef.current?.querySelector('svg');
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width || 800;
      canvas.height = img.height || 600;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `stone-expert-${job}-diagram.png`;
      a.click();
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const onAttachFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Attachment[] = Array.from(files).map((f) => {
      const lower = f.name.toLowerCase();
      const kind: Attachment['kind'] = lower.endsWith('.pdf')
        ? 'pdf'
        : f.type.startsWith('image/')
          ? 'image'
          : lower.endsWith('.dwg') || lower.endsWith('.dxf')
            ? 'cad'
            : 'other';
      return { id: uid('att'), name: f.name, size: f.size, kind, url: URL.createObjectURL(f) };
    });
    setAttachments((prev) => [...prev, ...next]);
    if (next.length > 0) setPreviewAttId(next[0].id);
  };

  const totalPiecesCount = piecesForJob.reduce((s, p) => s + p.qty, 0);

  // --- Render: Round 5 stacked flow ------------------------------------------
  return (
    <div dir={optLang === 'ur' ? 'rtl' : 'ltr'} className={`w-full max-w-full min-w-0 overflow-x-clip rounded-[14px] border border-[#d8d4c9] bg-[#eceae5] text-[#1c1e1c] shadow-[0_1px_3px_rgba(28,30,28,0.10)] ${night ? 'opt-night' : ''}`}>
      {/* NIGHT MODE (Sir, 2026-12-07): the same workspace, dark background.
          Scoped overrides only — the layout and the diagrams are untouched,
          and the SVG blueprints stay light so they stay readable. */}
      {night && (
        <style>{`
          .opt-night { background-color: #20241f !important; border-color: #3a3f38 !important; color: #f2f0ea !important; }
          .opt-night .bg-white { background-color: #262b26 !important; }
          .opt-night .bg-\\[\\#f7f5f0\\] { background-color: #2e332e !important; }
          .opt-night .bg-\\[\\#f6ead0\\] { background-color: #4a3d1e !important; }
          .opt-night .bg-\\[\\#eceae5\\] { background-color: #20241f !important; }
          .opt-night .bg-\\[\\#e9e6df\\] { background-color: #2e332e !important; }
          .opt-night .text-\\[\\#1c1e1c\\] { color: #f2f0ea !important; }
          .opt-night .text-\\[\\#5c6058\\] { color: #b9b6ab !important; }
          .opt-night .border-\\[\\#d8d4c9\\] { border-color: #44483f !important; }
          .opt-night .border-\\[\\#c9c4b8\\] { border-color: #44483f !important; }
          .opt-night input, .opt-night select { color-scheme: dark; }
        `}</style>
      )}
      {/* Challan opened in the optimizer: show which order's pieces are on the diagram. */}
      {challanBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[14px] border-b-2 border-amber-500/60 bg-amber-500/15 px-3 py-2 text-xs font-bold">
          <span>
            {t('چالان سے لوڈ ہوا — آرڈر #', 'Loaded from challan — Order #')}{challanBanner.orderId}
            {challanBanner.customerName ? ` · ${challanBanner.customerName}` : ''} ·{' '}
            {challanBanner.source === 'delivery' ? t('ڈیلیوری چالان', 'Delivery Challan') : challanBanner.source === 'production' ? t('پروڈکشن چالان', 'Production Challan') : t('کوٹیشن', 'Quotation')} ·{' '}
            {challanBanner.materialName} ·{' '}
            {challanBanner.job === 'flooring'
              ? `کمرہ ${challanBanner.roomLenFt ?? ''} × ${challanBanner.roomWidFt ?? ''} فٹ`
              : `${challanBanner.pieces.reduce((s, p) => s + p.qty, 0)} پیس`}
            {' '}{t('— نیچے ڈایاگرام میں دیکھیں کہ یہ اسٹاک سے کیسے کٹے گا۔', '— see below in the diagram how it cuts from this stock.')}
          </span>
          <button
            type="button"
            onClick={() => setChallanBanner(null)}
            className="rounded-md border border-amber-600/50 bg-white px-2 py-1 text-[11px] font-extrabold text-amber-700 hover:bg-amber-500/20"
          >
            {t('ہٹائیں', 'Remove')}
          </button>
        </div>
      )}
      {/* Title bar — Round 5 look: plain title + kerf/trim + view toggle, nothing fixed */}
      <div className="flex flex-wrap items-center gap-2 rounded-t-[14px] border-b-2 border-[#b8860b]/60 bg-white px-3 py-2.5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-[12px] bg-[#1c1e1c] px-3 py-2 text-sm font-extrabold text-[#f5c542] hover:bg-[#2a2d2a]"
          >
            {t('← واپس — مینوئل آرڈر', '← Back — Manual Orders')}
          </button>
        )}
        <span className="text-lg font-extrabold text-[#1c1e1c]">
          {t('کٹنگ آپٹیمائزر', 'Cutting Optimizer')}{' '}
          <span className="text-xs font-bold text-[#5c6058]">{t('Cutting Optimizer', 'کٹنگ آپٹیمائزر')}</span>
        </span>
        <span className="ms-auto inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('photo')}
            className={`rounded-lg px-3 py-2 text-xs font-extrabold ${viewMode === 'photo' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
          >
            {t('🖼️ اصلی ماربل تصویر', '🖼️ Real Marble Photo')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cad')}
            className={`rounded-lg px-3 py-2 text-xs font-extrabold ${viewMode === 'cad' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
          >
            {t('📐 آٹو کیڈ (صاف خاکہ)', '📐 AutoCAD (Clean Sketch)')}
          </button>
        </span>
        {/* ONE language button + day/night button (Sir, 2026-12-07): the
            language button flips every label in this optimizer between
            Urdu and English; the moon/sun button flips the background. */}
        <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
          <button
            type="button"
            onClick={() => setOptLang(optLang === 'ur' ? 'en' : 'ur')}
            className="rounded-lg bg-[#1c1e1c] px-3 py-2 text-xs font-extrabold text-[#f5c542]"
            title={t('انگریزی میں دیکھیں', 'Switch to Urdu')}
          >
            {optLang === 'ur' ? '🌐 English' : '🌐 اردو'}
          </button>
          <button
            type="button"
            onClick={() => setNight((v) => !v)}
            className="rounded-lg px-3 py-2 text-xs font-extrabold text-[#1c1e1c]"
            title={t('رات کا رنگ (ڈارک)', 'Day colour (light)')}
          >
            {night ? t('☀️ دن', '☀️ Day') : t('🌙 رات', '🌙 Night')}
          </button>
        </span>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5c6058]">
          <label className="flex min-w-0 flex-wrap items-center gap-1">
            {t('آرے کی کاٹ (Blade Kerf — انچ):', 'Blade Kerf (inches):')}
            <input
              type="number"
              min={0}
              step={0.05}
              value={kerfIn}
              onChange={(e) => setKerfIn(Math.max(0, Number(e.target.value) || 0))}
              className="h-10 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
            />
          </label>
          <label className="flex min-w-0 flex-wrap items-center gap-1">
            {t('کنارے کی تراش (Edge Trim — انچ):', 'Edge Trim (inches):')}
            <input
              type="number"
              min={0}
              step={0.25}
              value={edgeTrimIn}
              onChange={(e) => setEdgeTrimIn(Math.max(0, Number(e.target.value) || 0))}
              className="h-10 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
            />
          </label>
          <span className="rounded-lg border border-[#d8d4c9] bg-[#f7f5f0] px-2 py-1">
            {t('اسٹاک:', 'Stock:')} {lots.length} {t('لاٹ', 'lots')} · {totalSlabs} {t('سلیب', 'slabs')} · {Math.round(totalSqFt)} {t('فٹ', 'sq ft')}
          </span>
          <span className="rounded-lg border border-[#d8d4c9] bg-[#f7f5f0] px-2 py-1">
            {t('منتخب:', 'Selected:')} {selectedLot.materialName} ({selectedLot.widthIn}&quot;×{selectedLot.lengthIn}&quot;)
          </span>
        </div>
      </div>
      {/* VIP 5 STEPS — one tap jumps to that part of the workspace */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#d8d4c9] bg-white px-3 py-2">
        <span className="text-xs font-extrabold text-[#5c6058]">{t('مراحل', 'Steps')}:</span>
        <button type="button" onClick={() => scrollToSection(catRef)}
          className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-3 py-2 text-xs font-extrabold text-[#1c1e1c] hover:bg-[#e9e6df]">
          <span className="text-[#7a5a00]">1 ·</span> {t('کیٹگری / ڈیزائن', 'Category / Design')}
        </button>
        <button type="button" onClick={() => scrollToSection(stockRef)}
          className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-3 py-2 text-xs font-extrabold text-[#1c1e1c] hover:bg-[#e9e6df]">
          <span className="text-[#7a5a00]">2 ·</span> {t('بلاک اور اسٹاک', 'Blocks & Stock')}
        </button>
        <button type="button" onClick={handleOptimizeStep}
          className="rounded-[12px] border-[1.5px] border-[#1c1e1c] bg-[#1c1e1c] px-3 py-2 text-xs font-extrabold text-[#f5c542] hover:bg-[#2a2d2a]">
          <span>3 ·</span> {t('کٹ بہتر کریں', 'Optimize Cut')}
        </button>
        <button type="button" onClick={() => scrollToSection(billRef)}
          className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-3 py-2 text-xs font-extrabold text-[#1c1e1c] hover:bg-[#e9e6df]">
          <span className="text-[#7a5a00]">4 ·</span> {t('بل بنائیں', 'Make Bill')}
        </button>
        <button type="button" onClick={() => scrollToSection(shareRef)}
          className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-3 py-2 text-xs font-extrabold text-[#1c1e1c] hover:bg-[#e9e6df]">
          <span className="text-[#7a5a00]">5 ·</span> {t('واٹس ایپ / پرنٹ', 'WhatsApp / Print')}
        </button>
      </div>
      {/* VIP WORKSPACE — desktop: 3 columns (stock | canvas | measurements + bill). Phone: stacked in the same order. */}
      <div className="grid grid-cols-1 gap-3 p-3 lg:grid-cols-[minmax(0,18%)_minmax(0,1fr)_minmax(0,30%)] lg:items-start">

        {/* ============ STOCK — VIP left panel ============ */}
        <section ref={stockRef} className="rounded-[14px] border border-[#d8d4c9] bg-white p-3 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-[#1c1e1c]">{t('بلاک اور اسٹاک', 'Blocks & Stock')}</span>
            <button
              type="button"
              onClick={() => setShowBlockForm((v) => !v)}
              className="ms-auto rounded-[10px] border-2 border-dashed border-[#b8860b] bg-transparent px-3 py-1.5 text-xs font-extrabold text-[#7a5a00] hover:bg-[#f6ead0]"
            >
              {t('+ نیا بلاک', '+ New Block')}
            </button>
          </div>

          {/* Block entry */}
          {showBlockForm && (
            <div className="mt-2 space-y-2 rounded-[12px] border-[1.5px] border-[#2e7d4f]/40 bg-[#f7f5f0] p-2.5">
              <div className="text-sm font-extrabold text-[#1c1e1c]">{t('نیا بلاک — یہیں لکھیں، یہیں سیو کریں', 'New Block — write here, save here')}</div>
              <label className="block text-[11px] font-bold text-[#5c6058]">
                {t('بلاک نمبر:', 'Block No:')}
                <input type="text" value={newBlockNo} onChange={(e) => setNewBlockNo(e.target.value)} placeholder="مثلاً B-301"
                  className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 text-sm font-semibold text-[#1c1e1c]" />
              </label>
              <label className="block text-[11px] font-bold text-[#5c6058]">
                {t('بلاک کا نام:', 'Block Name:')}
                <input type="text" value={newBlockName} onChange={(e) => setNewBlockName(e.target.value)} placeholder="مثلاً زیارت وائٹ بلاک"
                  className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 text-sm font-semibold text-[#1c1e1c]" />
              </label>
              <label className="block text-[11px] font-bold text-[#5c6058]">
                {t('ماربل کا نام:', 'Marble Name:')}
                <input type="text" list="simple-marble-names" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="مثلاً زیارت وائٹ"
                  className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 text-sm font-semibold text-[#1c1e1c]" />
                <datalist id="simple-marble-names">
                  {marbles.map((m) => (
                    <option key={m.id ?? m.name} value={m.name} />
                  ))}
                </datalist>
              </label>
              <div className="flex flex-wrap gap-2">
                <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                  {t('چوڑائی (انچ):', 'Width (inches):')}
                  <input type="number" min={12} value={newWidth} onChange={(e) => setNewWidth(Number(e.target.value) || 60)}
                    className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
                <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                  {t('لمبائی (انچ):', 'Length (inches):')}
                  <input type="number" min={24} value={newLength} onChange={(e) => setNewLength(Number(e.target.value) || 110)}
                    className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                  {t('سلیب تعداد:', 'Slab Count:')}
                  <input type="number" min={1} value={newQty} onChange={(e) => setNewQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
                <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                  {t('ریٹ (روپے/فٹ):', 'Rate (Rs/sq ft):')}
                  <input type="number" min={0} value={newRate} onChange={(e) => setNewRate(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => blockPhotoRef.current?.click()}
                  className="rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-3 py-2 text-xs font-bold text-[#5f7a8a] hover:bg-[#f7f5f0]">
                  {t('📷 ماسٹر بلاک تصویر', '📷 Master Block Photo')}
                </button>
                <input ref={blockPhotoRef} type="file" accept="image/*" className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      try { setNewPhoto(await processPhoto(f)); } catch { setNewPhoto(await fileToDataUrl(f)); }
                    }
                    e.target.value = '';
                  }} />
                {newPhoto && <span className="text-[11px] font-bold text-[#2e7d4f]">{t('✓ تصویر لگ گئی', '✓ Photo Added')}</span>}
              </div>
              <button type="button" onClick={saveNewBlock}
                className="w-full rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]">
                {t('سیو کریں — بلاک اسٹاک میں شامل ہو گا', 'Save — block joins the stock')}
              </button>
              <div className="text-[11px] text-[#5c6058]">{t('سیو کرتے ہی یہ بلاک نیچے والی لسٹ میں پرانے اسٹاک کے ساتھ آ جائے گا۔', 'On saving, this block joins the old stock in the list below.')}</div>
            </div>
          )}

          {/* No-marble card */}
          <button type="button" onClick={() => selectLot(NO_MARBLE_LOT.id)}
            className={`mt-2 w-full rounded-[12px] border-[1.5px] border-dashed p-2 text-right ${
              isNoMarble ? 'border-[#b8860b] bg-[#f6ead0] ring-2 ring-[#b8860b]/50' : 'border-[#c9c4b8] bg-[#f7f5f0]'
            }`}>
            <span className="block text-xs font-extrabold">{t('📄 بغیر ماربل — صرف ڈایاگرام / بل', '📄 No Marble — Diagram / Bill Only')}</span>
            <span className="block text-[11px] text-[#5c6058]">{t('ماربل کی قیمت صفر — صرف کٹنگ کا بل بنے گا', 'Marble price zero — cutting-only bill')}</span>
          </button>

          {isNoMarble && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[12px] border-2 border-dashed border-[#c9c4b8] bg-[#f7f5f0] p-2 text-xs font-bold text-[#5c6058]">
              <span>{t('سلیب سائز (صرف ڈایاگرام کے لیے):', 'Slab Size (diagram only):')}</span>
              <label className="flex items-center gap-1">
                چوڑائی:
                <input type="number" min={12} value={plainSlabW} onChange={(e) => setPlainSlabW(Math.max(12, Number(e.target.value) || 60))}
                  className="h-9 w-14 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
              </label>
              <label className="flex items-center gap-1">
                لمبائی:
                <input type="number" min={24} value={plainSlabL} onChange={(e) => setPlainSlabL(Math.max(24, Number(e.target.value) || 110))}
                  className="h-9 w-14 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
              </label>
            </div>
          )}

          {/* Block / lot list */}
          <div className="mt-2 text-xs font-extrabold text-[#5c6058]">{t('بلاک منتخب کریں:', 'Choose a Block:')}</div>
          <div className="mt-1 grid grid-cols-1 gap-1.5 lg:max-h-[380px] lg:overflow-y-auto lg:pr-1">
            {lots.map((lot) => {
              const active = lot.id === selectedLot.id;
              return (
                <button key={lot.id} type="button" onClick={() => selectLot(lot.id)}
                  className={`flex w-full min-w-0 items-center gap-2 rounded-[10px] border-[1.5px] p-1.5 text-right ${
                    active ? 'border-[#b8860b] bg-[#f6ead0] ring-1 ring-[#b8860b]/50' : 'border-[#d8d4c9] bg-[#f7f5f0]'
                  }`}>
                  <span className="relative h-10 w-12 shrink-0 overflow-hidden rounded-md bg-[#e9e6df]">
                    {/* Real marble photo (catalogue match) or the plain
                        white-marble swatch — never a blank tile or emoji. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={resolveLotPhoto(lot, marbles) ?? WHITE_MARBLE_SWATCH_SVG} alt={lot.materialName} onError={(e) => { e.currentTarget.src = WHITE_MARBLE_SWATCH_SVG; }} className="relative h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-extrabold">{lot.blockNo} · {lot.materialName}</span>
                    <span className="block text-[11px] text-[#5c6058]">
                      {lot.widthIn}&quot;×{lot.lengthIn}&quot; · {lot.quantity} سلیب · {lot.ratePerSqFt} روپے/فٹ
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Individual slab list — auto-generated from the block */}
          <div className="mt-3 flex items-center gap-2">
            <span className="text-xs font-extrabold text-[#5c6058]">سلیبیں — {selectedLot.blockNo} ({slabCount} دکھائی جا رہی ہیں)</span>
            {!isNoMarble && selectedLotPhoto && (
              <button type="button" onClick={applyMasterToAll}
                className="ms-auto rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 py-1.5 text-[11px] font-bold text-[#5f7a8a] hover:bg-[#f7f5f0]">
                {t('ماسٹر تصویر سب پر لگائیں', 'Apply Master Photo to All')}
              </button>
            )}
          </div>
          <div className="mt-1 grid grid-cols-2 gap-1.5 lg:max-h-[380px] lg:grid-cols-1 lg:overflow-y-auto lg:pr-1">
            {Array.from({ length: slabCount }).map((_, i) => {
              const photo = slabPhotos[selectedLot.id]?.[i] ?? selectedLotPhoto ?? WHITE_MARBLE_SWATCH_SVG;
              const active = i === activeSlabIdx;
              return (
                <div key={i} className={`flex w-full min-w-0 items-center gap-1.5 rounded-[10px] border-[1.5px] p-1.5 ${
                  active ? 'border-[#b8860b] bg-[#f6ead0]' : 'border-[#d8d4c9] bg-[#f7f5f0]'
                }`}>
                  <button type="button" onClick={() => setActiveSlabIdx(i)} className="flex min-w-0 flex-1 items-center gap-2 text-right">
                    <span className="relative h-10 w-12 shrink-0 overflow-hidden rounded-md bg-[#e9e6df]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo} alt={`سلیب ${i + 1}`} onError={(e) => { e.currentTarget.src = WHITE_MARBLE_SWATCH_SVG; }} className="relative h-full w-full object-cover" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-extrabold">سلیب {i + 1}{active ? ' ✓ منتخب' : ''}</span>
                      <span className="block text-[11px] text-[#5c6058]">{selectedLot.widthIn}&quot;×{selectedLot.lengthIn}&quot; · {selectedLot.materialName}</span>
                    </span>
                  </button>
                  {!isNoMarble && (
                    <button type="button" aria-label={`سلیب ${i + 1} کی تصویر لگائیں`} title="اس سلیب کی اپنی تصویر لگائیں"
                      onClick={() => { setSlabPhotoTarget({ lotId: selectedLot.id, idx: i }); slabPhotoRef.current?.click(); }}
                      className="shrink-0 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 py-1.5 text-base hover:bg-white">
                      📷
                    </button>
                  )}
                </div>
              );
            })}
            {slabCount === 0 && (
              <div className="rounded-[10px] border-2 border-dashed border-[#c9c4b8] bg-[#f7f5f0] p-3 text-xs font-bold text-[#5c6058]">
                {t('اس بلاک میں کوئی سلیب نہیں — نیا بلاک شامل کریں یا تعداد بڑھائیں۔', 'No slabs in this block — add a new block or raise the count.')}
              </div>
            )}
          </div>
          <input ref={slabPhotoRef} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f && slabPhotoTarget) {
                let url: string;
                try { url = await processPhoto(f); } catch { url = await fileToDataUrl(f); }
                setSlabPhotos((prev) => ({
                  ...prev,
                  [slabPhotoTarget.lotId]: { ...(prev[slabPhotoTarget.lotId] ?? {}), [slabPhotoTarget.idx]: url },
                }));
                setActiveSlabIdx(slabPhotoTarget.idx);
              }
              e.target.value = '';
            }} />

          {/* Remnants first */}
          <label className="mt-3 flex items-start gap-2 rounded-[12px] border-[1.5px] border-[#2e7d4f]/40 bg-[#f7f5f0] p-2 text-xs font-bold text-[#1c1e1c]">
            <input type="checkbox" checked={useRemnantsFirst} onChange={(e) => applyRemnantsFirst(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#2e7d4f]" />
            <span>
              {t('پہلے بچے ہوئے پیس استعمال کریں', 'Use Leftover Pieces First')}
              <span className="block text-[11px] font-normal text-[#5c6058]">{t('چھوٹے آرڈر کے لیے نیا سلیب کاٹنے سے پہلے بچا ہوا پیس چنا جائے گا۔', 'For a small order, a leftover piece is picked before cutting a new slab.')}</span>
            </span>
          </label>

          {stockNote && <div className="mt-2 text-[11px] font-bold text-[#2e7d4f]">{stockNote}</div>}
        </section>

        {/* ============ DIAGRAM — VIP center canvas ============ */}
        <section ref={canvasRef} className="rounded-[14px] border border-[#d8d4c9] bg-white p-3 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
          {/* Selected slab preview card — beside the main canvas */}
          <div className="mt-2 flex items-center gap-2 rounded-[12px] border-[1.5px] border-[#b8860b]/60 bg-[#f7f5f0] p-2">
            <span className="relative h-16 w-24 shrink-0 overflow-hidden rounded-[10px] border border-[#d8d4c9] bg-[#e9e6df]">
              <span className="absolute inset-0 flex items-center justify-center text-2xl">🪨</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={activeSlabPhoto} alt={`منتخب سلیب ${activeSlabIdx + 1}`} onError={(e) => { e.currentTarget.src = WHITE_MARBLE_SWATCH_SVG; }} className="relative h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-[#1c1e1c]">
                {jobUr} — سلیب {activeSlabIdx + 1} · {selectedLot.materialName}
              </span>
              <span className="block text-xs text-[#5c6058]">
                {selectedLot.widthIn}&quot;×{selectedLot.lengthIn}&quot; · {t('کٹی سلیب:', 'Cut slabs:')} {bill.slabsUsed} · {t('بچی سلیب:', 'Slabs left:')} {bill.slabsLeft} · {t('پیس:', 'Pieces:')} {totalPiecesCount}
              </span>
              <span className="block text-[11px] text-[#5c6058]">
                {viewMode === 'photo' ? t('اصلی ماربل تصویر والا منظر', 'Real marble photo view') : t('آٹو کیڈ والا منظر (صاف خاکہ)', 'AutoCAD view (clean sketch)')} · زوم: {Math.round(zoom * 100)}٪
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={() => rotateActiveSlabPhoto(-90)} title="تصویر بائیں گھمائیں"
                className="rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2.5 py-2 text-xs font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]">
                {t('↺ گھمائیں', '↺ Rotate')}
              </button>
              <button type="button" onClick={() => rotateActiveSlabPhoto(90)} title="تصویر دائیں گھمائیں"
                className="rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2.5 py-2 text-xs font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]">
                {t('گھمائیں ↻', 'Rotate ↻')}
              </button>
            </span>
          </div>

          {/* Diagram header — ONE book-match / random toggle + zoom, locked */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
              <button
                type="button"
                onClick={() => {
                  if (job === 'flooring') setPattern('bookmatch2');
                  setBookmatch(true);
                }}
                className={`rounded-lg px-4 py-2 text-sm font-extrabold ${bmForJob ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
              >
                {t('🦋 بک میچ', '🦋 Book-Match')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (job === 'flooring') setPattern('random');
                  setBookmatch(false);
                }}
                className={`rounded-lg px-4 py-2 text-sm font-extrabold ${!bmForJob ? 'bg-[#5f7a8a] text-white' : 'text-[#1c1e1c]'}`}
              >
                {t('🎲 رینڈم', '🎲 Random')}
              </button>
            </span>
            {bmForJob && (
              <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
                <button
                  type="button"
                  onClick={() => { setBmStyle('diamond'); if (job === 'flooring') setPattern('bookmatch2'); }}
                  className={`rounded-lg px-3 py-2 text-xs font-extrabold ${effectiveBmStyle === 'diamond' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
                >
                  {t('◆ ڈائمنڈ (2 طرفہ)', '◆ Diamond (2-way)')}
                </button>
                <button
                  type="button"
                  onClick={() => { setBmStyle('butterfly'); if (job === 'flooring') setPattern('bookmatch4'); }}
                  className={`rounded-lg px-3 py-2 text-xs font-extrabold ${effectiveBmStyle === 'butterfly' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
                >
                  {t('🦋 تتلی (4 طرفہ)', '🦋 Butterfly (4-way)')}
                </button>
              </span>
            )}
            {job === 'stairs' && (
              <span className="rounded-lg border border-[#b8860b]/60 bg-[#f6ead0] px-2 py-1.5 text-[11px] font-bold text-[#7a5a00]">
                {t('لٹک ہمیشہ بک میچ — رینڈم میں بھی لٹک بک میچ ہی رہے گا', 'Latak is always book-match — even in Random, latak stays book-match')}
              </span>
            )}
            <span className="ms-auto inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
              <button type="button" aria-label="زوم آؤٹ" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                className="rounded-lg px-3 py-2 text-sm font-extrabold text-[#1c1e1c] hover:bg-[#f7f5f0]">−</button>
              <button type="button" onClick={() => setZoom(1)}
                className="rounded-lg px-3 py-2 text-xs font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]">{Math.round(zoom * 100)}٪</button>
              <button type="button" aria-label="زوم ان" onClick={() => setZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))}
                className="rounded-lg px-3 py-2 text-sm font-extrabold text-[#1c1e1c] hover:bg-[#f7f5f0]">+</button>
            </span>
          </div>

          {bmForJob && (
            <BookmatchTwoSlabPanel
              defaultSlabWidthIn={selectedLot.widthIn}
              defaultSlabLengthIn={selectedLot.lengthIn}
              slabPhoto={activeSlabPhoto}
              materialName={selectedLot.materialName}
            />
          )}

          {/* Flooring design picker + room layout diagram — same clean light blueprint
              style as the slab diagrams below (Sir: the floor planner gets
              its diagram next to the calculator, light blueprint).
              The calculator in the right panel is untouched. The room plan
              and the slab diagram below both come from the SAME pieces
              (floorPieces: same tile size, same count), so they can never
              disagree. */}
          {job === 'flooring' && (
            <>
              {/* Design picker — 12x24 laying designs + border designs */}
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-2">
                <span className="text-xs font-extrabold text-[#1c1e1c]">{t('12×24 ڈیزائن:', '12×24 Designs:')}</span>
                <span className="inline-flex flex-wrap items-center gap-1">
                  {FLOOR_LAYING_DESIGNS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => { setPattern(d.id); setTileSizeId('12x24'); }}
                      className={`rounded-[10px] border-[1.5px] px-2.5 py-1.5 text-xs font-extrabold ${
                        pattern === d.id ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                      }`}
                    >
                      {optLang === 'ur' ? d.ur : d.en}
                    </button>
                  ))}
                </span>
                <span className="text-xs font-extrabold text-[#1c1e1c]">{t('بارڈر ڈیزائن:', 'Border Design:')}</span>
                <span className="inline-flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setFloorBorder('none'); if (pattern === 'border' || pattern === 'medallion') setPattern('random'); }}
                    className={`rounded-[10px] border-[1.5px] px-2.5 py-1.5 text-xs font-extrabold ${
                      floorBorder === 'none' && pattern !== 'border' && pattern !== 'medallion' ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                    }`}
                  >
                    {t('بغیر بارڈر', 'No Border')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFloorBorder('border')}
                    className={`rounded-[10px] border-[1.5px] px-2.5 py-1.5 text-xs font-extrabold ${
                      floorBorder === 'border' || pattern === 'border' ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                    }`}
                  >
                    بارڈر پٹی
                  </button>
                  <button
                    type="button"
                    onClick={() => setFloorBorder('medallion')}
                    className={`rounded-[10px] border-[1.5px] px-2.5 py-1.5 text-xs font-extrabold ${
                      floorBorder === 'medallion' || pattern === 'medallion' ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                    }`}
                  >
                    {t('میڈلین + بارڈر', 'Medallion + Border')}
                  </button>
                </span>
              </div>

              {/* Room layout diagram — light blueprint canvas */}
              <div className="mt-2 rounded-[12px] border-[1.5px] border-[#c9c4b8] bg-white p-2">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#1c1e1c]">
                  <span>{t('🏠 کمرے کا نقشہ —', '🏠 Room Plan —')} {activeRoom.name}</span>
                  <span className="text-[#7a5a00]">
                    {roomLenFt}×{roomWidFt} فٹ · {FLOOR_PATTERNS.find((p) => p.id === pattern)?.ur} · ٹائل {floorRoom.tw}×{floorRoom.tl} · {floorPieces[0]?.qty ?? 0} ٹائل
                  </span>
                  {floorBorder !== 'none' && (
                    <span className="text-[#7a5a00]">· {t('بارڈر:', 'Border:')} {floorBorder === 'medallion' ? t('میڈلین + بارڈر', 'Medallion + Border') : t('بارڈر پٹی', 'Border Strip')}</span>
                  )}
                  <span className="text-[#5c6058]">ماربل: {lotName(activeRoom.lotId)}</span>
                </div>
                <svg
                  viewBox={`-24 -24 ${floorRoom.roomWIn + 48} ${floorRoom.roomLIn + 48}`}
                  className="mx-auto block h-auto w-full max-w-[420px] rounded-[10px] border border-[#c9c4b8]"
                  style={{ background: '#ffffff', aspectRatio: `${floorRoom.roomWIn + 48} / ${floorRoom.roomLIn + 48}` }}
                  role="img"
                  aria-label="کمرے کا نقشہ — فلورنگ ڈایاگرام"
                >
                  <defs>
                    <pattern id="roomGrid" width={12} height={12} patternUnits="userSpaceOnUse">
                      <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#e5e2da" strokeWidth={0.4} />
                    </pattern>
                    <clipPath id="roomClip">
                      <rect x={0} y={0} width={floorRoom.roomWIn} height={floorRoom.roomLIn} />
                    </clipPath>
                  </defs>
                  <rect x={0} y={0} width={floorRoom.roomWIn} height={floorRoom.roomLIn} fill="url(#roomGrid)" stroke="#1c1e1c" strokeWidth={1.5} />
                  {/* Dimension lines — room size on top, like the slab diagrams */}
                  <line x1={0} y1={-8} x2={floorRoom.roomWIn} y2={-8} stroke="#1c1e1c" strokeWidth={0.7} />
                  <line x1={0} y1={-11} x2={0} y2={-5} stroke="#1c1e1c" strokeWidth={0.7} />
                  <line x1={floorRoom.roomWIn} y1={-11} x2={floorRoom.roomWIn} y2={-5} stroke="#1c1e1c" strokeWidth={0.7} />
                  <text x={floorRoom.roomWIn / 2} y={-10} textAnchor="middle" fill="#1c1e1c" fontSize={5} fontWeight="bold">
                    {roomWidFt} فٹ ({floorRoom.roomWIn}&quot;)
                  </text>
                  <line x1={-8} y1={0} x2={-8} y2={floorRoom.roomLIn} stroke="#1c1e1c" strokeWidth={0.7} />
                  <text x={-10} y={floorRoom.roomLIn / 2} textAnchor="middle" fill="#1c1e1c" fontSize={5} fontWeight="bold"
                    transform={`rotate(-90 -10 ${floorRoom.roomLIn / 2})`}>
                    {roomLenFt} فٹ ({floorRoom.roomLIn}&quot;)
                  </text>
                  {/* Tile grid — the real tiles, to scale, same pattern as the slab diagram */}
                  <g clipPath="url(#roomClip)" stroke="#1c1e1c" strokeWidth={0.6} strokeOpacity={0.35}>
                    {pattern === 'herringbone' ? (
                      <>
                        {Array.from({ length: floorRoom.diagCount }).map((_, i) => (
                          <line key={`h1-${i}`} x1={i * floorRoom.tw - floorRoom.roomLIn} y1={0} x2={i * floorRoom.tw} y2={floorRoom.roomLIn} />
                        ))}
                        {Array.from({ length: floorRoom.diagCount }).map((_, i) => (
                          <line key={`h2-${i}`} x1={i * floorRoom.tw} y1={0} x2={i * floorRoom.tw - floorRoom.roomLIn} y2={floorRoom.roomLIn} />
                        ))}
                      </>
                    ) : pattern === 'brick' ? (
                      <>
                        {Array.from({ length: floorRoom.drawRows + 1 }).map((_, r) => (
                          <line key={`br-${r}`} x1={0} y1={r * floorRoom.tl} x2={floorRoom.roomWIn} y2={r * floorRoom.tl} />
                        ))}
                        {Array.from({ length: floorRoom.drawRows }).map((_, r) => (
                          <g key={`brow-${r}`}>
                            {Array.from({ length: floorRoom.drawCols + 1 }).map((_, c) => (
                              <line key={`bv-${r}-${c}`} x1={c * floorRoom.tw + (r % 2 === 1 ? floorRoom.tw / 2 : 0)} y1={r * floorRoom.tl} x2={c * floorRoom.tw + (r % 2 === 1 ? floorRoom.tw / 2 : 0)} y2={Math.min((r + 1) * floorRoom.tl, floorRoom.roomLIn)} />
                            ))}
                          </g>
                        ))}
                      </>
                    ) : pattern === 'random' ? (
                      <>
                        {/* RANDOM: every tile gets its own light tone
                            (deterministic by row/column, so it never
                            flickers) — the floor visibly changes the moment
                            Random is picked, instead of looking like
                            book-match without the gold line. */}
                        {Array.from({ length: floorRoom.drawRows }).map((_, r) => (
                          <g key={`rr-${r}`}>
                            {Array.from({ length: floorRoom.drawCols }).map((_, c) => {
                              const tone = (r * 7 + c * 13) % 3;
                              return (
                                <rect
                                  key={`rt-${r}-${c}`}
                                  x={c * floorRoom.tw}
                                  y={r * floorRoom.tl}
                                  width={floorRoom.tw}
                                  height={floorRoom.tl}
                                  fill={tone === 0 ? '#f5f2ea' : tone === 1 ? '#ece7db' : '#e3ddd0'}
                                  stroke="#1c1e1c"
                                  strokeWidth={0.6}
                                  strokeOpacity={0.35}
                                />
                              );
                            })}
                          </g>
                        ))}
                      </>
                    ) : (
                      <>
                        {Array.from({ length: floorRoom.drawCols + 1 }).map((_, c) => (
                          <line key={`gv-${c}`} x1={c * floorRoom.tw} y1={0} x2={c * floorRoom.tw} y2={floorRoom.roomLIn} />
                        ))}
                        {Array.from({ length: floorRoom.drawRows + 1 }).map((_, r) => (
                          <line key={`gh-${r}`} x1={0} y1={r * floorRoom.tl} x2={floorRoom.roomWIn} y2={r * floorRoom.tl} />
                        ))}
                      </>
                    )}
                  </g>
                  {/* Book-match mirror lines + shading + mirrored veins:
                      the same diagonal vein strokes on both sides of the
                      gold mirror line, so the mirror is visible in the
                      tiles themselves — not just the line. */}
                  {(pattern === 'bookmatch2' || pattern === 'bookmatch4') && (
                    <g>
                      <rect x={0} y={0} width={floorRoom.roomWIn / 2} height={floorRoom.roomLIn} fill="#1c1e1c" fillOpacity={0.05} />
                      <line x1={floorRoom.roomWIn / 2} y1={0} x2={floorRoom.roomWIn / 2} y2={floorRoom.roomLIn} stroke="#b8860b" strokeWidth={1.5} />
                      {Array.from({ length: Math.min(floorRoom.drawRows, 10) }).map((_, i) => {
                        const y = ((i + 0.5) * floorRoom.roomLIn) / Math.min(floorRoom.drawRows, 10);
                        const x1 = floorRoom.roomWIn * 0.08;
                        const x2 = floorRoom.roomWIn * 0.42;
                        const dy = floorRoom.tl * 0.35;
                        return (
                          <g key={`bmv-${i}`} stroke="#a89e86" strokeWidth={0.8} strokeOpacity={0.6}>
                            <line x1={x1} y1={y} x2={x2} y2={y + dy} />
                            <line x1={floorRoom.roomWIn - x2} y1={y} x2={floorRoom.roomWIn - x1} y2={y + dy} />
                          </g>
                        );
                      })}
                      {pattern === 'bookmatch4' && (
                        <>
                          <rect x={0} y={0} width={floorRoom.roomWIn} height={floorRoom.roomLIn / 2} fill="#1c1e1c" fillOpacity={0.04} />
                          <line x1={0} y1={floorRoom.roomLIn / 2} x2={floorRoom.roomWIn} y2={floorRoom.roomLIn / 2} stroke="#b8860b" strokeWidth={1.5} />
                        </>
                      )}
                    </g>
                  )}
                  {/* Border + medallion */}
                  {(pattern === 'border' || pattern === 'medallion' || floorBorder !== 'none') && (
                    <g>
                      <rect x={6} y={6} width={floorRoom.roomWIn - 12} height={floorRoom.roomLIn - 12} fill="none" stroke="#b8860b" strokeWidth={2} />
                      {(pattern === 'medallion' || floorBorder === 'medallion') && (
                        <circle cx={floorRoom.roomWIn / 2} cy={floorRoom.roomLIn / 2} r={12} fill="#1c1e1c" fillOpacity={0.04} stroke="#b8860b" strokeWidth={1.5} />
                      )}
                    </g>
                  )}
                  {floorRoom.capped && (
                    <text x={4} y={floorRoom.roomLIn - 4} fill="#9ca3af" fontSize={5}>
                      {t('بڑا کمرہ — گرڈ مختصر دکھایا گیا ہے', 'Big room — grid shown shortened')}
                    </text>
                  )}
                </svg>
                <div className="mt-1 text-[11px] font-bold text-[#5c6058]">
                  ٹائل: {floorPieces[0]?.qty ?? 0} (کنارے کی کٹی ہوئی بھی شامل)
                  {floorPieces.length > 1 ? ` + ${floorPieces.slice(1).map((p) => `${p.label} ×${p.qty}`).join(' + ')}` : ''} · یہی پیس نیچے سلیب ڈایاگرام میں کٹیں گے — کٹی سلیب: {bill.slabsUsed}
                  {pattern === 'random'
                    ? t(' · ڈیزائن: رینڈم — ہر ٹائل کی رگ اور رنگ الگ', ' · Design: Random — every tile has its own vein and tone')
                    : (pattern === 'bookmatch2' || pattern === 'bookmatch4')
                      ? t(' · ڈیزائن: بک میچ — سنہری آئینہ لائن کے دونوں طرف رگ ایک جیسی', ' · Design: Book-Match — the veins mirror on both sides of the gold line')
                      : ''}
                </div>
              </div>
            </>
          )}

          {/* CANVAS — fixed height, never resizes with content */}
          <div className={`mt-2 h-[540px] overflow-auto rounded-[12px] border-[1.5px] ${viewMode === 'cad' ? 'border-[#c9c4b8] bg-white' : 'border-[#c9c4b8] bg-[#f7f5f0]'}`}>
            <div ref={svgWrapRef} style={{ transform: `scale(${zoom})`, transformOrigin: 'top right' }}>
              {packed.slabs.length === 0 && (
                <div className={`m-3 rounded-[12px] border-[1.5px] p-4 text-sm ${viewMode === 'cad' ? 'border-[#d8d4c9] bg-white text-[#5c6058]' : 'border-[#d8d4c9] bg-white text-[#5c6058]'}`}>
                  {t('ابھی کوئی پیس نہیں ہے — دائیں پینل سے ناپ لکھ کر پیس بنائیں، ڈایاگرام یہیں بنے گا۔', 'No pieces yet — enter sizes in the side panel to make pieces; the diagram builds here.')}
                </div>
              )}
              {packed.slabs.map((slab, si) => (
                <div key={si} className={`m-3 rounded-[12px] border-[1.5px] p-2 ${viewMode === 'cad' ? 'border-[#d8d4c9] bg-white' : 'border-[#d8d4c9] bg-white'}`}>
                  <div className={`mb-1 text-sm font-bold ${viewMode === 'cad' ? 'text-[#1c1e1c]' : 'text-[#5f7a8a]'}`}>
                    سلیب {si + 1} — {selectedLot.materialName} ({selectedLot.widthIn}&quot;×{selectedLot.lengthIn}&quot;)
                    {viewMode === 'cad' ? ' · آٹو کیڈ (صاف خاکہ)' : ' · اصلی تصویر'}
                  </div>
                  <svg
                    viewBox={viewMode === 'cad' ? `-16 -16 ${selectedLot.widthIn + 32} ${selectedLot.lengthIn + 32}` : `0 0 ${selectedLot.widthIn} ${selectedLot.lengthIn}`}
                    className="mx-auto block h-auto w-full max-w-[280px] rounded-[10px] border border-[#c9c4b8]"
                    style={{ aspectRatio: viewMode === 'cad' ? `${selectedLot.widthIn + 32} / ${selectedLot.lengthIn + 32}` : `${selectedLot.widthIn} / ${selectedLot.lengthIn}`, background: viewMode === 'cad' ? '#ffffff' : '#f7f5f0' }}
                    role="img"
                    aria-label={`سلیب ${si + 1} کٹنگ ڈایاگرام`}
                  >
                    <defs>
                      <pattern id={`slabTex-${si}`} patternUnits="userSpaceOnUse" width={selectedLot.widthIn} height={selectedLot.lengthIn}>
                        {/* slice (crop), never stretch: the old
                            preserveAspectRatio="none" pulled a square photo
                            into a tall slab and made the marble look odd. */}
                        <image href={activeSlabPhoto} x={0} y={0} width={selectedLot.widthIn} height={selectedLot.lengthIn} preserveAspectRatio="xMidYMid slice" />
                      </pattern>
                      <pattern id={`grid-${si}`} width={12} height={12} patternUnits="userSpaceOnUse">
                        <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#e5e2da" strokeWidth={0.4} />
                      </pattern>
                    </defs>
                    {viewMode === 'cad' ? (
                      <g>
                        <rect x={0} y={0} width={selectedLot.widthIn} height={selectedLot.lengthIn} fill={`url(#grid-${si})`} stroke="#1c1e1c" strokeWidth={1.5} />
                        {/* Dimension lines */}
                        <line x1={0} y1={-8} x2={selectedLot.widthIn} y2={-8} stroke="#1c1e1c" strokeWidth={0.7} />
                        <line x1={0} y1={-11} x2={0} y2={-5} stroke="#1c1e1c" strokeWidth={0.7} />
                        <line x1={selectedLot.widthIn} y1={-11} x2={selectedLot.widthIn} y2={-5} stroke="#1c1e1c" strokeWidth={0.7} />
                        <text x={selectedLot.widthIn / 2} y={-10} textAnchor="middle" fill="#1c1e1c" fontSize={4} fontWeight="bold">
                          {selectedLot.widthIn}&quot;
                        </text>
                        <line x1={-8} y1={0} x2={-8} y2={selectedLot.lengthIn} stroke="#1c1e1c" strokeWidth={0.7} />
                        <text x={-10} y={selectedLot.lengthIn / 2} textAnchor="middle" fill="#1c1e1c" fontSize={4} fontWeight="bold"
                          transform={`rotate(-90 -10 ${selectedLot.lengthIn / 2})`}>
                          {selectedLot.lengthIn}&quot;
                        </text>
                        <text x={2} y={-13} fill="#1c1e1c" fontSize={3.2} fontWeight="bold">KERF {kerfIn}&quot; · TRIM {edgeTrimIn}&quot;</text>
                      </g>
                    ) : (
                      <g>
                        <rect x={0} y={0} width={selectedLot.widthIn} height={selectedLot.lengthIn} fill="#eceae5" />
                        <rect x={0} y={0} width={selectedLot.widthIn} height={selectedLot.lengthIn} fill={`url(#slabTex-${si})`} />
                      </g>
                    )}
                    {slab.rects.map((pl, pi) => {
                      const color = pl.pairId > 0 ? PIECE_COLORS[pl.pairId % PIECE_COLORS.length] : PIECE_COLORS[pi % PIECE_COLORS.length];
                      const isCircle = pl.piece.shape === 'circle';
                      // Label sizing (Sir: labels overlapped into a garbled row):
                      // wide rect → full label; tall narrow rect → short label
                      // written vertically; tiny rect → no text at all.
                      const cx = pl.xIn + pl.wIn / 2;
                      const cy = pl.yIn + pl.lIn / 2;
                      const labelShort = pl.piece.label;
                      const labelFull = `${labelShort} ${Math.round(pl.lIn)}×${Math.round(pl.wIn)}${bmForJob && pl.pairId > 0 ? ' · بک میچ' : ''}`;
                      const wide = pl.wIn >= 24;
                      const tall = !wide && pl.lIn >= 24;
                      if (viewMode === 'cad') {
                        return (
                          <g key={pi}>
                            {isCircle ? (
                              <circle cx={pl.xIn + pl.wIn / 2} cy={pl.yIn + pl.lIn / 2} r={Math.min(pl.wIn, pl.lIn) / 2}
                                fill={pl.pairId > 0 ? 'rgba(28,30,28,0.06)' : 'none'} stroke="#1c1e1c" strokeWidth={1} strokeDasharray={pl.pairId > 0 ? '0' : '3 2'} />
                            ) : (
                              <rect x={pl.xIn} y={pl.yIn} width={pl.wIn} height={pl.lIn}
                                fill={pl.pairId > 0 ? 'rgba(28,30,28,0.06)' : 'none'} stroke="#1c1e1c" strokeWidth={pl.pairId > 0 ? 1.4 : 0.8}
                                strokeDasharray={pl.pairId > 0 ? '0' : '3 2'} />
                            )}
                            {wide && (
                              <>
                                <text x={cx} y={cy - 1.5} textAnchor="middle" dominantBaseline="middle"
                                  fill="#1c1e1c" fontSize={Math.max(3, Math.min(5, pl.wIn / 6))} fontWeight="bold">
                                  P{pi + 1} {labelShort}
                                </text>
                                <text x={cx} y={cy + 3.5} textAnchor="middle" dominantBaseline="middle"
                                  fill="#1c1e1c" fontSize={Math.max(2.6, Math.min(4, pl.wIn / 7))}>
                                  {Math.round(pl.lIn)}×{Math.round(pl.wIn)}&quot;
                                </text>
                              </>
                            )}
                            {tall && (
                              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle"
                                fill="#1c1e1c" fontSize={3.2} fontWeight="bold"
                                transform={`rotate(-90 ${cx} ${cy})`}>
                                P{pi + 1} {labelShort}
                              </text>
                            )}
                            {!wide && !tall && pl.wIn >= 12 && (
                              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle"
                                fill="#1c1e1c" fontSize={3} fontWeight="bold">
                                P{pi + 1}
                              </text>
                            )}
                          </g>
                        );
                      }
                      return (
                        <g key={pi}>
                          {isCircle ? (
                            <circle cx={pl.xIn + pl.wIn / 2} cy={pl.yIn + pl.lIn / 2} r={Math.min(pl.wIn, pl.lIn) / 2}
                              fill={`url(#slabTex-${si})`} fillOpacity={0.9} stroke="#f5c542" strokeWidth={1.2} />
                          ) : (
                            <rect x={pl.xIn} y={pl.yIn} width={pl.wIn} height={pl.lIn}
                              fill={`url(#slabTex-${si})`} fillOpacity={0.85}
                              stroke={pl.pairId > 0 ? '#f5c542' : '#ffffff'} strokeWidth={pl.pairId > 0 ? 1.2 : 0.8} />
                          )}
                          {wide && (
                            <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle"
                              fill="#ffffff" fontSize={Math.max(3, Math.min(6, pl.wIn / 5))} fontWeight="bold"
                              style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.45)', strokeWidth: 2 }}>
                              {labelFull}
                            </text>
                          )}
                          {tall && (
                            <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle"
                              fill="#ffffff" fontSize={3.2} fontWeight="bold"
                              style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.45)', strokeWidth: 2 }}
                              transform={`rotate(-90 ${cx} ${cy})`}>
                              {labelShort}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              ))}
              {packed.unplaced.length > 0 && (
                <div className="m-3 rounded-[12px] border border-[#b3261e]/50 bg-[#fbe9e7] p-3 text-xs font-bold text-[#b3261e]">
                  {packed.unplaced.length} {t('پیس اس سلیب میں نہیں آئے — اور سلیب چاہیے۔', 'pieces did not fit this slab — more slabs needed.')}
                </div>
              )}
            </div>
          </div>

          {/* Remnants strip — usable leftovers, save back to stock */}
          <div className="mt-2 rounded-[12px] border-[1.5px] border-[#2e7d4f]/40 bg-[#f7f5f0] p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-[#1c1e1c]">{t('بچے ہوئے پیس', 'Leftover Pieces')}:</span>
              {remnants.length === 0 ? (
                <span className="text-xs text-[#5c6058]">{t('ابھی کوئی بچا ہوا پیس نہیں — پیس کاٹنے کے بعد یہیں دکھے گا۔', 'No leftover pieces yet — they show here after cutting.')}</span>
              ) : (
                <>
                  <span className="flex flex-wrap gap-1">
                    {remnants.map((r) => (
                      <span key={r.id} className="rounded-full border-[1.5px] border-[#2e7d4f]/50 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1c1e1c]">
                        {r.label} — {r.widthIn}×{r.lengthIn}&quot;
                      </span>
                    ))}
                  </span>
                  <button type="button" onClick={saveRemnantsToStock}
                    className="ms-auto rounded-[10px] bg-[#2e7d4f] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#276b43]">
                    {t('اسٹاک میں محفوظ کریں', 'Save to Stock')}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        <div className="min-w-0 space-y-3">
        <section className="rounded-[14px] border border-[#d8d4c9] bg-white p-3 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
          {/* Job buttons — Stairs / Kitchen / Window Sill / Flooring / Vanity */}
          <div ref={catRef} className="flex flex-wrap items-center gap-1.5">
            <span className="text-base font-extrabold text-[#1c1e1c]">{t('کیٹگری:', 'Category:')}</span>
            {JOBS.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => pickJob(j.id)}
                className={`rounded-[12px] border-[1.5px] px-3 py-2.5 text-sm font-extrabold ${
                  job === j.id
                    ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542] shadow'
                    : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c] hover:bg-[#e9e6df]'
                }`}
              >
                {j.icon} {optLang === 'ur' ? j.ur : j.en}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyJobPreset(job)}
              className="ms-auto rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-3 py-2 text-xs font-bold text-[#5c6058] hover:bg-[#f7f5f0]"
            >
              {t('پہلے والا نمونہ لگائیں', 'Apply Saved Pattern')}
            </button>
          </div>
        </section>

          {/* Category smart form — ONLY these fields change per category */}
          <section className="rounded-[14px] border border-[#d8d4c9] bg-white p-3 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
            <div className="mb-2 text-base font-extrabold text-[#1c1e1c]">
              {t('ناپ لکھیں —', 'Enter Sizes —')} {optLang === 'ur' ? jobUr : jobEn} <span className="text-xs font-bold text-[#5c6058]">{t('Measurements', 'ناپ لکھیں')}</span>
            </div>

            {job === 'flooring' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('کمرے کی لمبائی (فٹ):', 'Room Length (ft):')}
                    <input type="number" min={1} value={roomLenFt} onChange={(e) => setRoomLenFt(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('کمرے کی چوڑائی (فٹ):', 'Room Width (ft):')}
                    <input type="number" min={1} value={roomWidFt} onChange={(e) => setRoomWidFt(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-[#5c6058]">{t('ٹائل سائز:', 'Tile Size:')}</div>
                  <div className="mt-0.5 flex gap-1.5">
                    {(['12x24', '24x24', 'custom'] as const).map((s) => (
                      <button key={s} type="button" onClick={() => setTileSizeId(s)}
                        className={`min-w-0 flex-1 rounded-[10px] border-[1.5px] px-2 py-2 text-xs font-extrabold ${
                          tileSizeId === s ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                        }`}>
                        {s === 'custom' ? t('اپنا سائز', 'Custom Size') : s}
                      </button>
                    ))}
                  </div>
                  {tileSizeId === 'custom' && (
                    <div className="mt-1 flex gap-2">
                      <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                        {t('چوڑائی (انچ):', 'Width (inches):')}
                        <input type="number" min={2} value={tileW} onChange={(e) => setTileW(Math.max(2, Number(e.target.value) || 12))}
                          className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                      </label>
                      <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                        {t('لمبائی (انچ):', 'Length (inches):')}
                        <input type="number" min={2} value={tileL} onChange={(e) => setTileL(Math.max(2, Number(e.target.value) || 24))}
                          className="mt-0.5 h-10 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                      </label>
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-bold text-[#5c6058]">{t('نمونہ / پیٹرن:', 'Pattern:')}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1.5">
                    {FLOOR_PATTERNS.map((p) => (
                      <button key={p.id} type="button" onClick={() => setPattern(p.id)}
                        className={`rounded-[10px] border-[1.5px] px-2.5 py-2 text-xs font-extrabold ${
                          pattern === p.id ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                        }`}>
                        {optLang === 'ur' ? p.ur : p.en}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Rooms — room-wise marble selection */}
                <div>
                  <div className="text-[11px] font-bold text-[#5c6058]">{t('کمرے — ہر کمرے کا اپنا ماربل:', 'Rooms — each room its own marble:')}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1.5">
                    {rooms.map((r) => (
                      <button key={r.id} type="button" onClick={() => activateRoom(r)}
                        className={`rounded-[10px] border-[1.5px] px-2.5 py-2 text-xs font-bold ${
                          r.id === activeRoomId ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]' : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c]'
                        }`}>
                        {r.name} · {lotName(r.lotId)}
                      </button>
                    ))}
                    <button type="button" onClick={addRoom}
                      className="rounded-[10px] border-2 border-dashed border-[#b8860b] bg-transparent px-2.5 py-2 text-xs font-bold text-[#7a5a00] hover:bg-[#f6ead0]">
                      {t('+ کمرہ', '+ Room')}
                    </button>
                  </div>
                  <label className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                    {t('اس کمرے کا نام:', 'This Room\'s Name:')}
                    <input type="text" value={activeRoom.name}
                      onChange={(e) => setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, name: e.target.value } : r)))}
                      className="h-10 min-w-0 flex-1 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-sm font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div className="rounded-[10px] bg-[#f7f5f0] p-2 text-xs font-bold text-[#5c6058]">
                  {t('ٹائل خود بن گئیں:', 'Tiles auto-made:')} {floorPieces[0]?.qty ?? 0} {t('ٹائل', 'tiles')}
                  {floorPieces.length > 1 ? ` + ${floorPieces.slice(1).map((p) => `${p.label} ×${p.qty}`).join(' + ')}` : ''} — ڈایاگرام بیچ میں دیکھیں۔
                </div>
              </div>
            )}

            {(job === 'kitchen' || job === 'vanity') && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('لمبائی (انچ):', 'Length (inches):')}
                    <input type="number" min={1} value={kLen} onChange={(e) => setKLen(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('گہرائی (انچ):', 'Depth (inches):')}
                    <input type="number" min={1} value={kDepth} onChange={(e) => setKDepth(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('بیک سپلیش (انچ):', 'Backsplash (inches):')}
                    <input type="number" min={0} value={kBacksplash} onChange={(e) => setKBacksplash(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('ایپرن / ڈراپ ایج (انچ):', 'Apron / Drop Edge (inches):')}
                    <input type="number" min={0} value={kApron} onChange={(e) => setKApron(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                    <input type="checkbox" checked={kSink} onChange={(e) => setKSink(e.target.checked)} className="h-4 w-4 accent-[#2e7d4f]" />
                    {t('سنک کٹ آؤٹ', 'Sink Cutout')}
                  </label>
                  {job === 'kitchen' && (
                    <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                      <input type="checkbox" checked={kHob} onChange={(e) => setKHob(e.target.checked)} className="h-4 w-4 accent-[#2e7d4f]" />
                      {t('ہوب کٹ آؤٹ', 'Hob Cutout')}
                    </label>
                  )}
                  <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                    {t('رگ کا رخ:', 'Vein Direction:')}
                    <select value={kVein} onChange={(e) => setKVein(e.target.value as 'length' | 'width')}
                      className="rounded-md border border-[#d8d4c9] bg-white px-1 py-0.5 text-xs font-bold">
                      <option value="length">{t('لمبائی کی طرف', 'Along Length')}</option>
                      <option value="width">{t('چوڑائی کی طرف', 'Along Width')}</option>
                    </select>
                  </label>
                </div>
                <button type="button" onClick={job === 'kitchen' ? buildKitchenPieces : buildVanityPieces}
                  className="w-full rounded-[12px] bg-[#1c1e1c] px-4 py-2.5 text-sm font-extrabold text-[#f5c542] hover:bg-[#2a2d2a]">
                  {t('پیس بنائیں — ڈایاگرام بیچ میں دیکھیں', 'Make Pieces — see the diagram in the middle')}
                </button>
              </div>
            )}

            {job === 'stairs' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('سیڑھیاں (تعداد):', 'Stairs (count):')}
                    <input type="number" min={1} value={stSteps} onChange={(e) => setStSteps(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('سٹیپ لمبائی (انچ):', 'Step Length (inches):')}
                    <input type="number" min={1} value={stTreadLen} onChange={(e) => setStTreadLen(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('سٹیپ گہرائی (انچ):', 'Step Depth (inches):')}
                    <input type="number" min={1} value={stTreadDepth} onChange={(e) => setStTreadDepth(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('رائزر اونچائی (انچ):', 'Riser Height (inches):')}
                    <input type="number" min={1} value={stRiserH} onChange={(e) => setStRiserH(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('لٹک (انچ):', 'Latak (inches):')}
                    <input type="number" min={1} value={stLatak} onChange={(e) => setStLatak(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                    <input type="checkbox" checked={stSkirting} onChange={(e) => setStSkirting(e.target.checked)} className="h-4 w-4 accent-[#2e7d4f]" />
                    {t('اسکرٹنگ', 'Skirting')}
                  </label>
                  <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                    <input type="checkbox" checked={stLanding} onChange={(e) => setStLanding(e.target.checked)} className="h-4 w-4 accent-[#2e7d4f]" />
                    {t('لینڈنگ سلیب', 'Landing Slab')}
                  </label>
                </div>
                <div className="rounded-[10px] border border-[#b8860b]/60 bg-[#f6ead0] p-2 text-[11px] font-bold text-[#7a5a00]">
                  {t('رائزر اسی سلیب کی رگ سے ملے گا جس سے سٹیپ کٹے گا۔ لٹک ہمیشہ بک میچ ہوتا ہے۔', 'The riser matches the vein of the slab the step is cut from. Latak is always book-match.')}
                </div>
                <button type="button" onClick={buildStairsPieces}
                  className="w-full rounded-[12px] bg-[#1c1e1c] px-4 py-2.5 text-sm font-extrabold text-[#f5c542] hover:bg-[#2a2d2a]">
                  {t('پیس بنائیں — ڈایاگرام بیچ میں دیکھیں', 'Make Pieces — see the diagram in the middle')}
                </button>
              </div>
            )}

            {job === 'window_sill' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('لمبائی (انچ):', 'Length (inches):')}
                    <input type="number" min={1} value={wLen} onChange={(e) => setWLen(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('چوڑائی (انچ):', 'Width (inches):')}
                    <input type="number" min={1} value={wWid} onChange={(e) => setWWid(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                  <label className="min-w-0 flex-1 text-[11px] font-bold text-[#5c6058]">
                    {t('تعداد:', 'Qty:')}
                    <input type="number" min={1} value={wQty} onChange={(e) => setWQty(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-center text-base font-semibold text-[#1c1e1c]" />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                    <input type="checkbox" checked={wBullnose} onChange={(e) => setWBullnose(e.target.checked)} className="h-4 w-4 accent-[#2e7d4f]" />
                    {t('بل نوز ایج', 'Bullnose Edge')}
                  </label>
                  <label className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2.5 py-2">
                    <input type="checkbox" checked={wPolish} onChange={(e) => setWPolish(e.target.checked)} className="h-4 w-4 accent-[#2e7d4f]" />
                    {t('پالش ایج', 'Polished Edge')}
                  </label>
                </div>
                <button type="button" onClick={buildWindowPieces}
                  className="w-full rounded-[12px] bg-[#1c1e1c] px-4 py-2.5 text-sm font-extrabold text-[#f5c542] hover:bg-[#2a2d2a]">
                  {t('پیس بنائیں — ڈایاگرام بیچ میں دیکھیں', 'Make Pieces — see the diagram in the middle')}
                </button>
              </div>
            )}
          </section>

          {/* One-piece calculator + piece list (non-flooring jobs) */}
          {job !== 'flooring' && (
            <section className="rounded-[14px] border-[1.5px] border-[#2e7d4f]/40 bg-[#f7f5f0] p-3">
              <div className="text-sm font-extrabold text-[#1c1e1c]">{t('پیس شامل کریں — ایک وقت میں ایک پیس', 'Add Pieces — one piece at a time')}</div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  لمبائی:
                  <input type="number" min={1} value={pieceLen} onChange={(e) => setPieceLen(Number(e.target.value) || 1)}
                    className="h-10 w-14 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  چوڑائی:
                  <input type="number" min={1} value={pieceWid} onChange={(e) => setPieceWid(Number(e.target.value) || 1)}
                    className="h-10 w-14 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  {t('تعداد:', 'Qty:')}
                  <input type="number" min={1} value={pieceQty} onChange={(e) => setPieceQty(Math.max(1, Number(e.target.value) || 1))}
                    className="h-10 w-12 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-sm font-semibold text-[#1c1e1c]" />
                </label>
                <input type="text" value={pieceName} onChange={(e) => setPieceName(e.target.value)} placeholder={t("نام — مثلاً سٹیپ", "Name — e.g. Step")}
                  className="h-10 w-24 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 text-sm font-semibold text-[#1c1e1c]" />
                <button type="button" onClick={addPiece}
                  className="rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]">
                  {t('+ پیس', '+ Piece')}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {pieces.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[#d8d4c9] bg-white px-3 py-1.5 text-xs font-bold text-[#1c1e1c]">
                    {p.label} {p.lengthIn}×{p.widthIn} ×{p.qty}
                    <button type="button" aria-label="پیس ہٹائیں" onClick={() => setPieces((prev) => prev.filter((x) => x.id !== p.id))}
                      className="text-[#b3261e] hover:text-[#8f1d17]">×</button>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Drawings + DXF */}
          <section className="rounded-[14px] border border-[#d8d4c9] bg-white p-3 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-[#1c1e1c]">{t('ڈرائنگ:', 'Drawing:')}</span>
              <button type="button" onClick={() => attachRef.current?.click()}
                className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-3 py-2 text-xs font-bold text-[#5f7a8a] hover:bg-[#f7f5f0]">
                {t('📎 ڈرائنگ لگائیں (AutoCAD / PDF / تصویر)', '📎 Attach Drawing (AutoCAD / PDF / Photo)')}
              </button>
              <input ref={attachRef} type="file" accept=".dwg,.dxf,.pdf,image/*" multiple className="hidden"
                onChange={(e) => { onAttachFiles(e.target.files); e.target.value = ''; }} />
              <button type="button" onClick={downloadDxf}
                className="ms-auto rounded-[12px] border-2 border-[#b8860b] bg-white px-3 py-2 text-xs font-extrabold text-[#7a5a00] hover:bg-[#f6ead0]">
                {t('⬇ DXF ڈاؤن لوڈ (AutoCAD)', '⬇ Download DXF (AutoCAD)')}
              </button>
            </div>
            <div className="mt-1 text-[11px] text-[#5c6058]">
              {t('PDF کو DWG میں بدلنا AutoCAD کا کام ہے — یہاں سے ڈایاگرام کی DXF فائل لے کر AutoCAD میں کھول سکتے ہیں۔', 'Turning a PDF into DWG is AutoCAD\'s job — take the diagram\'s DXF from here and open it in AutoCAD.')}
            </div>
            {attachments.map((a) => (
              <span key={a.id} className="mt-1 inline-flex items-center gap-1 rounded-full border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-3 py-1.5 text-xs font-bold text-[#1c1e1c]">
                <button type="button" onClick={() => setPreviewAttId(a.id)} className="text-[#5f7a8a] hover:text-[#4a626e]">
                  {a.kind === 'pdf' ? '📄' : a.kind === 'cad' ? '📐' : a.kind === 'image' ? '🖼️' : '📎'} {a.name} ({Math.round(a.size / 1024)} KB)
                </button>
                <button type="button" aria-label="ڈرائنگ ہٹائیں" onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                  className="text-[#b3261e] hover:text-[#8f1d17]">×</button>
              </span>
            ))}
            {(() => {
              const att = attachments.find((a) => a.id === previewAttId);
              if (!att) return null;
              return (
                <div className="mt-2 overflow-hidden rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white">
                  <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-[#5c6058]">
                    <span>{t('منسلک ڈرائنگ —', 'Attached Drawing —')} {att.name}</span>
                    <button type="button" onClick={() => setPreviewAttId(null)} className="text-[#5c6058] hover:text-[#1c1e1c]">{t('بند کریں ×', 'Close ×')}</button>
                  </div>
                  {att.kind === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={att.url} alt={att.name} className="max-h-64 w-full object-contain" />
                  ) : att.kind === 'pdf' ? (
                    <iframe src={att.url} title={att.name} className="h-64 w-full bg-white" />
                  ) : (
                    <div className="p-3 text-xs text-[#5c6058]">{t('یہ فائل', 'This file')} ({att.name}) {t('براؤزر میں نہیں کھلتی — AutoCAD میں کھولیں، یا DXF ڈاؤن لوڈ کریں۔', 'does not open in the browser — open it in AutoCAD, or download the DXF.')}</div>
                  )}
                </div>
              );
            })()}
          </section>

          {/* BILL — the ONE shared calculation */}
          <section ref={billRef} className="rounded-[14px] border-2 border-[#2e7d4f]/60 bg-white p-3 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold text-[#1c1e1c]">{t('بل / کوٹیشن', 'Bill / Quotation')}</span>
              <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
                <button type="button" onClick={() => setBillingMode('marble')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${billingMode === 'marble' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}>
                  {t('ماربل کے ساتھ', 'With Marble')}
                </button>
                <button type="button" onClick={() => setBillingMode('cutting')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${billingMode === 'cutting' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}>
                  {t('صرف کٹنگ', 'Cutting Only')}
                </button>
              </span>
            </div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
              {t('گاہک کا نام:', 'Customer Name:')}
              <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={t("مثلاً حاجی محمد طارق", "e.g. Haji Muhammad Tariq")}
                className="h-11 min-w-0 flex-1 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-base font-semibold text-[#1c1e1c]" />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                {t('کٹنگ ریٹ (روپے/فٹ):', 'Cutting Rate (Rs/ft):')}
                <input type="number" min={0} value={rftRate} onChange={(e) => setRftRate(Math.max(0, Number(e.target.value) || 0))}
                  className="h-11 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-1 text-center text-base font-semibold text-[#1c1e1c]" />
              </label>
              <span className="text-[11px] font-bold text-[#5c6058]">
                {t('سلیب:', 'Slabs:')} {bill.slabsUsed} · {t('کٹنگ:', 'Cutting:')} {Math.round(bill.cutRft)} {t('فٹ', 'ft')} · {t('رقبہ:', 'Area:')} {Math.round(bill.usedAreaSqFt)} {t('فٹ', 'sq ft')}
              </span>
            </div>
            <div className="mt-2 space-y-1 text-xs">
              <div className="flex min-w-0 justify-between gap-2 border-b border-[#d8d4c9] pb-2">
                <span className="min-w-0 flex-1 text-[#5c6058]">
                  {t('مٹیریل —', 'Material —')} {billingMode === 'cutting' || isNoMarble ? t('ماربل نہیں (صرف کٹنگ)', 'No marble (cutting only)') : `${bill.slabsUsed} ${t('سلیب', 'slabs')} × ${Math.round(bill.slabAreaSqFt)} ${t('فٹ', 'sq ft')} × ${selectedLot.ratePerSqFt} ${t('روپے', 'Rs')}`}
                </span>
                <span className="shrink-0 font-bold">{bill.materialCost.toLocaleString()} روپے</span>
              </div>
              <div className="flex min-w-0 justify-between gap-2 border-b border-[#d8d4c9] pb-2">
                <span className="min-w-0 flex-1 text-[#5c6058]">{t('کٹنگ —', 'Cutting —')} {Math.round(bill.cutRft)} {t('فٹ', 'ft')} × {rftRate} {t('روپے', 'Rs')}</span>
                <span className="shrink-0 font-bold">{bill.cuttingCost.toLocaleString()} روپے</span>
              </div>
              <div className="flex min-w-0 justify-between gap-2 text-lg font-extrabold text-[#7a5a00]">
                <span>{t('کل', 'Total')}</span>
                <span className="shrink-0">{bill.grandTotal.toLocaleString()} روپے</span>
              </div>
              <div className="text-[11px] text-[#5c6058]">
                {t('یہی کل آرڈر میں بھی جائے گا — بل اور آرڈر کا حساب ایک ہی ہے۔', 'This same total goes into the order — the bill and the order share one calculation.')}
              </div>
            </div>
            <div ref={shareRef} className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={sendToOrder}
                className="rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]">
                {t('بل آرڈر میں بھیجیں', 'Send Bill to Order')}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(billText)}`} target="_blank" rel="noreferrer"
                className="rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]">
                {t('واٹس ایپ پر بھیجیں', 'Send on WhatsApp')}
              </a>
              <button type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(billText);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setCopied(false);
                  }
                }}
                className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-4 py-2.5 text-sm font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]">
                {copied ? t('✓ کاپی ہو گیا', '✓ Copied') : t('بل کاپی کریں', 'Copy Bill')}
              </button>
              <button type="button" onClick={downloadDiagramPng}
                className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-4 py-2.5 text-sm font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]">
                {t('🖼️ ڈایاگرام تصویر ڈاؤن لوڈ', '🖼️ Download Diagram Image')}
              </button>
              <button type="button" onClick={() => window.print()}
                className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-4 py-2.5 text-sm font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]">
                {t('🖨️ پرنٹ کریں', '🖨️ Print')}
              </button>
            </div>
          </section>
        </div>

        {/* Way back — always visible at the bottom too */}
        <div className="lg:col-span-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-[12px] bg-[#1c1e1c] px-4 py-2.5 text-sm font-extrabold text-[#f5c542] hover:bg-[#2a2d2a]"
            >
              {t('← واپس — مینوئل آرڈر', '← Back to Manual Orders')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default CuttingOptimizerSimple;
