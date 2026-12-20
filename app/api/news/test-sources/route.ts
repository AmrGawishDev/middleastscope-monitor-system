import { NextRequest, NextResponse } from 'next/server';
import { fetchLiveItemsFromSources } from '@/lib/live-fetcher';
import { DEFAULT_SOURCES } from '@/lib/seed-data';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';
import type { NewsSource } from '@/lib/types';

export async function POST(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  try {
    const body = await req.json().catch(() => ({}));
    const rawSources: NewsSource[] = Array.isArray(body?.sources)
      ? body.sources
      : DEFAULT_SOURCES;

    if (rawSources.length === 0) {
      return NextResponse.json(
        { error: 'No monitored sources provided to test.' },
        { status: 400 }
      );
    }

    const fetched = await fetchLiveItemsFromSources(rawSources);
    const failedSources = fetched.reports
      .filter((r) => r.method === 'failed')
      .map((r) => ({
        sourceId: r.sourceId,
        sourceName: r.sourceName,
        sourceUrl: r.sourceUrl,
        error: r.error || r.note,
      }));

    return NextResponse.json({
      testedAt: new Date().toISOString(),
      totalSources: rawSources.length,
      sourcesAttempted: fetched.sourcesAttempted,
      sourcesSucceeded: fetched.sourcesSucceeded,
      sourcesFailed: fetched.sourcesFailed,
      sourcesSkipped: fetched.sourcesSkipped,
      rawItemsFetched: fetched.totalRawFetched,
      relevantItemsCount: fetched.totalRelevant,
      excludedItemsCount: fetched.totalExcluded,
      failedSources,
      reports: fetched.reports,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unable to test monitored news sources.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
