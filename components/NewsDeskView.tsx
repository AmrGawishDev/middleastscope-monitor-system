'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Clock,
  Compass,
  Copy,
  Layers,
  RefreshCw,
  Rss,
  Search,
  Send,
} from 'lucide-react';
import type {
  EventLifecycle,
  LanguageMode,
  NewsAnalysis,
  NewsArticle,
  NewsCategory,
  NewsSource,
  PriorityTier,
  ScheduleCadence,
  SourceFetchReport,
  WorkflowStatus,
} from '@/lib/types';
import NewsAnalysisPanel from './NewsAnalysisPanel';
import {
  extractDomain,
  filterArticles,
  formatRelativeTime,
  isSafeHttpUrl,
  normalizePriorityScore,
} from '@/lib/news-engine';
import { formatTimestampReadable } from '@/lib/news-prioritization';

interface NewsDeskViewProps {
  articles: NewsArticle[];
  sources: NewsSource[];
  sourceReports: SourceFetchReport[];
  language: LanguageMode;
  onLanguageChange: (lang: LanguageMode) => void;
  cadence: ScheduleCadence;
  nextSweepMsRemaining: number | null;
  lastSweepIso: string | null;
  isSweeping: boolean;
  sweepError: string | null;
  onRunSweep: (focusTopic?: string) => void;
  onOpenInstagramStudio: (article: NewsArticle) => void;
  onSendToTelegram: (article: NewsArticle) => void;
  onUpdateStatus: (articleId: string, status: WorkflowStatus) => void;
  onInspectScrapedFeeds: () => void;
  sendingTelegramId: string | null;
  analysesByKey: Record<string, NewsAnalysis>;
  analyzingKey: string | null;
  analysisError: string | null;
  onAnalyzeArticle: (article: NewsArticle, forceRefresh?: boolean) => void;
  onReassessPriorities?: () => void;
  onUpdateEventLifecycle?: (articleId: string, lifecycle: EventLifecycle) => void;
}

const WORKFLOW_TABS: Array<{ id: WorkflowStatus | 'active' | 'all'; label: string }> = [
  { id: 'active', label: 'Active Queue' },
  { id: 'new', label: 'New' },
  { id: 'drafted', label: 'In Studio' },
  { id: 'ready', label: 'Ready' },
  { id: 'posted', label: 'Posted' },
  { id: 'dismissed', label: 'Skipped' },
];

const PRIORITY_OPTIONS: Array<{ id: PriorityTier | 'all'; label: string }> = [
  { id: 'all', label: 'All Priorities (1–10)' },
  { id: 'urgent', label: 'Breaking News · Urgent (8–10)' },
  { id: 'high', label: 'Medium Priority (5–7)' },
  { id: 'standard', label: 'Low Priority (1–4)' },
];

const CATEGORIES: Array<NewsCategory | 'all'> = [
  'all',
  'Egypt Policy',
  'Maritime & Trade',
  'Diplomacy',
  'Economy',
  'Energy',
  'Regional Security',
];

const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  new: 'New',
  drafted: 'In Studio',
  ready: 'Ready to Post',
  posted: 'Posted',
  dismissed: 'Skipped',
};

function priorityLabel(tier: PriorityTier, lang: LanguageMode): string {
  if (lang === 'ar') {
    if (tier === 'urgent') return 'عاجل';
    if (tier === 'high') return 'متوسطة';
    return 'منخفضة';
  }
  if (tier === 'urgent') return 'Breaking';
  if (tier === 'high') return 'Medium';
  return 'Low';
}

function lifecycleLabel(lifecycle: EventLifecycle | undefined, lang: LanguageMode): string {
  if (lang === 'ar') {
    switch (lifecycle) {
      case 'breaking':
        return 'خبر عاجل';
      case 'developing':
        return 'تطور متسارع';
      case 'ongoing':
        return 'حدث مستمر';
      case 'resolved':
        return 'تم حسمه';
      case 'outdated':
        return 'متقادم';
      default:
        return 'مستمر';
    }
  }
  switch (lifecycle) {
    case 'breaking':
      return 'Breaking';
    case 'developing':
      return 'Developing';
    case 'ongoing':
      return 'Ongoing';
    case 'resolved':
      return 'Resolved';
    case 'outdated':
      return 'Outdated';
    default:
      return 'Ongoing';
  }
}

function priorityIndicatorClasses(tier: PriorityTier): {
  box: string;
  score: string;
  label: string;
  dot: string;
} {
  if (tier === 'urgent') {
    return {
      box: 'bg-red-50 border-red-200',
      score: 'text-red-700',
      label: 'text-red-700',
      dot: 'bg-red-600',
    };
  }
  if (tier === 'high') {
    return {
      box: 'bg-amber-50 border-amber-300',
      score: 'text-amber-800',
      label: 'text-amber-700',
      dot: 'bg-amber-400',
    };
  }
  return {
    box: 'bg-emerald-50 border-emerald-200',
    score: 'text-emerald-700',
    label: 'text-emerald-700',
    dot: 'bg-emerald-600',
  };
}

function statusTextClass(status: WorkflowStatus): string {
  switch (status) {
    case 'ready':
      return 'text-emerald-700 font-medium';
    case 'drafted':
      return 'text-amber-700 font-medium';
    case 'posted':
      return 'text-slate-500';
    case 'dismissed':
      return 'text-slate-400';
    case 'new':
    default:
      return 'text-slate-700 font-medium';
  }
}

export default function NewsDeskView({
  articles,
  sources,
  sourceReports,
  language,
  onLanguageChange,
  lastSweepIso,
  isSweeping,
  sweepError,
  onRunSweep,
  onOpenInstagramStudio,
  onSendToTelegram,
  onUpdateStatus,
  onInspectScrapedFeeds,
  sendingTelegramId,
  analysesByKey,
  analyzingKey,
  analysisError,
  onAnalyzeArticle,
  onReassessPriorities,
  onUpdateEventLifecycle,
}: NewsDeskViewProps) {
  const [search, setSearch] = useState('');
  const [workflowTab, setWorkflowTab] = useState<WorkflowStatus | 'active' | 'all'>('active');
  const [tierFilter, setTierFilter] = useState<PriorityTier | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<NewsCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [inspectorTab, setInspectorTab] = useState<'brief' | 'analysis'>('brief');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const inspectorAsideRef = useRef<HTMLElement | null>(null);
  const inspectorScrollRef = useRef<HTMLDivElement | null>(null);

  const isAr = language === 'ar';
  const enabledSourcesCount = sources.filter((s) => s.enabled).length;
  const totalRawItems = sourceReports.reduce((sum, r) => sum + r.itemsFetched, 0);
  const failedSourcesCount = sourceReports.filter((r) => r.method === 'failed').length;

  const counts = useMemo(() => {
    let active = 0;
    let ready = 0;
    let posted = 0;
    for (const a of articles) {
      const st = a.workflowStatus ?? 'new';
      if (st !== 'dismissed' && st !== 'posted') active++;
      if (st === 'ready') ready++;
      if (st === 'posted') posted++;
    }
    return { active, ready, posted };
  }, [articles]);

  const filtered = useMemo(() => {
    const base = filterArticles(articles, {
      search,
      tier: tierFilter,
      category: categoryFilter,
      sourceDomain: 'all',
      status: workflowTab === 'active' || workflowTab === 'all' ? 'all' : workflowTab,
    });
    if (workflowTab === 'active') {
      return base.filter((a) => {
        const st = a.workflowStatus ?? 'new';
        return st !== 'dismissed' && st !== 'posted';
      });
    }
    return base;
  }, [articles, search, tierFilter, categoryFilter, workflowTab]);

  const selectedArticle =
    filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;
  const selectedArticleId = selectedArticle?.id ?? '';
  const selectedAnalysisKey = selectedArticle ? `${selectedArticle.id}:${language}` : '';
  const selectedAnalysis = selectedAnalysisKey ? analysesByKey[selectedAnalysisKey] ?? null : null;
  const isAnalyzingSelected = Boolean(selectedAnalysisKey && analyzingKey === selectedAnalysisKey);

  useEffect(() => {
    if (inspectorScrollRef.current) {
      inspectorScrollRef.current.scrollTop = 0;
    }
  }, [selectedArticleId, inspectorTab]);

  const scrollInspectorIntoViewIfNeeded = () => {
    if (typeof window === 'undefined') return;
    window.setTimeout(() => {
      const aside = inspectorAsideRef.current;
      if (!aside) return;
      const rect = aside.getBoundingClientRect();
      if (window.innerWidth < 1280 || rect.top > 96) {
        aside.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const handleOpenAnalysisForStory = (story: NewsArticle) => {
    setSelectedId(story.id);
    setInspectorTab('analysis');
    const key = `${story.id}:${language}`;
    if (!analysesByKey[key]) {
      onAnalyzeArticle(story, false);
    }
    scrollInspectorIntoViewIfNeeded();
  };

  const handleSelectRelatedArticle = (relatedId: string) => {
    const existsInFiltered = filtered.some((a) => a.id === relatedId);
    if (!existsInFiltered) {
      setSearch('');
      setWorkflowTab('all');
      setTierFilter('all');
      setCategoryFilter('all');
    }
    setSelectedId(relatedId);
    setInspectorTab('brief');
  };

  const handleCopyBrief = async (article: NewsArticle) => {
    const headline = isAr ? article.headlineAr : article.headlineEn;
    const summary = isAr ? article.summaryAr : article.summaryEn;
    const points = (isAr ? article.keyPointsAr : article.keyPointsEn)
      .map((p) => `- ${p}`)
      .join('\n');
    const refs = article.references.map((r) => `${r.sourceName}: ${r.url}`).join('\n');
    const text = `${headline}\n\n${summary}\n\n${points}\n\nSources:\n${refs}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(article.id);
      setTimeout(() => setCopiedId((prev) => (prev === article.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Operational Metrics Strip (real data only) */}
      <section
        aria-label="Queue operational summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="bg-white border border-slate-200 rounded-md px-4 py-3">
          <p className="text-xs text-slate-500">Active Publishing Queue</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {counts.active}
          </p>
        </div>

        <button
          type="button"
          onClick={onInspectScrapedFeeds}
          className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-md px-4 py-3 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 flex items-center justify-between">
            <span>Live Scraped Items</span>
            <Rss className="w-3.5 h-3.5 text-slate-400" />
          </p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {totalRawItems}
            <span className="ml-2 text-xs font-sans font-normal text-slate-500">
              across {enabledSourcesCount} pages
            </span>
            {failedSourcesCount > 0 && (
              <span className="ml-2 text-xs font-sans font-semibold text-red-700">
                · {failedSourcesCount} failed
              </span>
            )}
          </p>
        </button>

        <div className="bg-white border border-slate-200 rounded-md px-4 py-3">
          <p className="text-xs text-slate-500">Ready / Posted</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {counts.ready}
            <span className="mx-1.5 text-slate-300 font-normal">/</span>
            <span className="text-slate-600">{counts.posted}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md px-4 py-3">
          <p className="text-xs text-slate-500">Last Live Scrape</p>
          <p className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900 pt-1">
            {lastSweepIso ? formatRelativeTime(lastSweepIso) : isSweeping ? 'Running...' : 'Pending'}
          </p>
        </div>
      </section>

      {/* Toolbar: Workflow Tabs, Filters, Search & Display Language */}
      <section
        aria-label="Queue filters"
        className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col gap-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {WORKFLOW_TABS.map((tab) => {
              const active = workflowTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkflowTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none sm:w-60">
              <Search
                aria-hidden="true"
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search queue..."
                aria-label="Search prioritized Middle East news"
                className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:bg-white"
              />
            </div>

            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as PriorityTier | 'all')}
              aria-label="Filter by priority tier"
              className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-slate-900"
            >
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as NewsCategory | 'all')}
              aria-label="Filter by topic category"
              className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-slate-900"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? 'All Topics' : cat}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Editorial display language"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-md shrink-0"
            >
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                aria-pressed={language === 'en'}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                  language === 'en'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('ar')}
                aria-pressed={language === 'ar'}
                className={`px-2.5 py-1 text-xs font-medium font-arabic rounded-sm transition-colors cursor-pointer ${
                  language === 'ar'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                العربية
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Error Notice */}
      {sweepError && (
        <div
          role="alert"
          className="p-4 bg-white border border-[#BE123C]/30 rounded-md text-sm text-[#BE123C] flex flex-wrap items-center justify-between gap-3"
        >
          <span>{sweepError}</span>
          <button
            type="button"
            onClick={() => onRunSweep()}
            className="text-xs font-semibold underline underline-offset-4 cursor-pointer"
          >
            Retry sweep
          </button>
        </div>
      )}

      {/* Active Sweep Banner when queue already has items */}
      {isSweeping && articles.length > 0 && (
        <div
          aria-live="polite"
          className="px-4 py-3 bg-white border border-slate-200 rounded-md text-xs sm:text-sm text-slate-700 flex items-center justify-between gap-4"
        >
          <span>
            Scraping live feeds across {enabledSourcesCount} monitored pages and ranking stories...
          </span>
          <span className="font-mono text-xs text-slate-500 whitespace-nowrap">Running</span>
        </div>
      )}

      {/* Main Master-Detail Queue Workbench */}
      {articles.length === 0 && isSweeping ? (
        <div
          aria-live="polite"
          className="bg-white border border-slate-200 rounded-md p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-slate-700">
            <span className="font-medium text-slate-900">
              Scraping live headlines across {enabledSourcesCount} monitored sources...
            </span>
            <span className="font-mono text-xs text-slate-500">
              Cabinet Portal · Official Briefings · Reuters Arabic · Al Jazeera RSS
            </span>
          </div>
          <div className="space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5].map((row) => (
              <div key={row} className="h-16 bg-slate-100 rounded-md" />
            ))}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-md py-16 px-6 text-center">
          <h2 className="text-lg font-semibold text-slate-900">
            {articles.length === 0
              ? 'No prioritized stories in your queue yet'
              : 'No stories match these queue filters'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            {articles.length === 0
              ? 'Run a live sweep to scrape your configured pages and rank the most important Middle East stories for your Instagram queue.'
              : 'Switch workflow tabs or clear search filters to see your other collected stories.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {articles.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setWorkflowTab('all');
                  setTierFilter('all');
                  setCategoryFilter('all');
                }}
                className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Show All Stories
              </button>
            )}
            <button
              type="button"
              onClick={() => onRunSweep()}
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md cursor-pointer"
            >
              Run Live Sweep
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: High-Density Prioritized Queue List */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">
                Prioritized Stories ({filtered.length})
              </span>
              <div className="flex items-center gap-3">
                {onReassessPriorities && (
                  <button
                    type="button"
                    onClick={onReassessPriorities}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{isAr ? 'إعادة التقييم' : 'Reassess Priorities'}</span>
                  </button>
                )}
                <span className="hidden sm:inline">Select any item to inspect & publish</span>
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {filtered.map((story) => {
                const active = selectedArticle?.id === story.id;
                const status: WorkflowStatus = story.workflowStatus ?? 'new';
                const primarySource = story.references[0]?.sourceName || 'Verified Feed';

                return (
                  <article
                    key={story.id}
                    className={`transition-colors ${
                      active ? 'bg-slate-100/80' : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="p-4 flex items-start gap-3.5">
                      {/* Color-Coded 1–10 Priority Indicator */}
                      {(() => {
                        const score10 = normalizePriorityScore(story.priorityScore);
                        const styles = priorityIndicatorClasses(story.priorityTier);
                        return (
                          <div
                            aria-label={`Priority ${score10} out of 10 (${priorityLabel(story.priorityTier, language)})`}
                            className={`w-14 shrink-0 py-1.5 px-1 text-center rounded-sm border ${styles.box}`}
                          >
                            <div className="flex items-center justify-center gap-1">
                              <span
                                aria-hidden="true"
                                className={`w-2 h-2 rounded-full shrink-0 ${styles.dot}`}
                              />
                              <span
                                className={`font-mono tabular-nums text-sm font-bold leading-none ${styles.score}`}
                              >
                                {score10}/10
                              </span>
                            </div>
                            <span
                              className={`mt-1 block text-[10px] font-semibold leading-none ${styles.label}`}
                            >
                              {priorityLabel(story.priorityTier, language)}
                            </span>
                          </div>
                        );
                      })()}

                      {/* Story Headline & Metadata */}
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setSelectedId(story.id)}
                          dir={isAr ? 'rtl' : 'ltr'}
                          className={`w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C] ${
                            isAr ? 'text-right' : 'text-left'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-medium text-slate-700">{primarySource}</span>
                            <span aria-hidden="true">·</span>
                            <span>{story.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{story.regionTag}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums" title="Event Time">
                              {formatRelativeTime(story.eventTime || story.publishedAt)}
                            </span>
                            {story.isExceptionalEvent && story.priorityTier === 'urgent' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-red-700">
                                  {isAr ? 'حدث استثنائي' : 'Exceptional'}
                                </span>
                              </>
                            )}
                            {story.developments && story.developments.length > 1 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-slate-700">
                                  {story.developments.length}{' '}
                                  {isAr ? 'تطورات مرتبطة' : 'linked updates'}
                                </span>
                              </>
                            )}
                            {story.eventLifecycle === 'resolved' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-500">
                                  {isAr ? 'تم حسمه' : 'Resolved'}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className={statusTextClass(status)}>
                              {WORKFLOW_STATUS_LABELS[status]}
                            </span>
                          </div>

                          <h2
                            className={`mt-1 text-sm sm:text-[15px] font-semibold text-slate-900 leading-snug ${
                              isAr ? 'font-arabic' : ''
                            }`}
                          >
                            {isAr ? story.headlineAr : story.headlineEn}
                          </h2>

                          <p
                            className={`mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed ${
                              isAr ? 'font-arabic' : ''
                            }`}
                          >
                            {isAr ? story.summaryAr : story.summaryEn}
                          </p>
                        </button>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenInstagramStudio(story)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-sm whitespace-nowrap cursor-pointer"
                          >
                            <Layers className="w-3 h-3" />
                            <span>Instagram Studio</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenAnalysisForStory(story)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-sm whitespace-nowrap cursor-pointer"
                          >
                            <Compass className="w-3 h-3" />
                            <span>
                              {analysesByKey[`${story.id}:${language}`]
                                ? isAr
                                  ? 'التحليل (جاهز)'
                                  : 'Analysis ✓'
                                : isAr
                                  ? 'تحليل (7)'
                                  : 'Analyze (7)'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSendToTelegram(story)}
                            disabled={sendingTelegramId === story.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 rounded-sm whitespace-nowrap cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>
                              {sendingTelegramId === story.id ? 'Sending...' : 'Telegram'}
                            </span>
                          </button>
                          {status !== 'posted' && (
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(story.id, 'posted')}
                              className="px-2 py-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              Mark Posted
                            </button>
                          )}
                          {status !== 'dismissed' && (
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(story.id, 'dismissed')}
                              className="px-2 py-1 text-xs text-slate-400 hover:text-[#BE123C] cursor-pointer"
                            >
                              Skip
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Right: Editorial Brief & Publishing Inspector */}
          {selectedArticle && (
            <aside
              ref={inspectorAsideRef}
              aria-label="Selected story brief inspector"
              className="xl:col-span-5 xl:sticky xl:top-20 scroll-mt-20 xl:max-h-[calc(100vh-6.5rem)] flex flex-col bg-white border border-slate-200 rounded-md overflow-hidden"
            >
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  {(() => {
                    const score10 = normalizePriorityScore(selectedArticle.priorityScore);
                    const styles = priorityIndicatorClasses(selectedArticle.priorityTier);
                    return (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border font-mono tabular-nums font-semibold ${styles.box} ${styles.score}`}
                      >
                        <span aria-hidden="true" className={`w-2 h-2 rounded-full ${styles.dot}`} />
                        <span>
                          Priority {score10}/10 · {priorityLabel(selectedArticle.priorityTier, language)}
                        </span>
                      </span>
                    );
                  })()}
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-600">{selectedArticle.category}</span>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="sr-only">Workflow status</span>
                  <select
                    value={selectedArticle.workflowStatus ?? 'new'}
                    onChange={(e) =>
                      onUpdateStatus(selectedArticle.id, e.target.value as WorkflowStatus)
                    }
                    aria-label="Update story workflow status"
                    className="bg-white border border-slate-300 rounded-sm px-2 py-1 text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-900"
                  >
                    <option value="new">New</option>
                    <option value="drafted">In Studio</option>
                    <option value="ready">Ready to Post</option>
                    <option value="posted">Posted</option>
                    <option value="dismissed">Skipped</option>
                  </select>
                </label>
              </div>

              {/* Inspector Sub-Navigation: Brief & Takeaways vs 7-Point Strategic Analysis */}
              <div
                role="tablist"
                aria-label="Story inspector view"
                className="shrink-0 grid grid-cols-2 border-b border-slate-200 bg-white"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'brief'}
                  onClick={() => setInspectorTab('brief')}
                  className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    inspectorTab === 'brief'
                      ? 'border-slate-900 text-slate-900 bg-slate-50/50'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {isAr ? 'الملخص ونقاط الكاروسيل' : 'Brief & Takeaways'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'analysis'}
                  onClick={() => {
                    setInspectorTab('analysis');
                    scrollInspectorIntoViewIfNeeded();
                  }}
                  className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    inspectorTab === 'analysis'
                      ? 'border-[#BE123C] text-slate-900 bg-slate-50/50'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5 text-[#BE123C]" />
                  <span>{isAr ? 'التحليل الاستراتيجي (7)' : '7-Point Analysis'}</span>
                  {selectedAnalysis && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0"
                    />
                  )}
                </button>
              </div>

              <div
                ref={inspectorScrollRef}
                className="flex-1 min-h-0 xl:overflow-y-auto overscroll-contain p-5 space-y-5"
                dir={isAr ? 'rtl' : 'ltr'}
              >
                {inspectorTab === 'analysis' ? (
                  <NewsAnalysisPanel
                    article={selectedArticle}
                    allArticles={articles}
                    language={language}
                    analysis={selectedAnalysis}
                    isAnalyzing={isAnalyzingSelected}
                    error={analysisError}
                    onRunAnalysis={(force) => onAnalyzeArticle(selectedArticle, force)}
                    onSelectRelatedArticle={handleSelectRelatedArticle}
                  />
                ) : (
                  <>
                    {/* Real scraped image ONLY if present on the source feed */}
                    {selectedArticle.imageUrl && isSafeHttpUrl(selectedArticle.imageUrl) && (
                      <div className="aspect-[16/9] w-full bg-slate-100 border border-slate-200 rounded-sm overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/image-proxy?url=${encodeURIComponent(selectedArticle.imageUrl)}`}
                          alt={isAr ? selectedArticle.headlineAr : selectedArticle.headlineEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                    )}

                    <div>
                      <p className="text-xs text-slate-500">
                        {selectedArticle.regionTag} ·{' '}
                        {lifecycleLabel(selectedArticle.eventLifecycle, language)} ·{' '}
                        {selectedArticle.priorityReason}
                      </p>
                      <h2
                        className={`mt-2 text-lg sm:text-xl font-semibold text-slate-900 leading-snug text-balance ${
                          isAr ? 'font-arabic' : ''
                        }`}
                      >
                        {isAr ? selectedArticle.headlineAr : selectedArticle.headlineEn}
                      </h2>
                      <p
                        className={`mt-2.5 text-sm text-slate-700 leading-relaxed ${
                          isAr ? 'font-arabic' : ''
                        }`}
                      >
                        {isAr ? selectedArticle.summaryAr : selectedArticle.summaryEn}
                      </p>
                    </div>

                    {/* Event Timeline & 4 Distinct Timestamps */}
                    <div className="pt-4 border-t border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {isAr ? 'الخط الزمني والطوابع الزمنية' : 'Event Timeline & Timestamps'}
                          </span>
                        </h3>
                        {onUpdateEventLifecycle && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEventLifecycle(
                                selectedArticle.id,
                                selectedArticle.eventLifecycle === 'resolved'
                                  ? 'ongoing'
                                  : 'resolved'
                              )
                            }
                            className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                          >
                            {selectedArticle.eventLifecycle === 'resolved'
                              ? isAr
                                ? 'إعادة فتح الحدث'
                                : 'Reopen Event'
                              : isAr
                                ? 'تحديد الحدث كمحسوم'
                                : 'Mark Resolved'}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="bg-slate-50 border border-slate-200 rounded-sm px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            {isAr ? 'وقت الحدث' : 'Event Time'}
                          </p>
                          <p className="mt-0.5 font-mono tabular-nums text-slate-900 font-medium">
                            {formatTimestampReadable(
                              selectedArticle.eventTime || selectedArticle.publishedAt
                            )}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatRelativeTime(
                              selectedArticle.eventTime || selectedArticle.publishedAt
                            )}
                          </p>
                        </div>

                        <div className="bg-slate-50 border border-slate-200 rounded-sm px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            {isAr ? 'وقت النشر الأصلي' : 'Publication Time'}
                          </p>
                          <p className="mt-0.5 font-mono tabular-nums text-slate-900 font-medium">
                            {formatTimestampReadable(selectedArticle.publishedAt)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatRelativeTime(selectedArticle.publishedAt)}
                          </p>
                        </div>

                        <div className="bg-slate-50 border border-slate-200 rounded-sm px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            {isAr ? 'وقت الاكتشاف' : 'Discovery Time'}
                          </p>
                          <p className="mt-0.5 font-mono tabular-nums text-slate-900 font-medium">
                            {formatTimestampReadable(selectedArticle.collectedAt)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatRelativeTime(selectedArticle.collectedAt)}
                          </p>
                        </div>

                        <div className="bg-slate-50 border border-slate-200 rounded-sm px-2.5 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            {isAr ? 'وقت آخر تطور' : 'Update Time'}
                          </p>
                          <p className="mt-0.5 font-mono tabular-nums text-slate-900 font-medium">
                            {formatTimestampReadable(
                              selectedArticle.updatedAt || selectedArticle.publishedAt
                            )}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatRelativeTime(
                              selectedArticle.updatedAt || selectedArticle.publishedAt
                            )}
                          </p>
                        </div>
                      </div>

                      {selectedArticle.developments && selectedArticle.developments.length > 1 && (
                        <div className="pt-2">
                          <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                            {isAr
                              ? `سجل التطورات المرتبطة (${selectedArticle.developments.length})`
                              : `Chronological Event Developments (${selectedArticle.developments.length})`}
                          </p>
                          <ol className="space-y-1.5 border-l-2 border-slate-200 pl-3">
                            {selectedArticle.developments.map((dev) => (
                              <li key={dev.id} className="text-xs">
                                <div className="flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-500">
                                  <span className="font-mono tabular-nums text-slate-700 font-medium">
                                    {formatTimestampReadable(dev.eventTime || dev.publishedAt)}
                                  </span>
                                  <span>·</span>
                                  <span>{dev.sourceName}</span>
                                  <span>·</span>
                                  <span
                                    className={
                                      dev.isNewDevelopment
                                        ? 'font-semibold text-slate-800'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {dev.isNewDevelopment
                                      ? isAr
                                        ? 'تطور جديد'
                                        : 'New Development'
                                      : isAr
                                        ? 'تغطية مكررة'
                                        : 'Repeated Coverage'}
                                  </span>
                                </div>
                                <p className="text-slate-800 leading-snug mt-0.5">
                                  {isAr ? dev.headlineAr : dev.headlineEn}
                                </p>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </div>

                    {/* Key Takeaways */}
                    {(isAr ? selectedArticle.keyPointsAr : selectedArticle.keyPointsEn).length >
                      0 && (
                      <div className="pt-4 border-t border-slate-200">
                        <h3 className="text-xs font-semibold text-slate-500 mb-2">
                          {isAr ? 'أبرز النقاط للكاروسيل' : 'Key Carousel Takeaways'}
                        </h3>
                        <ul
                          className={`space-y-2 text-sm text-slate-700 ${isAr ? 'font-arabic' : ''}`}
                        >
                          {(isAr ? selectedArticle.keyPointsAr : selectedArticle.keyPointsEn).map(
                            (point, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="font-mono tabular-nums text-xs text-slate-400 mt-0.5 shrink-0">
                                  0{idx + 1}.
                                </span>
                                <span>{point}</span>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                    {/* Inline 7-Point Strategic Analysis Callout directly under Key Carousel Takeaways */}
                    <div className="pt-4 border-t border-slate-200">
                      <div className="bg-slate-50 border border-slate-200 rounded-sm p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                            <Compass className="w-3.5 h-3.5 text-[#BE123C] shrink-0" />
                            <span>
                              {isAr
                                ? 'التحليل الإخباري والاستراتيجي (7 آليات)'
                                : '7-Mechanism Strategic Analysis'}
                            </span>
                          </p>
                          <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                            {selectedAnalysis
                              ? `${selectedAnalysis.classification.eventNature} · ${selectedAnalysis.classification.topic}`
                              : isAr
                                ? 'تصنيف الحدث، الأهمية الاستراتيجية، تحقق المصادر، الروايات، السياق، التداعيات، والخط الزمني.'
                                : 'Classification, strategic significance, source check, narratives, context, impact & timeline.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenAnalysisForStory(selectedArticle)}
                          className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-900 hover:bg-slate-100 rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {selectedAnalysis
                            ? isAr
                              ? 'عرض التحليل'
                              : 'View Analysis'
                            : isAr
                              ? 'تشغيل التحليل'
                              : 'Run Analysis'}
                        </button>
                      </div>
                    </div>

                    {/* Alternate Language Reference */}
                    <div className="pt-4 border-t border-slate-200">
                      <p className="text-xs font-semibold text-slate-500 mb-1">
                        {isAr ? 'English Headline' : 'العنوان بالعربية'}
                      </p>
                      <p
                        dir={isAr ? 'ltr' : 'rtl'}
                        className={`text-xs text-slate-700 leading-relaxed ${
                          isAr ? 'text-left' : 'font-arabic text-right'
                        }`}
                      >
                        {isAr ? selectedArticle.headlineEn : selectedArticle.headlineAr}
                      </p>
                    </div>

                    {/* Verified Clickable Source Links */}
                    <div className="pt-4 border-t border-slate-200">
                      <p className="text-xs font-semibold text-slate-500 mb-2">
                        {isAr ? 'المصادر الموثقة' : 'Verified Source Links'} (
                        {selectedArticle.references.length})
                      </p>
                      <div className="space-y-1.5">
                        {selectedArticle.references.map((ref, idx) =>
                          isSafeHttpUrl(ref.url) ? (
                            <a
                              key={`${ref.url}-${idx}`}
                              href={ref.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-sm text-slate-800 transition-colors"
                            >
                              <span className="truncate font-medium">
                                {ref.sourceName}
                                <span className="ml-1.5 font-mono text-slate-400">
                                  ({extractDomain(ref.url)})
                                </span>
                              </span>
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                            </a>
                          ) : null
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Pinned Primary Publishing Actions Footer */}
              <div
                dir={isAr ? 'rtl' : 'ltr'}
                className="shrink-0 px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => onOpenInstagramStudio(selectedArticle)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>{isAr ? 'تصميم منشور إنستغرام' : 'Design Instagram Post'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSendToTelegram(selectedArticle)}
                  disabled={sendingTelegramId === selectedArticle.id}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تيليغرام' : 'Telegram'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyBrief(selectedArticle)}
                  aria-label="Copy story brief"
                  className="inline-flex items-center justify-center gap-1 px-3 py-2.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  {copiedId === selectedArticle.id ? (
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
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
