'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getBundledMarbles } from '@/lib/instant-catalog';
import { getMarbles } from '@/lib/admin-actions';
import type { Marble } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Upload,
  Image as ImageIcon,
  WandSparkles,
  Download,
  RotateCcw,
  Search,
  Sparkles,
  Loader2,
  Check,
  Eye,
  EyeOff,
  Camera,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Area types — each has a sensible default region (normalized 0..1 coords)
// on the photo. The customer can drag the region and resize it.
// ---------------------------------------------------------------------------
const AREAS = [
  { id: 'flooring', labelUr: 'فرش', labelEn: 'Flooring', region: { x: 0.05, y: 0.55, w: 0.9, h: 0.42 } },
  { id: 'kitchen', labelUr: 'کچن ٹاپ', labelEn: 'Kitchen Top', region: { x: 0.08, y: 0.42, w: 0.84, h: 0.2 } },
  { id: 'vanity', labelUr: 'وینٹی ٹاپ', labelEn: 'Vanity Top', region: { x: 0.28, y: 0.48, w: 0.44, h: 0.28 } },
  { id: 'front', labelUr: 'فرنٹ ایلیویشن', labelEn: 'Front Elevation', region: { x: 0.05, y: 0.04, w: 0.9, h: 0.56 } },
  { id: 'feature_wall', labelUr: 'فیچر وال', labelEn: 'Feature Wall', region: { x: 0.26, y: 0.08, w: 0.48, h: 0.78 } },
] as const;

type AreaId = (typeof AREAS)[number]['id'];
type Region = { x: number; y: number; w: number; h: number };

const VALID_AREAS = AREAS.map((a) => a.id) as unknown as string[];

function downscaleDataUrl(dataUrl: string, maxDim: number, mime = 'image/jpeg'): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('canvas unavailable'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL(mime, 0.85));
    };
    img.onerror = () => reject(new Error('could not read image'));
    img.src = dataUrl;
  });
}

function VisualizerClient() {
  const searchParams = useSearchParams();
  const [marbles, setMarbles] = useState<Marble[]>(() => getBundledMarbles());
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [area, setArea] = useState<AreaId>('flooring');
  const [region, setRegion] = useState<Region>(AREAS[0].region);
  const [selectedMarbleId, setSelectedMarbleId] = useState<string>('');
  const [tileSize, setTileSize] = useState(1);
  const [opacity, setOpacity] = useState(0.95);
  const [showOriginal, setShowOriginal] = useState(false);
  const [slabImg, setSlabImg] = useState<HTMLImageElement | null>(null);
  const [slabCorsOk, setSlabCorsOk] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiImage, setAiImage] = useState('');
  const [notice, setNotice] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{ mode: 'move' | 'resize'; startX: number; startY: number; region: Region } | null>(null);

  const selectedMarble = useMemo(
    () => marbles.find((m) => m.id === selectedMarbleId) || null,
    [marbles, selectedMarbleId]
  );

  // Live catalog on top of the bundled one (same pattern as the home page).
  useEffect(() => {
    let cancelled = false;
    getMarbles()
      .then((live) => {
        if (cancelled || !Array.isArray(live) || live.length === 0) return;
        setMarbles((prev) => {
          const byId = new Map(prev.map((m) => [m.id, m]));
          live.forEach((m) => byId.set(m.id, m));
          return Array.from(byId.values());
        });
      })
      .catch(() => {
        // bundled catalog stays — the visualizer still works offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Prefill from the assistant / a product page: ?marble=<id or name>&area=<area>
  useEffect(() => {
    const marbleParam = searchParams.get('marble');
    const areaParam = searchParams.get('area');
    if (areaParam && VALID_AREAS.includes(areaParam.toLowerCase())) {
      const a = areaParam.toLowerCase() as AreaId;
      setArea(a);
      setRegion(AREAS.find((x) => x.id === a)?.region || AREAS[0].region);
    }
    if (marbleParam) {
      const q = marbleParam.trim().toLowerCase();
      const found =
        marbles.find((m) => m.id.toLowerCase() === q) ||
        marbles.find((m) => m.name.toLowerCase() === q) ||
        marbles.find((m) => m.name.toLowerCase().includes(q));
      if (found) setSelectedMarbleId(found.id);
    }
    // run once on mount (marbles list is bundled at first render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the photo into an image element for the canvas.
  useEffect(() => {
    if (!photoDataUrl) {
      setPhotoImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setPhotoImg(img);
    img.onerror = () => setNotice('یہ تصویر کھل نہیں سکی۔ براہ کرم دوسری تصویر آزمائیں۔');
    img.src = photoDataUrl;
  }, [photoDataUrl]);

  // Load the chosen slab texture. CORS-clean load keeps the download working;
  // if the host blocks it, the preview still shows but download is disabled.
  useEffect(() => {
    setSlabImg(null);
    setSlabCorsOk(false);
    if (!selectedMarble?.imageUrl) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        setSlabImg(img);
        setSlabCorsOk(true);
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      const plain = new Image();
      plain.onload = () => {
        if (!cancelled) {
          setSlabImg(plain);
          setSlabCorsOk(false);
        }
      };
      plain.src = selectedMarble.imageUrl;
    };
    img.src = selectedMarble.imageUrl;
    return () => {
      cancelled = true;
    };
  }, [selectedMarble]);

  // Draw photo + marble overlay on the canvas.
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !photoImg) return;
    const maxW = 1000;
    const scale = Math.min(1, maxW / photoImg.width);
    const cw = Math.max(1, Math.round(photoImg.width * scale));
    const ch = Math.max(1, Math.round(photoImg.height * scale));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(photoImg, 0, 0, cw, ch);

    if (!showOriginal && slabImg && selectedMarble) {
      const rx = region.x * cw;
      const ry = region.y * ch;
      const rw = region.w * cw;
      const rh = region.h * ch;
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      const pattern = ctx.createPattern(slabImg, 'repeat');
      if (pattern) {
        const tileScale = (cw * 0.28 * tileSize) / Math.max(1, slabImg.width);
        try {
          pattern.setTransform(new DOMMatrix().scale(tileScale, tileScale));
        } catch {
          // older browsers: pattern still draws at natural size
        }
        ctx.globalAlpha = opacity;
        ctx.fillStyle = pattern;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      // Region outline + resize handle
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(rx + rw - 14, ry + rh - 14, 14, 14);
      ctx.restore();
    }
  }, [photoImg, slabImg, selectedMarble, region, tileSize, opacity, showOriginal]);

  useEffect(() => {
    draw();
  }, [draw]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setNotice('براہ کرم صرف تصویر والی فائل ڈالیں۔');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoDataUrl(String(reader.result || ''));
      setAiImage('');
      setAiError('');
      setNotice('');
    };
    reader.readAsDataURL(file);
  };

  const canvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0, ny: 0 };
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { nx: px / canvas.width, ny: py / canvas.height, px, py, cw: canvas.width, ch: canvas.height };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!photoImg) return;
    const p = canvasPoint(e);
    const corner =
      Math.abs(p.px - (region.x + region.w) * p.cw) < 28 &&
      Math.abs(p.py - (region.y + region.h) * p.ch) < 28;
    const inside =
      p.nx >= region.x && p.nx <= region.x + region.w && p.ny >= region.y && p.ny <= region.y + region.h;
    if (corner) {
      dragRef.current = { mode: 'resize', startX: p.nx, startY: p.ny, region };
    } else if (inside) {
      dragRef.current = { mode: 'move', startX: p.nx, startY: p.ny, region };
    }
    if (dragRef.current) {
      (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = canvasPoint(e);
    const dx = p.nx - drag.startX;
    const dy = p.ny - drag.startY;
    if (drag.mode === 'move') {
      setRegion({
        ...drag.region,
        x: Math.min(0.95, Math.max(0, drag.region.x + dx)),
        y: Math.min(0.95, Math.max(0, drag.region.y + dy)),
      });
    } else {
      setRegion({
        ...drag.region,
        w: Math.min(0.98, Math.max(0.05, drag.region.w + dx)),
        h: Math.min(0.98, Math.max(0.05, drag.region.h + dy)),
      });
    }
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const chooseArea = (id: AreaId) => {
    setArea(id);
    setRegion(AREAS.find((a) => a.id === id)?.region || AREAS[0].region);
  };

  const downloadCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stone-expert-${selectedMarble?.id || 'visualizer'}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const downloadAiImage = () => {
    if (!aiImage) return;
    const a = document.createElement('a');
    a.href = aiImage;
    a.download = `stone-expert-ai-${selectedMarble?.id || 'visualizer'}.png`;
    a.click();
  };

  const runAiRender = async () => {
    if (!photoDataUrl || !selectedMarble) return;
    setAiLoading(true);
    setAiError('');
    setAiImage('');
    try {
      const photoSmall = await downscaleDataUrl(photoDataUrl, 1024);
      let slabSmall: string | undefined;
      if (slabCorsOk && slabImg) {
        const c = document.createElement('canvas');
        const s = Math.min(1, 768 / Math.max(slabImg.width, slabImg.height));
        c.width = Math.max(1, Math.round(slabImg.width * s));
        c.height = Math.max(1, Math.round(slabImg.height * s));
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(slabImg, 0, 0, c.width, c.height);
          slabSmall = c.toDataURL('image/jpeg', 0.85);
        }
      }
      const res = await fetch('/api/visualize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoBase64: photoSmall,
          slabBase64: slabSmall,
          slabImageUrl: slabSmall ? undefined : selectedMarble.imageUrl,
          area,
          marbleName: selectedMarble.name,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.image) {
        throw new Error(data.error || 'AI تصویر نہیں بنا سکا۔');
      }
      setAiImage(String(data.image));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI تصویر نہیں بنا سکا۔ براہ کرم دوبارہ کوشش کریں۔');
    } finally {
      setAiLoading(false);
    }
  };

  const startOver = () => {
    setPhotoDataUrl('');
    setAiImage('');
    setAiError('');
    setNotice('');
    setShowOriginal(false);
  };

  const filteredMarbles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = marbles.filter((m) => !m.isHidden);
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.materialType.toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
    );
  }, [marbles, searchQuery]);

  const step = !photoDataUrl ? 1 : !selectedMarble ? 3 : 4;
  const steps = [
    { n: 1, ur: 'تصویر ڈالیں', en: 'Upload photo' },
    { n: 2, ur: 'جگہ چنیں', en: 'Pick area' },
    { n: 3, ur: 'ماربل چنیں', en: 'Pick marble' },
    { n: 4, ur: 'دیکھیں اور محفوظ کریں', en: 'View & save' },
  ];

  return (
    <main className="min-h-screen bg-background">
      <div className="container mx-auto max-w-5xl px-4 py-6 md:py-10 space-y-6">
        {/* Header */}
        <div className="space-y-2 text-center">
          <h1 className="font-headline text-2xl md:text-4xl font-extrabold tracking-tight">
            اپنی تصویر پر ماربل آزمائیں
          </h1>
          <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
            Try any marble on a photo of your own floor, kitchen, vanity or front elevation —
            پہلے دیکھیں، پھر خریدیں۔
          </p>
          <p className="text-xs text-muted-foreground">
            آپ کی تصویر صرف آپ کے فون / براؤزر میں رہتی ہے۔ AI والا بٹن دبانے پر ہی تصویر AI کو
            بھیجی جاتی ہے، اور کہیں محفوظ نہیں ہوتی۔
          </p>
        </div>

        {/* Step indicator */}
        <ol className="flex items-center justify-center gap-2 md:gap-4 text-xs md:text-sm font-semibold">
          {steps.map((s) => (
            <li key={s.n} className="flex items-center gap-1.5">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${
                  step >= s.n
                    ? 'border-amber-500 bg-amber-500 text-white'
                    : 'border-muted-foreground/40 text-muted-foreground'
                }`}
              >
                {step > s.n ? <Check className="h-4 w-4" /> : s.n}
              </span>
              <span className={step >= s.n ? 'text-foreground' : 'text-muted-foreground'}>{s.ur}</span>
            </li>
          ))}
        </ol>

        {notice && (
          <div className="rounded-xl border border-amber-500/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-center">
            {notice}
          </div>
        )}

        {/* Step 1 — Upload photo */}
        <section className="rounded-2xl border bg-card p-4 md:p-6 space-y-3">
          <h2 className="font-bold text-lg">1 — اپنی جگہ کی تصویر ڈالیں</h2>
          <p className="text-sm text-muted-foreground">
            فرش، کچن ٹاپ، وینٹی، فرنٹ ایلیویشن یا فیچر وال — جس جگہ ماربل لگانا ہے اس کی صاف تصویر
            لیں۔
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-3">
            <Button type="button" size="lg" onClick={() => fileInputRef.current?.click()} className="gap-2 font-bold">
              <Camera className="h-5 w-5" />
              {photoDataUrl ? 'دوسری تصویر لیں' : 'تصویر لیں / اپ لوڈ کریں'}
            </Button>
            {photoDataUrl && (
              <Button type="button" variant="outline" size="lg" onClick={startOver} className="gap-2 font-bold">
                <RotateCcw className="h-4 w-4" />
                نئے سرے سے شروع کریں
              </Button>
            )}
          </div>
        </section>

        {photoDataUrl && (
          <>
            {/* Step 2 — Choose area */}
            <section className="rounded-2xl border bg-card p-4 md:p-6 space-y-3">
              <h2 className="font-bold text-lg">2 — کون سی جگہ ہے؟</h2>
              <div className="flex flex-wrap gap-2">
                {AREAS.map((a) => (
                  <Button
                    key={a.id}
                    type="button"
                    variant={area === a.id ? 'default' : 'outline'}
                    onClick={() => chooseArea(a.id)}
                    className="font-bold"
                  >
                    {a.labelUr} ({a.labelEn})
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                نیچے تصویر پر پیلے چوکور کو کھینچ کر اس جگہ پر رکھیں جہاں ماربل لگانا ہے — کونے سے
                چھوٹا بڑا بھی کر سکتے ہیں۔
              </p>
            </section>

            {/* Step 3 — Choose marble */}
            <section className="rounded-2xl border bg-card p-4 md:p-6 space-y-3">
              <h2 className="font-bold text-lg">3 — ماربل چنیں</h2>
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ماربل تلاش کریں — جیسے زیارت وائٹ"
                  className="pl-9"
                />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3 max-h-80 overflow-y-auto pr-1">
                {filteredMarbles.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedMarbleId(m.id);
                      setAiImage('');
                      setAiError('');
                    }}
                    className={`rounded-xl border-2 overflow-hidden text-left transition-all ${
                      selectedMarbleId === m.id
                        ? 'border-amber-500 ring-2 ring-amber-500'
                        : 'border-border hover:border-amber-500/60'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.imageUrl} alt={m.name} loading="lazy" className="h-20 w-full object-cover" />
                    <span className="block px-2 py-1.5 text-[11px] leading-tight font-semibold">
                      {m.name}
                    </span>
                  </button>
                ))}
                {filteredMarbles.length === 0 && (
                  <p className="col-span-full text-sm text-muted-foreground py-6 text-center">
                    کوئی ماربل نہیں ملا۔ دوسرا نام لکھ کر دیکھیں۔
                  </p>
                )}
              </div>
              {selectedMarble && (
                <p className="text-sm font-semibold">
                  چنا ہوا ماربل: {selectedMarble.name} ({selectedMarble.materialType})
                </p>
              )}
            </section>

            {/* Step 4 — Preview */}
            <section className="rounded-2xl border bg-card p-4 md:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-lg">4 — دیکھیں کیسا لگے گا</h2>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowOriginal((v) => !v)}
                    className="gap-2 font-bold"
                  >
                    {showOriginal ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    {showOriginal ? 'ماربل والا دیکھیں' : 'اصل تصویر دیکھیں'}
                  </Button>
                </div>
              </div>

              <div className="rounded-xl overflow-hidden border bg-muted/30">
                <canvas
                  ref={canvasRef}
                  className="w-full h-auto block touch-none select-none"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                />
              </div>

              {!selectedMarble && (
                <p className="text-sm text-muted-foreground text-center">
                  پہلے اوپر سے کوئی ماربل چنیں، پھر یہاں وہ آپ کی تصویر پر لگا ہوا نظر آئے گا۔
                </p>
              )}

              {selectedMarble && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1 text-sm font-semibold">
                    <span>ماربل کا سائز (Tile size): {tileSize.toFixed(1)}×</span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.5}
                      step={0.1}
                      value={tileSize}
                      onChange={(e) => setTileSize(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                  <label className="space-y-1 text-sm font-semibold">
                    <span>گہرا / ہلکا (Opacity): {Math.round(opacity * 100)}%</span>
                    <input
                      type="range"
                      min={0.4}
                      max={1}
                      step={0.05}
                      value={opacity}
                      onChange={(e) => setOpacity(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                </div>
              )}

              {/* AI realistic render */}
              {selectedMarble && (
                <div className="rounded-xl border border-amber-500/50 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
                  <p className="text-sm font-semibold flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    زیادہ اصلی جیسا دیکھنا چاہتے ہیں؟
                  </p>
                  <p className="text-xs text-muted-foreground">
                    AI آپ کی تصویر میں صرف اسی جگہ پر یہ ماربل لگا کر اصلی جیسی تصویر بنا دے گا۔
                  </p>
                  <Button type="button" onClick={runAiRender} disabled={aiLoading} className="gap-2 font-bold">
                    {aiLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <WandSparkles className="h-4 w-4" />
                    )}
                    {aiLoading ? 'AI تصویر بنا رہا ہے…' : 'AI سے اصلی جیسا بنائیں'}
                  </Button>
                  {aiError && (
                    <p className="text-sm text-red-600 dark:text-red-400">{aiError}</p>
                  )}
                  {aiImage && (
                    <div className="space-y-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={aiImage} alt="AI rendered preview" className="w-full rounded-xl border" />
                      <Button type="button" variant="outline" onClick={downloadAiImage} className="gap-2 font-bold">
                        <Download className="h-4 w-4" />
                        AI والی تصویر ڈاؤن لوڈ کریں
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Step 5 — Save */}
              <div className="flex flex-wrap gap-3 pt-2">
                <Button
                  type="button"
                  size="lg"
                  onClick={downloadCanvas}
                  disabled={!selectedMarble || !slabCorsOk}
                  className="gap-2 font-bold"
                >
                  <Download className="h-5 w-5" />
                  یہ تصویر محفوظ کریں (Download)
                </Button>
                {!slabCorsOk && selectedMarble && (
                  <p className="text-xs text-muted-foreground self-center">
                    اس ماربل کی تصویر ڈاؤن لوڈ کے لیے دستیاب نہیں — AI والا طریقہ آزمائیں، یا
                    دوسرا ماربل چنیں۔
                  </p>
                )}
                {selectedMarble && (
                  <Button type="button" variant="outline" size="lg" asChild className="gap-2 font-bold">
                    <Link href={`/product-detail/${selectedMarble.id}`}>
                      <ImageIcon className="h-4 w-4" />
                      {selectedMarble.name} کی قیمت دیکھیں
                    </Link>
                  </Button>
                )}
              </div>
            </section>
          </>
        )}

        {!photoDataUrl && (
          <section className="rounded-2xl border bg-card p-6 text-center space-y-2">
            <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              شروع کرنے کے لیے اوپر سے اپنی جگہ کی تصویر ڈالیں — فرش، کچن، وینٹی، فرنٹ یا فیچر
              وال۔
            </p>
            <p className="text-sm">
              یا کسی پروڈکٹ کے صفحے سے{' '}
              <span className="font-bold">”اپنی تصویر پر دیکھیں“</span> دبائیں، یا لائیو اسسٹنٹ
              سے کہیں: ”یہ ماربل میری تصویر پر لگا کر دکھائیں“۔
            </p>
          </section>
        )}
      </div>
    </main>
  );
}

export default function VisualizerPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-background p-6 text-center">…لوڈ ہو رہا ہے</main>}>
      <VisualizerClient />
    </Suspense>
  );
}
