export default function GlobalLoading() {
  // Slim top progress bar only. The old full-screen splash card hid the
  // page on every navigation and made the site feel slow; content must
  // stay visible while the next route loads.
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-amber-500/20"
      role="progressbar"
      aria-label="Loading"
    >
      <div className="h-full w-1/3 animate-pulse bg-gradient-to-r from-amber-500 via-[#dfb96c] to-amber-500" />
    </div>
  );
}
