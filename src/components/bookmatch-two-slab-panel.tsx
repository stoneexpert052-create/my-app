'use client';

/**
 * Two-Slab Book-Match (restored 2026-12-24, photo design 2026-12-25).
 * A real stone photo fills the two joined slabs (second mirrored so
 * veins meet at the centre seam). Cut pieces are marked on the stone
 * with thin orange outlines and their measurements, the leftover
 * with a thin green outline — like a real cutting plan photo.
 * Calculation logic is unchanged from the restored panel.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export interface BookmatchTwoSlabPanelProps {
  defaultSlabWidthIn?: number;
  defaultSlabLengthIn?: number;
  slabPhoto?: string;
  materialName?: string;
}

const DEFAULT_PHOTO = '/images/black-and-gold-1761065357151.jpg';

const num = (v: string, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function BookmatchTwoSlabPanel({
  defaultSlabWidthIn = 60,
  defaultSlabLengthIn = 110,
  slabPhoto,
  materialName,
}: BookmatchTwoSlabPanelProps) {
  const [open, setOpen] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [w1, setW1] = useState(String(defaultSlabWidthIn));
  const [l1, setL1] = useState(String(defaultSlabLengthIn));
  const [w2, setW2] = useState(String(defaultSlabWidthIn));
  const [l2, setL2] = useState(String(defaultSlabLengthIn));
  const [sameSize, setSameSize] = useState(true);
  const [pieceW, setPieceW] = useState('24');
  const [pieceL, setPieceL] = useState('24');
  const [pieceQty, setPieceQty] = useState('2');
  const [kerf, setKerf] = useState('0.16');
  const [mode, setMode] = useState<'pair' | 'room'>('pair');
  const [roomW, setRoomW] = useState('144');
  const [roomL, setRoomL] = useState('180');
  const [borderW, setBorderW] = useState('12');
  const [cols, setCols] = useState(2);
  const [rows, setRows] = useState(2);
  const [focal, setFocal] = useState<'centre' | 'top' | 'bottom' | 'left' | 'right'>('centre');
  const [randomBorder, setRandomBorder] = useState(false);
  const [randomSeed, setRandomSeed] = useState(1);
  const [trim, setTrim] = useState('0.5');

  // Stone photo: owner's upload wins, then the prop, then a real
  // stone photo from the catalogue so it always looks like stone.
  const [uploadedPhoto, setUploadedPhoto] = useState<string | null>(null);
  const uploadedRef = useRef<string | null>(null);
  const photo = uploadedPhoto || slabPhoto || DEFAULT_PHOTO;

  useEffect(() => {
    return () => {
      if (uploadedRef.current) URL.revokeObjectURL(uploadedRef.current);
    };
  }, []);

  const onPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedRef.current) URL.revokeObjectURL(uploadedRef.current);
    const url = URL.createObjectURL(file);
    uploadedRef.current = url;
    setUploadedPhoto(url);
  };

  // Unique SVG ids so two panels on one page never clash.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  // Follow the selected stock slab until Sir edits the sizes himself.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (touched) return;
    setW1(String(defaultSlabWidthIn));
    setL1(String(defaultSlabLengthIn));
    setW2(String(defaultSlabWidthIn));
    setL2(String(defaultSlabLengthIn));
  }, [defaultSlabWidthIn, defaultSlabLengthIn, touched]);

  const calc = useMemo(() => {
    const W1 = num(w1, 60), L1 = num(l1, 110);
    const W2 = sameSize ? W1 : num(w2, W1), L2 = sameSize ? L1 : num(l2, L1);
    const pw = num(pieceW, 24), pl = num(pieceL, 24);
    const qty = Math.max(1, Math.round(num(pieceQty, 2)));
    const kerfIn = Math.max(0, Number(kerf) || 0);
    const trimIn = Math.max(0, Number(trim) || 0);
    const joinedW = W1 + W2;
    const joinedL = Math.min(L1, L2);
    const usableW = Math.max(0, joinedW - trimIn * 2);
    const usableL = Math.max(0, joinedL - trimIn * 2);
    const cols = Math.max(0, Math.floor((usableW + kerfIn) / (pw + kerfIn)));
    const rows = Math.max(0, Math.floor((usableL + kerfIn) / (pl + kerfIn)));
    const perPair = cols * rows;
    const pairsNeeded = perPair > 0 ? Math.ceil(qty / perPair) : 0;
    const slabArea = ((W1 * L1 + W2 * L2) / 144) * Math.max(1, pairsNeeded);
    const pieceArea = (pw * pl * qty) / 144;
    const wasteArea = Math.max(0, slabArea - pieceArea);
    const wastePct = slabArea > 0 ? (wasteArea / slabArea) * 100 : 0;
    return { W1, L1, W2, L2, pw, pl, qty, kerfIn, trimIn, joinedW, joinedL, usableW, usableL, cols, rows, perPair, pairsNeeded, slabArea, pieceArea, wasteArea, wastePct };
  }, [w1, l1, w2, l2, sameSize, pieceW, pieceL, pieceQty, kerf, trim]);

  // Where the orange piece grid sits, and what is left over (green).
  const originX = calc.trimIn;
  const originY = calc.trimIn;
  const usedW = calc.cols > 0 ? calc.cols * calc.pw + (calc.cols - 1) * calc.kerfIn : 0;
  const usedL = calc.rows > 0 ? calc.rows * calc.pl + (calc.rows - 1) * calc.kerfIn : 0;
  const rightRemnantW = Math.max(0, calc.joinedW - calc.trimIn - (originX + usedW));
  const bottomRemnantL = Math.max(0, calc.joinedL - calc.trimIn - (originY + usedL));
  const remnants = [
    ...(rightRemnantW > 0.5
      ? [{ x: originX + usedW, y: originY, w: rightRemnantW, h: calc.usableL }]
      : []),
    ...(bottomRemnantL > 0.5 && usedW > 0
      ? [{ x: originX, y: originY + usedL, w: usedW, h: bottomRemnantL }]
      : []),
  ];

  // Room mode: room size + border width -> centre size (4-slab book-match).
  const room = useMemo(() => {
    const RW = num(roomW, 144), RL = num(roomL, 180), B = Math.max(0, Number(borderW) || 0);
    const centreW = RW - B * 2, centreL = RL - B * 2;
    const slabW = centreW / cols, slabL = centreL / rows;
    const totalArea = (RW * RL) / 144;
    const centreArea = Math.max(0, centreW * centreL) / 144;
    const borderArea = Math.max(0, totalArea - centreArea);
    return { RW, RL, B, centreW, centreL, slabW, slabL, totalArea, centreArea, borderArea, valid: centreW > 0 && centreL > 0 };
  }, [roomW, roomL, borderW, cols, rows]);

  const field = (label: string, value: string, set: (v: string) => void, disabled = false) => (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-bold text-[#5c6058]">{label}</span>
      <input
        type="number" min="0" step="any" inputMode="decimal" value={value} disabled={disabled}
        onChange={(e) => { setTouched(true); set(e.target.value); }}
        className="h-12 w-full rounded-lg border border-[#d8d4c9] bg-white px-2 text-center text-lg font-bold text-[#1c1e1c] disabled:opacity-50"
      />
    </label>
  );

  const stepHead = (n: number, title: string) => (
    <div className="mb-2 flex items-center gap-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1c1e1c] text-xs font-bold text-white">{n}</span>
      <span className="text-base font-bold">{title}</span>
    </div>
  );

  const pad = Math.max(7, calc.joinedW * 0.08);
  // Small clean measurement text on the stone.
  const dimFont = Math.max(2.6, calc.joinedW / 42);
  const pieceFont = Math.max(2.2, Math.min(calc.pw / 5.2, calc.joinedW / 40));
  const showPieceSize = calc.pw >= 10 && calc.pl >= 7;
  const shownPieces = Math.min(calc.qty, 12);

  const photoUpload = (
    <>
      <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#b8860b] bg-[#fffaf0] px-3 py-2.5 text-sm font-bold text-[#7a5a00]">
        📷 پتھر کی تصویر لگائیں
        <input type="file" accept="image/*" className="hidden" onChange={onPhotoChange} />
      </label>
      {uploadedPhoto && (
        <p className="mt-1 text-center text-xs font-bold text-[#146c2e]">آپ کی تصویر لگ گئی ہے ✓</p>
      )}
    </>
  );

  // Hairline outlines, like the reference cutting-plan photo.
  const thin = { vectorEffect: 'non-scaling-stroke' as const, strokeWidth: 1.2 };

  return (
    <section className="mt-2 rounded-xl border border-[#e3ded2] bg-white p-3 text-[#1c1e1c] sm:p-4">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center gap-2 text-start">
        <span className="text-lg font-bold">{mode === 'room' ? 'کمرہ: سینٹر بک میچ + بارڈر' : 'دو سلیب بک میچ'}</span>
        <span className="rounded bg-[#f3efe6] px-2 py-0.5 text-xs font-bold text-[#5c6058]">
          جوڑا {fmt(calc.joinedW)}&quot;×{fmt(calc.joinedL)}&quot;
        </span>
        <span className="ms-auto text-sm font-bold">{open ? '▲ بند کریں' : '▼ کھولیں'}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode('pair')}
              className={`rounded-lg border px-2 py-2.5 text-sm font-black ${mode === 'pair' ? 'border-[#1c1e1c] bg-[#1c1e1c] text-white' : 'border-[#d8d4c9] bg-white text-[#5c6058]'}`}>
              دو سلیب بک میچ
            </button>
            <button type="button" onClick={() => setMode('room')}
              className={`rounded-lg border px-2 py-2.5 text-sm font-black ${mode === 'room' ? 'border-[#1c1e1c] bg-[#1c1e1c] text-white' : 'border-[#d8d4c9] bg-white text-[#5c6058]'}`}>
              کمرہ: سینٹر بک میچ + بارڈر
            </button>
          </div>
          {mode === 'room' ? <RoomLayout room={room} photo={photo} uid={uid} field={field} roomW={roomW} setRoomW={setRoomW} roomL={roomL} setRoomL={setRoomL} borderW={borderW} setBorderW={setBorderW} photoUpload={photoUpload} stepHead={stepHead} materialName={materialName} cols={cols} setCols={setCols} rows={rows} setRows={setRows} focal={focal} setFocal={setFocal} randomBorder={randomBorder} setRandomBorder={setRandomBorder} randomSeed={randomSeed} setRandomSeed={setRandomSeed} srcW={calc.W1} srcL={calc.L1} w1={w1} setW1={setW1} l1={l1} setL1={setL1} /> : (<>

          {/* Step 1 — slab size + stone photo */}
          <div className="rounded-lg border border-[#eee9dc] p-3">
            {stepHead(1, 'سلیب کا سائز (انچ)')}
            <div className="grid grid-cols-2 gap-2">
              {field('چوڑائی', w1, setW1)}
              {field('لمبائی', l1, setL1)}
            </div>
            <label className="mt-2 flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={sameSize} onChange={(e) => setSameSize(e.target.checked)} className="h-5 w-5" />
              دوسری سلیب بھی اسی سائز کی ہے
            </label>
            {!sameSize && (
              <div className="mt-2">
                <div className="mb-1 text-sm font-bold">دوسری سلیب (انچ)</div>
                <div className="grid grid-cols-2 gap-2">
                  {field('چوڑائی', w2, setW2)}
                  {field('لمبائی', l2, setL2)}
                </div>
              </div>
            )}
            {photoUpload}
          </div>

          {/* Step 2 — piece size */}
          <div className="rounded-lg border border-[#eee9dc] p-3">
            {stepHead(2, 'پیس کا سائز (انچ)')}
            <div className="grid grid-cols-3 gap-2">
              {field('چوڑائی', pieceW, setPieceW)}
              {field('لمبائی', pieceL, setPieceL)}
              {field('تعداد', pieceQty, setPieceQty)}
            </div>
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              className="mt-2 text-xs font-bold text-[#5c6058] underline underline-offset-2"
            >
              {showSettings ? 'مزید سیٹنگ بند کریں ▲' : 'مزید سیٹنگ ▼'}
            </button>
            {showSettings && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {field('بلیڈ کٹ انچ', kerf, setKerf)}
                {field('کنارہ ٹرم انچ', trim, setTrim)}
              </div>
            )}
          </div>

          {/* Step 3 — result: real stone photo, thin outlines, measurements */}
          <div className="rounded-lg border border-[#eee9dc] p-3">
            {stepHead(3, 'نتیجہ')}
            {materialName && (
              <p className="mb-1 text-sm font-bold text-[#5c6058]">مٹیریل: {materialName}</p>
            )}

            <div className="grid items-start gap-3 lg:grid-cols-[1fr_180px]">
              {/* The joined slabs — real stone photo with thin cut lines */}
              <div className="rounded-lg bg-[#fbfaf7] p-2">
                <svg
                  viewBox={`${-pad} ${-pad * 0.85} ${calc.joinedW + pad * 2} ${calc.joinedL + pad * 1.35}`}
                  className="mx-auto block h-auto w-full max-w-[560px]"
                  role="img"
                  aria-label="دو سلیب بک میچ — نارنجی خانے پیس، سبز خانہ بچا ہوا حصہ"
                >
                  <defs>
                    <clipPath id={`${uid}-left`}><rect x="0" y="0" width={calc.W1} height={calc.joinedL} /></clipPath>
                    <clipPath id={`${uid}-right`}><rect x={calc.W1} y="0" width={calc.W2} height={calc.joinedL} /></clipPath>
                  </defs>

                  {/* Real stone photo; second slab mirrored (book-match) */}
                  <g clipPath={`url(#${uid}-left)`}>
                    <image href={photo} x="0" y="0" width={calc.W1} height={calc.joinedL} preserveAspectRatio="xMidYMid slice" />
                  </g>
                  <g clipPath={`url(#${uid}-right)`}>
                    <image href={photo} x="0" y="0" width={calc.W1} height={calc.joinedL} preserveAspectRatio="xMidYMid slice"
                      transform={`translate(${calc.W1 + calc.W2} 0) scale(${-calc.W2 / calc.W1} 1)`} />
                  </g>

                  {/* Leftover remnant — thin green outline + size */}
                  {remnants.map((r, i) => (
                    <g key={i}>
                      <rect x={r.x} y={r.y} width={r.w} height={r.h}
                        fill="rgba(46,204,113,0.10)" stroke="#2ecc71" {...thin} />
                      {r.w >= 9 && r.h >= 6 && (
                        <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="middle"
                          fontSize={dimFont} fontWeight="bold" fill="#ffffff"
                          stroke="rgba(0,0,0,0.55)" strokeWidth={dimFont / 14} paintOrder="stroke"
                          transform={r.h > r.w * 2.2 ? `rotate(-90 ${r.x + r.w / 2} ${r.y + r.h / 2})` : undefined}>
                          بچا {fmt(r.w)}&quot;×{fmt(r.h)}&quot;
                        </text>
                      )}
                    </g>
                  ))}

                  {/* Cut pieces — thin orange outlines, measurement inside */}
                  {Array.from({ length: calc.cols }).map((_, c) =>
                    Array.from({ length: calc.rows }).map((__, r) => {
                      const x = originX + c * (calc.pw + calc.kerfIn);
                      const y = originY + r * (calc.pl + calc.kerfIn);
                      const n = r * calc.cols + c + 1;
                      return (
                        <g key={`${c}-${r}`}>
                          <rect x={x} y={y} width={calc.pw} height={calc.pl}
                            fill="none" stroke="#ff7a00" {...thin} />
                          {showPieceSize && (
                            <text x={x + calc.pw / 2} y={y + calc.pl / 2} textAnchor="middle" dominantBaseline="middle"
                              fontSize={pieceFont} fontWeight="bold" fill="#ffffff"
                              stroke="rgba(0,0,0,0.55)" strokeWidth={pieceFont / 14} paintOrder="stroke">
                              {n} · {fmt(calc.pw)}&quot;×{fmt(calc.pl)}&quot;
                            </text>
                          )}
                        </g>
                      );
                    }),
                  )}

                  {/* Centre seam + slab edge — thin */}
                  <line x1={calc.W1} y1="0" x2={calc.W1} y2={calc.joinedL} stroke="#ffffff" strokeOpacity="0.75" {...thin} />
                  <rect x="0" y="0" width={calc.joinedW} height={calc.joinedL} fill="none" stroke="#9a958a" {...thin} />

                  {/* Slab labels, small */}
                  <text x={calc.W1 / 2} y={dimFont * 1.15} textAnchor="middle" dominantBaseline="middle"
                    fontSize={dimFont} fontWeight="bold" fill="#ffffff"
                    stroke="rgba(0,0,0,0.55)" strokeWidth={dimFont / 14} paintOrder="stroke">سلیب 1</text>
                  <text x={calc.W1 + calc.W2 / 2} y={dimFont * 1.15} textAnchor="middle" dominantBaseline="middle"
                    fontSize={dimFont} fontWeight="bold" fill="#ffffff"
                    stroke="rgba(0,0,0,0.55)" strokeWidth={dimFont / 14} paintOrder="stroke">سلیب 2 (آئینہ)</text>

                  {/* Overall dimension lines — thin, with ticks */}
                  <g stroke="#8a8578" {...thin}>
                    <line x1="0" y1={-pad * 0.42} x2={calc.joinedW} y2={-pad * 0.42} />
                    <line x1="0" y1={-pad * 0.58} x2="0" y2={-pad * 0.26} />
                    <line x1={calc.joinedW} y1={-pad * 0.58} x2={calc.joinedW} y2={-pad * 0.26} />
                    <line x1={-pad * 0.42} y1="0" x2={-pad * 0.42} y2={calc.joinedL} />
                    <line x1={-pad * 0.58} y1="0" x2={-pad * 0.26} y2="0" />
                    <line x1={-pad * 0.58} y1={calc.joinedL} x2={-pad * 0.26} y2={calc.joinedL} />
                  </g>
                  <text x={calc.joinedW / 2} y={-pad * 0.42 - dimFont * 0.45} textAnchor="middle"
                    fontSize={dimFont} fontWeight="bold" fill="#5c6058">
                    {fmt(calc.joinedW)}&quot;
                  </text>
                  <text x={-pad * 0.42 - dimFont * 0.45} y={calc.joinedL / 2} textAnchor="middle"
                    fontSize={dimFont} fontWeight="bold" fill="#5c6058"
                    transform={`rotate(-90 ${-pad * 0.42 - dimFont * 0.45} ${calc.joinedL / 2})`}>
                    {fmt(calc.joinedL)}&quot;
                  </text>
                </svg>

                <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-bold text-[#5c6058]">
                  <span><span className="me-1 inline-block h-3 w-3 rounded-[2px] border border-[#ff7a00] align-middle" />نارنجی = پیس</span>
                  <span><span className="me-1 inline-block h-3 w-3 rounded-[2px] border border-[#2ecc71] align-middle" />سبز = بچا ہوا حصہ</span>
                  <span>درمیانی لائن = جوڑ</span>
                </div>
                {remnants.length > 0 && (
                  <p className="mt-1 text-center text-xs font-bold text-[#1e8449]">
                    بچا ہوا: {remnants.map((r) => `${fmt(r.w)}"×${fmt(r.h)}"`).join(' · ')}
                  </p>
                )}
              </div>

              {/* Cut pieces shown separately, like the reference */}
              <div>
                <div className="mb-2 text-sm font-bold">کٹے ہوئے پیس</div>
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: shownPieces }).map((_, i) => (
                    <div key={i} className="text-center">
                      <div
                        className="flex items-center justify-center rounded-[2px] border border-[#2b7fff]"
                        style={{
                          width: 72,
                          aspectRatio: `${Math.max(calc.pw, 1)} / ${Math.max(calc.pl, 1)}`,
                          maxHeight: 96,
                          background: `center/cover url(${photo})`,
                        }}
                      >
                        <span className="rounded-sm bg-black/45 px-1 text-[11px] font-bold text-white">{i + 1}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-bold text-[#5c6058]">
                        {fmt(calc.pw)}&quot;×{fmt(calc.pl)}&quot;
                      </div>
                    </div>
                  ))}
                  {calc.qty > shownPieces && (
                    <div className="flex items-center rounded bg-[#f3efe6] px-2 py-1 text-sm font-bold">
                      +{calc.qty - shownPieces} مزید
                    </div>
                  )}
                </div>
                <p className="mt-2 text-xs font-bold leading-relaxed text-[#5c6058]">
                  دوسری سلیب آئینے کی طرح الٹی لگے گی، رگیں درمیانی جوڑ پر ملیں گی۔
                </p>
              </div>
            </div>

            {calc.perPair === 0 ? (
              <p className="mt-3 rounded-lg bg-[#fbe9e7] p-3 text-sm font-bold text-[#b3261e]">
                یہ پیس اس جوڑے میں نہیں آتا — پیس چھوٹا کریں یا سلیب بڑی لیں۔
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                <div className="rounded-lg bg-[#faf8f2] p-3">
                  <div className="text-xs font-bold text-[#5c6058]">جوڑا سائز</div>
                  <div className="text-xl font-black">{fmt(calc.joinedW)}&quot;×{fmt(calc.joinedL)}&quot;</div>
                </div>
                <div className="rounded-lg bg-[#faf8f2] p-3">
                  <div className="text-xs font-bold text-[#5c6058]">ایک جوڑے میں پیس</div>
                  <div className="text-xl font-black">{calc.perPair}</div>
                  <div className="text-[11px] font-bold text-[#5c6058]">{calc.cols} × {calc.rows}</div>
                </div>
                <div className="rounded-lg bg-[#faf8f2] p-3">
                  <div className="text-xs font-bold text-[#5c6058]">درکار سلیب</div>
                  <div className="text-xl font-black">{calc.pairsNeeded * 2}</div>
                  <div className="text-[11px] font-bold text-[#5c6058]">{calc.pairsNeeded} جوڑے</div>
                </div>
                <div className="rounded-lg bg-[#faf8f2] p-3">
                  <div className="text-xs font-bold text-[#5c6058]">ویسٹیج</div>
                  <div className="text-xl font-black">{calc.wastePct.toFixed(0)}٪</div>
                  <div className="text-[11px] font-bold text-[#5c6058]">{calc.wasteArea.toFixed(1)} مربع فٹ</div>
                </div>
              </div>
            )}
          </div>
          </>)}
        </div>
      )}
    </section>
  );
}

type RoomCalc = {
  RW: number; RL: number; B: number; centreW: number; centreL: number;
  slabW: number; slabL: number; totalArea: number; centreArea: number;
  borderArea: number; valid: boolean;
};

type Focal = 'centre' | 'top' | 'bottom' | 'left' | 'right';
const FOCAL_ALIGN: Record<Focal, string> = {
  centre: 'xMidYMid slice', top: 'xMidYMin slice', bottom: 'xMidYMax slice',
  left: 'xMinYMid slice', right: 'xMaxYMid slice',
};

function RoomLayout(props: {
  room: RoomCalc; photo: string; uid: string;
  field: (label: string, value: string, set: (v: string) => void, disabled?: boolean) => React.ReactNode;
  roomW: string; setRoomW: (v: string) => void;
  roomL: string; setRoomL: (v: string) => void;
  borderW: string; setBorderW: (v: string) => void;
  photoUpload: React.ReactNode;
  stepHead: (n: number, title: string) => React.ReactNode;
  materialName?: string;
  cols: number; setCols: (n: number) => void;
  rows: number; setRows: (n: number) => void;
  focal: Focal; setFocal: (f: Focal) => void;
  randomBorder: boolean; setRandomBorder: (b: boolean) => void;
  randomSeed: number; setRandomSeed: (n: number) => void;
  srcW: number; srcL: number;
  w1: string; setW1: (v: string) => void;
  l1: string; setL1: (v: string) => void;
}) {
  const { room, photo, uid, field, stepHead, cols, rows, focal } = props;
  const [showMore, setShowMore] = useState(false);
  const { RW, RL, B, centreW, centreL, slabW, slabL } = room;
  const thin = { vectorEffect: 'non-scaling-stroke' as const, strokeWidth: 1.2 };
  const pad = Math.max(7, RW * 0.08);
  const font = Math.max(2.6, RW / 42);
  const label = (x: number, y: number, text: string, rotate = false, dark = false) => (
    <text x={x} y={y} textAnchor="middle" dominantBaseline="middle"
      fontSize={font} fontWeight="bold" fill={dark ? '#5c6058' : '#ffffff'}
      stroke={dark ? 'none' : 'rgba(0,0,0,0.55)'} strokeWidth={font / 14} paintOrder="stroke"
      transform={rotate ? `rotate(-90 ${x} ${y})` : undefined}>{text}</text>
  );
  // Border split: top + bottom full room width; left + right between them.
  const borderPieces = [
    { name: 'اوپر بارڈر', x: 0, y: 0, w: RW, h: B },
    { name: 'نیچے بارڈر', x: 0, y: RL - B, w: RW, h: B },
    { name: 'بائیں بارڈر', x: 0, y: B, w: B, h: centreL },
    { name: 'دائیں بارڈر', x: RW - B, y: B, w: B, h: centreL },
  ];
  const slabCount = cols * rows;
  const quadrants = Array.from({ length: slabCount }, (_, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    return {
      x: B + c * slabW, y: B + r * slabL,
      sx: c % 2 === 1 ? -1 : 1, sy: r % 2 === 1 ? -1 : 1,
      name: `سلیب ${i + 1}`,
    };
  });

  // Leftover offcuts: one centre slab cut from each stock slab
  // (existing slab W×L inputs). Guillotine offcuts: right + bottom strip.
  const fitsSource = (slabW <= props.srcW && slabL <= props.srcL) || (slabW <= props.srcL && slabL <= props.srcW);
  const rotated = !(slabW <= props.srcW && slabL <= props.srcL) && fitsSource;
  const cutW = rotated ? slabL : slabW, cutL = rotated ? slabW : slabL;
  const offcuts: { w: number; h: number }[] = [];
  if (room.valid && fitsSource) {
    for (let i = 0; i < slabCount; i++) {
      if (props.srcW - cutW > 0.5) offcuts.push({ w: props.srcW - cutW, h: cutL });
      if (props.srcL - cutL > 0.5) offcuts.push({ w: props.srcW, h: props.srcL - cutL });
    }
  }
  // Assign offcuts to border pieces where the whole piece fits
  // (either orientation). Random mode shuffles offcut order first.
  const pool = [...offcuts];
  if (props.randomBorder) {
    let seed = props.randomSeed * 9301 + 49297;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }
  const borderSource = borderPieces.map((b) => {
    const idx = pool.findIndex((o) => (b.w <= o.w && b.h <= o.h) || (b.w <= o.h && b.h <= o.w));
    if (idx < 0) return null;
    return pool.splice(idx, 1)[0];
  });

  const stepper = (title: string, value: number, set: (n: number) => void) => (
    <div className="text-center">
      <div className="mb-1 text-sm font-bold text-[#5c6058]">{title}</div>
      <div className="flex items-center justify-center gap-2">
        <button type="button" aria-label={`${title} کم`} onClick={() => set(Math.max(1, value - 1))}
          className="h-11 w-11 rounded-lg border border-[#d8d4c9] bg-white text-xl font-black">−</button>
        <span className="w-8 text-xl font-black">{value}</span>
        <button type="button" aria-label={`${title} زیادہ`} onClick={() => set(Math.min(8, value + 1))}
          className="h-11 w-11 rounded-lg border border-[#d8d4c9] bg-white text-xl font-black">+</button>
      </div>
    </div>
  );
  const preset = (n: number, c: number, r: number) => (
    <button type="button" key={n} onClick={() => { props.setCols(c); props.setRows(r); }}
      className={`rounded-lg border px-3 py-2.5 text-sm font-black ${cols === c && rows === r ? 'border-[#1c1e1c] bg-[#1c1e1c] text-white' : 'border-[#d8d4c9] bg-white text-[#5c6058]'}`}>
      {n} سلیب
    </button>
  );
  const focalBtn = (f: Focal, text: string) => (
    <button type="button" key={f} onClick={() => props.setFocal(f)}
      className={`rounded-lg border px-3 py-2.5 text-sm font-black ${focal === f ? 'border-[#1c1e1c] bg-[#1c1e1c] text-white' : 'border-[#d8d4c9] bg-white text-[#5c6058]'}`}>
      {text}
    </button>
  );

  return (
    <>
      <div className="rounded-lg border border-[#eee9dc] p-3">
        {stepHead(1, 'کمرے کا سائز اور بارڈر (انچ)')}
        <div className="grid grid-cols-3 gap-2">
          {field('کمرہ چوڑائی', props.roomW, props.setRoomW)}
          {field('کمرہ لمبائی', props.roomL, props.setRoomL)}
          {field('بارڈر چوڑائی', props.borderW, props.setBorderW)}
        </div>
        <p className="mt-2 text-center text-sm font-bold text-[#5c6058]">
          سینٹر سائز خود بنے گا: {room.valid ? `${fmt(centreW)}"×${fmt(centreL)}"` : '—'}
        </p>
        {props.photoUpload}
      </div>

      <div className="rounded-lg border border-[#eee9dc] p-3">
        {stepHead(2, 'سینٹر میں کتنی سلیب؟')}
        <div className="flex flex-wrap justify-center gap-2">
          {preset(2, 2, 1)}{preset(4, 2, 2)}{preset(6, 3, 2)}{preset(8, 4, 2)}
        </div>
        <p className="mt-2 text-center text-sm font-bold text-[#5c6058]">
          کل {slabCount} سلیب{room.valid ? ` — ہر سلیب ${fmt(slabW)}"×${fmt(slabL)}"` : ''}
        </p>
        <button type="button" onClick={() => setShowMore((v) => !v)}
          className="mt-3 w-full rounded-lg border border-[#d8d4c9] bg-[#faf8f2] px-3 py-2.5 text-sm font-black text-[#5c6058]">
          {showMore ? 'مزید سیٹنگ بند کریں ▲' : 'مزید سیٹنگ ▼'}
        </button>
        {showMore && (
          <div className="mt-3 space-y-4">
            <div>
              <div className="mb-1 text-center text-sm font-bold text-[#5c6058]">بارڈر چوڑائی — تیار سائز</div>
              <div className="flex flex-wrap justify-center gap-2">
                {[6, 9, 12, 18].map((b) => (
                  <button type="button" key={b} onClick={() => props.setBorderW(String(b))}
                    className={`rounded-lg border px-3 py-2.5 text-sm font-black ${room.B === b ? 'border-[#1c1e1c] bg-[#1c1e1c] text-white' : 'border-[#d8d4c9] bg-white text-[#5c6058]'}`}>
                    {b}&quot;
                  </button>
                ))}
              </div>
              <p className="mt-1 text-center text-xs font-bold text-[#5c6058]">اپنا سائز اوپر والے خانے میں لکھیں۔</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {stepper('کالم', cols, props.setCols)}
              {stepper('قطاریں', rows, props.setRows)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {field('اسٹاک سلیب چوڑائی', props.w1, props.setW1)}
              {field('اسٹاک سلیب لمبائی', props.l1, props.setL1)}
            </div>
            <div>
              <div className="text-center text-sm font-bold text-[#5c6058]">بک میچ سلیب کے کس حصے سے لیں؟</div>
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                {focalBtn('centre', 'درمیان')}{focalBtn('top', 'اوپر')}{focalBtn('bottom', 'نیچے')}
                {focalBtn('left', 'بائیں')}{focalBtn('right', 'دائیں')}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <label className="flex items-center gap-2 text-sm font-bold">
                <input type="checkbox" checked={props.randomBorder}
                  onChange={(e) => props.setRandomBorder(e.target.checked)} className="h-5 w-5" />
                رینڈم — بچے ٹکڑے الٹ پلٹ کر بارڈر میں لگائیں
              </label>
              {props.randomBorder && (
                <button type="button" onClick={() => props.setRandomSeed(props.randomSeed + 1)}
                  className="rounded-lg border border-[#d8d4c9] bg-white px-3 py-2.5 text-sm font-black">
                  🔀 دوبارہ رینڈم کریں
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-[#eee9dc] p-3">
        {stepHead(3, 'کمرے کا نقشہ — اصل پیمائش کے حساب سے')}
        {props.materialName && <p className="mb-1 text-sm font-bold text-[#5c6058]">مٹیریل: {props.materialName}</p>}
        {!room.valid ? (
          <p className="rounded-lg bg-[#fbe9e7] p-3 text-sm font-bold text-[#b3261e]">
            بارڈر زیادہ ہے — سینٹر نہیں بچتا۔ بارڈر چھوٹا کریں یا کمرہ بڑا لکھیں۔
          </p>
        ) : (
          <>
            <div className="rounded-lg bg-[#fbfaf7] p-2">
              <svg viewBox={`${-pad} ${-pad * 0.85} ${RW + pad * 2} ${RL + pad * 1.35}`}
                className="mx-auto block h-auto w-full max-w-[640px]" role="img"
                aria-label="کمرہ — سینٹر میں بک میچ سلیبیں، چاروں طرف بارڈر پیس سائز سمیت">
                <defs>
                  {quadrants.map((q, i) => (
                    <clipPath key={i} id={`${uid}-room-q${i}`}><rect x={q.x} y={q.y} width={slabW} height={slabL} /></clipPath>
                  ))}
                  {borderPieces.map((b, i) => (
                    <clipPath key={i} id={`${uid}-room-b${i}`}><rect x={b.x} y={b.y} width={b.w} height={b.h} /></clipPath>
                  ))}
                </defs>
                {borderPieces.map((b, i) => (
                  <g key={i}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="#e9e1cf" />
                    <g clipPath={`url(#${uid}-room-b${i})`}>
                      <image href={photo} x={b.x} y={b.y} width={Math.max(b.w, 1)} height={Math.max(b.h, 1)}
                        preserveAspectRatio="xMidYMid slice" opacity="0.35" />
                    </g>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke={borderSource[i] ? '#2ecc71' : '#2b7fff'} {...thin} />
                    {B >= 6 && label(b.x + b.w / 2, b.y + b.h / 2, `${fmt(b.w)}"×${fmt(b.h)}"`, b.h > b.w * 2.2, true)}
                  </g>
                ))}
                {quadrants.map((q, i) => (
                  <g key={i}>
                    <g clipPath={`url(#${uid}-room-q${i})`}>
                      <image href={photo} x="0" y="0" width={slabW} height={slabL} preserveAspectRatio={FOCAL_ALIGN[focal]}
                        transform={`translate(${q.x + (q.sx < 0 ? slabW : 0)} ${q.y + (q.sy < 0 ? slabL : 0)}) scale(${q.sx} ${q.sy})`} />
                    </g>
                    <rect x={q.x} y={q.y} width={slabW} height={slabL} fill="none" stroke="#ff7a00" {...thin} />
                    {slabW >= 14 && slabL >= 10 && label(q.x + slabW / 2, q.y + slabL / 2 - font * 0.75, q.name)}
                    {slabW >= 14 && slabL >= 10 && label(q.x + slabW / 2, q.y + slabL / 2 + font * 0.75, `${fmt(slabW)}"×${fmt(slabL)}"`)}
                  </g>
                ))}
                <rect x="0" y="0" width={RW} height={RL} fill="none" stroke="#9a958a" {...thin} />
                <g stroke="#8a8578" {...thin}>
                  <line x1="0" y1={-pad * 0.42} x2={RW} y2={-pad * 0.42} />
                  <line x1="0" y1={-pad * 0.58} x2="0" y2={-pad * 0.26} />
                  <line x1={RW} y1={-pad * 0.58} x2={RW} y2={-pad * 0.26} />
                  <line x1={-pad * 0.42} y1="0" x2={-pad * 0.42} y2={RL} />
                  <line x1={-pad * 0.58} y1="0" x2={-pad * 0.26} y2="0" />
                  <line x1={-pad * 0.58} y1={RL} x2={-pad * 0.26} y2={RL} />
                </g>
                {label(RW / 2, -pad * 0.42 - font * 0.45, `${fmt(RW)}"`, false, true)}
                {label(-pad * 0.42 - font * 0.45, RL / 2, `${fmt(RL)}"`, true, true)}
              </svg>
              <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-bold text-[#5c6058]">
                <span><span className="me-1 inline-block h-3 w-3 rounded-[2px] border border-[#ff7a00] align-middle" />نارنجی = سینٹر سلیب</span>
                <span><span className="me-1 inline-block h-3 w-3 rounded-[2px] border border-[#2b7fff] align-middle" />نیلا = بارڈر (نیا میٹریل)</span>
                <span><span className="me-1 inline-block h-3 w-3 rounded-[2px] border border-[#2ecc71] align-middle" />سبز = بارڈر (بچا ہوا ٹکڑا)</span>
              </div>
            </div>

            <div className="mt-3 space-y-1 text-sm font-bold">
              <p>سینٹر سلیب: {fmt(slabW)}&quot;×{fmt(slabL)}&quot; × {slabCount} عدد</p>
              {borderPieces.map((b, i) => (
                <p key={i}>
                  {b.name}: {fmt(b.w)}&quot;×{fmt(b.h)}&quot; —{' '}
                  {borderSource[i]
                    ? <span className="text-[#1e8449]">بچا ہوا ٹکڑا ({fmt(borderSource[i]!.w)}&quot;×{fmt(borderSource[i]!.h)}&quot;) سے نکلے گا</span>
                    : <span className="text-[#2b5ea7]">نیا میٹریل چاہیے</span>}
                </p>
              ))}
              <p className="text-xs text-[#5c6058]">بارڈر کا طریقہ: اوپر اور نیچے والا پیس پورے کمرے کی چوڑائی کا، سائیڈ والے پیس ان کے درمیان۔</p>
              {!fitsSource && (
                <p className="rounded-lg bg-[#fbe9e7] p-2 text-sm font-bold text-[#b3261e]">
                  سینٹر سلیب ({fmt(slabW)}&quot;×{fmt(slabL)}&quot;) اسٹاک سلیب ({fmt(props.srcW)}&quot;×{fmt(props.srcL)}&quot;) سے بڑی ہے — سلیبوں کی تعداد بڑھائیں یا بڑی اسٹاک سلیب لیں۔
                </p>
              )}
              {fitsSource && (
                <p className="text-xs text-[#5c6058]">
                  بچے ہوئے ٹکڑے: {offcuts.length} عدد
                  {offcuts.length > 0 && ` (${[...new Set(offcuts.map((o) => `${fmt(o.w)}"×${fmt(o.h)}"`))].join(' · ')})`}
                  {' '}— جو بارڈر پیس ان میں پورا آئے وہ سبز ہو جائے گا۔
                </p>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[#faf8f2] p-3">
                <div className="text-xs font-bold text-[#5c6058]">کل کمرہ</div>
                <div className="text-xl font-black">{room.totalArea.toFixed(1)}</div>
                <div className="text-[11px] font-bold text-[#5c6058]">مربع فٹ</div>
              </div>
              <div className="rounded-lg bg-[#faf8f2] p-3">
                <div className="text-xs font-bold text-[#5c6058]">سینٹر</div>
                <div className="text-xl font-black">{room.centreArea.toFixed(1)}</div>
                <div className="text-[11px] font-bold text-[#5c6058]">مربع فٹ</div>
              </div>
              <div className="rounded-lg bg-[#faf8f2] p-3">
                <div className="text-xs font-bold text-[#5c6058]">بارڈر</div>
                <div className="text-xl font-black">{room.borderArea.toFixed(1)}</div>
                <div className="text-[11px] font-bold text-[#5c6058]">مربع فٹ</div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
