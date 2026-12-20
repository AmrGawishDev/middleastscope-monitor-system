import { formatGeminiErrorMessage, runStructuredInteraction } from './gemini';
import { fetchLiveItemsFromSources, type RawFetchedItem } from './live-fetcher';
import { isSynthesizedArticleRelevant } from './news-filter';
import {
  isSafeHttpUrl,
  sanitizeReferences,
  sortStoriesByPriority,
} from './news-engine';
import { evaluateArticlePriority } from './news-prioritization';
import type {
  EventLifecycle,
  NewsArticle,
  NewsCategory,
  NewsSource,
  SourceFetchReport,
  SourceReference,
  StoryDevelopment,
} from './types';

interface RawSynthesizedStory {
  headlineEn?: string;
  headlineAr?: string;
  summaryEn?: string;
  summaryAr?: string;
  keyPointsEn?: string[];
  keyPointsAr?: string[];
  category?: string;
  regionTag?: string;
  eventTime?: string;
  publishedAt?: string;
  eventLifecycle?: string;
  isExceptionalEvent?: boolean;
  isDuplicateCoverage?: boolean;
  priorityReason?: string;
  breakingImpact?: number;
  sourceItemIndices?: number[];
}

const VALID_CATEGORIES: NewsCategory[] = [
  'Diplomacy',
  'Economy',
  'Egypt Policy',
  'Maritime & Trade',
  'Energy',
  'Regional Security',
];

const VALID_LIFECYCLES: EventLifecycle[] = [
  'breaking',
  'ongoing',
  'developing',
  'resolved',
  'outdated',
];

const LIVE_NEWS_SCHEMA: Record<string, unknown> = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      headlineEn: { type: 'string' },
      headlineAr: { type: 'string' },
      summaryEn: { type: 'string' },
      summaryAr: { type: 'string' },
      keyPointsEn: { type: 'array', items: { type: 'string' } },
      keyPointsAr: { type: 'array', items: { type: 'string' } },
      category: { type: 'string' },
      regionTag: { type: 'string' },
      eventTime: { type: 'string' },
      publishedAt: { type: 'string' },
      eventLifecycle: { type: 'string' },
      isExceptionalEvent: { type: 'boolean' },
      isDuplicateCoverage: { type: 'boolean' },
      priorityReason: { type: 'string' },
      breakingImpact: { type: 'integer' },
      sourceItemIndices: { type: 'array', items: { type: 'integer' } },
    },
    required: [
      'headlineEn',
      'headlineAr',
      'summaryEn',
      'summaryAr',
      'keyPointsEn',
      'keyPointsAr',
      'category',
      'regionTag',
      'eventLifecycle',
      'isExceptionalEvent',
      'priorityReason',
      'breakingImpact',
      'sourceItemIndices',
    ],
  },
};

export interface LiveCollectionResult {
  articles: NewsArticle[];
  reports: SourceFetchReport[];
  rawItemsFetched: number;
  relevantItemsCount: number;
  excludedItemsCount: number;
  groundingCount: number;
  collectedAt: string;
  sourcesScanned: number;
  sourcesSucceeded: number;
  sourcesFailed: number;
  failedSources: Array<{ sourceId: string; sourceName: string; error: string }>;
  warning?: string;
  modelUsed?: string;
}

let latestLiveCache: LiveCollectionResult | null = null;
const CACHE_TTL_MS = 15 * 60_000;

export function getLatestLiveCache(): LiveCollectionResult | null {
  if (!latestLiveCache) return null;
  const age = Date.now() - Date.parse(latestLiveCache.collectedAt);
  if (age > CACHE_TTL_MS) return null;
  return latestLiveCache;
}

function extractJsonArray(rawText: string): RawSynthesizedStory[] {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket === -1 || lastBracket <= firstBracket) {
    return [];
  }
  const sliced = candidate.slice(firstBracket, lastBracket + 1);
  const parsed = JSON.parse(sliced);
  return Array.isArray(parsed) ? parsed : [];
}

function formatScrapedItemsForPrompt(items: RawFetchedItem[]): string {
  return items
    .map((item, idx) => {
      const scopeTag =
        item.relevance?.scope === 'indirect_global_impact'
          ? 'INDIRECT GLOBAL IMPACT ON MENA'
          : 'DIRECT MIDDLE EAST';
      return `[${idx}] [${scopeTag}] Monitored Page: ${item.sourceName} | Publisher: ${item.publisherName} (${item.sourceKind}) | Date: ${item.publishedAt}\nTitle: ${item.title}\nSnippet: ${item.description || 'N/A'}`;
    })
    .join('\n\n');
}

export async function collectLiveMiddleEastNews(
  sources: NewsSource[],
  focusTopic: string = ''
): Promise<LiveCollectionResult> {
  const enabledCount = sources.filter((s) => s && s.enabled).length;
  if (enabledCount === 0) {
    throw new Error('Enable at least one valid public news source before running a sweep.');
  }

  // Scrape ALL configured sources (paused/invalid sources are explicitly reported, never silently dropped)
  const fetchResult = await fetchLiveItemsFromSources(sources);
  const {
    items: relevantScrapedItems,
    reports,
    totalRawFetched,
    totalRelevant,
    totalExcluded,
    sourcesAttempted,
    sourcesSucceeded,
    sourcesFailed,
  } = fetchResult;

  const nowIso = new Date().toISOString();
  const failedSources = reports
    .filter((r) => r.method === 'failed')
    .map((r) => ({
      sourceId: r.sourceId,
      sourceName: r.sourceName,
      error: r.error || r.note || 'Failed to fetch live items',
    }));

  // Never discard per-source diagnostic reports when 0 relevant items are available
  if (relevantScrapedItems.length === 0) {
    const warning =
      totalRawFetched === 0
        ? `All ${sourcesAttempted} active sources failed to return live items. Inspect per-source errors in Scraped Feeds.`
        : `Scraped ${totalRawFetched} items across ${sourcesSucceeded} sources, but all ${totalExcluded} items were excluded as outside Middle East political/economic scope.`;

    return {
      articles: [],
      reports,
      rawItemsFetched: totalRawFetched,
      relevantItemsCount: 0,
      excludedItemsCount: totalExcluded,
      groundingCount: 0,
      collectedAt: nowIso,
      sourcesScanned: sourcesAttempted,
      sourcesSucceeded,
      sourcesFailed,
      failedSources,
      warning,
    };
  }

  const systemInstruction =
    'You are the managing editor for Middle East Scope | MES, a specialized political and economic intelligence newsroom covering the Middle East. Synthesize ONLY verified political, economic, diplomatic, security, energy, or strategic news items that directly OR indirectly affect the Middle East. Strictly exclude sports, entertainment, consumer tech, lifestyle, and unrelated foreign domestic incidents. Never invent events, numbers, quotes, or URLs.';

  const prompt = `Current UTC time: ${nowIso}
${focusTopic ? `Editorial Focus Filter: ${focusTopic}\n` : ''}
PRE-FILTERED LIVE SCRAPED ITEMS (${relevantScrapedItems.length} political/economic items from ${sourcesSucceeded} active sources):
${formatScrapedItemsForPrompt(relevantScrapedItems)}

Task:
Select and synthesize up to 8 (between 1 and 8) MOST IMPORTANT political, economic, diplomatic, energy, maritime, or strategic stories strictly from the LIVE SCRAPED ITEMS above.
STRICT EDITORIAL FILTERING RULES:
1. EVERY story MUST cite 1 or more exact index numbers from the list above in "sourceItemIndices" (e.g., [0, 3]). Never invent news outside these items.
2. INCLUDE ONLY:
   a) Political, diplomatic, security, economic, energy, or maritime/trade news DIRECTLY involving Middle East / North Africa countries (Egypt, Saudi Arabia, UAE, Qatar, Gulf, Levant, Palestine/Gaza, Israel, Iran, Turkey, Libya, Sudan, Red Sea, Suez Canal, etc.).
   b) International political, economic, or strategic developments OUTSIDE the Middle East ONLY IF they have clear political, economic, or strategic consequences for the Middle East (e.g., OPEC+/oil & LNG markets, US Federal Reserve/ECB/IMF/World Bank decisions affecting regional currencies & debt, US/EU/China/Russia foreign policy, sanctions, UN Security Council resolutions, global shipping/grain supply chains). For indirect global stories, explicitly explain the Middle East impact in "priorityReason" and the summary.
3. STRICTLY EXCLUDE sports, football/basketball matches, entertainment, music, culture trivia, consumer apps/gadgets, local municipal ceremonies, and unrelated foreign domestic disasters/crime. NEVER pad with unrelated filler even if fewer than 6 items qualify.
4. Combine duplicate reports on the same event across outlets into one unified story with multiple indices.
5. Provide accurate English AND Modern Standard Arabic headlines (max 110 chars), concise 2-sentence factual summaries, and 2-3 bullet takeaways in both languages.
6. Set "category" strictly to one of: "Diplomacy", "Economy", "Egypt Policy", "Maritime & Trade", "Energy", "Regional Security".
7. PRIORITIZATION & TIMELINE RULES:
   - Set "eventTime" (ISO 8601 UTC) to when the underlying event ACTUALLY occurred (if the report describes something that happened yesterday or days ago, reflect the earlier actual event time rather than current UTC time).
   - Set "eventLifecycle" strictly to one of: "breaking", "ongoing", "developing", "resolved", "outdated". Never mark old/recapped events as "breaking".
   - Set "isExceptionalEvent": true ONLY for outbreak of wars, direct military attacks/strikes, or direct threats to international maritime navigation (Red Sea, Bab el-Mandeb, Suez Canal, Strait of Hormuz) that remain active and not outdated.
   - Set "isDuplicateCoverage": true if the item merely repeats, translates, or recaps an earlier event without introducing a genuinely new development.
   - Set "breakingImpact" from 4 to 20 based on genuine significance and time sensitivity (military/security developments require faster urgency than long-term political/economic reports).`;

  let rawResponseText = '';
  let modelUsed = '';

  try {
    const result = await runStructuredInteraction({
      input: prompt,
      systemInstruction,
      schema: LIVE_NEWS_SCHEMA,
    });
    rawResponseText = result.text;
    modelUsed = result.modelUsed;
  } catch (err: unknown) {
    throw new Error(
      formatGeminiErrorMessage(err, 'Unable to synthesize live Middle East news sweep.')
    );
  }

  const parsedStories = extractJsonArray(rawResponseText);

  const normalized: NewsArticle[] = parsedStories
    .filter((item) => item && (item.headlineEn || item.headlineAr))
    .map<NewsArticle | null>((item, idx) => {
      const category = VALID_CATEGORIES.includes(item.category as NewsCategory)
        ? (item.category as NewsCategory)
        : 'Diplomacy';

      const storyRefs: SourceReference[] = [];
      let earliestPublished: string | null = null;
      let newestPublished: string | null = null;
      let realScrapedImage: string | undefined;
      let derivedScope: 'direct_middle_east' | 'indirect_global_impact' = 'direct_middle_east';
      const scrapedChronology: RawFetchedItem[] = [];

      if (Array.isArray(item.sourceItemIndices)) {
        let sawDirect = false;
        let sawIndirect = false;
        for (const rawIndex of item.sourceItemIndices) {
          const i = Number(rawIndex);
          if (Number.isInteger(i) && i >= 0 && i < relevantScrapedItems.length) {
            const scraped = relevantScrapedItems[i];
            scrapedChronology.push(scraped);
            if (scraped.relevance?.scope === 'direct_middle_east') sawDirect = true;
            if (scraped.relevance?.scope === 'indirect_global_impact') sawIndirect = true;
            storyRefs.push({
              title: scraped.title,
              sourceName:
                scraped.publisherName && scraped.publisherName !== 'Facebook'
                  ? scraped.publisherName
                  : scraped.sourceName,
              url: scraped.url,
              kind: scraped.sourceKind,
              publishedAt: scraped.publishedAt,
            });
            if (!realScrapedImage && scraped.imageUrl && isSafeHttpUrl(scraped.imageUrl)) {
              realScrapedImage = scraped.imageUrl;
            }
            const pubMs = Date.parse(scraped.publishedAt);
            if (Number.isFinite(pubMs)) {
              if (!earliestPublished || pubMs < Date.parse(earliestPublished)) {
                earliestPublished = scraped.publishedAt;
              }
              if (!newestPublished || pubMs > Date.parse(newestPublished)) {
                newestPublished = scraped.publishedAt;
              }
            }
          }
        }
        if (!sawDirect && sawIndirect) {
          derivedScope = 'indirect_global_impact';
        }
      }

      const cleanRefs = sanitizeReferences(storyRefs);
      if (cleanRefs.length === 0) {
        return null;
      }

      // Preserve distinct Publication Time (original first publication) vs Update Time (latest report) vs Event Time
      const publishedIso =
        earliestPublished ||
        (item.publishedAt && Number.isFinite(Date.parse(item.publishedAt))
          ? new Date(item.publishedAt).toISOString()
          : nowIso);
      const updatedIso = newestPublished || publishedIso;
      const eventTimeIso =
        item.eventTime && Number.isFinite(Date.parse(item.eventTime))
          ? new Date(item.eventTime).toISOString()
          : publishedIso;

      const parsedLifecycle: EventLifecycle | undefined = VALID_LIFECYCLES.includes(
        item.eventLifecycle as EventLifecycle
      )
        ? (item.eventLifecycle as EventLifecycle)
        : undefined;

      const evaluated = evaluateArticlePriority({
        sourceKinds: cleanRefs.map((r) => r.kind),
        referenceCount: cleanRefs.length,
        eventTimeIso,
        publishedAtIso: publishedIso,
        collectedAtIso: nowIso,
        updatedAtIso: updatedIso,
        nowIso,
        category,
        headline: `${item.headlineEn || ''} ${item.headlineAr || ''}`,
        summary: `${item.summaryEn || ''} ${item.summaryAr || ''}`,
        breakingImpact:
          typeof item.breakingImpact === 'number' ? item.breakingImpact : undefined,
        eventLifecycle: parsedLifecycle,
        isExceptionalEvent: Boolean(item.isExceptionalEvent),
        isDuplicateCoverage: Boolean(item.isDuplicateCoverage),
      });

      const articleId = `live-${Date.now()}-${idx}`;
      const sortedReports = [...scrapedChronology].sort(
        (a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt)
      );
      const developments: StoryDevelopment[] = sortedReports.slice(0, 6).map((rep, dIdx) => ({
        id: `dev-${articleId}-${dIdx}`,
        headlineEn: dIdx === 0 ? (item.headlineEn || rep.title).trim() : rep.title,
        headlineAr: dIdx === 0 ? (item.headlineAr || rep.title).trim() : rep.title,
        summaryEn: dIdx === 0 ? (item.summaryEn || rep.description || rep.title).trim() : rep.description || rep.title,
        summaryAr: dIdx === 0 ? (item.summaryAr || rep.description || rep.title).trim() : rep.description || rep.title,
        eventTime: dIdx === 0 ? evaluated.eventTime : rep.publishedAt,
        publishedAt: rep.publishedAt,
        discoveredAt: nowIso,
        sourceName:
          rep.publisherName && rep.publisherName !== 'Facebook'
            ? rep.publisherName
            : rep.sourceName,
        sourceUrl: rep.url,
        isNewDevelopment:
          dIdx === 0 ||
          Date.parse(rep.publishedAt) > Date.parse(sortedReports[0].publishedAt) + 30 * 60_000,
        priorityScoreAtTime: evaluated.priorityScore,
        priorityTierAtTime: evaluated.priorityTier,
      }));

      const candidateArticle: NewsArticle = {
        id: articleId,
        headlineEn: (item.headlineEn || item.headlineAr || '').trim(),
        headlineAr: (item.headlineAr || item.headlineEn || '').trim(),
        summaryEn: (item.summaryEn || '').trim(),
        summaryAr: (item.summaryAr || '').trim(),
        keyPointsEn: Array.isArray(item.keyPointsEn)
          ? item.keyPointsEn.filter((p) => typeof p === 'string' && p.trim()).slice(0, 4)
          : [],
        keyPointsAr: Array.isArray(item.keyPointsAr)
          ? item.keyPointsAr.filter((p) => typeof p === 'string' && p.trim()).slice(0, 4)
          : [],
        category,
        regionTag: (item.regionTag || 'Middle East').trim().slice(0, 40),
        eventTime: evaluated.eventTime,
        publishedAt: evaluated.publishedAt,
        collectedAt: evaluated.collectedAt,
        updatedAt: evaluated.updatedAt,
        priorityScore: evaluated.priorityScore,
        priorityTier: evaluated.priorityTier,
        eventLifecycle: evaluated.eventLifecycle,
        isExceptionalEvent: evaluated.isExceptionalEvent,
        isDuplicateCoverage: evaluated.isDuplicateCoverage,
        priorityReason:
          evaluated.isExceptionalEvent || evaluated.isDuplicateCoverage || evaluated.eventLifecycle === 'outdated' || evaluated.eventLifecycle === 'resolved'
            ? evaluated.reasonTag
            : (item.priorityReason || evaluated.reasonTag).trim(),
        developments,
        references: cleanRefs,
        ...(realScrapedImage ? { imageUrl: realScrapedImage } : {}),
        workflowStatus: 'new',
        relevanceScope: derivedScope,
      };

      // Post-synthesis deterministic relevance gate: strictly reject any unrelated item that slipped through
      const postCheck = isSynthesizedArticleRelevant(candidateArticle);
      if (!postCheck.relevant) {
        return null;
      }

      return {
        ...candidateArticle,
        relevanceScope:
          postCheck.scope === 'direct_middle_east'
            ? 'direct_middle_east'
            : derivedScope,
      };
    })
    .filter((a): a is NewsArticle => a !== null);

  const previewFailedNames = failedSources
    .slice(0, 5)
    .map((f) => f.sourceName)
    .join(', ');
  const extraFailedCount = Math.max(0, failedSources.length - 5);
  const partialWarning =
    sourcesFailed > 0
      ? `${sourcesFailed} of ${sourcesAttempted} active sources were temporarily unavailable (${previewFailedNames}${extraFailedCount > 0 ? ` +${extraFailedCount} more` : ''}). Open Scraped Feeds for per-source diagnostics.`
      : normalized.length === 0
        ? 'No qualifying Middle East political or economic stories passed strict relevance verification in this cycle.'
        : undefined;

  const result: LiveCollectionResult = {
    articles: sortStoriesByPriority(normalized),
    reports,
    rawItemsFetched: totalRawFetched,
    relevantItemsCount: totalRelevant,
    excludedItemsCount: totalExcluded,
    groundingCount: relevantScrapedItems.length,
    collectedAt: nowIso,
    sourcesScanned: sourcesAttempted,
    sourcesSucceeded,
    sourcesFailed,
    failedSources,
    ...(partialWarning ? { warning: partialWarning } : {}),
    modelUsed,
  };

  if (!focusTopic && normalized.length > 0) {
    latestLiveCache = result;
  }

  return result;
}
