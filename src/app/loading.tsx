'use client';

import { Icons } from '@/components/icons';
import { LoadingSpinner } from '@/components/loading-spinner';

export default function GlobalLoading() {
  return (
    <div className="fixed inset-0 z-40 pointer-events-none flex flex-col items-center justify-center bg-background/60 backdrop-blur-[2px]">
      <div className="fixed top-0 left-0 right-0 h-1 bg-amber-500/20 overflow-hidden">
        <div className="h-full w-1/3 bg-gradient-to-r from-amber-500 via-[#dfb96c] to-amber-500 animate-pulse" />
      </div>
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-slate-950/90 border border-amber-500/30 px-6 py-5 shadow-2xl">
        <Icons.logo
          src="/logo.png"
          alt="Stone Expert Logo"
          className="h-14 w-14 rounded-full object-contain shadow-md"
        />
        <span className="font-headline text-sm font-extrabold tracking-wider text-[#dfb96c]">
          Stone Expert
        </span>
        {/* Round loading circle + a clear line, so an ordinary person knows
            at once that the app is still opening — no building picture. */}
        <LoadingSpinner
          size="md"
          label="Stone Expert کھل رہا ہے…"
          labelClassName="text-amber-100/80"
        />
      </div>
    </div>
  );
}
