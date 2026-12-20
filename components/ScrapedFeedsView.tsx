'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  Layers,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  NewsSource,
  RelevanceScope,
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

type RelevanceFilterTab = 'relevant' | 'direct_middle_east' | 'indirect_global_impact' | 'excluded' | 'all';
type SourceHealthFilter = 'all' | 'failed' | 'succeeded';

const DEFAULT_VISIBLE_SOURCES = 4;
const DEFAULT_VISIBLE_ITEMS = 8;
const ITEMS_INCREMENT = 10;

function methodBadgeText(method: SourceFetchReport['method']): string {
  switch (method) {
    case 'direct_rss':
      return 'Direct RSS Feed';
    case 'news_index_rss':
      return 'Live Site Index';
    case 'official_search_index':
      return 'Official Announcements Index';
    case 'html_extracted':
      return 'Direct Page Extraction';
    case 'skipped':
      return 'Paused (Skipped)';
    case 'failed':
    default:
      return 'Scrape Failed';
  }
}

function relevanceBadge(scope?: RelevanceScope): {
  label: string;
  className: string;
} {
  if (scope === 'direct_middle_east') {
    return {
      label: 'Direct MENA',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (scope === 'indirect_global_impact') {
    return {
      label: 'Global → MENA Impact',
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Excluded (Unrelated)',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  };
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
  const [relevanceTab, setRelevanceTab] = useState<RelevanceFilterTab>('relevant');
  const [sourceHealthFilter, setSourceHealthFilter] = useState<SourceHealthFilter>('all');
  const [sourcesPanelExpanded, setSourcesPanelExpanded] = useState<boolean>(true);
  const [showAllSources, setShowAllSources] = useState<boolean>(false);
  const [visibleCount, setVisibleCount] = useState<number>(DEFAULT_VISIBLE_ITEMS);
  const feedTableRef = useRef<HTMLElement | null>(null);

  const reportBySourceId = useMemo(() => {
    const map = new Map<string, SourceFetchReport>();
    for (const r of sourceReports) {
      map.set(r.sourceId, r);
    }
    return map;
  }, [sourceReports]);

  const metrics = useMemo(() => {
    let totalRaw = 0;
    let totalRelevant = 0;
    let totalExcluded = 0;
    let succeeded = 0;
    let failed = 0;
    for (const r of sourceReports) {
      totalRaw += r.itemsFetched;
      totalRelevant += r.relevantCount ?? r.items.filter((i) => i.relevance?.relevant !== false).length;
      totalExcluded += r.excludedCount ?? r.items.filter((i) => i.relevance?.relevant === false).length;
      if (r.method === 'failed') failed++;
      else if (r.method !== 'skipped') succeeded++;
    }
    return { totalRaw, totalRelevant, totalExcluded, succeeded, failed };
  }, [sourceReports]);

  const filteredSources = useMemo(() => {
    return sources.filter((src) => {
      const report = reportBySourceId.get(src.id);
      if (sourceHealthFilter === 'failed') {
        return report?.method === 'failed';
      }
      if (sourceHealthFilter === 'succeeded') {
        return Boolean(report && report.method !== 'failed' && report.method !== 'skipped');
      }
      return true;
    });
  }, [sources, reportBySourceId, sourceHealthFilter]);

  const displayedSources = showAllSources
    ? filteredSources
    : filteredSources.slice(0, DEFAULT_VISIBLE_SOURCES);

  const allCapturedItems = useMemo(() => {
    const list: ScrapedFeedItem[] = [];
    for (const report of sourceReports) {
      if (Array.isArray(report.items)) {
        list.push(...report.items);
      }
    }
    return list.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  }, [sourceReports]);

  const scopeCounts = useMemo(() => {
    let relevant = 0;
    let direct = 0;
    let indirect = 0;
    let excluded = 0;
    for (const item of allCapturedItems) {
      if (selectedSourceId !== 'all' && item.sourceId !== selectedSourceId) continue;
      const scope = item.relevance?.scope ?? 'direct_middle_east';
      if (scope === 'excluded') {
        excluded++;
      } else {
        relevant++;
        if (scope === 'direct_middle_east') direct++;
        if (scope === 'indirect_global_impact') indirect++;
      }
    }
    return { relevant, direct, indirect, excluded, all: relevant + excluded };
  }, [allCapturedItems, selectedSourceId]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCapturedItems.filter((item) => {
      if (selectedSourceId !== 'all' && item.sourceId !== selectedSourceId) {
        return false;
      }
      const scope = item.relevance?.scope ?? 'direct_middle_east';
      if (relevanceTab === 'relevant' && scope === 'excluded') return false;
      if (relevanceTab === 'direct_middle_east' && scope !== 'direct_middle_east') return false;
      if (relevanceTab === 'indirect_global_impact' && scope !== 'indirect_global_impact') return false;
      if (relevanceTab === 'excluded' && scope !== 'excluded') return false;

      if (q) {
        const hay = `${item.title} ${item.description} ${item.sourceName} ${item.publisherName} ${item.relevance?.reason || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCapturedItems, selectedSourceId, relevanceTab, search]);

  const displayedItems = visibleItems.slice(0, visibleCount);
  const hasMoreItems = visibleItems.length > visibleCount;
  const isExpandedBeyondDefault = visibleCount > DEFAULT_VISIBLE_ITEMS;

  const activeSourceReport = useMemo(
    () =>
      selectedSourceId === 'all'
        ? null
        : reportBySourceId.get(selectedSourceId) ?? null,
    [selectedSourceId, reportBySourceId]
  );

  const handleSelectSource = (sourceId: string) => {
    setSelectedSourceId((prev) => (prev === sourceId ? 'all' : sourceId));
    setVisibleCount(DEFAULT_VISIBLE_ITEMS);
  };

  const handleSelectRelevanceTab = (tab: RelevanceFilterTab) => {
    setRelevanceTab(tab);
    setVisibleCount(DEFAULT_VISIBLE_ITEMS);
  };

  const handleShowLessItems = () => {
    setVisibleCount(DEFAULT_VISIBLE_ITEMS);
    feedTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-5">
      {/* Header Summary Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Scraped Pages &amp; Live Feed Inspector
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Dedicated inspection page for raw source health, Middle East political/economic
            relevance filtering, and direct promotion to Instagram Studio.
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

      {/* Failed Source Alert Banner (never silently swallow scrape failures) */}
      {metrics.failed > 0 && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 border border-red-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-800"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                {metrics.failed} {metrics.failed === 1 ? 'source' : 'sources'} failed during the last sweep.
              </span>{' '}
              Inspect exact diagnostic errors below or update the source URL.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSourcesPanelExpanded(true);
              setShowAllSources(true);
              setSourceHealthFilter((prev) => (prev === 'failed' ? 'all' : 'failed'));
            }}
            className="px-2.5 py-1 text-xs font-semibold bg-white border border-red-300 text-red-700 hover:bg-red-100 rounded-sm whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            {sourceHealthFilter === 'failed' ? 'Show All Sources' : 'Filter Failed Sources'}
          </button>
        </div>
      )}

      {/* Compact Collapsible Monitored Sources Overview */}
      <section
        aria-label="Monitored source scrape breakdown"
        className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-semibold text-slate-900">
              Source Scrape Status ({sources.filter((s) => s.enabled).length} active)
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-emerald-700 font-medium">
              {metrics.succeeded} ok
            </span>
            {metrics.failed > 0 && (
              <span className="font-mono tabular-nums text-red-700 font-semibold">
                {metrics.failed} failed
              </span>
            )}
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {metrics.totalRelevant} relevant / {metrics.totalExcluded} filtered out
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedSourceId !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSourceId('all');
                  setVisibleCount(DEFAULT_VISIBLE_ITEMS);
                }}
                className="text-xs font-medium text-[#BE123C] hover:underline cursor-pointer"
              >
                Clear source filter
              </button>
            )}

            <button
              type="button"
              onClick={() => setSourcesPanelExpanded((prev) => !prev)}
              aria-expanded={sourcesPanelExpanded}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-sm cursor-pointer"
            >
              {sourcesPanelExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Show Less</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Show Sources ({sources.length})</span>
                </>
              )}
            </button>
          </div>
        </div>

        {sourcesPanelExpanded && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {displayedSources.map((src) => {
                const report = reportBySourceId.get(src.id);
                const selected = selectedSourceId === src.id;
                const isFailed = report?.method === 'failed';
                const statusText = !src.enabled
                  ? 'Paused'
                  : !report
                    ? isSweeping
                      ? 'Scraping...'
                      : 'Not scraped yet'
                    : isFailed
                      ? 'Scrape failed'
                      : `${report.relevantCount ?? report.itemsFetched} relevant · ${report.itemsFetched} raw`;

                const statusColor = !src.enabled
                  ? 'text-slate-400'
                  : isFailed
                    ? 'text-red-700'
                    : report && report.itemsFetched > 0
                      ? 'text-emerald-700'
                      : 'text-slate-500';

                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => handleSelectSource(src.id)}
                    aria-pressed={selected}
                    className={`text-left p-3.5 bg-white border rounded-md transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-slate-900 ring-1 ring-slate-900'
                        : isFailed
                          ? 'border-red-200 bg-red-50/30 hover:border-red-400'
                          : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-mono tabular-nums font-semibold ${statusColor}`}>
                          {statusText}
                        </span>
                        {report?.scrapedAt && (
                          <span className="text-slate-400 font-mono tabular-nums shrink-0">
                            {formatRelativeTime(report.scrapedAt)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900 truncate">
                        {src.name}
                      </h3>
                      <p className="mt-0.5 text-xs font-mono text-slate-500 truncate">
                        {extractDomain(src.url) || src.url}
                      </p>
                      {isFailed && report?.error && (
                        <p className="mt-1.5 text-[11px] text-red-700 line-clamp-2 leading-snug">
                          {report.error}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">
                        {report ? methodBadgeText(report.method) : 'Ready to scrape'}
                      </span>
                      <span className="font-mono tabular-nums shrink-0 text-slate-700">
                        {report?.excludedCount
                          ? `${report.excludedCount} excluded`
                          : report?.items?.length
                            ? `${report.items.length} saved`
                            : '0 saved'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {filteredSources.length > DEFAULT_VISIBLE_SOURCES && (
              <div className="pt-1 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Showing {displayedSources.length} of {filteredSources.length} monitored sources
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllSources((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-[#BE123C] cursor-pointer"
                >
                  {showAllSources ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Show Less</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Show All {filteredSources.length} Sources</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Filter Toolbar & Compact Scraped Headlines Feed */}
      <section
        ref={feedTableRef}
        aria-label="Raw scraped items table"
        className="bg-white border border-slate-200 rounded-md scroll-mt-20"
      >
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="text-sm font-semibold text-slate-900">
                  {activeSourceReport
                    ? `${activeSourceReport.sourceName} — Scraped Items`
                    : 'Scraped Headlines — Middle East Political & Economic Filter'}
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  (showing {displayedItems.length} of {visibleItems.length})
                </span>
              </div>
              {activeSourceReport && (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                  <span className={activeSourceReport.method === 'failed' ? 'text-red-700 font-medium' : ''}>
                    {activeSourceReport.error || activeSourceReport.note}
                  </span>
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
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleCount(DEFAULT_VISIBLE_ITEMS);
                }}
                placeholder="Filter scraped headlines..."
                aria-label="Filter scraped headlines"
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:bg-white"
              />
            </div>
          </div>

          {/* Relevance Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div
              role="tablist"
              aria-label="Filter scraped items by Middle East relevance"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
            >
              {(
                [
                  { id: 'relevant', label: `Relevant (${scopeCounts.relevant})` },
                  { id: 'direct_middle_east', label: `Direct MENA (${scopeCounts.direct})` },
                  { id: 'indirect_global_impact', label: `Global Impact (${scopeCounts.indirect})` },
                  { id: 'excluded', label: `Excluded (${scopeCounts.excluded})` },
                  { id: 'all', label: `All Raw (${scopeCounts.all})` },
                ] as Array<{ id: RelevanceFilterTab; label: string }>
              ).map((tab) => {
                const active = relevanceTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectRelevanceTab(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span>Political, economic &amp; strategic MENA relevance enforced</span>
            </div>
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
                : 'Switch relevance tabs, clear your search, or select another monitored page above.'}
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
          <>
            <div className="divide-y divide-slate-200">
              {displayedItems.map((item) => {
                const rtl = hasArabicText(item.title);
                const badge = relevanceBadge(item.relevance?.scope);
                return (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      {item.imageUrl && isSafeHttpUrl(item.imageUrl) && (
                        <div className="w-16 h-16 shrink-0 bg-slate-100 border border-slate-200 rounded-sm overflow-hidden">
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
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded-sm ${badge.className}`}
                          >
                            {badge.label}
                          </span>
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

                        {item.relevance?.reason && (
                          <p className="mt-1 text-[11px] text-slate-400">
                            Filter note: {item.relevance.reason}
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

            {/* Clean Show More / Show Less Footer */}
            {(hasMoreItems || isExpandedBeyondDefault) && (
              <div className="px-4 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  Showing {displayedItems.length} of {visibleItems.length} items
                </span>
                <div className="flex items-center gap-2">
                  {isExpandedBeyondDefault && (
                    <button
                      type="button"
                      onClick={handleShowLessItems}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Show Less</span>
                    </button>
                  )}
                  {hasMoreItems && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + ITEMS_INCREMENT)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md cursor-pointer"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>
                        Show More (+{Math.min(ITEMS_INCREMENT, visibleItems.length - visibleCount)})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
