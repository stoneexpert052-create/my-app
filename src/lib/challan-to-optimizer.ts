'use client';

// ---------------------------------------------------------------------------
// Challan -> Cutting Optimizer handoff (Sir, 2026-12-06).
// When Sir opens a Delivery Challan or a Production Challan of an order and
// taps "Open in Cutting Optimizer", the challan's pieces / sizes are carried
// into the cutting optimizer (Manual Orders hub) so the cutting diagram shows
// how the marble for THAT order is to be cut, fitted into the available
// blocks / slabs. The handoff travels through one localStorage key — no
// price, rate, formula or Firestore change is involved anywhere here.
// ---------------------------------------------------------------------------

import type { Requirement } from '@/lib/types';

export type ChallanJob = 'stairs' | 'kitchen' | 'window_sill' | 'flooring' | 'vanity';

export interface ChallanPiece {
  id: string;
  label: string;
  /** Length in inches (long side). */
  lengthIn: number;
  /** Width in inches (short side). */
  widthIn: number;
  qty: number;
  /** True when this piece must be cut book-matched. */
  bookMatch?: boolean;
}

export interface ChallanLoad {
  orderId: string;
  customerName: string;
  /** Which challan the load came from. */
  source: 'delivery' | 'production' | 'quotation';
  materialName: string;
  job: ChallanJob;
  pieces: ChallanPiece[];
  /** Flooring only: first room size in feet (the optimizer draws the tiles). */
  roomLenFt?: number;
  roomWidFt?: number;
  /** Book-match on by default — Sir chooses book-match / random in the optimizer. */
  bookMatch: boolean;
}

export const CHALLAN_LOAD_KEY = 'stone_expert_challan_to_optimizer';

/** Stair / sill rows store inches in "sutar" form: "42.4" = 42 in + 4 sutar. */
function parseSutarValue(value: unknown): number {
  const str = String(value ?? '');
  if (!str) return 0;
  if (str.includes('.')) {
    const parts = str.split('.');
    const inches = parseInt(parts[0], 10) || 0;
    const sutar = parseInt(parts[1], 10) || 0;
    return sutar > 0 ? inches + sutar / 8 : inches;
  }
  return parseFloat(str) || 0;
}

/** Plain decimal inches (kitchen / vanity pieces). */
function parseInches(value: unknown): number {
  return Math.max(0, parseFloat(String(value ?? '')) || 0);
}

function num(value: unknown): number {
  const n = parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function pushPiece(
  pieces: ChallanPiece[],
  id: string,
  label: string,
  lengthIn: number,
  widthIn: number,
  qty: number,
  bookMatch?: boolean,
) {
  const l = Math.round(lengthIn * 100) / 100;
  const w = Math.round(widthIn * 100) / 100;
  if (l <= 0 || w <= 0 || qty <= 0) return;
  pieces.push({ id, label, lengthIn: Math.max(l, w), widthIn: Math.min(l, w), qty, bookMatch });
}

/**
 * Turn an order's requirements (as shown on a challan) into a cutting load.
 * Returns null when nothing usable can be cut from the requirements.
 */
export function requirementsToChallanLoad(
  requirements: Requirement[] | undefined | null,
  opts: { orderId: string; customerName: string; source: ChallanLoad['source'] },
): ChallanLoad | null {
  const reqs = (requirements || []).filter((r) => r && r.type !== 'fixing_material');
  if (reqs.length === 0) return null;

  const pieces: ChallanPiece[] = [];
  let job: ChallanJob | null = null;
  let materialName = '';
  let roomLenFt: number | undefined;
  let roomWidFt: number | undefined;

  for (const req of reqs) {
    const details: any = req.details || {};
    const marbleName = req.marble?.name || 'Marble';
    if (!materialName) materialName = marbleName;
    const label = (base: string) => `${req.name ? `${req.name} — ` : ''}${base} (${marbleName})`;

    if (req.type === 'stairs' && Array.isArray(details.dimensionRows)) {
      if (!job) job = 'stairs';
      details.dimensionRows.forEach((row: any, ri: number) => {
        const len = parseSutarValue(row.length);
        const wid = parseSutarValue(row.width);
        const qty = num(row.quantity);
        pushPiece(pieces, `stairs-tread-${req.id}-${row.id ?? ri}`, label('سیڑھی — ٹریڈ'), len, wid, qty, true);
        if (row.riser) {
          pushPiece(
            pieces,
            `stairs-riser-${req.id}-${row.id ?? ri}`,
            label('سیڑھی — رائزر'),
            parseSutarValue(row.riser.length),
            parseSutarValue(row.riser.width),
            num(row.riser.quantity),
          );
          if (row.riser.hasSkirting && row.riser.skirtingLength) {
            pushPiece(
              pieces,
              `stairs-skirt-${req.id}-${row.id ?? ri}`,
              label('سیڑھی — اسکرٹنگ'),
              parseSutarValue(row.riser.skirtingLength),
              6,
              qty,
            );
          }
        }
      });
      if (Array.isArray(details.winders)) {
        details.winders.forEach((w: any, wi: number) => {
          pushPiece(
            pieces,
            `stairs-winder-${req.id}-${w.id ?? wi}`,
            label(w.isMainLanding ? 'سیڑھی — چوکی / لینڈنگ' : 'سیڑھی — ونڈر چوکی'),
            parseSutarValue(w.length),
            parseSutarValue(w.width),
            1,
            true,
          );
        });
      }
    } else if (req.type === 'window-sill' && Array.isArray(details.windowSillRows)) {
      if (!job) job = 'window_sill';
      details.windowSillRows.forEach((row: any, ri: number) => {
        pushPiece(
          pieces,
          `sill-${req.id}-${row.id ?? ri}`,
          label('ونڈو سِل'),
          parseSutarValue(row.length),
          parseSutarValue(row.width),
          num(row.quantity),
        );
      });
    } else if (req.type === 'kitchen' && details.layout) {
      if (!job) job = 'kitchen';
      const kitchenPieces: Array<[string, any]> = [
        ['کچن ٹاپ', details.topPiece],
        ['کچن — بایاں پیس', details.leftPiece],
        ['کچن — دایاں پیس', details.rightPiece],
      ];
      kitchenPieces.forEach(([name, p], i) => {
        if (p) pushPiece(pieces, `kitchen-${req.id}-${i}`, label(name), parseInches(p.length), parseInches(p.width), 1, true);
      });
      (details.islands || []).forEach((isl: any, i: number) => {
        pushPiece(pieces, `kitchen-island-${req.id}-${i}`, label('کچن — آئی لینڈ'), parseInches(isl.length), parseInches(isl.width), 1, true);
      });
    } else if (req.type === 'vanity' && Array.isArray(details.vanities)) {
      if (!job) job = 'vanity';
      details.vanities.forEach((v: any, vi: number) => {
        pushPiece(pieces, `vanity-${req.id}-${vi}`, label(`وینٹی — ${v.name || 'ٹاپ'}`), parseInches(v.length), parseInches(v.width), 1, true);
        const bsH = parseInches(v.backsplash?.height);
        if (bsH > 0 && (v.backsplash?.back || v.backsplash?.left || v.backsplash?.right)) {
          pushPiece(pieces, `vanity-bs-${req.id}-${vi}`, label(`وینٹی — بیک اسپلش (${v.name || ''})`), parseInches(v.length), bsH, 1);
        }
      });
    } else if ((req.type === 'floor' || req.type === 'simple') && Array.isArray(details.rooms) && details.rooms.length > 0) {
      if (!job) job = 'flooring';
      if (roomLenFt === undefined) {
        const room = details.rooms[0];
        const l = parseFloat(String(room.length)) || 0;
        const w = parseFloat(String(room.width)) || 0;
        if (l > 0 && w > 0) {
          roomLenFt = l;
          roomWidFt = w;
        }
      }
    }
  }

  if (!job) return null;
  if (job !== 'flooring' && pieces.length === 0) return null;
  if (job === 'flooring' && roomLenFt === undefined) return null;

  return {
    orderId: opts.orderId,
    customerName: opts.customerName,
    source: opts.source,
    materialName: materialName || 'Marble',
    job,
    pieces,
    roomLenFt,
    roomWidFt,
    bookMatch: true,
  };
}

export function saveChallanLoad(load: ChallanLoad): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(CHALLAN_LOAD_KEY, JSON.stringify(load));
    }
  } catch {
    // localStorage unavailable — the optimizer simply opens empty.
  }
}

export function readChallanLoad(): ChallanLoad | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(CHALLAN_LOAD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChallanLoad;
    if (!parsed || !parsed.job || !Array.isArray(parsed.pieces)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearChallanLoad(): void {
  try {
    if (typeof window !== 'undefined') localStorage.removeItem(CHALLAN_LOAD_KEY);
  } catch {
    // ignore
  }
}
