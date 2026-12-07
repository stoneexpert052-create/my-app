'use client';

import { useEffect, useRef } from 'react';

// App-wide screen wake lock: keeps the phone screen on for as long as the
// Stone Expert app is open. Mounted once in AppProviders, so it is active on
// every page — voice assistant, calculators, product pages — not only during
// a voice session. The OS can drop the lock (e.g. when the tab is hidden or
// on low battery), so it is re-acquired whenever the page becomes visible
// again. Feature-detected: on browsers without navigator.wakeLock (old
// browsers, some in-app webviews) this silently does nothing and never
// blocks or crashes anything.
type WakeLockSentinelLike = {
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
};

type WakeLockLike = {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
};

function getWakeLock(): WakeLockLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { wakeLock?: WakeLockLike };
  return nav.wakeLock ?? null;
}

export function ScreenWakeLock() {
  const lockRef = useRef<WakeLockSentinelLike | null>(null);
  const releasedRef = useRef(false);

  useEffect(() => {
    releasedRef.current = false;

    const acquire = async () => {
      if (releasedRef.current) return;
      const wakeLock = getWakeLock();
      if (!wakeLock) return;
      // The API only grants a lock while the document is visible; a
      // request while hidden throws, so wait for the visibilitychange
      // handler to retry when the page is visible again.
      if (document.visibilityState !== 'visible') return;
      try {
        const lock = await wakeLock.request('screen');
        if (releasedRef.current) {
          await lock.release().catch(() => {});
          return;
        }
        lockRef.current = lock;
        // If the OS releases the lock while the page is still visible
        // (e.g. low battery), take it again.
        lock.addEventListener('release', () => {
          if (lockRef.current === lock) lockRef.current = null;
          if (!releasedRef.current && document.visibilityState === 'visible') {
            void acquire();
          }
        });
      } catch {
        // Wake lock unavailable or denied (e.g. battery saver) — the app
        // must keep working exactly as before.
      }
    };

    const release = async () => {
      const lock = lockRef.current;
      lockRef.current = null;
      if (lock) {
        try {
          await lock.release();
        } catch {
          // already released
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    const onPageHide = () => {
      releasedRef.current = true;
      void release();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      releasedRef.current = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      void release();
    };
  }, []);

  return null;
}
