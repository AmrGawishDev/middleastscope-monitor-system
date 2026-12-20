import { NextRequest, NextResponse } from 'next/server';
import { collectLiveMiddleEastNews } from '@/lib/live-collector';
import { DEFAULT_SOURCES } from '@/lib/seed-data';
import { formatTelegramDigest } from '@/lib/news-engine';

async function handleScheduledSweep(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized cron trigger.' }, { status: 401 });
    }
  }

  try {
    let targetSources = DEFAULT_SOURCES;
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (Array.isArray(body?.sources) && body.sources.length > 0) {
        targetSources = body.sources;
      }
    }

    const result = await collectLiveMiddleEastNews(targetSources);

    let telegramDelivered = false;
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (token && chatId && result.articles.length > 0) {
      const breakingStories = result.articles.filter(
        (a) => a.priorityTier === 'urgent' && !a.isDuplicateCoverage
      );
      if (breakingStories.length > 0) {
        const digest = formatTelegramDigest(breakingStories, 'ar', 3, true);
        const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: digest,
            disable_web_page_preview: false,
          }),
        });
        telegramDelivered = tgRes.ok;
      }
    }

    return NextResponse.json({
      ok: result.sourcesFailed < result.sourcesScanned,
      rawItemsFetched: result.rawItemsFetched,
      relevantItemsCount: result.relevantItemsCount,
      excludedItemsCount: result.excludedItemsCount,
      collectedCount: result.articles.length,
      sourcesScanned: result.sourcesScanned,
      sourcesSucceeded: result.sourcesSucceeded,
      sourcesFailed: result.sourcesFailed,
      failedSources: result.failedSources,
      warning: result.warning,
      telegramDelivered,
      ranAt: result.collectedAt,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Cron sweep error.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleScheduledSweep(req);
}

export async function POST(req: NextRequest) {
  return handleScheduledSweep(req);
}
