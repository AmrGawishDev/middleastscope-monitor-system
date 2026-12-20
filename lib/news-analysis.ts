import type {
  EventNature,
  EventTimelineEntry,
  HistoricalPrecedent,
  LanguageMode,
  MonitoringStatus,
  NarrativePerspective,
  NewsAnalysis,
  NewsArticle,
  SourceDiversityRating,
} from './types';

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
  'says',
  'said',
  'new',
  'news',
  'middle',
  'east',
  'regional',
  'في',
  'من',
  'على',
  'إلى',
  'عن',
  'مع',
  'أن',
  'بعد',
  'حول',
  'خلال',
  'بين',
  'الشرق',
  'الأوسط',
]);

const VALID_EVENT_NATURES: EventNature[] = [
  'Political',
  'Military',
  'Economic',
  'Diplomatic',
  'Security',
];

const VALID_DIVERSITY: SourceDiversityRating[] = ['High', 'Moderate', 'Single-Source'];

const VALID_MONITORING_STATUS: MonitoringStatus[] = [
  'Emerging',
  'Escalating',
  'Ongoing',
  'Stabilizing',
];

function tokenizeText(input: string): Set<string> {
  const cleaned = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(cleaned);
}

/**
 * Finds related previously collected stories in the workspace queue so Mechanism #7
 * (Continuous Event Monitoring) can link new developments to earlier reports chronologically.
 */
export function findRelatedQueueStories(
  target: NewsArticle,
  allArticles: NewsArticle[],
  maxResults: number = 5
): NewsArticle[] {
  const targetTokens = tokenizeText(
    `${target.headlineEn} ${target.headlineAr} ${target.summaryEn} ${target.summaryAr} ${target.regionTag}`
  );
  const targetRegion = target.regionTag.toLowerCase();

  const scored: Array<{ article: NewsArticle; score: number }> = [];

  for (const candidate of allArticles) {
    if (!candidate || candidate.id === target.id) continue;

    let score = 0;
    if (candidate.category === target.category) {
      score += 2;
    }
    if (
      targetRegion &&
      candidate.regionTag &&
      (candidate.regionTag.toLowerCase().includes(targetRegion) ||
        targetRegion.includes(candidate.regionTag.toLowerCase()))
    ) {
      score += 2;
    }

    const candidateTokens = tokenizeText(
      `${candidate.headlineEn} ${candidate.headlineAr} ${candidate.summaryEn} ${candidate.summaryAr} ${candidate.regionTag}`
    );

    let overlap = 0;
    for (const tok of targetTokens) {
      if (candidateTokens.has(tok)) overlap++;
    }
    score += Math.min(8, overlap * 1.5);

    if (score >= 3) {
      scored.push({ article: candidate, score });
    }
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return Date.parse(a.article.publishedAt) - Date.parse(b.article.publishedAt);
    })
    .slice(0, maxResults)
    .map((entry) => entry.article)
    .sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
}

function asCleanString(value: unknown, fallback: string, maxLen: number = 900): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function asStringList(value: unknown, maxItems: number = 6, maxLen: number = 220): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeNewsAnalysis(
  raw: Record<string, unknown>,
  meta: {
    articleId: string;
    language: LanguageMode;
    allowedRelatedIds: string[];
    modelUsed?: string;
    generatedAt?: string;
  }
): NewsAnalysis {
  const isAr = meta.language === 'ar';
  const cls = (raw.classification ?? {}) as Record<string, unknown>;
  const sig = (raw.strategicSignificance ?? {}) as Record<string, unknown>;
  const src = (raw.sourceVerification ?? {}) as Record<string, unknown>;
  const nar = (raw.narrativeAnalysis ?? {}) as Record<string, unknown>;
  const hist = (raw.historicalContext ?? {}) as Record<string, unknown>;
  const imp = (raw.impactAssessment ?? {}) as Record<string, unknown>;
  const mon = (raw.eventMonitoring ?? {}) as Record<string, unknown>;

  const rawNature = String(cls.eventNature || '');
  const eventNature: EventNature = VALID_EVENT_NATURES.includes(rawNature as EventNature)
    ? (rawNature as EventNature)
    : 'Political';

  const rawDiversity = String(src.diversityRating || '');
  const diversityRating: SourceDiversityRating = VALID_DIVERSITY.includes(
    rawDiversity as SourceDiversityRating
  )
    ? (rawDiversity as SourceDiversityRating)
    : 'Moderate';

  const rawStatus = String(mon.monitoringStatus || '');
  const monitoringStatus: MonitoringStatus = VALID_MONITORING_STATUS.includes(
    rawStatus as MonitoringStatus
  )
    ? (rawStatus as MonitoringStatus)
    : 'Ongoing';

  const perspectives: NarrativePerspective[] = Array.isArray(nar.perspectives)
    ? nar.perspectives
        .slice(0, 5)
        .map((p) => {
          const obj = (p ?? {}) as Record<string, unknown>;
          return {
            actor: asCleanString(obj.actor, '', 120),
            framing: asCleanString(obj.framing, '', 420),
          };
        })
        .filter((p) => p.actor && p.framing)
    : [];

  const linkedPrecedents: HistoricalPrecedent[] = Array.isArray(hist.linkedPrecedents)
    ? hist.linkedPrecedents
        .slice(0, 5)
        .map((p) => {
          const obj = (p ?? {}) as Record<string, unknown>;
          return {
            period: asCleanString(obj.period, '', 80),
            event: asCleanString(obj.event, '', 200),
            connection: asCleanString(obj.connection, '', 360),
          };
        })
        .filter((p) => p.event && p.connection)
    : [];

  const allowedSet = new Set(meta.allowedRelatedIds);

  const timeline: EventTimelineEntry[] = Array.isArray(mon.timeline)
    ? mon.timeline
        .slice(0, 8)
        .map((t) => {
          const obj = (t ?? {}) as Record<string, unknown>;
          const candidateId =
            typeof obj.linkedArticleId === 'string' && allowedSet.has(obj.linkedArticleId.trim())
              ? obj.linkedArticleId.trim()
              : undefined;
          return {
            date: asCleanString(obj.date, '', 60),
            development: asCleanString(obj.development, '', 360),
            ...(typeof obj.source === 'string' && obj.source.trim()
              ? { source: obj.source.trim().slice(0, 120) }
              : {}),
            ...(candidateId ? { linkedArticleId: candidateId } : {}),
          };
        })
        .filter((t) => t.date && t.development)
    : [];

  const linkedArticleIds = Array.isArray(mon.linkedArticleIds)
    ? Array.from(
        new Set(
          mon.linkedArticleIds
            .filter((id): id is string => typeof id === 'string' && allowedSet.has(id.trim()))
            .map((id) => id.trim())
        )
      )
    : [];

  return {
    articleId: meta.articleId,
    language: meta.language,
    generatedAt: meta.generatedAt ?? new Date().toISOString(),
    modelUsed: meta.modelUsed,
    classification: {
      countries: asStringList(cls.countries, 6, 80),
      topic: asCleanString(cls.topic, isAr ? 'تطورات إقليمية' : 'Regional Developments', 160),
      partiesInvolved: asStringList(cls.partiesInvolved, 8, 120),
      eventNature,
    },
    strategicSignificance: {
      importanceSummary: asCleanString(sig.importanceSummary, '', 700),
      balanceOfPowerImpact: asCleanString(sig.balanceOfPowerImpact, '', 600),
      internationalRelationsImpact: asCleanString(sig.internationalRelationsImpact, '', 600),
    },
    sourceVerification: {
      originalSources: asStringList(src.originalSources, 6, 140),
      relayedOutlets: asStringList(src.relayedOutlets, 6, 140),
      diversityRating,
      verificationNotes: asCleanString(src.verificationNotes, '', 700),
    },
    narrativeAnalysis: {
      perspectives,
      areasOfAgreement: asStringList(nar.areasOfAgreement, 5, 260),
      areasOfDisagreement: asStringList(nar.areasOfDisagreement, 5, 260),
      neutralityNote: asCleanString(
        nar.neutralityNote,
        isAr
          ? 'يعرض هذا التحليل الروايات المتعددة بحياد تحريري دون تبني أي موقف سياسي.'
          : 'This assessment presents competing narratives neutrally without endorsing any political framing.',
        360
      ),
    },
    historicalContext: {
      background: asCleanString(hist.background, '', 750),
      linkedPrecedents,
    },
    impactAssessment: {
      local: asCleanString(imp.local, '', 420),
      regional: asCleanString(imp.regional, '', 420),
      international: asCleanString(imp.international, '', 420),
      political: asCleanString(imp.political, '', 420),
      economic: asCleanString(imp.economic, '', 420),
      security: asCleanString(imp.security, '', 420),
    },
    eventMonitoring: {
      eventThreadTitle: asCleanString(
        mon.eventThreadTitle,
        isAr ? 'مسار التطورات الجارية' : 'Ongoing Event Track',
        160
      ),
      monitoringStatus,
      linkedArticleIds,
      timeline,
      watchpoints: asStringList(mon.watchpoints, 5, 240),
    },
  };
}

export function formatAnalysisAsBrief(article: NewsArticle, analysis: NewsAnalysis): string {
  const isAr = analysis.language === 'ar';
  const headline = isAr ? article.headlineAr : article.headlineEn;

  const lines: string[] = [
    isAr
      ? `Middle East Scope | MES — التحليل الاستراتيجي الشامل`
      : `Middle East Scope | MES — 7-Point Strategic Analysis`,
    headline,
    '─'.repeat(36),
    '',
    isAr ? '1. تصنيف الخبر:' : '1. News Classification:',
    `${isAr ? 'الدول' : 'Countries'}: ${analysis.classification.countries.join(', ') || '—'}`,
    `${isAr ? 'الموضوع' : 'Topic'}: ${analysis.classification.topic}`,
    `${isAr ? 'الأطراف المعنية' : 'Parties Involved'}: ${analysis.classification.partiesInvolved.join(', ') || '—'}`,
    `${isAr ? 'طبيعة الحدث' : 'Event Nature'}: ${analysis.classification.eventNature}`,
    '',
    isAr ? '2. الأهمية السياسية والاستراتيجية:' : '2. Political & Strategic Significance:',
    analysis.strategicSignificance.importanceSummary,
    `${isAr ? 'ميزان القوى' : 'Balance of Power'}: ${analysis.strategicSignificance.balanceOfPowerImpact}`,
    `${isAr ? 'العلاقات الإقليمية والدولية' : 'Regional & International Relations'}: ${analysis.strategicSignificance.internationalRelationsImpact}`,
    '',
    isAr ? '3. التحقق من المصادر:' : '3. Source Verification:',
    `${isAr ? 'المصادر الأصلية' : 'Original Sources'}: ${analysis.sourceVerification.originalSources.join(', ') || '—'}`,
    `${isAr ? 'المنصات الناقلة' : 'Relayed Outlets'}: ${analysis.sourceVerification.relayedOutlets.join(', ') || '—'}`,
    `${isAr ? 'تنوع المصادر' : 'Source Diversity'}: ${analysis.sourceVerification.diversityRating}`,
    analysis.sourceVerification.verificationNotes,
    '',
    isAr ? '4. تحليل الروايات:' : '4. Narrative Analysis:',
    ...analysis.narrativeAnalysis.perspectives.map((p) => `• ${p.actor}: ${p.framing}`),
    `${isAr ? 'نقاط الاتفاق' : 'Agreement'}: ${analysis.narrativeAnalysis.areasOfAgreement.join(' | ') || '—'}`,
    `${isAr ? 'نقاط الاختلاف' : 'Disagreement'}: ${analysis.narrativeAnalysis.areasOfDisagreement.join(' | ') || '—'}`,
    analysis.narrativeAnalysis.neutralityNote,
    '',
    isAr ? '5. السياق التاريخي والسياسي:' : '5. Historical & Political Context:',
    analysis.historicalContext.background,
    ...analysis.historicalContext.linkedPrecedents.map(
      (p) => `• [${p.period}] ${p.event} — ${p.connection}`
    ),
    '',
    isAr ? '6. تقييم التداعيات:' : '6. Impact Assessment:',
    `${isAr ? 'محلياً' : 'Local'}: ${analysis.impactAssessment.local}`,
    `${isAr ? 'إقليمياً' : 'Regional'}: ${analysis.impactAssessment.regional}`,
    `${isAr ? 'دولياً' : 'International'}: ${analysis.impactAssessment.international}`,
    `${isAr ? 'سياسياً' : 'Political'}: ${analysis.impactAssessment.political}`,
    `${isAr ? 'اقتصادياً' : 'Economic'}: ${analysis.impactAssessment.economic}`,
    `${isAr ? 'أمنياً' : 'Security'}: ${analysis.impactAssessment.security}`,
    '',
    isAr ? '7. المتابعة المستمرة والخط الزمني:' : '7. Continuous Event Monitoring:',
    `${analysis.eventMonitoring.eventThreadTitle} (${analysis.eventMonitoring.monitoringStatus})`,
    ...analysis.eventMonitoring.timeline.map((t) => `• ${t.date}: ${t.development}`),
    ...(analysis.eventMonitoring.watchpoints.length > 0
      ? [
          `${isAr ? 'مؤشرات المتابعة' : 'Watchpoints'}: ${analysis.eventMonitoring.watchpoints.join(' | ')}`,
        ]
      : []),
  ];

  return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
}

export const NEWS_ANALYSIS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    classification: {
      type: 'object',
      properties: {
        countries: { type: 'array', items: { type: 'string' } },
        topic: { type: 'string' },
        partiesInvolved: { type: 'array', items: { type: 'string' } },
        eventNature: {
          type: 'string',
          enum: ['Political', 'Military', 'Economic', 'Diplomatic', 'Security'],
        },
      },
      required: ['countries', 'topic', 'partiesInvolved', 'eventNature'],
    },
    strategicSignificance: {
      type: 'object',
      properties: {
        importanceSummary: { type: 'string' },
        balanceOfPowerImpact: { type: 'string' },
        internationalRelationsImpact: { type: 'string' },
      },
      required: ['importanceSummary', 'balanceOfPowerImpact', 'internationalRelationsImpact'],
    },
    sourceVerification: {
      type: 'object',
      properties: {
        originalSources: { type: 'array', items: { type: 'string' } },
        relayedOutlets: { type: 'array', items: { type: 'string' } },
        diversityRating: {
          type: 'string',
          enum: ['High', 'Moderate', 'Single-Source'],
        },
        verificationNotes: { type: 'string' },
      },
      required: ['originalSources', 'relayedOutlets', 'diversityRating', 'verificationNotes'],
    },
    narrativeAnalysis: {
      type: 'object',
      properties: {
        perspectives: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              actor: { type: 'string' },
              framing: { type: 'string' },
            },
            required: ['actor', 'framing'],
          },
        },
        areasOfAgreement: { type: 'array', items: { type: 'string' } },
        areasOfDisagreement: { type: 'array', items: { type: 'string' } },
        neutralityNote: { type: 'string' },
      },
      required: ['perspectives', 'areasOfAgreement', 'areasOfDisagreement', 'neutralityNote'],
    },
    historicalContext: {
      type: 'object',
      properties: {
        background: { type: 'string' },
        linkedPrecedents: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              period: { type: 'string' },
              event: { type: 'string' },
              connection: { type: 'string' },
            },
            required: ['period', 'event', 'connection'],
          },
        },
      },
      required: ['background', 'linkedPrecedents'],
    },
    impactAssessment: {
      type: 'object',
      properties: {
        local: { type: 'string' },
        regional: { type: 'string' },
        international: { type: 'string' },
        political: { type: 'string' },
        economic: { type: 'string' },
        security: { type: 'string' },
      },
      required: ['local', 'regional', 'international', 'political', 'economic', 'security'],
    },
    eventMonitoring: {
      type: 'object',
      properties: {
        eventThreadTitle: { type: 'string' },
        monitoringStatus: {
          type: 'string',
          enum: ['Emerging', 'Escalating', 'Ongoing', 'Stabilizing'],
        },
        linkedArticleIds: { type: 'array', items: { type: 'string' } },
        timeline: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              date: { type: 'string' },
              development: { type: 'string' },
              source: { type: 'string' },
              linkedArticleId: { type: 'string' },
            },
            required: ['date', 'development'],
          },
        },
        watchpoints: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'eventThreadTitle',
        'monitoringStatus',
        'linkedArticleIds',
        'timeline',
        'watchpoints',
      ],
    },
  },
  required: [
    'classification',
    'strategicSignificance',
    'sourceVerification',
    'narrativeAnalysis',
    'historicalContext',
    'impactAssessment',
    'eventMonitoring',
  ],
};
