import { extractDomain, isSafeHttpUrl, normalizeSourceUrl } from './news-engine';
import type { NewsSource, ScrapedFeedItem, SourceFetchReport } from './types';

export type RawFetchedItem = ScrapedFeedItem;

export interface FeedCandidate {
  url: string;
  method: SourceFetchReport['method'];
  label: string;
}

const ALJAZEERA_OFFICIAL_RSS =
  'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9';

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; MiddleEastScopeBot/1.0; +https://middleeastscope.local)',
  Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.8',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagValue(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  return match ? match[1].trim() : '';
}

function extractAttrLink(block: string): string {
  const match = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  return match ? match[1].trim() : '';
}

function extractMediaImage(block: string): string | undefined {
  const mediaMatch =
    block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) ||
    decodeHtmlEntities(block).match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (!mediaMatch) return undefined;
  const candidate = decodeHtmlEntities(mediaMatch[1]).trim();
  return isSafeHttpUrl(candidate) ? candidate : undefined;
}

export function parseRssXml(xml: string, source: NewsSource): ScrapedFeedItem[] {
  if (!xml || typeof xml !== 'string') return [];

  const blocks: string[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi);
  if (itemMatches && itemMatches.length > 0) {
    blocks.push(...itemMatches);
  } else {
    const entryMatches = xml.match(/<entry\b[\s\S]*?<\/entry>/gi);
    if (entryMatches) blocks.push(...entryMatches);
  }

  const results: ScrapedFeedItem[] = [];
  const seenUrls = new Set<string>();

  for (let idx = 0; idx < blocks.length; idx++) {
    const block = blocks[idx];
    const rawTitle = extractTagValue(block, 'title');
    const rawLink = extractTagValue(block, 'link') || extractAttrLink(block);
    const rawDesc =
      extractTagValue(block, 'description') ||
      extractTagValue(block, 'summary') ||
      extractTagValue(block, 'content');
    const rawDate =
      extractTagValue(block, 'pubDate') ||
      extractTagValue(block, 'published') ||
      extractTagValue(block, 'updated');
    const rawSourceTag = extractTagValue(block, 'source');

    const title = stripHtmlTags(rawTitle);
    const url = normalizeSourceUrl(decodeHtmlEntities(rawLink));
    if (!title || title.length < 8 || !isSafeHttpUrl(url)) continue;

    const urlKey = url.toLowerCase();
    if (seenUrls.has(urlKey)) continue;
    seenUrls.add(urlKey);

    const parsedDateMs = Date.parse(stripHtmlTags(rawDate));
    const publishedAt = Number.isFinite(parsedDateMs)
      ? new Date(parsedDateMs).toISOString()
      : new Date().toISOString();

    const description = stripHtmlTags(rawDesc).slice(0, 420);
    const publisherName = stripHtmlTags(rawSourceTag) || source.name;

    results.push({
      id: `raw-${source.id}-${idx}-${Math.abs(parsedDateMs || idx)}`,
      title: title.slice(0, 220),
      description,
      url,
      publishedAt,
      sourceId: source.id,
      sourceName: source.name,
      publisherName,
      sourceKind: source.kind,
      imageUrl: extractMediaImage(block),
    });
  }

  return results;
}

export function buildFeedCandidatesForSource(source: NewsSource): FeedCandidate[] {
  const url = normalizeSourceUrl(source.url);
  const domain = extractDomain(url);
  const lowerUrl = url.toLowerCase();

  if (
    lowerUrl.endsWith('.xml') ||
    lowerUrl.includes('/rss') ||
    lowerUrl.includes('/feed')
  ) {
    return [{ url, method: 'direct_rss', label: `Direct RSS (${domain})` }];
  }

  if (domain.includes('ajnet.me') || domain.includes('aljazeera.net')) {
    return [
      {
        url: ALJAZEERA_OFFICIAL_RSS,
        method: 'direct_rss',
        label: 'Direct Al Jazeera Arabic RSS',
      },
      {
        url: 'https://news.google.com/rss/search?q=site:aljazeera.net+OR+site:ajnet.me+when:2d&hl=ar&gl=EG&ceid=EG:ar',
        method: 'news_index_rss',
        label: 'Al Jazeera Live News Index',
      },
    ];
  }

  if (domain.includes('reuters.com')) {
    const isArabic = lowerUrl.includes('/ar');
    return [
      {
        url: isArabic
          ? 'https://news.google.com/rss/search?q=site:reuters.com/ar+when:4d&hl=ar&gl=EG&ceid=EG:ar'
          : 'https://news.google.com/rss/search?q=site:reuters.com+Middle+East+when:3d&hl=en&gl=US&ceid=US:en',
        method: 'news_index_rss',
        label: isArabic ? 'Reuters Arabic Live Index' : 'Reuters Middle East Live Index',
      },
    ];
  }

  if (domain.includes('cabinet.gov.eg')) {
    return [
      {
        url: 'https://news.google.com/rss/search?q=site:cabinet.gov.eg&hl=ar&gl=EG&ceid=EG:ar',
        method: 'news_index_rss',
        label: 'cabinet.gov.eg Live Index',
      },
      {
        url: 'https://news.google.com/rss/search?q=%22%D9%85%D8%AC%D9%84%D8%B3+%D8%A7%D9%84%D9%88%D8%B2%D8%B1%D8%A7%D8%A1+%D8%A7%D9%84%D9%85%D8%B5%D8%B1%D9%8A%22+when:4d&hl=ar&gl=EG&ceid=EG:ar',
        method: 'official_search_index',
        label: 'Egyptian Cabinet Official Briefings Index',
      },
    ];
  }

  if (domain.includes('facebook.com') || domain.includes('fb.com')) {
    const isEgyptCabinetFb =
      source.url.includes('1CNmqPs7cT') ||
      source.name.toLowerCase().includes('egypt') ||
      source.name.toLowerCase().includes('cabinet') ||
      source.nameAr.includes('مجلس الوزراء');

    const query = isEgyptCabinetFb
      ? '"رئاسة مجلس الوزراء المصري" when:4d'
      : `"${source.name}" ${source.country || ''} when:5d`.trim();

    return [
      {
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ar&gl=EG&ceid=EG:ar`,
        method: 'official_search_index',
        label: 'Indexed Official Announcements (Facebook login-walled)',
      },
    ];
  }

  return [
    {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} when:5d`)}&hl=ar&gl=EG&ceid=EG:ar`,
      method: 'news_index_rss',
      label: `Live Site Index (${domain})`,
    },
    {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain}`)}&hl=en&gl=US&ceid=US:en`,
      method: 'news_index_rss',
      label: `Live Global Index (${domain})`,
    },
  ];
}

async function fetchXmlSafely(url: string): Promise<string | null> {
  if (!isSafeHttpUrl(url)) return null;
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    if (res.url && !isSafeHttpUrl(res.url)) return null;
    const text = await res.text();
    return text.slice(0, 600_000);
  } catch {
    return null;
  }
}

export async function fetchLiveItemsFromSources(sources: NewsSource[]): Promise<{
  items: ScrapedFeedItem[];
  reports: SourceFetchReport[];
}> {
  const enabled = sources
    .filter((s) => s && s.enabled && isSafeHttpUrl(normalizeSourceUrl(s.url)))
    .slice(0, 12);

  const scrapedAt = new Date().toISOString();

  const perSourceResults = await Promise.all(
    enabled.map(async (source) => {
      const candidates = buildFeedCandidatesForSource(source);
      let synthesisItems: ScrapedFeedItem[] = [];
      let chosenReport: SourceFetchReport = {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        method: 'failed',
        itemsFetched: 0,
        note: 'No live items returned from feed',
        scrapedAt,
        items: [],
      };

      for (const candidate of candidates) {
        const xml = await fetchXmlSafely(candidate.url);
        if (!xml) continue;
        const parsed = parseRssXml(xml, source);
        if (parsed.length > 0) {
          parsed.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
          synthesisItems = parsed.slice(0, 8);
          chosenReport = {
            sourceId: source.id,
            sourceName: source.name,
            sourceUrl: source.url,
            method: candidate.method,
            itemsFetched: parsed.length,
            note: `${candidate.label} · ${parsed.length} live items`,
            scrapedAt,
            items: parsed.slice(0, 15),
          };
          break;
        }
      }

      return { items: synthesisItems, report: chosenReport };
    })
  );

  const allItems: ScrapedFeedItem[] = [];
  const reports: SourceFetchReport[] = [];
  const seenTitles = new Set<string>();
  const perSourceBuckets: ScrapedFeedItem[][] = [];

  for (const res of perSourceResults) {
    reports.push(res.report);
    const bucket: ScrapedFeedItem[] = [];
    for (const item of res.items) {
      const titleKey = item.title.toLowerCase().slice(0, 70);
      if (seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);
      bucket.push(item);
    }
    if (bucket.length > 0) {
      perSourceBuckets.push(bucket);
    }
  }

  const maxDepth = Math.max(0, ...perSourceBuckets.map((b) => b.length));
  for (let depth = 0; depth < maxDepth && allItems.length < 28; depth++) {
    for (const bucket of perSourceBuckets) {
      if (bucket[depth] && allItems.length < 28) {
        allItems.push(bucket[depth]);
      }
    }
  }

  return {
    items: allItems,
    reports,
  };
}
