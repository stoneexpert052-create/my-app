'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { warmupAllAppData } from '@/lib/admin-actions';
import { getClientInstantMarbles } from '@/lib/instant-catalog';
import { getSeoImageUrl } from '@/lib/seo';

const PRODUCTION_PUBLIC_ROUTES = [
  '/products',
  '/services',
  '/build-your-home',
  '/renovation',
  '/contact',
];

export function AppPreloader() {
  const router = useRouter();
  const pathname = usePathname();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    if (typeof window === 'undefined') return;
    if (pathname?.startsWith('/dashboard')) return;

    startedRef.current = true;
    let cancelled = false;

    const runWarmup = async () => {
      if (cancelled) return;

      // 1. Gently warm secondary data only AFTER initial screen is interactive
      warmupAllAppData().catch(() => {});

      // 2. Ask active Service Worker to cache official logo and top 8 thumbnails locally
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        try {
          const topImageUrls = [
            '/logo.png',
            ...getClientInstantMarbles()
              .slice(0, 8)
              .map((m) => (m.imageUrl ? getSeoImageUrl(m.imageUrl, m.name, { productId: m.id }) : ''))
              .filter(Boolean),
          ];
          if (topImageUrls.length > 0) {
            navigator.serviceWorker.controller.postMessage({
              type: 'WARM_URLS',
              urls: topImageUrls,
            });
          }
        } catch {
          // Non-critical warmup failure
        }
      }

      // 3. Only prefetch routes in production so dev server never stalls compiling unused pages
      if (process.env.NODE_ENV !== 'production') return;

      await new Promise((resolve) => setTimeout(resolve, 600));
      for (let i = 0; i < PRODUCTION_PUBLIC_ROUTES.length; i++) {
        if (cancelled) return;
        const route = PRODUCTION_PUBLIC_ROUTES[i];
        if (route !== pathname) {
          try {
            router.prefetch(route);
          } catch {
            // Ignore transient prefetch errors
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    };

    const timer = setTimeout(() => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof win.requestIdleCallback === 'function') {
        win.requestIdleCallback(() => runWarmup(), { timeout: 2000 });
      } else {
        runWarmup();
      }
    }, 3500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pathname, router]);

  return null;
}
