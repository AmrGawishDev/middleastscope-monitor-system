import { extractDomain, isSafeHttpUrl, normalizeSourceUrl } from './news-engine';
import { filterRelevantScrapedItems } from './news-filter';
import type {
  NewsSource,
  ScrapedFeedItem,
  SourceFetchReport,
  SourceScrapeAttempt,
} from './types';

export type RawFetchedItem = ScrapedFeedItem;

export interface FeedCandidate {
  url: string;
  method: 'direct_rss' | 'news_index_rss' | 'official_search_index' | 'html_extracted';
  label: string;
}

const ALJAZEERA_OFFICIAL_RSS =
  'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9';

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; MiddleEastScopeBot/1.0; +https://middleeastscope.local)',
  Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8',
};

const PER_REQUEST_TIMEOUT_MS = 8500;
const SOURCE_SCRAPE_CONCURRENCY = 6;
const GOOGLE_NEWS_MAX_CONCURRENT = 3;
const GOOGLE_NEWS_BASE_SPACING_MS = 180;
const GOOGLE_NEWS_MAX_SPACING_MS = 900;
const TRANSIENT_CACHE_TTL_MS = 30 * 60_000;

interface CachedSourceFetch {
  parsed: ScrapedFeedItem[];
  method: SourceFetchReport['method'];
  label: string;
  cachedAtMs: number;
}

const recentSourceSuccessCache = new Map<string, CachedSourceFetch>();

// Shared host pacer for news.google.com so 50+ source sweeps do not burst-trigger HTTP 429/503
class HostRequestPacer {
  private active = 0;
  private nextAllowedAt = 0;
  private spacingMs = GOOGLE_NEWS_BASE_SPACING_MS;
  private waiters: Array<() => void> = [];

  private sleep(ms: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, ms));
  }

  noteThrottle() {
    this.spacingMs = Math.min(GOOGLE_NEWS_MAX_SPACING_MS, Math.round(this.spacingMs * 1.6) + 120);
    this.nextAllowedAt = Math.max(this.nextAllowedAt, Date.now() + this.spacingMs);
  }

  noteSuccess() {
    if (this.spacingMs > GOOGLE_NEWS_BASE_SPACING_MS) {
      this.spacingMs = Math.max(GOOGLE_NEWS_BASE_SPACING_MS, this.spacingMs - 35);
    }
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= GOOGLE_NEWS_MAX_CONCURRENT) {
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
    this.active++;
    try {
      const now = Date.now();
      const waitMs = Math.max(0, this.nextAllowedAt - now);
      this.nextAllowedAt = Math.max(now, this.nextAllowedAt) + this.spacingMs;
      if (waitMs > 0) {
        await this.sleep(waitMs);
      }
      return await task();
    } finally {
      this.active--;
      const next = this.waiters.shift();
      if (next) next();
    }
  }
}

const googleNewsPacer = new HostRequestPacer();

function isGoogleNewsUrl(url: string): boolean {
  return url.startsWith('https://news.google.com/');
}

const ENGLISH_PRIMARY_DOMAINS = new Set([
  'timesofisrael.com',
  'haaretz.com',
  'arabnews.com',
  'thenationalnews.com',
  'middleeasteye.net',
  'reuters.com',
  'jpost.com',
  'al-monitor.com',
  'bloomberg.com',
  'ft.com',
  'apnews.com',
  'bbc.com',
  'bbc.co.uk',
  'france24.com',
  'dw.com',
  'unescwa.org',
  'oic-oci.org',
]);

function prefersEnglishIndex(source: NewsSource, domain: string, url: string): boolean {
  const lowerUrl = url.toLowerCase();
  if (
    domain.startsWith('en.') ||
    lowerUrl.includes('/en/') ||
    lowerUrl.endsWith('/en') ||
    lowerUrl.includes('/english')
  ) {
    return true;
  }
  if (ENGLISH_PRIMARY_DOMAINS.has(domain)) {
    return true;
  }
  // If Arabic script is present in name, prefer Arabic first
  if (/[\u0600-\u06FF]/.test(source.name)) {
    return false;
  }
  return false;
}

const KNOWN_OFFICIAL_FALLBACK_QUERIES: Record<string, { ar: string; en: string }> = {
  'arabsleague.org': {
    ar: '"جامعة الدول العربية" when:7d',
    en: '"Arab League" when:7d',
  },
  'leagueofarabstates.net': {
    ar: '"جامعة الدول العربية" when:7d',
    en: '"Arab League" when:7d',
  },
  'gcc-sg.org': {
    ar: '"مجلس التعاون الخليجي" OR "مجلس التعاون لدول الخليج" when:7d',
    en: '"Gulf Cooperation Council" OR "GCC" when:7d',
  },
  'oic-oci.org': {
    ar: '"منظمة التعاون الإسلامي" when:7d',
    en: '"Organisation of Islamic Cooperation" OR "OIC" Middle East when:7d',
  },
  'unescwa.org': {
    ar: '"الإسكوا" الأمم المتحدة when:14d',
    en: '"ESCWA" OR "UNESCWA" when:14d',
  },
  'parliament.eg': {
    ar: '"مجلس النواب المصري" when:7d',
    en: '"Egypt parliament" OR "Egyptian parliament" when:7d',
  },
  'senate.eg': {
    ar: '"مجلس الشيوخ المصري" when:14d',
    en: '"Egyptian Senate" OR "Egypt Senate" when:14d',
  },
  'mod.gov.eg': {
    ar: '"وزارة الدفاع المصرية" OR "القوات المسلحة المصرية" when:7d',
    en: '"Egyptian Armed Forces" OR "Egypt Defense Ministry" when:7d',
  },
  'mod.gov.sa': {
    ar: '"وزارة الدفاع السعودية" when:7d',
    en: '"Saudi Defense Ministry" OR "Saudi Ministry of Defense" when:7d',
  },
  'mod.gov.ae': {
    ar: '"وزارة الدفاع الإماراتية" OR "وزارة الدفاع" الإمارات when:14d',
    en: '"UAE Ministry of Defence" OR "UAE Defense Ministry" when:14d',
  },
  'mod.gov.sy': {
    ar: '"وزارة الدفاع السورية" when:7d',
    en: '"Syrian Defense Ministry" OR "Syria Defense Ministry" when:7d',
  },
  'mofaex.gov.sy': {
    ar: '"وزارة الخارجية السورية" when:7d',
    en: '"Syrian Foreign Ministry" OR "Syria Foreign Ministry" when:7d',
  },
  'mod.gov.lb': {
    ar: '"وزارة الدفاع اللبنانية" OR "الجيش اللبناني" when:7d',
    en: '"Lebanese Defense Ministry" OR "Lebanese Army" when:7d',
  },
  'lebarmy.gov.lb': {
    ar: '"الجيش اللبناني" when:7d',
    en: '"Lebanese Army" OR "Lebanese Armed Forces" when:7d',
  },
  'presidency.gov.lb': {
    ar: '"رئاسة الجمهورية اللبنانية" when:7d',
    en: '"Lebanon Presidency" OR "Lebanese President" when:7d',
  },
  'pcm.gov.lb': {
    ar: '"رئاسة مجلس الوزراء" لبنان when:7d',
    en: '"Lebanese Prime Minister" OR "Lebanon cabinet" when:7d',
  },
  'lp.gov.lb': {
    ar: '"مجلس النواب اللبناني" when:7d',
    en: '"Lebanese Parliament" OR "Lebanon Parliament" when:7d',
  },
  'finance.gov.lb': {
    ar: '"وزارة المالية اللبنانية" when:14d',
    en: '"Lebanon Finance Ministry" when:14d',
  },
  'rhc.jo': {
    ar: '"الديوان الملكي الهاشمي" when:7d',
    en: '"Royal Hashemite Court" Jordan when:7d',
  },
  'kingabdullah.jo': {
    ar: '"الملك عبد الله الثاني" الأردن when:7d',
    en: '"King Abdullah II" Jordan when:7d',
  },
  'presidency.iq': {
    ar: '"رئاسة الجمهورية العراقية" OR "رئيس الجمهورية" العراق when:7d',
    en: '"Iraq Presidency" OR "Iraqi President" when:7d',
  },
  'fm.gov.om': {
    ar: '"وزارة الخارجية العمانية" when:14d',
    en: '"Oman Foreign Ministry" when:14d',
  },
  'mofa-ye.org': {
    ar: '"وزارة الخارجية اليمنية" when:14d',
    en: '"Yemen Foreign Ministry" when:14d',
  },
  'sheikhmohammed.ae': {
    ar: '"محمد بن راشد" الإمارات when:7d',
    en: '"Sheikh Mohammed bin Rashid" UAE when:7d',
  },
  'spa.gov.sa': {
    ar: '"واس" OR "ولي العهد السعودي" OR "مجلس الوزراء السعودي" when:7d',
    en: '"Saudi Press Agency" OR "Saudi Crown Prince" when:7d',
  },
  'presidency.eg': {
    ar: '"رئاسة الجمهورية" مصر OR "السيسي" when:7d',
    en: '"Egypt Presidency" OR "President El-Sisi" when:7d',
  },
  'nna-leb.gov.lb': {
    ar: '"الوكالة الوطنية للإعلام" لبنان when:7d',
    en: '"National News Agency" Lebanon when:7d',
  },
  'mfa.gov.eg': {
    ar: '"وزارة الخارجية المصرية" when:7d',
    en: '"Egypt Foreign Ministry" OR "Egyptian Foreign Ministry" when:7d',
  },
  'mofa.gov.ae': {
    ar: '"وزارة الخارجية الإماراتية" when:7d',
    en: '"UAE Foreign Ministry" OR "UAE Ministry of Foreign Affairs" when:7d',
  },
};

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function buildCleanSearchTerm(source: NewsSource): {
  coreName: string;
  isArabic: boolean;
  query: string;
  broadQuery: string;
} {
  const rawName = (source.name || source.nameAr || '').trim();
  const isArabic = hasArabicChars(rawName);
  // Strip verbose Arabic titles/office descriptions that cause 0-hit exact-phrase matches
  const stripped = isArabic
    ? rawName
        .replace(
          /\s+(نائب رئيس دولة|رئيس دولة|وزير الخارجية|ورئيس مجلس الوزراء|الموقع الرسمي للشيخ|الموقع الرسمي لـ?)\b.*$/u,
          ''
        )
        .replace(/^(الموقع الرسمي لـ?|الموقع الرسمي لل)\s*/u, '')
        .trim()
    : rawName
        .replace(/\b(official website|official page|portal)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

  const words = (stripped || rawName).split(/\s+/).filter(Boolean);
  const coreName = words.slice(0, isArabic ? 4 : 5).join(' ');

  // Never mix Arabic names with English country strings like "UAE" or "Saudi Arabia"
  const countryTerm =
    !isArabic && source.country && !coreName.toLowerCase().includes(source.country.toLowerCase())
      ? source.country
      : '';

  const query = countryTerm ? `"${coreName}" ${countryTerm} when:7d` : `"${coreName}" when:7d`;
  const broadQuery = countryTerm ? `${coreName} ${countryTerm} when:14d` : `${coreName} when:14d`;
  return { coreName, isArabic, query, broadQuery };
}

function isOfficialInstitutionDomain(domain: string, source: NewsSource): boolean {
  if (source.kind === 'government') return true;
  if (domain in KNOWN_OFFICIAL_FALLBACK_QUERIES) return true;
  return (
    /(^|\.)(gov|gouv)\./i.test(domain) ||
    domain.endsWith('.gov') ||
    /(^|\.)(presidency|president|parliament|senate|mofa|mofaex|mfa|mod|cabinet|fm|rhc|kingabdullah|sheikhmohammed|lebarmy|pcm|lp|finance)\./i.test(
      domain
    ) ||
    /(arabsleague|leagueofarabstates|gcc-sg|oic-oci|unescwa)/i.test(domain)
  );
}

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

/**
 * Discovers alternate RSS/Atom feed links declared inside an HTML document's <head>.
 */
export function discoverRssLinksFromHtml(html: string, baseUrl: string): string[] {
  if (!html || typeof html !== 'string') return [];
  const links: string[] = [];
  const seen = new Set<string>();
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];

  for (const tag of linkTags) {
    if (!/rel=["'][^"']*alternate[^"']*["']/i.test(tag)) continue;
    if (!/type=["'][^"']*(rss|atom|xml)[^"']*["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    try {
      const resolved = new URL(decodeHtmlEntities(hrefMatch[1].trim()), baseUrl).toString();
      if (isSafeHttpUrl(resolved) && !seen.has(resolved.toLowerCase())) {
        seen.add(resolved.toLowerCase());
        links.push(resolved);
      }
    } catch {
      // Skip malformed href
    }
  }
  return links.slice(0, 2);
}

export function parseTelegramChannelHtml(
  html: string,
  source: NewsSource,
  channelUrl: string
): ScrapedFeedItem[] {
  if (!html || typeof html !== 'string') return [];
  const results: ScrapedFeedItem[] = [];
  const seen = new Set<string>();

  const postBlocks =
    html.match(/<div class="tgme_widget_message_wrap[\s\S]*?(?=<div class="tgme_widget_message_wrap|$)/gi) || [];

  for (let idx = 0; idx < postBlocks.length; idx++) {
    const block = postBlocks[idx];
    const textMatch = block.match(
      /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i
    );
    if (!textMatch) continue;
    const fullText = stripHtmlTags(textMatch[1]);
    if (fullText.length < 16) continue;

    const linkMatch = block.match(/href="(https:\/\/t\.me\/[^"/?]+\/\d+)"/i);
    const url = linkMatch && isSafeHttpUrl(linkMatch[1]) ? linkMatch[1] : channelUrl;

    const timeMatch = block.match(/<time[^>]+datetime="([^"]+)"/i);
    const parsedMs = timeMatch ? Date.parse(timeMatch[1]) : NaN;
    const publishedAt = Number.isFinite(parsedMs)
      ? new Date(parsedMs).toISOString()
      : new Date().toISOString();

    const firstLine = fullText.split(/[\n.!؟]/)[0]?.trim() || fullText;
    const title = (firstLine.length >= 16 ? firstLine : fullText).slice(0, 220);
    const key = `${url}|${title.toLowerCase().slice(0, 60)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    results.push({
      id: `tg-${source.id}-${idx}-${Math.abs(parsedMs || idx)}`,
      title,
      description: fullText.slice(0, 420),
      url,
      publishedAt,
      sourceId: source.id,
      sourceName: source.name,
      publisherName: source.name,
      sourceKind: source.kind,
    });
  }

  return results.reverse().slice(0, 20);
}

/**
 * Fallback headline extractor for arbitrary news websites when RSS feeds are unavailable.
 */
export function parseHtmlHeadlines(
  html: string,
  source: NewsSource,
  baseUrl: string
): ScrapedFeedItem[] {
  if (!html || typeof html !== 'string') return [];
  const nowIso = new Date().toISOString();
  const baseDomain = extractDomain(baseUrl);
  const results: ScrapedFeedItem[] = [];
  const seen = new Set<string>();

  const anchorMatches =
    html.match(/<a\b[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi) || [];

  for (let idx = 0; idx < anchorMatches.length && results.length < 20; idx++) {
    const raw = anchorMatches[idx];
    const hrefMatch = raw.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) continue;

    const inner = raw.replace(/^<a\b[^>]*>/i, '').replace(/<\/a>$/i, '');
    const title = stripHtmlTags(inner);
    if (title.length < 16 || title.length > 220) continue;
    if (/^(sign in|log in|subscribe|read more|privacy policy|terms of service|contact us|تسجيل الدخول|اشترك الآن)/i.test(title)) {
      continue;
    }

    let resolvedUrl = '';
    try {
      resolvedUrl = new URL(decodeHtmlEntities(hrefMatch[1].trim()), baseUrl).toString();
    } catch {
      continue;
    }
    if (!isSafeHttpUrl(resolvedUrl)) continue;
    if (baseDomain && !extractDomain(resolvedUrl).includes(baseDomain)) continue;

    const dedupeKey = `${resolvedUrl.toLowerCase()}|${title.toLowerCase().slice(0, 60)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      id: `html-${source.id}-${idx}`,
      title,
      description: title,
      url: resolvedUrl,
      publishedAt: nowIso,
      sourceId: source.id,
      sourceName: source.name,
      publisherName: source.name,
      sourceKind: source.kind,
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
    return [
      { url, method: 'direct_rss', label: `Direct RSS (${domain})` },
      ...(domain
        ? [
            {
              url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} when:5d`)}&hl=en&gl=US&ceid=US:en`,
              method: 'news_index_rss' as const,
              label: `Fallback Site Index (${domain})`,
            },
          ]
        : []),
    ];
  }

  // Public Telegram channels (e.g. https://t.me/channelname or https://t.me/s/channelname)
  if (domain === 't.me' || domain === 'telegram.me') {
    let channelHandle = '';
    try {
      const segments = new URL(url).pathname.split('/').filter(Boolean);
      channelHandle = segments[0] === 's' ? segments[1] || '' : segments[0] || '';
    } catch {
      channelHandle = '';
    }
    if (channelHandle && !channelHandle.startsWith('+')) {
      return [
        {
          url: `https://t.me/s/${encodeURIComponent(channelHandle)}`,
          method: 'html_extracted',
          label: `Public Telegram Channel (@${channelHandle})`,
        },
        {
          url: `https://news.google.com/rss/search?q=${encodeURIComponent(`${source.name} ${source.country || ''} when:7d`.trim())}&hl=ar&gl=EG&ceid=EG:ar`,
          method: 'official_search_index',
          label: `Telegram Fallback News Index (${source.name})`,
        },
      ];
    }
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
      {
        url: 'https://news.google.com/rss/search?q=site:reuters.com+(Middle+East+OR+Egypt+OR+OPEC+OR+Iran+OR+Gaza)+when:5d&hl=en&gl=US&ceid=US:en',
        method: 'news_index_rss',
        label: 'Reuters MENA Fallback Index',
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

  // Login-walled social platforms (Facebook, X/Twitter, Instagram, LinkedIn)
  if (
    domain.includes('facebook.com') ||
    domain.includes('fb.com') ||
    domain === 'x.com' ||
    domain.includes('twitter.com') ||
    domain.includes('instagram.com') ||
    domain.includes('linkedin.com')
  ) {
    const lowerName = source.name.toLowerCase();
    const isEgyptCabinetFb =
      source.url.includes('1CNmqPs7cT') ||
      source.nameAr.includes('مجلس الوزراء') ||
      (lowerName.includes('cabinet') &&
        (lowerName.includes('egypt') || (source.country || '').toLowerCase().includes('egypt')));

    if (isEgyptCabinetFb) {
      const exactQuery = '"رئاسة مجلس الوزراء المصري" when:4d';
      const broadQuery = 'Egyptian Cabinet Egypt when:14d';
      return [
        {
          url: `https://news.google.com/rss/search?q=${encodeURIComponent(exactQuery)}&hl=ar&gl=EG&ceid=EG:ar`,
          method: 'official_search_index',
          label: `Indexed Official Announcements (${domain} login-walled)`,
        },
        {
          url: `https://news.google.com/rss/search?q=${encodeURIComponent(broadQuery)}&hl=en&gl=US&ceid=US:en`,
          method: 'official_search_index',
          label: `Global Official Announcements Index (${domain})`,
        },
        {
          url: `https://news.google.com/rss/search?q=${encodeURIComponent('"مجلس الوزراء المصري" when:7d')}&hl=ar&gl=EG&ceid=EG:ar`,
          method: 'official_search_index',
          label: `Broad News Mentions Index (${source.name})`,
        },
      ];
    }

    const search = buildCleanSearchTerm(source);
    const primaryLocale = search.isArabic ? 'hl=ar&gl=EG&ceid=EG:ar' : 'hl=en&gl=US&ceid=US:en';
    const secondaryLocale = search.isArabic ? 'hl=en&gl=US&ceid=US:en' : 'hl=ar&gl=EG&ceid=EG:ar';

    return [
      {
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(search.query)}&${primaryLocale}`,
        method: 'official_search_index',
        label: `Indexed Official Announcements (${domain} login-walled)`,
      },
      {
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(search.broadQuery)}&${primaryLocale}`,
        method: 'official_search_index',
        label: `Broad Official Mentions Index (${search.coreName})`,
      },
      {
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(search.broadQuery)}&${secondaryLocale}`,
        method: 'official_search_index',
        label: `Cross-Language Mentions Index (${search.coreName})`,
      },
    ];
  }

  // Preserve meaningful language/section/ministry subpaths (up to 70 chars, e.g. bbc.com/arabic or gov.il/en/departments/ministry_of_foreign_affairs)
  let siteTarget = domain;
  let isDeepPortalSubpath = false;
  try {
    const pathname = new URL(url).pathname.replace(/\/+$/, '');
    if (pathname && pathname.length > 1 && pathname.length <= 70 && !pathname.includes('.')) {
      siteTarget = `${domain}${pathname}`;
      const depth = pathname.split('/').filter(Boolean).length;
      isDeepPortalSubpath =
        depth >= 2 && (domain === 'gov.il' || /(^|\.)gov\./i.test(domain) || domain.endsWith('.gov'));
    }
  } catch {
    siteTarget = domain;
  }

  const candidates: FeedCandidate[] = [];
  const knownOfficial = KNOWN_OFFICIAL_FALLBACK_QUERIES[domain];

  const preferEn = prefersEnglishIndex(source, domain, url);
  const preferHe = domain.endsWith('.co.il');

  // For known blocked government/regional portals, query Official Briefings FIRST to avoid 3 wasted bot-blocked requests
  if (knownOfficial) {
    const officialEn: FeedCandidate = {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(knownOfficial.en)}&hl=en&gl=US&ceid=US:en`,
      method: 'official_search_index',
      label: `Official Institution Briefings EN (${source.name})`,
    };
    const officialAr: FeedCandidate = {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(knownOfficial.ar)}&hl=ar&gl=EG&ceid=EG:ar`,
      method: 'official_search_index',
      label: `Official Institution Briefings AR (${source.name})`,
    };
    candidates.push(...(preferEn ? [officialEn, officialAr] : [officialAr, officialEn]));
  }

  if (siteTarget !== domain) {
    const sectionEn: FeedCandidate = {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${siteTarget} when:7d`)}&hl=en&gl=US&ceid=US:en`,
      method: 'news_index_rss',
      label: `Live Section Index EN (${siteTarget})`,
    };
    const sectionAr: FeedCandidate = {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${siteTarget} when:7d`)}&hl=ar&gl=EG&ceid=EG:ar`,
      method: 'news_index_rss',
      label: `Live Section Index AR (${siteTarget})`,
    };
    candidates.push(...(preferEn ? [sectionEn, sectionAr] : [sectionAr, sectionEn]));
  }

  // Avoid dumping noisy generic gov.il pages when the source targets a specific ministry department subpath
  if (!isDeepPortalSubpath) {
    const siteEn: FeedCandidate = {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} when:7d`)}&hl=en&gl=US&ceid=US:en`,
      method: 'news_index_rss',
      label: `Live Site Index EN (${domain})`,
    };
    const siteAr: FeedCandidate = {
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} when:7d`)}&hl=ar&gl=EG&ceid=EG:ar`,
      method: 'news_index_rss',
      label: `Live Site Index AR (${domain})`,
    };

    if (preferHe) {
      candidates.push(
        {
          url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} when:7d`)}&hl=he&gl=IL&ceid=IL:he`,
          method: 'news_index_rss',
          label: `Live Site Index HE (${domain})`,
        },
        siteEn,
        siteAr
      );
    } else if (preferEn) {
      candidates.push(siteEn, siteAr);
    } else {
      candidates.push(siteAr, siteEn);
    }
  }

  // For deep ministry subpaths, prefer official briefings search over generic root portal noise
  if (isDeepPortalSubpath) {
    const search = buildCleanSearchTerm(source);
    candidates.push({
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(search.query)}&hl=en&gl=US&ceid=US:en`,
      method: 'official_search_index',
      label: `Official Ministry Briefings Index (${search.coreName})`,
    });
  }

  candidates.push({
    url,
    method: 'html_extracted',
    label: `Direct Page & RSS Discovery (${domain})`,
  });

  if (!knownOfficial && isOfficialInstitutionDomain(domain, source) && !isDeepPortalSubpath) {
    const search = buildCleanSearchTerm(source);
    const locale = search.isArabic ? 'hl=ar&gl=EG&ceid=EG:ar' : 'hl=en&gl=US&ceid=US:en';
    candidates.push({
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(search.query)}&${locale}`,
      method: 'official_search_index',
      label: `Official Institution Briefings (${search.coreName})`,
    });
  }

  return candidates;
}

interface FetchDiagnosticResult {
  ok: boolean;
  text?: string;
  status?: number;
  finalUrl?: string;
  error?: string;
}

async function performSingleFetch(
  url: string,
  fetchImpl: typeof fetch
): Promise<FetchDiagnosticResult> {
  try {
    const res = await fetchImpl(url, {
      headers: FETCH_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(PER_REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`,
      };
    }
    if (res.url && !isSafeHttpUrl(res.url)) {
      return { ok: false, error: 'Blocked redirect to private or unsafe host' };
    }
    const text = (await res.text()).slice(0, 650_000);
    return {
      ok: true,
      text,
      status: res.status,
      finalUrl: res.url || url,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      return { ok: false, error: `Timed out after ${PER_REQUEST_TIMEOUT_MS / 1000}s` };
    }
    const msg = err instanceof Error ? err.message : 'Network error';
    return { ok: false, error: msg.slice(0, 140) };
  }
}

async function fetchTextWithDiagnostics(
  url: string,
  fetchImpl: typeof fetch = fetch
): Promise<FetchDiagnosticResult> {
  if (!isSafeHttpUrl(url)) {
    return { ok: false, error: 'Blocked unsafe or non-public URL' };
  }

  const useLivePacing = fetchImpl === fetch && isGoogleNewsUrl(url);
  if (!useLivePacing) {
    return performSingleFetch(url, fetchImpl);
  }

  const first = await googleNewsPacer.run(() => performSingleFetch(url, fetchImpl));
  if (first.ok) {
    googleNewsPacer.noteSuccess();
    return first;
  }

  const isTransientThrottle =
    first.status === 429 ||
    first.status === 503 ||
    Boolean(first.error?.startsWith('Timed out'));

  if (!isTransientThrottle) {
    return first;
  }

  googleNewsPacer.noteThrottle();
  await new Promise<void>((resolve) => setTimeout(resolve, 850));

  const retry = await googleNewsPacer.run(() => performSingleFetch(url, fetchImpl));
  if (retry.ok) {
    googleNewsPacer.noteSuccess();
  } else if (retry.status === 429 || retry.status === 503) {
    googleNewsPacer.noteThrottle();
  }
  return retry;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (nextIdx < items.length) {
      const current = nextIdx++;
      results[current] = await worker(items[current]);
    }
  }

  const poolSize = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: poolSize }, () => runWorker()));
  return results;
}

async function scrapeSingleSource(
  source: NewsSource,
  scrapedAt: string,
  fetchImpl: typeof fetch
): Promise<{
  relevantItems: ScrapedFeedItem[];
  report: SourceFetchReport;
}> {
  if (!source.enabled) {
    return {
      relevantItems: [],
      report: {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        method: 'skipped',
        itemsFetched: 0,
        relevantCount: 0,
        excludedCount: 0,
        note: 'Paused by manager (skipped during sweep)',
        scrapedAt,
        items: [],
      },
    };
  }

  const normalizedUrl = normalizeSourceUrl(source.url);
  if (!isSafeHttpUrl(normalizedUrl)) {
    return {
      relevantItems: [],
      report: {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        method: 'failed',
        itemsFetched: 0,
        relevantCount: 0,
        excludedCount: 0,
        error: 'Invalid or unsafe source URL (must be a public http/https address).',
        note: 'Failed: Invalid or unsafe source URL',
        scrapedAt,
        items: [],
      },
    };
  }

  const candidates = buildFeedCandidatesForSource(source);
  const attempts: SourceScrapeAttempt[] = [];
  let bestResult: {
    parsed: ScrapedFeedItem[];
    method: SourceFetchReport['method'];
    label: string;
  } | null = null;

  for (const candidate of candidates) {
    const fetched = await fetchTextWithDiagnostics(candidate.url, fetchImpl);
    if (!fetched.ok || !fetched.text) {
      attempts.push({
        label: candidate.label,
        url: candidate.url,
        ok: false,
        status: fetched.status,
        itemsFound: 0,
        error: fetched.error || 'Empty response',
      });
      continue;
    }

    let parsed: ScrapedFeedItem[] = [];
    let resolvedMethod: SourceFetchReport['method'] = candidate.method;
    let resolvedLabel = candidate.label;

    if (candidate.method === 'html_extracted') {
      if (candidate.url.startsWith('https://t.me/s/')) {
        parsed = parseTelegramChannelHtml(fetched.text, source, source.url);
      } else {
        // First check if the direct URL itself returned RSS/XML
        parsed = parseRssXml(fetched.text, source);
        if (parsed.length > 0) {
          resolvedMethod = 'direct_rss';
        } else {
          // Discover <link rel="alternate" type="application/rss+xml"> feeds
          const rssLinks = discoverRssLinksFromHtml(
            fetched.text,
            fetched.finalUrl || candidate.url
          );
          for (const rssLink of rssLinks) {
            const rssFetched = await fetchTextWithDiagnostics(rssLink, fetchImpl);
            if (rssFetched.ok && rssFetched.text) {
              const rssParsed = parseRssXml(rssFetched.text, source);
              if (rssParsed.length > 0) {
                parsed = rssParsed;
                resolvedMethod = 'direct_rss';
                resolvedLabel = `Auto-discovered RSS (${extractDomain(rssLink)})`;
                break;
              }
            }
          }
          // Final fallback: extract real article headlines from HTML
          if (parsed.length === 0) {
            parsed = parseHtmlHeadlines(fetched.text, source, fetched.finalUrl || candidate.url);
          }
        }
      }
    } else {
      parsed = parseRssXml(fetched.text, source);
    }

    attempts.push({
      label: resolvedLabel,
      url: candidate.url,
      ok: parsed.length > 0,
      status: fetched.status,
      itemsFound: parsed.length,
      ...(parsed.length === 0 ? { error: 'Feed returned 0 parseable news items' } : {}),
    });

    if (parsed.length > 0 && (!bestResult || parsed.length > bestResult.parsed.length)) {
      bestResult = {
        parsed,
        method: resolvedMethod,
        label: resolvedLabel,
      };
    }

    // Stop early once we have a strong feed (>= 8 items); otherwise check next candidate (e.g. EN index for English outlets)
    if (bestResult && bestResult.parsed.length >= 8) {
      break;
    }
  }

  if (bestResult) {
    if (fetchImpl === fetch) {
      recentSourceSuccessCache.set(source.id, {
        parsed: bestResult.parsed,
        method: bestResult.method,
        label: bestResult.label,
        cachedAtMs: Date.now(),
      });
    }
    const parsed = bestResult.parsed;
    parsed.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    const { relevant, excluded } = filterRelevantScrapedItems(parsed);

    // Keep relevant items prioritized in report.items, plus excluded items so user can inspect filter transparency
    const displayItems = [...relevant.slice(0, 18), ...excluded.slice(0, 7)];

    return {
      relevantItems: relevant.slice(0, 10),
      report: {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        method: bestResult.method,
        itemsFetched: parsed.length,
        relevantCount: relevant.length,
        excludedCount: excluded.length,
        attempts,
        note: `${bestResult.label} · ${parsed.length} scraped (${relevant.length} relevant, ${excluded.length} excluded)`,
        scrapedAt,
        items: displayItems,
      },
    };
  }

  // If all live attempts failed solely due to transient rate-limiting/timeouts, reuse a fresh (<30m) cached fetch
  const hadTransientThrottle = attempts.some(
    (a) =>
      a.status === 429 ||
      a.status === 503 ||
      Boolean(a.error?.startsWith('Timed out'))
  );
  if (fetchImpl === fetch && hadTransientThrottle) {
    const cached = recentSourceSuccessCache.get(source.id);
    if (cached && Date.now() - cached.cachedAtMs <= TRANSIENT_CACHE_TTL_MS) {
      const parsed = [...cached.parsed];
      parsed.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
      const { relevant, excluded } = filterRelevantScrapedItems(parsed);
      const displayItems = [...relevant.slice(0, 18), ...excluded.slice(0, 7)];
      return {
        relevantItems: relevant.slice(0, 10),
        report: {
          sourceId: source.id,
          sourceName: source.name,
          sourceUrl: source.url,
          method: cached.method,
          itemsFetched: parsed.length,
          relevantCount: relevant.length,
          excludedCount: excluded.length,
          attempts,
          note: `${cached.label} (recent cache fallback during temporary upstream rate-limit) · ${parsed.length} items (${relevant.length} relevant)`,
          scrapedAt,
          items: displayItems,
        },
      };
    }
  }

  const errorSummary =
    attempts
      .map((a) => `${a.label}: ${a.error || '0 items'}`)
      .join(' | ')
      .slice(0, 280) || 'No feed candidates returned live items';

  return {
    relevantItems: [],
    report: {
      sourceId: source.id,
      sourceName: source.name,
      sourceUrl: source.url,
      method: 'failed',
      itemsFetched: 0,
      relevantCount: 0,
      excludedCount: 0,
      error: errorSummary,
      attempts,
      note: `Scrape failed · ${errorSummary}`,
      scrapedAt,
      items: [],
    },
  };
}

export interface FetchSourcesResult {
  items: ScrapedFeedItem[];
  reports: SourceFetchReport[];
  totalRawFetched: number;
  totalRelevant: number;
  totalExcluded: number;
  sourcesAttempted: number;
  sourcesSucceeded: number;
  sourcesFailed: number;
  sourcesSkipped: number;
}

export async function fetchLiveItemsFromSources(
  sources: NewsSource[],
  fetchImpl: typeof fetch = fetch
): Promise<FetchSourcesResult> {
  const validSourceEntries = sources.filter((s): s is NewsSource => Boolean(s && s.id));
  const scrapedAt = new Date().toISOString();

  // Scrape EVERY configured source with bounded concurrency (never silently cap or skip sources)
  const perSourceResults = await mapWithConcurrency(
    validSourceEntries,
    SOURCE_SCRAPE_CONCURRENCY,
    (source) => scrapeSingleSource(source, scrapedAt, fetchImpl)
  );

  const allRelevantItems: ScrapedFeedItem[] = [];
  const reports: SourceFetchReport[] = [];
  const seenTitles = new Set<string>();
  const perSourceBuckets: ScrapedFeedItem[][] = [];

  let totalRawFetched = 0;
  let totalRelevant = 0;
  let totalExcluded = 0;
  let sourcesAttempted = 0;
  let sourcesSucceeded = 0;
  let sourcesFailed = 0;
  let sourcesSkipped = 0;

  for (const res of perSourceResults) {
    reports.push(res.report);
    totalRawFetched += res.report.itemsFetched;
    totalRelevant += res.report.relevantCount ?? 0;
    totalExcluded += res.report.excludedCount ?? 0;

    if (res.report.method === 'skipped') {
      sourcesSkipped++;
    } else {
      sourcesAttempted++;
      if (res.report.method === 'failed') {
        sourcesFailed++;
      } else {
        sourcesSucceeded++;
      }
    }

    const bucket: ScrapedFeedItem[] = [];
    for (const item of res.relevantItems) {
      const titleKey = item.title.toLowerCase().slice(0, 75);
      if (seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);
      bucket.push(item);
    }
    if (bucket.length > 0) {
      perSourceBuckets.push(bucket);
    }
  }

  // Round-robin across all working sources so every added source is fairly represented
  const synthesisPoolCap = Math.min(60, Math.max(32, sourcesAttempted * 4));
  const maxDepth = Math.max(0, ...perSourceBuckets.map((b) => b.length));
  for (let depth = 0; depth < maxDepth && allRelevantItems.length < synthesisPoolCap; depth++) {
    for (const bucket of perSourceBuckets) {
      if (bucket[depth] && allRelevantItems.length < synthesisPoolCap) {
        allRelevantItems.push(bucket[depth]);
      }
    }
  }

  return {
    items: allRelevantItems,
    reports,
    totalRawFetched,
    totalRelevant,
    totalExcluded,
    sourcesAttempted,
    sourcesSucceeded,
    sourcesFailed,
    sourcesSkipped,
  };
}
