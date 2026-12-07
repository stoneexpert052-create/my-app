import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/live-token
// Mints a short-lived ephemeral token so the browser can open a WebSocket
// DIRECTLY to the Gemini Live API (BidiGenerateContentConstrained) — the old
// /api/live-ws relay only existed inside the custom server.ts, which Firebase
// App Hosting never runs, so the assistant could never connect in production.
//
// The GEMINI_API_KEY never leaves the server: only the token NAME
// ("auth_tokens/...") is returned. The token is single-use, may only start a
// new session for 60 seconds, and expires after 30 minutes. No
// LiveEphemeralParameters are baked in, so each session can use its own
// configuration (model, voice, tools) sent from the browser at setup.
export async function POST() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured on the server.' },
      { status: 500 }
    );
  }

  try {
    // Ephemeral tokens are supported in v1alpha only (per the @google/genai docs).
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1alpha' } });
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 60 * 1000).toISOString(),
      },
    });

    if (!token?.name) {
      throw new Error('Token mint returned no token name.');
    }

    return NextResponse.json({
      token: token.name,
      expiresInSeconds: 30 * 60,
    });
  } catch (err: any) {
    console.error('[live-token] Failed to mint ephemeral token:', err?.message || err);
    return NextResponse.json(
      { error: 'Could not reach the voice service. Please try again.' },
      { status: 502 }
    );
  }
}
