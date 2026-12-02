'use client';

import React, { ImgHTMLAttributes, useState } from 'react';

function normalizeLogoSrc(src?: string): string {
  const trimmed = (src || '').trim();
  if (!trimmed || trimmed === '/logo.svg' || trimmed === '/icon.svg') {
    return '/logo.png';
  }
  return trimmed;
}

function LogoComponent({ alt = 'Stone Expert Logo', src, className, onError, ...props }: ImgHTMLAttributes<HTMLImageElement> & { [key: string]: any }) {
  const [hasError, setHasError] = useState(false);
  const logoSrc = normalizeLogoSrc(src);

  if (hasError) {
    return (
      <span className={`inline-flex items-center justify-center font-extrabold text-amber-500 bg-slate-900 rounded-full border border-amber-500/30 text-[10px] px-2 py-1 shrink-0 uppercase tracking-widest ${className || ''}`}>
        STONE EXPERT
      </span>
    );
  }

  return (
    <img
      src={logoSrc}
      alt={alt}
      className={className}
      onError={(e) => {
        if (!hasError) {
          const target = e.currentTarget as HTMLImageElement;
          if (logoSrc !== '/logo.png' && target.src.indexOf('/logo.png') === -1) {
            target.src = '/logo.png';
          } else if (target.src.indexOf('/icon-512.png') === -1) {
            target.src = '/icon-512.png';
          } else {
            setHasError(true);
          }
        }
        if (onError) onError(e);
      }}
      {...props}
    />
  );
}

export const Icons = {
  logo: LogoComponent,
};
