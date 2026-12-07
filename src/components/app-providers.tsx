'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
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

const GeminiLiveConcierge = dynamic(
  () =>
    retryDynamicImport(() =>
      import('@/components/gemini-live-concierge').then((m) => m.GeminiLiveConcierge)
    ),
  { ssr: false }
);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const isDashboardRoute = pathname.startsWith('/dashboard');
  const isInternalPortal =
    isDashboardRoute ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/representative') ||
    pathname.startsWith('/supplier');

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
                    {!isInternalPortal && (
                      <ChunkErrorBoundary>
                        <GeminiLiveConcierge />
                      </ChunkErrorBoundary>
                    )}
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
