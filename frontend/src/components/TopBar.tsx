import { KeyRound, Menu } from 'lucide-react';
import type { NavRoute, SessionKeyStatus } from '../types/breakpoint';

interface TopBarProps {
  activeRoute: NavRoute;
  geminiKey: SessionKeyStatus;
  groqKey: SessionKeyStatus;
  onOpenMobileMenu: () => void;
  onOpenSettings: () => void;
}

const ROUTE_TITLES: Record<NavRoute, string> = {
  overview: 'Overview',
  assistants: 'Assistants',
  scans: 'Scans',
  findings: 'Findings',
  regression: 'Regression Tests',
  settings: 'Settings',
};

export function TopBar({
  activeRoute,
  geminiKey,
  groqKey,
  onOpenMobileMenu,
  onOpenSettings,
}: TopBarProps) {
  const configuredCount = (geminiKey.configured ? 1 : 0) + (groqKey.configured ? 1 : 0);

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#E5E7EB] bg-white px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[#E5E7EB] text-[#111827] hover:bg-[#F7F7F5] lg:hidden shrink-0"
        >
          <Menu className="h-4 w-4" strokeWidth={1.75} />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          <span className="hidden text-[#6B7280] sm:inline whitespace-nowrap">BreakPoint AI</span>
          <span className="hidden text-[#D1D5DB] sm:inline" aria-hidden="true">/</span>
          <h1 className="truncate font-semibold tracking-[-0.02em] text-[#111827] whitespace-nowrap">
            {ROUTE_TITLES[activeRoute]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden items-center gap-1.5 rounded border border-[#E5E7EB] bg-[#F7F7F5] px-2 py-1 text-[11px] font-medium text-[#4B5563] sm:inline-flex whitespace-nowrap shrink-0">
          Demo Environment — Synthetic Data
        </span>

        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-medium text-[#374151] transition-colors hover:bg-[#F7F7F5] whitespace-nowrap shrink-0"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#6B7280] shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span className="hidden sm:inline">Session keys:</span>
          <span className="font-mono text-[11px] tabular-nums text-[#111827]">
            {configuredCount === 0 ? 'Demo mode' : `${configuredCount}/2 active`}
          </span>
        </button>
      </div>
    </header>
  );
}
