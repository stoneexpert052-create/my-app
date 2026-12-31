import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/warm
// Lightweight warm-up ping: the client fires this once at browser idle
// after page load so the Firebase App Hosting instance is already awake
// when a visitor taps the voice button. A truly cold instance took
// 153s to mint a live token (2026-12-31), far beyond any client budget;
// waking it early is the mitigation short of a paid always-warm
// instance (minInstances), which is the owner's cost decision.
// No secrets, no token minting, nothing to abuse beyond waking the box.
export async function GET() {
  return NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
