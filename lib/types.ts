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
  publishedAt: string;
  collectedAt: string;
  priorityScore: number;
  priorityTier: PriorityTier;
  priorityReason: string;
  references: SourceReference[];
  imageUrl?: string;
  workflowStatus?: WorkflowStatus;
  telegramSentAt?: string;
  instagramDrafted?: boolean;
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

export interface SourceFetchReport {
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  method: 'direct_rss' | 'news_index_rss' | 'official_search_index' | 'failed';
  itemsFetched: number;
  note: string;
  scrapedAt: string;
  items: ScrapedFeedItem[];
}

export interface SweepRecord {
  id: string;
  timestamp: string;
  trigger: 'manual' | 'scheduled' | 'telegram';
  sourcesScanned: number;
  storiesFound: number;
  rawItemsFetched?: number;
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

