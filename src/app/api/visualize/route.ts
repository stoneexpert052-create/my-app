import { NextResponse } from 'next/server';
import { GoogleGenAI, Modality } from '@google/genai';

export const runtime = 'nodejs';
export const maxDuration = 60;

// POST /api/visualize
// Body: { photoBase64: string (data URL or raw base64, jpeg/png),
//         slabBase64?: string (data URL or raw base64),
//         slabImageUrl?: string (fetched server-side when no slabBase64),
//         area: 'flooring' | 'kitchen' | 'vanity' | 'front' | 'feature_wall',
//         marbleName?: string }
// Returns: { image: 'data:image/png;base64,...' } or { error: '...' }.
// Uses the SAME Gemini API key the live assistant already uses
// (GEMINI_API_KEY). No new key, no new paid service.
const AREA_PROMPT: Record<string, string> = {
  flooring: 'the floor',
  kitchen: 'the kitchen countertop',
  vanity: 'the bathroom vanity top',
  front: 'the front elevation / facade',
  feature_wall: 'the feature wall',
};

const MAX_BODY_BYTES = 12 * 1024 * 1024;

function splitDataUrl(value: string): { mime: string; data: string } | null {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(value.trim());
  if (m) return { mime: m[1], data: m[2] };
  if (/^[A-Za-z0-9+/=_-]+$/.test(value.trim()) && value.trim().length > 100) {
    return { mime: 'image/jpeg', data: value.trim() };
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'AI render is not set up on the server yet (GEMINI_API_KEY is missing). The quick preview on your photo still works — please use that for now.',
        },
        { status: 503 }
      );
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Photo is too large. Please use a smaller photo (under 10 MB).' },
        { status: 413 }
      );
    }
    const body = JSON.parse(raw) as {
      photoBase64?: string;
      slabBase64?: string;
      slabImageUrl?: string;
      area?: string;
      marbleName?: string;
    };

    const photo = body.photoBase64 ? splitDataUrl(body.photoBase64) : null;
    if (!photo) {
      return NextResponse.json({ error: 'No photo was sent. Please upload a photo first.' }, { status: 400 });
    }

    // Marble slab image: prefer the base64 the browser already loaded,
    // otherwise fetch the slab URL server-side (no browser CORS problem).
    let slab: { mime: string; data: string } | null =
      body.slabBase64 ? splitDataUrl(body.slabBase64) : null;
    if (!slab && body.slabImageUrl) {
      try {
        const res = await fetch(body.slabImageUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error(`slab fetch failed: ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        const mime = res.headers.get('content-type') || 'image/jpeg';
        slab = { mime: mime.split(';')[0], data: buf.toString('base64') };
      } catch {
        return NextResponse.json(
          { error: 'Could not load the marble photo. Please pick another marble and try again.' },
          { status: 400 }
        );
      }
    }
    if (!slab) {
      return NextResponse.json({ error: 'Please pick a marble first.' }, { status: 400 });
    }

    const areaKey = AREA_PROMPT[body.area || ''] ? (body.area as string) : 'flooring';
    const areaText = AREA_PROMPT[areaKey];
    const marbleName = (body.marbleName || 'this marble').trim();

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: photo.mime, data: photo.data } },
            { inlineData: { mimeType: slab.mime, data: slab.data } },
            {
              text: `Edit the FIRST photo: replace ONLY ${areaText} with the marble shown in the SECOND photo (${marbleName}). Keep everything else in the first photo exactly the same — same room, same furniture, same walls, same lighting, same camera angle and perspective. The new ${areaText} must look like a real installed surface made of this exact stone, with its natural veins and colour, realistic scale, soft shadows and reflections. Photorealistic, high quality. Return only the edited photo, no text.`,
            },
          ],
        },
      ],
      config: { responseModalities: [Modality.IMAGE] },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find(
      (p: { inlineData?: { data?: string; mimeType?: string } }) => p.inlineData?.data
    );
    if (!imagePart?.inlineData?.data) {
      return NextResponse.json(
        { error: 'The AI could not make the picture this time. Please try again.' },
        { status: 502 }
      );
    }
    const outMime = imagePart.inlineData.mimeType || 'image/png';
    return NextResponse.json({ image: `data:${outMime};base64,${imagePart.inlineData.data}` });
  } catch (error: unknown) {
    console.error('Visualize API error:', error);
    return NextResponse.json(
      { error: 'Something went wrong while making the picture. Please try again.' },
      { status: 500 }
    );
  }
}
