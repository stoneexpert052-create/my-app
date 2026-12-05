'use client';

import React, { useMemo } from 'react';
import type { StairSegment, StairUnit } from './stair-layout';

// Sir's spec (2026-12-05, voice call): the latak detail — whether a rope
// light is to be fitted ahead of the latak, or only the nose comes out —
// nose of half inch (آدھی انچ) or three-quarter inch (پونے انچ). One choice
// per stairs job; it is shown in the stairs setup, stated in the production
// challan, and drawn on the live 2D front view.
export type LatakDetail = 'rope-light' | 'nose-half' | 'nose-three-quarter';

export const LATAK_DETAIL_OPTIONS: Array<{
  id: LatakDetail;
  ur: string;
  en: string;
  hintUr: string;
}> = [
  { id: 'rope-light', ur: '💡 روپ لائٹ', en: 'Rope Light', hintUr: 'روپ لائٹ لٹک کے آگے لگے گی' },
  { id: 'nose-half', ur: 'نوز آدھی انچ', en: 'Nose ½″', hintUr: 'صرف نوز نکلے گی — آدھی انچ' },
  { id: 'nose-three-quarter', ur: 'نوز پونے انچ', en: 'Nose ¾″', hintUr: 'صرف نوز نکلے گی — پونے انچ' },
];

export function latakDetailLabel(detail: string | undefined, isUr: boolean): string {
  if (detail === 'rope-light')
    return isUr ? '💡 روپ لائٹ آگے لگے گی' : 'Rope light ahead of latak';
  if (detail === 'nose-half')
    return isUr ? 'نوز آدھی انچ نکلے گی' : 'Nose out ½″';
  if (detail === 'nose-three-quarter')
    return isUr ? 'نوز پونے انچ نکلے گی' : 'Nose out ¾″';
  return isUr ? 'درج نہیں (دفتر سے پوچھیں)' : 'Not recorded (ask office)';
}

function toInches(valStr: string | undefined, unit: StairUnit): number {
  const n = parseFloat(valStr || '');
  if (isNaN(n) || n <= 0) return 0;
  if (unit === 'feet') return n * 12;
  if (unit === 'cm') return n / 2.54;
  if (unit === 'mm') return n / 25.4;
  return n;
}

function fmtIn(inches: number, unit: StairUnit): string {
  let v = inches;
  if (unit === 'feet') v = inches / 12;
  else if (unit === 'cm') v = inches * 2.54;
  else if (unit === 'mm') v = inches * 25.4;
  const clean = Number(v.toFixed(1)).toString();
  if (unit === 'inches') return `${clean}"`;
  if (unit === 'feet') return `${clean}'`;
  return `${clean} ${unit}`;
}

type Band = {
  segId: number;
  kind: 'step' | 'winder';
  stepNo: number;
  widthIn: number;
  heightIn: number;
  label: string;
  sub: string;
  hasLatak: boolean;
};

interface StairFrontViewProps {
  segments: StairSegment[];
  activeSegmentId?: number | null;
  onSelectSegment?: (segmentId: number) => void;
  unit?: StairUnit;
  zoom?: number;
  isUr?: boolean;
  latakDetail?: LatakDetail | string;
  designMode?: 'bookmatch' | 'random' | string;
}

// Live 2D FRONT elevation of the stairs being built — the front look of the
// steps, drawn alongside the side look. It rebuilds on every keystroke
// because it reads the same live `segments` state as the plan/side views:
// each flight is a stack of riser bands (one per step), each winder is a
// hatched block with its riser, and the latak nose (or rope light) is drawn
// on every band that has a front latak. Click a band to select its segment.
export const StairFrontView: React.FC<StairFrontViewProps> = ({
  segments,
  activeSegmentId,
  onSelectSegment,
  unit = 'inches',
  zoom = 1,
  isUr = true,
  latakDetail,
  designMode,
}) => {
  const bands = useMemo<Band[]>(() => {
    const out: Band[] = [];
    let stepNo = 0;
    segments.forEach((seg) => {
      if (seg.kind === 'steps') {
        const w = toInches(seg.length, unit);
        const h = toInches(seg.riser.height, unit) || 7;
        const qty = Math.max(0, parseInt(seg.quantity || '0', 10) || 0);
        for (let j = 0; j < qty; j += 1) {
          stepNo += 1;
          out.push({
            segId: seg.id,
            kind: 'step',
            stepNo,
            widthIn: w,
            heightIn: h,
            label: `${stepNo}`,
            sub: '',
            hasLatak: Boolean(seg.latak.front),
          });
        }
      } else {
        const w = toInches(seg.width, unit);
        const h = toInches(seg.riser.height, unit) || 7;
        const winderLabel =
          seg.winderType === '2-step'
            ? isUr
              ? 'وینٹر 2 سموسے'
              : 'Winder 2 samosa'
            : seg.winderType === '3-step'
              ? isUr
                ? 'وینٹر 3 سموسے'
                : 'Winder 3 samosa'
              : isUr
                ? 'چوکی'
                : 'Landing';
        out.push({
          segId: seg.id,
          kind: 'winder',
          stepNo: 0,
          widthIn: w,
          heightIn: h,
          label: winderLabel,
          sub: isUr ? 'رائزر ساتھ ہے' : 'riser included',
          hasLatak: Boolean(seg.latak.front),
        });
      }
    });
    return out;
  }, [segments, unit, isUr]);

  const totalRise = bands.reduce((a, b) => a + b.heightIn, 0);
  const maxW = bands.reduce((a, b) => Math.max(a, b.widthIn), 0);
  const totalSteps = bands.filter((b) => b.kind === 'step').length;

  const vbW = 700 / zoom;
  const vbH = 460 / zoom;

  if (bands.length === 0 || totalRise <= 0 || maxW <= 0) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <p className="text-xs font-bold text-slate-400">
          {isUr ? 'سائز لکھیں — ڈرائنگ یہیں بنے گی' : 'Enter sizes — drawing builds here'}
        </p>
      </div>
    );
  }

  const scale = Math.min(600 / maxW, 340 / totalRise);
  const baseY = 415;
  const cx = 350;
  const noseText =
    latakDetail === 'rope-light'
      ? isUr
        ? '💡 روپ لائٹ'
        : 'Rope light'
      : latakDetail === 'nose-three-quarter'
        ? isUr
          ? 'نوز ¾″'
          : 'Nose ¾″'
        : isUr
          ? 'نوز ½″'
          : 'Nose ½″';

  let cursorY = baseY;
  const drawn: React.ReactNode[] = [];
  bands.forEach((b, bi) => {
    const w = b.widthIn * scale;
    const h = b.heightIn * scale;
    const x = cx - w / 2;
    const y = cursorY - h;
    const active = b.segId === activeSegmentId;
    const isRope = latakDetail === 'rope-light' && b.hasLatak;
    drawn.push(
      <g
        key={`band-${bi}`}
        onClick={() => onSelectSegment?.(b.segId)}
        style={{ cursor: onSelectSegment ? 'pointer' : 'default' }}
      >
        <title>{b.kind === 'step' ? `${isUr ? 'سٹیپ' : 'Step'} ${b.stepNo}` : b.label}</title>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          fill={b.kind === 'winder' ? '#e5e7eb' : '#ffffff'}
          stroke={active ? '#f59e0b' : '#000000'}
          strokeWidth={active ? 2.5 : 1.2}
        />
        {b.kind === 'winder' && (
          <>
            <line x1={x} y1={y + h} x2={x + w} y2={y} stroke="#64748b" strokeWidth="1" />
            <line x1={x} y1={y + h / 2} x2={x + w / 2} y2={y} stroke="#94a3b8" strokeWidth="0.8" />
            <line x1={x + w / 2} y1={y + h} x2={x + w} y2={y + h / 2} stroke="#94a3b8" strokeWidth="0.8" />
          </>
        )}
        {/* Latak nose: amber lip on the top edge of every band with a front
            latak. Rope light: a glowing yellow strip under the lip. */}
        {b.hasLatak && (
          <>
            <rect x={x} y={y} width={w} height={4} fill="#f59e0b" />
            {isRope && <rect x={x} y={y + 4} width={w} height={3} fill="#fde047" />}
          </>
        )}
        {b.kind === 'step' ? (
          <text
            x={cx}
            y={y + h / 2 + 4}
            textAnchor="middle"
            fontSize="11"
            fontWeight="bold"
            fill="#0f172a"
          >
            {b.stepNo}
          </text>
        ) : (
          <>
            <text
              x={cx}
              y={y + h / 2 - 1}
              textAnchor="middle"
              fontSize="11"
              fontWeight="bold"
              fill="#0f172a"
            >
              {b.label}
            </text>
            <text x={cx} y={y + h / 2 + 12} textAnchor="middle" fontSize="9" fill="#475569">
              {b.sub}
            </text>
          </>
        )}
      </g>
    );
    cursorY -= h;
  });

  const xLeft = cx - (maxW * scale) / 2;
  const xRight = cx + (maxW * scale) / 2;
  const dimX = xRight + 28;

  return (
    <div className="w-full h-full flex flex-col">
      <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1 text-[10px] font-bold text-slate-600">
        <span className="bg-slate-900 text-white rounded px-1.5 py-0.5">
          {isUr ? 'فرنٹ ویو' : 'Front View'}
        </span>
        <span className="bg-amber-100 text-amber-800 rounded px-1.5 py-0.5">
          {designMode === 'random' ? (isUr ? '🎲 رینڈم' : '🎲 Random') : isUr ? '🦋 بک میچ' : '🦋 Book-match'}
        </span>
        <span className="bg-blue-50 text-blue-800 rounded px-1.5 py-0.5">
          {isUr ? `لٹک: ${noseText}` : `Latak: ${noseText}`}
        </span>
        <span className="text-slate-500">
          {totalSteps} {isUr ? 'سٹیپ' : 'steps'} · {fmtIn(totalRise, unit)} {isUr ? 'اونچائی' : 'high'}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="w-full h-auto"
        role="img"
        aria-label={isUr ? 'سیڑھی کا فرنٹ ویو' : 'Stairs front view'}
      >
        {/* Floor line */}
        <line x1={xLeft - 24} y1={baseY} x2={xRight + 24} y2={baseY} stroke="#000" strokeWidth="1.5" />
        {drawn}
        {/* Total height dimension, right side */}
        <line x1={dimX} y1={baseY} x2={dimX} y2={baseY - totalRise * scale} stroke="#000" strokeWidth="1" />
        <line x1={dimX - 5} y1={baseY} x2={dimX + 5} y2={baseY} stroke="#000" strokeWidth="1" />
        <line x1={dimX - 5} y1={baseY - totalRise * scale} x2={dimX + 5} y2={baseY - totalRise * scale} stroke="#000" strokeWidth="1" />
        <text
          x={dimX + 8}
          y={baseY - (totalRise * scale) / 2}
          fontSize="11"
          fontWeight="bold"
          fill="#000"
          transform={`rotate(-90 ${dimX + 8} ${baseY - (totalRise * scale) / 2})`}
          textAnchor="middle"
        >
          {fmtIn(totalRise, unit)}
        </text>
        {/* Width dimension, bottom */}
        <line x1={xLeft} y1={baseY + 16} x2={xRight} y2={baseY + 16} stroke="#000" strokeWidth="1" />
        <line x1={xLeft} y1={baseY + 11} x2={xLeft} y2={baseY + 21} stroke="#000" strokeWidth="1" />
        <line x1={xRight} y1={baseY + 11} x2={xRight} y2={baseY + 21} stroke="#000" strokeWidth="1" />
        <text x={cx} y={baseY + 32} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#000">
          {fmtIn(maxW, unit)}
        </text>
        <text x={cx} y={baseY + 46} textAnchor="middle" fontSize="9" fill="#64748b">
          {isUr
            ? 'ہر بینڈ ایک سٹیپ — نمبر پر کلک کریں، وہ سٹیپ کھل جائے گا'
            : 'Each band is one step — click a band to select that step'}
        </text>
      </svg>
    </div>
  );
};
