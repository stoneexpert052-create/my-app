'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Grid,
  Layers,
  Pause,
  Play,
  RotateCw,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  calcPieceEdgeRftAndCost,
  EDGE_PROFILE_META,
  formatDim,
  toSqFt,
} from './optimizer-engine';
import type {
  CutPartInput,
  DefectZone,
  EdgeFinishes,
  EdgeProfileType,
  OptimizedSlabResult,
  PlacedPiece,
  UnitType,
} from './types';

export type SlabViewMode = 'realistic' | 'hybrid' | 'blueprint';

interface RealisticSlabCanvasProps {
  slab: OptimizedSlabResult;
  unit: UnitType;
  slabThicknessMm: number;
  materialName: string;
  ratePerSqFt: number;
  slabImageUrl: string | null;
  edgeColor?: string;
  edgeHighlight?: string;
  baseColor?: string;
  defectZones: DefectZone[];
  onAddDefectZone: (zone: DefectZone) => void;
  onRemoveDefectZone: (id: string) => void;
  onClearSlabDefects: () => void;
  onUpdatePartEdges: (partId: string, edges: EdgeFinishes) => void;
  onTogglePartRotation: (partId: string) => void;
  onTogglePartBookmatch: (partId: string) => void;
  parts: CutPartInput[];
  selectedPieceId: string | null;
  onSelectPiece: (piece: PlacedPiece | null) => void;
  onExportCsv: () => void;
  onPrintSheet: () => void;
}

const EDGE_KEYS: Array<{ key: keyof EdgeFinishes; labelUr: string; labelEn: string }> = [
  { key: 'top', labelUr: 'اوپر', labelEn: 'Top' },
  { key: 'bottom', labelUr: 'نیچے', labelEn: 'Bottom' },
  { key: 'left', labelUr: 'بایاں', labelEn: 'Left' },
  { key: 'right', labelUr: 'دایاں', labelEn: 'Right' },
];

const EDGE_OPTIONS = Object.keys(EDGE_PROFILE_META) as EdgeProfileType[];

export function RealisticSlabCanvas({
  slab,
  unit,
  slabThicknessMm,
  materialName,
  ratePerSqFt,
  slabImageUrl,
  edgeColor = '#8c857b',
  edgeHighlight = '#c7c1b7',
  baseColor = '#c4beb3',
  defectZones,
  onAddDefectZone,
  onRemoveDefectZone,
  onClearSlabDefects,
  onUpdatePartEdges,
  onTogglePartRotation,
  onTogglePartBookmatch,
  parts,
  selectedPieceId,
  onSelectPiece,
  onExportCsv,
  onPrintSheet,
}: RealisticSlabCanvasProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [viewMode, setViewMode] = useState<SlabViewMode>('realistic');
  const [explodePercent, setExplodePercent] = useState<number>(0);
  const [showOffcuts, setShowOffcuts] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showCutGuide, setShowCutGuide] = useState(false);
  const [activeCutStep, setActiveCutStep] = useState<number>(1);
  const [playingCuts, setPlayingCuts] = useState(false);
  const [markDefectMode, setMarkDefectMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurr, setDragCurr] = useState<{ x: number; y: number } | null>(null);
  const [hoveredPieceId, setHoveredPieceId] = useState<string | null>(null);

  const cutSteps = slab.cutSteps || [];
  const totalSteps = cutSteps.length;

  useEffect(() => {
    setActiveCutStep(1);
    setPlayingCuts(false);
  }, [slab.slabIndex, totalSteps]);

  useEffect(() => {
    if (!playingCuts || !showCutGuide || totalSteps === 0) return;
    const timer = window.setInterval(() => {
      setActiveCutStep((prev) => (prev >= totalSteps ? 1 : prev + 1));
    }, 1100);
    return () => window.clearInterval(timer);
  }, [playingCuts, showCutGuide, totalSteps]);

  const slabL = Math.max(1, slab.slabLength);
  const slabW = Math.max(1, slab.slabWidth);

  // Add generous table margin around the slab so extruded bevels + exploded pieces fit comfortably
  const explodePad = (explodePercent / 100) * Math.max(slabL, slabW) * 0.14;
  const basePad = Math.max(slabL, slabW) * 0.085;
  const padLeft = basePad + explodePad;
  const padTop = basePad + explodePad;
  const padRight = basePad + explodePad + slabL * 0.03;
  const padBottom = basePad + explodePad + slabW * 0.05;

  const vbX = -padLeft;
  const vbY = -padTop;
  const vbW = slabL + padLeft + padRight;
  const vbH = slabW + padTop + padBottom;

  // Scale stroke / text / bevel relative to slab physical units
  const unitScale = Math.max(slabL, slabW) / 120;
  const thicknessFactor = slabThicknessMm >= 30 ? 1.45 : slabThicknessMm >= 20 ? 1.1 : 0.9;
  const bevelDepth = 1.65 * unitScale * thicknessFactor;
  const fontBase = Math.max(1.8, unitScale * 2.55);

  const slabDefects = useMemo(
    () => defectZones.filter((d) => !d.slabIndex || d.slabIndex === 0 || d.slabIndex === slab.slabIndex),
    [defectZones, slab.slabIndex]
  );

  const selectedPiece = useMemo(
    () => slab.placedPieces.find((p) => p.instanceId === selectedPieceId) || null,
    [slab.placedPieces, selectedPieceId]
  );

  const selectedPart = useMemo(
    () => (selectedPiece ? parts.find((pt) => pt.id === selectedPiece.partId) || null : null),
    [selectedPiece, parts]
  );

  // Convert client pointer to SVG slab coordinates
  const clientToSlabCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const local = pt.matrixTransform(ctm.inverse());
    return {
      x: Math.max(0, Math.min(slabL, local.x)),
      y: Math.max(0, Math.min(slabW, local.y)),
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!markDefectMode) return;
    const pt = clientToSlabCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pt);
    setDragCurr(pt);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!markDefectMode || !dragStart) return;
    const pt = clientToSlabCoords(e.clientX, e.clientY);
    if (!pt) return;
    setDragCurr(pt);
  };

  const handleSvgPointerUp = () => {
    if (!markDefectMode || !dragStart || !dragCurr) {
      setDragStart(null);
      setDragCurr(null);
      return;
    }
    const x = Math.min(dragStart.x, dragCurr.x);
    const y = Math.min(dragStart.y, dragCurr.y);
    const width = Math.abs(dragCurr.x - dragStart.x);
    const height = Math.abs(dragCurr.y - dragStart.y);
    setDragStart(null);
    setDragCurr(null);

    if (width >= Math.max(1.5, slabL * 0.025) && height >= Math.max(1.5, slabW * 0.025)) {
      const nextNum = defectZones.length + 1;
      onAddDefectZone({
        id: `defect-${slab.slabIndex}-${Math.round(x)}-${Math.round(y)}-${nextNum}`,
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        width: Number(width.toFixed(1)),
        height: Number(height.toFixed(1)),
        label: `کریک #${nextNum}`,
        slabIndex: slab.slabIndex,
      });
      setMarkDefectMode(false);
    }
  };

  // Compute radial explosion offset for a piece so it slides outward like cut pieces laid on a table
  const getExplodeOffset = (x: number, y: number, w: number, h: number) => {
    if (explodePercent <= 0) return { dx: 0, dy: 0 };
    const cx = slabL / 2;
    const cy = slabW / 2;
    const px = x + w / 2;
    const py = y + h / 2;
    const factor = (explodePercent / 100) * 0.24;
    return {
      dx: (px - cx) * factor,
      dy: (py - cy) * factor,
    };
  };

  // Build ruler tick marks
  const tickStep = useMemo(() => {
    if (unit === 'ft') return slabL > 12 ? 2 : 1;
    if (unit === 'mm') return slabL > 2500 ? 500 : 250;
    if (unit === 'cm') return slabL > 250 ? 50 : 25;
    return slabL > 140 ? 24 : 12;
  }, [slabL, unit]);

  const xTicks = useMemo(() => {
    const arr: number[] = [];
    for (let v = 0; v <= slabL + 0.001; v += tickStep) arr.push(v);
    if (arr[arr.length - 1] < slabL - tickStep * 0.25) arr.push(slabL);
    return arr;
  }, [slabL, tickStep]);

  const yTicks = useMemo(() => {
    const arr: number[] = [];
    for (let v = 0; v <= slabW + 0.001; v += tickStep) arr.push(v);
    if (arr[arr.length - 1] < slabW - tickStep * 0.25) arr.push(slabW);
    return arr;
  }, [slabW, tickStep]);

  const currentStepObj = showCutGuide && totalSteps > 0 ? cutSteps[Math.min(activeCutStep - 1, totalSteps - 1)] : null;
  const activeIsRealistic = viewMode === 'realistic' || viewMode === 'hybrid';
  const showTexture = activeIsRealistic && !!slabImageUrl;

  const handlePieceEdgeChange = (edgeKey: keyof EdgeFinishes, profile: EdgeProfileType) => {
    if (!selectedPiece) return;
    const base: EdgeFinishes = selectedPiece.edgeFinishes || {
      top: 'none',
      right: 'none',
      bottom: 'none',
      left: 'none',
    };
    onUpdatePartEdges(selectedPiece.partId, { ...base, [edgeKey]: profile });
  };

  return (
    <div className="space-y-3 min-w-0">
      {/* Top Compact Toolbar — strictly single-line horizontal scroll on narrow screens */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
        {/* View Mode Switcher */}
        <div className="flex items-center gap-1 rounded-lg bg-muted/70 p-0.5 border border-border">
          <button
            type="button"
            onClick={() => setViewMode('realistic')}
            className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
              viewMode === 'realistic'
                ? 'bg-background text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>اصلی پتھر</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('hybrid')}
            className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
              viewMode === 'hybrid'
                ? 'bg-background text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>مکس ویو</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('blueprint')}
            className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
              viewMode === 'blueprint'
                ? 'bg-background text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span>نقشہ</span>
          </button>
        </div>

        {/* Exploded Piece Separation Slider */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setExplodePercent((p) => (p > 0 ? 0 : 48))}
            className={`h-7 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              explodePercent > 0
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-border bg-background text-foreground hover:bg-muted'
            }`}
          >
            {explodePercent > 0 ? 'ٹکڑے الگ ہیں' : 'ٹکڑے الگ دیکھیں'}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={2}
            value={explodePercent}
            onChange={(e) => setExplodePercent(Number(e.target.value))}
            aria-label="Explode pieces apart"
            className="w-20 sm:w-24 accent-amber-600 cursor-pointer"
          />
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground w-8 text-right">
            {explodePercent}%
          </span>
        </div>

        {/* Quick Overlay Toggles */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setMarkDefectMode((m) => !m);
              if (!markDefectMode) onSelectPiece(null);
            }}
            className={`h-7 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
              markDefectMode
                ? 'border-red-500 bg-red-500/15 text-red-700 dark:text-red-300'
                : 'border-border bg-background text-foreground hover:bg-muted'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{markDefectMode ? 'کریک کھینچیں...' : 'کریک / خرابی'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCutGuide((g) => !g)}
            className={`h-7 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
              showCutGuide
                ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-border bg-background text-foreground hover:bg-muted'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>کٹائی ترتیب</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOffcuts((v) => !v)}
            className={`h-7 px-2 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showOffcuts
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-border bg-background text-muted-foreground'
            }`}
          >
            بچت
          </button>

          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            className={`h-7 px-2 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
              showDimensions
                ? 'border-border bg-muted text-foreground'
                : 'border-border bg-background text-muted-foreground'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>سائز</span>
          </button>
        </div>
      </div>

      {/* Defect Marking Hint Banner */}
      {markDefectMode && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-xs text-red-700 dark:text-red-300">
          <span>ماؤس یا انگلی سے سلیب پر کریک / خراب حصے کا ڈبہ بنائیں — مشین خود اس جگہ کو چھوڑ کر کٹائی کرے گی۔</span>
          <button
            type="button"
            onClick={() => setMarkDefectMode(false)}
            className="text-xs font-semibold underline whitespace-nowrap shrink-0"
          >
            بند کریں
          </button>
        </div>
      )}

      {/* THE REALISTIC STONE WORKBENCH CANVAS */}
      <div
        className={`relative rounded-xl border overflow-hidden select-none ${
          viewMode === 'blueprint'
            ? 'bg-slate-50 dark:bg-slate-950 border-border'
            : 'bg-[#17191d] border-stone-700/80 shadow-inner'
        }`}
      >
        {/* Subtle Slab Header Strip inside Workbench */}
        <div
          className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 text-[11px] border-b ${
            viewMode === 'blueprint'
              ? 'border-border text-muted-foreground bg-muted/40'
              : 'border-white/10 text-stone-300 bg-black/30'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 font-mono tabular-nums">
            <span className="font-semibold text-amber-500 dark:text-amber-400">
              SLAB #{slab.slabIndex}
            </span>
            <span>·</span>
            <span className="truncate font-sans">{materialName}</span>
            <span>·</span>
            <span>
              {formatDim(slabL)}×{formatDim(slabW)} {unit}
            </span>
            <span>·</span>
            <span>{slabThicknessMm}mm</span>
          </div>
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className="text-emerald-400">استعمال {slab.yieldPercent.toFixed(1)}%</span>
            <span>·</span>
            <span>{slab.placedPieces.length} پیس</span>
            <span>·</span>
            <span>کٹائی {(slab.totalCutRft || 0).toFixed(1)} RFT</span>
            {slabDefects.length > 0 && (
              <>
                <span>·</span>
                <span className="text-red-400">{slabDefects.length} کریک</span>
              </>
            )}
          </div>
        </div>

        {/* Interactive SVG Stone Table */}
        <div className="w-full overflow-hidden">
          <svg
            ref={svgRef}
            viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
            className={`w-full h-auto max-h-[540px] block touch-none ${
              markDefectMode ? 'cursor-crosshair' : 'cursor-default'
            }`}
            preserveAspectRatio="xMidYMid meet"
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
          >
            <defs>
              {/* Dark brushed granite/slate workshop table background */}
              <pattern id={`${uid}-table`} width={Math.max(6, unitScale * 8)} height={Math.max(6, unitScale * 8)} patternUnits="userSpaceOnUse">
                <rect width="100%" height="100%" fill="#181b20" />
                <path
                  d={`M ${Math.max(6, unitScale * 8)} 0 L 0 0 0 ${Math.max(6, unitScale * 8)}`}
                  fill="none"
                  stroke="rgba(255,255,255,0.035)"
                  strokeWidth={unitScale * 0.12}
                />
              </pattern>

              {/* Soft blueprint grid */}
              <pattern id={`${uid}-bp`} width={Math.max(6, unitScale * 8)} height={Math.max(6, unitScale * 8)} patternUnits="userSpaceOnUse">
                <rect width="100%" height="100%" fill="transparent" />
                <path
                  d={`M ${Math.max(6, unitScale * 8)} 0 L 0 0 0 ${Math.max(6, unitScale * 8)}`}
                  fill="none"
                  stroke="rgba(100,116,139,0.16)"
                  strokeWidth={unitScale * 0.12}
                />
              </pattern>

              {/* Diagonal defect hazard pattern */}
              <pattern
                id={`${uid}-defect`}
                width={unitScale * 4}
                height={unitScale * 4}
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="100%" height="100%" fill="rgba(220,38,38,0.22)" />
                <line x1="0" y1="0" x2="0" y2={unitScale * 4} stroke="rgba(239,68,68,0.75)" strokeWidth={unitScale * 1.1} />
              </pattern>

              {/* Subtle diagonal gloss sheen for polished stone realism */}
              <linearGradient id={`${uid}-gloss`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
                <stop offset="28%" stopColor="rgba(255,255,255,0.06)" />
                <stop offset="52%" stopColor="rgba(255,255,255,0.0)" />
                <stop offset="78%" stopColor="rgba(0,0,0,0.08)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.22)" />
              </linearGradient>

              {/* Piece realistic drop shadow */}
              <filter id={`${uid}-shadow`} x="-15%" y="-15%" width="140%" height="140%">
                <feDropShadow
                  dx={bevelDepth * 0.9}
                  dy={bevelDepth * 1.15}
                  stdDeviation={bevelDepth * 0.7}
                  floodColor="#000000"
                  floodOpacity="0.6"
                />
              </filter>

              {/* Soft slab ambient shadow */}
              <filter id={`${uid}-slab-shadow`} x="-10%" y="-10%" width="130%" height="130%">
                <feDropShadow
                  dx={bevelDepth * 0.7}
                  dy={bevelDepth * 1.2}
                  stdDeviation={bevelDepth * 1.3}
                  floodColor="#000000"
                  floodOpacity="0.5"
                />
              </filter>

              {/* Per-piece clip paths anchored to ORIGINAL slab coordinates so real veins slice authentically! */}
              {slab.placedPieces.map((p) => (
                <clipPath key={`clip-${p.instanceId}`} id={`${uid}-clip-${p.instanceId}`}>
                  <rect x={p.x} y={p.y} width={p.width} height={p.height} />
                </clipPath>
              ))}

              {/* Per-offcut clip paths */}
              {slab.freeRects.map((fr, idx) => (
                <clipPath key={`offclip-${idx}`} id={`${uid}-offclip-${idx}`}>
                  <rect x={fr.x} y={fr.y} width={fr.width} height={fr.height} />
                </clipPath>
              ))}
            </defs>

            {/* 1. Workshop Cutting Table Background */}
            <rect
              x={vbX}
              y={vbY}
              width={vbW}
              height={vbH}
              fill={viewMode === 'blueprint' ? `url(#${uid}-bp)` : `url(#${uid}-table)`}
            />

            {/* 2. Calibrated Top & Left Rulers */}
            <g opacity={viewMode === 'blueprint' ? 0.8 : 0.7}>
              <line
                x1={0}
                y1={-unitScale * 2.2}
                x2={slabL}
                y2={-unitScale * 2.2}
                stroke={viewMode === 'blueprint' ? '#64748b' : '#78716c'}
                strokeWidth={unitScale * 0.16}
              />
              {xTicks.map((tv) => (
                <g key={`xt-${tv}`}>
                  <line
                    x1={tv}
                    y1={-unitScale * 2.2}
                    x2={tv}
                    y2={-unitScale * 0.9}
                    stroke={viewMode === 'blueprint' ? '#64748b' : '#a8a29e'}
                    strokeWidth={unitScale * 0.14}
                  />
                  <text
                    x={tv}
                    y={-unitScale * 2.8}
                    textAnchor="middle"
                    fontSize={fontBase * 0.72}
                    fill={viewMode === 'blueprint' ? '#475569' : '#d6d3d1'}
                    fontFamily="ui-monospace, monospace"
                  >
                    {formatDim(tv, 0)}
                  </text>
                </g>
              ))}
              <line
                x1={-unitScale * 2.2}
                y1={0}
                x2={-unitScale * 2.2}
                y2={slabW}
                stroke={viewMode === 'blueprint' ? '#64748b' : '#78716c'}
                strokeWidth={unitScale * 0.16}
              />
              {yTicks.map((tv) => (
                <g key={`yt-${tv}`}>
                  <line
                    x1={-unitScale * 2.2}
                    y1={tv}
                    x2={-unitScale * 0.9}
                    y2={tv}
                    stroke={viewMode === 'blueprint' ? '#64748b' : '#a8a29e'}
                    strokeWidth={unitScale * 0.14}
                  />
                  <text
                    x={-unitScale * 2.8}
                    y={tv + fontBase * 0.25}
                    textAnchor="end"
                    fontSize={fontBase * 0.72}
                    fill={viewMode === 'blueprint' ? '#475569' : '#d6d3d1'}
                    fontFamily="ui-monospace, monospace"
                  >
                    {formatDim(tv, 0)}
                  </text>
                </g>
              ))}
            </g>

            {/* 3. Ghost Slab Footprint (shows original full slab beneath separated pieces!) */}
            <g filter={explodePercent > 0 ? undefined : `url(#${uid}-slab-shadow)`}>
              {/* Extruded base thickness under full slab when un-exploded */}
              {viewMode !== 'blueprint' && explodePercent === 0 && (
                <>
                  <polygon
                    points={`0,${slabW} ${slabL},${slabW} ${slabL + bevelDepth},${slabW + bevelDepth} ${bevelDepth},${slabW + bevelDepth}`}
                    fill={edgeColor}
                  />
                  <polygon
                    points={`${slabL},0 ${slabL + bevelDepth},${bevelDepth} ${slabL + bevelDepth},${slabW + bevelDepth} ${slabL},${slabW}`}
                    fill={edgeHighlight}
                    opacity={0.7}
                  />
                </>
              )}

              {/* Underlying slab bed / kerf bed */}
              <rect
                x={0}
                y={0}
                width={slabL}
                height={slabW}
                fill={
                  viewMode === 'blueprint'
                    ? '#e2e8f0'
                    : explodePercent > 0
                      ? 'rgba(255,255,255,0.03)'
                      : '#0d0f12'
                }
                stroke={viewMode === 'blueprint' ? '#475569' : 'rgba(255,255,255,0.22)'}
                strokeWidth={unitScale * 0.28}
                strokeDasharray={explodePercent > 0 ? `${unitScale * 1.4} ${unitScale * 1.1}` : undefined}
              />

              {/* Dimmed original slab background (so kerf gaps & trim margins look authentic) */}
              {showTexture && explodePercent === 0 && (
                <image
                  href={slabImageUrl}
                  x={0}
                  y={0}
                  width={slabL}
                  height={slabW}
                  preserveAspectRatio="xMidYMid slice"
                  opacity={0.22}
                />
              )}

              {/* Usable edge trim boundary */}
              {slab.edgeTrim > 0 && (
                <rect
                  x={slab.usableX}
                  y={slab.usableY}
                  width={slab.usableLength}
                  height={slab.usableWidth}
                  fill="none"
                  stroke={viewMode === 'blueprint' ? '#64748b' : 'rgba(245,158,11,0.45)'}
                  strokeWidth={unitScale * 0.2}
                  strokeDasharray={`${unitScale * 1.2} ${unitScale * 0.9}`}
                />
              )}
            </g>

            {/* 4. Usable Offcuts & Remnant Pieces */}
            {showOffcuts &&
              slab.freeRects.map((fr, idx) => {
                if (!fr.isUsableOffcut) return null;
                const { dx, dy } = getExplodeOffset(fr.x, fr.y, fr.width, fr.height);
                return (
                  <g
                    key={`offcut-${idx}`}
                    transform={`translate(${dx}, ${dy})`}
                    style={{ transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                  >
                    {showTexture ? (
                      <g clipPath={`url(#${uid}-offclip-${idx})`} opacity={0.42}>
                        <image
                          href={slabImageUrl}
                          x={0}
                          y={0}
                          width={slabL}
                          height={slabW}
                          preserveAspectRatio="xMidYMid slice"
                        />
                      </g>
                    ) : null}
                    <rect
                      x={fr.x}
                      y={fr.y}
                      width={fr.width}
                      height={fr.height}
                      fill={viewMode === 'blueprint' ? 'rgba(16,185,129,0.12)' : 'rgba(16,185,129,0.16)'}
                      stroke="#10b981"
                      strokeWidth={unitScale * 0.22}
                      strokeDasharray={`${unitScale * 1.1} ${unitScale * 0.8}`}
                    />
                    {fr.width >= slabL * 0.08 && fr.height >= slabW * 0.08 && (
                      <text
                        x={fr.x + fr.width / 2}
                        y={fr.y + fr.height / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={Math.max(1.4, Math.min(fontBase * 0.8, fr.height * 0.28, fr.width * 0.14))}
                        fill={viewMode === 'blueprint' ? '#047857' : '#6ee7b7'}
                        fontWeight="600"
                        fontFamily="ui-monospace, monospace"
                      >
                        بچت {formatDim(fr.width)}×{formatDim(fr.height)}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* 5. PHOTOREALISTIC CUT MARBLE PIECES — Each piece carries its exact natural stone vein crop! */}
            {slab.placedPieces.map((p) => {
              const { dx, dy } = getExplodeOffset(p.x, p.y, p.width, p.height);
              const isSelected = p.instanceId === selectedPieceId;
              const isHovered = p.instanceId === hoveredPieceId;
              const showLabels = showDimensions && (viewMode !== 'realistic' || isHovered || isSelected || explodePercent > 15 || p.height >= slabW * 0.1);
              const minSide = Math.min(p.width, p.height);
              const codeFont = Math.max(1.5, Math.min(fontBase * 0.95, minSide * 0.28, p.width * 0.15));
              const dimFont = Math.max(1.3, codeFont * 0.82);

              return (
                <g
                  key={p.instanceId}
                  transform={`translate(${dx}, ${dy})`}
                  style={{ transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                  className={markDefectMode ? 'pointer-events-none' : 'cursor-pointer'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPiece(isSelected ? null : p);
                  }}
                  onMouseEnter={() => setHoveredPieceId(p.instanceId)}
                  onMouseLeave={() => setHoveredPieceId(null)}
                >
                  {/* Realistic 2.5D Stone Slab Thickness Face (visible when exploded or hovered/selected) */}
                  {viewMode !== 'blueprint' && (explodePercent > 0 || isSelected || isHovered) && (
                    <g filter={`url(#${uid}-shadow)`}>
                      {/* Bottom cut stone edge */}
                      <polygon
                        points={`${p.x},${p.y + p.height} ${p.x + p.width},${p.y + p.height} ${p.x + p.width + bevelDepth},${p.y + p.height + bevelDepth} ${p.x + bevelDepth},${p.y + p.height + bevelDepth}`}
                        fill={edgeColor}
                      />
                      {/* Right cut stone edge */}
                      <polygon
                        points={`${p.x + p.width},${p.y} ${p.x + p.width + bevelDepth},${p.y + bevelDepth} ${p.x + p.width + bevelDepth},${p.y + p.height + bevelDepth} ${p.x + p.width},${p.y + p.height}`}
                        fill={edgeHighlight}
                        opacity={0.78}
                      />
                    </g>
                  )}

                  {/* Solid base color (for blueprint or when no photo) */}
                  <rect
                    x={p.x}
                    y={p.y}
                    width={p.width}
                    height={p.height}
                    fill={viewMode === 'blueprint' ? p.color : baseColor}
                    fillOpacity={viewMode === 'blueprint' ? 0.86 : 1}
                  />

                  {/* EXACT SLICE OF REAL MARBLE PHOTOGRAPH */}
                  {showTexture && (
                    <g clipPath={`url(#${uid}-clip-${p.instanceId})`}>
                      <image
                        href={slabImageUrl}
                        x={0}
                        y={0}
                        width={slabL}
                        height={slabW}
                        preserveAspectRatio="xMidYMid slice"
                      />
                      {/* Hybrid color coding tint */}
                      {viewMode === 'hybrid' && (
                        <rect x={p.x} y={p.y} width={p.width} height={p.height} fill={p.color} fillOpacity={0.28} />
                      )}
                      {/* Polished marble light sheen */}
                      <rect x={p.x} y={p.y} width={p.width} height={p.height} fill={`url(#${uid}-gloss)`} />
                    </g>
                  )}

                  {/* Top-left subtle specular highlight bevel line for real cut-stone edge feel */}
                  {viewMode !== 'blueprint' && (
                    <>
                      <line
                        x1={p.x}
                        y1={p.y + unitScale * 0.14}
                        x2={p.x + p.width}
                        y2={p.y + unitScale * 0.14}
                        stroke="rgba(255,255,255,0.52)"
                        strokeWidth={unitScale * 0.22}
                      />
                      <line
                        x1={p.x + unitScale * 0.14}
                        y1={p.y}
                        x2={p.x + unitScale * 0.14}
                        y2={p.y + p.height}
                        stroke="rgba(255,255,255,0.4)"
                        strokeWidth={unitScale * 0.22}
                      />
                    </>
                  )}

                  {/* Piece Perimeter Border */}
                  <rect
                    x={p.x}
                    y={p.y}
                    width={p.width}
                    height={p.height}
                    fill="none"
                    stroke={
                      isSelected
                        ? '#f59e0b'
                        : isHovered
                          ? '#38bdf8'
                          : viewMode === 'blueprint'
                            ? '#0f172a'
                            : 'rgba(255,255,255,0.55)'
                    }
                    strokeWidth={isSelected ? unitScale * 0.72 : isHovered ? unitScale * 0.52 : unitScale * 0.22}
                  />

                  {/* 4-Side Edge Polish / Gola / Latak Strips */}
                  {p.edgeFinishes && (
                    <g pointerEvents="none">
                      {p.edgeFinishes.top !== 'none' && (
                        <line
                          x1={p.x}
                          y1={p.y + unitScale * 0.35}
                          x2={p.x + p.width}
                          y2={p.y + unitScale * 0.35}
                          stroke={EDGE_PROFILE_META[p.edgeFinishes.top].stroke}
                          strokeWidth={unitScale * 0.65}
                        />
                      )}
                      {p.edgeFinishes.bottom !== 'none' && (
                        <line
                          x1={p.x}
                          y1={p.y + p.height - unitScale * 0.35}
                          x2={p.x + p.width}
                          y2={p.y + p.height - unitScale * 0.35}
                          stroke={EDGE_PROFILE_META[p.edgeFinishes.bottom].stroke}
                          strokeWidth={unitScale * 0.65}
                        />
                      )}
                      {p.edgeFinishes.left !== 'none' && (
                        <line
                          x1={p.x + unitScale * 0.35}
                          y1={p.y}
                          x2={p.x + unitScale * 0.35}
                          y2={p.y + p.height}
                          stroke={EDGE_PROFILE_META[p.edgeFinishes.left].stroke}
                          strokeWidth={unitScale * 0.65}
                        />
                      )}
                      {p.edgeFinishes.right !== 'none' && (
                        <line
                          x1={p.x + p.width - unitScale * 0.35}
                          y1={p.y}
                          x2={p.x + p.width - unitScale * 0.35}
                          y2={p.y + p.height}
                          stroke={EDGE_PROFILE_META[p.edgeFinishes.right].stroke}
                          strokeWidth={unitScale * 0.65}
                        />
                      )}
                    </g>
                  )}

                  {/* Piece Code & Dimension Label */}
                  {showLabels && (
                    <g pointerEvents="none">
                      {viewMode !== 'blueprint' && (
                        <rect
                          x={p.x + p.width / 2 - Math.min(p.width * 0.44, codeFont * 4.4)}
                          y={p.y + p.height / 2 - codeFont * 1.1}
                          width={Math.min(p.width * 0.88, codeFont * 8.8)}
                          height={codeFont * 2.2}
                          rx={unitScale * 0.45}
                          fill="rgba(12,13,16,0.68)"
                        />
                      )}
                      <text
                        x={p.x + p.width / 2}
                        y={p.y + p.height / 2 - (p.height >= codeFont * 2.4 ? dimFont * 0.35 : 0)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={codeFont}
                        fontWeight="700"
                        fill="#ffffff"
                        fontFamily="ui-monospace, monospace"
                      >
                        {p.pieceCode}
                        {p.bookmatchTag ? ` · ${p.bookmatchTag}` : ''}
                        {p.rotated ? ' ↻' : ''}
                      </text>
                      {p.height >= codeFont * 2.4 && (
                        <text
                          x={p.x + p.width / 2}
                          y={p.y + p.height / 2 + codeFont * 0.72}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={dimFont}
                          fill={viewMode === 'blueprint' ? 'rgba(255,255,255,0.92)' : '#e7e5e4'}
                          fontFamily="ui-monospace, monospace"
                        >
                          {formatDim(p.width)}×{formatDim(p.height)}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}

            {/* 6. Marked Defect / Crack Exclusion Zones */}
            {slabDefects.map((d) => (
              <g key={d.id}>
                <rect
                  x={d.x}
                  y={d.y}
                  width={d.width}
                  height={d.height}
                  fill={`url(#${uid}-defect)`}
                  stroke="#ef4444"
                  strokeWidth={unitScale * 0.45}
                  strokeDasharray={`${unitScale * 1.1} ${unitScale * 0.7}`}
                />
                <text
                  x={d.x + d.width / 2}
                  y={d.y + d.height / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={Math.max(1.5, Math.min(fontBase * 0.85, d.height * 0.32))}
                  fill="#fecaca"
                  fontWeight="700"
                >
                  {d.label}
                </text>
                <g
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveDefectZone(d.id);
                  }}
                >
                  <circle
                    cx={d.x + d.width}
                    cy={d.y}
                    r={unitScale * 1.65}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={unitScale * 0.25}
                  />
                  <text
                    x={d.x + d.width}
                    y={d.y + unitScale * 0.15}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={unitScale * 2.1}
                    fontWeight="700"
                    fill="#ffffff"
                  >
                    ×
                  </text>
                </g>
              </g>
            ))}

            {/* Drag preview rectangle when drawing a new crack/defect */}
            {dragStart && dragCurr && (
              <rect
                x={Math.min(dragStart.x, dragCurr.x)}
                y={Math.min(dragStart.y, dragCurr.y)}
                width={Math.abs(dragCurr.x - dragStart.x)}
                height={Math.abs(dragCurr.y - dragStart.y)}
                fill="rgba(239,68,68,0.28)"
                stroke="#ef4444"
                strokeWidth={unitScale * 0.5}
              />
            )}

            {/* 7. Animated Saw Cut Sequence Laser Guide Lines */}
            {showCutGuide && explodePercent === 0 && cutSteps.length > 0 && (
              <g pointerEvents="none">
                {cutSteps.map((cs) => {
                  const isActive = cs.stepNumber === activeCutStep;
                  const isDone = cs.stepNumber < activeCutStep;
                  return (
                    <g key={`cut-${cs.stepNumber}`}>
                      <line
                        x1={cs.x1}
                        y1={cs.y1}
                        x2={cs.x2}
                        y2={cs.y2}
                        stroke={isActive ? '#f59e0b' : isDone ? '#10b981' : 'rgba(248,250,252,0.45)'}
                        strokeWidth={isActive ? unitScale * 0.85 : unitScale * 0.28}
                        strokeDasharray={isActive ? undefined : `${unitScale * 1.1} ${unitScale * 0.8}`}
                      />
                      {isActive && (
                        <g>
                          <circle
                            cx={(cs.x1 + cs.x2) / 2}
                            cy={(cs.y1 + cs.y2) / 2}
                            r={unitScale * 2.2}
                            fill="#f59e0b"
                            stroke="#0c0a09"
                            strokeWidth={unitScale * 0.35}
                          />
                          <text
                            x={(cs.x1 + cs.x2) / 2}
                            y={(cs.y1 + cs.y2) / 2 + unitScale * 0.2}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize={fontBase * 0.9}
                            fontWeight="800"
                            fill="#0c0a09"
                            fontFamily="ui-monospace, monospace"
                          >
                            {cs.stepNumber}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            )}
          </svg>
        </div>

        {/* Bottom Workbench Footer: Cut Guide Controls + Legend + Export */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t text-xs ${
            viewMode === 'blueprint'
              ? 'border-border bg-muted/30 text-foreground'
              : 'border-white/10 bg-black/35 text-stone-200'
          }`}
        >
          {showCutGuide && totalSteps > 0 ? (
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveCutStep((s) => (s <= 1 ? totalSteps : s - 1))}
                  className="h-6 w-6 rounded border border-stone-600 flex items-center justify-center hover:bg-white/10"
                  aria-label="Previous cut"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlayingCuts((p) => !p)}
                  className="h-6 px-2 rounded border border-amber-500/60 bg-amber-500/20 text-amber-300 flex items-center gap-1 font-medium"
                >
                  {playingCuts ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  <span>{playingCuts ? 'روکیں' : 'چلائیں'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCutStep((s) => (s >= totalSteps ? 1 : s + 1))}
                  className="h-6 w-6 rounded border border-stone-600 flex items-center justify-center hover:bg-white/10"
                  aria-label="Next cut"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {currentStepObj && (
                <span className="font-mono tabular-nums text-[11px] truncate">
                  کٹ #{currentStepObj.stepNumber}/{totalSteps} · {currentStepObj.note} · لمبائی{' '}
                  {formatDim(currentStepObj.lengthInUnit)} {unit} ({currentStepObj.lengthFt.toFixed(1)} ft)
                </span>
              )}
              {explodePercent > 0 && (
                <span className="text-[11px] text-amber-400">(کٹ لائن دیکھنے کے لیے ٹکڑے جوڑیں 0%)</span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="opacity-80">کسی بھی ٹکڑے پر کلک کریں اور اس کا پالش / گولا / سائز دیکھیں</span>
              {slabDefects.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSlabDefects}
                  className="text-red-400 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>کریک صاف کریں</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onExportCsv}
              className="h-7 px-2.5 text-[11px] gap-1 bg-background text-foreground"
            >
              <Download className="h-3 w-3" />
              <span>CSV</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onPrintSheet}
              className="h-7 px-2.5 text-[11px] gap-1 bg-background text-foreground"
            >
              <Scissors className="h-3 w-3" />
              <span>کاریگر پرنٹ</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Edge Finish Color Key (only visible when at least 1 piece has polish edges) */}
      {slab.placedPieces.some(
        (p) => p.edgeFinishes && Object.values(p.edgeFinishes).some((v) => v !== 'none')
      ) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground px-1">
          <span className="font-medium text-foreground">کنارے پالش:</span>
          {EDGE_OPTIONS.filter((k) => k !== 'none').map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span
                className="inline-block w-3 h-1 rounded-full"
                style={{ backgroundColor: EDGE_PROFILE_META[k].stroke }}
              />
              <span>{EDGE_PROFILE_META[k].labelUr}</span>
            </span>
          ))}
        </div>
      )}

      {/* Selected Real Marble Piece Inspector + 4-Side Edge Molding Selector */}
      {selectedPiece && (
        <div className="rounded-lg border border-amber-500/40 bg-card p-3 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {/* Enlarged Real-Stone Cutout Thumbnail */}
              <div className="w-24 h-16 rounded-md overflow-hidden border border-border bg-[#17191d] shrink-0 shadow-sm">
                <svg
                  viewBox={`${selectedPiece.x} ${selectedPiece.y} ${selectedPiece.width} ${selectedPiece.height}`}
                  className="w-full h-full block"
                  preserveAspectRatio="xMidYMid meet"
                >
                  {slabImageUrl ? (
                    <image
                      href={slabImageUrl}
                      x={0}
                      y={0}
                      width={slabL}
                      height={slabW}
                      preserveAspectRatio="xMidYMid slice"
                    />
                  ) : (
                    <rect
                      x={selectedPiece.x}
                      y={selectedPiece.y}
                      width={selectedPiece.width}
                      height={selectedPiece.height}
                      fill={selectedPiece.color}
                    />
                  )}
                </svg>
              </div>

              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                    {selectedPiece.pieceCode}
                  </span>
                  <span className="text-sm font-semibold text-foreground truncate">
                    {selectedPiece.label}
                  </span>
                  {selectedPiece.bookmatchTag && (
                    <span className="text-[11px] font-mono text-muted-foreground">
                      · {selectedPiece.bookmatchTag}
                    </span>
                  )}
                </div>
                {(() => {
                  const pieceSqFt = toSqFt(selectedPiece.width * selectedPiece.height, unit);
                  const pieceCost = Math.round(pieceSqFt * ratePerSqFt);
                  const edgeStats = calcPieceEdgeRftAndCost(selectedPiece, unit);
                  return (
                    <p className="text-xs text-muted-foreground font-mono tabular-nums">
                      {formatDim(selectedPiece.width)} × {formatDim(selectedPiece.height)} {unit} ·{' '}
                      {pieceSqFt.toFixed(2)} Sq.Ft · Rs {pieceCost.toLocaleString('en-US')}
                      {edgeStats.polishRft > 0
                        ? ` · پالش ${edgeStats.polishRft.toFixed(1)} RFT (Rs ${edgeStats.polishCostPKR.toLocaleString('en-US')})`
                        : ''}
                    </p>
                  );
                })()}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedPart && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onTogglePartRotation(selectedPart.id)}
                    className="h-7 px-2 text-xs gap-1"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>{selectedPart.allowRotation ? 'گھمانے کی اجازت' : 'رگ لاک ہے'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedPart.isBookmatchedPair ? 'default' : 'outline'}
                    onClick={() => onTogglePartBookmatch(selectedPart.id)}
                    className="h-7 px-2 text-xs"
                  >
                    بک میچ
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => onSelectPiece(null)}
                className="h-7 w-7"
                aria-label="Close piece inspector"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* 4-Side Edge Finishing Selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border">
            {EDGE_KEYS.map(({ key, labelUr, labelEn }) => {
              const current = selectedPiece.edgeFinishes?.[key] || 'none';
              return (
                <label key={key} className="space-y-1 text-[11px]">
                  <span className="flex items-center gap-1.5 text-muted-foreground font-medium">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full border border-border"
                      style={{
                        backgroundColor:
                          current === 'none' ? 'transparent' : EDGE_PROFILE_META[current].stroke,
                      }}
                    />
                    {labelUr} ({labelEn})
                  </span>
                  <select
                    value={current}
                    onChange={(e) => handlePieceEdgeChange(key, e.target.value as EdgeProfileType)}
                    className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                  >
                    {EDGE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {EDGE_PROFILE_META[opt].labelUr}
                        {EDGE_PROFILE_META[opt].ratePerRft > 0
                          ? ` (Rs ${EDGE_PROFILE_META[opt].ratePerRft}/RFT)`
                          : ''}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
