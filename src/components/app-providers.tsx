'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Mic, Loader2 } from 'lucide-react';
import { FirebaseClientProvider } from '@/firebase/provider';
import { LanguageProvider } from '@/context/language-context';
import { ThemeProvider } from '@/context/theme-context';
import { AdminBackgroundProvider } from '@/context/admin-background-context';
import { PwaProvider } from '@/components/pwa-provider';
import { OrderSummaryProvider } from '@/context/order-summary-context';
import { CalculationProvider } from '@/context/calculation-context';
import { FullscreenImageProvider } from '@/context/fullscreen-image-context';
import { AppBackground } from '@/components/app-background';
import dynamic from 'next/dynamic';
import { Toaster } from '@/components/ui/toaster';
import { SharedDomainRedirect } from '@/components/shared-domain-redirect';
import { AppPreloader } from '@/components/app-preloader';
import { VisitTracker } from '@/components/visit-tracker';
import { ScreenWakeLock } from '@/components/screen-wake-lock';
import {
  ChunkErrorBoundary,
  ChunkRecoveryListener,
  retryDynamicImport,
} from '@/components/chunk-resilience';

// A FRESH dynamic component on every retry (2026-12-07 fix): next/dynamic
// is React.lazy, and React.lazy CACHES a rejected import forever on the
// same component object. The old code only bumped the error boundary's key,
// so the same lazy component threw the same cached rejection again and the
// pill reappeared unchanged — tapping "reopen" did literally nothing live.
// A new dynamic() call = a new lazy = a genuinely new import attempt.
function makeVoiceWidget() {
  return dynamic(
    () =>
      retryDynamicImport(() =>
        import('@/components/gemini-live-concierge').then((m) => m.GeminiLiveConcierge)
      ),
    {
      ssr: false,
      loading: () => <VoiceAssistantPill loading />,
    }
  );
}

// VOICE FALLBACK PILL (2026-12-07): the live voice assistant vanished
// from the site with no trace. The cause in code: the widget is loaded
// with next/dynamic and wrapped in ChunkErrorBoundary, whose fallback was
// null — so a stale chunk after a deploy, or any render error inside the
// widget, made the whole assistant disappear silently, with no button
// and no way back, while the rest of the site worked fine. This pill is
// the way back: it always shows in the same spot as the real button, and
// tapping it rebuilds the widget from a fresh dynamic() call (new lazy =
// new import attempt) and remounts the boundary. Never render null here.
function VoiceAssistantPill({
  loading,
  onRetry,
}: {
  loading?: boolean;
  onRetry?: () => void;
}) {
  return (
    <div className="fixed bottom-4 left-4 z-50">
      {loading || !onRetry ? (
        <div className="h-11 px-4 rounded-full shadow-2xl border-2 gap-2 bg-slate-950 text-amber-300 border-amber-500/60 flex items-center">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="text-xs font-extrabold">لائیو وائس کھل رہا ہے…</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={onRetry}
          className="h-11 px-4 rounded-full shadow-2xl border-2 gap-2 bg-slate-950 hover:bg-slate-900 text-amber-300 border-amber-500/60 hover:scale-105 transition-all cursor-pointer flex items-center"
        >
          <Mic className="h-4 w-4" />
          <span className="text-xs font-extrabold">لائیو صوتی گائیڈ — دوبارہ کھولیں</span>
        </button>
      )}
    </div>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const isDashboardRoute = pathname.startsWith('/dashboard');
  const isInternalPortal =
    isDashboardRoute ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/representative') ||
    pathname.startsWith('/supplier');
  // Remount key for the voice widget: bumping it clears a boundary error
  // and retries the dynamic import (see VoiceAssistantPill above).
  const [voiceMountKey, setVoiceMountKey] = useState(0);
  // The widget component itself, rebuilt fresh on every retry: a new
  // dynamic() call is the only thing that makes React.lazy re-run a
  // failed import. A key bump alone cannot do it (see makeVoiceWidget).
  const [VoiceWidget, setVoiceWidget] = useState(() => makeVoiceWidget());
  const retryVoiceWidget = useCallback(() => {
    setVoiceWidget(() => makeVoiceWidget());
    setVoiceMountKey((k) => k + 1);
  }, []);
  // Speed: the voice widget chunk is heavy and was competing with the
  // homepage's own JS on first load. Show the pill immediately, but only
  // download/mount the real widget once the browser is idle (or after
  // 2.5s at the latest), so the page becomes usable first.
  const [voiceReady, setVoiceReady] = useState(false);
  useEffect(() => {
    if (isInternalPortal) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    let timer: number | undefined;
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(() => setVoiceReady(true), { timeout: 2500 });
    } else {
      timer = window.setTimeout(() => setVoiceReady(true), 1500);
    }
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [isInternalPortal]);

  return (
    <FirebaseClientProvider>
      <LanguageProvider>
        <ThemeProvider>
          <AdminBackgroundProvider>
            <PwaProvider>
              <OrderSummaryProvider>
                <CalculationProvider>
                  <FullscreenImageProvider>
                    <ChunkRecoveryListener />
                    <SharedDomainRedirect />
                    <AppBackground />
                    <AppPreloader />
                    {children}
                    {!isInternalPortal &&
                      (voiceReady ? (
                        <ChunkErrorBoundary
                          key={voiceMountKey}
                          fallback={
                            <VoiceAssistantPill onRetry={retryVoiceWidget} />
                          }
                        >
                          <VoiceWidget />
                        </ChunkErrorBoundary>
                      ) : (
                        <VoiceAssistantPill loading />
                      ))}
                    {/* Anonymous visit counter — fire-and-forget, never
                        blocks the page; counts only in the admin panel. */}
                    <VisitTracker />
                    {/* App-wide screen wake lock: keeps the phone screen on
                        while the app is open (voice assistant included). */}
                    <ScreenWakeLock />
                    <Toaster />
                  </FullscreenImageProvider>
                </CalculationProvider>
              </OrderSummaryProvider>
            </PwaProvider>
          </AdminBackgroundProvider>
        </ThemeProvider>
      </LanguageProvider>
    </FirebaseClientProvider>
  );
}
