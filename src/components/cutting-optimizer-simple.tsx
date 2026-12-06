'use client';

/**
 * Cutting Optimizer — SIMPLE (2026-12-06, Sir's rebuild decision).
 *
 * ONE screen, ONE flow, nothing twice:
 *   1. Stock strip on top — add new stock / pick old stock (one list only).
 *   2. One row of job buttons — Stairs / Kitchen / Window Sill / Flooring / Vanity.
 *   3. One big diagram — the pressed job's diagram opens in the same empty
 *      space. Its header says what we are making, room size on top,
 *      ONE book-match / random button inside the diagram, slabs cut / left.
 *   4. Side strip shows ONLY slabs.
 *   5. Simple calculator below — short Urdu labels, length / width first,
 *      one piece at a time.
 *   6. Simple bill at the end — shareable by customer name.
 *
 * Stock rule (Sir, 2026-12-06): ONE stock management. Upload -> save ->
 * it stays there. New stock is ADDED next to the old stock, never replaces
 * it. There is no second upload place: every photo button in this screen
 * funnels into the same single add-stock form.
 *
 * The old 17,000-line workstation (cutting-optimizer-pro.tsx) is NOT
 * mounted here anymore. Flooring still uses the proven bookmatch planner
 * engine for its diagram only.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  RoomFloorBookmatchPlanner,
  type RoomGeneratedPart,
} from '@/components/room-floor-bookmatch-planner';
import type {
  CutPartInput,
  Marble,
  OptimizationSummary,
  StockSlabConfig,
  UnitType,
} from '@/components/cutting-optimizer-pro';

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

interface SimpleStockLot {
  id: string;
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

// No-marble mode (Sir, 2026-12-06): work without any marble — a plain
// PDF-like diagram / bill. This lot is NEVER stored in the stock list.
const NO_MARBLE_LOT: SimpleStockLot = {
  id: 'no-marble',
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
}

// ---------------------------------------------------------------------------
// Stock — ONE list. Saved lots stay; new lots are APPENDED, never replace.
// Persisted in localStorage so a reload never loses old stock.
// ---------------------------------------------------------------------------

const STOCK_STORAGE_KEY = 'stone-expert-simple-stock-v1';

const DEFAULT_LOTS: SimpleStockLot[] = [
  {
    id: 'stock-default-zw-104',
    materialName: 'Ziarat White Supreme',
    lotId: 'LOT-ZW-104',
    widthIn: 60,
    lengthIn: 110,
    quantity: 12,
    ratePerSqFt: 480,
    imageUrl: '/images/ziarat_white_slab.png',
  },
  {
    id: 'stock-default-bg-208',
    materialName: 'Black & Gold (Michael Angelo)',
    lotId: 'LOT-BG-208',
    widthIn: 58,
    lengthIn: 106,
    quantity: 8,
    ratePerSqFt: 650,
    imageUrl: '/images/black_gold_slab.png',
  },
  {
    id: 'stock-default-offcut-1',
    materialName: 'Ziarat White Supreme (Leftover Piece)',
    lotId: 'OFFCUT-ZW-S1',
    widthIn: 24,
    lengthIn: 62,
    quantity: 2,
    ratePerSqFt: 350,
    imageUrl: '/images/ziarat_white_slab.png',
  },
];

const JOBS: Array<{ id: JobId; ur: string; en: string; icon: string }> = [
  { id: 'stairs', ur: 'سیڑھی', en: 'Stairs', icon: '🪜' },
  { id: 'kitchen', ur: 'کچن', en: 'Kitchen', icon: '🍳' },
  { id: 'window_sill', ur: 'ونڈو سل', en: 'Window Sill', icon: '🪟' },
  { id: 'flooring', ur: 'فلورنگ', en: 'Flooring', icon: '🏠' },
  { id: 'vanity', ur: 'وینٹی', en: 'Vanity', icon: '🚰' },
];

const JOB_PIECES: Record<Exclude<JobId, 'flooring'>, SimplePiece[]> = {
  stairs: [
    { id: 'st-step', label: 'سیڑھی سٹیپ', lengthIn: 42, widthIn: 12, qty: 10 },
    { id: 'st-riser', label: 'سیڑھی رائزر', lengthIn: 42, widthIn: 6, qty: 10 },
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
    expanded.forEach((p) =>
      blocks.push({
        w: p.widthIn + kerfIn,
        l: p.lengthIn + kerfIn,
        pairId: -1,
        rects: [{ piece: p, dx: 0, dy: 0, w: p.widthIn + kerfIn, l: p.lengthIn + kerfIn }],
      }),
    );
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
          px = 0;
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

export function CuttingOptimizerSimple({ marbles = [], onSendToManualOrder }: SimpleOptimizerProps) {
  // --- ONE stock list ------------------------------------------------------
  const [lots, setLots] = useState<SimpleStockLot[]>(DEFAULT_LOTS);
  const [stockLoaded, setStockLoaded] = useState(false);
  const [selectedLotId, setSelectedLotId] = useState<string>(DEFAULT_LOTS[0].id);
  const [showAddStock, setShowAddStock] = useState(false);
  const [stockNote, setStockNote] = useState('');

  // Add-stock form (THE single upload place).
  const [newName, setNewName] = useState('');
  const [newWidth, setNewWidth] = useState(60);
  const [newLength, setNewLength] = useState(110);
  const [newQty, setNewQty] = useState(1);
  const [newRate, setNewRate] = useState(480);
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const addPhotoRef = useRef<HTMLInputElement>(null);
  const replacePhotoRef = useRef<HTMLInputElement>(null);
  const [replaceTargetLotId, setReplaceTargetLotId] = useState<string | null>(null);

  // --- Job + diagram -------------------------------------------------------
  const [job, setJob] = useState<JobId>('flooring');
  const [bookmatch, setBookmatch] = useState(true);
  const [bmStyle, setBmStyle] = useState<'diamond' | 'butterfly'>('diamond');
  const [zoom, setZoom] = useState(1);
  const [pieces, setPieces] = useState<SimplePiece[]>(JOB_PIECES.stairs);
  const [roomParts, setRoomParts] = useState<RoomGeneratedPart[]>([]);
  const [kerfIn, setKerfIn] = useState(0.2);
  const [edgeTrimIn, setEdgeTrimIn] = useState(0.5);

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

  // Piece form — one piece at a time, length / width first.
  const [pieceLen, setPieceLen] = useState(42);
  const [pieceWid, setPieceWid] = useState(12);
  const [pieceQty, setPieceQty] = useState(1);
  const [pieceName, setPieceName] = useState('');

  // --- Bill ------------------------------------------------------------------
  const [customerName, setCustomerName] = useState('');
  const [rftRate, setRftRate] = useState(100);
  const [copied, setCopied] = useState(false);
  const billRef = useRef<HTMLDivElement>(null);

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

  const isNoMarble = selectedLotId === NO_MARBLE_LOT.id;
  const selectedLot: SimpleStockLot = isNoMarble
    ? { ...NO_MARBLE_LOT, widthIn: plainSlabW, lengthIn: plainSlabL }
    : lots.find((l) => l.id === selectedLotId) ?? lots[0];
  const totalSlabs = lots.reduce((s, l) => s + l.quantity, 0);
  const totalSqFt = lots.reduce((s, l) => s + (l.widthIn * l.lengthIn * l.quantity) / 144, 0);

  // Picking a stock also records it on the active room (room -> marble).
  const selectLot = (id: string) => {
    setSelectedLotId(id);
    setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, lotId: id } : r)));
  };

  const lotName = (lotId: string) =>
    lotId === NO_MARBLE_LOT.id
      ? 'بغیر ماربل'
      : lots.find((l) => l.id === lotId)?.materialName ?? '—';

  // --- Stock actions: append only -------------------------------------------
  const saveNewLot = () => {
    const name = newName.trim() || 'نیا ماربل';
    const lot: SimpleStockLot = {
      id: uid('lot'),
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
    setShowAddStock(false);
    setNewName('');
    setNewPhoto(null);
    setStockNote(`نیا اسٹاک شامل ہو گیا — ${name}۔ پرانا اسٹاک ویسے ہی موجود ہے۔`);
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

  // --- Packing + bill maths (non-flooring jobs) ------------------------------
  const usableW = Math.max(1, selectedLot.widthIn - edgeTrimIn * 2);
  const usableL = Math.max(1, selectedLot.lengthIn - edgeTrimIn * 2);
  const packed = useMemo(
    () => (job === 'flooring' ? null : packPieces(pieces, usableW, usableL, kerfIn, bookmatch, bmStyle)),
    [job, pieces, usableW, usableL, kerfIn, bookmatch, bmStyle],
  );

  const piecesAreaSqFt = useMemo(
    () => pieces.reduce((s, p) => s + (p.lengthIn * p.widthIn * p.qty) / 144, 0),
    [pieces],
  );
  const piecesCutRft = useMemo(
    () => pieces.reduce((s, p) => s + ((2 * (p.lengthIn + p.widthIn)) / 12) * p.qty, 0),
    [pieces],
  );

  const floorSlabsUsed = useMemo(() => {
    if (roomParts.length === 0) return 0;
    return Math.max(...roomParts.map((p) => p.targetSlabNumber || 1));
  }, [roomParts]);
  const floorCutRft = useMemo(
    () =>
      roomParts.reduce(
        (s, p) => s + ((2 * (p.lengthIn + p.widthIn)) / 12) * p.quantity,
        0,
      ),
    [roomParts],
  );
  const floorAreaSqFt = useMemo(
    () => roomParts.reduce((s, p) => s + (p.lengthIn * p.widthIn * p.quantity) / 144, 0),
    [roomParts],
  );

  const slabsUsed = job === 'flooring' ? floorSlabsUsed : packed ? packed.slabs.length : 0;
  const slabsLeft = Math.max(0, selectedLot.quantity - slabsUsed);
  const cutRft = job === 'flooring' ? floorCutRft : piecesCutRft;
  const usedAreaSqFt = job === 'flooring' ? floorAreaSqFt : piecesAreaSqFt;
  const slabAreaSqFt = (selectedLot.widthIn * selectedLot.lengthIn) / 144;
  const materialCost = Math.round(slabsUsed * slabAreaSqFt * selectedLot.ratePerSqFt);
  const cuttingCost = Math.round(cutRft * rftRate);
  const grandTotal = materialCost + cuttingCost;
  const jobUr = JOBS.find((j) => j.id === job)?.ur ?? '';

  const billText = [
    'اسٹون ایکسپرٹ — بل',
    `گاہک: ${customerName || '—'}`,
    `کام: ${jobUr} — ${selectedLot.materialName}`,
    `سلیب: ${slabsUsed} × ${Math.round(slabAreaSqFt)} فٹ × ${selectedLot.ratePerSqFt} روپے = ${materialCost.toLocaleString()} روپے${isNoMarble ? ' (ماربل نہیں — صرف ڈایاگرام / کٹنگ)' : ''}`,
    `کٹنگ: ${Math.round(cutRft)} فٹ × ${rftRate} روپے = ${cuttingCost.toLocaleString()} روپے`,
    `کل: ${grandTotal.toLocaleString()} روپے`,
  ].join('\n');

  const sendToOrder = () => {
    if (!onSendToManualOrder) return;
    const cutParts: CutPartInput[] =
      job === 'flooring'
        ? roomParts.map((p, i) => ({
            id: p.id || `room-${i}`,
            label: p.label,
            length: p.lengthIn,
            width: p.widthIn,
            quantity: p.quantity,
            allowRotation: true,
            isBookmatchedPair: p.isBookmatch,
            installZone: 'floor' as const,
            priority: 'normal' as const,
            color: p.color || PIECE_COLORS[i % PIECE_COLORS.length],
          }))
        : pieces.map((p, i) => ({
            id: p.id,
            label: p.label,
            length: p.lengthIn,
            width: p.widthIn,
            quantity: p.qty,
            allowRotation: true,
            isBookmatchedPair: bookmatch,
            installZone:
              job === 'stairs' ? ('stairs' as const) : job === 'kitchen' || job === 'vanity' ? ('counter' as const) : ('floor' as const),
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
    const summary: OptimizationSummary = {
      slabs: [],
      unplacedPieces: [],
      totalSlabsUsed: slabsUsed,
      totalSlabsAvailable: selectedLot.quantity,
      extraSlabsNeeded: Math.max(0, slabsUsed - selectedLot.quantity),
      totalPiecesRequested: cutParts.reduce((s, p) => s + p.quantity, 0),
      totalPiecesPlaced: cutParts.reduce((s, p) => s + p.quantity, 0),
      totalSlabAreaSqFt: slabsUsed * slabAreaSqFt,
      totalUsedAreaSqFt: usedAreaSqFt,
      totalUsableOffcutAreaSqFt: 0,
      totalScrapWasteAreaSqFt: 0,
      overallYieldPercent:
        slabsUsed > 0 ? Math.min(100, (usedAreaSqFt / (slabsUsed * slabAreaSqFt)) * 100) : 0,
      overallWastePercent: 0,
      estimatedTotalSlabCostPKR: materialCost,
      estimatedNetUsedCostPKR: materialCost,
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

  const applyJobPreset = (next: JobId) => {
    if (next === 'flooring') return;
    setPieces(JOB_PIECES[next].map((p) => ({ ...p })));
  };

  // DXF (AutoCAD) export of the current diagram. A PDF cannot be turned
  // into a DWG inside a browser — that needs AutoCAD — so the diagram drawn
  // here is exported as DXF, which AutoCAD opens directly.
  const downloadDxf = () => {
    const rects: Array<{ x: number; y: number; w: number; l: number; label: string }> = [];
    if (job === 'flooring') {
      let cx = 0;
      roomParts.forEach((p) => {
        for (let i = 0; i < p.quantity; i++) {
          rects.push({ x: cx, y: 0, w: p.widthIn, l: p.lengthIn, label: p.label });
          cx += p.widthIn + 2;
        }
      });
      if (rects.length === 0) {
        rects.push({ x: 0, y: 0, w: selectedLot.widthIn, l: selectedLot.lengthIn, label: 'Slab' });
      }
    } else if (packed) {
      packed.slabs.forEach((slab, si) => {
        const yOff = si * (selectedLot.lengthIn + 12);
        rects.push({ x: 0, y: yOff, w: selectedLot.widthIn, l: selectedLot.lengthIn, label: `Slab ${si + 1}` });
        slab.rects.forEach((r) =>
          rects.push({ x: r.xIn, y: yOff + r.yIn, w: r.wIn, l: r.lIn, label: r.piece.label }),
        );
      });
    }
    const blob = new Blob([buildDxf(rects)], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stone-expert-${job}-cutting.dxf`;
    a.click();
    URL.revokeObjectURL(url);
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

  // --- Render ------------------------------------------------------------------
  return (
    <div dir="rtl" className="w-full space-y-4 rounded-[14px] border border-[#d8d4c9] bg-[#eceae5] p-3 text-[#1c1e1c] shadow-[0_1px_3px_rgba(28,30,28,0.10)] sm:p-4">
      {/* 1 — STOCK STRIP (the ONLY stock place) */}
      <section className="rounded-[14px] border-2 border-[#b8860b]/60 bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-extrabold text-[#1c1e1c]">اسٹاک مینجمنٹ</span>
          <span className="text-sm text-[#5c6058]">
            {lots.length} لاٹ · {totalSlabs} سلیب · {Math.round(totalSqFt)} فٹ
          </span>
          <button
            type="button"
            onClick={() => setShowAddStock((v) => !v)}
            className="ms-auto rounded-[12px] border-2 border-dashed border-[#b8860b] bg-transparent px-4 py-2.5 text-sm font-extrabold text-[#7a5a00] hover:bg-[#f6ead0]"
          >
            + نیا اسٹاک شامل کریں
          </button>
        </div>

        {/* Old stock stays — scrolling thumbnails, right to left. */}
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {/* No-marble card: work without marble — plain diagram / bill. */}
          <button
            type="button"
            onClick={() => selectLot(NO_MARBLE_LOT.id)}
            className={`w-28 shrink-0 overflow-hidden rounded-[12px] border-[1.5px] border-dashed text-right ${
              isNoMarble ? 'border-[#b8860b] ring-2 ring-[#b8860b]/50' : 'border-[#c9c4b8]'
            } bg-[#f7f5f0]`}
          >
            <span className="flex h-16 w-full items-center justify-center bg-[#e9e6df] text-2xl">📄</span>
            <span className="block px-1.5 pt-1 text-[11px] font-bold leading-tight">بغیر ماربل</span>
            <span className="block px-1.5 pb-1.5 text-[10px] text-[#5c6058]">صرف ڈایاگرام / بل</span>
          </button>
          {lots.map((lot) => {
            const active = lot.id === selectedLot.id;
            return (
              <button
                key={lot.id}
                type="button"
                onClick={() => selectLot(lot.id)}
                className={`w-28 shrink-0 overflow-hidden rounded-[12px] border-[1.5px] text-right ${
                  active ? 'border-[#b8860b] ring-2 ring-[#b8860b]/50' : 'border-[#d8d4c9]'
                } bg-[#f7f5f0]`}
              >
                <span className="block h-16 w-full overflow-hidden bg-[#e9e6df]">
                  {lot.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={lot.imageUrl} alt={lot.materialName} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-2xl">🪨</span>
                  )}
                </span>
                <span className="block px-1.5 pt-1 text-[11px] font-bold leading-tight">{lot.materialName}</span>
                <span className="block px-1.5 pb-1.5 text-[10px] text-[#5c6058]">
                  {lot.widthIn}&quot;×{lot.lengthIn}&quot; · {lot.quantity} سلیب · {lot.ratePerSqFt} روپے/فٹ
                </span>
              </button>
            );
          })}
        </div>

        {/* No-marble: plain slab size just for the diagram (no marble, no rate). */}
        {isNoMarble && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[12px] border-2 border-dashed border-[#c9c4b8] bg-[#f7f5f0] p-3 text-xs font-bold text-[#5c6058]">
            <span>بغیر ماربل — سلیب سائز صرف ڈایاگرام کے لیے:</span>
            <label className="flex items-center gap-1">
              چوڑائی (انچ):
              <input
                type="number"
                min={12}
                value={plainSlabW}
                onChange={(e) => setPlainSlabW(Math.max(12, Number(e.target.value) || 60))}
                className="h-10 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
              />
            </label>
            <label className="flex items-center gap-1">
              لمبائی (انچ):
              <input
                type="number"
                min={24}
                value={plainSlabL}
                onChange={(e) => setPlainSlabL(Math.max(24, Number(e.target.value) || 110))}
                className="h-10 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
              />
            </label>
            <span className="text-[#5c6058]">مٹیریل کی قیمت صفر — بل میں صرف کٹنگ آئے گی۔</span>
          </div>
        )}

        {/* The single add-stock form — photo lives inside the stock block. */}
        {showAddStock && (
          <div className="mt-3 space-y-3 rounded-[12px] border-[1.5px] border-[#2e7d4f]/40 bg-[#f7f5f0] p-3">
            <div className="text-base font-extrabold text-[#1c1e1c]">نیا اسٹاک — یہیں اپ لوڈ کریں، یہیں سیو کریں</div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                ماربل کا نام:
                <input
                  type="text"
                  list="simple-marble-names"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثلاً زیارت وائٹ"
                  className="h-11 w-40 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 text-base font-semibold text-[#1c1e1c]"
                />
                <datalist id="simple-marble-names">
                  {marbles.map((m) => (
                    <option key={m.id ?? m.name} value={m.name} />
                  ))}
                </datalist>
              </label>
              <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                چوڑائی (انچ):
                <input
                  type="number"
                  min={12}
                  value={newWidth}
                  onChange={(e) => setNewWidth(Number(e.target.value) || 60)}
                  className="h-11 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                />
              </label>
              <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                لمبائی (انچ):
                <input
                  type="number"
                  min={24}
                  value={newLength}
                  onChange={(e) => setNewLength(Number(e.target.value) || 110)}
                  className="h-11 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                />
              </label>
              <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                تعداد:
                <input
                  type="number"
                  min={1}
                  value={newQty}
                  onChange={(e) => setNewQty(Math.max(1, Number(e.target.value) || 1))}
                  className="h-11 w-14 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                />
              </label>
              <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                ریٹ (روپے/فٹ):
                <input
                  type="number"
                  min={0}
                  value={newRate}
                  onChange={(e) => setNewRate(Math.max(0, Number(e.target.value) || 0))}
                  className="h-11 w-20 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                />
              </label>
              <button
                type="button"
                onClick={() => addPhotoRef.current?.click()}
                className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-4 py-2 text-xs font-bold text-[#5f7a8a] hover:bg-[#f7f5f0]"
              >
                📷 تصویر لگائیں
              </button>
              <input
                ref={addPhotoRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setNewPhoto(await fileToDataUrl(f));
                  e.target.value = '';
                }}
              />
              {newPhoto && (
                <span className="text-[11px] font-bold text-[#2e7d4f]">✓ تصویر لگ گئی</span>
              )}
              <button
                type="button"
                onClick={saveNewLot}
                className="rounded-[12px] bg-[#2e7d4f] px-5 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]"
              >
                سیو کریں
              </button>
            </div>
            <div className="text-[11px] text-[#5c6058]">
              سیو کرتے ہی یہ اسٹاک اوپر والی پٹی میں پرانے اسٹاک کے ساتھ آ جائے گا — پرانا کچھ غائب نہیں ہو گا۔
            </div>
          </div>
        )}
        {stockNote && <div className="mt-1 text-[11px] font-bold text-[#2e7d4f]">{stockNote}</div>}
      </section>

      {/* 2 — JOB BUTTONS, once only */}
      <section className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-[#d8d4c9] bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
        <span className="text-base font-extrabold text-[#1c1e1c]">کام چنیں:</span>
        {JOBS.map((j) => (
          <button
            key={j.id}
            type="button"
            onClick={() => pickJob(j.id)}
            className={`rounded-[12px] border-[1.5px] px-4 py-2.5 text-sm font-extrabold ${
              job === j.id
                ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542] shadow'
                : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c] hover:bg-[#e9e6df]'
            }`}
          >
            {j.icon} {j.ur}
          </button>
        ))}
        <button
          type="button"
          onClick={() => applyJobPreset(job)}
          className="ms-auto rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-3 py-2 text-xs font-bold text-[#5c6058] hover:bg-[#f7f5f0]"
        >
          پہلے والا نمونہ لگائیں
        </button>
      </section>

      {/* Rooms — which room gets what job and which marble, with the diagram. */}
      <section className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-[#d8d4c9] bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
        <span className="text-base font-extrabold text-[#1c1e1c]">کمرے:</span>
        {rooms.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => activateRoom(r)}
            className={`rounded-[10px] border-[1.5px] px-3 py-2 text-xs font-bold ${
              r.id === activeRoomId
                ? 'border-[#1c1e1c] bg-[#1c1e1c] text-[#f5c542]'
                : 'border-[#d8d4c9] bg-[#f7f5f0] text-[#1c1e1c] hover:bg-[#e9e6df]'
            }`}
          >
            {r.name} · {JOBS.find((j) => j.id === r.job)?.ur} · {lotName(r.lotId)}
          </button>
        ))}
        <button
          type="button"
          onClick={addRoom}
          className="rounded-[10px] border-2 border-dashed border-[#b8860b] bg-transparent px-3 py-2 text-xs font-bold text-[#7a5a00] hover:bg-[#f6ead0]"
        >
          + کمرہ
        </button>
        <label className="ms-auto flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
          اس کمرے کا نام:
          <input
            type="text"
            value={activeRoom.name}
            onChange={(e) =>
              setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, name: e.target.value } : r)))
            }
            className="h-10 w-36 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-base font-semibold text-[#1c1e1c]"
          />
        </label>
      </section>

      {/* Attached drawings — AutoCAD / PDF / photo, one attach place only. */}
      <section className="rounded-[14px] border border-[#d8d4c9] bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-extrabold text-[#1c1e1c]">ڈرائنگ:</span>
          <button
            type="button"
            onClick={() => attachRef.current?.click()}
            className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-4 py-2 text-xs font-bold text-[#5f7a8a] hover:bg-[#f7f5f0]"
          >
            📎 ڈرائنگ لگائیں (AutoCAD / PDF / تصویر)
          </button>
          <input
            ref={attachRef}
            type="file"
            accept=".dwg,.dxf,.pdf,image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              onAttachFiles(e.target.files);
              e.target.value = '';
            }}
          />
          {attachments.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-3 py-1.5 text-xs font-bold text-[#1c1e1c]"
            >
              <button type="button" onClick={() => setPreviewAttId(a.id)} className="text-[#5f7a8a] hover:text-[#4a626e]">
                {a.kind === 'pdf' ? '📄' : a.kind === 'cad' ? '📐' : a.kind === 'image' ? '🖼️' : '📎'} {a.name} (
                {Math.round(a.size / 1024)} KB)
              </button>
              <button
                type="button"
                aria-label="ڈرائنگ ہٹائیں"
                onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                className="text-[#b3261e] hover:text-[#8f1d17]"
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={downloadDxf}
            className="ms-auto rounded-[12px] border-2 border-[#b8860b] bg-white px-4 py-2.5 text-sm font-extrabold text-[#7a5a00] hover:bg-[#f6ead0]"
          >
            ⬇ DXF ڈاؤن لوڈ کریں (AutoCAD)
          </button>
        </div>
        <div className="mt-1 text-[11px] text-[#5c6058]">
          PDF کو DWG میں بدلنا AutoCAD کا کام ہے — یہاں سے ڈایاگرام کی DXF فائل لے کر AutoCAD میں کھول سکتے ہیں۔
        </div>
        {(() => {
          const att = attachments.find((a) => a.id === previewAttId);
          if (!att) return null;
          return (
            <div className="mt-3 overflow-hidden rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white">
              <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-[#5c6058]">
                <span>منسلک ڈرائنگ — {att.name}</span>
                <button type="button" onClick={() => setPreviewAttId(null)} className="text-[#5c6058] hover:text-[#1c1e1c]">
                  بند کریں ×
                </button>
              </div>
              {att.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={att.url} alt={att.name} className="max-h-80 w-full object-contain" />
              ) : att.kind === 'pdf' ? (
                <iframe src={att.url} title={att.name} className="h-80 w-full bg-white" />
              ) : (
                <div className="p-3 text-xs text-[#5c6058]">
                  یہ فائل ({att.name}) براؤزر میں نہیں کھلتی — AutoCAD میں کھولیں، یا DXF ڈاؤن لوڈ کریں۔
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* 3 — BIG DIAGRAM + side slab strip (only slabs) */}
      <div className="flex flex-col gap-2 lg:flex-row">
        <section className="min-w-0 flex-1 rounded-[14px] border border-[#d8d4c9] bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
          {/* Diagram header — what we are making, counts, ONE toggle. */}
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-lg font-extrabold text-[#1c1e1c]">
              {jobUr} — {selectedLot.materialName}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-lg border border-[#d8d4c9] bg-[#f7f5f0] px-2 py-1 text-xs font-bold text-[#5c6058]">
                کٹی سلیب: <b className="text-base font-extrabold tabular-nums text-[#1c1e1c]">{slabsUsed}</b>
              </span>
              <span className="rounded-lg border border-[#d8d4c9] bg-[#f7f5f0] px-2 py-1 text-xs font-bold text-[#5c6058]">
                بچی سلیب: <b className="text-base font-extrabold tabular-nums text-[#1c1e1c]">{slabsLeft}</b>
              </span>
              <span className="rounded-lg border border-[#d8d4c9] bg-[#f7f5f0] px-2 py-1 text-xs font-bold text-[#5c6058]">
                پیس: <b className="text-base font-extrabold tabular-nums text-[#1c1e1c]">{job === 'flooring' ? roomParts.length : pieces.reduce((s, p) => s + p.qty, 0)}</b>
              </span>
            </span>
            {job !== 'flooring' && (
              <span className="ms-auto flex flex-wrap items-center gap-1.5">
                {bookmatch && (
                  <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => setBmStyle('diamond')}
                      className={`rounded-lg px-3 py-2 text-xs font-extrabold ${bmStyle === 'diamond' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
                    >
                      ◆ ڈائمنڈ
                    </button>
                    <button
                      type="button"
                      onClick={() => setBmStyle('butterfly')}
                      className={`rounded-lg px-3 py-2 text-xs font-extrabold ${bmStyle === 'butterfly' ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
                    >
                      🦋 تتلی
                    </button>
                  </span>
                )}
                <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setBookmatch(true)}
                    className={`rounded-lg px-4 py-2 text-sm font-extrabold ${bookmatch ? 'bg-[#1c1e1c] text-[#f5c542]' : 'text-[#1c1e1c]'}`}
                  >
                    🦋 بک میچ
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookmatch(false)}
                    className={`rounded-lg px-4 py-2 text-sm font-extrabold ${!bookmatch ? 'bg-[#5f7a8a] text-white' : 'text-[#1c1e1c]'}`}
                  >
                    🎲 رینڈم
                  </button>
                </span>
                <span className="inline-flex items-center rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-1">
                  <button
                    type="button"
                    aria-label="زوم آؤٹ"
                    onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                    className="rounded-lg px-3 py-2 text-sm font-extrabold text-[#1c1e1c] hover:bg-[#f7f5f0]"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="rounded-lg px-3 py-2 text-xs font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]"
                  >
                    {Math.round(zoom * 100)}٪
                  </button>
                  <button
                    type="button"
                    aria-label="زوم ان"
                    onClick={() => setZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))}
                    className="rounded-lg px-3 py-2 text-sm font-extrabold text-[#1c1e1c] hover:bg-[#f7f5f0]"
                  >
                    +
                  </button>
                </span>
              </span>
            )}
          </div>

          {job === 'flooring' ? (
            <RoomFloorBookmatchPlanner
              key={selectedLot.id}
              cadLang="ur"
              slabImageUrl={selectedLot.imageUrl ?? '/images/ziarat_white_slab.png'}
              slabMaterialName={selectedLot.materialName}
              slabLotId={selectedLot.lotId}
              slabWidthIn={selectedLot.widthIn}
              slabLengthIn={selectedLot.lengthIn}
              slabQuantity={selectedLot.quantity}
              slabRatePerSqFt={selectedLot.ratePerSqFt}
              bladeKerfIn={kerfIn}
              edgeTrimIn={edgeTrimIn}
              onUpdateKerfAndEdgeTrim={(kerf, edgeTrim) => {
                setKerfIn(kerf);
                setEdgeTrimIn(edgeTrim);
              }}
              onSaveCurrentSlabToStock={() => {
                // The active slab IS a lot in the single list — write any
                // planner edits back into it; nothing new is created.
                setLots((prev) => prev.map((l) => (l.id === selectedLot.id ? selectedLot : l)));
                setStockNote('موجودہ سلیب اسٹاک میں محفوظ ہے۔');
              }}
              onLoadSavedStockLot={(id) => selectLot(id)}
              onLoadSavedStockInSlabCutter={(id) => selectLot(id)}
              onAdjustSavedStockQty={(id, delta) =>
                setLots((prev) =>
                  prev.map((l) => (l.id === id ? { ...l, quantity: Math.max(0, l.quantity + delta) } : l)),
                )
              }
              onDeleteSavedStockLot={(id) => {
                if (!window.confirm('یہ اسٹاک ہٹا دیں؟')) return;
                setLots((prev) => prev.filter((l) => l.id !== id));
              }}
              onBulkUploadSlabPhotos={() => {
                // No second upload place: bulk photos go through the same
                // single add-stock form.
                setShowAddStock(true);
                addPhotoRef.current?.click();
              }}
              onTriggerSlabPhotoUpload={() => {
                // Photo belongs to the stock block — replace this lot's photo.
                setReplaceTargetLotId(selectedLot.id);
                replacePhotoRef.current?.click();
              }}
              onSelectPresetSlabTexture={() => {
                // Preset textures are not used in the simple screen.
              }}
              onApplyRoomPartsToCutter={(parts) => setRoomParts(parts)}
              onGenerateExcelBill={() => billRef.current?.scrollIntoView({ behavior: 'smooth' })}
              onUpdateSlabConfig={(patch) =>
                setLots((prev) =>
                  prev.map((l) =>
                    l.id === selectedLot.id
                      ? {
                          ...l,
                          materialName: patch.materialName ?? l.materialName,
                          lotId: patch.lotId ?? l.lotId,
                          widthIn: patch.width ?? l.widthIn,
                          lengthIn: patch.length ?? l.lengthIn,
                          quantity: patch.quantity ?? l.quantity,
                          ratePerSqFt: patch.ratePerSqFt ?? l.ratePerSqFt,
                        }
                      : l,
                  ),
                )
              }
              onAddBorderSlabToStock={(lot) =>
                setLots((prev) => [
                  ...prev,
                  {
                    id: uid('lot'),
                    materialName: lot.materialName,
                    lotId: `LOT-${Math.floor(100 + Math.random() * 900)}`,
                    widthIn: lot.width,
                    lengthIn: lot.length,
                    quantity: lot.quantity,
                    ratePerSqFt: lot.ratePerSqFt,
                    imageUrl: lot.slabImageUrl || null,
                  },
                ])
              }
              onSaveWasteOffcutsToOptimizer={(wasteItems) =>
                setLots((prev) => [
                  ...prev,
                  ...wasteItems.map((w) => ({
                    id: uid('lot'),
                    materialName: `${w.materialName} (بچا ہوا پیس)`,
                    lotId: `OFFCUT-${Math.floor(100 + Math.random() * 900)}`,
                    widthIn: w.width,
                    lengthIn: w.length,
                    quantity: w.quantity,
                    ratePerSqFt: w.ratePerSqFt,
                    imageUrl: w.slabImageUrl || null,
                  })),
                ])
              }
              savedStockLots={lots.map((l) => ({
                id: l.id,
                category: 'full_slab_lot' as const,
                materialName: l.materialName,
                lotId: l.lotId,
                width: l.widthIn,
                length: l.lengthIn,
                quantity: l.quantity,
                ratePerSqFt: l.ratePerSqFt,
                slabImageUrl: l.imageUrl ?? '',
                notes: '',
              }))}
            />
          ) : (
            <div className="space-y-2 overflow-x-auto">
              <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top right' }}>
              {packed && packed.slabs.length === 0 && (
                <div className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] p-4 text-sm text-[#5c6058]">
                  ابھی کوئی پیس نہیں ہے — نیچے سے پیس شامل کریں، ڈایاگرام یہیں بنے گا۔
                </div>
              )}
              {packed &&
                packed.slabs.map((slab, si) => (
                  <div key={si} className="mb-3 rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] p-3">
                    <div className="mb-1 text-sm font-bold text-[#5f7a8a]">
                      سلیب {si + 1} — {selectedLot.materialName} ({selectedLot.widthIn}&quot;×{selectedLot.lengthIn}&quot;)
                    </div>
                    <svg
                      viewBox={`0 0 ${selectedLot.widthIn} ${selectedLot.lengthIn}`}
                      className="w-full rounded-[12px] border-[1.5px] border-[#c9c4b8] bg-[#f7f5f0]"
                      style={{ maxHeight: 320 }}
                      role="img"
                      aria-label={`سلیب ${si + 1} کٹنگ ڈایاگرام`}
                    >
                      <rect x={0} y={0} width={selectedLot.widthIn} height={selectedLot.lengthIn} fill="#fdfcf9" />
                      {slab.rects.map((pl, pi) => {
                        // Both halves of one bookmatch pair share one colour.
                        const color =
                          pl.pairId > 0
                            ? PIECE_COLORS[pl.pairId % PIECE_COLORS.length]
                            : PIECE_COLORS[pi % PIECE_COLORS.length];
                        return (
                          <g key={pi}>
                            <rect
                              x={pl.xIn}
                              y={pl.yIn}
                              width={pl.wIn}
                              height={pl.lIn}
                              fill={color}
                              fillOpacity={0.75}
                              stroke={pl.pairId > 0 ? '#f5c542' : '#ffffff'}
                              strokeWidth={pl.pairId > 0 ? 1.2 : 0.6}
                            />
                            <text
                              x={pl.xIn + pl.wIn / 2}
                              y={pl.yIn + pl.lIn / 2}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill="#ffffff"
                              fontSize={Math.max(3, Math.min(6, pl.wIn / 5))}
                              fontWeight="bold"
                            >
                              {pl.piece.label} {Math.round(pl.lIn)}×{Math.round(pl.wIn)}
                              {bookmatch && pl.pairId > 0 ? ' · بک میچ' : ''}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                ))}
              </div>
              {packed && packed.unplaced.length > 0 && (
                <div className="rounded-[12px] border border-[#b3261e]/50 bg-[#fbe9e7] p-3 text-xs font-bold text-[#b3261e]">
                  {packed.unplaced.length} پیس اس سلیب میں نہیں آئے — اور سلیب چاہیے۔
                </div>
              )}
            </div>
          )}

          {/* Simple calculator — below the diagram, one piece at a time. */}
          {job !== 'flooring' && (
            <div className="mt-3 space-y-3 rounded-[12px] border-[1.5px] border-[#2e7d4f]/40 bg-[#f7f5f0] p-3">
              <div className="text-base font-extrabold text-[#1c1e1c]">پیس شامل کریں — ایک وقت میں ایک پیس</div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  لمبائی (انچ):
                  <input
                    type="number"
                    min={1}
                    value={pieceLen}
                    onChange={(e) => setPieceLen(Number(e.target.value) || 1)}
                    className="h-11 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  چوڑائی (انچ):
                  <input
                    type="number"
                    min={1}
                    value={pieceWid}
                    onChange={(e) => setPieceWid(Number(e.target.value) || 1)}
                    className="h-11 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  تعداد:
                  <input
                    type="number"
                    min={1}
                    value={pieceQty}
                    onChange={(e) => setPieceQty(Math.max(1, Number(e.target.value) || 1))}
                    className="h-11 w-14 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-1 text-center text-base font-semibold text-[#1c1e1c]"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
                  نام:
                  <input
                    type="text"
                    value={pieceName}
                    onChange={(e) => setPieceName(e.target.value)}
                    placeholder="مثلاً سٹیپ"
                    className="h-11 w-28 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-white px-2 text-base font-semibold text-[#1c1e1c]"
                  />
                </label>
                <button
                  type="button"
                  onClick={addPiece}
                  className="rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]"
                >
                  + پیس شامل کریں
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {pieces.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[#d8d4c9] bg-white px-3 py-1.5 text-xs font-bold text-[#1c1e1c]"
                  >
                    {p.label} {p.lengthIn}×{p.widthIn} ×{p.qty}
                    <button
                      type="button"
                      aria-label="پیس ہٹائیں"
                      onClick={() => setPieces((prev) => prev.filter((x) => x.id !== p.id))}
                      className="text-[#b3261e] hover:text-[#8f1d17]"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 4 — SIDE STRIP: only slabs, nothing else */}
        <aside className="w-full shrink-0 rounded-[14px] border border-[#d8d4c9] bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)] lg:w-48">
          <div className="mb-2 text-base font-extrabold text-[#1c1e1c]">سلیبیں — {selectedLot.materialName}</div>
          {isNoMarble && (
            <div className="rounded-[12px] border-2 border-dashed border-[#c9c4b8] bg-[#f7f5f0] p-3 text-xs font-bold text-[#5c6058]">
              کوئی سلیب نہیں — صرف ڈایاگرام / بل بنے گا، ماربل کی قیمت صفر ہے۔
            </div>
          )}
          <div className="flex flex-row flex-wrap gap-2 lg:flex-col">
            {Array.from({ length: Math.min(selectedLot.quantity, 12) }).map((_, i) => (
              <div key={i} className="w-20 overflow-hidden rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] lg:w-full">
                <span className="block h-12 w-full overflow-hidden bg-[#e9e6df]">
                  {selectedLot.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={selectedLot.imageUrl} alt={`سلیب ${i + 1}`} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-xl">🪨</span>
                  )}
                </span>
                <span className="block px-1 py-0.5 text-center text-[10px] font-bold">
                  سلیب {i + 1} · {selectedLot.widthIn}×{selectedLot.lengthIn}
                </span>
              </div>
            ))}
          </div>
          {selectedLot.quantity > 12 && (
            <div className="mt-1 text-[11px] text-[#5c6058]">اور {selectedLot.quantity - 12} سلیب</div>
          )}
          {!isNoMarble && (
            <button
              type="button"
              onClick={() => {
                setReplaceTargetLotId(selectedLot.id);
                replacePhotoRef.current?.click();
              }}
              className="mt-3 w-full rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-3 py-2 text-xs font-bold text-[#5f7a8a] hover:bg-[#f7f5f0]"
            >
              📷 اس سلیب کی تصویر بدلیں
            </button>
          )}
          <input
            ref={replacePhotoRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f && replaceTargetLotId) {
                const url = await fileToDataUrl(f);
                setLots((prev) => prev.map((l) => (l.id === replaceTargetLotId ? { ...l, imageUrl: url } : l)));
              }
              e.target.value = '';
            }}
          />
        </aside>
      </div>

      {/* 5 — BILL, simple, shareable by customer name */}
      <section ref={billRef} className="rounded-[14px] border-2 border-[#2e7d4f]/60 bg-white p-4 shadow-[0_1px_3px_rgba(28,30,28,0.10)]">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-lg font-extrabold text-[#1c1e1c]">بل</span>
          <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
            گاہک کا نام:
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="مثلاً حاجی محمد طارق"
              className="h-11 w-44 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-2 text-base font-semibold text-[#1c1e1c]"
            />
          </label>
          <label className="flex items-center gap-1 text-[11px] font-bold text-[#5c6058]">
            کٹنگ ریٹ (روپے/فٹ):
            <input
              type="number"
              min={0}
              value={rftRate}
              onChange={(e) => setRftRate(Math.max(0, Number(e.target.value) || 0))}
              className="h-11 w-16 rounded-[10px] border-[1.5px] border-[#d8d4c9] bg-[#f7f5f0] px-1 text-center text-base font-semibold text-[#1c1e1c]"
            />
          </label>
        </div>
        <div className="space-y-1 text-xs">
          <div className="flex justify-between border-b border-[#d8d4c9] pb-2">
            <span className="text-[#5c6058]">
              مٹیریل — {isNoMarble ? 'ماربل نہیں (صرف ڈایاگرام / کٹنگ)' : `${slabsUsed} سلیب × ${Math.round(slabAreaSqFt)} فٹ × ${selectedLot.ratePerSqFt} روپے`}
            </span>
            <span className="font-bold">{materialCost.toLocaleString()} روپے</span>
          </div>
          <div className="flex justify-between border-b border-[#d8d4c9] pb-2">
            <span className="text-[#5c6058]">
              کٹنگ — {Math.round(cutRft)} فٹ × {rftRate} روپے
            </span>
            <span className="font-bold">{cuttingCost.toLocaleString()} روپے</span>
          </div>
          <div className="flex justify-between text-lg font-extrabold text-[#7a5a00]">
            <span>کل</span>
            <span>{grandTotal.toLocaleString()} روپے</span>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={sendToOrder}
            className="rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]"
          >
            بل آرڈر میں بھیجیں
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(billText)}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-[12px] bg-[#2e7d4f] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#276b43]"
          >
            واٹس ایپ پر بھیجیں
          </a>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(billText);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                setCopied(false);
              }
            }}
            className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white px-4 py-2.5 text-sm font-bold text-[#1c1e1c] hover:bg-[#f7f5f0]"
          >
            {copied ? '✓ کاپی ہو گیا' : 'بل کاپی کریں'}
          </button>
        </div>
      </section>
    </div>
  );
}

export default CuttingOptimizerSimple;
