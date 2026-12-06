'use client';

import { useEffect, useRef, useState } from 'react';

// VOICE GUIDE CHARACTER — the approved female cartoon guide (design #1:
// 3D Pixar-style woman, black blazer with gold scarf, pointing at a
// marble panel). She appears beside the live voice assistant ONLY while
// a bill is being made by voice, walks to each calculator step in order,
// highlights the button so the customer sees it, shows a short Urdu
// caption, and presses the button in front of the user.
//
// She is driven by window events (no props), so the live concierge can
// drive her without re-rendering anything:
//   'stone-expert:guide-step'  detail: { stepId, captionUr, press? }
//     stepId '2' | '3'  -> the matching [data-guide-step] region
//                         (same regions + amber ring the calculator voice
//                         guide uses)
//     stepId 'save'     -> the Save button itself (found by its label,
//                         so it works in every calculator, including the
//                         simple one where Save sits outside the regions)
//     press: true       -> after a beat, she actually clicks the button
//   'stone-expert:guide-hide'  -> hide her at once
//
// When idle she renders nothing, so she never covers the calculator or
// the bill. The wrapper is pointer-events-none (only her small x button
// takes clicks) so she can never block a customer tap.

export interface VoiceGuideStepDetail {
  stepId: string;
  captionUr: string;
  press?: boolean;
}

export const GUIDE_STEP_EVENT = 'stone-expert:guide-step';
export const GUIDE_HIDE_EVENT = 'stone-expert:guide-hide';

const CHARACTER_IMG = '/images/voice-guide-character.webp';

// Same amber ring the calculator voice guide + voice-fill highlight use.
const HIGHLIGHT_CLASSES = ['ring-2', 'ring-amber-500', 'ring-offset-2', 'bg-amber-500/10'];

const PRESSED_CAPTION = 'میں نے یہ بٹن دبایا — آپ کا بل تیار ہے';

function findSaveButton(scope: ParentNode): HTMLButtonElement | null {
  const buttons = Array.from(scope.querySelectorAll('button'));
  return (
    buttons.find(
      (b) =>
        /محفوظ کریں|Save to Quotation/.test(b.textContent || '') &&
        !b.disabled &&
        (b as HTMLElement).offsetParent !== null
    ) || null
  );
}

function findStepTarget(stepId: string): HTMLElement | null {
  if (stepId === 'save') {
    return findSaveButton(document);
  }
  return document.querySelector<HTMLElement>(`[data-guide-step="${stepId}"]`);
}

export function VoiceGuideCharacter() {
  const [visible, setVisible] = useState(false);
  const [caption, setCaption] = useState('');
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const timersRef = useRef<number[]>([]);
  const highlightRef = useRef<HTMLElement | null>(null);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  const clearHighlight = () => {
    if (highlightRef.current) {
      highlightRef.current.classList.remove(...HIGHLIGHT_CLASSES);
      highlightRef.current = null;
    }
  };

  const hide = () => {
    clearTimers();
    clearHighlight();
    setVisible(false);
  };

  useEffect(() => {
    const onStep = (e: Event) => {
      const detail = (e as CustomEvent<VoiceGuideStepDetail>).detail;
      if (!detail || !detail.captionUr) return;
      clearTimers();
      clearHighlight();

      // The calculator remounts on a voice fill and the dialog may still
      // be opening, so retry finding the target for a few seconds. If it
      // never appears, stay hidden — never crash, never flash in the
      // wrong place.
      const deadline = Date.now() + 3500;
      const tryShow = () => {
        const target = findStepTarget(detail.stepId);
        if (!target) {
          if (Date.now() < deadline) {
            timersRef.current.push(window.setTimeout(tryShow, 400));
          }
          return;
        }
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add(...HIGHLIGHT_CLASSES);
        highlightRef.current = target;
        // Highlight glows for 3 seconds, like the changed-field glow.
        timersRef.current.push(
          window.setTimeout(() => clearHighlight(), 3000)
        );

        // Position her beside the target once the smooth scroll settles.
        const place = () => {
          const rect = target.getBoundingClientRect();
          const bubbleW = 268;
          const bubbleH = 92;
          let left = rect.left - bubbleW - 12;
          let top = rect.top + rect.height / 2 - bubbleH / 2;
          if (left < 8) left = rect.right + 12;
          if (left + bubbleW > window.innerWidth - 8) {
            left = Math.max(8, window.innerWidth - bubbleW - 8);
            top = rect.top - bubbleH - 10;
          }
          top = Math.max(8, Math.min(top, window.innerHeight - bubbleH - 8));
          left = Math.max(8, Math.min(left, window.innerWidth - bubbleW - 8));
          setPos({ top, left });
        };
        setCaption(detail.captionUr);
        setVisible(true);
        timersRef.current.push(window.setTimeout(place, 380));
        timersRef.current.push(window.setTimeout(place, 900));

        if (detail.press) {
          // Let the customer see her point first, then press the button
          // in front of them.
          timersRef.current.push(
            window.setTimeout(() => {
              const btn =
                findSaveButton(target) || findSaveButton(document);
              if (btn) {
                btn.click();
                setCaption(PRESSED_CAPTION);
              }
            }, 1100)
          );
          // Stay a little longer so the press + caption are seen.
          timersRef.current.push(window.setTimeout(hide, 6500));
        } else {
          timersRef.current.push(window.setTimeout(hide, 4200));
        }
      };
      tryShow();
    };

    const onHide = () => hide();
    window.addEventListener(GUIDE_STEP_EVENT, onStep);
    window.addEventListener(GUIDE_HIDE_EVENT, onHide);
    return () => {
      window.removeEventListener(GUIDE_STEP_EVENT, onStep);
      window.removeEventListener(GUIDE_HIDE_EVENT, onHide);
      clearTimers();
      clearHighlight();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  return (
    <div
      className="fixed z-[100] pointer-events-none transition-all duration-500 ease-in-out"
      style={{ top: pos.top, left: pos.left }}
      aria-live="polite"
    >
      <div className="flex items-start gap-2 w-[268px]">
        <img
          src={CHARACTER_IMG}
          alt="Stone Expert گائیڈ"
          className="w-16 h-16 shrink-0 rounded-full object-cover object-top ring-2 ring-amber-400 shadow-lg bg-white"
        />
        <div className="relative flex-1 rounded-xl bg-slate-950/95 text-white border border-amber-400/60 shadow-xl px-3 py-2">
          <p className="text-[13px] font-bold leading-relaxed" dir="rtl">
            {caption}
          </p>
          <button
            type="button"
            aria-label="بند کریں"
            onClick={hide}
            className="pointer-events-auto absolute -top-2 -left-2 w-5 h-5 rounded-full bg-slate-800 text-white text-[11px] leading-none border border-white/30 cursor-pointer"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
