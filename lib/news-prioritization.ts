import type {
  EventLifecycle,
  NewsArticle,
  NewsCategory,
  PriorityTier,
  SourceKind,
  SourceReference,
  StoryDevelopment,
} from './types';

export interface TimeSensitivityProfile {
  kind: 'fast_security' | 'medium_maritime_energy' | 'long_political_economic';
  /** Maximum event age (hours) where Breaking News is still eligible without a newer update */
  breakingWindowHours: number;
  /** Age (hours) during which the story remains actively fresh */
  freshWindowHours: number;
  /** Age (hours) after which the story decays toward Low Priority unless updated */
  staleWindowHours: number;
  /** Maximum active horizon (hours) for an exceptional event override */
  exceptionalHorizonHours: number;
}

const FAST_SECURITY_PROFILE: TimeSensitivityProfile = {
  kind: 'fast_security',
  breakingWindowHours: 6,
  freshWindowHours: 12,
  staleWindowHours: 36,
  exceptionalHorizonHours: 48,
};

const MEDIUM_MARITIME_ENERGY_PROFILE: TimeSensitivityProfile = {
  kind: 'medium_maritime_energy',
  breakingWindowHours: 12,
  freshWindowHours: 24,
  staleWindowHours: 72,
  exceptionalHorizonHours: 48,
};

const LONG_POLITICAL_ECONOMIC_PROFILE: TimeSensitivityProfile = {
  kind: 'long_political_economic',
  breakingWindowHours: 18,
  freshWindowHours: 36,
  staleWindowHours: 120,
  exceptionalHorizonHours: 48,
};

const EXCEPTIONAL_EVENT_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'War Outbreak',
    pattern:
      /\b(outbreak of war|war erupts|war breaks out|declares war|declaration of war|full-scale war|all-out war|ground invasion|military invasion)\b|(اندلاع حرب|إعلان الحرب|حرب شاملة|اجتياح بري|غزو عسكري)/i,
  },
  {
    label: 'Direct Military Attack',
    pattern:
      /\b(airstrike|airstrikes|missile strike|missile attack|ballistic missile|drone attack|drone strike|rocket barrage|bombardment|artillery strike|naval strike|cross-border attack|military attack|forces strike|strikes target)\b|(ضربة عسكرية|هجوم عسكري|هجوم صاروخي|صواريخ باليستية|غارة جوية|غارات جوية|قصف جوي|قصف صاروخي|هجوم بطائرة مسيرة|هجوم بالمسيرات|قصف مدفعي|استهداف عسكري)/i,
  },
  {
    label: 'Direct Maritime Navigation Threat',
    pattern:
      /\b(strait of hormuz (closed|closure|blockade|threat|attack)|suez canal (blocked|closure|suspended|attack)|bab el-mandeb (attack|threat|closure)|red sea (tanker|vessel|ship) (attack|struck|hit|hijacked|seized)|maritime navigation threat|threat to international (shipping|navigation)|commercial vessel (attacked|struck|hijacked|seized))\b|(إغلاق مضيق هرمز|تهديد مضيق هرمز|إغلاق قناة السويس|تعليق الملاحة|تهديد الملاحة الدولية|تهديد الملاحة البحرية|استهداف ناقلة|هجوم على سفينة|اختطاف سفينة|احتجاز ناقلة|هجوم في باب المندب)/i,
  },
];

const MILITARY_SECURITY_KEYWORDS =
  /\b(military|army|defense|defence|missile|drone|airstrike|strike|attack|bombing|war|conflict|clashes|ceasefire|hostage|nuclear|naval|fleet|militia|blockade|siege|security|espionage|border clash)\b|(عسكري|جيش|دفاع|صاروخ|مسيرة|غارة|قصف|هجوم|حرب|اشتباكات|وقف إطلاق النار|رهائن|نووي|بحرية|ميليشيا|حصار|أمني|حدود)/i;

const ONGOING_DEVELOPING_KEYWORDS =
  /\b(breaking|urgent|developing|ongoing|escalat|underway|live updates|hours after|resumes|fresh strikes|new wave|talks continue|emergency session)\b|(عاجل|تطورات|متواصل|مستمر|تصعيد|جارية|جولة جديدة|موجة جديدة|جلسة طارئة|تتواصل)/i;

const RESOLVED_OUTDATED_KEYWORDS =
  /\b(concluded|wrapped up|anniversary|years ago|decade ago|retrospective|archive|historical look|ended last week|resolved|reopened normally)\b|(اختتمت|الذكرى السنوية|قبل سنوات|أرشيف|انتهت الأزمة|تم حل)/i;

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
  'hormuz',
  'oil',
  'gas',
  'imf',
  'treaty',
  'sanctions',
  'missile',
  'airstrike',
  'war',
  'مجلس الوزراء',
  'عاجل',
  'قناة السويس',
  'البنك المركزي',
  'قمة',
  'اتفاق',
  'مصر',
  'غزة',
  'البحر الأحمر',
  'هرمز',
  'عقوبات',
  'صاروخ',
  'غارة',
  'حرب',
];

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'over',
  'after',
  'amid',
  'about',
  'news',
  'report',
  'reports',
  'says',
  'said',
  'will',
  'have',
  'has',
  'been',
  'were',
  'are',
  'was',
  'its',
  'their',
  'more',
  'new',
  'middle',
  'east',
  'في',
  'من',
  'على',
  'إلى',
  'عن',
  'مع',
  'بعد',
  'قبل',
  'حول',
  'خلال',
  'بين',
  'بشأن',
  'اليوم',
  'أخبار',
  'تقرير',
  'الشرق',
  'الأوسط',
]);

function sourceAuthorityPoints(kind: SourceKind): number {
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

export function normalizeScore10(rawScore: number): number {
  if (!Number.isFinite(rawScore) || rawScore <= 0) return 1;
  const scaled = rawScore > 10 ? Math.round(rawScore / 10) : Math.round(rawScore);
  return Math.max(1, Math.min(10, scaled));
}

export function classifyTierFromScore(score: number): PriorityTier {
  const normalized = normalizeScore10(score);
  if (normalized >= 8) return 'urgent';
  if (normalized >= 5) return 'high';
  return 'standard';
}

export function parseIsoSafe(iso?: string | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function getTimeSensitivityProfile(
  category: NewsCategory,
  text: string = ''
): TimeSensitivityProfile {
  if (category === 'Regional Security' || MILITARY_SECURITY_KEYWORDS.test(text)) {
    return FAST_SECURITY_PROFILE;
  }
  if (category === 'Maritime & Trade' || category === 'Energy') {
    return MEDIUM_MARITIME_ENERGY_PROFILE;
  }
  return LONG_POLITICAL_ECONOMIC_PROFILE;
}

export function detectExceptionalEvent(text: string): {
  isExceptional: boolean;
  matchedLabels: string[];
} {
  if (!text) return { isExceptional: false, matchedLabels: [] };
  const matchedLabels: string[] = [];
  for (const rule of EXCEPTIONAL_EVENT_PATTERNS) {
    if (rule.pattern.test(text)) {
      matchedLabels.push(rule.label);
    }
  }
  return {
    isExceptional: matchedLabels.length > 0,
    matchedLabels,
  };
}

export interface ArticlePriorityInput {
  sourceKinds: SourceKind[];
  referenceCount: number;
  /** Event Time: actual time the event occurred */
  eventTimeIso?: string;
  /** Publication Time: when first published by original source */
  publishedAtIso: string;
  /** Discovery Time: when system first collected the item (NEVER used to inflate breaking status) */
  collectedAtIso?: string;
  /** Update Time: when latest significant development occurred */
  updatedAtIso?: string;
  nowIso?: string;
  category: NewsCategory;
  headline: string;
  summary?: string;
  breakingImpact?: number; // 0-20
  eventLifecycle?: EventLifecycle;
  isExceptionalEvent?: boolean;
  isDuplicateCoverage?: boolean;
  hasNewDevelopment?: boolean;
}

export interface ArticlePriorityEvaluation {
  priorityScore: number;
  priorityTier: PriorityTier;
  eventLifecycle: EventLifecycle;
  isExceptionalEvent: boolean;
  isDuplicateCoverage: boolean;
  eventTime: string;
  publishedAt: string;
  collectedAt: string;
  updatedAt: string;
  effectiveEventAgeHours: number;
  reasonTag: string;
}

/**
 * Evaluates news priority strictly against the actual event timeline and significance,
 * enforcing all 8 news prioritization rules.
 */
export function evaluateArticlePriority(
  input: ArticlePriorityInput
): ArticlePriorityEvaluation {
  const nowMs = parseIsoSafe(input.nowIso) ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const publishedMs = parseIsoSafe(input.publishedAtIso) ?? nowMs;
  const collectedMs = parseIsoSafe(input.collectedAtIso) ?? nowMs;
  // Rule 2: Event Time defaults to Publication Time (never Discovery Time) and cannot be after Publication Time
  const rawEventMs = parseIsoSafe(input.eventTimeIso);
  const eventMs =
    rawEventMs !== null ? Math.min(rawEventMs, publishedMs) : publishedMs;
  const rawUpdatedMs = parseIsoSafe(input.updatedAtIso);
  // Update Time only moves ahead of event/publication when a real update occurred
  const updatedMs =
    rawUpdatedMs !== null && rawUpdatedMs >= eventMs ? rawUpdatedMs : publishedMs;

  const combinedText = `${input.headline || ''} ${input.summary || ''}`.trim();
  const profile = getTimeSensitivityProfile(input.category, combinedText);
  const exceptionalCheck = detectExceptionalEvent(combinedText);
  const isExceptional = Boolean(input.isExceptionalEvent || exceptionalCheck.isExceptional);
  const isDuplicate = Boolean(input.isDuplicateCoverage);

  // Rule 2: Age is computed from actual event / latest genuine development time, NEVER discovery time
  const referenceTimelineMs =
    input.hasNewDevelopment && rawUpdatedMs !== null ? Math.max(eventMs, rawUpdatedMs) : eventMs;
  const eventAgeHours = Math.max(0, (nowMs - referenceTimelineMs) / 3_600_000);

  // Determine lifecycle dynamically
  let lifecycle: EventLifecycle = input.eventLifecycle ?? 'ongoing';
  if (lifecycle !== 'resolved') {
    if (eventAgeHours > profile.staleWindowHours) {
      lifecycle = 'outdated';
    } else if (RESOLVED_OUTDATED_KEYWORDS.test(combinedText) && !input.hasNewDevelopment) {
      lifecycle = 'resolved';
    } else if (input.hasNewDevelopment) {
      lifecycle = 'developing';
    } else if (
      eventAgeHours <= profile.breakingWindowHours &&
      (isExceptional || ONGOING_DEVELOPING_KEYWORDS.test(combinedText))
    ) {
      lifecycle = 'breaking';
    } else if (eventAgeHours <= profile.freshWindowHours) {
      lifecycle = 'ongoing';
    } else {
      lifecycle = 'ongoing';
    }
  }

  // Base significance components (0-100 scale before normalization to 1-10)
  const maxAuthority = input.sourceKinds.reduce(
    (max, kind) => Math.max(max, sourceAuthorityPoints(kind)),
    18
  );
  // Rule 7: Duplicate/republished coverage must NOT earn corroboration boost
  const effectiveRefCount = isDuplicate ? 1 : Math.max(1, input.referenceCount);
  const corroborationBonus = Math.min(16, Math.max(0, effectiveRefCount - 1) * 8);

  // Rule 4: Category-specific time-sensitivity recency curve (strictly from event age)
  let recencyScore = 0;
  if (eventAgeHours <= profile.breakingWindowHours * 0.35) {
    recencyScore = 22;
  } else if (eventAgeHours <= profile.breakingWindowHours) {
    recencyScore = 17;
  } else if (eventAgeHours <= profile.freshWindowHours) {
    recencyScore = 11;
  } else if (eventAgeHours <= profile.staleWindowHours * 0.75) {
    recencyScore = 5;
  } else if (eventAgeHours <= profile.staleWindowHours) {
    recencyScore = 2;
  } else {
    recencyScore = 0;
  }

  const categoryScore: Record<NewsCategory, number> = {
    'Regional Security': 10,
    'Egypt Policy': 10,
    'Maritime & Trade': 9,
    Diplomacy: 9,
    Economy: 8,
    Energy: 7,
  };

  const lowerText = combinedText.toLowerCase();
  const keywordHits = HIGH_IMPACT_KEYWORDS.filter((kw) =>
    lowerText.includes(kw.toLowerCase())
  ).length;
  const impactScore =
    typeof input.breakingImpact === 'number'
      ? Math.min(20, Math.max(0, input.breakingImpact))
      : Math.min(20, 6 + keywordHits * 4);

  // Rule 1 & Rule 3: Boost ongoing/developing stories & genuine new developments
  let evolutionAdjustment = 0;
  if (input.hasNewDevelopment) {
    evolutionAdjustment += profile.kind === 'fast_security' ? 12 : 8;
  } else if (lifecycle === 'breaking' || lifecycle === 'developing') {
    evolutionAdjustment += 6;
  } else if (lifecycle === 'resolved') {
    evolutionAdjustment -= 24;
  } else if (lifecycle === 'outdated') {
    evolutionAdjustment -= 30;
  }

  let rawTotal =
    maxAuthority +
    corroborationBonus +
    recencyScore +
    (categoryScore[input.category] ?? 7) +
    impactScore +
    evolutionAdjustment;

  let score10 = normalizeScore10(rawTotal);
  let reasonTag = '';

  // Rule 7: Duplicate / repeated / translated coverage with no new development -> Low Priority (1-4)
  if (isDuplicate && !input.hasNewDevelopment) {
    score10 = Math.min(score10, 4);
    reasonTag = 'Duplicate or recycled coverage without new development (Low Priority)';
  }

  // Rule 5: Exceptional Event Auto-Breaking Override (war outbreak, military attack, maritime navigation threat)
  // Provided it remains relevant and has NOT become outdated or resolved!
  const exceptionalStillRelevant =
    isExceptional &&
    lifecycle !== 'resolved' &&
    lifecycle !== 'outdated' &&
    eventAgeHours <= profile.exceptionalHorizonHours &&
    !isDuplicate;

  if (exceptionalStillRelevant) {
    score10 = Math.max(score10, 9);
    lifecycle = 'breaking';
    const matchLabel =
      exceptionalCheck.matchedLabels.length > 0
        ? exceptionalCheck.matchedLabels.join(', ')
        : 'Exceptional Regional Event';
    reasonTag = `Auto-Breaking: ${matchLabel} (active event timeline)`;
  } else {
    // Rule 2 & Rule 8: Never classify old/outdated/resolved news as Breaking simply because discovered recently
    if (lifecycle === 'resolved') {
      score10 = Math.min(score10, 4);
      reasonTag = reasonTag || 'Event resolved — priority dynamically downgraded to Low';
    } else if (lifecycle === 'outdated' || eventAgeHours > profile.staleWindowHours) {
      score10 = Math.min(score10, 4);
      lifecycle = 'outdated';
      reasonTag =
        reasonTag ||
        `Event timeline exceeded ${profile.staleWindowHours}h relevance window (downgraded to Low)`;
    } else if (eventAgeHours > profile.breakingWindowHours && !input.hasNewDevelopment) {
      // Past breaking window -> cap at Medium Priority (max 7) even if discovered moments ago
      if (score10 >= 8) {
        score10 = 7;
      }
      reasonTag =
        reasonTag ||
        `Past ${profile.breakingWindowHours}h breaking window — Medium Priority monitoring`;
    } else if (input.hasNewDevelopment) {
      reasonTag = reasonTag || 'Priority reassessed following new development';
    } else if (score10 >= 8) {
      lifecycle = 'breaking';
      reasonTag =
        reasonTag ||
        `Real-time high-impact ${profile.kind === 'fast_security' ? 'security' : 'regional'} development`;
    } else if (score10 >= 5) {
      reasonTag = reasonTag || 'Medium Priority — active regional monitoring';
    } else {
      reasonTag = reasonTag || 'Low Priority — limited impact or no new development';
    }
  }

  const priorityTier = classifyTierFromScore(score10);

  return {
    priorityScore: score10,
    priorityTier,
    eventLifecycle: lifecycle,
    isExceptionalEvent: isExceptional,
    isDuplicateCoverage: isDuplicate,
    eventTime: new Date(eventMs).toISOString(),
    publishedAt: new Date(publishedMs).toISOString(),
    collectedAt: new Date(collectedMs).toISOString(),
    updatedAt: new Date(updatedMs).toISOString(),
    effectiveEventAgeHours: Math.round(eventAgeHours * 10) / 10,
    reasonTag,
  };
}

/**
 * Tokenizes bilingual EN + AR text for story similarity & duplicate detection.
 */
function extractSignificantTokens(text: string): Set<string> {
  const normalized = (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = new Set<string>();
  for (const word of normalized.split(' ')) {
    if (word.length < 3 || STOP_WORDS.has(word)) continue;
    tokens.add(word);
  }
  return tokens;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function overlapRatio(smaller: Set<string>, larger: Set<string>): number {
  if (smaller.size === 0 || larger.size === 0) return 0;
  let hits = 0;
  for (const token of smaller) {
    if (larger.has(token)) hits++;
  }
  return hits / Math.min(smaller.size, larger.size);
}

/**
 * Checks whether two articles describe the same underlying ongoing event/story.
 */
export function areArticlesSameEvent(incoming: NewsArticle, existing: NewsArticle): boolean {
  if (incoming.id === existing.id) return true;

  const incomingUrls = new Set(incoming.references.map((r) => r.url.toLowerCase()));
  for (const ref of existing.references) {
    if (incomingUrls.has(ref.url.toLowerCase())) {
      return true;
    }
  }

  const incHeadlineTokens = extractSignificantTokens(
    `${incoming.headlineEn} ${incoming.headlineAr}`
  );
  const extHeadlineTokens = extractSignificantTokens(
    `${existing.headlineEn} ${existing.headlineAr}`
  );
  let sharedHeadlineTokens = 0;
  for (const token of incHeadlineTokens) {
    if (extHeadlineTokens.has(token)) sharedHeadlineTokens++;
  }
  const headlineOverlap = overlapRatio(incHeadlineTokens, extHeadlineTokens);
  if (headlineOverlap >= 0.55) return true;

  const incFullTokens = extractSignificantTokens(
    `${incoming.headlineEn} ${incoming.headlineAr} ${incoming.summaryEn} ${incoming.summaryAr}`
  );
  const extFullTokens = extractSignificantTokens(
    `${existing.headlineEn} ${existing.headlineAr} ${existing.summaryEn} ${existing.summaryAr}`
  );
  const fullJaccard = jaccardSimilarity(incFullTokens, extFullTokens);
  const sameCategory = incoming.category === existing.category;

  if (
    sameCategory &&
    (sharedHeadlineTokens >= 3 || headlineOverlap >= 0.38 || fullJaccard >= 0.25)
  ) {
    return true;
  }

  return fullJaccard >= 0.44;
}

const NEW_STAGE_KEYWORDS =
  /\b(update|new|escalat|retaliat|response|counter|second|third|confirmed|casualties|signed|approved|collapsed|failed|resumed|halted|suspended|deployed|intercepted|struck|agreement reached)\b|(تطور جديد|تحديث|تصعيد|رد|انتقام|تأكيد|قتلى|جرحى|توقيع|اعتماد|انهيار|فشل|استئناف|تعليق|اعتراض|اتفاق)/i;

/**
 * Rule 7: Distinguishes a genuinely new development from repeated, translated, or republished coverage.
 */
export function isGenuineNewDevelopment(
  incoming: NewsArticle,
  existing: NewsArticle
): boolean {
  if (incoming.isDuplicateCoverage) return false;

  // Same URLs already present => exact duplicate/re-scrape
  const existingUrls = new Set(existing.references.map((r) => r.url.toLowerCase()));
  const hasAnyNewUrl = incoming.references.some((r) => !existingUrls.has(r.url.toLowerCase()));
  if (!hasAnyNewUrl && incoming.references.length > 0) {
    return false;
  }

  // Must actually be newer on the event/publication timeline (at least 15 min newer than last update)
  const existingLatestMs =
    parseIsoSafe(existing.updatedAt) ??
    parseIsoSafe(existing.publishedAt) ??
    parseIsoSafe(existing.eventTime) ??
    0;
  const incomingEventMs =
    parseIsoSafe(incoming.eventTime) ??
    parseIsoSafe(incoming.publishedAt) ??
    0;

  // Older or simultaneous republication of the same event is NOT a new development
  if (incomingEventMs <= existingLatestMs + 15 * 60_000) {
    return false;
  }

  // Check if incoming introduces genuinely novel factual tokens (not just a translation/rewording)
  const incTokens = extractSignificantTokens(
    `${incoming.headlineEn} ${incoming.headlineAr} ${incoming.summaryEn} ${incoming.summaryAr}`
  );
  const extTokens = extractSignificantTokens(
    `${existing.headlineEn} ${existing.headlineAr} ${existing.summaryEn} ${existing.summaryAr}`
  );

  let novelCount = 0;
  for (const t of incTokens) {
    if (!extTokens.has(t)) novelCount++;
  }
  const novelRatio = incTokens.size > 0 ? novelCount / incTokens.size : 0;

  if (novelRatio >= 0.35) return true;
  if (
    novelRatio >= 0.22 &&
    NEW_STAGE_KEYWORDS.test(`${incoming.headlineEn} ${incoming.headlineAr} ${incoming.summaryEn}`)
  ) {
    return true;
  }

  return false;
}

function mergeUniqueReferences(
  existingRefs: SourceReference[],
  incomingRefs: SourceReference[]
): SourceReference[] {
  const seen = new Set<string>();
  const merged: SourceReference[] = [];
  for (const ref of [...existingRefs, ...incomingRefs]) {
    const key = ref.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(ref);
  }
  return merged.slice(0, 8);
}

/**
 * Rules 3, 6, 7, 8:
 * Links incoming reports to existing stories when they belong to the same event,
 * preserves original Event/Publication/Discovery timestamps, appends dated development
 * entries, avoids boosting duplicates, and dynamically reassesses priority across the queue.
 */
export function mergeAndReassessStoryQueue(
  incomingArticles: NewsArticle[],
  existingArticles: NewsArticle[],
  nowIso: string = new Date().toISOString()
): NewsArticle[] {
  const working: NewsArticle[] = existingArticles.map((art) => ({
    ...art,
    eventTime: art.eventTime || art.publishedAt,
    updatedAt: art.updatedAt || art.publishedAt,
    developments: Array.isArray(art.developments) ? [...art.developments] : [],
  }));

  for (const incoming of incomingArticles) {
    const incEventTime = incoming.eventTime || incoming.publishedAt;
    const incDiscoveredAt = incoming.collectedAt || nowIso;
    const matchedIdx = working.findIndex((ext) => areArticlesSameEvent(incoming, ext));

    if (matchedIdx === -1) {
      // Brand new distinct event — evaluate priority with all 4 timestamps preserved
      const evaluated = evaluateArticlePriority({
        sourceKinds: incoming.references.map((r) => r.kind),
        referenceCount: incoming.references.length,
        eventTimeIso: incEventTime,
        publishedAtIso: incoming.publishedAt,
        collectedAtIso: incDiscoveredAt,
        updatedAtIso: incoming.updatedAt || incoming.publishedAt,
        nowIso,
        category: incoming.category,
        headline: `${incoming.headlineEn} ${incoming.headlineAr}`,
        summary: `${incoming.summaryEn} ${incoming.summaryAr}`,
        eventLifecycle: incoming.eventLifecycle,
        isExceptionalEvent: incoming.isExceptionalEvent,
        isDuplicateCoverage: incoming.isDuplicateCoverage,
      });

      const initialDev: StoryDevelopment = {
        id: `dev-init-${incoming.id}`,
        headlineEn: incoming.headlineEn,
        headlineAr: incoming.headlineAr,
        summaryEn: incoming.summaryEn,
        summaryAr: incoming.summaryAr,
        eventTime: evaluated.eventTime,
        publishedAt: evaluated.publishedAt,
        discoveredAt: evaluated.collectedAt,
        sourceName: incoming.references[0]?.sourceName || 'Verified Feed',
        sourceUrl: incoming.references[0]?.url || '',
        isNewDevelopment: true,
        priorityScoreAtTime: evaluated.priorityScore,
        priorityTierAtTime: evaluated.priorityTier,
      };

      working.push({
        ...incoming,
        eventTime: evaluated.eventTime,
        publishedAt: evaluated.publishedAt,
        collectedAt: evaluated.collectedAt,
        updatedAt: evaluated.updatedAt,
        priorityScore: evaluated.priorityScore,
        priorityTier: evaluated.priorityTier,
        eventLifecycle: evaluated.eventLifecycle,
        isExceptionalEvent: evaluated.isExceptionalEvent,
        isDuplicateCoverage: evaluated.isDuplicateCoverage,
        priorityReason: incoming.priorityReason || evaluated.reasonTag,
        developments:
          incoming.developments && incoming.developments.length > 0
            ? incoming.developments
            : [initialDev],
      });
      continue;
    }

    // Rule 6: Linked to existing story — NEVER overwrite original eventTime, publishedAt, collectedAt
    const original = working[matchedIdx];
    const isNewDev = isGenuineNewDevelopment(incoming, original);
    const mergedRefs = mergeUniqueReferences(original.references, incoming.references);

    // Ensure the original baseline event is recorded as entry #1 in developments[]
    const existingDevs: StoryDevelopment[] =
      original.developments && original.developments.length > 0
        ? [...original.developments]
        : [
            {
              id: `dev-orig-${original.id}`,
              headlineEn: original.headlineEn,
              headlineAr: original.headlineAr,
              summaryEn: original.summaryEn,
              summaryAr: original.summaryAr,
              eventTime: original.eventTime || original.publishedAt,
              publishedAt: original.publishedAt,
              discoveredAt: original.collectedAt,
              sourceName: original.references[0]?.sourceName || 'Verified Feed',
              sourceUrl: original.references[0]?.url || '',
              isNewDevelopment: true,
              priorityScoreAtTime: original.priorityScore,
              priorityTierAtTime: original.priorityTier,
            },
          ];

    const incomingRefUrl = incoming.references[0]?.url || '';
    const incomingSourceName = (incoming.references[0]?.sourceName || 'Verified Feed').toLowerCase();
    const alreadyLogged = existingDevs.some(
      (d) =>
        (incomingRefUrl && d.sourceUrl.toLowerCase() === incomingRefUrl.toLowerCase()) ||
        (d.sourceName.toLowerCase() === incomingSourceName &&
          d.headlineEn.toLowerCase() === incoming.headlineEn.toLowerCase())
    );

    if (isNewDev) {
      // Genuine new development: advance Update Time and reassess priority upward!
      const newUpdateTime =
        parseIsoSafe(incEventTime) && parseIsoSafe(incoming.publishedAt)
          ? new Date(
              Math.max(parseIsoSafe(incEventTime)!, parseIsoSafe(incoming.publishedAt)!)
            ).toISOString()
          : incoming.publishedAt;

      const reassessed = evaluateArticlePriority({
        sourceKinds: mergedRefs.map((r) => r.kind),
        referenceCount: mergedRefs.length,
        eventTimeIso: original.eventTime || original.publishedAt,
        publishedAtIso: original.publishedAt,
        collectedAtIso: original.collectedAt,
        updatedAtIso: newUpdateTime,
        nowIso,
        category: original.category,
        headline: `${incoming.headlineEn} ${incoming.headlineAr}`,
        summary: `${incoming.summaryEn} ${incoming.summaryAr}`,
        eventLifecycle: original.eventLifecycle === 'resolved' ? 'developing' : 'developing',
        isExceptionalEvent: Boolean(original.isExceptionalEvent || incoming.isExceptionalEvent),
        isDuplicateCoverage: false,
        hasNewDevelopment: true,
      });

      if (!alreadyLogged) {
        existingDevs.push({
          id: `dev-${incoming.id}-${existingDevs.length}`,
          headlineEn: incoming.headlineEn,
          headlineAr: incoming.headlineAr,
          summaryEn: incoming.summaryEn,
          summaryAr: incoming.summaryAr,
          eventTime: incEventTime,
          publishedAt: incoming.publishedAt,
          discoveredAt: incDiscoveredAt,
          sourceName: incoming.references[0]?.sourceName || 'Verified Feed',
          sourceUrl: incomingRefUrl,
          isNewDevelopment: true,
          priorityScoreAtTime: reassessed.priorityScore,
          priorityTierAtTime: reassessed.priorityTier,
        });
      }

      working[matchedIdx] = {
        ...original,
        // Surface the latest significant development while preserving all original timestamps!
        headlineEn: incoming.headlineEn || original.headlineEn,
        headlineAr: incoming.headlineAr || original.headlineAr,
        summaryEn: incoming.summaryEn || original.summaryEn,
        summaryAr: incoming.summaryAr || original.summaryAr,
        keyPointsEn:
          incoming.keyPointsEn.length > 0 ? incoming.keyPointsEn : original.keyPointsEn,
        keyPointsAr:
          incoming.keyPointsAr.length > 0 ? incoming.keyPointsAr : original.keyPointsAr,
        // Original timestamps strictly preserved:
        eventTime: original.eventTime || original.publishedAt,
        publishedAt: original.publishedAt,
        collectedAt: original.collectedAt,
        // Update Time advances ONLY on genuine new development:
        updatedAt: newUpdateTime,
        priorityScore: reassessed.priorityScore,
        priorityTier: reassessed.priorityTier,
        eventLifecycle: reassessed.eventLifecycle,
        isExceptionalEvent: reassessed.isExceptionalEvent,
        isDuplicateCoverage: false,
        priorityReason: `Updated (${existingDevs.length} linked reports) · ${reassessed.reasonTag}`,
        references: mergedRefs,
        developments: existingDevs.slice(-12),
      };
    } else {
      // Rule 7: Repeated/translated/republished coverage -> attach source record, NEVER advance updatedAt or boost priority!
      if (!alreadyLogged) {
        existingDevs.push({
          id: `dev-dup-${incoming.id}-${existingDevs.length}`,
          headlineEn: incoming.headlineEn,
          headlineAr: incoming.headlineAr,
          summaryEn: incoming.summaryEn,
          summaryAr: incoming.summaryAr,
          eventTime: incEventTime,
          publishedAt: incoming.publishedAt,
          discoveredAt: incDiscoveredAt,
          sourceName: incoming.references[0]?.sourceName || 'Verified Feed',
          sourceUrl: incomingRefUrl,
          isNewDevelopment: false,
          priorityScoreAtTime: original.priorityScore,
          priorityTierAtTime: original.priorityTier,
        });
      }

      working[matchedIdx] = {
        ...original,
        // Keep original priorityScore, priorityTier, eventTime, publishedAt, collectedAt, updatedAt completely unchanged
        references: mergedRefs,
        developments: existingDevs.slice(-12),
      };
    }
  }

  return reassessQueuePriorities(working, nowIso);
}

/**
 * Rule 8: Dynamically reassesses every story's priority against the current clock
 * so stories decay smoothly as they age, lose relevance, or are marked resolved.
 */
export function reassessQueuePriorities(
  articles: NewsArticle[],
  nowIso: string = new Date().toISOString()
): NewsArticle[] {
  return articles.map((article) => {
    const latestGenuineDev = [...(article.developments || [])]
      .reverse()
      .find((d) => d.isNewDevelopment);
    const hasFollowUpDev = Boolean(
      article.developments &&
        article.developments.filter((d) => d.isNewDevelopment).length > 1
    );

    const evaluated = evaluateArticlePriority({
      sourceKinds: article.references.map((r) => r.kind),
      referenceCount: article.references.length,
      eventTimeIso: article.eventTime || article.publishedAt,
      publishedAtIso: article.publishedAt,
      collectedAtIso: article.collectedAt,
      updatedAtIso:
        (hasFollowUpDev && latestGenuineDev?.eventTime) ||
        article.updatedAt ||
        article.publishedAt,
      nowIso,
      category: article.category,
      headline: `${article.headlineEn} ${article.headlineAr}`,
      summary: `${article.summaryEn} ${article.summaryAr}`,
      eventLifecycle: article.eventLifecycle,
      isExceptionalEvent: article.isExceptionalEvent,
      isDuplicateCoverage: article.isDuplicateCoverage,
      hasNewDevelopment: hasFollowUpDev,
    });

    // Preserve explicit custom editorial reason unless priority tier or lifecycle shifted
    const tierChanged = evaluated.priorityTier !== article.priorityTier;
    const lifecycleChanged = evaluated.eventLifecycle !== article.eventLifecycle;

    return {
      ...article,
      eventTime: evaluated.eventTime,
      publishedAt: evaluated.publishedAt,
      collectedAt: evaluated.collectedAt,
      updatedAt: article.updatedAt || evaluated.updatedAt,
      priorityScore: evaluated.priorityScore,
      priorityTier: evaluated.priorityTier,
      eventLifecycle: evaluated.eventLifecycle,
      isExceptionalEvent: evaluated.isExceptionalEvent,
      priorityReason:
        tierChanged || lifecycleChanged || !article.priorityReason
          ? evaluated.reasonTag
          : article.priorityReason,
    };
  });
}

export function formatTimestampReadable(iso?: string): string {
  const ms = parseIsoSafe(iso);
  if (ms === null) return '—';
  const d = new Date(ms);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
