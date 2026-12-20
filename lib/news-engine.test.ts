import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultCarouselSlides,
  classifyPriorityTier,
  computePriorityScore,
  detectSourceKind,
  filterArticles,
  formatCountdown,
  formatTelegramDigest,
  formatTelegramMessage,
  getNextSweepTimestamp,
  isSafeHttpUrl,
  normalizePriorityScore,
  promoteScrapedItemToArticle,
  sanitizeReferences,
  sortStoriesByPriority,
} from './news-engine';
import {
  buildFeedCandidatesForSource,
  parseRssXml,
  stripHtmlTags,
} from './live-fetcher';
import { DEFAULT_SOURCES } from './seed-data';
import type { NewsArticle } from './types';

const TEST_ARTICLES: NewsArticle[] = [
  {
    id: 'test-cabinet-1',
    headlineEn: 'Egyptian Cabinet Approves Red Sea Logistics Package',
    headlineAr: 'مجلس الوزراء المصري يقر حزمة لوجستية للبحر الأحمر',
    summaryEn: 'Cabinet approved new customs facilitation measures.',
    summaryAr: 'وافق مجلس الوزراء على تيسيرات جمركية جديدة.',
    keyPointsEn: ['48-hour clearance target', 'SCZONE coordination'],
    keyPointsAr: ['الإفراج خلال 48 ساعة', 'تنسيق المنطقة الاقتصادية'],
    category: 'Egypt Policy',
    regionTag: 'Cairo · Egypt',
    publishedAt: '2026-12-15T12:00:00.000Z',
    collectedAt: '2026-12-15T12:15:00.000Z',
    priorityScore: 10,
    priorityTier: 'urgent',
    priorityReason: 'Official Cabinet release corroborated by Reuters Arabic',
    references: [
      {
        title: 'Cabinet Statement',
        sourceName: 'Egyptian Cabinet Portal',
        url: 'https://www.cabinet.gov.eg/',
        kind: 'government',
      },
    ],
    workflowStatus: 'new',
  },
  {
    id: 'test-suez-2',
    headlineEn: 'Suez Canal Records Higher Container Transits',
    headlineAr: 'قناة السويس تسجل ارتفاعاً في عبور سفن الحاويات',
    summaryEn: 'Container liners resumed selected eastbound routes.',
    summaryAr: 'استأنفت خطوط حاويات رحلاتها عبر المجرى الملاحي.',
    keyPointsEn: ['Three feeder lines returned'],
    keyPointsAr: ['عودة ثلاثة خطوط ملاحية'],
    category: 'Maritime & Trade',
    regionTag: 'Suez · Red Sea',
    publishedAt: '2026-12-15T10:00:00.000Z',
    collectedAt: '2026-12-15T12:15:00.000Z',
    priorityScore: 9,
    priorityTier: 'urgent',
    priorityReason: 'Regional trade impact',
    references: [
      {
        title: 'Reuters Maritime Report',
        sourceName: 'Reuters Arabic',
        url: 'https://www.reuters.com/ar/',
        kind: 'wire_agency',
      },
    ],
    workflowStatus: 'ready',
  },
  {
    id: 'test-energy-3',
    headlineEn: 'Regional Solar Grid Synchronization Milestone',
    headlineAr: 'تقدم جديد في مشروع الربط الكهربائي الإقليمي',
    summaryEn: 'High-voltage converter tests progressed.',
    summaryAr: 'تقدمت اختبارات محطات التحويل عالية الجهد.',
    keyPointsEn: ['1,500 MW phase one'],
    keyPointsAr: ['المرحلة الأولى 1500 ميجاوات'],
    category: 'Energy',
    regionTag: 'Egypt · Saudi Arabia',
    publishedAt: '2026-12-15T06:00:00.000Z',
    collectedAt: '2026-12-15T12:15:00.000Z',
    priorityScore: 6,
    priorityTier: 'high',
    priorityReason: 'Strategic energy grid link',
    references: [
      {
        title: 'Al Jazeera Energy Brief',
        sourceName: 'Al Jazeera Net',
        url: 'https://www.ajnet.me/',
        kind: 'broadcast',
      },
    ],
    workflowStatus: 'posted',
  },
];

test('isSafeHttpUrl allows public news/government URLs and blocks unsafe schemes or private hosts', () => {
  assert.equal(isSafeHttpUrl('https://www.reuters.com/ar/'), true);
  assert.equal(isSafeHttpUrl('https://www.ajnet.me/'), true);
  assert.equal(isSafeHttpUrl('https://www.cabinet.gov.eg/'), true);
  assert.equal(
    isSafeHttpUrl('https://www.facebook.com/share/1CNmqPs7cT/?mibextid=wwXIfr'),
    true
  );

  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('http://localhost:3000/admin'), false);
  assert.equal(isSafeHttpUrl('http://127.0.0.1/secret'), false);
  assert.equal(isSafeHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeHttpUrl('http://192.168.1.10/router'), false);
});

test('detectSourceKind classifies government, facebook, wire, and broadcast domains accurately', () => {
  assert.equal(detectSourceKind('https://www.cabinet.gov.eg/'), 'government');
  assert.equal(
    detectSourceKind('https://www.facebook.com/share/1CNmqPs7cT/?mibextid=wwXIfr'),
    'facebook_official'
  );
  assert.equal(detectSourceKind('https://www.reuters.com/ar/'), 'wire_agency');
  assert.equal(detectSourceKind('https://www.ajnet.me/'), 'broadcast');
});

test('computePriorityScore ranks corroborated official breaking news above older regional items', () => {
  const now = '2026-12-15T22:00:00.000Z';
  const urgentScore = computePriorityScore({
    sourceKinds: ['government', 'wire_agency'],
    referenceCount: 3,
    publishedAtIso: '2026-12-15T21:15:00.000Z',
    nowIso: now,
    category: 'Egypt Policy',
    headline: 'Egyptian Cabinet announces emergency Suez customs package',
  });

  const standardScore = computePriorityScore({
    sourceKinds: ['regional_press'],
    referenceCount: 1,
    publishedAtIso: '2026-12-14T08:00:00.000Z',
    nowIso: now,
    category: 'Energy',
    headline: 'Local municipal solar lighting conference concludes',
  });

  assert.ok(urgentScore >= 8 && urgentScore <= 10);
  assert.ok(standardScore >= 1 && standardScore <= 4);
  assert.ok(urgentScore > standardScore);
  assert.equal(classifyPriorityTier(urgentScore), 'urgent');
  assert.equal(classifyPriorityTier(6), 'high');
  assert.equal(classifyPriorityTier(standardScore), 'standard');
  assert.equal(normalizePriorityScore(95), 10);
  assert.equal(normalizePriorityScore(64), 6);
  assert.equal(normalizePriorityScore(3), 3);
});

test('sortStoriesByPriority and filterArticles filter by tier, workflow status, and query', () => {
  const sorted = sortStoriesByPriority(TEST_ARTICLES);
  assert.ok(sorted[0].priorityScore >= sorted[1].priorityScore);

  const urgentOnly = filterArticles(TEST_ARTICLES, {
    search: '',
    tier: 'urgent',
    category: 'all',
    sourceDomain: 'all',
  });
  assert.equal(urgentOnly.length, 2);

  const readyOnly = filterArticles(TEST_ARTICLES, {
    search: '',
    tier: 'all',
    category: 'all',
    sourceDomain: 'all',
    status: 'ready',
  });
  assert.equal(readyOnly.length, 1);
  assert.equal(readyOnly[0].id, 'test-suez-2');
});

test('schedule countdown calculates next 1h, 6h, 12h, and 24h sweep timestamps accurately', () => {
  const now = Date.parse('2026-12-15T12:00:00.000Z');
  const last = '2026-12-15T10:00:00.000Z';

  assert.equal(getNextSweepTimestamp(last, 1, now), Date.parse('2026-12-15T13:00:00.000Z'));
  assert.equal(getNextSweepTimestamp(last, 6, now), Date.parse('2026-12-15T16:00:00.000Z'));
  assert.equal(getNextSweepTimestamp(last, 12, now), Date.parse('2026-12-15T22:00:00.000Z'));
  assert.equal(getNextSweepTimestamp(last, 24, now), Date.parse('2026-12-16T10:00:00.000Z'));
  assert.equal(getNextSweepTimestamp(last, 0, now), null);
  assert.equal(formatCountdown(4 * 3_600_000 + 5 * 60_000 + 9_000), '04:05:09');
});

test('buildDefaultCarouselSlides outputs 1 slide for single format and 5 slides for carousel format', () => {
  const sample = TEST_ARTICLES[0];
  const single = buildDefaultCarouselSlides(sample, 'en', 'single');
  assert.equal(single.length, 1);
  assert.equal(single[0].headline, sample.headlineEn);

  const carouselAr = buildDefaultCarouselSlides(sample, 'ar', 'carousel');
  assert.equal(carouselAr.length, 5);
  assert.equal(carouselAr[0].headline, sample.headlineAr);
  assert.equal(carouselAr[carouselAr.length - 1].role, 'sources');
});

test('Telegram formatter includes verified source links and sanitizeReferences strips unsafe URLs', () => {
  const sample = TEST_ARTICLES[0];
  const msg = formatTelegramMessage(sample, 'en', true);
  assert.ok(msg.includes('https://www.cabinet.gov.eg/'));
  assert.ok(msg.includes(sample.headlineEn));

  const digest = formatTelegramDigest(TEST_ARTICLES, 'ar', 3, true);
  assert.ok(digest.includes('Middle East Scope | MES'));
  assert.ok(digest.includes('[10/10]'));
  assert.ok(digest.includes('1.'));
  assert.ok(digest.includes('3.'));

  const cleaned = sanitizeReferences([
    { title: 'Good', sourceName: 'Cabinet', url: 'https://www.cabinet.gov.eg/', kind: 'government' },
    { title: 'Bad', sourceName: 'XSS', url: 'javascript:alert(1)', kind: 'regional_press' },
    { title: 'Dup', sourceName: 'Cabinet', url: 'https://www.cabinet.gov.eg/', kind: 'government' },
  ]);
  assert.equal(cleaned.length, 1);
});

test('stripHtmlTags and parseRssXml parse live RSS XML with CDATA and reject unsafe URLs', () => {
  assert.equal(stripHtmlTags('<p>Hello &amp; <b>Cairo</b></p>'), 'Hello & Cairo');

  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel>
    <item>
      <title><![CDATA[مجلس الوزراء المصري يبحث تطوير الموانئ]]></title>
      <link>https://www.cabinet.gov.eg/News/Details/12345</link>
      <pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate>
      <description><![CDATA[<p>تفاصيل الاجتماع الأسبوعي لمجلس الوزراء.</p>]]></description>
      <source url="https://www.cabinet.gov.eg">Egyptian Cabinet</source>
    </item>
    <item>
      <title>Unsafe Link Item</title>
      <link>javascript:alert(1)</link>
    </item>
  </channel></rss>`;

  const parsed = parseRssXml(sampleXml, DEFAULT_SOURCES[0]);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'مجلس الوزراء المصري يبحث تطوير الموانئ');
  assert.equal(parsed[0].url, 'https://www.cabinet.gov.eg/News/Details/12345');
  assert.equal(parsed[0].description, 'تفاصيل الاجتماع الأسبوعي لمجلس الوزراء.');
  assert.equal(parsed[0].sourceName, DEFAULT_SOURCES[0].name);
  assert.equal(parsed[0].publisherName, 'Egyptian Cabinet');
});

test('buildFeedCandidatesForSource routes Al Jazeera, Reuters, Cabinet, and Facebook cleanly', () => {
  const ajCandidates = buildFeedCandidatesForSource(DEFAULT_SOURCES[3]);
  assert.equal(ajCandidates[0].method, 'direct_rss');
  assert.ok(ajCandidates[0].url.includes('aljazeera.net'));

  const reutersCandidates = buildFeedCandidatesForSource(DEFAULT_SOURCES[2]);
  assert.equal(reutersCandidates[0].method, 'news_index_rss');
  assert.ok(reutersCandidates[0].url.includes('reuters.com/ar'));

  const fbCandidates = buildFeedCandidatesForSource(DEFAULT_SOURCES[1]);
  assert.equal(fbCandidates[0].method, 'official_search_index');
});

test('promoteScrapedItemToArticle turns a raw scraped item into a studio-ready article without fake images', () => {
  const article = promoteScrapedItemToArticle({
    id: 'raw-1',
    title: 'مجلس الوزراء يعتمد تسهيلات استثمارية جديدة',
    description: 'تفاصيل القرار الرسمي الصادر اليوم.',
    url: 'https://www.cabinet.gov.eg/News/Details/999',
    publishedAt: '2026-12-16T08:00:00.000Z',
    sourceId: 'src-cabinet-eg',
    sourceName: 'Egyptian Cabinet Portal',
    publisherName: 'رئاسة مجلس الوزراء',
    sourceKind: 'government',
  });

  assert.equal(article.workflowStatus, 'drafted');
  assert.equal(article.imageUrl, undefined);
  assert.equal(article.references.length, 1);
  assert.equal(article.references[0].url, 'https://www.cabinet.gov.eg/News/Details/999');
});
