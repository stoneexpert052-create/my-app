'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Calculator,
  Camera,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Grid2x2,
  Lock,
  Plus,
  Receipt,
  RotateCw,
  Scissors,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Marble } from '@/lib/types';
import type { ChallanLoad } from '@/lib/challan-to-optimizer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import type {
  BillAdjustments,
  BillRow,
  CutPartInput,
  DefectZone,
  EdgeFinishes,
  OptimizationStrategy,
  OptimizationSummary,
  PlacedPiece,
  SavedOptimizerJob,
  StockSlabConfig,
  UnitType,
  UploadedSlabPhoto,
} from './types';
import {
  convertLinearValue,
  formatDim,
  generateCutSheetCsv,
  PART_PALETTE,
  QUICK_CUT_PRESETS,
  runSlabOptimization,
  STOCK_SLAB_TEXTURES,
  STRATEGY_META,
  toSqFt,
} from './optimizer-engine';
import { RealisticSlabCanvas } from './realistic-slab-canvas';
import { BookmatchStudio } from './bookmatch-studio';
import { CalculatorBridge } from './calculator-bridge';
import { TabularBill } from './tabular-bill';

export type StudioTabId = 'optimizer' | 'bookmatch' | 'calculators' | 'bill';

const SAVED_JOBS_STORAGE_KEY = 'stone_expert_saved_optimizer_jobs_v1';

export interface UnifiedCuttingStudioProps {
  marbles?: Marble[];
  portalMode?: 'admin' | 'supplier';
  businessName?: string;
  businessPhone?: string;
  initialChallanLoad?: ChallanLoad | null;
  onChallanLoadApplied?: () => void;
  onBack?: () => void;
  onSendToManualOrder?: (payload: {
    materialName: string;
    lotId: string;
    unit: UnitType;
    slabConfig: StockSlabConfig;
    parts: CutPartInput[];
    summary: OptimizationSummary;
  }) => void;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function UnifiedCuttingStudio({
  marbles = [],
  portalMode = 'admin',
  businessName,
  businessPhone,
  initialChallanLoad,
  onChallanLoadApplied,
  onBack,
  onSendToManualOrder,
}: UnifiedCuttingStudioProps) {
  const { toast } = useToast();
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const challanAppliedRef = useRef<string | null>(null);
  const nextPartSeqRef = useRef<number>(10);

  const [activeTab, setActiveTab] = useState<StudioTabId>('optimizer');
  const [unit, setUnit] = useState<UnitType>('in');
  const [strategy, setStrategy] = useState<OptimizationStrategy>('auto');

  // Stock slab configuration — realistic Calacatta default ready out of the box
  const [slabConfig, setSlabConfig] = useState<StockSlabConfig>(() => ({
    materialName: marbles[0]?.name || STOCK_SLAB_TEXTURES[0].labelEn,
    lotId: 'LOT-01',
    length: 110,
    width: 60,
    quantity: 4,
    kerf: 0.15,
    edgeTrim: 0.5,
    minOffcutLength: 12,
    minOffcutWidth: 12,
    ratePerSqFt: Number(marbles[0]?.variants?.[0]?.price) || STOCK_SLAB_TEXTURES[0].defaultRatePerSqFt,
    slabThicknessMm: 20,
  }));

  // Initial cut list ready to showcase photorealistic marble cutting immediately
  const [parts, setParts] = useState<CutPartInput[]>([
    {
      id: 'part-1',
      label: 'Counter Top (مین ٹاپ)',
      length: 84,
      width: 24,
      quantity: 1,
      allowRotation: false,
      priority: 'high',
      color: PART_PALETTE[0],
      edgeFinishes: { top: 'none', right: 'half_bullnose', bottom: 'half_bullnose', left: 'none' },
    },
    {
      id: 'part-2',
      label: 'Side Top / Vanity (سائیڈ ٹاپ)',
      length: 48,
      width: 24,
      quantity: 2,
      allowRotation: true,
      priority: 'normal',
      color: PART_PALETTE[1],
      edgeFinishes: { top: 'none', right: 'none', bottom: 'flat_polish', left: 'none' },
    },
    {
      id: 'part-3',
      label: 'Backsplash (بیک سلیش)',
      length: 54,
      width: 12,
      quantity: 2,
      allowRotation: true,
      priority: 'normal',
      color: PART_PALETTE[2],
    },
  ]);

  const [defectZones, setDefectZones] = useState<DefectZone[]>([]);
  const [selectedSlabIdx, setSelectedSlabIdx] = useState<number>(1);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [stoneSearch, setStoneSearch] = useState<string>('');
  const [showCatalogPicker, setShowCatalogPicker] = useState<boolean>(false);
  const [showCutSequence, setShowCutSequence] = useState<boolean>(false);
  const [showSavedDrawer, setShowSavedDrawer] = useState<boolean>(false);
  const [saveJobName, setSaveJobName] = useState<string>('');
  const [savedJobs, setSavedJobs] = useState<SavedOptimizerJob[]>([]);
  const [activeChallanInfo, setActiveChallanInfo] = useState<{
    orderId: string;
    customerName: string;
    source: string;
  } | null>(null);

  // Quick Add Part draft state
  const [newLabel, setNewLabel] = useState('');
  const [newLen, setNewLen] = useState('42');
  const [newWid, setNewWid] = useState('12');
  const [newQty, setNewQty] = useState('2');
  const [newRotate, setNewRotate] = useState(true);

  // Shared slab photo library (5 photorealistic stone textures always ready first!)
  const [photos, setPhotos] = useState<UploadedSlabPhoto[]>(() =>
    STOCK_SLAB_TEXTURES.map((t) => ({
      id: t.id,
      label: `${t.labelEn} (${t.labelUr})`,
      dataUrl: t.imageUrl,
      source: 'preset',
      edgeColor: t.edgeColor,
    }))
  );
  const [activePhotoId, setActivePhotoId] = useState<string | null>(STOCK_SLAB_TEXTURES[0].id);

  // Shared Bill state
  const [billRows, setBillRows] = useState<BillRow[]>([]);
  const [billAdjustments, setBillAdjustments] = useState<BillAdjustments>({
    discountType: 'pkr',
    discountValue: 0,
    cuttingCharges: 0,
    polishMoldingCharges: 0,
    loadingTransportCharges: 0,
    manualAdjustmentLabel: 'کمی بیشی (Manual Adjustment)',
    manualAdjustmentAmount: 0,
    advancePaid: 0,
  });

  // Load saved jobs from localStorage safely after hydration
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_JOBS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedOptimizerJob[];
        if (Array.isArray(parsed)) setSavedJobs(parsed);
      }
    } catch {
      // ignore storage read failure
    }
  }, []);

  // Apply incoming Challan Load from Orders / Delivery / Production Challan
  useEffect(() => {
    if (!initialChallanLoad) return;
    const key = `${initialChallanLoad.orderId}-${initialChallanLoad.source}-${initialChallanLoad.pieces.length}`;
    if (challanAppliedRef.current === key) return;
    challanAppliedRef.current = key;

    const loadedParts: CutPartInput[] =
      initialChallanLoad.pieces.length > 0
        ? initialChallanLoad.pieces.map((cp, idx) => ({
            id: `challan-${cp.id || idx}`,
            label: cp.label || `Piece ${idx + 1}`,
            length: convertLinearValue(cp.lengthIn, 'in', unit),
            width: convertLinearValue(cp.widthIn, 'in', unit),
            quantity: Math.max(1, cp.qty || 1),
            allowRotation: !cp.bookMatch,
            isBookmatchedPair: !!cp.bookMatch,
            priority: idx === 0 ? 'high' : 'normal',
            color: PART_PALETTE[idx % PART_PALETTE.length],
          }))
        : initialChallanLoad.roomLenFt && initialChallanLoad.roomWidFt
          ? [
              {
                id: 'challan-floor-room',
                label: `${initialChallanLoad.materialName || 'Floor'} Tile (24×24)`,
                length: convertLinearValue(24, 'in', unit),
                width: convertLinearValue(24, 'in', unit),
                quantity: Math.max(
                  1,
                  Math.ceil((initialChallanLoad.roomLenFt * initialChallanLoad.roomWidFt) / 4)
                ),
                allowRotation: !initialChallanLoad.bookMatch,
                isBookmatchedPair: initialChallanLoad.bookMatch,
                priority: 'normal',
                color: PART_PALETTE[0],
              },
            ]
          : [];

    if (loadedParts.length > 0) {
      setParts(loadedParts);
      setSlabConfig((prev) => ({
        ...prev,
        materialName: initialChallanLoad.materialName || prev.materialName,
      }));
      setActiveChallanInfo({
        orderId: initialChallanLoad.orderId,
        customerName: initialChallanLoad.customerName,
        source: initialChallanLoad.source,
      });
      setSelectedSlabIdx(1);
      setSelectedPieceId(null);
      setActiveTab('optimizer');
      toast({
        title: 'چالان سے سائز لوڈ ہو گئے',
        description: `${loadedParts.length} آئٹمز آرڈر #${initialChallanLoad.orderId.slice(-6)} سے کٹنگ ٹیبل پر آ گئے۔`,
      });
    }
    onChallanLoadApplied?.();
  }, [initialChallanLoad, onChallanLoadApplied, toast, unit]);

  // Run multi-strategy + defect-aware optimization live
  const summary = useMemo<OptimizationSummary>(
    () => runSlabOptimization(slabConfig, parts, unit, { strategy, defectZones }),
    [slabConfig, parts, unit, strategy, defectZones]
  );

  // Keep selectedSlabIdx in bounds
  const safeSlabIdx = Math.min(Math.max(1, selectedSlabIdx), Math.max(1, summary.slabs.length));
  const currentSlab = summary.slabs[safeSlabIdx - 1] || null;

  const activePhoto = photos.find((p) => p.id === activePhotoId) || photos[0] || null;
  const activePresetMeta = useMemo(
    () => STOCK_SLAB_TEXTURES.find((t) => t.id === activePhoto?.id) || null,
    [activePhoto]
  );

  const filteredMarbles = useMemo(() => {
    const q = stoneSearch.trim().toLowerCase();
    const list = marbles || [];
    if (!q) return list.slice(0, 12);
    return list
      .filter((m) => m.name.toLowerCase().includes(q) || (m.materialType || '').toLowerCase().includes(q))
      .slice(0, 12);
  }, [marbles, stoneSearch]);

  // Unit change converts all linear values smoothly
  const handleUnitChange = (nextUnit: UnitType) => {
    if (nextUnit === unit) return;
    setSlabConfig((prev) => ({
      ...prev,
      length: convertLinearValue(prev.length, unit, nextUnit),
      width: convertLinearValue(prev.width, unit, nextUnit),
      kerf: convertLinearValue(prev.kerf, unit, nextUnit),
      edgeTrim: convertLinearValue(prev.edgeTrim, unit, nextUnit),
      minOffcutLength: convertLinearValue(prev.minOffcutLength, unit, nextUnit),
      minOffcutWidth: convertLinearValue(prev.minOffcutWidth, unit, nextUnit),
    }));
    setParts((prev) =>
      prev.map((p) => ({
        ...p,
        length: convertLinearValue(p.length, unit, nextUnit),
        width: convertLinearValue(p.width, unit, nextUnit),
      }))
    );
    setDefectZones((prev) =>
      prev.map((d) => ({
        ...d,
        x: convertLinearValue(d.x, unit, nextUnit),
        y: convertLinearValue(d.y, unit, nextUnit),
        width: convertLinearValue(d.width, unit, nextUnit),
        height: convertLinearValue(d.height, unit, nextUnit),
      }))
    );
    setUnit(nextUnit);
  };

  // Select photorealistic stone swatch
  const handleSelectTexturePreset = (presetId: string) => {
    const preset = STOCK_SLAB_TEXTURES.find((t) => t.id === presetId);
    if (!preset) return;
    setActivePhotoId(preset.id);
    setSlabConfig((prev) => ({
      ...prev,
      materialName: preset.labelEn,
      ratePerSqFt: preset.defaultRatePerSqFt,
    }));
  };

  // Select catalog stone
  const handleSelectCatalogStone = (marble: Marble) => {
    const rate = Number(marble.variants?.[0]?.price) || slabConfig.ratePerSqFt;
    setSlabConfig((prev) => ({ ...prev, materialName: marble.name, ratePerSqFt: rate }));
    if (marble.imageUrl) {
      const catId = `catalog-${marble.id}`;
      setPhotos((prev) =>
        prev.some((p) => p.id === catId)
          ? prev
          : [{ id: catId, label: marble.name, dataUrl: marble.imageUrl, source: 'catalog' }, ...prev]
      );
      setActivePhotoId(catId);
    }
    setShowCatalogPicker(false);
    toast({ title: 'پتھر منتخب ہو گیا', description: `${marble.name} — Rs ${rate}/sq.ft` });
  };

  // Quick photo upload directly into active slab & Bookmatch Studio
  const handleQuickPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const id = `upload-${Date.now()}`;
      setPhotos((prev) => [
        { id, label: file.name.replace(/\.[^.]+$/, ''), dataUrl, source: 'upload' },
        ...prev,
      ]);
      setActivePhotoId(id);
      toast({ title: 'سلیب تصویر لگ گئی', description: 'اب کٹنگ ٹیبل اور بک میچ میں اصلی تصویر نظر آئے گی۔' });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Apply quick preset job
  const handleApplyPreset = (presetId: string) => {
    const preset = QUICK_CUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const newParts: CutPartInput[] = preset.parts.map((pt, i) => ({
      ...pt,
      id: `preset-${preset.id}-${i}-${nextPartSeqRef.current++}`,
      length: convertLinearValue(pt.length, 'in', unit),
      width: convertLinearValue(pt.width, 'in', unit),
      color: PART_PALETTE[i % PART_PALETTE.length],
    }));
    setParts(newParts);
    setSelectedSlabIdx(1);
    setSelectedPieceId(null);
    toast({ title: `${preset.labelUr} لوڈ ہو گیا`, description: `${newParts.length} پیس سائز شامل کیے گئے۔` });
  };

  // Part CRUD handlers
  const handleAddPart = () => {
    const l = Math.max(0.1, Number(newLen) || 0);
    const w = Math.max(0.1, Number(newWid) || 0);
    const q = Math.max(1, Math.floor(Number(newQty) || 1));
    if (l <= 0 || w <= 0) return;
    const seq = nextPartSeqRef.current++;
    const label = newLabel.trim() || `Cut Piece #${seq}`;
    setParts((prev) => [
      ...prev,
      {
        id: `part-${seq}`,
        label,
        length: l,
        width: w,
        quantity: q,
        allowRotation: newRotate,
        priority: 'normal',
        color: PART_PALETTE[prev.length % PART_PALETTE.length],
      },
    ]);
    setNewLabel('');
  };

  const handleUpdatePart = (id: string, patch: Partial<CutPartInput>) => {
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleRemovePart = (id: string) => {
    setParts((prev) => prev.filter((p) => p.id !== id));
    if (selectedPieceId?.startsWith(`${id}_`)) setSelectedPieceId(null);
  };

  const handleUpdatePartEdges = (partId: string, edges: EdgeFinishes) => {
    setParts((prev) => prev.map((p) => (p.id === partId ? { ...p, edgeFinishes: edges } : p)));
  };

  // Save / Load Jobs in localStorage
  const persistSavedJobs = (list: SavedOptimizerJob[]) => {
    setSavedJobs(list);
    try {
      localStorage.setItem(SAVED_JOBS_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // ignore quota error
    }
  };

  const handleSaveCurrentJob = () => {
    const name = saveJobName.trim() || `${slabConfig.materialName} (${parts.length} items)`;
    const job: SavedOptimizerJob = {
      id: `job-${Date.now()}`,
      name,
      savedAt: new Date().toISOString().slice(0, 10),
      unit,
      strategy,
      slabConfig,
      parts,
      defectZones,
      photoId: activePhotoId,
    };
    const next = [job, ...savedJobs].slice(0, 20);
    persistSavedJobs(next);
    setSaveJobName('');
    toast({ title: 'نقشہ محفوظ ہو گیا', description: `"${name}" بعد میں دوبارہ کھول سکتے ہیں۔` });
  };

  const handleLoadJob = (job: SavedOptimizerJob) => {
    setUnit(job.unit);
    setStrategy(job.strategy || 'auto');
    setSlabConfig(job.slabConfig);
    setParts(job.parts);
    setDefectZones(job.defectZones || []);
    if (job.photoId && photos.some((p) => p.id === job.photoId)) {
      setActivePhotoId(job.photoId);
    }
    setSelectedSlabIdx(1);
    setSelectedPieceId(null);
    setShowSavedDrawer(false);
    toast({ title: 'محفوظ شدہ نقشہ کھل گیا', description: job.name });
  };

  const handleDeleteJob = (jobId: string) => {
    persistSavedJobs(savedJobs.filter((j) => j.id !== jobId));
  };

  // Export CSV
  const handleExportCsv = () => {
    const csv = generateCutSheetCsv(summary, slabConfig, unit);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cutting-plan-${slabConfig.lotId || 'slab'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'CSV فائل ڈاؤن لوڈ ہو گئی' });
  };

  // Open printable Karigar Cut Sheet (in new clean Blob/iframe — zero popup blockers)
  const handlePrintCutSheet = () => {
    const printWin = document.createElement('iframe');
    printWin.style.position = 'fixed';
    printWin.style.right = '0';
    printWin.style.bottom = '0';
    printWin.style.width = '0';
    printWin.style.height = '0';
    printWin.style.border = '0';
    document.body.appendChild(printWin);

    const rowsHtml = summary.slabs
      .map(
        (sl) => `
      <div style="page-break-inside:avoid;margin-bottom:18px;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
        <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:8px;font-size:13px;">
          <span>SLAB #${sl.slabIndex} — ${escapeHtml(slabConfig.materialName)} (${formatDim(sl.slabLength)}×${formatDim(sl.slabWidth)} ${unit})</span>
          <span>Yield: ${sl.yieldPercent.toFixed(1)}% · Cut RFT: ${(sl.totalCutRft || 0).toFixed(1)} ft</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:11px;font-family:monospace;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;">Code</th>
              <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;">Piece</th>
              <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:right;">Size (${unit})</th>
              <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:right;">Sq.Ft</th>
              <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">Pos (X,Y)</th>
              <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">Note</th>
            </tr>
          </thead>
          <tbody>
            ${sl.placedPieces
              .map(
                (p) => `<tr>
                  <td style="border:1px solid #cbd5e1;padding:4px 6px;font-weight:700;">${escapeHtml(p.pieceCode)}</td>
                  <td style="border:1px solid #cbd5e1;padding:4px 6px;">${escapeHtml(p.label)}</td>
                  <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:right;">${formatDim(p.width)}×${formatDim(p.height)}</td>
                  <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:right;">${toSqFt(p.width * p.height, unit).toFixed(2)}</td>
                  <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">${formatDim(p.x)}, ${formatDim(p.y)}</td>
                  <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">${p.rotated ? 'Rotated' : 'Straight'}${p.bookmatchTag ? ` · ${escapeHtml(p.bookmatchTag)}` : ''}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
      )
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Karigar Cut Sheet</title></head>
      <body style="font-family:system-ui,-apple-system,sans-serif;padding:20px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:14px;">
          <div>
            <h2 style="margin:0;font-size:18px;">${escapeHtml(businessName || 'Stone Expert')} — Karigar Cut Sheet</h2>
            <p style="margin:2px 0 0;font-size:12px;color:#475569;">${escapeHtml(slabConfig.materialName)} · Lot ${escapeHtml(slabConfig.lotId)} · ${slabConfig.slabThicknessMm || 20}mm</p>
          </div>
          <div style="text-align:right;font-size:12px;font-family:monospace;">
            <div>Slabs: ${summary.totalSlabsUsed} · Yield: ${summary.overallYieldPercent.toFixed(1)}%</div>
            <div>Cut RFT: ${(summary.totalCutRft || 0).toFixed(1)} ft · Polish RFT: ${(summary.totalPolishRft || 0).toFixed(1)} ft</div>
          </div>
        </div>
        ${rowsHtml}
      </body></html>`;

    const doc = printWin.contentDocument || printWin.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        printWin.contentWindow?.focus();
        printWin.contentWindow?.print();
        setTimeout(() => document.body.removeChild(printWin), 1500);
      }, 200);
    }
  };

  // Send optimized slabs + cutting RFT + polish RFT straight into the Tabular Bill
  const handleSendPlanToBill = () => {
    const newRows: BillRow[] = [
      {
        id: `bill-slab-${Date.now()}`,
        description: `${slabConfig.materialName} — Full Slabs (${slabConfig.lotId})`,
        dimensions: `${summary.totalSlabsUsed} × (${formatDim(slabConfig.length)}×${formatDim(slabConfig.width)} ${unit}) · Yield ${summary.overallYieldPercent.toFixed(1)}%`,
        quantity: summary.totalSlabsUsed,
        areaSqFt: Number(summary.totalSlabAreaSqFt.toFixed(2)),
        ratePerSqFt: slabConfig.ratePerSqFt,
        rowAdjustment: 0,
        source: 'optimizer',
      },
    ];
    setBillRows((prev) => [...prev, ...newRows]);
    setBillAdjustments((prev) => ({
      ...prev,
      cuttingCharges: Math.round((summary.totalCutRft || 0) * 35),
      polishMoldingCharges: summary.estimatedPolishCostPKR || prev.polishMoldingCharges,
    }));
    setActiveTab('bill');
    toast({
      title: 'سلیبز اور پالش چارجز بل میں آ گئے',
      description: 'ٹیبل بل میں آپ اپنی مرضی سے کمی بیشی کر سکتے ہیں۔',
    });
  };

  const handleDirectSendToOrder = () => {
    if (!onSendToManualOrder) return;
    onSendToManualOrder({
      materialName: slabConfig.materialName,
      lotId: slabConfig.lotId,
      unit,
      slabConfig,
      parts,
      summary,
    });
  };

  const navTabs: Array<{ id: StudioTabId; labelUr: string; labelEn: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'optimizer', labelUr: 'سلیب کٹنگ', labelEn: 'Cutting Table', icon: Scissors },
    { id: 'bookmatch', labelUr: 'تصویر و بک میچ', labelEn: 'Bookmatch', icon: Grid2x2 },
    { id: 'calculators', labelUr: 'ایپ کیلکولیٹرز', labelEn: 'Calculators', icon: Calculator },
    { id: 'bill', labelUr: 'ٹیبل بل', labelEn: `Bill${billRows.length > 0 ? ` (${billRows.length})` : ''}`, icon: Receipt },
  ];

  return (
    <div className="space-y-4 min-w-0 max-w-full overflow-x-hidden">
      {/* Studio Top Bar — Clean Flat Single-Line Navigation */}
      <div className="rounded-xl border border-border bg-card p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBack}
              className="h-8 px-2.5 gap-1 shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">واپس</span>
            </Button>
          )}
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
              جدید ماربل کٹنگ اسٹوڈیو (Pro Cutting Studio)
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">
              {slabConfig.materialName} · {slabConfig.slabThicknessMm || 20}mm ·{' '}
              {STRATEGY_META[summary.strategyUsed || 'balanced'].labelUr}
            </p>
          </div>
        </div>

        {/* 4 Workspace Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors border ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-foreground border-border hover:bg-muted'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.labelUr}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Incoming Challan Banner (when loaded from an order) */}
      {activeChallanInfo && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs">
          <span className="font-medium text-amber-800 dark:text-amber-300">
            آرڈر #{activeChallanInfo.orderId.slice(-6)} ({activeChallanInfo.customerName}) کے چالان سے پیس لوڈ ہیں
          </span>
          <button
            type="button"
            onClick={() => setActiveChallanInfo(null)}
            className="text-xs underline text-muted-foreground hover:text-foreground"
          >
            بند کریں
          </button>
        </div>
      )}

      {/* TAB 1: PHOTOREALISTIC CUTTING OPTIMIZER */}
      {activeTab === 'optimizer' && (
        <div className="space-y-3 min-w-0">
          {/* Unboxed KPI Strip — Tabular Numerals, Zero Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <div className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] text-muted-foreground">سلیبز درکار</div>
              <div className="text-base font-bold font-mono tabular-nums text-foreground">
                {summary.totalSlabsUsed} / {summary.totalSlabsAvailable}
                {summary.extraSlabsNeeded > 0 && (
                  <span className="text-[11px] text-red-600 dark:text-red-400 ml-1">
                    (+{summary.extraSlabsNeeded})
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] text-muted-foreground">پتھر کا استعمال</div>
              <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {summary.overallYieldPercent.toFixed(1)}%
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] text-muted-foreground">ویسٹ / ضیاع</div>
              <div className="text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {summary.overallWastePercent.toFixed(1)}%
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] text-muted-foreground">کٹائی لمبائی (RFT)</div>
              <div className="text-base font-bold font-mono tabular-nums text-foreground">
                {(summary.totalCutRft || 0).toFixed(1)} ft
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] text-muted-foreground">پالش / گولا (RFT)</div>
              <div className="text-base font-bold font-mono tabular-nums text-foreground">
                {(summary.totalPolishRft || 0).toFixed(1)} ft
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] text-muted-foreground">کل سلیب لاگت</div>
              <div className="text-base font-bold font-mono tabular-nums text-foreground">
                Rs {summary.estimatedTotalSlabCostPKR.toLocaleString('en-US')}
              </div>
            </div>
          </div>

          {/* Photorealistic Marble Texture Swatch Strip + Quick Actions */}
          <div className="rounded-lg border border-border bg-card p-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
              <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap shrink-0">
                اصلی پتھر:
              </span>
              {STOCK_SLAB_TEXTURES.map((preset) => {
                const isSelected = activePhoto?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectTexturePreset(preset.id)}
                    className={`flex items-center gap-1.5 h-8 pl-1 pr-2 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    <img
                      src={preset.imageUrl}
                      alt={preset.labelEn}
                      className="w-6 h-6 rounded object-cover border border-border shrink-0"
                    />
                    <span>{preset.labelEn}</span>
                  </button>
                );
              })}

              <input
                ref={quickPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleQuickPhotoUpload}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => quickPhotoInputRef.current?.click()}
                className="h-8 px-2.5 text-[11px] gap-1 shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>اپنی تصویر</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowCatalogPicker((v) => !v)}
                className="h-8 px-2.5 text-[11px] gap-1 shrink-0"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>کیٹلاگ پتھر</span>
              </Button>
            </div>

            {/* Save / Open Job History */}
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowSavedDrawer((v) => !v)}
                className="h-8 px-2.5 text-[11px] gap-1"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>محفوظ ({savedJobs.length})</span>
              </Button>
            </div>
          </div>

          {/* Inline Catalog Stone Picker */}
          {showCatalogPicker && (
            <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <Input
                  value={stoneSearch}
                  onChange={(e) => setStoneSearch(e.target.value)}
                  placeholder="پتھر کا نام لکھیں (e.g. Ziarat, Black, Granite)..."
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowCatalogPicker(false)}
                  className="h-8 text-xs shrink-0"
                >
                  بند کریں
                </Button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                {filteredMarbles.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectCatalogStone(m)}
                    className="flex items-center gap-2 p-1.5 rounded-md border border-border bg-background hover:bg-muted text-left transition-colors"
                  >
                    {m.imageUrl ? (
                      <img
                        src={m.imageUrl}
                        alt={m.name}
                        className="w-8 h-8 rounded object-cover shrink-0 border border-border"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded bg-muted shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium truncate text-foreground">{m.name}</div>
                      <div className="text-[10px] font-mono text-muted-foreground">
                        Rs {Number(m.variants?.[0]?.price) || 0}/ft²
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Inline Saved Jobs Drawer */}
          {showSavedDrawer && (
            <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={saveJobName}
                  onChange={(e) => setSaveJobName(e.target.value)}
                  placeholder="اس نقشے کا نام لکھیں (مثلاً: ڈی ایچ اے کچن ٹاپ)..."
                  className="h-8 text-xs flex-1 min-w-[200px]"
                />
                <Button type="button" size="sm" onClick={handleSaveCurrentJob} className="h-8 gap-1 text-xs">
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>ابھی محفوظ کریں</span>
                </Button>
              </div>
              {savedJobs.length === 0 ? (
                <p className="text-xs text-muted-foreground">ابھی تک کوئی نقشہ محفوظ نہیں کیا گیا۔</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                  {savedJobs.map((job) => (
                    <div
                      key={job.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-md border border-border bg-background"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadJob(job)}
                        className="min-w-0 text-left flex-1 hover:underline"
                      >
                        <div className="text-xs font-semibold truncate">{job.name}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">
                          {job.savedAt} · {job.parts.length} پیس · {job.unit}
                        </div>
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteJob(job.id)}
                        className="h-7 w-7 text-destructive shrink-0"
                        aria-label="Delete saved job"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MAIN WORKSPACE GRID: Cutting Table Canvas + Easy Control Rail */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start min-w-0">
            {/* LEFT / CENTER (8 cols): REALISTIC MARBLE SLAB CUTTING TABLE */}
            <div className="xl:col-span-8 space-y-3 min-w-0">
              {/* Quick Strategy, Presets & Unit Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value as OptimizationStrategy)}
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground"
                    aria-label="Optimization strategy"
                  >
                    {(Object.keys(STRATEGY_META) as OptimizationStrategy[]).map((st) => (
                      <option key={st} value={st}>
                        {STRATEGY_META[st].labelUr} ({STRATEGY_META[st].labelEn})
                      </option>
                    ))}
                  </select>

                  <select
                    value={slabConfig.slabThicknessMm || 20}
                    onChange={(e) =>
                      setSlabConfig((prev) => ({ ...prev, slabThicknessMm: Number(e.target.value) }))
                    }
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs font-mono text-foreground"
                    aria-label="Slab thickness"
                  >
                    <option value={18}>18mm</option>
                    <option value={20}>20mm</option>
                    <option value={30}>30mm</option>
                  </select>

                  <div className="flex items-center rounded-md border border-border overflow-hidden">
                    {(['in', 'ft', 'cm', 'mm'] as UnitType[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => handleUnitChange(u)}
                        className={`h-8 px-2 text-[11px] font-mono font-semibold transition-colors ${
                          unit === u
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
                  {QUICK_CUT_PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => handleApplyPreset(pr.id)}
                      className="h-7 px-2 rounded-md border border-border bg-card hover:bg-muted text-[11px] font-medium whitespace-nowrap shrink-0 text-foreground"
                    >
                      {pr.labelUr}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unplaced Pieces Alert */}
              {summary.unplacedPieces.length > 0 && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      {summary.unplacedPieces.length} پیس سلیب پر فٹ نہیں ہو سکے:
                    </div>
                    <div className="text-[11px]">
                      {summary.unplacedPieces
                        .slice(0, 4)
                        .map((up) => `${up.label} (${formatDim(up.length)}×${formatDim(up.width)} ${unit})`)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
              )}

              {/* Multi-Slab Mini Thumbnail Strip */}
              {summary.slabs.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {summary.slabs.map((sl) => {
                    const active = sl.slabIndex === safeSlabIdx;
                    return (
                      <button
                        key={sl.slabIndex}
                        type="button"
                        onClick={() => {
                          setSelectedSlabIdx(sl.slabIndex);
                          setSelectedPieceId(null);
                        }}
                        className={`flex items-center gap-2 p-1.5 rounded-lg border shrink-0 transition-colors ${
                          active
                            ? 'border-amber-500 bg-amber-500/10'
                            : 'border-border bg-card hover:bg-muted'
                        }`}
                      >
                        <div className="w-14 h-9 rounded bg-[#17191d] border border-border/50 overflow-hidden shrink-0">
                          <svg viewBox={`0 0 ${sl.slabLength} ${sl.slabWidth}`} className="w-full h-full">
                            {sl.placedPieces.map((p) => (
                              <rect
                                key={p.instanceId}
                                x={p.x}
                                y={p.y}
                                width={p.width}
                                height={p.height}
                                fill={p.color}
                                opacity={0.9}
                                stroke="#0f172a"
                                strokeWidth={sl.slabLength * 0.008}
                              />
                            ))}
                          </svg>
                        </div>
                        <div className="text-left pr-1">
                          <div className="text-[11px] font-bold font-mono">SLAB #{sl.slabIndex}</div>
                          <div className="text-[10px] font-mono tabular-nums text-muted-foreground">
                            {sl.yieldPercent.toFixed(0)}% · {sl.placedPieces.length} pcs
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* THE PHOTOREALISTIC STONE CUTTING CANVAS */}
              {currentSlab ? (
                <RealisticSlabCanvas
                  slab={currentSlab}
                  unit={unit}
                  slabThicknessMm={slabConfig.slabThicknessMm || 20}
                  materialName={slabConfig.materialName}
                  ratePerSqFt={slabConfig.ratePerSqFt}
                  slabImageUrl={activePhoto?.dataUrl || null}
                  edgeColor={activePresetMeta?.edgeColor || activePhoto?.edgeColor || '#8c857b'}
                  edgeHighlight={activePresetMeta?.edgeHighlight || '#c7c1b7'}
                  baseColor={activePresetMeta?.baseColor || '#c4beb3'}
                  defectZones={defectZones}
                  onAddDefectZone={(z) => setDefectZones((prev) => [...prev, z])}
                  onRemoveDefectZone={(id) => setDefectZones((prev) => prev.filter((d) => d.id !== id))}
                  onClearSlabDefects={() =>
                    setDefectZones((prev) =>
                      prev.filter((d) => d.slabIndex && d.slabIndex !== currentSlab.slabIndex)
                    )
                  }
                  onUpdatePartEdges={handleUpdatePartEdges}
                  onTogglePartRotation={(partId) =>
                    setParts((prev) =>
                      prev.map((p) => (p.id === partId ? { ...p, allowRotation: !p.allowRotation } : p))
                    )
                  }
                  onTogglePartBookmatch={(partId) =>
                    setParts((prev) =>
                      prev.map((p) =>
                        p.id === partId
                          ? { ...p, isBookmatchedPair: !p.isBookmatchedPair, allowRotation: p.isBookmatchedPair ? p.allowRotation : false }
                          : p
                      )
                    )
                  }
                  parts={parts}
                  selectedPieceId={selectedPieceId}
                  onSelectPiece={(p: PlacedPiece | null) => setSelectedPieceId(p ? p.instanceId : null)}
                  onExportCsv={handleExportCsv}
                  onPrintSheet={handlePrintCutSheet}
                />
              ) : (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  بائیں یا نیچے والے فارم میں سلیب اور کٹنگ پیس کا سائز لکھیں تاکہ نقشہ تیار ہو سکے۔
                </div>
              )}

              {/* Primary Transfer Action Row + Collapsible Cut List */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCutSequence((v) => !v)}
                  className="h-8 px-3 rounded-md border border-border bg-card hover:bg-muted text-xs font-medium flex items-center gap-1.5"
                >
                  {showCutSequence ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  <span>
                    کٹنگ لسٹ اور ترتیب ({currentSlab?.cutSteps?.length || 0} کٹس)
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleSendPlanToBill}
                    className="h-8 text-xs gap-1.5"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>ٹیبل بل میں بھیجیں</span>
                  </Button>
                  {onSendToManualOrder && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleDirectSendToOrder}
                      className="h-8 text-xs gap-1.5"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>مینوئل آرڈر میں شامل کریں</span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Expandable Step-by-Step Saw Cut Table */}
              {showCutSequence && currentSlab && (
                <div className="rounded-lg border border-border bg-card overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">#</th>
                        <th className="px-3 py-2 text-left font-medium">کٹ کی سمت</th>
                        <th className="px-3 py-2 text-left font-medium">تفصیل</th>
                        <th className="px-3 py-2 text-right font-medium">لمبائی ({unit})</th>
                        <th className="px-3 py-2 text-right font-medium">فٹ (RFT)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border font-mono tabular-nums">
                      {(currentSlab.cutSteps || []).map((cs) => (
                        <tr key={cs.stepNumber} className="hover:bg-muted/30">
                          <td className="px-3 py-1.5 font-bold">{cs.stepNumber}</td>
                          <td className="px-3 py-1.5 font-sans">
                            {cs.axis === 'horizontal' ? 'افقی (Rip)' : 'عمودی (Cross)'}
                          </td>
                          <td className="px-3 py-1.5 font-sans text-muted-foreground">{cs.note}</td>
                          <td className="px-3 py-1.5 text-right">{formatDim(cs.lengthInUnit)}</td>
                          <td className="px-3 py-1.5 text-right font-semibold">{cs.lengthFt.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* RIGHT RAIL (4 cols): SLAB CONFIG + EASY CUT LIST */}
            <div className="xl:col-span-4 space-y-3 min-w-0">
              {/* Stock Slab Size & Blade Card */}
              <div className="rounded-xl border border-border bg-card p-3 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
                  <span className="text-xs font-bold text-foreground">
                    سلیب کا سائز اور بلیڈ سیٹنگ
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                    {toSqFt(slabConfig.length * slabConfig.width, unit).toFixed(1)} ft²/slab
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">لمبائی ({unit})</Label>
                    <Input
                      type="number"
                      min={1}
                      value={slabConfig.length}
                      onChange={(e) =>
                        setSlabConfig((prev) => ({ ...prev, length: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">چوڑائی ({unit})</Label>
                    <Input
                      type="number"
                      min={1}
                      value={slabConfig.width}
                      onChange={(e) =>
                        setSlabConfig((prev) => ({ ...prev, width: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">سلیب تعداد</Label>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={slabConfig.quantity}
                      onChange={(e) =>
                        setSlabConfig((prev) => ({ ...prev, quantity: Number(e.target.value) || 1 }))
                      }
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">ریٹ (Rs/ft²)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={slabConfig.ratePerSqFt}
                      onChange={(e) =>
                        setSlabConfig((prev) => ({ ...prev, ratePerSqFt: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">بلیڈ کٹ ({unit})</Label>
                    <Input
                      type="number"
                      min={0}
                      step={0.05}
                      value={slabConfig.kerf}
                      onChange={(e) =>
                        setSlabConfig((prev) => ({ ...prev, kerf: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">کنارہ کٹنگ ({unit})</Label>
                    <Input
                      type="number"
                      min={0}
                      step={0.25}
                      value={slabConfig.edgeTrim}
                      onChange={(e) =>
                        setSlabConfig((prev) => ({ ...prev, edgeTrim: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Easy Add Cut Part Card */}
              <div className="rounded-xl border border-border bg-card p-3 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-border">
                  <span className="text-xs font-bold text-foreground">
                    کٹنے والے ٹکڑے ({summary.totalPiecesPlaced} / {summary.totalPiecesRequested})
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                    {summary.totalUsedAreaSqFt.toFixed(1)} ft²
                  </span>
                </div>

                {/* Quick Add Row */}
                <div className="space-y-2 pb-2 border-b border-border">
                  <Input
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="نام (مثلاً: کچن ٹاپ، سیڑھی ٹپہ)"
                    className="h-8 text-xs"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    <Input
                      type="number"
                      value={newLen}
                      onChange={(e) => setNewLen(e.target.value)}
                      placeholder={`L (${unit})`}
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                    <Input
                      type="number"
                      value={newWid}
                      onChange={(e) => setNewWid(e.target.value)}
                      placeholder={`W (${unit})`}
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                    <Input
                      type="number"
                      min={1}
                      value={newQty}
                      onChange={(e) => setNewQty(e.target.value)}
                      placeholder="Qty"
                      className="h-8 text-xs font-mono tabular-nums"
                    />
                    <Button type="button" size="sm" onClick={handleAddPart} className="h-8 text-xs gap-1 px-2">
                      <Plus className="h-3.5 w-3.5" />
                      <span>شامل</span>
                    </Button>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRotate}
                      onChange={(e) => setNewRotate(e.target.checked)}
                      className="accent-primary"
                    />
                    <span>90° گھمانے کی اجازت (زیادہ بچت کے لیے)</span>
                  </label>
                </div>

                {/* Cut Parts List */}
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                  {parts.map((p) => {
                    const partAreaSqFt = toSqFt(p.length * p.width * p.quantity, unit);
                    return (
                      <div
                        key={p.id}
                        className="rounded-lg border border-border bg-background p-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: p.color }}
                            />
                            <input
                              type="text"
                              value={p.label}
                              onChange={(e) => handleUpdatePart(p.id, { label: e.target.value })}
                              className="text-xs font-medium bg-transparent border-0 outline-none w-full min-w-0 truncate text-foreground"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemovePart(p.id)}
                            className="text-muted-foreground hover:text-destructive p-0.5 shrink-0"
                            aria-label="Remove piece"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            value={p.length}
                            onChange={(e) =>
                              handleUpdatePart(p.id, { length: Math.max(0.1, Number(e.target.value) || 0) })
                            }
                            className="h-7 text-[11px] font-mono tabular-nums px-1.5"
                          />
                          <span className="text-[11px] text-muted-foreground">×</span>
                          <Input
                            type="number"
                            value={p.width}
                            onChange={(e) =>
                              handleUpdatePart(p.id, { width: Math.max(0.1, Number(e.target.value) || 0) })
                            }
                            className="h-7 text-[11px] font-mono tabular-nums px-1.5"
                          />
                          <span className="text-[11px] text-muted-foreground">×</span>
                          <Input
                            type="number"
                            min={1}
                            value={p.quantity}
                            onChange={(e) =>
                              handleUpdatePart(p.id, {
                                quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                              })
                            }
                            className="h-7 w-14 text-[11px] font-mono tabular-nums px-1.5"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdatePart(p.id, { allowRotation: !p.allowRotation })
                              }
                              className={`h-5 px-1.5 rounded border flex items-center gap-0.5 ${
                                p.allowRotation
                                  ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10'
                                  : 'border-border text-muted-foreground'
                              }`}
                            >
                              {p.allowRotation ? (
                                <>
                                  <RotateCw className="h-2.5 w-2.5" />
                                  <span>Rotate</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="h-2.5 w-2.5" />
                                  <span>Vein Lock</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdatePart(p.id, {
                                  isBookmatchedPair: !p.isBookmatchedPair,
                                  allowRotation: p.isBookmatchedPair ? p.allowRotation : false,
                                })
                              }
                              className={`h-5 px-1.5 rounded border ${
                                p.isBookmatchedPair
                                  ? 'border-amber-500/50 text-amber-700 dark:text-amber-300 bg-amber-500/10'
                                  : 'border-border text-muted-foreground'
                              }`}
                            >
                              BM
                            </button>
                          </div>
                          <span className="font-mono tabular-nums">{partAreaSqFt.toFixed(1)} ft²</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PHOTO UPLOAD & BOOKMATCH STUDIO */}
      {activeTab === 'bookmatch' && (
        <BookmatchStudio
          marbles={marbles}
          photos={photos}
          activePhotoId={activePhotoId}
          onAddPhoto={(photo) => {
            setPhotos((prev) => [photo, ...prev]);
            setActivePhotoId(photo.id);
          }}
          onRemovePhoto={(id) => {
            setPhotos((prev) => prev.filter((p) => p.id !== id));
            if (activePhotoId === id) {
              setActivePhotoId(photos.find((p) => p.id !== id)?.id || null);
            }
          }}
          onSelectPhoto={(id) => setActivePhotoId(id)}
          slabLength={slabConfig.length}
          slabWidth={slabConfig.width}
          unit={unit}
          onAddBookmatchParts={(newParts) => {
            setParts((prev) => [...prev, ...newParts]);
            toast({ title: 'بک میچ پیس کٹنگ لسٹ میں شامل ہو گئے' });
          }}
          onApplyToSlabAndOpenCutter={() => setActiveTab('optimizer')}
        />
      )}

      {/* TAB 3: BUILT-IN APP CALCULATORS */}
      {activeTab === 'calculators' && (
        <CalculatorBridge
          marbles={marbles}
          activeMaterialName={slabConfig.materialName}
          activeRatePerSqFt={slabConfig.ratePerSqFt}
          unit={unit}
          onAddCutParts={(newParts) => {
            setParts((prev) => [...prev, ...newParts]);
            setActiveTab('optimizer');
          }}
          onAddBillRow={(newRow) => {
            setBillRows((prev) => [...prev, newRow]);
          }}
          onOpenBillTab={() => setActiveTab('bill')}
        />
      )}

      {/* TAB 4: EDITABLE TABULAR BILL WITH MANUAL +/- ADJUSTMENTS */}
      {activeTab === 'bill' && (
        <TabularBill
          portalMode={portalMode}
          businessName={businessName || 'Stone Expert'}
          businessPhone={businessPhone}
          rows={billRows}
          setRows={setBillRows}
          adjustments={billAdjustments}
          setAdjustments={setBillAdjustments}
          slabConfig={slabConfig}
          parts={parts}
          summary={summary}
          unit={unit}
          onSendToManualOrder={onSendToManualOrder}
        />
      )}
    </div>
  );
}
