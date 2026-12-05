import { NextRequest, NextResponse } from 'next/server';
import {
  readServerCatalogStore,
  upsertServerMarble,
  deleteServerMarble,
  upsertServerFixingMaterial,
  deleteServerFixingMaterial,
  isSafeImageUrl,
} from '@/lib/server-catalog-store';
import { verifyAdminRequest } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const store = readServerCatalogStore();
    return NextResponse.json(store, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to read catalog store' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  // This endpoint rewrites the live server catalog overrides — admin only.
  // The GET read path stays public (the public site reads the store).
  const adminEmail = await verifyAdminRequest(req);
  if (!adminEmail) {
    return NextResponse.json({ error: 'Unauthorized: admin sign-in required' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : '';
    const id = typeof body?.id === 'string' ? body.id.trim() : '';

    if (!id || id.length > 128) {
      return NextResponse.json({ error: 'Valid item ID is required' }, { status: 400 });
    }

    if (action === 'upsert_marble') {
      const data = body?.data && typeof body.data === 'object' ? body.data : {};
      if ('imageUrl' in data && !isSafeImageUrl(data.imageUrl)) {
        return NextResponse.json({ error: 'Invalid imageUrl format' }, { status: 400 });
      }
      upsertServerMarble(id, data);
      return NextResponse.json({ success: true });
    }

    if (action === 'delete_marble') {
      deleteServerMarble(id);
      return NextResponse.json({ success: true });
    }

    if (action === 'upsert_fixing') {
      const data = body?.data && typeof body.data === 'object' ? body.data : {};
      if ('imageUrl' in data && !isSafeImageUrl(data.imageUrl)) {
        return NextResponse.json({ error: 'Invalid imageUrl format' }, { status: 400 });
      }
      upsertServerFixingMaterial(id, data);
      return NextResponse.json({ success: true });
    }

    if (action === 'delete_fixing') {
      deleteServerFixingMaterial(id);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unsupported catalog sync action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to sync catalog override' },
      { status: 500 }
    );
  }
}
