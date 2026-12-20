import { NextRequest, NextResponse } from 'next/server';
import {
  collectLiveMiddleEastNews,
  getLatestLiveCache,
} from '@/lib/live-collector';
import { DEFAULT_SOURCES } from '@/lib/seed-data';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';
import type { NewsSource } from '@/lib/types';

export async function GET(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  const cached = getLatestLiveCache();
  if (!cached) {
    return NextResponse.json({
      cached: false,
      articles: [],
      reports: [],
      rawItemsFetched: 0,
      relevantItemsCount: 0,
      excludedItemsCount: 0,
      groundingCount: 0,
      collectedAt: null,
      sourcesScanned: 0,
      sourcesSucceeded: 0,
      sourcesFailed: 0,
      failedSources: [],
    });
  }

  return NextResponse.json({
    cached: true,
    ...cached,
  });
}

export async function POST(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  try {
    const body = await req.json().catch(() => ({}));
    const rawSources: NewsSource[] = Array.isArray(body?.sources)
      ? body.sources
      : DEFAULT_SOURCES;
    const focusTopic =
      typeof body?.focusTopic === 'string' ? body.focusTopic.trim().slice(0, 140) : '';

    const result = await collectLiveMiddleEastNews(rawSources, focusTopic);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unable to complete live Middle East news sweep.';
    const status = message.includes('Enable at least one') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
