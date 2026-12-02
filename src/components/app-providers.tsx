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

const FloatingAdminAiWidget = dynamic(
  () =>
    retryDynamicImport(() =>
      import('@/components/admin-ai/floating-ai-widget').then((m) => m.FloatingAdminAiWidget)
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

  const [adminWidgetActivated, setAdminWidgetActivated] = React.useState(isDashboardRoute);
  const [initialAdminEvent, setInitialAdminEvent] = React.useState<
    'sale-ribbon' | 'scanner' | 'live' | 'minimized' | null
  >(null);

  React.useEffect(() => {
    if (isDashboardRoute) {
      setAdminWidgetActivated(true);
    }
  }, [isDashboardRoute]);

  React.useEffect(() => {
    if (adminWidgetActivated) return;
    const onSaleRibbon = () => {
      setInitialAdminEvent('sale-ribbon');
      setAdminWidgetActivated(true);
    };
    const onScanner = () => {
      setInitialAdminEvent('scanner');
      setAdminWidgetActivated(true);
    };
    const onLive = () => {
      setInitialAdminEvent('live');
      setAdminWidgetActivated(true);
    };
    const onMinimized = () => {
      setInitialAdminEvent('minimized');
      setAdminWidgetActivated(true);
    };
    window.addEventListener('open-admin-ai-sale-ribbon', onSaleRibbon);
    window.addEventListener('open-admin-ai-scanner', onScanner);
    window.addEventListener('open-admin-live-supervisor', onLive);
    window.addEventListener('open-admin-live-supervisor-minimized', onMinimized);
    return () => {
      window.removeEventListener('open-admin-ai-sale-ribbon', onSaleRibbon);
      window.removeEventListener('open-admin-ai-scanner', onScanner);
      window.removeEventListener('open-admin-live-supervisor', onLive);
      window.removeEventListener('open-admin-live-supervisor-minimized', onMinimized);
    };
  }, [adminWidgetActivated]);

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
                    {adminWidgetActivated && (
                      <ChunkErrorBoundary>
                        <FloatingAdminAiWidget
                          globalMode={true}
                          initialEvent={initialAdminEvent}
                        />
                      </ChunkErrorBoundary>
                    )}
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
