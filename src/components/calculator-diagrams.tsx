'use client';

import React from 'react';

/**
 * Live diagrams that LOOK like the thing being calculated, so an ordinary
 * person sees at a glance what the calculator is for. All of them are pure
 * pictures driven by the sizes the user types — no prices, no totals, no
 * calculation logic lives here.
 */

type Unit = 'inches' | 'feet' | 'cm' | 'mm';

const unitSymbol = (u: Unit) =>
  u === 'inches' ? '"' : u === 'feet' ? "'" : ` ${u}`;

const toInches = (v: string, u: Unit): number => {
  const n = parseFloat(v) || 0;
  if (u === 'feet') return n * 12;
  if (u === 'cm') return n / 2.54;
  if (u === 'mm') return n / 25.4;
  return n;
};

/* ------------------------------------------------------------------ */
/* Floor — a room (or rooms) with tiles laid out, a door opening,     */
/* and the size written on each room. Sizes are in feet.               */
/* ------------------------------------------------------------------ */

export function FloorRoomDiagram({
  rooms,
  className,
}: {
  rooms: Array<{ length: string; width: string }>;
  className?: string;
}) {
  const parsed = rooms
    .map((r) => ({ l: parseFloat(r.length) || 0, w: parseFloat(r.width) || 0 }))
    .filter((r) => r.l > 0 && r.w > 0);
  if (parsed.length === 0) return null;

  const gap = 2; // feet between rooms
  const pad = 2.5;
  const tile = 2; // 2 ft grid = 24" tile
  const totalW =
    parsed.reduce((a, r) => a + r.l, 0) + gap * (parsed.length - 1);
  const maxH = Math.max(...parsed.map((r) => r.w));
  const vbW = totalW + pad * 2;
  const vbH = maxH + pad * 2;

  let x = pad;
  return (
    <div className={className}>
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="w-full h-auto"
        role="img"
        aria-label="Floor plan — room with tiles laid out"
      >
        {parsed.map((room, i) => {
          const rx = x;
          x += room.l + gap;
          const fs = Math.min(1.6, room.l / 7);
          const gridV: number[] = [];
          for (let gx = tile; gx < room.l; gx += tile) gridV.push(gx);
          const gridH: number[] = [];
          for (let gy = tile; gy < room.w; gy += tile) gridH.push(gy);
          // Door opening in the bottom wall, with the open door leaf.
          const doorW = Math.min(3, room.l * 0.4);
          const hx = rx + (room.l - doorW) / 2;
          const by = pad + room.w;
          return (
            <g key={i}>
              {/* Tile grid */}
              {gridV.map((gx) => (
                <line
                  key={`v${gx}`}
                  x1={rx + gx}
                  y1={pad}
                  x2={rx + gx}
                  y2={by}
                  stroke="#cbd5e1"
                  strokeWidth={0.07}
                />
              ))}
              {gridH.map((gy) => (
                <line
                  key={`h${gy}`}
                  x1={rx}
                  y1={pad + gy}
                  x2={rx + room.l}
                  y2={pad + gy}
                  stroke="#cbd5e1"
                  strokeWidth={0.07}
                />
              ))}
              {/* Room walls */}
              <rect
                x={rx}
                y={pad}
                width={room.l}
                height={room.w}
                fill="#f8fafc"
                fillOpacity={0.6}
                stroke="#0f172a"
                strokeWidth={0.35}
              />
              {/* Door gap in the bottom wall */}
              <rect x={hx} y={by - 0.35} width={doorW} height={0.7} fill="#ffffff" />
              <line
                x1={hx}
                y1={by}
                x2={hx + doorW * 0.7}
                y2={by - doorW * 0.7}
                stroke="#64748b"
                strokeWidth={0.12}
              />
              <path
                d={`M ${hx + doorW} ${by} A ${doorW} ${doorW} 0 0 0 ${hx + doorW * 0.7} ${by - doorW * 0.7}`}
                fill="none"
                stroke="#94a3b8"
                strokeWidth={0.08}
                strokeDasharray="0.3 0.2"
              />
              <text
                x={rx + room.l / 2}
                y={pad + room.w / 2 - fs * 0.4}
                textAnchor="middle"
                fontSize={fs}
                fontWeight="bold"
                fill="#0f172a"
              >
                کمرہ {i + 1}
              </text>
              <text
                x={rx + room.l / 2}
                y={pad + room.w / 2 + fs * 0.9}
                textAnchor="middle"
                fontSize={fs * 0.68}
                fill="#475569"
              >
                {room.l} × {room.w} ft · {(room.l * room.w).toFixed(0)} ft²
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-center text-[11px] font-semibold text-muted-foreground mt-1">
        کمرہ اور ٹائل — Room &amp; tile layout
        {parsed.length > 1 ? ` · ${parsed.length} کمرے` : ''}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Window sill — a window (frame, glass, cross bars) with the marble  */
/* sill slab drawn below it, and the inner cut marked on the sill.    */
/* Sizes come in the unit the user typed; geometry is in inches.      */
/* ------------------------------------------------------------------ */

export function WindowSillDiagram({
  length,
  width,
  innerCut,
  unit,
  sillCount,
  isUr,
}: {
  length: string;
  width: string;
  innerCut: string;
  unit: Unit;
  sillCount: number;
  isUr: boolean;
}) {
  const lIn = Math.max(6, toInches(length, unit));
  const wIn = Math.max(2, toInches(width, unit));
  const cutIn = Math.max(0, toInches(innerCut, unit));
  const sym = unitSymbol(unit);

  const winH = Math.max(16, lIn * 0.55);
  const sillW = lIn + 2; // 1" overhang on each side
  const pad = 12;
  const dimY = 6; // length dimension line
  const wy = 16; // window top
  const sillX = pad;
  const sillY = wy + winH + 2;
  const depthX = sillX + sillW + 4; // depth dimension line
  const vbW = depthX + 8;
  const vbH = sillY + wIn + 6;

  const labelFs = Math.min(3.6, Math.max(2.6, lIn / 14));
  const sillFs = Math.min(3.2, Math.max(2.2, wIn * 0.42));

  return (
    <div>
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="w-full h-auto"
        role="img"
        aria-label={isUr ? 'کھڑکی اور اس کے نیچے سل' : 'Window with the sill below it'}
      >
        {/* Length dimension above the window */}
        <line x1={sillX + 1} y1={dimY} x2={sillX + 1 + lIn} y2={dimY} stroke="#0f172a" strokeWidth={0.7} />
        <line x1={sillX + 1} y1={dimY - 1.6} x2={sillX + 1} y2={dimY + 1.6} stroke="#0f172a" strokeWidth={0.7} />
        <line x1={sillX + 1 + lIn} y1={dimY - 1.6} x2={sillX + 1 + lIn} y2={dimY + 1.6} stroke="#0f172a" strokeWidth={0.7} />
        <text
          x={sillX + 1 + lIn / 2}
          y={dimY - 2.5}
          textAnchor="middle"
          fontSize={3}
          fontWeight="bold"
          fill="#0f172a"
        >
          {length}
          {sym}
        </text>

        {/* Wall lines left and right of the window */}
        <line x1={1} y1={wy + winH / 2} x2={sillX + 1} y2={wy + winH / 2} stroke="#0f172a" strokeWidth={1} />
        <line x1={sillX + 1 + lIn} y1={wy + winH / 2} x2={vbW - 1} y2={wy + winH / 2} stroke="#0f172a" strokeWidth={1} />

        {/* The window: frame, glass, cross bars, handle */}
        <rect
          x={sillX + 1}
          y={wy}
          width={lIn}
          height={winH}
          fill="#dbeafe"
          stroke="#0f172a"
          strokeWidth={1.2}
        />
        <line
          x1={sillX + 1 + lIn / 2}
          y1={wy}
          x2={sillX + 1 + lIn / 2}
          y2={wy + winH}
          stroke="#0f172a"
          strokeWidth={0.8}
        />
        <line
          x1={sillX + 1}
          y1={wy + winH / 2}
          x2={sillX + 1 + lIn}
          y2={wy + winH / 2}
          stroke="#0f172a"
          strokeWidth={0.8}
        />
        <circle
          cx={sillX + 1 + lIn * 0.62}
          cy={wy + winH * 0.58}
          r={1.2}
          fill="#0f172a"
        />
        <text
          x={sillX + 1 + lIn / 2}
          y={wy + 5.5}
          textAnchor="middle"
          fontSize={labelFs}
          fontWeight="bold"
          fill="#1e3a5f"
        >
          {isUr ? 'کھڑکی' : 'Window'}
        </text>

        {/* The sill slab below the window */}
        <rect
          x={sillX}
          y={sillY}
          width={sillW}
          height={wIn}
          fill="#fef3c7"
          stroke="#b45309"
          strokeWidth={1.2}
        />
        <text
          x={sillX + sillW / 2}
          y={sillY + wIn / 2 + sillFs * 0.35}
          textAnchor="middle"
          fontSize={sillFs}
          fontWeight="bold"
          fill="#92400e"
        >
          {isUr ? 'سل' : 'Sill'} {length}
          {sym} × {width}
          {sym}
        </text>

        {/* Inner cut, dashed, measured in from the back edge */}
        {cutIn > 0 && cutIn < sillW && (
          <g>
            <line
              x1={sillX + cutIn}
              y1={sillY}
              x2={sillX + cutIn}
              y2={sillY + wIn}
              stroke="#dc2626"
              strokeWidth={0.8}
              strokeDasharray="2 1.5"
            />
            <text
              x={Math.min(sillX + cutIn + 2, sillX + sillW - 8)}
              y={sillY - 2}
              fontSize={2.6}
              fontWeight="bold"
              fill="#dc2626"
            >
              {isUr ? 'اندر کٹ' : 'Inner cut'} {innerCut}
              {sym}
            </text>
          </g>
        )}

        {/* Depth dimension on the right of the sill */}
        <line x1={depthX} y1={sillY} x2={depthX} y2={sillY + wIn} stroke="#0f172a" strokeWidth={0.7} />
        <line x1={depthX - 1.6} y1={sillY} x2={depthX + 1.6} y2={sillY} stroke="#0f172a" strokeWidth={0.7} />
        <line x1={depthX - 1.6} y1={sillY + wIn} x2={depthX + 1.6} y2={sillY + wIn} stroke="#0f172a" strokeWidth={0.7} />
        <text
          x={depthX + 2}
          y={sillY + wIn / 2}
          fontSize={3}
          fontWeight="bold"
          fill="#0f172a"
          transform={`rotate(-90 ${depthX + 2} ${sillY + wIn / 2})`}
          textAnchor="middle"
        >
          {width}
          {sym}
        </text>
      </svg>
      <p className="text-center text-[11px] font-semibold text-muted-foreground mt-1">
        {isUr ? 'کھڑکی اور اس کے نیچے سل — Window & sill' : 'Window & sill below it'}
        {sillCount > 1
          ? isUr
            ? ` · سل #1 دکھایا گیا ہے — کل ${sillCount} سل`
            : ` · showing sill #1 of ${sillCount}`
          : ''}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stairs calculator button icons — small pictures drawn in the      */
/* button's own colour, so each button is recognisable at a glance:   */
/* a flight of steps, a landing between two flights, and the two- /   */
/* three-samosa (triangular winder) layouts.                         */
/* ------------------------------------------------------------------ */

function StairButtonIcon({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** A flight of steps climbing up to the right. */
export function StepIcon({ className }: { className?: string }) {
  return (
    <StairButtonIcon className={className}>
      <path d="M3 20 H8 V15 H13 V10 H18 V5 H21" />
    </StairButtonIcon>
  );
}

/** A flat landing platform with a step up on each side. */
export function LandingIcon({ className }: { className?: string }) {
  return (
    <StairButtonIcon className={className}>
      <path d="M2 20 V16 H6 V12 H18 V16 H22 V20" />
    </StairButtonIcon>
  );
}

/** Two samosas — a square cut diagonally into two triangles. */
export function TwoSamosaIcon({ className }: { className?: string }) {
  return (
    <StairButtonIcon className={className}>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <line x1="4" y1="4" x2="20" y2="20" />
    </StairButtonIcon>
  );
}

/** Three samosas — a square fanned into three triangles from one corner. */
export function ThreeSamosaIcon({ className }: { className?: string }) {
  return (
    <StairButtonIcon className={className}>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M4 20 L20 4 M4 20 L20 12" />
    </StairButtonIcon>
  );
}
