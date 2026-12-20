'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { DEFAULT_APPROVED_MANAGER_EMAILS, PRIMARY_ADMIN_EMAIL } from '@/lib/firebase';
import {
  addApprovedManager,
  listApprovedManagers,
  removeApprovedManager,
  type ApprovedManagerRecord,
} from '@/lib/firestore-sync';

interface ManagerAccessPanelProps {
  currentUid: string;
  currentEmail: string;
  role: 'admin' | 'manager';
  onNotify: (message: string) => void;
}

export default function ManagerAccessPanel({
  currentUid,
  currentEmail,
  role,
  onNotify,
}: ManagerAccessPanelProps) {
  const [managers, setManagers] = useState<ApprovedManagerRecord[]>([]);
  const [loading, setLoading] = useState(role === 'admin');
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (role !== 'admin') return;
    let cancelled = false;
    listApprovedManagers()
      .then((rows) => {
        if (!cancelled) {
          setManagers(rows);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [role]);

  const handleAddManager = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const created = await addApprovedManager(emailInput, nameInput, currentUid);
      setManagers((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
      setEmailInput('');
      setNameInput('');
      onNotify(`Approved ${created.email} as a Middle East Scope | MES manager.`);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to add manager email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveManager = async (manager: ApprovedManagerRecord) => {
    await removeApprovedManager(manager.id);
    setManagers((prev) => prev.filter((m) => m.id !== manager.id));
    onNotify(`Revoked manager access for ${manager.email}.`);
  };

  return (
    <section
      aria-labelledby="manager-access-heading"
      className="pt-8 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-8"
    >
      <div className="lg:col-span-4 space-y-3">
        <div className="flex items-center gap-2 text-emerald-700 text-xs font-medium">
          <ShieldCheck className="w-4 h-4" />
          <span>Firebase Auth &amp; Cloud Sync Active</span>
        </div>
        <h2
          id="manager-access-heading"
          className="font-serif text-xl font-semibold text-slate-900"
        >
          03. Manager Access Allowlist
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Only the primary administrator and approved team Google accounts listed here can access
          this console, run news sweeps, or publish to Telegram.
        </p>
      </div>

      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
          {/* Primary Admin Row */}
          <div className="p-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                Primary Administrator
              </p>
              <p className="text-xs font-mono text-slate-600 truncate">{PRIMARY_ADMIN_EMAIL}</p>
            </div>
            <span className="text-xs font-medium text-emerald-700 shrink-0">Owner</span>
          </div>

          {/* Built-in Pre-Approved Team Managers */}
          {DEFAULT_APPROVED_MANAGER_EMAILS.map((email) => (
            <div key={email} className="p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">Approved Manager</p>
                <p className="text-xs font-mono text-slate-600 truncate">{email}</p>
              </div>
              <span className="text-xs font-medium text-slate-600 shrink-0">Approved</span>
            </div>
          ))}

          {role === 'admin' ? (
            loading ? (
              <div className="p-4 text-xs text-slate-500">Loading additional team managers...</div>
            ) : managers.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                Use the form below to approve additional team manager Google accounts.
              </div>
            ) : (
              managers.map((m) => (
                <div key={m.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{m.displayName}</p>
                    <p className="text-xs font-mono text-slate-600 truncate">{m.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveManager(m)}
                    aria-label={`Revoke access for ${m.email}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#BE123C] border border-slate-200 hover:border-[#BE123C]/40 rounded-md transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke</span>
                  </button>
                </div>
              ))
            )
          ) : (
            <div className="p-4 text-xs text-slate-600">
              Signed in as approved manager{' '}
              <span className="font-mono font-medium text-slate-900">{currentEmail}</span>. Only
              the primary administrator can add or revoke team managers.
            </div>
          )}
        </div>

        {role === 'admin' && (
          <form
            onSubmit={handleAddManager}
            noValidate
            className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">Approve Team Manager</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-600">
                Google Email Address
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="editor@gmail.com"
                  className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Editor Name / Desk Label
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g., Night Desk Editor"
                  className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white"
                />
              </label>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-[#BE123C]">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 rounded-md cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{submitting ? 'Approving...' : 'Approve Manager Email'}</span>
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
