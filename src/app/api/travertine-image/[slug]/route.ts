import { NextResponse } from 'next/server';
import {
  RED_TRAVERTINE,
  RED_TRAVERTINE_DESIGN_1,
  RED_TRAVERTINE_DESIGN_2,
  RED_TRAVERTINE_DESIGN_3,
  SILVER_TRAVERTINE,
  SILVER_TRAVERTINE_DESIGN_1,
  SILVER_TRAVERTINE_DESIGN_2,
  SILVER_TRAVERTINE_DESIGN_3,
} from '@/lib/travertine-images';

export const runtime = 'nodejs';

// Owner-supplied travertine textures, embedded in travertine-images.ts
// (the GitHub connector cannot push binary files) and served here so
// the ~460 KB of image data never enters the client JS bundle.
const IMAGES: Record<string, string> = {
  'red-travertine': RED_TRAVERTINE,
  'red-travertine-design-1': RED_TRAVERTINE_DESIGN_1,
  'red-travertine-design-2': RED_TRAVERTINE_DESIGN_2,
  'red-travertine-design-3': RED_TRAVERTINE_DESIGN_3,
  'silver-travertine': SILVER_TRAVERTINE,
  'silver-travertine-design-1': SILVER_TRAVERTINE_DESIGN_1,
  'silver-travertine-design-2': SILVER_TRAVERTINE_DESIGN_2,
  'silver-travertine-design-3': SILVER_TRAVERTINE_DESIGN_3,
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const dataUri = IMAGES[(slug || '').replace(/\.webp$/i, '')];
  if (!dataUri) return new NextResponse('Not found', { status: 404 });
  const base64 = dataUri.split(',')[1] || '';
  return new NextResponse(Buffer.from(base64, 'base64'), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
