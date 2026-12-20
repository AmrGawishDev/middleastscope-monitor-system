'use client';

import { useState } from 'react';
import { Check, Copy, Send } from 'lucide-react';
import type { LanguageMode, NewsArticle, TelegramPreferences } from '@/lib/types';
import {
  formatTelegramDigest,
  formatTelegramMessage,
  normalizePriorityScore,
} from '@/lib/news-engine';

interface TelegramBotViewProps {
  articles: NewsArticle[];
  preferences: TelegramPreferences;
  onPreferencesChange: (next: TelegramPreferences) => void;
  serverStatus: {
    configured: boolean;
    hasBotToken: boolean;
    hasChatId: boolean;
    webhookUrl: string;
  };
  onSendDigest: (messageText: string) => Promise<void>;
  isSending: boolean;
  sendFeedback: { ok: boolean; message: string } | null;
}

export default function TelegramBotView({
  articles,
  preferences,
  onPreferencesChange,
  serverStatus,
  onSendDigest,
  isSending,
  sendFeedback,
}: TelegramBotViewProps) {
  const [previewMode, setPreviewMode] = useState<'digest' | 'single'>('digest');
  const [selectedArticleId, setSelectedArticleId] = useState(articles[0]?.id ?? '');
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const selectedArticle =
    articles.find((a) => a.id === selectedArticleId) ?? articles[0] ?? null;

  const previewText =
    previewMode === 'single' && selectedArticle
      ? formatTelegramMessage(
          selectedArticle,
          preferences.language,
          preferences.includeReferences
        )
      : formatTelegramDigest(
          articles,
          preferences.language,
          preferences.digestCount,
          preferences.includeReferences
        );

  const handleCopyPreview = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(serverStatus.webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Telegram Bot & Channel Dispatch
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Push prioritized Middle East digests or individual alerts to your editorial Telegram
            channel and handle live bot commands.
          </p>
        </div>

        <div className="text-xs font-medium text-slate-700">
          Bot Server Status:{' '}
          <span
            className={
              serverStatus.configured
                ? 'text-emerald-700 font-semibold'
                : 'text-amber-700 font-semibold'
            }
          >
            {serverStatus.configured ? 'Connected via Server Secrets' : 'Awaiting Bot Secrets'}
          </span>
        </div>
      </div>

      {/* Architecture Clarity Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Delivery Preferences & Connection Setup */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white border border-stone-200 p-5 sm:p-6 space-y-5">
            <h2 className="font-serif text-xl font-semibold text-[#181614]">
              01. Briefing Delivery Rules
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              Use this web desk to curate sources and design Instagram carousels, while pushing
              prioritized alerts directly to your editorial Telegram channel or team group.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <span className="block text-xs font-medium text-stone-500 mb-1.5">
                  Briefing Language
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 rounded-sm">
                  {(['ar', 'en'] as LanguageMode[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => onPreferencesChange({ ...preferences, language: lang })}
                      aria-pressed={preferences.language === lang}
                      className={`py-1.5 text-xs font-medium rounded-xs cursor-pointer ${
                        preferences.language === lang
                          ? 'bg-white text-[#181614] shadow-xs'
                          : 'text-stone-600'
                      } ${lang === 'ar' ? 'font-arabic' : ''}`}
                    >
                      {lang === 'ar' ? 'العربية' : 'English'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-stone-500 mb-1.5">
                  Digest Length
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 rounded-sm">
                  {([3, 5] as const).map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onPreferencesChange({ ...preferences, digestCount: count })}
                      aria-pressed={preferences.digestCount === count}
                      className={`py-1.5 text-xs font-medium rounded-xs cursor-pointer ${
                        preferences.digestCount === count
                          ? 'bg-white text-[#181614] shadow-xs'
                          : 'text-stone-600'
                      }`}
                    >
                      Top {count} Stories
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-stone-100">
              <label className="flex items-center justify-between gap-3 text-sm text-[#181614] cursor-pointer">
                <span>Include clickable reference URLs in every message</span>
                <input
                  type="checkbox"
                  checked={preferences.includeReferences}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      includeReferences: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-[#181614]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-sm text-[#181614] cursor-pointer">
                <span>Auto-dispatch digest after scheduled 1h / 6h / 12h / 24h sweeps</span>
                <input
                  type="checkbox"
                  checked={preferences.autoPushUrgent}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      autoPushUrgent: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-[#181614]"
                />
              </label>
            </div>
          </div>

          {/* Bot Connection & Webhook Reference */}
          <div className="bg-white border border-stone-200 p-5 sm:p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-[#181614]">
              02. Connecting Your Telegram Bot
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              For security, bot credentials stay strictly on the server. Add{' '}
              <code className="font-mono text-xs bg-stone-100 px-1.5 py-0.5 text-[#181614]">
                TELEGRAM_BOT_TOKEN
              </code>{' '}
              (from @BotFather) and{' '}
              <code className="font-mono text-xs bg-stone-100 px-1.5 py-0.5 text-[#181614]">
                TELEGRAM_CHAT_ID
              </code>{' '}
              in <strong>Settings &gt; Secrets</strong>.
            </p>

            <div className="pt-2 border-t border-stone-100 space-y-2 text-xs">
              <div className="flex items-center justify-between text-stone-600">
                <span>Bot Webhook Endpoint</span>
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="inline-flex items-center gap-1 font-medium text-[#181614] hover:text-[#9F1239] cursor-pointer"
                >
                  {copiedWebhook ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="font-mono text-xs bg-[#FAF8F4] border border-stone-200 p-2.5 text-[#181614] break-all">
                {serverStatus.webhookUrl}
              </p>
            </div>

            <div className="pt-2 border-t border-stone-100">
              <p className="text-xs font-medium text-stone-500 mb-2">
                Supported Telegram Bot Commands
              </p>
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-baseline gap-3">
                  <dt className="font-mono font-semibold text-[#181614] w-20 shrink-0">/top</dt>
                  <dd className="text-stone-600">Returns top 3 prioritized Middle East stories in Arabic</dd>
                </div>
                <div className="flex items-baseline gap-3">
                  <dt className="font-mono font-semibold text-[#181614] w-20 shrink-0">/top en</dt>
                  <dd className="text-stone-600">Returns top 3 prioritized Middle East stories in English</dd>
                </div>
                <div className="flex items-baseline gap-3">
                  <dt className="font-mono font-semibold text-[#181614] w-20 shrink-0">/sources</dt>
                  <dd className="text-stone-600">Lists all monitored official pages & news outlets</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Right: Live Interactive Message Preview & Publish Controls */}
        <div className="lg:col-span-6">
          <div className="bg-white border border-stone-200 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-xl font-semibold text-[#181614]">
                Live Telegram Dispatch Preview
              </h2>

              <div className="inline-flex items-center p-0.5 bg-stone-100 rounded-sm">
                <button
                  type="button"
                  onClick={() => setPreviewMode('digest')}
                  className={`px-3 py-1 text-xs font-medium rounded-xs cursor-pointer ${
                    previewMode === 'digest'
                      ? 'bg-white text-[#181614] shadow-xs'
                      : 'text-stone-600'
                  }`}
                >
                  Priority Digest
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('single')}
                  className={`px-3 py-1 text-xs font-medium rounded-xs cursor-pointer ${
                    previewMode === 'single'
                      ? 'bg-white text-[#181614] shadow-xs'
                      : 'text-stone-600'
                  }`}
                >
                  Single Story
                </button>
              </div>
            </div>

            {previewMode === 'single' && (
              <select
                value={selectedArticle?.id ?? ''}
                onChange={(e) => setSelectedArticleId(e.target.value)}
                aria-label="Select story for Telegram preview"
                className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF8F4] border border-stone-200 rounded-sm text-[#181614]"
              >
                {articles.map((art) => (
                  <option key={art.id} value={art.id}>
                    [{normalizePriorityScore(art.priorityScore)}/10]{' '}
                    {preferences.language === 'ar' ? art.headlineAr : art.headlineEn}
                  </option>
                ))}
              </select>
            )}

            <div
              dir={preferences.language === 'ar' ? 'rtl' : 'ltr'}
              className={`bg-[#FAF8F4] border border-stone-200 p-4 sm:p-5 text-sm text-[#181614] whitespace-pre-wrap leading-relaxed max-h-[420px] overflow-y-auto ${
                preferences.language === 'ar' ? 'font-arabic' : 'font-sans'
              }`}
            >
              {previewText}
            </div>

            {sendFeedback && (
              <p
                role="status"
                className={`text-xs font-medium ${
                  sendFeedback.ok ? 'text-emerald-700' : 'text-[#9F1239]'
                }`}
              >
                {sendFeedback.message}
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onSendDigest(previewText)}
                disabled={isSending}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium bg-[#181614] text-[#FAF8F4] hover:bg-stone-800 disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{isSending ? 'Sending to Telegram...' : 'Send Dispatch to Telegram'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyPreview}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium bg-white border border-stone-300 text-[#181614] hover:bg-stone-100 rounded-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedMessage ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span>Copied Text</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Briefing</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
