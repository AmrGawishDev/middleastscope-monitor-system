import { NextRequest, NextResponse } from 'next/server';
import { isSafeHttpUrl, normalizeSourceUrl } from '@/lib/news-engine';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB cap

export async function GET(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  const rawUrl = req.nextUrl.searchParams.get('url') ?? '';
  const targetUrl = normalizeSourceUrl(rawUrl);

  if (!targetUrl || !isSafeHttpUrl(targetUrl)) {
    return NextResponse.json(
      { error: 'Only valid public http/https image URLs are allowed.' },
      { status: 400 }
    );
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MiddleEastScopeImageProxy/1.0)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
      cache: 'force-cache',
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Image server returned HTTP ${upstream.status}.` },
        { status: 502 }
      );
    }

    if (upstream.url && !isSafeHttpUrl(upstream.url)) {
      return NextResponse.json(
        { error: 'Redirect target is not a valid public URL.' },
        { status: 400 }
      );
    }

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) {
      return NextResponse.json(
        { error: 'Target URL did not return an image.' },
        { status: 415 }
      );
    }

    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Image exceeds 5 MB limit.' }, { status: 413 });
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Image exceeds 5 MB limit.' }, { status: 413 });
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType.split(';')[0].trim(),
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Could not load remote image within timeout.' },
      { status: 504 }
    );
  }
}
