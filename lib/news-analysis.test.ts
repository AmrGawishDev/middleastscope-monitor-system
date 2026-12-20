import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findRelatedQueueStories,
  formatAnalysisAsBrief,
  normalizeNewsAnalysis,
} from './news-analysis';
import type { NewsArticle } from './types';

const SAMPLE_QUEUE: NewsArticle[] = [
  {
    id: 'art-suez-1',
    headlineEn: 'Suez Canal Authority Announces Container Transit Incentive Renewal',
    headlineAr: 'هيئة قناة السويس تعلن تجديد حوافز عبور سفن الحاويات',
    summaryEn: 'Egypt renewed maritime fee incentives for Red Sea shipping lines.',
    summaryAr: 'جددت مصر حوافز رسوم العبور لخطوط الملاحة في البحر الأحمر.',
    keyPointsEn: ['15% rebate extended'],
    keyPointsAr: ['تمديد خصم 15%'],
    category: 'Maritime & Trade',
    regionTag: 'Suez · Red Sea',
    publishedAt: '2026-12-10T09:00:00.000Z',
    collectedAt: '2026-12-10T09:15:00.000Z',
    priorityScore: 8,
    priorityTier: 'urgent',
    priorityReason: 'Official Suez statement',
    references: [
      {
        title: 'SCA Release',
        sourceName: 'Egyptian Cabinet Portal',
        url: 'https://www.cabinet.gov.eg/',
        kind: 'government',
      },
    ],
  },
  {
    id: 'art-suez-2',
    headlineEn: 'Red Sea Shipping Traffic Shows Gradual Recovery Through Suez Canal',
    headlineAr: 'تعافٍ تدريجي لحركة الملاحة في البحر الأحمر عبر قناة السويس',
    summaryEn: 'Major container liners resumed eastbound transits through Suez.',
    summaryAr: 'استأنفت خطوط حاويات رئيسية رحلاتها عبر قناة السويس.',
    keyPointsEn: ['Three carriers returned'],
    keyPointsAr: ['عودة ثلاث شركات ملاحية'],
    category: 'Maritime & Trade',
    regionTag: 'Suez · Red Sea',
    publishedAt: '2026-12-16T11:00:00.000Z',
    collectedAt: '2026-12-16T11:10:00.000Z',
    priorityScore: 9,
    priorityTier: 'urgent',
    priorityReason: 'Corroborated maritime shift',
    references: [
      {
        title: 'Reuters Maritime',
        sourceName: 'Reuters Arabic',
        url: 'https://www.reuters.com/ar/',
        kind: 'wire_agency',
      },
    ],
  },
  {
    id: 'art-unrelated-3',
    headlineEn: 'Regional Agricultural Water Desalination Workshop Opens in Amman',
    headlineAr: 'افتتاح ورشة عمل إقليمية لتحلية مياه الزراعة في عمان',
    summaryEn: 'Technical delegates reviewed solar desalination pilots.',
    summaryAr: 'ناقش خبراء مشروعات تحلية المياه بالطاقة الشمسية.',
    keyPointsEn: ['Solar desalination pilot'],
    keyPointsAr: ['مشروع تحلية المياه بالطاقة الشمسية'],
    category: 'Energy',
    regionTag: 'Jordan · Levant',
    publishedAt: '2026-12-15T07:00:00.000Z',
    collectedAt: '2026-12-15T07:20:00.000Z',
    priorityScore: 4,
    priorityTier: 'standard',
    priorityReason: 'Technical summit',
    references: [
      {
        title: 'Amman Press',
        sourceName: 'Al Jazeera Net',
        url: 'https://www.ajnet.me/',
        kind: 'broadcast',
      },
    ],
  },
];

test('findRelatedQueueStories links related earlier stories chronologically and excludes target', () => {
  const related = findRelatedQueueStories(SAMPLE_QUEUE[1], SAMPLE_QUEUE, 5);
  assert.equal(related.length, 1);
  assert.equal(related[0].id, 'art-suez-1');
});

test('normalizeNewsAnalysis sanitizes all 7 mechanisms and filters unknown linkedArticleIds', () => {
  const normalized = normalizeNewsAnalysis(
    {
      classification: {
        countries: ['Egypt', 'Egypt', 'Yemen'],
        topic: 'Red Sea Maritime Corridor Recovery',
        partiesInvolved: ['Suez Canal Authority', 'Global Shipping Alliances'],
        eventNature: 'Economic',
      },
      strategicSignificance: {
        importanceSummary: 'Restores critical foreign currency inflows and trade leverage.',
        balanceOfPowerImpact: 'Strengthens Egypt transit centrality between Europe and Asia.',
        internationalRelationsImpact: 'Eases maritime supply-chain friction with EU and Asian partners.',
      },
      sourceVerification: {
        originalSources: ['Suez Canal Authority', 'Reuters Maritime Desk'],
        relayedOutlets: ['Regional Trade Bulletins'],
        diversityRating: 'High',
        verificationNotes: 'Corroborated across official authority statement and wire tracking data.',
      },
      narrativeAnalysis: {
        perspectives: [
          { actor: 'Egyptian Authorities', framing: 'Emphasizes corridor safety and incentive effectiveness.' },
          { actor: 'Shipping Insurers', framing: 'Remains cautious pending sustained risk reduction.' },
        ],
        areasOfAgreement: ['Eastbound container transits increased this week.'],
        areasOfDisagreement: ['Timeline for full pre-crisis traffic restoration.'],
        neutralityNote: 'Both institutional optimism and insurer caution are presented equally.',
      },
      historicalContext: {
        background: 'Red Sea routing disruptions since late 2023 reshaped global container flows.',
        linkedPrecedents: [
          {
            period: 'Nov 2023',
            event: 'Red Sea shipping rerouting around Cape of Good Hope',
            connection: 'Created the traffic baseline this recovery is measured against.',
          },
        ],
      },
      impactAssessment: {
        local: 'Supports Suez Canal revenue recovery.',
        regional: 'Boosts East Mediterranean transshipment hubs.',
        international: 'Lowers Asia-Europe container lead times.',
        political: 'Reinforces Cairo diplomatic posture on maritime security.',
        economic: 'Gradual easing of maritime freight surcharges.',
        security: 'Sustained naval escort coordination remains necessary.',
      },
      eventMonitoring: {
        eventThreadTitle: 'Red Sea & Suez Maritime Normalization',
        monitoringStatus: 'Stabilizing',
        linkedArticleIds: ['art-suez-1', 'non-existent-id'],
        timeline: [
          {
            date: '2026-12-10',
            development: 'Transit fee incentives renewed.',
            source: 'Egyptian Cabinet Portal',
            linkedArticleId: 'art-suez-1',
          },
          {
            date: '2026-12-16',
            development: 'Selected container liners resumed Suez transits.',
            source: 'Reuters Arabic',
            linkedArticleId: 'fake-id-should-strip',
          },
        ],
        watchpoints: ['Monthly Suez Canal revenue figures', 'War-risk insurance premium adjustments'],
      },
    },
    {
      articleId: 'art-suez-2',
      language: 'en',
      allowedRelatedIds: ['art-suez-1'],
      modelUsed: 'gemini-3.5-flash-lite',
    }
  );

  assert.deepEqual(normalized.classification.countries, ['Egypt', 'Yemen']);
  assert.equal(normalized.classification.eventNature, 'Economic');
  assert.equal(normalized.sourceVerification.diversityRating, 'High');
  assert.equal(normalized.narrativeAnalysis.perspectives.length, 2);
  assert.equal(normalized.historicalContext.linkedPrecedents.length, 1);
  assert.deepEqual(normalized.eventMonitoring.linkedArticleIds, ['art-suez-1']);
  assert.equal(normalized.eventMonitoring.timeline[0].linkedArticleId, 'art-suez-1');
  assert.equal(normalized.eventMonitoring.timeline[1].linkedArticleId, undefined);

  const brief = formatAnalysisAsBrief(SAMPLE_QUEUE[1], normalized);
  assert.ok(brief.includes('Middle East Scope | MES'));
  assert.ok(brief.includes('1. News Classification:'));
  assert.ok(brief.includes('7. Continuous Event Monitoring:'));
  assert.ok(brief.includes('Red Sea & Suez Maritime Normalization'));
});
