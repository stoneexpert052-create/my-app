'use client';

import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  FlipHorizontal,
  FlipVertical,
  Grid2x2,
  ImagePlus,
  Layers,
  Plus,
  RefreshCw,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import type { Marble } from '@/lib/types';
import type { CutPartInput, UnitType, UploadedSlabPhoto } from './types';
import { formatDim, PART_PALETTE, toSqFt } from './optimizer-engine';

export type BookmatchLayoutMode = '2way_h' | '2way_v' | '4way_quad' | 'slip_h';

interface BookmatchStudioProps {
  marbles: Marble[];
  photos: UploadedSlabPhoto[];
  activePhotoId: string | null;
  onAddPhoto: (photo: UploadedSlabPhoto) => void;
  onRemovePhoto: (id: string) => void;
  onSelectPhoto: (id: string) => void;
  slabLength: number;
  slabWidth: number;
  unit: UnitType;
  onAddBookmatchParts: (parts: CutPartInput[]) => void;
  onApplyToSlabAndOpenCutter: () => void;
}

async function compressFileToDataUrl(file: File, maxDim = 1400, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function BookmatchStudio({
  marbles,
  photos,
  activePhotoId,
  onAddPhoto,
  onRemovePhoto,
  onSelectPhoto,
  slabLength,
  slabWidth,
  unit,
  onAddBookmatchParts,
  onApplyToSlabAndOpenCutter,
}: BookmatchStudioProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<BookmatchLayoutMode>('4way_quad');
  const [invertMirror, setInvertMirror] = useState(false);
  const [showSeam, setShowSeam] = useState(true);
  const [zoom, setZoom] = useState(108);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [panelLength, setPanelLength] = useState<number>(slabLength > 0 ? Math.round(slabLength / 2) : 48);
  const [panelWidth, setPanelWidth] = useState<number>(slabWidth > 0 ? Math.round(slabWidth) : 36);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const activePhoto = photos.find((p) => p.id === activePhotoId) || photos[0] || null;

  const filteredMarbles = React.useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const withImgs = marbles.filter((m) => !!m.imageUrl);
    if (!q) return withImgs.slice(0, 12);
    return withImgs
      .filter((m) => m.name.toLowerCase().includes(q) || (m.materialType || '').toLowerCase().includes(q))
      .slice(0, 12);
  }, [marbles, catalogSearch]);

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      let lastId: string | null = null;
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await compressFileToDataUrl(file);
        const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        onAddPhoto({
          id,
          label: file.name.replace(/\.[^.]+$/, '').slice(0, 32) || 'Uploaded Slab',
          dataUrl,
          source: 'upload',
        });
        lastId = id;
      }
      if (lastId) {
        onSelectPhoto(lastId);
        toast({
          title: 'سلیب تصویر اپلوڈ ہو گئی',
          description: 'اب بک میچ ملائیں یا سلیب کٹنگ پر استعمال کریں۔',
        });
      }
    } catch {
      toast({
        variant: 'destructive',
        title: 'تصویر اپلوڈ نہیں ہو سکی',
        description: 'براہ کرم JPG یا PNG تصویر منتخب کریں۔',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePickCatalogPhoto = (marble: Marble) => {
    if (!marble.imageUrl) return;
    const existing = photos.find((p) => p.dataUrl === marble.imageUrl);
    if (existing) {
      onSelectPhoto(existing.id);
      return;
    }
    const id = `cat-${marble.id}-${Date.now()}`;
    onAddPhoto({
      id,
      label: marble.name,
      dataUrl: marble.imageUrl,
      source: 'catalog',
    });
    onSelectPhoto(id);
  };

  const resetTransforms = () => {
    setZoom(108);
    setOffsetX(0);
    setOffsetY(0);
    setRotation(0);
    setInvertMirror(false);
  };

  const getTileConfig = (): Array<{
    key: string;
    label: string;
    scaleX: number;
    scaleY: number;
  }> => {
    const flip = invertMirror ? -1 : 1;
    if (mode === '2way_h') {
      return [
        { key: 'a', label: 'A', scaleX: flip, scaleY: 1 },
        { key: 'b', label: 'B (Mirror)', scaleX: -flip, scaleY: 1 },
      ];
    }
    if (mode === '2way_v') {
      return [
        { key: 'a', label: 'A (Top)', scaleX: 1, scaleY: flip },
        { key: 'b', label: 'B (Mirror)', scaleX: 1, scaleY: -flip },
      ];
    }
    if (mode === 'slip_h') {
      return [
        { key: 'a', label: 'A', scaleX: 1, scaleY: 1 },
        { key: 'b', label: 'B (Slip)', scaleX: 1, scaleY: 1 },
      ];
    }
    // 4way_quad diamond bookmatch
    return [
      { key: 'tl', label: '1', scaleX: flip, scaleY: 1 },
      { key: 'tr', label: '2', scaleX: -flip, scaleY: 1 },
      { key: 'bl', label: '3', scaleX: flip, scaleY: -1 },
      { key: 'br', label: '4', scaleX: -flip, scaleY: -1 },
    ];
  };

  const handleDownloadBookmatchPng = async () => {
    if (!activePhoto) return;
    setDownloading(true);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error('Image load failed'));
        img.src = activePhoto.dataUrl;
      });

      const cols = mode === '2way_v' ? 1 : 2;
      const rows = mode === '2way_h' || mode === 'slip_h' ? 1 : 2;
      const tileW = 700;
      const tileH = 460;
      const canvas = document.createElement('canvas');
      canvas.width = cols * tileW;
      canvas.height = rows * tileH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const tiles = getTileConfig();
      const zoomFactor = zoom / 100;
      const rad = (rotation * Math.PI) / 180;

      tiles.forEach((tile, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const tx = col * tileW;
        const ty = row * tileH;

        ctx.save();
        ctx.beginPath();
        ctx.rect(tx, ty, tileW, tileH);
        ctx.clip();

        ctx.translate(tx + tileW / 2, ty + tileH / 2);
        ctx.scale(tile.scaleX, tile.scaleY);
        ctx.rotate(rad);

        const imgAspect = img.width / Math.max(1, img.height);
        const boxAspect = tileW / tileH;
        let drawW = tileW * zoomFactor;
        let drawH = tileH * zoomFactor;
        if (imgAspect > boxAspect) {
          drawW = drawH * imgAspect;
        } else {
          drawH = drawW / imgAspect;
        }
        const dx = (offsetX / 100) * tileW;
        const dy = (offsetY / 100) * tileH;
        ctx.drawImage(img, -drawW / 2 + dx, -drawH / 2 + dy, drawW, drawH);
        ctx.restore();
      });

      if (showSeam) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 3;
        if (cols === 2) {
          ctx.beginPath();
          ctx.moveTo(tileW, 0);
          ctx.lineTo(tileW, canvas.height);
          ctx.stroke();
        }
        if (rows === 2) {
          ctx.beginPath();
          ctx.moveTo(0, tileH);
          ctx.lineTo(canvas.width, tileH);
          ctx.stroke();
        }
      }

      const link = document.createElement('a');
      link.download = `bookmatch-${mode}-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();

      toast({
        title: 'بک میچ تصویر ڈاؤن لوڈ ہو گئی',
        description: 'PNG فائل محفوظ ہو چکی ہے۔',
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'ڈاؤن لوڈ میں مسئلہ',
        description: 'اپنی ڈیوائس سے اپلوڈ کردہ تصویر فوری ڈاؤن لوڈ ہوتی ہے۔',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleSendToCutList = () => {
    const qty = mode === '4way_quad' ? 4 : 2;
    const len = Math.max(6, Number(panelLength) || 48);
    const wid = Math.max(6, Number(panelWidth) || 36);
    const labelMap: Record<BookmatchLayoutMode, string> = {
      '2way_h': '2-Way Bookmatch Panel (بائیں-دائیں)',
      '2way_v': '2-Way Vertical Bookmatch (اوپر-نیچے)',
      '4way_quad': '4-Way Diamond Bookmatch Panel (ڈائمنڈ)',
      slip_h: 'Slip-Match Panel (سادہ جوڑ)',
    };
    const part: CutPartInput = {
      id: `bm-${Date.now()}`,
      label: `${activePhoto?.label ? `${activePhoto.label} — ` : ''}${labelMap[mode]}`,
      length: len,
      width: wid,
      quantity: qty,
      allowRotation: false,
      isBookmatchedPair: mode !== 'slip_h',
      installZone: 'wall',
      priority: 'high',
      color: PART_PALETTE[0],
    };
    onAddBookmatchParts([part]);
    toast({
      title: `${qty} بک میچ پینلز کٹنگ لسٹ میں شامل ہو گئے`,
      description: `${formatDim(len)} × ${formatDim(wid)} ${unit} (${qty} پیس)`,
    });
  };

  const tiles = getTileConfig();
  const isTwoCol = mode !== '2way_v';
  const totalBookmatchArea =
    toSqFt((Math.max(1, panelLength) * Math.max(1, panelWidth)) * tiles.length, unit);

  return (
    <div className="w-full max-w-full min-w-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* LEFT PANEL: Photo Upload + Gallery + Controls */}
      <div className="lg:col-span-4 min-w-0 space-y-3">
        {/* Upload Slab Photos Box */}
        <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Camera className="h-4 w-4 text-amber-500 shrink-0" />
              <span>سلیب تصویر اپلوڈ (Upload Slab Photos)</span>
            </h3>
            <span className="text-xs text-muted-foreground tabular-nums">
              {photos.length} photos
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleUploadFiles(e.target.files)}
          />

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="h-10 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs gap-1.5 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>{uploading ? 'اپلوڈ ہو رہی ہے...' : 'تصویر اپلوڈ کریں'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onApplyToSlabAndOpenCutter}
              disabled={!activePhoto}
              className="h-10 text-xs font-semibold gap-1.5 whitespace-nowrap"
            >
              <Scissors className="h-3.5 w-3.5 shrink-0" />
              <span>سلیب پر لگائیں</span>
            </Button>
          </div>

          {/* Uploaded Gallery Thumbnails */}
          {photos.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-muted-foreground">
                منتخب / اپلوڈ شدہ تصاویر (کلک کریں):
              </p>
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo) => {
                  const selected = activePhoto?.id === photo.id;
                  return (
                    <div
                      key={photo.id}
                      className={`group relative rounded-lg overflow-hidden border-2 transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-500'
                          : 'border-border hover:border-amber-500/50'
                      }`}
                      onClick={() => onSelectPhoto(photo.id)}
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.label}
                        className="w-full h-14 object-cover block"
                      />
                      {selected && (
                        <div className="absolute top-1 left-1 w-4 h-4 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center">
                          <Check className="h-2.5 w-2.5" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemovePhoto(photo.id);
                        }}
                        className="absolute top-1 right-1 w-5 h-5 rounded bg-slate-950/80 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                        title="Remove photo"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                      <div className="px-1 py-0.5 bg-slate-950/80 text-[10px] text-slate-200 truncate">
                        {photo.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pick from Live Catalog */}
          {marbles.length > 0 && (
            <div className="pt-2 border-t border-border space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  یا کیٹلاگ سے سلیب تصویر چنیں:
                </span>
              </div>
              <Input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="پتھر تلاش کریں (مثلاً Ziarat, Black Gold)..."
                className="h-8 text-xs"
              />
              <div className="grid grid-cols-4 gap-1.5 max-h-28 overflow-y-auto pr-0.5">
                {filteredMarbles.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handlePickCatalogPhoto(m)}
                    className="rounded-md overflow-hidden border border-border hover:border-amber-500 text-left transition-colors"
                    title={m.name}
                  >
                    <img
                      src={m.imageUrl}
                      alt={m.name}
                      className="w-full h-10 object-cover block"
                      loading="lazy"
                    />
                    <span className="block px-1 py-0.5 text-[9px] truncate text-foreground">
                      {m.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Vein Seam Alignment Sliders */}
        <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-foreground">
              رگیں / جوڑ سیٹنگ (Seam &amp; Vein Align)
            </h4>
            <button
              type="button"
              onClick={resetTransforms}
              className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
            >
              <RefreshCw className="h-3 w-3" />
              <span>ری سیٹ</span>
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-muted-foreground">زوم (Zoom)</span>
                <span className="font-mono tabular-nums font-semibold">{zoom}%</span>
              </div>
              <input
                type="range"
                min={100}
                max={220}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-muted-foreground">بائیں / دائیں (Horizontal Shift)</span>
                <span className="font-mono tabular-nums font-semibold">{offsetX}%</span>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-muted-foreground">اوپر / نیچے (Vertical Shift)</span>
                <span className="font-mono tabular-nums font-semibold">{offsetY}%</span>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-muted-foreground">گھماؤ (Tilt Angle)</span>
                <span className="font-mono tabular-nums font-semibold">{rotation}°</span>
              </div>
              <input
                type="range"
                min={-15}
                max={15}
                value={rotation}
                onChange={(e) => setRotation(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </div>

          {/* Panel Size for Sending to Cut List */}
          <div className="pt-2.5 border-t border-border space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                پینل سائز ({unit}) · {tiles.length} پیس
              </span>
              <span className="font-mono tabular-nums text-muted-foreground">
                {totalBookmatchArea.toFixed(1)} sq.ft
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] text-muted-foreground">لمبائی (Length)</Label>
                <Input
                  type="number"
                  min={1}
                  value={panelLength || ''}
                  onChange={(e) => setPanelLength(Number(e.target.value))}
                  className="h-8 text-xs font-mono tabular-nums mt-0.5"
                />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground">چوڑائی (Width)</Label>
                <Input
                  type="number"
                  min={1}
                  value={panelWidth || ''}
                  onChange={(e) => setPanelWidth(Number(e.target.value))}
                  className="h-8 text-xs font-mono tabular-nums mt-0.5"
                />
              </div>
            </div>
            <Button
              type="button"
              onClick={handleSendToCutList}
              className="w-full h-9 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>یہ بک میچ پینلز کٹنگ لسٹ میں شامل کریں</span>
            </Button>
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Interactive Bookmatch Canvas */}
      <div className="lg:col-span-8 min-w-0 flex flex-col gap-3">
        {/* Clean Mode Switcher & Action Bar */}
        <div className="rounded-xl border border-border bg-card p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: '2way_h', label: '2-Way بائیں-دائیں', icon: FlipHorizontal },
                { id: '2way_v', label: '2-Way اوپر-نیچے', icon: FlipVertical },
                { id: '4way_quad', label: '4-Way ڈائمنڈ', icon: Grid2x2 },
                { id: 'slip_h', label: 'سادہ جوڑ (Slip)', icon: Layers },
              ] as const
            ).map((btn) => {
              const Icon = btn.icon;
              const active = mode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setMode(btn.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-muted/40 text-foreground border-border hover:bg-muted'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setInvertMirror((v) => !v)}
              className="h-8 text-xs font-semibold gap-1 whitespace-nowrap"
            >
              <FlipHorizontal className="h-3.5 w-3.5" />
              <span>رخ بدلیں (Flip)</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowSeam((v) => !v)}
              className="h-8 text-xs font-semibold whitespace-nowrap"
            >
              {showSeam ? 'جوڑ لائن چھپائیں' : 'جوڑ لائن دکھائیں'}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!activePhoto || downloading}
              onClick={handleDownloadBookmatchPng}
              className="h-8 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white gap-1 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{downloading ? 'تیاری...' : 'تصویر ڈاؤن لوڈ'}</span>
            </Button>
          </div>
        </div>

        {/* Live Bookmatch Visual Stage (Strictly Viewport-Contained) */}
        <div className="rounded-xl border border-border bg-slate-950 p-3 sm:p-4 flex-1 flex flex-col justify-center min-h-[360px] max-w-full overflow-hidden">
          {!activePhoto ? (
            <div className="flex flex-col items-center justify-center text-center py-14 px-4 space-y-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <ImagePlus className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h4 className="text-sm font-bold text-white">
                  بک میچ دیکھنے کے لیے سلیب کی تصویر اپلوڈ کریں
                </h4>
                <p className="text-xs text-slate-400">
                  اپنے موبائل یا کمپیوٹر سے ماربل سلیب کی تصویر اپلوڈ کریں یا بائیں طرف موجود کیٹلاگ سے کوئی پتھر منتخب کریں۔
                </p>
              </div>
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs gap-1.5"
              >
                <Upload className="h-4 w-4" />
                <span>ابھی تصویر اپلوڈ کریں</span>
              </Button>
            </div>
          ) : (
            <div className="w-full max-w-3xl mx-auto">
              <div
                className={`relative w-full overflow-hidden rounded-lg border border-slate-700 bg-slate-900 grid ${
                  isTwoCol ? 'grid-cols-2' : 'grid-cols-1 max-w-md mx-auto'
                }`}
              >
                {tiles.map((tile) => (
                  <div
                    key={tile.key}
                    className={`relative overflow-hidden bg-slate-950 ${
                      mode === '2way_h' || mode === 'slip_h'
                        ? 'aspect-[4/3]'
                        : mode === '2way_v'
                        ? 'aspect-[16/9]'
                        : 'aspect-[4/3]'
                    }`}
                  >
                    <img
                      src={activePhoto.dataUrl}
                      alt={`${activePhoto.label} ${tile.label}`}
                      draggable={false}
                      className="w-full h-full object-cover select-none block"
                      style={{
                        transform: `scale(${tile.scaleX * (zoom / 100)}, ${
                          tile.scaleY * (zoom / 100)
                        }) translate(${offsetX}%, ${offsetY}%) rotate(${rotation}deg)`,
                        transformOrigin: 'center center',
                      }}
                    />
                    {showSeam && (
                      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/75 text-[10px] font-mono font-bold text-amber-300">
                        {tile.label}
                      </span>
                    )}
                  </div>
                ))}

                {/* Center Seam Guide Overlay */}
                {showSeam && isTwoCol && (
                  <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-px w-0.5 bg-amber-400/80" />
                )}
                {showSeam && (mode === '4way_quad' || mode === '2way_v') && (
                  <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-px h-0.5 bg-amber-400/80" />
                )}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  تصویر: <strong className="text-slate-200">{activePhoto.label}</strong>
                </span>
                <span className="font-mono tabular-nums">
                  {tiles.length} پینلز · {formatDim(panelLength)}×{formatDim(panelWidth)} {unit} · کل {totalBookmatchArea.toFixed(1)} sq.ft
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
