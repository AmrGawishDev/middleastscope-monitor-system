import { NextRequest, NextResponse } from 'next/server';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';

export async function POST(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  try {
    const body = await req.json().catch(() => ({}));
    const text = typeof body?.text === 'string' ? body.text.trim() : '';

    if (!text || text.length > 4096) {
      return NextResponse.json(
        { error: 'Telegram message text must be between 1 and 4096 characters.' },
        { status: 400 }
      );
    }

    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

    if (!token || !chatId) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error:
            'Telegram Bot is not connected yet. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Settings > Secrets to publish directly to your Telegram channel.',
        },
        { status: 412 }
      );
    }

    const telegramRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: false,
      }),
    });

    const data = await telegramRes.json().catch(() => ({}));
    if (!telegramRes.ok || !data?.ok) {
      return NextResponse.json(
        {
          ok: false,
          configured: true,
          error: data?.description || 'Telegram API rejected the message request.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      configured: true,
      messageId: data.result?.message_id ?? null,
      sentAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to reach Telegram Bot API.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
