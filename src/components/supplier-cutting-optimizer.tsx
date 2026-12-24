'use client';

/**
 * Supplier Simple Cutting Optimizer (Sir's spec, 2026-12-07).
 *
 * The supplier's OWN simple optimizer — an extra feature in his portal.
 * He loads HIS OWN stock (his products/rates from his portal profile):
 *   - One side: he writes his slab sizes (material, width x length, how
 *     many slabs, his rate per sq ft).
 *   - Below that, in TABLE shape, he keeps writing the cutting pieces.
 *   - Main big screen: a side line of small slabs + ONE BIG slab diagram
 *     showing where each piece is cut from, with the slab's length written
 *     on top and width on the side, and leftover pieces marked "بچا ہوا".
 *   - From here he can: print / take out a PDF (challan), take out the
 *     sizes (copy / download a simple sizes list), and the bill carries
 *     the total, the marble price and the cutting FT — like our optimizer.
 *
 * Kept simple on purpose: shelf packing with blade kerf + edge trim,
 * rotation toggle and two-slab book-match panel, no floor planner. The full
 * CuttingOptimizerPro keeps those for admin / reps.
 *
 * Bill (same formulas as the main optimizer):
 *   cutting RFT = sum over pieces of 2*(L+W)/12 * qty
 *   material   = slabs used x slab area (sq ft) x rate per sq ft
 *   total      = material + cutting
 */

import { useMemo, useState } from 'react';
import type { Supplier } from '@/lib/admin-actions';
import { parseStoneNameAndSize } from '@/components/supplier-rate-sheet-matrix';
import { Button } from '@/components/ui/button';
import { BookmatchTwoSlabPanel } from '@/components/bookmatch-two-slab-panel';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  Plus,
  Printer,
  Ruler,
  Scissors,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SlabLot {
  id: string;
  materialName: string;
  widthIn: number;
  lengthIn: number;
  quantity: number;
  ratePerSqFt: number;
}

interface CutPiece {
  id: string;
  label: string;
  lengthIn: number;
  widthIn: number;
  qty: number;
}

interface PlacedPiece {
  pieceId: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

interface PackedSlab {
  pieces: PlacedPiece[];
}

interface RemnantRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  widthIn: number;
  lengthIn: number;
}

const PIECE_COLORS = [
  '#f59e0b', '#38bdf8', '#34d399', '#f472b6',
  '#a78bfa', '#facc15', '#fb7185', '#2dd4bf',
];

let uidCounter = 0;
function uid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now()}-${uidCounter}`;
}

// ---------------------------------------------------------------------------
// Packing — simple shelf packer with blade kerf + edge trim, rotation allowed.
// ---------------------------------------------------------------------------

function packPieces(
  pieces: CutPiece[],
  slabW: number,
  slabL: number,
  kerf: number,
  edgeTrim: number,
  allowRotation: boolean,
): { slabs: PackedSlab[]; unplaced: CutPiece[] } {
  const usableW = Math.max(1, slabW - edgeTrim * 2);
  const usableL = Math.max(1, slabL - edgeTrim * 2);

  const units: { piece: CutPiece; w: number; h: number }[] = [];
  for (const p of pieces) {
    const q = Math.max(1, Math.min(200, Math.floor(p.qty) || 1));
    for (let i = 0; i < q; i++) {
      units.push({ piece: p, w: Math.max(1, p.lengthIn), h: Math.max(1, p.widthIn) });
    }
  }
  units.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h));

  const slabs: PackedSlab[] = [];
  const unplaced: CutPiece[] = [];
  let cur: PlacedPiece[] = [];
  let shelfY = 0;
  let shelfH = 0;
  let cursorX = 0;

  const startNewSlab = () => {
    if (cur.length > 0) slabs.push({ pieces: cur });
    cur = [];
    shelfY = 0;
    shelfH = 0;
    cursorX = 0;
  };

  for (const u of units) {
    const orientations: [number, number, boolean][] = [[u.w, u.h, false]];
    if (allowRotation && u.w !== u.h) orientations.push([u.h, u.w, true]);

    let placed = false;
    for (const [w, h, rotated] of orientations) {
      if (w > usableW || h > usableL) continue;
      // Fit on the current shelf.
      if (shelfH > 0 && h <= shelfH && cursorX + w <= usableW) {
        cur.push({ pieceId: u.piece.id, label: u.piece.label, x: edgeTrim + cursorX, y: edgeTrim + shelfY, w, h, rotated });
        cursorX += w + kerf;
        placed = true;
        break;
      }
      // Fit on a new shelf of this slab.
      const nextY = shelfY + shelfH + (shelfH > 0 ? kerf : 0);
      if (w <= usableW && nextY + h <= usableL) {
        shelfY = nextY;
        shelfH = h;
        cursorX = 0;
        cur.push({ pieceId: u.piece.id, label: u.piece.label, x: edgeTrim + cursorX, y: edgeTrim + shelfY, w, h, rotated });
        cursorX += w + kerf;
        placed = true;
        break;
      }
    }
    if (placed) continue;

    // Try a fresh slab.
    const fitsEmpty = orientations.some(([ow, oh]) => ow <= usableW && oh <= usableL);
    if (!fitsEmpty) {
      unplaced.push(u.piece);
      continue;
    }
    startNewSlab();
    const o = orientations.find(([ow, oh]) => ow <= usableW && oh <= usableL)!;
    shelfY = 0;
    shelfH = o[1];
    cursorX = 0;
    cur.push({ pieceId: u.piece.id, label: u.piece.label, x: edgeTrim, y: edgeTrim, w: o[0], h: o[1], rotated: o[2] });
    cursorX += o[0] + kerf;
  }
  if (cur.length > 0) slabs.push({ pieces: cur });

  const unplacedUnique = [...new Map(unplaced.map((p) => [p.id, p])).values()];
  return { slabs, unplaced: unplacedUnique };
}

/** Leftover strips of one packed slab (right strip + bottom strip). */
function computeRemnants(
  pieces: PlacedPiece[],
  slabW: number,
  slabL: number,
  edgeTrim: number,
): RemnantRect[] {
  if (pieces.length === 0) return [];
  const maxX = Math.max(...pieces.map((p) => p.x + p.w));
  const maxY = Math.max(...pieces.map((p) => p.y + p.h));
  const out: RemnantRect[] = [];
  const rightW = Math.floor(slabW - edgeTrim - maxX);
  if (rightW >= 6) {
    out.push({
      id: 'rem-right',
      x: maxX,
      y: edgeTrim,
      w: rightW,
      h: Math.floor(slabL - edgeTrim * 2),
      widthIn: rightW,
      lengthIn: Math.floor(slabL - edgeTrim * 2),
    });
  }
  const bottomL = Math.floor(slabL - edgeTrim - maxY);
  if (bottomL >= 6 && maxX - edgeTrim >= 6) {
    out.push({
      id: 'rem-bottom',
      x: edgeTrim,
      y: maxY,
      w: Math.floor(maxX - edgeTrim),
      h: bottomL,
      widthIn: Math.floor(maxX - edgeTrim),
      lengthIn: bottomL,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Slab diagram (SVG) — length written on top, width on the side, leftovers
// marked "بچا ہوا". Used big in the workspace and small in the side strip.
// ---------------------------------------------------------------------------

function SlabDiagram({
  slabW,
  slabL,
  pieces,
  edgeTrim,
  light = false,
  mini = false,
}: {
  slabW: number;
  slabL: number;
  pieces: PlacedPiece[];
  edgeTrim: number;
  light?: boolean;
  mini?: boolean;
}) {
  const remnants = useMemo(
    () => computeRemnants(pieces, slabW, slabL, edgeTrim),
    [pieces, slabW, slabL, edgeTrim],
  );
  const PAD_T = mini ? 4 : 30;
  const PAD_L = mini ? 4 : 38;
  const PAD_R = 6;
  const PAD_B = 6;
  const scale = Math.min((mini ? 120 : 560) / slabW, (mini ? 90 : 430) / slabL);
  const w = Math.max(10, slabW * scale);
  const h = Math.max(10, slabL * scale);
  const W = w + PAD_L + PAD_R;
  const H = h + PAD_T + PAD_B;
  const slabFill = light ? '#f8fafc' : '#1e293b';
  const slabStroke = light ? '#94a3b8' : '#64748b';
  const dimColor = light ? '#334155' : '#94a3b8';

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto"
      role="img"
      aria-label={`سلیب ${slabW} انچ × ${slabL} انچ`}
    >
      {!mini && (
        <>
          <text x={PAD_L + w / 2} y={18} textAnchor="middle" fontSize={13} fontWeight={700} fill={dimColor}>
            {slabL}&quot; لمبائی
          </text>
          <text
            transform={`rotate(-90 16 ${PAD_T + h / 2})`}
            x={16}
            y={PAD_T + h / 2}
            textAnchor="middle"
            fontSize={13}
            fontWeight={700}
            fill={dimColor}
          >
            {slabW}&quot; چوڑائی
          </text>
        </>
      )}
      <rect
        x={PAD_L}
        y={PAD_T}
        width={w}
        height={h}
        fill={slabFill}
        stroke={slabStroke}
        strokeWidth={mini ? 1 : 2}
        rx={2}
      />
      {remnants.map((r) => (
        <g key={r.id}>
          <rect
            x={PAD_L + r.x * scale}
            y={PAD_T + r.y * scale}
            width={Math.max(1, r.w * scale)}
            height={Math.max(1, r.h * scale)}
            fill="#bbf7d0"
            fillOpacity={mini ? 0.9 : 0.55}
            stroke="#16a34a"
            strokeWidth={1}
            strokeDasharray="4 2"
          />
          {!mini && r.w * scale > 44 && r.h * scale > 26 && (
            <text
              x={PAD_L + (r.x + r.w / 2) * scale}
              y={PAD_T + (r.y + r.h / 2) * scale}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill="#166534"
            >
              بچا ہوا {r.w}&quot;×{r.h}&quot;
            </text>
          )}
        </g>
      ))}
      {pieces.map((p, i) => {
        const px = PAD_L + p.x * scale;
        const py = PAD_T + p.y * scale;
        const pw = Math.max(1, p.w * scale);
        const ph = Math.max(1, p.h * scale);
        const showText = !mini && pw > 40 && ph > 26;
        return (
          <g key={`${p.pieceId}-${i}`}>
            <rect
              x={px}
              y={py}
              width={pw}
              height={ph}
              fill={PIECE_COLORS[i % PIECE_COLORS.length]}
              stroke="#0f172a"
              strokeWidth={1.5}
            />
            {showText && (
              <>
                <text
                  x={px + pw / 2}
                  y={py + ph / 2 - 2}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#0f172a"
                >
                  {p.label.length > 14 ? `${p.label.slice(0, 14)}…` : p.label}
                </text>
                <text
                  x={px + pw / 2}
                  y={py + ph / 2 + 12}
                  textAnchor="middle"
                  fontSize={10}
                  fill="#0f172a"
                >
                  {p.w}&quot; × {p.h}&quot;
                </text>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function SupplierCuttingOptimizer({
  supplier,
  onBack,
}: {
  supplier: Supplier;
  onBack: () => void;
}) {
  // His OWN stock: distinct product names from his rates, with his rate.
  const ownMaterials = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of supplier.rates || []) {
      if (r.status === 'paused') continue;
      const parsed = parseStoneNameAndSize(r);
      const name = (parsed.baseName || r.materialName || '').trim();
      if (!name) continue;
      if (!seen.has(name)) seen.set(name, Number(r.rate) || 0);
    }
    return [...seen.entries()].map(([name, rate]) => ({ name, rate }));
  }, [supplier.rates]);

  const seedLot = (): SlabLot => {
    const first = ownMaterials[0];
    return {
      id: uid('lot'),
      materialName: first?.name || 'اپنا ماربل',
      widthIn: 60,
      lengthIn: 110,
      quantity: 1,
      ratePerSqFt: first?.rate || 0,
    };
  };

  const [lots, setLots] = useState<SlabLot[]>(() => [seedLot()]);
  const [activeLotId, setActiveLotId] = useState<string>(() => lots[0]?.id || '');
  const [pieces, setPieces] = useState<CutPiece[]>([]);
  const [activeSlabIdx, setActiveSlabIdx] = useState(0);

  // Add-piece form
  const [pieceLabel, setPieceLabel] = useState('');
  const [pieceLen, setPieceLen] = useState('');
  const [pieceWid, setPieceWid] = useState('');
  const [pieceQty, setPieceQty] = useState('1');

  // Settings + bill inputs
  const [kerfIn, setKerfIn] = useState(0.16);
  const [edgeTrimIn, setEdgeTrimIn] = useState(0.5);
  const [allowRotation, setAllowRotation] = useState(true);
  const [rftRate, setRftRate] = useState(100);
  const [customerName, setCustomerName] = useState('');
  const [copiedSizes, setCopiedSizes] = useState(false);

  const activeLot: SlabLot =
    lots.find((l) => l.id === activeLotId) || lots[0] || seedLot();

  const packed = useMemo(
    () =>
      packPieces(
        pieces,
        Math.max(1, activeLot.widthIn),
        Math.max(1, activeLot.lengthIn),
        kerfIn,
        edgeTrimIn,
        allowRotation,
      ),
    [pieces, activeLot.widthIn, activeLot.lengthIn, kerfIn, edgeTrimIn, allowRotation],
  );

  const activeSlab: PackedSlab | null =
    packed.slabs[Math.min(activeSlabIdx, Math.max(0, packed.slabs.length - 1))] || null;

  const leftovers = useMemo(() => {
    if (!activeSlab) return [];
    return computeRemnants(activeSlab.pieces, activeLot.widthIn, activeLot.lengthIn, edgeTrimIn);
  }, [activeSlab, activeLot.widthIn, activeLot.lengthIn, edgeTrimIn]);

  // Bill — same formulas as the main optimizer.
  const bill = useMemo(() => {
    const cutRft = pieces.reduce(
      (s, p) => s + ((2 * (p.lengthIn + p.widthIn)) / 12) * p.qty,
      0,
    );
    const usedAreaSqFt = pieces.reduce(
      (s, p) => s + (p.lengthIn * p.widthIn * p.qty) / 144,
      0,
    );
    const slabsUsed = packed.slabs.length;
    const slabAreaSqFt = (activeLot.widthIn * activeLot.lengthIn) / 144;
    const materialCost = Math.round(slabsUsed * slabAreaSqFt * activeLot.ratePerSqFt);
    const cuttingCost = Math.round(cutRft * rftRate);
    return {
      slabsUsed,
      slabsLeft: Math.max(0, activeLot.quantity - slabsUsed),
      cutRft,
      usedAreaSqFt,
      slabAreaSqFt,
      materialCost,
      cuttingCost,
      grandTotal: materialCost + cuttingCost,
      unplaced: packed.unplaced.length,
    };
  }, [pieces, packed, activeLot, rftRate]);

  const updateLot = (id: string, patch: Partial<SlabLot>) => {
    setLots((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addLot = () => {
    const lot = seedLot();
    setLots((prev) => [...prev, lot]);
    setActiveLotId(lot.id);
  };

  const removeLot = (id: string) => {
    if (lots.length <= 1) return;
    const next = lots.filter((l) => l.id !== id);
    setLots(next);
    if (activeLotId === id) setActiveLotId(next[0].id);
  };

  const onMaterialChange = (lotId: string, materialName: string) => {
    const found = ownMaterials.find((m) => m.name === materialName);
    updateLot(lotId, {
      materialName,
      ratePerSqFt: found ? found.rate : 0,
    });
  };

  const addPiece = () => {
    const len = Number(pieceLen);
    const wid = Number(pieceWid);
    const qty = Math.max(1, Math.floor(Number(pieceQty) || 1));
    if (!len || !wid || len <= 0 || wid <= 0) return;
    setPieces((prev) => [
      ...prev,
      {
        id: uid('piece'),
        label: pieceLabel.trim() || `پیس ${prev.length + 1}`,
        lengthIn: len,
        widthIn: wid,
        qty,
      },
    ]);
    setPieceLabel('');
    setPieceLen('');
    setPieceWid('');
    setPieceQty('1');
  };

  const removePiece = (id: string) => {
    setPieces((prev) => prev.filter((p) => p.id !== id));
  };

  // Sizes list — simple text, copy or download.
  const sizesText = useMemo(() => {
    const lines = [
      `Stone Expert — ${supplier.name}`,
      `سلیب: ${activeLot.materialName} — ${activeLot.widthIn}" × ${activeLot.lengthIn}"`,
      '',
      'پیس (سائز):',
    ];
    pieces.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.label} — ${p.lengthIn}" × ${p.widthIn}" × ${p.qty} عدد`);
    });
    lines.push(
      '',
      `سلیب استعمال: ${bill.slabsUsed}`,
      `کل کٹنگ: ${Math.round(bill.cutRft)} فٹ`,
      `کل بل: ${bill.grandTotal.toLocaleString()} روپے`,
    );
    return lines.join('\n');
  }, [supplier.name, activeLot, pieces, bill]);

  const copySizes = async () => {
    try {
      await navigator.clipboard.writeText(sizesText);
      setCopiedSizes(true);
      setTimeout(() => setCopiedSizes(false), 2000);
    } catch {
      // Clipboard unavailable — the download button is the fallback.
    }
  };

  const downloadSizes = () => {
    const blob = new Blob([sizesText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stone-expert-sizes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const today = new Date().toLocaleDateString('en-GB');

  return (
    <div className="space-y-4">
      {/* Print CSS: only the challan prints. */}
      <style>{`@media print { body * { visibility: hidden !important; } #supplier-cutting-challan, #supplier-cutting-challan * { visibility: visible !important; } #supplier-cutting-challan { position: absolute; left: 0; top: 0; width: 100%; background: #ffffff !important; color: #0f172a !important; } }`}</style>

      {/* Title row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Scissors className="h-4 w-4 text-emerald-400" />
            <span>سادہ کٹنگ آپٹیمائزر — اپنی سلیب، اپنے پیس</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            سلیب کا سائز لکھیں، نیچے ٹیبل میں کٹنگ والے پیس لکھیں، بڑی اسکرین پر دیکھیں کہ پیس کہاں سے کٹ رہا ہے۔
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBack}
          className="border-slate-700 text-slate-200 hover:bg-slate-800 gap-1.5 text-xs font-bold shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>واپس پروڈکٹس پر جائیں</span>
        </Button>
      </div>

      <BookmatchTwoSlabPanel
        defaultSlabWidthIn={activeLot.widthIn}
        defaultSlabLengthIn={activeLot.lengthIn}
        materialName={activeLot.materialName}
      />

      {bill.unplaced > 0 && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {bill.unplaced} پیس اس سلیب میں نہیں کٹ سکا — سلیب بڑی کریں یا سلیب کی تعداد بڑھائیں۔
            {packed.unplaced.map((p) => ` ${p.label} (${p.lengthIn}"×${p.widthIn}")`).join('،')}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT: slab sizes + pieces table */}
        <div className="lg:col-span-3 space-y-4">
          {/* Slab lots */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-black text-white flex items-center gap-2">
              <Ruler className="h-4 w-4 text-emerald-400" />
              <span>میری سلیبز — سائز لکھیں</span>
            </h4>
            {lots.map((lot) => (
              <div
                key={lot.id}
                onClick={() => setActiveLotId(lot.id)}
                className={`rounded-xl border p-3 space-y-2.5 cursor-pointer transition-colors ${
                  lot.id === activeLotId
                    ? 'border-emerald-500/60 bg-emerald-500/5'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-400">
                    {lot.id === activeLotId ? '● منتخب سلیب' : 'سلیب'}
                  </span>
                  {lots.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeLot(lot.id);
                      }}
                      className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                      title="سلیب ہٹائیں"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 block">ماربل / پروڈکٹ</label>
                  <select
                    value={lot.materialName}
                    onChange={(e) => onMaterialChange(lot.id, e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-xs h-9 rounded-md px-2 text-white font-bold"
                  >
                    {ownMaterials.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                    <option value="اپنا ماربل">اپنا ماربل</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-300 block">چوڑائی (انچ)</label>
                    <Input
                      type="number"
                      value={lot.widthIn || ''}
                      onChange={(e) => updateLot(lot.id, { widthIn: Number(e.target.value) || 0 })}
                      className="h-9 bg-slate-950 border-slate-700 text-white text-xs font-mono text-center"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-300 block">لمبائی (انچ)</label>
                    <Input
                      type="number"
                      value={lot.lengthIn || ''}
                      onChange={(e) => updateLot(lot.id, { lengthIn: Number(e.target.value) || 0 })}
                      className="h-9 bg-slate-950 border-slate-700 text-white text-xs font-mono text-center"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-300 block">تعداد</label>
                    <Input
                      type="number"
                      value={lot.quantity || ''}
                      onChange={(e) => updateLot(lot.id, { quantity: Math.max(0, Number(e.target.value) || 0) })}
                      className="h-9 bg-slate-950 border-slate-700 text-white text-xs font-mono text-center"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 block">ماربل ریٹ (روپے / مربع فٹ)</label>
                  <Input
                    type="number"
                    value={lot.ratePerSqFt || ''}
                    onChange={(e) => updateLot(lot.id, { ratePerSqFt: Number(e.target.value) || 0 })}
                    className="h-9 bg-slate-950 border-slate-700 text-white text-xs font-mono"
                    placeholder="مثلاً 1500"
                  />
                </div>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLot}
              className="w-full h-9 text-xs font-bold border-slate-700 text-slate-200 hover:bg-slate-800 gap-1.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>＋ سلیب ایڈ کریں</span>
            </Button>

            {/* Cutting settings */}
            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <p className="text-[11px] font-black text-slate-300">کٹنگ کی سیٹنگ</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 block">بلیڈ (انچ)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={kerfIn}
                    onChange={(e) => setKerfIn(Number(e.target.value) || 0)}
                    className="h-8 bg-slate-950 border-slate-700 text-white text-xs font-mono text-center"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 block">کنارہ (انچ)</label>
                  <Input
                    type="number"
                    step="0.1"
                    value={edgeTrimIn}
                    onChange={(e) => setEdgeTrimIn(Number(e.target.value) || 0)}
                    className="h-8 bg-slate-950 border-slate-700 text-white text-xs font-mono text-center"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowRotation}
                  onChange={(e) => setAllowRotation(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span>پیس گھما کر بھی لگائیں (Rotation)</span>
              </label>
            </div>
          </div>

          {/* Pieces table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-black text-white flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-400" />
              <span>کٹنگ والے پیس — ٹیبل میں لکھیں</span>
            </h4>
            <div className="grid grid-cols-12 gap-1.5 items-end">
              <div className="col-span-4 space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">نام</label>
                <Input
                  value={pieceLabel}
                  onChange={(e) => setPieceLabel(e.target.value)}
                  placeholder="مثلاً قدم"
                  className="h-8 bg-slate-950 border-slate-700 text-white text-[11px]"
                />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">لمبائی&quot;</label>
                <Input
                  type="number"
                  value={pieceLen}
                  onChange={(e) => setPieceLen(e.target.value)}
                  placeholder="42"
                  className="h-8 bg-slate-950 border-slate-700 text-white text-[11px] font-mono text-center"
                />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">چوڑائی&quot;</label>
                <Input
                  type="number"
                  value={pieceWid}
                  onChange={(e) => setPieceWid(e.target.value)}
                  placeholder="12"
                  className="h-8 bg-slate-950 border-slate-700 text-white text-[11px] font-mono text-center"
                />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">تعداد</label>
                <Input
                  type="number"
                  value={pieceQty}
                  onChange={(e) => setPieceQty(e.target.value)}
                  className="h-8 bg-slate-950 border-slate-700 text-white text-[11px] font-mono text-center"
                />
              </div>
              <div className="col-span-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={addPiece}
                  disabled={!Number(pieceLen) || !Number(pieceWid)}
                  className="w-full h-8 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            {pieces.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic text-center py-2">
                ابھی کوئی پیس نہیں — اوپر سائز لکھ کر ایڈ کریں۔
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="text-right py-1.5 pr-1 font-bold">نام</th>
                      <th className="text-center py-1.5 font-bold">لمبائی</th>
                      <th className="text-center py-1.5 font-bold">چوڑائی</th>
                      <th className="text-center py-1.5 font-bold">تعداد</th>
                      <th className="py-1.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {pieces.map((p) => (
                      <tr key={p.id} className="border-b border-slate-800/60 text-slate-200">
                        <td className="py-1.5 pr-1 font-bold">{p.label}</td>
                        <td className="py-1.5 text-center font-mono">{p.lengthIn}&quot;</td>
                        <td className="py-1.5 text-center font-mono">{p.widthIn}&quot;</td>
                        <td className="py-1.5 text-center font-mono">{p.qty}</td>
                        <td className="py-1.5 text-left">
                          <button
                            type="button"
                            onClick={() => removePiece(p.id)}
                            className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                            title="پیس ہٹائیں"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* CENTER: big slab diagram */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-black text-white">
                بڑی سلیب — پیس کہاں سے کٹ رہا ہے
              </h4>
              <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                {activeLot.materialName} — {activeLot.widthIn}&quot; × {activeLot.lengthIn}&quot;
              </Badge>
            </div>
            {activeSlab ? (
              <SlabDiagram
                slabW={activeLot.widthIn}
                slabL={activeLot.lengthIn}
                pieces={activeSlab.pieces}
                edgeTrim={edgeTrimIn}
              />
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 italic">
                پیس لکھیں تو یہاں سلیب پر کٹنگ نظر آئے گی۔
              </div>
            )}
            {leftovers.length > 0 && (
              <div className="pt-2 border-t border-slate-800">
                <p className="text-[11px] font-black text-emerald-300 mb-1.5">بچا ہوا پیس (Leftover)</p>
                <div className="flex flex-wrap gap-1.5">
                  {leftovers.map((r) => (
                    <Badge
                      key={r.id}
                      className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold"
                    >
                      بچا ہوا — {r.widthIn}&quot; × {r.lengthIn}&quot;
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: small slabs strip + bill + actions */}
        <div className="lg:col-span-3 space-y-4">
          {/* Small slabs strip */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-black text-white">سلیبز (چھوٹی سلیبز)</h4>
            {packed.slabs.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic">ابھی کوئی سلیب استعمال نہیں ہوئی۔</p>
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {packed.slabs.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setActiveSlabIdx(i)}
                    className={`shrink-0 w-24 rounded-lg border p-1.5 cursor-pointer transition-colors ${
                      i === activeSlabIdx
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                    }`}
                  >
                    <SlabDiagram
                      slabW={activeLot.widthIn}
                      slabL={activeLot.lengthIn}
                      pieces={s.pieces}
                      edgeTrim={edgeTrimIn}
                      mini
                    />
                    <span className="block text-center text-[10px] font-bold text-slate-300 mt-1">
                      سلیب {i + 1}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              استعمال: <strong className="text-white">{bill.slabsUsed}</strong> سلیب
              {' • '}باقی: <strong className="text-white">{bill.slabsLeft}</strong>
              {' • '}سلیب کا رقبہ: <strong className="text-white">{Math.round(bill.slabAreaSqFt)} فٹ</strong>
            </p>
          </div>

          {/* Bill */}
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-black text-white">بل (Bill)</h4>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-300 block">گاہک کا نام (اختیاری)</label>
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="گاہک کا نام"
                className="h-9 bg-slate-950 border-slate-700 text-white text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-300 block">کٹنگ ریٹ (روپے / فٹ)</label>
              <Input
                type="number"
                value={rftRate || ''}
                onChange={(e) => setRftRate(Number(e.target.value) || 0)}
                className="h-9 bg-slate-950 border-slate-700 text-white text-xs font-mono"
              />
            </div>
            <div className="text-xs space-y-1.5 pt-2 border-t border-slate-800">
              <div className="flex justify-between text-slate-300">
                <span>ماربل: {bill.slabsUsed} سلیب × {Math.round(bill.slabAreaSqFt)} فٹ × {activeLot.ratePerSqFt.toLocaleString()} روپے</span>
                <strong className="text-white font-mono">{bill.materialCost.toLocaleString()}</strong>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>کٹنگ: {Math.round(bill.cutRft)} فٹ × {rftRate.toLocaleString()} روپے</span>
                <strong className="text-white font-mono">{bill.cuttingCost.toLocaleString()}</strong>
              </div>
              <div className="flex justify-between text-sm font-black text-white pt-1.5 border-t border-slate-800">
                <span>کل بل</span>
                <span className="font-mono">{bill.grandTotal.toLocaleString()} روپے</span>
              </div>
              <p className="text-[10px] text-slate-500">
                استعمال شدہ رقبہ: {bill.usedAreaSqFt.toFixed(1)} مربع فٹ
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                onClick={handlePrint}
                className="h-10 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black gap-1.5 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>پی ڈی ایف نکالیں</span>
              </Button>
              <Button
                type="button"
                onClick={downloadSizes}
                variant="outline"
                className="h-10 text-xs font-bold border-slate-700 text-slate-200 hover:bg-slate-800 gap-1.5 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>سائز ڈاؤن لوڈ کریں</span>
              </Button>
              <Button
                type="button"
                onClick={copySizes}
                variant="outline"
                className="h-10 col-span-2 text-xs font-bold border-slate-700 text-slate-200 hover:bg-slate-800 gap-1.5 cursor-pointer"
              >
                {copiedSizes ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>سائز کاپی ہو گئے!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>سائز کاپی کریں</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* PRINT-ONLY CHALLAN (PDF) — hidden on screen, shown when printing */}
      <div id="supplier-cutting-challan" className="hidden print:block bg-white text-slate-900 p-6">
        <div className="text-center border-b-2 border-slate-900 pb-3 mb-4">
          <h2 className="text-xl font-black">Stone Expert — کٹنگ چالان</h2>
          <p className="text-xs mt-1">
            سپلائر: {supplier.name} {customerName ? `• گاہک: ${customerName}` : ''} • تاریخ: {today}
          </p>
        </div>
        <p className="text-sm font-bold mb-2">
          سلیب: {activeLot.materialName} — {activeLot.widthIn}&quot; × {activeLot.lengthIn}&quot; • تعداد: {activeLot.quantity} • ریٹ: {activeLot.ratePerSqFt.toLocaleString()} روپے / مربع فٹ
        </p>
        {activeSlab && (
          <div className="my-3">
            <SlabDiagram
              slabW={activeLot.widthIn}
              slabL={activeLot.lengthIn}
              pieces={activeSlab.pieces}
              edgeTrim={edgeTrimIn}
              light
            />
          </div>
        )}
        <table className="w-full text-xs border border-slate-400 mt-3">
          <thead>
            <tr className="bg-slate-200">
              <th className="border border-slate-400 px-2 py-1 text-right">#</th>
              <th className="border border-slate-400 px-2 py-1 text-right">پیس</th>
              <th className="border border-slate-400 px-2 py-1 text-center">لمبائی</th>
              <th className="border border-slate-400 px-2 py-1 text-center">چوڑائی</th>
              <th className="border border-slate-400 px-2 py-1 text-center">تعداد</th>
            </tr>
          </thead>
          <tbody>
            {pieces.map((p, i) => (
              <tr key={p.id}>
                <td className="border border-slate-400 px-2 py-1">{i + 1}</td>
                <td className="border border-slate-400 px-2 py-1 font-bold">{p.label}</td>
                <td className="border border-slate-400 px-2 py-1 text-center">{p.lengthIn}&quot;</td>
                <td className="border border-slate-400 px-2 py-1 text-center">{p.widthIn}&quot;</td>
                <td className="border border-slate-400 px-2 py-1 text-center">{p.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {leftovers.length > 0 && (
          <p className="text-xs mt-2">
            بچا ہوا پیس: {leftovers.map((r) => `${r.widthIn}" × ${r.lengthIn}"`).join('، ')}
          </p>
        )}
        <div className="text-sm mt-4 space-y-1 border-t-2 border-slate-900 pt-3">
          <p className="flex justify-between">
            <span>ماربل: {bill.slabsUsed} سلیب × {Math.round(bill.slabAreaSqFt)} فٹ × {activeLot.ratePerSqFt.toLocaleString()} روپے</span>
            <strong>{bill.materialCost.toLocaleString()} روپے</strong>
          </p>
          <p className="flex justify-between">
            <span>کٹنگ: {Math.round(bill.cutRft)} فٹ × {rftRate.toLocaleString()} روپے</span>
            <strong>{bill.cuttingCost.toLocaleString()} روپے</strong>
          </p>
          <p className="flex justify-between text-base font-black">
            <span>کل بل</span>
            <span>{bill.grandTotal.toLocaleString()} روپے</span>
          </p>
        </div>
      </div>
    </div>
  );
}

export default SupplierCuttingOptimizer;
