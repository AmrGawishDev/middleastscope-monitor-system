'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Lock, LogIn, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { auth, signInWithGoogle, signOutManager } from '@/lib/firebase';
import { checkManagerAccess } from '@/lib/firestore-sync';
import MashreqDeskApp from './MashreqDeskApp';

export default function ManagerAuthGate() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessChecked, setAccessChecked] = useState(false);
  const [approved, setApproved] = useState(false);
  const [role, setRole] = useState<'admin' | 'manager' | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setAccessChecked(true);
        setApproved(false);
        setRole(null);
      } else {
        setAccessChecked(false);
      }
    });
    return unsubscribe;
  }, []);

  const userUid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !user || !userUid) return;
    let cancelled = false;
    checkManagerAccess(user)
      .then((res) => {
        if (cancelled) return;
        setApproved(res.approved);
        setRole(res.role);
        setAccessChecked(true);
      })
      .catch(() => {
        if (cancelled) return;
        setApproved(false);
        setRole(null);
        setAccessChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, userUid]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in window was closed before completing authentication.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by the browser. Allow popups for this page and try again.');
      } else {
        setAuthError('Unable to complete Google sign-in. Please try again.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOutManager();
  };

  if (!authReady || (user && !accessChecked)) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-serif text-xl font-semibold text-slate-900">
            Middle East Scope | MES
          </p>
          <p className="text-xs font-mono text-slate-500">Verifying manager credentials...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between p-6">
        <div className="max-w-md w-full mx-auto my-auto">
          <div className="bg-white border border-slate-200 rounded-md p-7 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <Lock className="w-3.5 h-3.5 text-[#BE123C]" />
                <span>Restricted Manager Console</span>
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                Middle East Scope | MES
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Sign in with an approved Google account to access your Middle East news scraping
                feeds, Instagram publishing queue, and Telegram channel dispatch.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="p-3 text-xs font-medium text-[#BE123C] bg-[#BE123C]/10 border border-[#BE123C]/20 rounded-md"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C]"
            >
              <LogIn className="w-4 h-4" />
              <span>{isSigningIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}</span>
            </button>

            <div className="pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-500">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  Every live sweep, Instagram AI draft, and Telegram dispatch is verified on the
                  server against your approved manager account.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!approved || !role) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-md p-7 space-y-5">
          <div className="flex items-center gap-2.5 text-[#BE123C]">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <h1 className="text-lg font-semibold text-slate-900">Access Restricted</h1>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            The Google account{' '}
            <span className="font-mono text-xs font-semibold text-slate-900">
              {user.email || 'Unknown account'}
            </span>{' '}
            is not on the approved manager allowlist for this Middle East Scope | MES workspace.
          </p>

          <p className="text-xs text-slate-500 leading-relaxed">
            Ask the workspace administrator to add your email under{' '}
            <strong className="text-slate-700">Sources &amp; Schedule &rarr; Manager Access</strong>
            , or switch to an approved Google account.
          </p>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out &amp; Switch Account</span>
          </button>
        </div>
      </div>
    );
  }

  return <MashreqDeskApp user={user} role={role} onSignOut={handleSignOut} />;
}
