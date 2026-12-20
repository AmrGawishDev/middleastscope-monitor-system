import { NextRequest, NextResponse } from 'next/server';
import {
  collectLiveMiddleEastNews,
  getLatestLiveCache,
} from '@/lib/live-collector';
import { formatTelegramDigest } from '@/lib/news-engine';
import { DEFAULT_SOURCES } from '@/lib/seed-data';

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (expectedSecret) {
      const provided = req.headers.get('x-telegram-bot-api-secret-token');
      if (provided !== expectedSecret) {
        return NextResponse.json({ error: 'Unauthorized webhook caller.' }, { status: 401 });
      }
    }

    const update = await req.json().catch(() => null);
    const chatId = update?.message?.chat?.id;
    const text = typeof update?.message?.text === 'string' ? update.message.text.trim() : '';

    if (!chatId || !text) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    let reply = '';
    if (text.startsWith('/top') || text.startsWith('/brief')) {
      const lang = text.includes('en') ? 'en' : 'ar';
      const live = getLatestLiveCache() ?? (await collectLiveMiddleEastNews(DEFAULT_SOURCES));
      reply = formatTelegramDigest(live.articles, lang, 3, true);
    } else if (text.startsWith('/sources')) {
      reply =
        'Monitored Middle East Sources:\n' +
        DEFAULT_SOURCES.map((s) => `• ${s.name}: ${s.url}`).join('\n');
    } else {
      reply =
        'Middle East Scope | MES Telegram Bot\nCommands:\n/top — Live top 3 prioritized Middle East stories (AR)\n/top en — Live top 3 prioritized Middle East stories (EN)\n/sources — List configured official & wire sources';
    }

    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token) {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: reply,
          disable_web_page_preview: true,
        }),
      });
    }

    return NextResponse.json({ ok: true, handled: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
