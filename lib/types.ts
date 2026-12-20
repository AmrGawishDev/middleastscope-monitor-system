export type LanguageMode = 'en' | 'ar';

export type SourceKind =
  | 'government'
  | 'facebook_official'
  | 'wire_agency'
  | 'broadcast'
  | 'regional_press';

export type PriorityTier = 'urgent' | 'high' | 'standard';

export type WorkflowStatus = 'new' | 'drafted' | 'ready' | 'posted' | 'dismissed';

export type NewsCategory =
  | 'Diplomacy'
  | 'Economy'
  | 'Egypt Policy'
  | 'Maritime & Trade'
  | 'Energy'
  | 'Regional Security';

export type ScheduleCadence = 1 | 6 | 12 | 24 | 0; // 0 = manual only

export interface NewsSource {
  id: string;
  name: string;
  nameAr: string;
  url: string;
  domain: string;
  kind: SourceKind;
  country: string;
  authorityWeight: number; // 1-35
  enabled: boolean;
  addedAt: string;
}

export interface SourceReference {
  title: string;
  sourceName: string;
  url: string;
  kind: SourceKind;
  publishedAt?: string;
}

export type RelevanceScope =
  | 'direct_middle_east'
  | 'indirect_global_impact'
  | 'excluded';

export interface RelevanceAssessment {
  relevant: boolean;
  scope: RelevanceScope;
  reason: string;
  matchedTopics: string[];
  matchedRegions: string[];
}

export interface ScrapedFeedItem {
  id: string;
  title: string;
  description: string;
  url: string;
  publishedAt: string;
  sourceId: string;
  sourceName: string;
  publisherName: string;
  sourceKind: SourceKind;
  imageUrl?: string;
  relevance?: RelevanceAssessment;
}

export type EventLifecycle = 'breaking' | 'ongoing' | 'developing' | 'resolved' | 'outdated';

export interface StoryDevelopment {
  id: string;
  headlineEn: string;
  headlineAr: string;
  summaryEn: string;
  summaryAr: string;
  eventTime: string;
  publishedAt: string;
  discoveredAt: string;
  sourceName: string;
  sourceUrl: string;
  isNewDevelopment: boolean;
  priorityScoreAtTime?: number;
  priorityTierAtTime?: PriorityTier;
}

export interface NewsArticle {
  id: string;
  headlineEn: string;
  headlineAr: string;
  summaryEn: string;
  summaryAr: string;
  keyPointsEn: string[];
  keyPointsAr: string[];
  category: NewsCategory;
  regionTag: string;
  /** Event Time: actual time when the event occurred */
  eventTime?: string;
  /** Publication Time: time when first published by its original source */
  publishedAt: string;
  /** Discovery Time: time when the system first discovered and collected the news */
  collectedAt: string;
  /** Update Time: time when the latest significant development or update occurred */
  updatedAt?: string;
  priorityScore: number;
  priorityTier: PriorityTier;
  priorityReason: string;
  eventLifecycle?: EventLifecycle;
  isExceptionalEvent?: boolean;
  isDuplicateCoverage?: boolean;
  parentStoryId?: string;
  developments?: StoryDevelopment[];
  references: SourceReference[];
  imageUrl?: string;
  workflowStatus?: WorkflowStatus;
  telegramSentAt?: string;
  instagramDrafted?: boolean;
  relevanceScope?: Exclude<RelevanceScope, 'excluded'>;
}

export type InstagramFormat = 'carousel' | 'single';
export type InstagramAspect = 'portrait' | 'square';
export type InstagramTheme = 'broadsheet-ink' | 'alabaster-press' | 'crimson-breaking';

export interface InstagramSlide {
  id: string;
  role: 'cover' | 'detail' | 'quote' | 'sources';
  kicker: string;
  headline: string;
  body: string;
  footerNote: string;
}

export interface InstagramProject {
  articleId: string;
  format: InstagramFormat;
  aspect: InstagramAspect;
  theme: InstagramTheme;
  language: LanguageMode;
  pageHandle: string;
  backgroundImage: string;
  slides: InstagramSlide[];
  caption: string;
  hashtags: string[];
}

export interface SourceScrapeAttempt {
  label: string;
  url: string;
  ok: boolean;
  status?: number;
  itemsFound: number;
  error?: string;
}

export interface SourceFetchReport {
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  method:
    | 'direct_rss'
    | 'news_index_rss'
    | 'official_search_index'
    | 'html_extracted'
    | 'skipped'
    | 'failed';
  itemsFetched: number;
  relevantCount?: number;
  excludedCount?: number;
  error?: string;
  attempts?: SourceScrapeAttempt[];
  note: string;
  scrapedAt: string;
  items: ScrapedFeedItem[];
}

export interface SweepRecord {
  id: string;
  timestamp: string;
  trigger: 'manual' | 'scheduled' | 'telegram';
  sourcesScanned: number;
  sourcesFailed?: number;
  storiesFound: number;
  rawItemsFetched?: number;
  relevantItemsCount?: number;
  excludedItemsCount?: number;
  status: 'completed' | 'partial' | 'error';
  note: string;
}

export interface TelegramPreferences {
  autoPushUrgent: boolean;
  digestCount: 3 | 5;
  language: LanguageMode;
  includeReferences: boolean;
  channelHandle: string;
}

export type EventNature =
  | 'Political'
  | 'Military'
  | 'Economic'
  | 'Diplomatic'
  | 'Security';

export type SourceDiversityRating = 'High' | 'Moderate' | 'Single-Source';

export type MonitoringStatus = 'Emerging' | 'Escalating' | 'Ongoing' | 'Stabilizing';

export interface NarrativePerspective {
  actor: string;
  framing: string;
}

export interface HistoricalPrecedent {
  period: string;
  event: string;
  connection: string;
}

export interface EventTimelineEntry {
  date: string;
  development: string;
  source?: string;
  linkedArticleId?: string;
}

export interface NewsAnalysis {
  articleId: string;
  language: LanguageMode;
  generatedAt: string;
  modelUsed?: string;
  classification: {
    countries: string[];
    topic: string;
    partiesInvolved: string[];
    eventNature: EventNature;
  };
  strategicSignificance: {
    importanceSummary: string;
    balanceOfPowerImpact: string;
    internationalRelationsImpact: string;
  };
  sourceVerification: {
    originalSources: string[];
    relayedOutlets: string[];
    diversityRating: SourceDiversityRating;
    verificationNotes: string;
  };
  narrativeAnalysis: {
    perspectives: NarrativePerspective[];
    areasOfAgreement: string[];
    areasOfDisagreement: string[];
    neutralityNote: string;
  };
  historicalContext: {
    background: string;
    linkedPrecedents: HistoricalPrecedent[];
  };
  impactAssessment: {
    local: string;
    regional: string;
    international: string;
    political: string;
    economic: string;
    security: string;
  };
  eventMonitoring: {
    eventThreadTitle: string;
    monitoringStatus: MonitoringStatus;
    linkedArticleIds: string[];
    timeline: EventTimelineEntry[];
    watchpoints: string[];
  };
}

