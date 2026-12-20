'use client';

import {
  Inbox,
  Layers,
  LogOut,
  RefreshCw,
  Rss,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import type { ScheduleCadence } from '@/lib/types';
import { formatCountdown, formatRelativeTime } from '@/lib/news-engine';

export type WorkspaceTab = 'desk' | 'scraped' | 'instagram' | 'sources' | 'telegram';

interface ManagerNavProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onRunSweep: () => void;
  isSweeping: boolean;
  queueCount: number;
  scrapedCount: number;
  activeSourcesCount: number;
  cadence: ScheduleCadence;
  nextSweepMsRemaining: number | null;
  lastSweepIso: string | null;
  managerEmail: string;
  managerRole: 'admin' | 'manager';
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  breadcrumb: string;
  icon: typeof Inbox;
}> = [
  {
    id: 'desk',
    label: 'Publishing Queue',
    shortLabel: 'Queue',
    breadcrumb: 'Publishing Queue',
    icon: Inbox,
  },
  {
    id: 'scraped',
    label: 'Scraped Feeds',
    shortLabel: 'Scraped',
    breadcrumb: 'Scraped Pages & Live Feeds',
    icon: Rss,
  },
  {
    id: 'instagram',
    label: 'Instagram Studio',
    shortLabel: 'Studio',
    breadcrumb: 'Instagram Post Studio',
    icon: Layers,
  },
  {
    id: 'sources',
    label: 'Sources & Schedule',
    shortLabel: 'Sources',
    breadcrumb: 'Sources & Schedule',
    icon: SlidersHorizontal,
  },
  {
    id: 'telegram',
    label: 'Telegram Bot',
    shortLabel: 'Telegram',
    breadcrumb: 'Telegram Bot',
    icon: Send,
  },
];

export function ManagerSidebar({
  activeTab,
  onTabChange,
  queueCount,
  scrapedCount,
  activeSourcesCount,
  cadence,
  nextSweepMsRemaining,
  lastSweepIso,
  managerEmail,
  managerRole,
  onSignOut,
}: Omit<ManagerNavProps, 'onRunSweep' | 'isSweeping'>) {
  const getCount = (id: WorkspaceTab): number | null => {
    if (id === 'desk') return queueCount;
    if (id === 'scraped') return scrapedCount;
    if (id === 'sources') return activeSourcesCount;
    return null;
  };

  return (
    <aside
      aria-label="Manager console navigation"
      className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen"
    >
      {/* Brand Lockup */}
      <div className="h-14 px-5 border-b border-slate-200 flex items-center">
        <button
          type="button"
          onClick={() => onTabChange('desk')}
          className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C] cursor-pointer"
        >
          <span className="block font-serif text-[15px] font-semibold tracking-tight text-slate-900 leading-tight">
            Middle East Scope | MES
          </span>
          <span className="mt-1 block text-[11px] font-medium text-slate-500">
            Newsroom &amp; Page Manager
          </span>
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Primary workspace navigation" className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const count = getCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C] ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count !== null && (
                <span
                  className={`font-mono tabular-nums text-xs ${
                    isActive ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Operational Schedule Footer */}
      <div className="p-4 border-t border-slate-200 text-xs space-y-1.5 text-slate-600">
        <div className="flex items-center justify-between">
          <span>Sweep schedule</span>
          <span className="font-mono tabular-nums font-medium text-slate-900">
            {cadence === 0 ? 'Manual' : `Every ${cadence}h`}
          </span>
        </div>
        {cadence !== 0 && (
          <div className="flex items-center justify-between">
            <span>Next run</span>
            <span className="font-mono tabular-nums text-slate-800">
              {nextSweepMsRemaining !== null ? formatCountdown(nextSweepMsRemaining) : '--:--:--'}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span>Last scrape</span>
          <span className="font-mono tabular-nums text-slate-800">
            {lastSweepIso ? formatRelativeTime(lastSweepIso) : 'Not yet'}
          </span>
        </div>
      </div>

      {/* Signed-in Manager Account Footer */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-slate-500">
            {managerRole === 'admin' ? 'Workspace Owner' : 'Approved Manager'}
          </p>
          <p className="text-xs font-mono text-slate-800 truncate" title={managerEmail}>
            {managerEmail}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out of manager console"
          title="Sign out"
          className="p-2 text-slate-600 hover:text-[#BE123C] hover:bg-white border border-transparent hover:border-slate-200 rounded-md transition-colors shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}

export default function TopHeader({
  activeTab,
  onTabChange,
  onRunSweep,
  isSweeping,
  onSignOut,
}: Pick<ManagerNavProps, 'activeTab' | 'onTabChange' | 'onRunSweep' | 'isSweeping' | 'onSignOut'>) {
  const activeItem = NAV_ITEMS.find((i) => i.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        {/* Left: Breadcrumb on desktop, Wordmark on mobile */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onTabChange('desk')}
            className="lg:hidden font-serif text-base sm:text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Middle East Scope | MES
          </button>

          <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-500 whitespace-nowrap">Operations</span>
            <span aria-hidden="true" className="text-slate-300">
              /
            </span>
            <span className="font-semibold text-slate-900 truncate">
              {activeItem.breadcrumb}
            </span>
          </div>
        </div>

        {/* Right: Single Primary Action + Mobile Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRunSweep}
            disabled={isSweeping}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 transition-colors rounded-md whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSweeping ? 'animate-spin' : ''}`} />
            <span>{isSweeping ? 'Sweeping...' : 'Run News Sweep'}</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="lg:hidden p-2 text-slate-600 hover:text-[#BE123C] border border-slate-200 rounded-md cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Compact Mobile Navigation Row */}
      <nav
        aria-label="Mobile workspace navigation"
        className="lg:hidden grid grid-cols-5 border-t border-slate-200 px-1"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2.5 text-center text-[11px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? 'border-[#BE123C] text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.shortLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
