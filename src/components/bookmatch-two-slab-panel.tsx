'use client';

/**
 * Two-Slab Book-Match (restored 2026-12-24, Sir's order).
 * Two large slabs joined side by side, second slab mirrored so the
 * veins meet at the centre seam like an open book.
 */
import { useEffect, useMemo, useState } from 'react';

export interface BookmatchTwoSlabPanelProps {
  defaultSlabWidthIn?: number;
  defaultSlabLengthIn?: number;
  slabPhoto?: string;
  materialName?: string;
}

const num = (v: string, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function BookmatchTwoSlabPanel({
  defaultSlabWidthIn = 60,
  defaultSlabLengthIn = 110,
  slabPhoto,
  materialName,
}: BookmatchTwoSlabPanelProps) {
  const [open, setOpen] = useState(true);
  const [w1, setW1] = useState(String(defaultSlabWidthIn));
  const [l1, setL1] = useState(String(defaultSlabLengthIn));
  const [w2, setW2] = useState(String(defaultSlabWidthIn));
  const [l2, setL2] = useState(String(defaultSlabLengthIn));
  const [sameSize, setSameSize] = useState(true);
  const [pieceW, setPieceW] = useState('24');
  const [pieceL, setPieceL] = useState('24');
  const [pieceQty, setPieceQty] = useState('2');
  const [kerf, setKerf] = useState('0.16');
  const [trim, setTrim] = useState('0.5');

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
    return { W1, L1, W2, L2, pw, pl, qty, joinedW, joinedL, usableW, usableL, cols, rows, perPair, pairsNeeded, slabArea, pieceArea, wasteArea, wastePct };
  }, [w1, l1, w2, l2, sameSize, pieceW, pieceL, pieceQty, kerf, trim]);

  const field = (label: string, value: string, set: (v: string) => void, disabled = false) => (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11px] font-extrabold text-[#5c6058]">{label}</span>
      <input
        type="number" min="0" step="any" value={value} disabled={disabled}
        onChange={(e) => { setTouched(true); set(e.target.value); }}
        className="h-10 w-full rounded-lg border-[1.5px] border-[#d8d4c9] bg-white px-2 text-center text-sm font-extrabold text-[#1c1e1c] disabled:opacity-50"
      />
    </label>
  );

  // Mirrored vein paths for the left slab; right slab reuses them flipped.
  const veins = (
    <g fill="none" stroke="#8a7a5c" strokeLinecap="round">
      <path d={`M ${calc.W1 * 0.08} ${calc.joinedL} C ${calc.W1 * 0.35} ${calc.joinedL * 0.72}, ${calc.W1 * 0.55} ${calc.joinedL * 0.55}, ${calc.W1} ${calc.joinedL * 0.42}`} strokeWidth={Math.max(0.7, calc.W1 / 45)} opacity="0.85" />
      <path d={`M 0 ${calc.joinedL * 0.78} C ${calc.W1 * 0.4} ${calc.joinedL * 0.68}, ${calc.W1 * 0.7} ${calc.joinedL * 0.8}, ${calc.W1} ${calc.joinedL * 0.72}`} strokeWidth={Math.max(0.5, calc.W1 / 70)} opacity="0.6" />
      <path d={`M ${calc.W1 * 0.2} 0 C ${calc.W1 * 0.45} ${calc.joinedL * 0.22}, ${calc.W1 * 0.75} ${calc.joinedL * 0.18}, ${calc.W1} ${calc.joinedL * 0.1}`} strokeWidth={Math.max(0.5, calc.W1 / 65)} opacity="0.7" />
      <path d={`M 0 ${calc.joinedL * 0.3} C ${calc.W1 * 0.35} ${calc.joinedL * 0.38}, ${calc.W1 * 0.65} ${calc.joinedL * 0.3}, ${calc.W1} ${calc.joinedL * 0.24}`} strokeWidth={Math.max(0.4, calc.W1 / 90)} opacity="0.45" />
    </g>
  );

  return (
    <section className="mt-2 rounded-[12px] border-2 border-[#b8860b]/70 bg-[#f6ead0] p-3 text-[#1c1e1c]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center gap-2 text-start">
        <span className="text-base font-black">🦋 دو بڑی سلیب بک میچ (Two-Slab Book-Match)</span>
        <span className="rounded-lg bg-[#1c1e1c] px-2 py-1 text-[11px] font-extrabold text-[#f5c542]">
          {calc.W1}&quot;×{calc.L1}&quot; + {calc.W2}&quot;×{calc.L2}&quot; = {calc.joinedW}&quot;×{calc.joinedL}&quot;
        </span>
        <span className="ms-auto text-sm font-black">{open ? '▲ بند کریں' : '▼ کھولیں'}</span>
      </button>

      {open && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-xs font-black">سلیب 1 — چوڑائی × لمبائی (انچ)</div>
              <div className="grid grid-cols-2 gap-2">{field('چوڑائی', w1, setW1)}{field('لمبائی', l1, setL1)}</div>
            </div>
            <label className="flex items-center gap-2 text-xs font-extrabold">
              <input type="checkbox" checked={sameSize} onChange={(e) => setSameSize(e.target.checked)} className="h-4 w-4" />
              سلیب 2 بھی اسی سائز کی ہے
            </label>
            {!sameSize && (
              <div>
                <div className="mb-1 text-xs font-black">سلیب 2 — چوڑائی × لمبائی (انچ)</div>
                <div className="grid grid-cols-2 gap-2">{field('چوڑائی', w2, setW2)}{field('لمبائی', l2, setL2)}</div>
              </div>
            )}
            <div>
              <div className="mb-1 text-xs font-black">کٹنے والا پیس — چوڑائی × لمبائی × تعداد</div>
              <div className="grid grid-cols-3 gap-2">
                {field('پیس چوڑائی', pieceW, setPieceW)}
                {field('پیس لمبائی', pieceL, setPieceL)}
                {field('تعداد', pieceQty, setPieceQty)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {field('بلیڈ کٹ (Kerf) انچ', kerf, setKerf)}
              {field('کنارہ ٹرم انچ', trim, setTrim)}
            </div>
            <div className="grid grid-cols-2 gap-2 text-center text-xs font-extrabold">
              <div className="rounded-lg bg-white p-2">جوڑا سائز<br /><span className="text-base">{calc.joinedW}&quot; × {calc.joinedL}&quot;</span></div>
              <div className="rounded-lg bg-white p-2">ایک جوڑے میں پیس<br /><span className="text-base">{calc.perPair}</span> ({calc.cols}×{calc.rows})</div>
              <div className="rounded-lg bg-white p-2">درکار جوڑے / سلیب<br /><span className="text-base">{calc.pairsNeeded} جوڑے · {calc.pairsNeeded * 2} سلیب</span></div>
              <div className="rounded-lg bg-white p-2">ویسٹیج<br /><span className="text-base">{calc.wasteArea.toFixed(1)} فٹ · {calc.wastePct.toFixed(1)}٪</span></div>
            </div>
            {calc.perPair === 0 && (
              <p className="rounded-lg bg-[#fbe9e7] p-2 text-xs font-extrabold text-[#b3261e]">
                یہ پیس اس جوڑے میں نہیں آتا — پیس چھوٹا کریں یا سلیب بڑی لیں۔
              </p>
            )}
            <p className="text-[11px] font-bold text-[#5c6058]">
              دوسری سلیب آئینے کی طرح الٹی لگے گی، رگیں درمیانی جوڑ پر ملیں گی۔
              {materialName ? ` مٹیریل: ${materialName}` : ''}
            </p>
          </div>

          <div className="rounded-[12px] border-[1.5px] border-[#d8d4c9] bg-white p-2">
            <svg viewBox={`0 0 ${calc.joinedW} ${calc.joinedL}`} className="mx-auto block h-auto w-full max-w-[520px]" role="img" aria-label="دو سلیب بک میچ ڈایاگرام">
              <defs>
                <clipPath id="bm-left"><rect x="0" y="0" width={calc.W1} height={calc.joinedL} /></clipPath>
                <clipPath id="bm-right"><rect x={calc.W1} y="0" width={calc.W2} height={calc.joinedL} /></clipPath>
              </defs>
              <rect x="0" y="0" width={calc.W1} height={calc.joinedL} fill="#f3efe6" />
              <rect x={calc.W1} y="0" width={calc.W2} height={calc.joinedL} fill="#efe9dc" />
              {slabPhoto ? (
                <>
                  <g clipPath="url(#bm-left)">
                    <image href={slabPhoto} x="0" y="0" width={calc.W1} height={calc.joinedL} preserveAspectRatio="xMidYMid slice" />
                  </g>
                  <g clipPath="url(#bm-right)">
                    <image href={slabPhoto} x="0" y="0" width={calc.W1} height={calc.joinedL} preserveAspectRatio="xMidYMid slice"
                      transform={`translate(${calc.W1 + calc.W2} 0) scale(${-calc.W2 / calc.W1} 1)`} />
                  </g>
                </>
              ) : (
                <>
                  {veins}
                  <g transform={`translate(${calc.W1 + calc.W2} 0) scale(${-calc.W2 / calc.W1} 1)`}>{veins}</g>
                </>
              )}
              {/* Piece grid over the joined pair */}
              {Array.from({ length: calc.cols }).map((_, c) =>
                Array.from({ length: calc.rows }).map((__, r) => (
                  <rect key={`${c}-${r}`}
                    x={(calc.joinedW - calc.usableW) / 2 + c * (calc.pw + (Number(kerf) || 0))}
                    y={(calc.joinedL - calc.usableL) / 2 + r * (calc.pl + (Number(kerf) || 0))}
                    width={calc.pw} height={calc.pl}
                    fill="rgba(245,197,66,0.18)" stroke="#b8860b" strokeWidth={Math.max(0.4, calc.joinedW / 160)} strokeDasharray="2 1.4" />
                )),
              )}
              <line x1={calc.W1} y1="0" x2={calc.W1} y2={calc.joinedL} stroke="#b8860b" strokeWidth={Math.max(0.8, calc.joinedW / 90)} />
              <rect x="0" y="0" width={calc.joinedW} height={calc.joinedL} fill="none" stroke="#1c1e1c" strokeWidth={Math.max(0.6, calc.joinedW / 140)} />
              <text x={calc.W1 / 2} y={Math.max(5, calc.joinedL * 0.06)} textAnchor="middle" fontSize={Math.max(3.5, calc.joinedW / 22)} fontWeight="bold" fill="#1c1e1c">سلیب 1</text>
              <text x={calc.W1 + calc.W2 / 2} y={Math.max(5, calc.joinedL * 0.06)} textAnchor="middle" fontSize={Math.max(3.5, calc.joinedW / 22)} fontWeight="bold" fill="#1c1e1c">سلیب 2 (آئینہ)</text>
            </svg>
            <p className="mt-1 text-center text-[11px] font-extrabold text-[#5c6058]">
              سنہری لائن = درمیانی جوڑ · ڈیش والے خانے = {calc.pw}&quot;×{calc.pl}&quot; پیس
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
