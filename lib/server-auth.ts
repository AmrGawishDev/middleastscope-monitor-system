import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '../firebase-applet-config.json';

export const PRIMARY_ADMIN_EMAIL = 'amrgawish01@gmail.com';
export const DEFAULT_APPROVED_MANAGER_EMAILS = new Set(['youmnaa.aymann@gmail.com']);

export interface VerifiedManager {
  ok: true;
  uid: string;
  email: string;
  role: 'admin' | 'manager';
}

export interface AuthFailure {
  ok: false;
  status: 401 | 403;
  error: string;
}

export type ManagerAuthResult = VerifiedManager | AuthFailure;

interface CachedAuthEntry {
  result: VerifiedManager;
  expiresAt: number;
}

const VERIFY_CACHE_TTL_MS = 45_000;
const verifyCache = new Map<string, CachedAuthEntry>();

export function emailToDocIdServer(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function isApprovedManagerInFirestore(
  idToken: string,
  normalizedEmail: string
): Promise<boolean> {
  const docId = emailToDocIdServer(normalizedEmail);
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    databaseId
  )}/documents/approved_managers/${encodeURIComponent(docId)}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const docData = await res.json().catch(() => null);
    return docData?.fields?.active?.booleanValue === true;
  } catch {
    return false;
  }
}

export async function verifyManagerRequest(req: NextRequest): Promise<ManagerAuthResult> {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Manager sign-in required. Please sign in with an approved Google account.',
    };
  }

  const cacheKey = hashToken(idToken);
  const cached = verifyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseConfig.apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      }
    );

    if (!lookupRes.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Session expired or invalid. Please sign in again.',
      };
    }

    const payload = await lookupRes.json().catch(() => null);
    const userRecord = Array.isArray(payload?.users) ? payload.users[0] : null;
    const uid = typeof userRecord?.localId === 'string' ? userRecord.localId : '';
    const rawEmail = typeof userRecord?.email === 'string' ? userRecord.email : '';
    const emailVerified = userRecord?.emailVerified === true;
    const email = rawEmail.trim().toLowerCase();

    if (!uid || !email || !emailVerified) {
      return {
        ok: false,
        status: 403,
        error: 'A verified Google email address is required to access Middle East Scope | MES.',
      };
    }

    if (email === PRIMARY_ADMIN_EMAIL) {
      const verified: VerifiedManager = { ok: true, uid, email, role: 'admin' };
      verifyCache.set(cacheKey, { result: verified, expiresAt: Date.now() + VERIFY_CACHE_TTL_MS });
      return verified;
    }

    if (DEFAULT_APPROVED_MANAGER_EMAILS.has(email)) {
      const verified: VerifiedManager = { ok: true, uid, email, role: 'manager' };
      verifyCache.set(cacheKey, { result: verified, expiresAt: Date.now() + VERIFY_CACHE_TTL_MS });
      return verified;
    }

    const approved = await isApprovedManagerInFirestore(idToken, email);
    if (!approved) {
      return {
        ok: false,
        status: 403,
        error: 'Your Google account is not on the approved Middle East Scope | MES manager list.',
      };
    }

    const verified: VerifiedManager = { ok: true, uid, email, role: 'manager' };
    verifyCache.set(cacheKey, { result: verified, expiresAt: Date.now() + VERIFY_CACHE_TTL_MS });
    return verified;
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Unable to verify manager session. Please retry.',
    };
  }
}

export function authErrorResponse(failure: AuthFailure): NextResponse {
  return NextResponse.json({ error: failure.error }, { status: failure.status });
}
