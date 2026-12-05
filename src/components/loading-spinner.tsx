'use client';

// Lightweight round loading circle + one short line saying what is happening.
// Pure CSS — no picture, no extra download, fast on mobile.
//
// Used while a picture or a page is still loading, so the customer never
// stares at a stuck building/house photo wondering what the app is doing.
// Example: <LoadingSpinner size="md" label="تصویر لوڈ ہو رہی ہے…" />

type LoadingSpinnerProps = {
  /** Short line under the circle, e.g. "تصویر لوڈ ہو رہی ہے…" */
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Extra classes for the wrapper (positioning etc.) */
  className?: string;
  /** Extra classes for the label text */
  labelClassName?: string;
};

const RING_SIZES: Record<NonNullable<LoadingSpinnerProps['size']>, string> = {
  sm: 'h-6 w-6 border-2',
  md: 'h-10 w-10 border-4',
  lg: 'h-14 w-14 border-4',
};

export function LoadingSpinner({
  label,
  size = 'md',
  className = '',
  labelClassName = '',
}: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      aria-label={label || 'Loading'}
      className={`flex flex-col items-center justify-center gap-2 ${className}`}
    >
      <div
        className={`${RING_SIZES[size]} rounded-full border-amber-500/25 border-t-amber-500 animate-spin`}
        aria-hidden="true"
      />
      {label ? (
        <span className={`text-xs font-bold text-muted-foreground ${labelClassName}`}>
          {label}
        </span>
      ) : null}
    </div>
  );
}
