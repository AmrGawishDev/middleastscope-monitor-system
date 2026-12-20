'use client';

import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  NewsSource,
  ScheduleCadence,
  SourceFetchReport,
  SourceKind,
  SweepRecord,
} from '@/lib/types';
import {
  defaultAuthorityWeight,
  detectSourceKind,
  extractDomain,
  formatCountdown,
  formatRelativeTime,
  isSafeHttpUrl,
  normalizeSourceUrl,
} from '@/lib/news-engine';
import ManagerAccessPanel from './ManagerAccessPanel';

interface SourcesScheduleViewProps {
  sources: NewsSource[];
  sourceReports: SourceFetchReport[];
  onAddSource: (source: NewsSource) => void;
  onToggleSource: (id: string) => void;
  onRemoveSource: (id: string) => void;
  cadence: ScheduleCadence;
  onCadenceChange: (cadence: ScheduleCadence) => void;
  nextSweepMsRemaining: number | null;
  lastSweepIso: string | null;
  sweepHistory: SweepRecord[];
  isSweeping: boolean;
  isTestingSources?: boolean;
  onRunSweep: (focusTopic?: string) => void;
  onTestAllSources?: () => void;
  cronUrl: string;
  currentUid: string;
  currentEmail: string;
  managerRole: 'admin' | 'manager';
  onNotify: (message: string) => void;
}

const CADENCE_OPTIONS: Array<{ value: ScheduleCadence; label: string; detail: string }> = [
  { value: 1, label: 'Every 1 Hour', detail: 'Hourly live updates (24/day)' },
  { value: 6, label: 'Every 6 Hours', detail: '4 automated sweeps per day' },
  { value: 12, label: 'Every 12 Hours', detail: 'Morning & evening desk editions' },
  { value: 24, label: 'Every 24 Hours', detail: 'Daily Middle East briefing' },
  { value: 0, label: 'Manual Only', detail: 'Run sweeps only when requested' },
];

function kindLabel(kind: SourceKind): string {
  switch (kind) {
    case 'government':
      return 'Official Government Portal';
    case 'facebook_official':
      return 'Official Facebook Page';
    case 'wire_agency':
      return 'International Wire Agency';
    case 'broadcast':
      return 'Broadcast Network';
    case 'regional_press':
    default:
      return 'Regional News Outlet';
  }
}

export default function SourcesScheduleView({
  sources,
  sourceReports,
  onAddSource,
  onToggleSource,
  onRemoveSource,
  cadence,
  onCadenceChange,
  nextSweepMsRemaining,
  lastSweepIso,
  sweepHistory,
  isSweeping,
  isTestingSources = false,
  onRunSweep,
  onTestAllSources,
  cronUrl,
  currentUid,
  currentEmail,
  managerRole,
  onNotify,
}: SourcesScheduleViewProps) {
  const [nameInput, setNameInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [countryInput, setCountryInput] = useState('Egypt');
  const [formError, setFormError] = useState<string | null>(null);
  const [focusTopic, setFocusTopic] = useState('');
  const [copiedCron, setCopiedCron] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  const handleSubmitSource = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = nameInput.trim();
    const normalizedUrl = normalizeSourceUrl(urlInput);

    if (!trimmedName) {
      setFormError('Please enter a name for the official page or news outlet.');
      return;
    }
    if (!normalizedUrl || !isSafeHttpUrl(normalizedUrl)) {
      setFormError(
        'Please enter a valid public https:// URL (for example, a government portal, news website, or Facebook page link).'
      );
      return;
    }

    const exists = sources.some(
      (s) => s.url.trim().toLowerCase() === normalizedUrl.toLowerCase()
    );
    if (exists) {
      setFormError('This source URL is already in your monitored list.');
      return;
    }

    const kind = detectSourceKind(normalizedUrl);
    const domain = extractDomain(normalizedUrl);

    onAddSource({
      id: `src-${Date.now()}`,
      name: trimmedName,
      nameAr: trimmedName,
      url: normalizedUrl,
      domain,
      kind,
      country: countryInput.trim() || 'Middle East',
      authorityWeight: defaultAuthorityWeight(kind),
      enabled: true,
      addedAt: new Date().toISOString(),
    });

    setNameInput('');
    setUrlInput('');
  };

  const handleCopyCron = async () => {
    try {
      await navigator.clipboard.writeText(cronUrl);
      setCopiedCron(true);
      setTimeout(() => setCopiedCron(false), 2000);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleCopyDiagnosticsReport = async () => {
    const lines = sources.map((src) => {
      const rep = sourceReports.find((r) => r.sourceId === src.id);
      if (!src.enabled) {
        return `[PAUSED] ${src.name} (${src.url})`;
      }
      if (!rep) {
        return `[UNTESTED] ${src.name} (${src.url})`;
      }
      if (rep.method === 'failed') {
        return `[FAILED] ${src.name} (${src.url}) — ${rep.error || rep.note}`;
      }
      return `[OK] ${src.name} (${src.url}) — ${rep.itemsFetched} raw / ${rep.relevantCount ?? 0} relevant (${rep.method})`;
    });
    const text = `Middle East Scope | MES Source Scrape Report (${new Date().toISOString()})\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      onNotify('Copied full source scrape diagnostic report to clipboard.');
      setTimeout(() => setCopiedReport(false), 2200);
    } catch {
      onNotify('Unable to copy automatically — please allow clipboard access.');
    }
  };

  const testedReports = sources
    .map((src) => sourceReports.find((r) => r.sourceId === src.id))
    .filter((r): r is SourceFetchReport => Boolean(r));
  const okReportsCount = testedReports.filter(
    (r) => r.method !== 'failed' && r.method !== 'skipped'
  ).length;
  const failedReportsCount = testedReports.filter((r) => r.method === 'failed').length;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Sources & Automated Schedule
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure the official portals, Facebook pages, and news sites scraped automatically
            every hour (or on your custom 6h, 12h, or 24h schedule).
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          {sources.filter((s) => s.enabled).length} of {sources.length} sources active
        </div>
      </div>

      {/* Section 01: Automated Check Interval (1h / 6h / 12h / 24h) */}
      <section aria-labelledby="schedule-heading" className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4">
          <h2 id="schedule-heading" className="font-serif text-xl font-semibold text-[#181614]">
            01. Check Frequency
          </h2>
          <p className="mt-2 text-sm text-stone-600 leading-relaxed">
            Choose how frequently Middle East Scope | MES sweeps your official pages and news
            websites for breaking Middle East developments.
          </p>

          <div className="mt-5 pt-4 border-t border-stone-200 space-y-2 text-xs text-stone-600">
            <div className="flex items-center justify-between">
              <span>Next scheduled sweep</span>
              <span
                data-testid="schedule-countdown"
                className="font-mono tabular-nums font-medium text-[#181614]"
              >
                {cadence === 0
                  ? 'Manual only'
                  : nextSweepMsRemaining !== null
                    ? formatCountdown(nextSweepMsRemaining)
                    : '--:--:--'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Last completed sweep</span>
              <span className="font-mono tabular-nums text-[#181614]">
                {lastSweepIso ? formatRelativeTime(lastSweepIso) : 'Not run yet'}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-stone-200 p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {CADENCE_OPTIONS.map((option) => {
              const selected = cadence === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onCadenceChange(option.value)}
                  aria-pressed={selected}
                  className={`p-3.5 text-left border rounded-sm transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#181614] bg-[#181614] text-[#FAF8F4]'
                      : 'border-stone-200 bg-[#FAF8F4]/50 text-[#181614] hover:border-stone-400'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{option.label}</span>
                  </div>
                  <p
                    className={`mt-1.5 text-xs ${
                      selected ? 'text-stone-300' : 'text-stone-500'
                    }`}
                  >
                    {option.detail}
                  </p>
                </button>
              );
            })}
          </div>

          {/* On-Demand Focus Sweep */}
          <div className="pt-5 border-t border-stone-200 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <label className="flex-1 text-xs font-medium text-stone-600">
              Optional Topic Focus for Immediate Sweep
              <input
                type="text"
                value={focusTopic}
                onChange={(e) => setFocusTopic(e.target.value)}
                placeholder="e.g., Egypt Cabinet decisions, Suez Canal, Gaza mediation, Central Bank"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-stone-200 rounded-sm text-[#181614] placeholder:text-stone-400 focus:outline-none focus:border-[#181614]"
              />
            </label>
            <button
              type="button"
              onClick={() => onRunSweep(focusTopic)}
              disabled={isSweeping}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-[#181614] text-[#FAF8F4] hover:bg-stone-800 disabled:opacity-60 rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSweeping ? 'animate-spin' : ''}`} />
              <span>{isSweeping ? 'Sweeping...' : 'Run Sweep Now'}</span>
            </button>
          </div>

          {/* External 24/7 Cloud Cron Endpoint */}
          <div className="pt-4 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-600">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="font-medium text-[#181614] whitespace-nowrap shrink-0">
                Server Cron Endpoint
              </span>
              <span aria-hidden="true" className="text-stone-300 shrink-0">
                ·
              </span>
              <span className="font-mono truncate" title={cronUrl}>
                {cronUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyCron}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-stone-200 text-[#181614] hover:bg-stone-100 rounded-sm whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              {copiedCron ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy URL</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Section 02: Configured Official Pages & News Websites */}
      <section
        aria-labelledby="sources-heading"
        className="pt-8 border-t border-stone-200 grid grid-cols-1 lg:grid-cols-12 gap-8"
      >
        <div className="lg:col-span-4 space-y-6">
          <div>
            <h2 id="sources-heading" className="font-serif text-xl font-semibold text-[#181614]">
              02. Monitored Sources
            </h2>
            <p className="mt-2 text-sm text-stone-600 leading-relaxed">
              Add official Egyptian government portals, verified Facebook pages, wire agencies, and
              regional news sites. Official portals automatically carry higher priority weight.
            </p>
          </div>

          {/* Add New Source Form */}
          <form
            onSubmit={handleSubmitSource}
            noValidate
            className="bg-white border border-stone-200 p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-[#181614]">Add Source or Facebook Page</h3>

            <label className="block text-xs font-medium text-stone-600">
              Source Name
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g., Ministry of Foreign Affairs Egypt"
                className="mt-1 w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-stone-200 rounded-sm text-[#181614] focus:outline-none focus:border-[#181614]"
              />
            </label>

            <label className="block text-xs font-medium text-stone-600">
              Website or Official Facebook URL
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.facebook.com/... or https://..."
                className="mt-1 w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-stone-200 rounded-sm text-[#181614] focus:outline-none focus:border-[#181614]"
              />
            </label>

            <label className="block text-xs font-medium text-stone-600">
              Country / Desk Beat
              <input
                type="text"
                value={countryInput}
                onChange={(e) => setCountryInput(e.target.value)}
                placeholder="Egypt, Middle East, Gulf, Levant"
                className="mt-1 w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-stone-200 rounded-sm text-[#181614] focus:outline-none focus:border-[#181614]"
              />
            </label>

            {formError && (
              <p role="alert" className="text-xs text-[#9F1239] font-medium">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#181614] text-[#FAF8F4] hover:bg-stone-800 rounded-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Source</span>
            </button>
          </form>
        </div>

        {/* Active Sources Table/List */}
        <div className="lg:col-span-8">
          <div className="mb-3 bg-white border border-stone-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-[#181614]">
                Live Scraper Health Check
              </span>
              {testedReports.length > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {okReportsCount} working
                  </span>
                  {failedReportsCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {failedReportsCount} failed
                    </span>
                  )}
                </>
              ) : (
                <span className="text-stone-500">
                  Test every source in your database in ~4 seconds (no AI quota used).
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {onTestAllSources && (
                <button
                  type="button"
                  onClick={onTestAllSources}
                  disabled={isTestingSources || isSweeping || sources.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181614] text-[#FAF8F4] hover:bg-stone-800 disabled:opacity-60 rounded-sm transition-colors cursor-pointer"
                >
                  <Activity className={`w-3.5 h-3.5 ${isTestingSources ? 'animate-pulse' : ''}`} />
                  <span>{isTestingSources ? 'Testing all sources...' : 'Test All Sources'}</span>
                </button>
              )}
              {testedReports.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyDiagnosticsReport}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-stone-200 text-[#181614] hover:bg-stone-100 rounded-sm transition-colors cursor-pointer"
                >
                  {copiedReport ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Report Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Report</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-stone-200 divide-y divide-stone-200">
            {sources.map((src) => {
              const report = sourceReports.find((r) => r.sourceId === src.id);
              return (
                <div
                  key={src.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500">
                      <span className="font-medium text-[#181614]">{kindLabel(src.kind)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{src.country}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Weight {src.authorityWeight}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          src.enabled ? 'text-emerald-700 font-medium' : 'text-stone-400'
                        }
                      >
                        {src.enabled ? 'Active' : 'Paused'}
                      </span>
                    </div>

                    <h3 className="mt-1 font-serif text-lg font-semibold text-[#181614] truncate">
                      {src.name}
                    </h3>

                    {isSafeHttpUrl(src.url) && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-mono text-stone-600 hover:text-[#9F1239] break-all"
                      >
                        <span>{src.url}</span>
                        <ArrowUpRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    )}

                    {report && (
                      <p
                        className={`mt-1.5 text-xs ${
                          report.method === 'failed' ? 'text-red-700 font-medium' : 'text-stone-500'
                        }`}
                      >
                        Last sweep:{' '}
                        <span
                          className={
                            report.method === 'failed' ? 'text-red-700' : 'text-[#181614]'
                          }
                        >
                          {report.method === 'failed' && report.error ? report.error : report.note}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleSource(src.id)}
                      aria-label={`${src.enabled ? 'Pause' : 'Enable'} ${src.name}`}
                      className={`px-3 py-1.5 text-xs font-medium border rounded-sm transition-colors cursor-pointer ${
                        src.enabled
                          ? 'border-stone-300 text-[#181614] hover:bg-stone-100'
                          : 'border-[#181614] bg-[#181614] text-[#FAF8F4]'
                      }`}
                    >
                      {src.enabled ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSource(src.id)}
                      aria-label={`Remove ${src.name}`}
                      className="p-2 text-stone-500 hover:text-[#9F1239] border border-stone-200 hover:border-[#9F1239]/40 rounded-sm transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Recent Sweep Log */}
          <div className="mt-8">
            <h3 className="font-serif text-lg font-semibold text-[#181614] mb-3">
              Recent Sweep Activity
            </h3>
            <div className="bg-white border border-stone-200 overflow-x-auto">
              {sweepHistory.length === 0 ? (
                <div className="p-6 text-xs text-stone-500">
                  No live sweeps recorded yet. Click Run Sweep Now to collect live headlines.
                </div>
              ) : (
                <table className="w-full text-left text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs text-stone-500 bg-[#FAF8F4]">
                      <th className="py-2.5 px-4 font-medium">Time</th>
                      <th className="py-2.5 px-4 font-medium">Trigger</th>
                      <th className="py-2.5 px-4 font-medium text-right">Sources</th>
                      <th className="py-2.5 px-4 font-medium text-right">Stories</th>
                      <th className="py-2.5 px-4 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {sweepHistory.slice(0, 6).map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-stone-600 whitespace-nowrap">
                          {formatRelativeTime(item.timestamp)}
                        </td>
                        <td className="py-3 px-4 capitalize text-xs font-medium text-[#181614] whitespace-nowrap">
                          {item.trigger}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-right text-stone-700">
                          {item.sourcesScanned}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-right text-stone-700">
                          {item.storiesFound}
                        </td>
                        <td className="py-3 px-4 text-xs text-stone-600">{item.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </section>
      {/* Section 03: Manager Access Allowlist */}
      <ManagerAccessPanel
        currentUid={currentUid}
        currentEmail={currentEmail}
        role={managerRole}
        onNotify={onNotify}
      />
    </div>
  );
}
