import { NextRequest, NextResponse } from 'next/server';
import { authErrorResponse, verifyManagerRequest } from '@/lib/server-auth';

export async function GET(req: NextRequest) {
  const authResult = await verifyManagerRequest(req);
  if (!authResult.ok) return authErrorResponse(authResult);

  const hasBotToken = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  const hasChatId = Boolean(process.env.TELEGRAM_CHAT_ID?.trim());
  const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');

  return NextResponse.json({
    configured: hasBotToken && hasChatId,
    hasBotToken,
    hasChatId,
    webhookUrl: appUrl ? `${appUrl}/api/telegram/webhook` : '/api/telegram/webhook',
    cronUrl: appUrl ? `${appUrl}/api/cron/sweep` : '/api/cron/sweep',
  });
}
