import { formatGeminiErrorMessage, runStructuredInteraction } from './gemini';
import { fetchLiveItemsFromSources, type RawFetchedItem } from './live-fetcher';
import {
  classifyPriorityTier,
  computePriorityScore,
  isSafeHttpUrl,
  normalizeSourceUrl,
  sanitizeReferences,
  sortStoriesByPriority,
} from './news-engine';
import type {
  NewsArticle,
  NewsCategory,
  NewsSource,
  SourceFetchReport,
  SourceReference,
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
  publishedAt?: string;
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
      publishedAt: { type: 'string' },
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
  groundingCount: number;
  collectedAt: string;
  sourcesScanned: number;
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
    .map(
      (item, idx) =>
        `[${idx}] Monitored Page: ${item.sourceName} | Publisher: ${item.publisherName} (${item.sourceKind}) | Date: ${item.publishedAt}\nTitle: ${item.title}\nSnippet: ${item.description || 'N/A'}`
    )
    .join('\n\n');
}

export async function collectLiveMiddleEastNews(
  sources: NewsSource[],
  focusTopic: string = ''
): Promise<LiveCollectionResult> {
  const enabledSources = sources
    .filter((s) => s && s.enabled && isSafeHttpUrl(normalizeSourceUrl(s.url)))
    .slice(0, 12);

  if (enabledSources.length === 0) {
    throw new Error('Enable at least one valid public news source before running a sweep.');
  }

  const { items: scrapedItems, reports } = await fetchLiveItemsFromSources(enabledSources);

  if (scrapedItems.length === 0) {
    throw new Error(
      'None of the enabled news feeds returned live articles right now. Check your source URLs or retry shortly.'
    );
  }

  const nowIso = new Date().toISOString();
  const totalRawFetched = reports.reduce((acc, r) => acc + r.itemsFetched, 0);

  const systemInstruction =
    'You are the managing editor for a Middle East Instagram news page. Synthesize ONLY the real scraped live news items into crisp, factual bilingual (English & Modern Standard Arabic) briefs ranked by editorial importance. Never invent events, numbers, quotes, or URLs.';

  const prompt = `Current UTC time: ${nowIso}
${focusTopic ? `Editorial Focus Filter: ${focusTopic}\n` : ''}
LIVE SCRAPED ITEMS RETRIEVED RIGHT NOW (${scrapedItems.length} real articles from monitored feeds):
${formatScrapedItemsForPrompt(scrapedItems)}

Task:
Select and synthesize the 6 to 8 MOST IMPORTANT Middle East & Egypt stories strictly from the LIVE SCRAPED ITEMS above.
RULES:
1. EVERY story MUST cite 1 or more exact index numbers from the list above in "sourceItemIndices" (e.g., [0, 3]). Never invent news outside these items.
2. Prioritize Egypt government/Cabinet policy, Red Sea/Suez maritime trade, Gulf/Levant diplomacy, regional security, and MENA economy/energy. Skip unrelated sports or non-Middle-East filler unless no other items exist.
3. Combine duplicate reports on the same event across outlets into one unified story with multiple indices.
4. Provide accurate English AND Modern Standard Arabic headlines (max 110 chars), concise 2-sentence factual summaries, and 2-3 bullet takeaways in both languages.
5. Set "category" strictly to one of: "Diplomacy", "Economy", "Egypt Policy", "Maritime & Trade", "Energy", "Regional Security".
6. Set "breakingImpact" from 8 to 20 based on regional significance.`;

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
      let newestPublished: string | null = null;
      let realScrapedImage: string | undefined;

      if (Array.isArray(item.sourceItemIndices)) {
        for (const rawIndex of item.sourceItemIndices) {
          const i = Number(rawIndex);
          if (Number.isInteger(i) && i >= 0 && i < scrapedItems.length) {
            const scraped = scrapedItems[i];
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
            if (!newestPublished || Date.parse(scraped.publishedAt) > Date.parse(newestPublished)) {
              newestPublished = scraped.publishedAt;
            }
          }
        }
      }

      const cleanRefs = sanitizeReferences(storyRefs);
      if (cleanRefs.length === 0) {
        return null;
      }

      const publishedIso =
        newestPublished ||
        (item.publishedAt && Number.isFinite(Date.parse(item.publishedAt))
          ? new Date(item.publishedAt).toISOString()
          : nowIso);

      const score = computePriorityScore({
        sourceKinds: cleanRefs.map((r) => r.kind),
        referenceCount: cleanRefs.length,
        publishedAtIso: publishedIso,
        nowIso,
        category,
        headline: `${item.headlineEn || ''} ${item.headlineAr || ''}`,
        breakingImpact:
          typeof item.breakingImpact === 'number' ? item.breakingImpact : undefined,
      });

      return {
        id: `live-${Date.now()}-${idx}`,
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
        publishedAt: publishedIso,
        collectedAt: nowIso,
        priorityScore: score,
        priorityTier: classifyPriorityTier(score),
        priorityReason: (
          item.priorityReason || 'Ranked from live monitored Middle East sources'
        ).trim(),
        references: cleanRefs,
        ...(realScrapedImage ? { imageUrl: realScrapedImage } : {}),
        workflowStatus: 'new',
      } satisfies NewsArticle;
    })
    .filter((a): a is NewsArticle => a !== null);

  if (normalized.length === 0) {
    throw new Error(
      'Live sweep completed without verifiable grounded stories. Please retry or check your active sources.'
    );
  }

  const result: LiveCollectionResult = {
    articles: sortStoriesByPriority(normalized),
    reports,
    rawItemsFetched: totalRawFetched,
    groundingCount: scrapedItems.length,
    collectedAt: nowIso,
    sourcesScanned: enabledSources.length,
    modelUsed,
  };

  if (!focusTopic) {
    latestLiveCache = result;
  }

  return result;
}
