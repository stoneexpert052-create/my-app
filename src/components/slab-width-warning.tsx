'use client';

import { AlertTriangle } from 'lucide-react';
import { useLanguage } from '@/context/language-context';
import { formatInches } from '@/lib/slab-width';

/**
 * Slab-width fit warning — shown live, as a size is typed, in the kitchen,
 * stairs, vanity and window-sill calculators (6-sutar counter material).
 *
 * Renders nothing when the entered width fits inside the slab width.
 * When it does not fit, it says so plainly in Urdu and English, and says
 * what happens if they proceed: a cut piece will be joined at the back.
 */
/**
 * The warning state, as a plain boolean, for the order flow: the Save
 * button in each calculator carries it as data-slab-width-warning so the
 * order flow can gate Save on it (audit defect 14). Thresholds are
 * unchanged — a piece wider than the slab does not fit in one piece.
 */
export function isSlabWidthExceeded(enteredWidthIn: number, slabWidthIn: number): boolean {
  return !!enteredWidthIn && enteredWidthIn > slabWidthIn;
}

export function SlabWidthWarning({
  enteredWidthIn,
  slabWidthIn,
  fromVariant,
  pieceLabel,
}: {
  /** Entered width/depth, converted to inches. */
  enteredWidthIn: number;
  /** Slab width in inches (from the selected variant, or the 24" standard). */
  slabWidthIn: number;
  /** False when the 24" standard was used because the variant has no size. */
  fromVariant: boolean;
  /** Optional piece name, e.g. "Sill #2" / "کچن ٹاپ پیس". */
  pieceLabel?: string;
}) {
  const { language } = useLanguage();
  const isUr = language === 'ur';

  if (!enteredWidthIn || enteredWidthIn <= slabWidthIn) return null;

  const entered = formatInches(enteredWidthIn);
  const slab = formatInches(slabWidthIn);

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2.5 text-left"
    >
      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
      <div className="space-y-1 min-w-0">
        <p className="text-xs sm:text-sm font-extrabold text-amber-800 dark:text-amber-300">
          {isUr ? (
            <>
              <span dir="rtl">خبردار: یہ سائز اس مٹیریل سے نہیں نکلے گا</span>
              {pieceLabel ? ` — ${pieceLabel}` : ''}
            </>
          ) : (
            <>
              Warning: this size will not come out of the selected material
              {pieceLabel ? ` — ${pieceLabel}` : ''}
            </>
          )}
        </p>
        <p dir="rtl" className="text-xs sm:text-[13px] leading-relaxed text-amber-900/90 dark:text-amber-200/90">
          چوڑائی {entered} انچ ہے، جبکہ منتخب سلیب کی چوڑائی صرف {slab} انچ ہے — یہ پیس ایک ہی سلیب
          سے پورا نہیں نکلے گا۔ اگر آپ {slab} انچ والے پیس سے آگے بڑھیں تو پیچھے ایک کٹا ہوا پیس
          لگے گا (پیچھے جوڑ نظر آئے گا)۔
          {!fromVariant && ' (معیاری کاؤنٹر سلیب 24 انچ کے حساب سے)'}
        </p>
        <p className="text-xs sm:text-[13px] leading-relaxed text-amber-900/90 dark:text-amber-200/90">
          Width is {entered}&quot;, but the selected slab is only {slab}&quot; wide — this piece
          will not come out of the slab in one piece. If you proceed with the {slab}&quot; piece,
          a cut piece will be joined at the back (a seam will show at the back).
          {!fromVariant && ' (Standard counter slab 24" used as reference.)'}
        </p>
      </div>
    </div>
  );
}
