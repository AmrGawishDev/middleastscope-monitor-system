'use client';

import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  DEFAULT_APPROVED_MANAGER_EMAILS,
  emailToDocId,
  handleFirestoreError,
  OperationType,
  PRIMARY_ADMIN_EMAIL,
  sanitizeFirestoreId,
} from './firebase';
import {
  classifyPriorityTier,
  isSafeHttpUrl,
  normalizePriorityScore,
  normalizeSourceUrl,
} from './news-engine';
import type {
  LanguageMode,
  NewsArticle,
  NewsSource,
  ScheduleCadence,
  TelegramPreferences,
  WorkflowStatus,
} from './types';

export interface ApprovedManagerRecord {
  id: string;
  email: string;
  displayName: string;
  role: 'manager';
  active: boolean;
}

export interface ManagerAccessResult {
  approved: boolean;
  role: 'admin' | 'manager' | null;
}

export interface CloudWorkspaceSnapshot {
  hasSettings: boolean;
  cadence: ScheduleCadence;
  language: LanguageMode;
  lastSweepIso: string | null;
  telegramPrefs: TelegramPreferences;
  sources: NewsSource[];
  articles: NewsArticle[];
  existingArticleIds: Set<string>;
}

const VALID_CATEGORIES = new Set([
  'Egypt Policy',
  'Regional Security',
  'Economy',
  'Diplomacy',
  'Energy',
  'Maritime & Trade',
]);

const VALID_KINDS = new Set([
  'government',
  'facebook_official',
  'wire_agency',
  'broadcast',
  'regional_press',
]);

const VALID_STATUSES = new Set<WorkflowStatus>(['new', 'drafted', 'ready', 'posted', 'dismissed']);

export async function checkManagerAccess(user: User): Promise<ManagerAccessResult> {
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.emailVerified) {
    return { approved: false, role: null };
  }

  if (email === PRIMARY_ADMIN_EMAIL) {
    return { approved: true, role: 'admin' };
  }

  if ((DEFAULT_APPROVED_MANAGER_EMAILS as readonly string[]).includes(email)) {
    return { approved: true, role: 'manager' };
  }

  const docId = emailToDocId(email);
  const path = `approved_managers/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'approved_managers', docId));
    if (snap.exists() && snap.data()?.active === true) {
      return { approved: true, role: 'manager' };
    }
    return { approved: false, role: null };
  } catch (error) {
    // Permission denied means user is not approved
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission')) {
      return { approved: false, role: null };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listApprovedManagers(): Promise<ApprovedManagerRecord[]> {
  const path = 'approved_managers';
  try {
    const q = query(
      collection(db, path),
      where('ownerEmail', '==', PRIMARY_ADMIN_EMAIL),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        email: String(data.email || ''),
        displayName: String(data.displayName || ''),
        role: 'manager',
        active: Boolean(data.active),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addApprovedManager(
  rawEmail: string,
  displayName: string,
  adminUid: string
): Promise<ApprovedManagerRecord> {
  const email = rawEmail.trim().toLowerCase().slice(0, 160);
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    throw new Error('Enter a valid Google email address.');
  }
  if (email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('This email is already the primary admin account.');
  }
  if ((DEFAULT_APPROVED_MANAGER_EMAILS as readonly string[]).includes(email)) {
    throw new Error('This email is already on the approved manager list.');
  }

  const docId = emailToDocId(email);
  const safeName = (displayName.trim() || email.split('@')[0]).slice(0, 80);
  const path = `approved_managers/${docId}`;

  try {
    await setDoc(doc(db, 'approved_managers', docId), {
      email,
      displayName: safeName,
      role: 'manager',
      active: true,
      addedByUid: sanitizeFirestoreId(adminUid),
      ownerEmail: PRIMARY_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: docId, email, displayName: safeName, role: 'manager', active: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeApprovedManager(managerId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(managerId);
  const path = `approved_managers/${safeId}`;
  try {
    await deleteDoc(doc(db, 'approved_managers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function encodeReferences(article: NewsArticle): string[] {
  return (article.references || [])
    .slice(0, 6)
    .map((r) => `${r.sourceName.replace(/\|\|/g, ' ').slice(0, 100)}||${r.url.slice(0, 480)}`)
    .filter((entry) => entry.length <= 600);
}

function decodeReferences(entries: unknown): NewsArticle['references'] {
  if (!Array.isArray(entries)) return [];
  const refs: NewsArticle['references'] = [];
  for (const raw of entries.slice(0, 6)) {
    if (typeof raw !== 'string') continue;
    const [sourceName, url] = raw.split('||');
    if (sourceName && url && isSafeHttpUrl(url)) {
      refs.push({
        title: sourceName.trim(),
        sourceName: sourceName.trim(),
        url: url.trim(),
        kind: 'regional_press',
      });
    }
  }
  return refs;
}

export async function loadWorkspaceFromCloud(): Promise<CloudWorkspaceSnapshot> {
  let hasSettings = false;
  let cadence: ScheduleCadence = 1;
  let language: LanguageMode = 'en';
  let lastSweepIso: string | null = null;
  let telegramPrefs: TelegramPreferences = {
    language: 'ar',
    digestCount: 3,
    includeReferences: true,
    autoPushUrgent: true,
    channelHandle: '@mes_news_official',
  };

  try {
    const settingsSnap = await getDoc(doc(db, 'workspace_settings', 'default'));
    if (settingsSnap.exists()) {
      const s = settingsSnap.data();
      hasSettings = true;
      if (
        s.cadence === 0 ||
        s.cadence === 1 ||
        s.cadence === 6 ||
        s.cadence === 12 ||
        s.cadence === 24
      ) {
        cadence = s.cadence;
      }
      if (s.language === 'en' || s.language === 'ar') {
        language = s.language;
      }
      if (typeof s.lastSweepIso === 'string' && s.lastSweepIso.trim()) {
        lastSweepIso = s.lastSweepIso;
      }
      telegramPrefs = {
        language: s.telegramLanguage === 'en' ? 'en' : 'ar',
        digestCount: s.telegramDigestCount === 5 ? 5 : 3,
        includeReferences: s.telegramIncludeReferences !== false,
        autoPushUrgent: s.telegramAutoPushUrgent !== false,
        channelHandle: '@mes_news_official',
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'workspace_settings/default');
  }

  let sources: NewsSource[] = [];
  try {
    const sourcesQuery = query(
      collection(db, 'monitored_sources'),
      where('workspaceKey', '==', 'default'),
      limit(50)
    );
    const sourcesSnap = await getDocs(sourcesQuery);
    sources = sourcesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || ''),
        nameAr: String(data.nameAr || data.name || ''),
        url: String(data.url || ''),
        domain: String(data.domain || ''),
        kind: VALID_KINDS.has(data.kind) ? data.kind : 'regional_press',
        country: String(data.country || 'Middle East'),
        authorityWeight: Number(data.authorityWeight || 65),
        enabled: data.enabled !== false,
        addedAt: new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'monitored_sources');
  }

  let articles: NewsArticle[] = [];
  const existingArticleIds = new Set<string>();
  try {
    const queueQuery = query(
      collection(db, 'queue_items'),
      where('workspaceKey', '==', 'default'),
      limit(40)
    );
    const queueSnap = await getDocs(queueQuery);
    articles = queueSnap.docs.map((d) => {
      existingArticleIds.add(d.id);
      const data = d.data();
      const references = decodeReferences(data.referenceEntries);
      if (references.length === 0 && typeof data.primarySourceUrl === 'string') {
        const primaryName = String(data.primarySourceName || 'Source');
        references.push({
          title: primaryName,
          sourceName: primaryName,
          url: data.primarySourceUrl,
          kind: 'regional_press',
        });
      }
      const normalizedScore = normalizePriorityScore(Number(data.priorityScore || 7));
      const priorityTier: NewsArticle['priorityTier'] = classifyPriorityTier(normalizedScore);
      const primarySourceName = String(data.primarySourceName || 'Verified Source');
      return {
        id: d.id,
        headlineEn: String(data.headlineEn || ''),
        headlineAr: String(data.headlineAr || ''),
        summaryEn: String(data.summaryEn || ''),
        summaryAr: String(data.summaryAr || ''),
        keyPointsEn: Array.isArray(data.keyPointsEn) ? data.keyPointsEn.map(String) : [],
        keyPointsAr: Array.isArray(data.keyPointsAr) ? data.keyPointsAr.map(String) : [],
        category: VALID_CATEGORIES.has(data.category) ? data.category : 'Diplomacy',
        regionTag: String(data.regionTag || 'Middle East'),
        priorityScore: normalizedScore,
        priorityTier,
        priorityReason: `Synced from cloud queue · ${primarySourceName}`,
        publishedAt: String(data.publishedAt || new Date().toISOString()),
        collectedAt: String(data.collectedAt || new Date().toISOString()),
        references,
        imageUrl:
          typeof data.imageUrl === 'string' && isSafeHttpUrl(data.imageUrl)
            ? data.imageUrl
            : undefined,
        instagramDrafted: Boolean(data.instagramDrafted),
        workflowStatus: VALID_STATUSES.has(data.workflowStatus) ? data.workflowStatus : 'new',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'queue_items');
  }

  return {
    hasSettings,
    cadence,
    language,
    lastSweepIso,
    telegramPrefs,
    sources,
    articles,
    existingArticleIds,
  };
}

export async function saveWorkspaceSettingsToCloud(
  params: {
    cadence: ScheduleCadence;
    language: LanguageMode;
    lastSweepIso: string | null;
    telegramPrefs: TelegramPreferences;
  },
  uid: string,
  existsAlready: boolean
): Promise<void> {
  const ref = doc(db, 'workspace_settings', 'default');
  const payload = {
    cadence: params.cadence,
    language: params.language,
    lastSweepIso: (params.lastSweepIso || '').slice(0, 64),
    telegramLanguage: params.telegramPrefs.language,
    telegramDigestCount: params.telegramPrefs.digestCount,
    telegramIncludeReferences: Boolean(params.telegramPrefs.includeReferences),
    telegramAutoPushUrgent: Boolean(params.telegramPrefs.autoPushUrgent),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existsAlready) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsAlready ? OperationType.UPDATE : OperationType.CREATE,
      'workspace_settings/default'
    );
  }
}

export async function saveMonitoredSourceToCloud(source: NewsSource, uid: string): Promise<string> {
  const safeId = sanitizeFirestoreId(source.id);
  const safeUrl = normalizeSourceUrl(source.url);
  if (!safeUrl || !isSafeHttpUrl(safeUrl)) {
    throw new Error('Source URL must be a valid public http(s) URL.');
  }
  const path = `monitored_sources/${safeId}`;
  try {
    await setDoc(doc(db, 'monitored_sources', safeId), {
      name: source.name.trim().slice(0, 120) || 'News Source',
      nameAr: (source.nameAr || source.name).trim().slice(0, 120) || 'مصدر إخباري',
      url: safeUrl.slice(0, 500),
      domain: (source.domain || 'source').trim().slice(0, 120),
      kind: VALID_KINDS.has(source.kind) ? source.kind : 'regional_press',
      country: (source.country || 'Middle East').trim().slice(0, 80),
      authorityWeight: Math.max(1, Math.min(100, Math.round(source.authorityWeight || 65))),
      enabled: Boolean(source.enabled),
      workspaceKey: 'default',
      addedByUid: sanitizeFirestoreId(uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleMonitoredSourceInCloud(
  sourceId: string,
  enabled: boolean
): Promise<void> {
  const safeId = sanitizeFirestoreId(sourceId);
  const path = `monitored_sources/${safeId}`;
  try {
    await updateDoc(doc(db, 'monitored_sources', safeId), {
      enabled: Boolean(enabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMonitoredSourceFromCloud(sourceId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(sourceId);
  const path = `monitored_sources/${safeId}`;
  try {
    await deleteDoc(doc(db, 'monitored_sources', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createQueueItemInCloud(article: NewsArticle, uid: string): Promise<string> {
  const safeId = sanitizeFirestoreId(article.id);
  const primaryRef = article.references[0];
  const primaryUrl =
    primaryRef && isSafeHttpUrl(primaryRef.url)
      ? primaryRef.url.slice(0, 500)
      : 'https://www.reuters.com/ar/';

  const docPayload: Record<string, unknown> = {
    headlineEn: (article.headlineEn || article.headlineAr || 'News Brief').trim().slice(0, 240),
    headlineAr: (article.headlineAr || article.headlineEn || 'خبر عاجل').trim().slice(0, 240),
    summaryEn: (article.summaryEn || '').trim().slice(0, 1200),
    summaryAr: (article.summaryAr || '').trim().slice(0, 1200),
    keyPointsEn: (article.keyPointsEn || []).slice(0, 6).map((p) => String(p).slice(0, 500)),
    keyPointsAr: (article.keyPointsAr || []).slice(0, 6).map((p) => String(p).slice(0, 500)),
    category: VALID_CATEGORIES.has(article.category) ? article.category : 'Diplomacy',
    regionTag: (article.regionTag || 'Middle East').trim().slice(0, 80),
    priorityScore: normalizePriorityScore(article.priorityScore || 7),
    priorityTier: classifyPriorityTier(article.priorityScore || 7),
    publishedAt: (article.publishedAt || new Date().toISOString()).slice(0, 64),
    collectedAt: (article.collectedAt || new Date().toISOString()).slice(0, 64),
    primarySourceName: (primaryRef?.sourceName || 'Verified Source').trim().slice(0, 120),
    primarySourceUrl: primaryUrl,
    referenceEntries: encodeReferences(article),
    workflowStatus: VALID_STATUSES.has(article.workflowStatus ?? 'new')
      ? article.workflowStatus ?? 'new'
      : 'new',
    instagramDrafted: Boolean(article.instagramDrafted),
    workspaceKey: 'default',
    updatedByUid: sanitizeFirestoreId(uid),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (article.imageUrl && isSafeHttpUrl(article.imageUrl)) {
    docPayload.imageUrl = article.imageUrl.slice(0, 600);
  }

  const path = `queue_items/${safeId}`;
  try {
    await setDoc(doc(db, 'queue_items', safeId), docPayload);
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQueueItemStatusInCloud(
  articleId: string,
  workflowStatus: WorkflowStatus,
  uid: string,
  instagramDrafted?: boolean
): Promise<void> {
  const safeId = sanitizeFirestoreId(articleId);
  const path = `queue_items/${safeId}`;
  const patch: Record<string, unknown> = {
    workflowStatus,
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };
  if (typeof instagramDrafted === 'boolean') {
    patch.instagramDrafted = instagramDrafted;
  }
  try {
    await updateDoc(doc(db, 'queue_items', safeId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
