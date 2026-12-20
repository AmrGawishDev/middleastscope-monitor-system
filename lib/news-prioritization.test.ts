import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectExceptionalEvent,
  evaluateArticlePriority,
  getTimeSensitivityProfile,
  isGenuineNewDevelopment,
  mergeAndReassessStoryQueue,
  reassessQueuePriorities,
} from './news-prioritization';
import type { NewsArticle } from './types';

function makeArticle(overrides: Partial<NewsArticle>): NewsArticle {
  return {
    id: 'art-1',
    headlineEn: 'Regional Economic Ministers Hold Trade Corridor Talks in Cairo',
    headlineAr: 'وزراء الاقتصاد يعقدون محادثات حول الممر التجاري في القاهرة',
    summaryEn: 'Delegations reviewed customs integration and port infrastructure.',
    summaryAr: 'بحثت الوفود تكامل الجمارك والبنية التحتية للموانئ.',
    keyPointsEn: ['Customs alignment discussed'],
    keyPointsAr: ['مناقشة توحيد الجمارك'],
    category: 'Economy',
    regionTag: 'Cairo · Egypt',
    eventTime: '2026-12-20T08:00:00.000Z',
    publishedAt: '2026-12-20T08:30:00.000Z',
    collectedAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T08:30:00.000Z',
    priorityScore: 7,
    priorityTier: 'high',
    priorityReason: 'Regional economic talks',
    references: [
      {
        title: 'Reuters Cairo',
        sourceName: 'Reuters',
        url: 'https://www.reuters.com/cairo-trade',
        kind: 'wire_agency',
        publishedAt: '2026-12-20T08:30:00.000Z',
      },
    ],
    workflowStatus: 'new',
    ...overrides,
  };
}

test('Rule 2: Old news discovered recently is NEVER classified as Breaking News', () => {
  const now = '2026-12-20T12:00:00.000Z';
  const result = evaluateArticlePriority({
    sourceKinds: ['government', 'wire_agency'],
    referenceCount: 3,
    eventTimeIso: '2026-12-18T10:00:00.000Z', // 50 hours ago!
    publishedAtIso: '2026-12-18T11:00:00.000Z',
    collectedAtIso: '2026-12-20T11:58:00.000Z', // Discovered 2 minutes ago!
    nowIso: now,
    category: 'Regional Security',
    headline: 'Emergency security council meeting held on border coordination',
    breakingImpact: 20,
  });

  assert.notEqual(result.priorityTier, 'urgent');
  assert.ok(result.priorityScore <= 4, `Expected outdated 50h security item to be Low Priority (<=4), got ${result.priorityScore}`);
  assert.equal(result.eventLifecycle, 'outdated');
  assert.equal(result.eventTime, '2026-12-18T10:00:00.000Z');
  assert.equal(result.collectedAt, '2026-12-20T11:58:00.000Z');
});

test('Rule 4: Military/security news has tighter time-sensitivity window than long-term economic/diplomatic news', () => {
  const secProfile = getTimeSensitivityProfile('Regional Security', 'Border military clash');
  const econProfile = getTimeSensitivityProfile('Economy', 'Central bank annual GDP forecast');
  assert.ok(secProfile.breakingWindowHours < econProfile.breakingWindowHours);
  assert.ok(secProfile.staleWindowHours < econProfile.staleWindowHours);

  const now = '2026-12-20T20:00:00.000Z';
  const eventTime14hAgo = '2026-12-20T06:00:00.000Z';

  // At 14h old: military/security is past its 6h breaking window -> capped at Medium
  const secEval = evaluateArticlePriority({
    sourceKinds: ['government', 'wire_agency'],
    referenceCount: 2,
    eventTimeIso: eventTime14hAgo,
    publishedAtIso: eventTime14hAgo,
    collectedAtIso: now,
    nowIso: now,
    category: 'Regional Security',
    headline: 'Border patrol reports tense standoff near southern crossing',
    breakingImpact: 16,
  });
  assert.equal(secEval.priorityTier, 'high');
  assert.ok(secEval.priorityScore <= 7);

  // At 40h old: military/security is stale (Low), while long-term diplomacy/economy can still be Medium
  const eventTime40hAgo = '2026-12-19T04:00:00.000Z';
  const secStale = evaluateArticlePriority({
    sourceKinds: ['wire_agency'],
    referenceCount: 2,
    eventTimeIso: eventTime40hAgo,
    publishedAtIso: eventTime40hAgo,
    collectedAtIso: now,
    nowIso: now,
    category: 'Regional Security',
    headline: 'Security delegation concludes inspection tour',
    breakingImpact: 14,
  });
  const econActive = evaluateArticlePriority({
    sourceKinds: ['government', 'wire_agency'],
    referenceCount: 2,
    eventTimeIso: eventTime40hAgo,
    publishedAtIso: eventTime40hAgo,
    collectedAtIso: now,
    nowIso: now,
    category: 'Economy',
    headline: 'Egypt Central Bank and IMF agree on medium-term inflation framework',
    breakingImpact: 16,
  });
  assert.equal(secStale.priorityTier, 'standard');
  assert.equal(econActive.priorityTier, 'high');
});

test('Rule 5: Exceptional events (war outbreak, military attack, maritime navigation threat) auto-classify as Breaking while active, but NOT when outdated or resolved', () => {
  assert.equal(detectExceptionalEvent('Ballistic missile attack hits port near Red Sea').isExceptional, true);
  assert.equal(detectExceptionalEvent('إغلاق مضيق هرمز وتهديد الملاحة الدولية').isExceptional, true);
  assert.equal(detectExceptionalEvent('Outbreak of war declared along northern border').isExceptional, true);
  assert.equal(detectExceptionalEvent('Central bank holds routine quarterly inflation briefing').isExceptional, false);

  const now = '2026-12-20T18:00:00.000Z';

  // Active maritime threat discovered 15 hours late -> STILL Breaking News!
  const delayedMaritime = evaluateArticlePriority({
    sourceKinds: ['regional_press'],
    referenceCount: 1,
    eventTimeIso: '2026-12-20T03:00:00.000Z', // 15h ago, within 48h active horizon
    publishedAtIso: '2026-12-20T03:30:00.000Z',
    collectedAtIso: now,
    nowIso: now,
    category: 'Maritime & Trade',
    headline: 'Commercial vessel attacked in Bab el-Mandeb posing direct threat to international navigation',
  });
  assert.equal(delayedMaritime.priorityTier, 'urgent');
  assert.ok(delayedMaritime.priorityScore >= 9);
  assert.equal(delayedMaritime.isExceptionalEvent, true);

  // Same exceptional event 72 hours old (outdated) -> MUST NOT be Breaking News!
  const outdatedAttack = evaluateArticlePriority({
    sourceKinds: ['wire_agency'],
    referenceCount: 2,
    eventTimeIso: '2026-12-17T10:00:00.000Z', // 80h ago -> outdated
    publishedAtIso: '2026-12-17T10:30:00.000Z',
    collectedAtIso: now,
    nowIso: now,
    category: 'Regional Security',
    headline: 'Airstrike targeted depot three days ago',
  });
  assert.notEqual(outdatedAttack.priorityTier, 'urgent');
  assert.equal(outdatedAttack.eventLifecycle, 'outdated');
});

test('Rules 3, 6 & 7: Linking genuine new development preserves original timestamps and reassesses priority; duplicate coverage does NOT', () => {
  const original = makeArticle({
    id: 'story-suez-orig',
    headlineEn: 'Suez Canal Authority reviews Red Sea transit tariffs amid shipping slowdown',
    headlineAr: 'هيئة قناة السويس تراجع رسوم العبور في البحر الأحمر وسط تباطؤ الملاحة',
    summaryEn: 'Officials opened technical consultations on maritime transit rebates.',
    summaryAr: 'بدأت المشاورات الفنية حول حوافز رسوم العبور الملاحي.',
    category: 'Maritime & Trade',
    eventTime: '2026-12-20T04:00:00.000Z',
    publishedAt: '2026-12-20T04:30:00.000Z',
    collectedAt: '2026-12-20T05:00:00.000Z',
    updatedAt: '2026-12-20T04:30:00.000Z',
    priorityScore: 6,
    priorityTier: 'high',
    references: [
      {
        title: 'Original Suez brief',
        sourceName: 'Al Arabiya',
        url: 'https://www.alarabiya.net/suez-review-1',
        kind: 'broadcast',
        publishedAt: '2026-12-20T04:30:00.000Z',
      },
    ],
  });

  // 1) Duplicate / republished coverage 5 minutes later with same facts -> MUST NOT boost priority or advance updatedAt
  const duplicateRepublish = makeArticle({
    id: 'story-suez-dup',
    headlineEn: 'Suez Canal Authority reviews Red Sea transit tariffs amid shipping slowdown',
    headlineAr: 'هيئة قناة السويس تراجع رسوم العبور في البحر الأحمر وسط تباطؤ الملاحة',
    summaryEn: 'Officials opened technical consultations on maritime transit rebates.',
    summaryAr: 'بدأت المشاورات الفنية حول حوافز رسوم العبور الملاحي.',
    category: 'Maritime & Trade',
    eventTime: '2026-12-20T04:35:00.000Z',
    publishedAt: '2026-12-20T04:35:00.000Z',
    collectedAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T04:35:00.000Z',
    references: [
      {
        title: 'Syndicated Suez brief',
        sourceName: 'Regional Press',
        url: 'https://www.arabnews.com/suez-repost',
        kind: 'regional_press',
        publishedAt: '2026-12-20T04:35:00.000Z',
      },
    ],
  });

  assert.equal(isGenuineNewDevelopment(duplicateRepublish, original), false);

  const afterDup = mergeAndReassessStoryQueue(
    [duplicateRepublish],
    [original],
    '2026-12-20T10:00:00.000Z'
  );
  assert.equal(afterDup.length, 1);
  assert.equal(afterDup[0].eventTime, '2026-12-20T04:00:00.000Z');
  assert.equal(afterDup[0].publishedAt, '2026-12-20T04:30:00.000Z');
  assert.equal(afterDup[0].collectedAt, '2026-12-20T05:00:00.000Z');
  assert.equal(afterDup[0].updatedAt, '2026-12-20T04:30:00.000Z'); // Unchanged!
  assert.equal(afterDup[0].developments?.length, 2);
  assert.equal(afterDup[0].developments?.[1].isNewDevelopment, false);

  // 2) Genuine new development 6 hours later: emergency agreement signed -> links to original, preserves original timestamps, advances updatedAt, raises priority!
  const genuineUpdate = makeArticle({
    id: 'story-suez-update-2',
    headlineEn: 'Suez Canal Authority approves emergency 25% tariff cut as Maersk and CMA resume Red Sea transit',
    headlineAr: 'هيئة قناة السويس تعتمد خفضاً طارئاً للرسوم بنسبة 25% مع عودة خطوط ملاحية للبحر الأحمر',
    summaryEn: 'Cabinet and Suez Canal Authority signed the final decree effective immediately after container agreements.',
    summaryAr: 'وقعت الحكومة وهيئة قناة السويس القرار النهائي الفوري.',
    category: 'Maritime & Trade',
    eventTime: '2026-12-20T10:45:00.000Z',
    publishedAt: '2026-12-20T10:50:00.000Z',
    collectedAt: '2026-12-20T11:00:00.000Z',
    updatedAt: '2026-12-20T10:50:00.000Z',
    references: [
      {
        title: 'Egyptian Cabinet Decree',
        sourceName: 'Egyptian Cabinet Portal',
        url: 'https://www.cabinet.gov.eg/suez-decree-25',
        kind: 'government',
        publishedAt: '2026-12-20T10:50:00.000Z',
      },
    ],
  });

  assert.equal(isGenuineNewDevelopment(genuineUpdate, afterDup[0]), true);

  const afterUpdate = mergeAndReassessStoryQueue(
    [genuineUpdate],
    afterDup,
    '2026-12-20T11:05:00.000Z'
  );
  assert.equal(afterUpdate.length, 1);
  // Original timestamps strictly preserved!
  assert.equal(afterUpdate[0].eventTime, '2026-12-20T04:00:00.000Z');
  assert.equal(afterUpdate[0].publishedAt, '2026-12-20T04:30:00.000Z');
  assert.equal(afterUpdate[0].collectedAt, '2026-12-20T05:00:00.000Z');
  // Update Time advanced to new development!
  assert.equal(afterUpdate[0].updatedAt, '2026-12-20T10:50:00.000Z');
  // Priority dynamically escalated to Breaking!
  assert.equal(afterUpdate[0].priorityTier, 'urgent');
  assert.ok(afterUpdate[0].priorityScore >= 8);
  assert.equal(afterUpdate[0].developments?.length, 3);
  assert.equal(afterUpdate[0].developments?.[2].isNewDevelopment, true);
});

test('Rule 8: Priority dynamically downgrades over time and when an event is resolved', () => {
  const breakingStory = makeArticle({
    id: 'story-dyn-1',
    headlineEn: 'Missile strike reported near strategic Gulf port',
    headlineAr: 'تقارير عن هجوم صاروخي قرب ميناء استراتيجي في الخليج',
    category: 'Regional Security',
    eventTime: '2026-12-20T10:00:00.000Z',
    publishedAt: '2026-12-20T10:05:00.000Z',
    collectedAt: '2026-12-20T10:10:00.000Z',
    updatedAt: '2026-12-20T10:05:00.000Z',
    priorityScore: 9,
    priorityTier: 'urgent',
    eventLifecycle: 'breaking',
  });

  // Immediately after event -> Breaking
  const t0 = reassessQueuePriorities([breakingStory], '2026-12-20T10:30:00.000Z');
  assert.equal(t0[0].priorityTier, 'urgent');

  // When marked resolved -> drops to Low Priority immediately
  const resolved = reassessQueuePriorities(
    [{ ...breakingStory, eventLifecycle: 'resolved' }],
    '2026-12-20T11:00:00.000Z'
  );
  assert.equal(resolved[0].priorityTier, 'standard');
  assert.ok(resolved[0].priorityScore <= 4);

  // 72 hours later with no new development -> decays to Low Priority (outdated)
  const aged = reassessQueuePriorities([breakingStory], '2026-12-23T12:00:00.000Z');
  assert.equal(aged[0].priorityTier, 'standard');
  assert.equal(aged[0].eventLifecycle, 'outdated');
});
