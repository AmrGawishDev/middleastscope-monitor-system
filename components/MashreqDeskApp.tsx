'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import TopHeader, { ManagerSidebar, type WorkspaceTab } from './TopHeader';
import NewsDeskView from './NewsDeskView';
import ScrapedFeedsView from './ScrapedFeedsView';
import InstagramStudioView from './InstagramStudioView';
import SourcesScheduleView from './SourcesScheduleView';
import TelegramBotView from './TelegramBotView';
import { DEFAULT_SOURCES, DEFAULT_TELEGRAM_PREFS } from '@/lib/seed-data';
import {
  formatTelegramDigest,
  formatTelegramMessage,
  getNextSweepTimestamp,
  promoteScrapedItemToArticle,
  sortStoriesByPriority,
} from '@/lib/news-engine';
import {
  mergeAndReassessStoryQueue,
  reassessQueuePriorities,
} from '@/lib/news-prioritization';
import {
  createQueueItemInCloud,
  deleteMonitoredSourceFromCloud,
  loadWorkspaceFromCloud,
  saveMonitoredSourceToCloud,
  saveWorkspaceSettingsToCloud,
  toggleMonitoredSourceInCloud,
  updateQueueItemStatusInCloud,
} from '@/lib/firestore-sync';
import { sanitizeFirestoreId } from '@/lib/firebase';
import { findRelatedQueueStories } from '@/lib/news-analysis';
import type {
  EventLifecycle,
  LanguageMode,
  NewsAnalysis,
  NewsArticle,
  NewsSource,
  ScheduleCadence,
  ScrapedFeedItem,
  SourceFetchReport,
  SweepRecord,
  TelegramPreferences,
  WorkflowStatus,
} from '@/lib/types';

// v3 keys cleanly drop any earlier cached items containing legacy demo image paths
const STORAGE_KEYS = {
  sources: 'mashreq_desk_sources_v3',
  articles: 'mashreq_desk_live_articles_v3',
  cadence: 'mashreq_desk_cadence_v3',
  lastSweep: 'mashreq_desk_last_sweep_v3',
  history: 'mashreq_desk_live_history_v3',
  reports: 'mashreq_desk_source_reports_v3',
  telegramPrefs: 'mashreq_desk_telegram_prefs_v3',
  analyses: 'mes_news_analyses_v1',
};

interface MashreqDeskAppProps {
  user: User;
  role: 'admin' | 'manager';
  onSignOut: () => void;
}

export default function MashreqDeskApp({ user, role, onSignOut }: MashreqDeskAppProps) {
  const managerUid = user.uid;
  const managerEmail = user.email || 'manager';
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('desk');
  const [language, setLanguage] = useState<LanguageMode>('en');
  const [sources, setSources] = useState<NewsSource[]>(DEFAULT_SOURCES);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [selectedInstagramArticleId, setSelectedInstagramArticleId] = useState<string>('');
  const [cadence, setCadence] = useState<ScheduleCadence>(1);
  const [lastSweepIso, setLastSweepIso] = useState<string | null>(null);
  const [sweepHistory, setSweepHistory] = useState<SweepRecord[]>([]);
  const [sourceReports, setSourceReports] = useState<SourceFetchReport[]>([]);
  const [telegramPrefs, setTelegramPrefs] = useState<TelegramPreferences>(DEFAULT_TELEGRAM_PREFS);
  const [hydrated, setHydrated] = useState(false);

  const [isSweeping, setIsSweeping] = useState(false);
  const [isTestingSources, setIsTestingSources] = useState(false);
  const [sweepError, setSweepError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [telegramServerStatus, setTelegramServerStatus] = useState({
    configured: false,
    hasBotToken: false,
    hasChatId: false,
    webhookUrl: '/api/telegram/webhook',
    cronUrl: '/api/cron/sweep',
  });
  const [sendingTelegramId, setSendingTelegramId] = useState<string | null>(null);
  const [isSendingDigest, setIsSendingDigest] = useState(false);
  const [telegramFeedback, setTelegramFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [analysesByKey, setAnalysesByKey] = useState<Record<string, NewsAnalysis>>({});
  const [analyzingKey, setAnalyzingKey] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const sweepingRef = useRef(false);
  const autoSweepTriggeredRef = useRef(false);
  const cloudSettingsExistsRef = useRef(false);
  const cloudArticleIdsRef = useRef<Set<string>>(new Set());
  const lastSavedSettingsSigRef = useRef<string>('');

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user]);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const token = await getAuthToken();
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [getAuthToken]
  );

  const showNotice = useCallback((msg: string) => {
    setBannerNotice(msg);
    setTimeout(() => {
      setBannerNotice((prev) => (prev === msg ? null : prev));
    }, 5000);
  }, []);

  const dispatchTelegramText = useCallback(
    async (text: string) => {
      const res = await authFetch('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          message: data?.error || 'Could not send briefing to Telegram.',
        };
      }
      return {
        ok: true,
        message: 'Briefing delivered to your connected Telegram channel.',
      };
    },
    [authFetch]
  );

  const executeLiveSweep = useCallback(
    async (
      targetSources: NewsSource[],
      focusTopic: string = '',
      trigger: 'manual' | 'scheduled' = 'manual'
    ) => {
      if (sweepingRef.current) return;
      sweepingRef.current = true;
      setIsSweeping(true);
      setSweepError(null);

      try {
        const res = await authFetch('/api/news/collect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sources: targetSources,
            focusTopic,
          }),
          signal: AbortSignal.timeout(90_000),
        });

        const rawText = await res.text();
        let data: Record<string, unknown> = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error(
            res.ok
              ? 'Received an unexpected server response.'
              : `Live news sweep failed (HTTP ${res.status}). Please retry.`
          );
        }

        if (!res.ok) {
          throw new Error(
            typeof data?.error === 'string' ? data.error : 'Live news sweep failed.'
          );
        }

        const collected: NewsArticle[] = Array.isArray(data.articles)
          ? (data.articles as NewsArticle[])
          : [];
        const reports: SourceFetchReport[] = Array.isArray(data.reports)
          ? (data.reports as SourceFetchReport[])
          : [];
        const ranAt: string =
          typeof data.collectedAt === 'string' && data.collectedAt
            ? data.collectedAt
            : new Date().toISOString();
        const rawItemsFetched: number =
          typeof data.rawItemsFetched === 'number' ? data.rawItemsFetched : 0;
        const relevantItemsCount: number =
          typeof data.relevantItemsCount === 'number' ? data.relevantItemsCount : rawItemsFetched;
        const excludedItemsCount: number =
          typeof data.excludedItemsCount === 'number' ? data.excludedItemsCount : 0;
        const sourcesScanned: number =
          typeof data.sourcesScanned === 'number'
            ? data.sourcesScanned
            : targetSources.filter((s) => s.enabled).length;
        const sourcesFailed: number =
          typeof data.sourcesFailed === 'number'
            ? data.sourcesFailed
            : reports.filter((r) => r.method === 'failed').length;
        const serverWarning: string | null =
          typeof data.warning === 'string' && data.warning.trim() ? data.warning.trim() : null;

        let cloudSaveFailures = 0;
        if (collected.length > 0) {
          const normalizedCollected = collected.map((c) => ({
            ...c,
            id: sanitizeFirestoreId(c.id),
          }));
          setArticles((prev) => {
            const merged = mergeAndReassessStoryQueue(normalizedCollected, prev, ranAt);
            return sortStoriesByPriority(merged).slice(0, 30);
          });
          setSelectedInstagramArticleId((prev) => prev || normalizedCollected[0].id);

          // Persist newly discovered stories to Firestore and verify write results
          const saveTasks = normalizedCollected.slice(0, 12).map(async (item) => {
            if (cloudArticleIdsRef.current.has(item.id)) return true;
            cloudArticleIdsRef.current.add(item.id);
            try {
              await createQueueItemInCloud(item, managerUid);
              return true;
            } catch {
              cloudArticleIdsRef.current.delete(item.id);
              return false;
            }
          });
          const saveResults = await Promise.all(saveTasks);
          cloudSaveFailures = saveResults.filter((ok) => !ok).length;
        }

        const sweepStatus: SweepRecord['status'] =
          sourcesFailed > 0 && sourcesFailed >= sourcesScanned
            ? 'error'
            : sourcesFailed > 0 || Boolean(serverWarning)
              ? 'partial'
              : 'completed';

        const sweepNote = serverWarning
          ? `${serverWarning} (${relevantItemsCount} relevant, ${excludedItemsCount} excluded)`
          : `Scraped ${rawItemsFetched} items across ${sourcesScanned} sources (${relevantItemsCount} relevant, ${excludedItemsCount} excluded) → ${collected.length} prioritized stories.`;

        setSourceReports(reports);
        setLastSweepIso(ranAt);
        setSweepHistory((prev) => [
          {
            id: `sweep-${Date.now()}`,
            timestamp: ranAt,
            trigger,
            sourcesScanned,
            sourcesFailed,
            storiesFound: collected.length,
            rawItemsFetched,
            relevantItemsCount,
            excludedItemsCount,
            status: sweepStatus,
            note: sweepNote,
          },
          ...prev.slice(0, 14),
        ]);

        if (serverWarning) {
          setSweepError(serverWarning);
        }

        const saveNote =
          cloudSaveFailures > 0
            ? ` (${cloudSaveFailures} cloud sync writes pending local cache)`
            : '';

        showNotice(
          sourcesFailed > 0
            ? `Sweep finished with ${sourcesFailed} source error${sourcesFailed === 1 ? '' : 's'}: ${relevantItemsCount} relevant items → ${collected.length} stories.${saveNote}`
            : `Live sweep complete: ${rawItemsFetched} scraped (${relevantItemsCount} relevant, ${excludedItemsCount} filtered out) across ${sourcesScanned} sources → ${collected.length} stories.${saveNote}`
        );

        if (
          trigger === 'scheduled' &&
          telegramPrefs.autoPushUrgent &&
          telegramServerStatus.configured &&
          collected.length > 0
        ) {
          const breakingOnly = collected.filter(
            (a) => a.priorityTier === 'urgent' && !a.isDuplicateCoverage
          );
          if (breakingOnly.length > 0) {
            const digestText = formatTelegramDigest(
              breakingOnly,
              telegramPrefs.language,
              telegramPrefs.digestCount,
              telegramPrefs.includeReferences
            );
            await dispatchTelegramText(digestText);
          }
        }
      } catch (err: unknown) {
        const message =
          err instanceof DOMException && err.name === 'TimeoutError'
            ? 'Live sweep timed out after 90 seconds. Please retry.'
            : err instanceof Error
              ? err.message
              : 'Unable to complete live Middle East news sweep.';
        setSweepError(message);
      } finally {
        sweepingRef.current = false;
        setIsSweeping(false);
      }
    },
    [
      authFetch,
      managerUid,
      showNotice,
      telegramPrefs,
      telegramServerStatus.configured,
      dispatchTelegramText,
    ]
  );

  const executeLiveSweepRef = useRef(executeLiveSweep);
  useEffect(() => {
    executeLiveSweepRef.current = executeLiveSweep;
  }, [executeLiveSweep]);

  // Hydrate workspace from Firestore first (cloud sync across devices), then fallback/cache
  useEffect(() => {
    let cancelled = false;

    const hydrateWorkspace = async () => {
      let resolvedSources = DEFAULT_SOURCES;
      let hasAnyArticles = false;

      // Load local cache for history, scraped reports, analyses, and resilient fallback for sources/articles
      let localCachedSources: NewsSource[] = [];
      let localCachedArticles: NewsArticle[] = [];
      try {
        const savedSources = window.localStorage.getItem(STORAGE_KEYS.sources);
        if (savedSources) {
          const parsed = JSON.parse(savedSources);
          if (Array.isArray(parsed) && parsed.length > 0) {
            localCachedSources = parsed as NewsSource[];
          }
        }
        const savedArticles = window.localStorage.getItem(STORAGE_KEYS.articles);
        if (savedArticles) {
          const parsed = JSON.parse(savedArticles);
          if (Array.isArray(parsed) && parsed.length > 0) {
            localCachedArticles = parsed as NewsArticle[];
          }
        }
        const savedHistory = window.localStorage.getItem(STORAGE_KEYS.history);
        if (savedHistory) {
          const parsed = JSON.parse(savedHistory);
          if (Array.isArray(parsed)) setSweepHistory(parsed);
        }
        const savedReports = window.localStorage.getItem(STORAGE_KEYS.reports);
        if (savedReports) {
          const parsed = JSON.parse(savedReports);
          if (Array.isArray(parsed)) setSourceReports(parsed);
        }
        const savedAnalyses = window.localStorage.getItem(STORAGE_KEYS.analyses);
        if (savedAnalyses) {
          const parsed = JSON.parse(savedAnalyses);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            setAnalysesByKey(parsed as Record<string, NewsAnalysis>);
          }
        }
      } catch {
        // Ignore storage errors
      }

      // Load cloud workspace from Firestore
      try {
        const cloud = await loadWorkspaceFromCloud();
        if (cancelled) return;

        cloudSettingsExistsRef.current = cloud.hasSettings;
        cloudArticleIdsRef.current = cloud.existingArticleIds;

        if (cloud.hasSettings) {
          setCadence(cloud.cadence);
          setLanguage(cloud.language);
          if (cloud.lastSweepIso) setLastSweepIso(cloud.lastSweepIso);
          setTelegramPrefs(cloud.telegramPrefs);
          lastSavedSettingsSigRef.current = JSON.stringify({
            cadence: cloud.cadence,
            language: cloud.language,
            lastSweepIso: cloud.lastSweepIso || '',
            telegramPrefs: cloud.telegramPrefs,
          });
        }

        if (cloud.sources.length > 0) {
          resolvedSources = cloud.sources;
          setSources(cloud.sources);
        } else {
          // One-time initial seed of default monitored sources to Firestore
          resolvedSources = DEFAULT_SOURCES;
          setSources(DEFAULT_SOURCES);
          for (const src of DEFAULT_SOURCES) {
            void saveMonitoredSourceToCloud(src, managerUid).catch(() => {});
          }
        }

        if (cloud.articles.length > 0) {
          hasAnyArticles = true;
          const localById = new Map(localCachedArticles.map((item) => [item.id, item]));
          const enriched = cloud.articles.map((art) => {
            const local = localById.get(art.id);
            if (!local) return art;
            return {
              ...art,
              eventTime: local.eventTime || art.eventTime || art.publishedAt,
              updatedAt: local.updatedAt || art.updatedAt || art.publishedAt,
              eventLifecycle: local.eventLifecycle ?? art.eventLifecycle,
              isExceptionalEvent: local.isExceptionalEvent ?? art.isExceptionalEvent,
              isDuplicateCoverage: local.isDuplicateCoverage ?? art.isDuplicateCoverage,
              developments: local.developments ?? art.developments,
              priorityReason: local.priorityReason || art.priorityReason,
            };
          });
          const reassessed = sortStoriesByPriority(reassessQueuePriorities(enriched));
          setArticles(reassessed);
          setSelectedInstagramArticleId(reassessed[0].id);
        } else if (localCachedArticles.length > 0) {
          hasAnyArticles = true;
          const reassessed = sortStoriesByPriority(reassessQueuePriorities(localCachedArticles));
          setArticles(reassessed);
          setSelectedInstagramArticleId(reassessed[0].id);
        }
      } catch {
        if (!cancelled) {
          if (localCachedSources.length > 0) {
            resolvedSources = localCachedSources;
            setSources(localCachedSources);
          }
          if (localCachedArticles.length > 0) {
            hasAnyArticles = true;
            const sorted = sortStoriesByPriority(localCachedArticles);
            setArticles(sorted);
            setSelectedInstagramArticleId(sorted[0].id);
          }
        }
      } finally {
        if (!cancelled) setHydrated(true);
      }

      if (!cancelled && !hasAnyArticles && !autoSweepTriggeredRef.current) {
        autoSweepTriggeredRef.current = true;
        try {
          const cacheRes = await authFetch('/api/news/collect');
          const cacheData = cacheRes.ok ? await cacheRes.json() : null;
          if (
            cacheData?.cached &&
            Array.isArray(cacheData.articles) &&
            cacheData.articles.length > 0
          ) {
            const normalized = (cacheData.articles as NewsArticle[]).map((a) => ({
              ...a,
              id: sanitizeFirestoreId(a.id),
            }));
            setArticles(sortStoriesByPriority(normalized));
            setSelectedInstagramArticleId(normalized[0].id);
            if (Array.isArray(cacheData.reports)) setSourceReports(cacheData.reports);
            if (cacheData.collectedAt) setLastSweepIso(cacheData.collectedAt);
            setSweepHistory([
              {
                id: `sweep-cache-${Date.now()}`,
                timestamp: cacheData.collectedAt || new Date().toISOString(),
                trigger: 'scheduled',
                sourcesScanned: cacheData.sourcesScanned ?? resolvedSources.length,
                storiesFound: normalized.length,
                rawItemsFetched: cacheData.rawItemsFetched ?? 0,
                status: 'completed',
                note: `Loaded latest live server sweep (${cacheData.rawItemsFetched ?? 0} live items scraped).`,
              },
            ]);
            for (const item of normalized.slice(0, 8)) {
              if (!cloudArticleIdsRef.current.has(item.id)) {
                cloudArticleIdsRef.current.add(item.id);
                void createQueueItemInCloud(item, managerUid).catch(() => {});
              }
            }
            return;
          }
        } catch {
          // Proceed to live POST sweep
        }
        await executeLiveSweepRef.current(resolvedSources, '', 'manual');
      }
    };

    void hydrateWorkspace();
    return () => {
      cancelled = true;
    };
  }, [authFetch, managerUid]);

  // Debounced cloud sync for workspace_settings (cadence, language, lastSweepIso, telegramPrefs)
  useEffect(() => {
    if (!hydrated) return;
    const sig = JSON.stringify({
      cadence,
      language,
      lastSweepIso: lastSweepIso || '',
      telegramPrefs,
    });
    if (sig === lastSavedSettingsSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastSavedSettingsSigRef.current = sig;
      const existed = cloudSettingsExistsRef.current;
      void saveWorkspaceSettingsToCloud(
        { cadence, language, lastSweepIso, telegramPrefs },
        managerUid,
        existed
      )
        .then(() => {
          cloudSettingsExistsRef.current = true;
        })
        .catch(() => {});
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [hydrated, cadence, language, lastSweepIso, telegramPrefs, managerUid]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.sources, JSON.stringify(sources));
    } catch {}
  }, [sources, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.articles, JSON.stringify(articles.slice(0, 30)));
    } catch {}
  }, [articles, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(sweepHistory));
    } catch {}
  }, [sweepHistory, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.reports, JSON.stringify(sourceReports));
    } catch {}
  }, [sourceReports, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const entries = Object.entries(analysesByKey).slice(-25);
      window.localStorage.setItem(STORAGE_KEYS.analyses, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
  }, [analysesByKey, hydrated]);

  useEffect(() => {
    authFetch('/api/telegram/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setTelegramServerStatus(data);
      })
      .catch(() => {});
  }, [authFetch]);

  const handleRunSweep = useCallback(
    (focusTopic?: string, trigger: 'manual' | 'scheduled' = 'manual') => {
      return executeLiveSweep(sources, typeof focusTopic === 'string' ? focusTopic : '', trigger);
    },
    [executeLiveSweep, sources]
  );

  const handleTestAllSources = useCallback(async () => {
    if (isTestingSources || sources.length === 0) return;
    setIsTestingSources(true);
    setSweepError(null);
    try {
      const res = await authFetch('/api/news/test-sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources }),
        signal: AbortSignal.timeout(60_000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : 'Source diagnostic test failed.'
        );
      }

      const reports: SourceFetchReport[] = Array.isArray(data.reports)
        ? (data.reports as SourceFetchReport[])
        : [];
      const succeeded = typeof data.sourcesSucceeded === 'number' ? data.sourcesSucceeded : 0;
      const failed = typeof data.sourcesFailed === 'number' ? data.sourcesFailed : 0;
      const attempted = typeof data.sourcesAttempted === 'number' ? data.sourcesAttempted : 0;
      const rawFetched = typeof data.rawItemsFetched === 'number' ? data.rawItemsFetched : 0;
      const relevant = typeof data.relevantItemsCount === 'number' ? data.relevantItemsCount : 0;

      setSourceReports(reports);
      if (failed > 0) {
        const failedNames = reports
          .filter((r) => r.method === 'failed')
          .map((r) => r.sourceName)
          .join(', ');
        setSweepError(
          `${failed} of ${attempted} active sources failed scraping: ${failedNames}. Check each source card below or copy the diagnostic report.`
        );
      }
      showNotice(
        failed > 0
          ? `Tested ${attempted} sources: ${succeeded} working, ${failed} failed (${rawFetched} raw items, ${relevant} relevant).`
          : `All ${succeeded} active sources passed live scraping (${rawFetched} raw items, ${relevant} Middle East relevant).`
      );
    } catch (err: unknown) {
      const message =
        err instanceof DOMException && err.name === 'TimeoutError'
          ? 'Source test timed out after 60 seconds. Please retry.'
          : err instanceof Error
            ? err.message
            : 'Unable to test monitored sources.';
      setSweepError(message);
    } finally {
      setIsTestingSources(false);
    }
  }, [authFetch, isTestingSources, showNotice, sources]);

  const nextSweepTs =
    nowMs !== null ? getNextSweepTimestamp(lastSweepIso, cadence, nowMs) : null;
  const nextSweepMsRemaining =
    nextSweepTs !== null && nowMs !== null ? Math.max(0, nextSweepTs - nowMs) : null;

  useEffect(() => {
    const initialTick = window.setTimeout(() => setNowMs(Date.now()), 0);
    if (cadence === 0) {
      return () => window.clearTimeout(initialTick);
    }
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (lastSweepIso) {
        const lastMs = Date.parse(lastSweepIso);
        const dueMs = lastMs + cadence * 3_600_000;
        if (Number.isFinite(lastMs) && current >= dueMs && !sweepingRef.current) {
          handleRunSweep('', 'scheduled');
        }
      }
    }, 1000);
    return () => {
      window.clearTimeout(initialTick);
      window.clearInterval(interval);
    };
  }, [cadence, lastSweepIso, handleRunSweep]);

  const handleUpdateStatus = (articleId: string, status: WorkflowStatus) => {
    const safeId = sanitizeFirestoreId(articleId);
    setArticles((prev) =>
      prev.map((a) => (a.id === articleId ? { ...a, workflowStatus: status } : a))
    );
    if (cloudArticleIdsRef.current.has(safeId)) {
      void updateQueueItemStatusInCloud(safeId, status, managerUid).catch(() => {});
    }
  };

  const handleOpenInstagramStudio = (article: NewsArticle) => {
    setSelectedInstagramArticleId(article.id);
    if ((article.workflowStatus ?? 'new') === 'new') {
      handleUpdateStatus(article.id, 'drafted');
    }
    setActiveTab('instagram');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePromoteScrapedItem = (item: ScrapedFeedItem) => {
    const promotedRaw = promoteScrapedItemToArticle(item);
    const promoted: NewsArticle = {
      ...promotedRaw,
      id: sanitizeFirestoreId(promotedRaw.id),
    };
    setArticles((prev) => {
      const existing = prev.find((a) => a.id === promoted.id);
      if (existing) return prev;
      return sortStoriesByPriority([promoted, ...prev]).slice(0, 30);
    });
    if (!cloudArticleIdsRef.current.has(promoted.id)) {
      cloudArticleIdsRef.current.add(promoted.id);
      void createQueueItemInCloud(promoted, managerUid).catch(() => {});
    }
    setSelectedInstagramArticleId(promoted.id);
    setActiveTab('instagram');
    showNotice(`Loaded scraped item from ${item.sourceName} into Instagram Studio.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSendArticleToTelegram = async (article: NewsArticle) => {
    setSendingTelegramId(article.id);
    try {
      const text = formatTelegramMessage(article, language, telegramPrefs.includeReferences);
      const result = await dispatchTelegramText(text);
      setTelegramFeedback(result);
      showNotice(result.message);
      if (!result.ok) {
        setActiveTab('telegram');
      }
    } finally {
      setSendingTelegramId(null);
    }
  };

  const handleAnalyzeArticle = useCallback(
    async (article: NewsArticle, forceRefresh: boolean = false) => {
      const key = `${article.id}:${language}`;
      if (!forceRefresh && analysesByKey[key]) {
        return;
      }
      setAnalyzingKey(key);
      setAnalysisError(null);
      try {
        const related = findRelatedQueueStories(article, articles, 5).map((r) => ({
          id: r.id,
          headlineEn: r.headlineEn,
          headlineAr: r.headlineAr,
          summaryEn: r.summaryEn,
          summaryAr: r.summaryAr,
          publishedAt: r.publishedAt,
          sourceName: r.references[0]?.sourceName || 'Queue',
        }));

        const res = await authFetch('/api/news/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            article,
            language,
            relatedArticles: related,
          }),
          signal: AbortSignal.timeout(40_000),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.analysis) {
          throw new Error(
            typeof data?.error === 'string'
              ? data.error
              : 'Unable to complete 7-point news analysis.'
          );
        }
        setAnalysesByKey((prev) => ({
          ...prev,
          [key]: data.analysis as NewsAnalysis,
        }));
      } catch (err: unknown) {
        const msg =
          err instanceof DOMException && err.name === 'TimeoutError'
            ? 'Analysis request timed out. Please retry.'
            : err instanceof Error
              ? err.message
              : 'Unable to complete 7-point news analysis.';
        setAnalysisError(msg);
      } finally {
        setAnalyzingKey((prev) => (prev === key ? null : prev));
      }
    },
    [analysesByKey, articles, authFetch, language]
  );

  const handleSendTelegramDigest = async (messageText: string) => {
    setIsSendingDigest(true);
    setTelegramFeedback(null);
    try {
      const result = await dispatchTelegramText(messageText);
      setTelegramFeedback(result);
    } finally {
      setIsSendingDigest(false);
    }
  };

  const handleAddSource = (source: NewsSource) => {
    const safeSource: NewsSource = {
      ...source,
      id: sanitizeFirestoreId(source.id),
    };
    setSources((prev) => [safeSource, ...prev]);
    void saveMonitoredSourceToCloud(safeSource, managerUid)
      .then(() => {
        showNotice(
          `Added ${safeSource.name} to monitored sources and saved to cloud. Click Run News Sweep to scrape its live items.`
        );
      })
      .catch(() => {
        showNotice(
          `Added ${safeSource.name} locally (cloud sync failed — verify permissions or retry).`
        );
      });
  };

  const handleToggleSource = (id: string) => {
    const target = sources.find((s) => s.id === id);
    const nextEnabled = target ? !target.enabled : true;
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: nextEnabled } : s))
    );
    void toggleMonitoredSourceInCloud(id, nextEnabled).catch(() => {});
  };

  const handleRemoveSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
    void deleteMonitoredSourceFromCloud(id).catch(() => {});
  };

  const handleMarkDrafted = (articleId: string) => {
    const safeId = sanitizeFirestoreId(articleId);
    let nextStatus: WorkflowStatus = 'drafted';
    setArticles((prev) =>
      prev.map((a) => {
        if (a.id !== articleId) return a;
        nextStatus =
          a.workflowStatus === 'ready' || a.workflowStatus === 'posted'
            ? a.workflowStatus
            : 'drafted';
        return {
          ...a,
          instagramDrafted: true,
          workflowStatus: nextStatus,
        };
      })
    );
    if (cloudArticleIdsRef.current.has(safeId)) {
      void updateQueueItemStatusInCloud(safeId, nextStatus, managerUid, true).catch(() => {});
    }
  };

  // Dynamic priority reassessment every 5 minutes so breaking stories decay accurately over time
  useEffect(() => {
    if (!hydrated) return;
    const interval = window.setInterval(() => {
      setArticles((prev) =>
        prev.length > 0 ? sortStoriesByPriority(reassessQueuePriorities(prev)) : prev
      );
    }, 5 * 60_000);
    return () => window.clearInterval(interval);
  }, [hydrated]);

  const handleReassessPriorities = useCallback(() => {
    setArticles((prev) => sortStoriesByPriority(reassessQueuePriorities(prev)));
    showNotice('Reassessed queue priorities against current event timelines and time-sensitivity windows.');
  }, [showNotice]);

  const handleUpdateEventLifecycle = useCallback(
    (articleId: string, lifecycle: EventLifecycle) => {
      setArticles((prev) =>
        sortStoriesByPriority(
          reassessQueuePriorities(
            prev.map((a) => (a.id === articleId ? { ...a, eventLifecycle: lifecycle } : a))
          )
        )
      );
      showNotice(
        lifecycle === 'resolved'
          ? 'Marked event resolved and dynamically reassessed priority.'
          : `Updated event status to ${lifecycle} and reassessed priority.`
      );
    },
    [showNotice]
  );

  const activeQueueCount = articles.filter((a) => {
    const st = a.workflowStatus ?? 'new';
    return st !== 'dismissed' && st !== 'posted';
  }).length;
  const scrapedItemsCount = sourceReports.reduce(
    (sum, r) => sum + (Array.isArray(r.items) ? r.items.length : 0),
    0
  );
  const activeSourcesCount = sources.filter((s) => s.enabled).length;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      <ManagerSidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        queueCount={activeQueueCount}
        scrapedCount={scrapedItemsCount}
        activeSourcesCount={activeSourcesCount}
        cadence={cadence}
        nextSweepMsRemaining={nextSweepMsRemaining}
        lastSweepIso={lastSweepIso}
        managerEmail={managerEmail}
        managerRole={role}
        onSignOut={onSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onRunSweep={() => handleRunSweep('', 'manual')}
          isSweeping={isSweeping}
          onSignOut={onSignOut}
        />

        {bannerNotice && (
          <div
            role="status"
            aria-live="polite"
            className="bg-slate-900 text-slate-50 text-xs sm:text-sm py-2.5 px-4 text-center"
          >
            {bannerNotice}
          </div>
        )}

        {sweepError && activeTab !== 'desk' && (
          <div
            role="alert"
            className="bg-[#BE123C]/10 border-b border-[#BE123C]/25 text-[#BE123C] text-xs sm:text-sm py-2.5 px-4"
          >
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
              <span>{sweepError}</span>
              <button
                type="button"
                onClick={() => handleRunSweep('', 'manual')}
                className="text-xs font-semibold underline underline-offset-4 cursor-pointer"
              >
                Retry sweep
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'desk' && (
                <NewsDeskView
                  articles={articles}
                  sources={sources}
                  sourceReports={sourceReports}
                  language={language}
                  onLanguageChange={setLanguage}
                  cadence={cadence}
                  nextSweepMsRemaining={nextSweepMsRemaining}
                  lastSweepIso={lastSweepIso}
                  isSweeping={isSweeping}
                  sweepError={sweepError}
                  onRunSweep={(topic) => handleRunSweep(topic, 'manual')}
                  onOpenInstagramStudio={handleOpenInstagramStudio}
                  onSendToTelegram={handleSendArticleToTelegram}
                  onUpdateStatus={handleUpdateStatus}
                  onInspectScrapedFeeds={() => setActiveTab('scraped')}
                  sendingTelegramId={sendingTelegramId}
                  analysesByKey={analysesByKey}
                  analyzingKey={analyzingKey}
                  analysisError={analysisError}
                  onAnalyzeArticle={handleAnalyzeArticle}
                  onReassessPriorities={handleReassessPriorities}
                  onUpdateEventLifecycle={handleUpdateEventLifecycle}
                />
              )}

              {activeTab === 'scraped' && (
                <ScrapedFeedsView
                  sources={sources}
                  sourceReports={sourceReports}
                  isSweeping={isSweeping}
                  onRunSweep={() => handleRunSweep('', 'manual')}
                  onPromoteToStudio={handlePromoteScrapedItem}
                  onManageSources={() => setActiveTab('sources')}
                />
              )}

              {activeTab === 'instagram' && (
                <InstagramStudioView
                  articles={articles}
                  selectedArticleId={selectedInstagramArticleId}
                  onSelectArticleId={setSelectedInstagramArticleId}
                  defaultLanguage={language}
                  onMarkDrafted={handleMarkDrafted}
                  onUpdateStatus={handleUpdateStatus}
                  getAuthToken={getAuthToken}
                />
              )}

              {activeTab === 'sources' && (
                <SourcesScheduleView
                  sources={sources}
                  sourceReports={sourceReports}
                  onAddSource={handleAddSource}
                  onToggleSource={handleToggleSource}
                  onRemoveSource={handleRemoveSource}
                  cadence={cadence}
                  onCadenceChange={(next) => {
                    setCadence(next);
                    showNotice(
                      next === 0
                        ? 'Scheduled sweeps paused (manual mode).'
                        : next === 1
                          ? 'Automated news sweeps set to every 1 hour.'
                          : `Automated news sweeps set to every ${next} hours.`
                    );
                  }}
                  nextSweepMsRemaining={nextSweepMsRemaining}
                  lastSweepIso={lastSweepIso}
                  sweepHistory={sweepHistory}
                  isSweeping={isSweeping}
                  isTestingSources={isTestingSources}
                  onRunSweep={(topic) => handleRunSweep(topic, 'manual')}
                  onTestAllSources={handleTestAllSources}
                  cronUrl={telegramServerStatus.cronUrl}
                  currentUid={managerUid}
                  currentEmail={managerEmail}
                  managerRole={role}
                  onNotify={showNotice}
                />
              )}

              {activeTab === 'telegram' && (
                <TelegramBotView
                  articles={articles}
                  preferences={telegramPrefs}
                  onPreferencesChange={setTelegramPrefs}
                  serverStatus={telegramServerStatus}
                  onSendDigest={handleSendTelegramDigest}
                  isSending={isSendingDigest}
                  sendFeedback={telegramFeedback}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
