import type {
  InstagramFormat,
  InstagramSlide,
  LanguageMode,
  NewsArticle,
  NewsCategory,
  PriorityTier,
  ScheduleCadence,
  ScrapedFeedItem,
  SourceKind,
  SourceReference,
  WorkflowStatus,
} from './types';

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /\.local$/i,
  /\.internal$/i,
];

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || !hostname.includes('.')) {
      return false;
    }
    for (const pattern of PRIVATE_HOST_PATTERNS) {
      if (pattern.test(hostname)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(normalizeSourceUrl(rawUrl));
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function detectSourceKind(rawUrl: string): SourceKind {
  const domain = extractDomain(rawUrl);
  if (domain.includes('facebook.com') || domain.includes('fb.com')) {
    return 'facebook_official';
  }
  if (domain.endsWith('.gov.eg') || domain.includes('.gov.') || domain.endsWith('.gov')) {
    return 'government';
  }
  if (
    domain.includes('reuters.com') ||
    domain.includes('apnews.com') ||
    domain.includes('afp.com') ||
    domain.includes('wam.ae') ||
    domain.includes('spa.gov.sa')
  ) {
    return 'wire_agency';
  }
  if (
    domain.includes('ajnet.me') ||
    domain.includes('aljazeera.') ||
    domain.includes('alarabiya.') ||
    domain.includes('skynewsarabia.') ||
    domain.includes('bbc.')
  ) {
    return 'broadcast';
  }
  return 'regional_press';
}

export function defaultAuthorityWeight(kind: SourceKind): number {
  switch (kind) {
    case 'government':
      return 34;
    case 'wire_agency':
      return 32;
    case 'facebook_official':
      return 28;
    case 'broadcast':
      return 27;
    case 'regional_press':
    default:
      return 22;
  }
}

export interface PriorityInputs {
  sourceKinds: SourceKind[];
  referenceCount: number;
  publishedAtIso: string;
  nowIso?: string;
  category: NewsCategory;
  headline: string;
  breakingImpact?: number; // 0-25
}

const HIGH_IMPACT_KEYWORDS = [
  'cabinet',
  'ceasefire',
  'suez',
  'central bank',
  'summit',
  'emergency',
  'ministry',
  'egypt',
  'gaza',
  'red sea',
  'oil',
  'gas',
  'imf',
  'treaty',
  'مجلس الوزراء',
  'عاجل',
  'قناة السويس',
  'البنك المركزي',
  'قمة',
  'اتفاق',
  'مصر',
];

export function computePriorityScore(inputs: PriorityInputs): number {
  const maxAuthority = inputs.sourceKinds.reduce(
    (max, kind) => Math.max(max, defaultAuthorityWeight(kind)),
    18
  );

  // Corroboration bonus (up to +16)
  const corroborationBonus = Math.min(16, Math.max(0, inputs.referenceCount - 1) * 8);

  // Recency score (0-20)
  const nowMs = inputs.nowIso ? Date.parse(inputs.nowIso) : Date.now();
  const pubMs = Date.parse(inputs.publishedAtIso);
  const ageHours = Number.isFinite(pubMs) ? Math.max(0, (nowMs - pubMs) / 3_600_000) : 12;
  let recencyScore = 4;
  if (ageHours <= 2) recencyScore = 20;
  else if (ageHours <= 6) recencyScore = 16;
  else if (ageHours <= 12) recencyScore = 12;
  else if (ageHours <= 24) recencyScore = 8;

  // Regional policy/security weight (0-10)
  const categoryScore: Record<NewsCategory, number> = {
    'Egypt Policy': 10,
    'Regional Security': 10,
    Diplomacy: 9,
    'Maritime & Trade': 9,
    Economy: 8,
    Energy: 7,
  };

  // Keyword & editorial impact (0-20)
  const lowerHeadline = inputs.headline.toLowerCase();
  const keywordHits = HIGH_IMPACT_KEYWORDS.filter((kw) =>
    lowerHeadline.includes(kw.toLowerCase())
  ).length;
  const impactScore =
    typeof inputs.breakingImpact === 'number'
      ? Math.min(20, Math.max(0, inputs.breakingImpact))
      : Math.min(20, 6 + keywordHits * 4);

  const rawTotal =
    maxAuthority +
    corroborationBonus +
    recencyScore +
    (categoryScore[inputs.category] ?? 7) +
    impactScore;

  return normalizePriorityScore(rawTotal);
}

export function normalizePriorityScore(rawScore: number): number {
  if (!Number.isFinite(rawScore) || rawScore <= 0) return 1;
  const scaled = rawScore > 10 ? Math.round(rawScore / 10) : Math.round(rawScore);
  return Math.max(1, Math.min(10, scaled));
}

export function classifyPriorityTier(score: number): PriorityTier {
  const normalized = normalizePriorityScore(score);
  if (normalized >= 8) return 'urgent';
  if (normalized >= 5) return 'high';
  return 'standard';
}

export function sortStoriesByPriority(articles: NewsArticle[]): NewsArticle[] {
  return [...articles].sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });
}

export interface ArticleFilterOptions {
  search: string;
  tier: PriorityTier | 'all';
  category: NewsCategory | 'all';
  sourceDomain: string | 'all';
  status?: WorkflowStatus | 'all';
}

export function filterArticles(
  articles: NewsArticle[],
  options: ArticleFilterOptions
): NewsArticle[] {
  const query = options.search.trim().toLowerCase();

  return sortStoriesByPriority(
    articles.filter((article) => {
      if (options.tier !== 'all' && article.priorityTier !== options.tier) {
        return false;
      }
      if (options.category !== 'all' && article.category !== options.category) {
        return false;
      }
      if (options.status && options.status !== 'all') {
        const currentStatus: WorkflowStatus = article.workflowStatus ?? 'new';
        if (currentStatus !== options.status) return false;
      }
      if (options.sourceDomain !== 'all') {
        const matchesDomain = article.references.some(
          (ref) =>
            extractDomain(ref.url).includes(options.sourceDomain.toLowerCase()) ||
            ref.sourceName.toLowerCase().includes(options.sourceDomain.toLowerCase())
        );
        if (!matchesDomain) return false;
      }
      if (query) {
        const haystack = [
          article.headlineEn,
          article.headlineAr,
          article.summaryEn,
          article.summaryAr,
          article.regionTag,
          article.category,
          ...article.references.map((r) => r.sourceName),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
  );
}

export function getNextSweepTimestamp(
  lastSweepIso: string | null,
  cadenceHours: ScheduleCadence,
  nowMs: number = Date.now()
): number | null {
  if (cadenceHours === 0) return null;
  const intervalMs = cadenceHours * 3_600_000;
  const baseMs = lastSweepIso ? Date.parse(lastSweepIso) : nowMs;
  if (!Number.isFinite(baseMs)) return nowMs + intervalMs;
  let next = baseMs + intervalMs;
  while (next <= nowMs) {
    next += intervalMs;
  }
  return next;
}

export function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Due now';
  const totalSeconds = Math.floor(msRemaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const target = Date.parse(isoDate);
  if (!Number.isFinite(target)) return 'Recently';
  const diffMin = Math.max(0, Math.floor((nowMs - target) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function localizeSourceNameAr(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('facebook')) return 'الصفحة الرسمية لمجلس الوزراء';
  if (lower.includes('cabinet')) return 'رئاسة مجلس الوزراء المصري';
  if (lower.includes('reuters')) return 'رويترز عربي';
  if (lower.includes('jazeera') || lower.includes('ajnet')) return 'الجزيرة نت';
  return name;
}

function localizeRegionAr(regionTag: string): string {
  const map: Record<string, string> = {
    'Cairo · Egypt': 'القاهرة · مصر',
    'Suez · Red Sea': 'قناة السويس · البحر الأحمر',
    'Cairo · Levant · Gulf': 'القاهرة · المشرق · الخليج',
    'Egypt · Saudi Arabia': 'مصر · السعودية',
    'MENA Markets': 'أسواق الشرق الأوسط',
    Egypt: 'مصر',
    'Middle East': 'الشرق الأوسط',
  };
  return map[regionTag] || regionTag;
}

function localizeCategoryAr(category: NewsCategory): string {
  const map: Record<NewsCategory, string> = {
    'Egypt Policy': 'سياسات مصر',
    'Maritime & Trade': 'الملاحة والتجارة',
    Diplomacy: 'دبلوماسية',
    Economy: 'اقتصاد',
    Energy: 'طاقة',
    'Regional Security': 'أمن إقليمي',
  };
  return map[category] || category;
}

export function buildDefaultCarouselSlides(
  article: NewsArticle,
  lang: LanguageMode,
  format: InstagramFormat
): InstagramSlide[] {
  const isAr = lang === 'ar';
  const headline = isAr ? article.headlineAr : article.headlineEn;
  const summary = isAr ? article.summaryAr : article.summaryEn;
  const points = isAr ? article.keyPointsAr : article.keyPointsEn;
  const rawPrimaryRef = article.references[0]?.sourceName || 'Middle East Scope | MES';
  const primaryRef = isAr ? localizeSourceNameAr(rawPrimaryRef) : rawPrimaryRef;
  const regionLabel = isAr ? localizeRegionAr(article.regionTag) : article.regionTag;
  const categoryLabel = isAr ? localizeCategoryAr(article.category) : article.category;

  const tierLabel = isAr
    ? article.priorityTier === 'urgent'
      ? 'خبر عاجل'
      : article.priorityTier === 'high'
        ? 'تقرير خاص'
        : 'موجز الشرق الأوسط'
    : article.priorityTier === 'urgent'
      ? 'URGENT BRIEF'
      : article.priorityTier === 'high'
        ? 'PRIORITY DISPATCH'
        : 'MIDDLE EAST BRIEF';

  if (format === 'single') {
    return [
      {
        id: 'slide-1',
        role: 'cover',
        kicker: `${tierLabel} · ${regionLabel}`,
        headline,
        body: summary,
        footerNote: isAr ? `المصدر: ${primaryRef}` : `Source: ${primaryRef}`,
      },
    ];
  }

  const slides: InstagramSlide[] = [
    {
      id: 'slide-1',
      role: 'cover',
      kicker: `${tierLabel} · ${regionLabel}`,
      headline,
      body: isAr
        ? 'اسحب لليسار لقراءة أبرز التفاصيل والمصادر الرسمية'
        : 'Swipe for verified facts, regional impact, and official sources.',
      footerNote: isAr ? `المصدر: ${primaryRef}` : `Source: ${primaryRef}`,
    },
    {
      id: 'slide-2',
      role: 'detail',
      kicker: isAr ? '01 · ملخص الحدث' : '01 · THE BRIEFING',
      headline: isAr ? 'ماذا حدث؟' : 'What Happened',
      body: summary,
      footerNote: categoryLabel,
    },
  ];

  const keySlice = points.slice(0, 2);
  keySlice.forEach((pt, idx) => {
    slides.push({
      id: `slide-${idx + 3}`,
      role: 'detail',
      kicker: isAr ? `0${idx + 2} · نقطة محورية` : `0${idx + 2} · KEY TAKEAWAY`,
      headline: isAr ? `التفصيل رقم ${idx + 1}` : `Key Development ${idx + 1}`,
      body: pt,
      footerNote: regionLabel,
    });
  });

  const sourceList = article.references
    .map((r) =>
      isAr
        ? `• ${localizeSourceNameAr(r.sourceName)} — ${extractDomain(r.url) || r.url}`
        : `• ${r.sourceName} (${extractDomain(r.url) || r.url})`
    )
    .join('\n');

  slides.push({
    id: `slide-${slides.length + 1}`,
    role: 'sources',
    kicker: isAr ? 'المصادر الموثقة' : 'VERIFIED SOURCES',
    headline: isAr ? 'تابع التغطية الكاملة' : 'Sources & Attribution',
    body: sourceList || primaryRef,
    footerNote: isAr
      ? 'احفظ المنشور وشاركه لمتابعة أهم أخبار الشرق الأوسط'
      : 'Save & follow for prioritized Middle East briefings.',
  });

  return slides;
}

export function buildDefaultInstagramCaption(
  article: NewsArticle,
  lang: LanguageMode
): { caption: string; hashtags: string[] } {
  const isAr = lang === 'ar';
  const headline = isAr ? article.headlineAr : article.headlineEn;
  const summary = isAr ? article.summaryAr : article.summaryEn;
  const points = isAr ? article.keyPointsAr : article.keyPointsEn;
  const refs = article.references
    .map((r) => `${r.sourceName}: ${r.url}`)
    .join('\n');

  const bullets = points.map((p) => `— ${p}`).join('\n');
  const caption = isAr
    ? `${headline}\n\n${summary}\n\nأبرز النقاط:\n${bullets}\n\nالمصادر:\n${refs}`
    : `${headline}\n\n${summary}\n\nKey Points:\n${bullets}\n\nSources:\n${refs}`;

  const hashtags = isAr
    ? ['#الشرق_الأوسط', '#أخبار_عاجلة', '#مصر', '#اقتصاد', '#سياسة']
    : ['#MiddleEastNews', '#Egypt', '#MENABrief', '#BreakingNews', '#Geopolitics'];

  return { caption, hashtags };
}

export function formatTelegramMessage(
  article: NewsArticle,
  lang: LanguageMode,
  includeReferences: boolean = true
): string {
  const isAr = lang === 'ar';
  const headline = isAr ? article.headlineAr : article.headlineEn;
  const summary = isAr ? article.summaryAr : article.summaryEn;
  const points = isAr ? article.keyPointsAr : article.keyPointsEn;
  const priorityLabel = isAr
    ? article.priorityTier === 'urgent'
      ? 'أولوية قصوى'
      : article.priorityTier === 'high'
        ? 'خبر مهم'
        : 'موجز'
    : article.priorityTier === 'urgent'
      ? 'URGENT PRIORITY'
      : article.priorityTier === 'high'
        ? 'HIGH PRIORITY'
        : 'REGIONAL BRIEF';

  const score = normalizePriorityScore(article.priorityScore);
  const lines: string[] = [
    `[${score}/10 · ${priorityLabel} | ${article.regionTag}]`,
    headline,
    '',
    summary,
  ];

  if (points.length > 0) {
    lines.push('');
    for (const point of points.slice(0, 3)) {
      lines.push(`• ${point}`);
    }
  }

  if (includeReferences && article.references.length > 0) {
    lines.push('');
    lines.push(isAr ? 'المصادر الموثقة:' : 'Reference Sources:');
    for (const ref of article.references) {
      if (isSafeHttpUrl(ref.url)) {
        lines.push(`- ${ref.sourceName}: ${ref.url}`);
      }
    }
  }

  return lines.join('\n');
}

export function formatTelegramDigest(
  articles: NewsArticle[],
  lang: LanguageMode,
  limit: number = 3,
  includeReferences: boolean = true
): string {
  const ranked = sortStoriesByPriority(articles).slice(0, limit);
  const isAr = lang === 'ar';
  const header = isAr
    ? `Middle East Scope | MES — أهم ${ranked.length} أخبار في الشرق الأوسط`
    : `Middle East Scope | MES — Top ${ranked.length} Middle East Priorities`;

  const sections = ranked.map((article, idx) => {
    const score = normalizePriorityScore(article.priorityScore);
    const title = isAr ? article.headlineAr : article.headlineEn;
    const summary = isAr ? article.summaryAr : article.summaryEn;
    const refLine =
      includeReferences && article.references[0] && isSafeHttpUrl(article.references[0].url)
        ? `\n${isAr ? 'المصدر' : 'Source'}: ${article.references[0].sourceName} (${article.references[0].url})`
        : '';
    return `${idx + 1}. [${score}/10] ${title}\n${summary}${refLine}`;
  });

  return `${header}\n${'─'.repeat(28)}\n\n${sections.join('\n\n')}`;
}

export function sanitizeReferences(refs: SourceReference[]): SourceReference[] {
  const seen = new Set<string>();
  const clean: SourceReference[] = [];
  for (const ref of refs) {
    const normalized = normalizeSourceUrl(ref.url);
    if (!isSafeHttpUrl(normalized)) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({
      ...ref,
      url: normalized,
    });
  }
  return clean;
}

export function promoteScrapedItemToArticle(item: ScrapedFeedItem): NewsArticle {
  const nowIso = new Date().toISOString();
  const category: NewsCategory =
    item.sourceKind === 'government' || item.sourceKind === 'facebook_official'
      ? 'Egypt Policy'
      : 'Diplomacy';
  const score = computePriorityScore({
    sourceKinds: [item.sourceKind],
    referenceCount: 1,
    publishedAtIso: item.publishedAt,
    nowIso,
    category,
    headline: item.title,
  });

  const cleanDesc = item.description.trim() || item.title;
  const sourceLabel =
    item.publisherName && item.publisherName !== 'Facebook'
      ? item.publisherName
      : item.sourceName;

  return {
    id: `promoted-${item.id}`,
    headlineEn: item.title,
    headlineAr: item.title,
    summaryEn: cleanDesc,
    summaryAr: cleanDesc,
    keyPointsEn: [cleanDesc],
    keyPointsAr: [cleanDesc],
    category,
    regionTag:
      item.sourceKind === 'government' || item.sourceKind === 'facebook_official'
        ? 'Egypt'
        : 'Middle East',
    publishedAt: item.publishedAt,
    collectedAt: nowIso,
    priorityScore: score,
    priorityTier: classifyPriorityTier(score),
    priorityReason: `Selected directly from ${item.sourceName} scraped feed`,
    references: sanitizeReferences([
      {
        title: item.title,
        sourceName: sourceLabel,
        url: item.url,
        kind: item.sourceKind,
        publishedAt: item.publishedAt,
      },
    ]),
    ...(item.imageUrl && isSafeHttpUrl(item.imageUrl) ? { imageUrl: item.imageUrl } : {}),
    workflowStatus: 'drafted',
  };
}
