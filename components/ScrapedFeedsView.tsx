'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  NewsSource,
  ScrapedFeedItem,
  SourceFetchReport,
} from '@/lib/types';
import {
  extractDomain,
  formatRelativeTime,
  isSafeHttpUrl,
} from '@/lib/news-engine';

interface ScrapedFeedsViewProps {
  sources: NewsSource[];
  sourceReports: SourceFetchReport[];
  isSweeping: boolean;
  onRunSweep: () => void;
  onPromoteToStudio: (item: ScrapedFeedItem) => void;
  onManageSources: () => void;
}

function methodBadgeText(method: SourceFetchReport['method']): string {
  switch (method) {
    case 'direct_rss':
      return 'Direct RSS Feed';
    case 'news_index_rss':
      return 'Live Site Index';
    case 'official_search_index':
      return 'Official Announcements Index';
    case 'failed':
    default:
      return 'No items returned';
  }
}

function hasArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export default function ScrapedFeedsView({
  sources,
  sourceReports,
  isSweeping,
  onRunSweep,
  onPromoteToStudio,
  onManageSources,
}: ScrapedFeedsViewProps) {
  const [selectedSourceId, setSelectedSourceId] = useState<string>('all');
  const [search, setSearch] = useState('');

  const totalLiveFound = useMemo(
    () => sourceReports.reduce((sum, r) => sum + r.itemsFetched, 0),
    [sourceReports]
  );

  const allCapturedItems = useMemo(() => {
    const list: ScrapedFeedItem[] = [];
    for (const report of sourceReports) {
      if (Array.isArray(report.items)) {
        list.push(...report.items);
      }
    }
    return list.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  }, [sourceReports]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCapturedItems.filter((item) => {
      if (selectedSourceId !== 'all' && item.sourceId !== selectedSourceId) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.description} ${item.sourceName} ${item.publisherName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCapturedItems, selectedSourceId, search]);

  const activeSourceReport = useMemo(
    () =>
      selectedSourceId === 'all'
        ? null
        : sourceReports.find((r) => r.sourceId === selectedSourceId) ?? null,
    [selectedSourceId, sourceReports]
  );

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Scraped Pages & Live Feed Inspector
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect the exact live articles collected from each monitored website or official page,
            or send any raw item directly to Instagram Studio.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onManageSources}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            Manage Sources
          </button>
          <button
            type="button"
            onClick={onRunSweep}
            disabled={isSweeping}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSweeping ? 'animate-spin' : ''}`} />
            <span>{isSweeping ? 'Scraping...' : 'Refresh All Feeds'}</span>
          </button>
        </div>
      </div>

      {/* Per-Page Scraper Breakdown Cards */}
      <section aria-label="Monitored source scrape breakdown">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-semibold text-slate-500">
            Monitored Pages ({sources.filter((s) => s.enabled).length} active) ·{' '}
            <span className="font-mono tabular-nums text-slate-900">
              {totalLiveFound} total items detected
            </span>
          </h2>
          {selectedSourceId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedSourceId('all')}
              className="text-xs font-medium text-[#BE123C] hover:underline cursor-pointer"
            >
              Show all pages
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {sources.map((src) => {
            const report = sourceReports.find((r) => r.sourceId === src.id);
            const selected = selectedSourceId === src.id;
            const statusText = !src.enabled
              ? 'Paused'
              : !report
                ? isSweeping
                  ? 'Scraping...'
                  : 'Not scraped yet'
                : report.method === 'failed'
                  ? 'No items found'
                  : `${report.itemsFetched} live items`;

            const statusColor = !src.enabled
              ? 'text-slate-400'
              : report && report.itemsFetched > 0
                ? 'text-emerald-700'
                : report?.method === 'failed'
                  ? 'text-[#BE123C]'
                  : 'text-slate-500';

            return (
              <button
                key={src.id}
                type="button"
                onClick={() =>
                  setSelectedSourceId((prev) => (prev === src.id ? 'all' : src.id))
                }
                aria-pressed={selected}
                className={`text-left p-4 bg-white border rounded-md transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                  selected
                    ? 'border-slate-900 ring-1 ring-slate-900'
                    : 'border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-mono tabular-nums font-semibold ${statusColor}`}>
                      {statusText}
                    </span>
                    {report?.scrapedAt && (
                      <span className="text-slate-400 font-mono tabular-nums">
                        {formatRelativeTime(report.scrapedAt)}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-slate-900 truncate">
                    {src.name}
                  </h3>
                  <p className="mt-0.5 text-xs font-mono text-slate-500 truncate">
                    {extractDomain(src.url) || src.url}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="truncate">
                    {report ? methodBadgeText(report.method) : 'Ready to scrape'}
                  </span>
                  <span className="font-mono tabular-nums shrink-0 text-slate-700">
                    {report?.items?.length ? `${report.items.length} shown` : '0 shown'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Toolbar & Raw Items Table */}
      <section aria-label="Raw scraped items table" className="bg-white border border-slate-200 rounded-md">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                {activeSourceReport
                  ? `${activeSourceReport.sourceName} — Scraped Items`
                  : 'All Scraped Pages — Latest Raw Headlines'}
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                ({visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'})
              </span>
            </div>
            {activeSourceReport && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span>{activeSourceReport.note}</span>
                {isSafeHttpUrl(activeSourceReport.sourceUrl) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={activeSourceReport.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-slate-700 hover:text-[#BE123C] underline underline-offset-2"
                    >
                      <span>Open page</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="relative w-full md:w-72 shrink-0">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter scraped headlines..."
              aria-label="Filter scraped headlines"
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:bg-white"
            />
          </div>
        </div>

        {isSweeping && visibleItems.length === 0 ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-14 bg-slate-100 rounded-md" />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {allCapturedItems.length === 0
                ? 'No raw scraped items captured yet'
                : 'No scraped items match this filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {allCapturedItems.length === 0
                ? 'Run a live sweep to fetch current headlines from every monitored page.'
                : 'Clear your search or select another monitored page above.'}
            </p>
            {allCapturedItems.length === 0 && (
              <button
                type="button"
                onClick={onRunSweep}
                className="mt-4 px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md cursor-pointer"
              >
                Run Live Sweep
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {visibleItems.map((item) => {
              const rtl = hasArabicText(item.title);
              return (
                <div
                  key={item.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {item.imageUrl && isSafeHttpUrl(item.imageUrl) && (
                      <div className="w-16 h-16 shrink-0 bg-slate-100 border border-slate-200 rounded-sm overflow-hidden">
                        {/* Real scraped RSS image routed through SSRF-safe server proxy */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/image-proxy?url=${encodeURIComponent(item.imageUrl)}`}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900">{item.sourceName}</span>
                        {item.publisherName && item.publisherName !== item.sourceName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.publisherName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatRelativeTime(item.publishedAt)}
                        </span>
                      </div>

                      <h3
                        dir={rtl ? 'rtl' : 'ltr'}
                        className={`mt-1 text-sm sm:text-[15px] font-semibold text-slate-900 leading-snug ${
                          rtl ? 'font-arabic text-right' : ''
                        }`}
                      >
                        {item.title}
                      </h3>

                      {item.description &&
                        item.description.toLowerCase() !== item.title.toLowerCase() && (
                          <p
                            dir={rtl ? 'rtl' : 'ltr'}
                            className={`mt-1 text-xs text-slate-600 line-clamp-2 ${
                              rtl ? 'font-arabic text-right' : ''
                            }`}
                          >
                            {item.description}
                          </p>
                        )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isSafeHttpUrl(item.url) && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:text-slate-900 hover:border-slate-300 rounded-md whitespace-nowrap"
                      >
                        <span>Original</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onPromoteToStudio(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Use for Instagram</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
