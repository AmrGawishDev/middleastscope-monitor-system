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
    const result = await collectLiveMiddleEastNews(DEFAULT_SOURCES);

    let telegramDelivered = false;
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (token && chatId && result.articles.length > 0) {
      const digest = formatTelegramDigest(result.articles, 'ar', 3, true);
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

    return NextResponse.json({
      ok: true,
      rawItemsFetched: result.rawItemsFetched,
      collectedCount: result.articles.length,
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
