import {
  Activity,
  Bot,
  FileSearch,
  FlaskConical,
  LayoutDashboard,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import type { NavRoute } from '../types/breakpoint';

interface SidebarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  pendingReviewCount: number;
  runningScanCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  route: NavRoute;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { route: 'overview', label: 'Overview', icon: LayoutDashboard },
  { route: 'assistants', label: 'Assistants', icon: Bot },
  { route: 'scans', label: 'Scans', icon: Activity },
  { route: 'findings', label: 'Findings', icon: FileSearch },
  { route: 'regression', label: 'Regression Tests', icon: FlaskConical },
  { route: 'settings', label: 'Settings', icon: Settings },
];

function SidebarContent({
  activeRoute,
  onNavigate,
  pendingReviewCount,
  runningScanCount,
  onCloseMobile,
}: Omit<SidebarProps, 'mobileOpen'>) {
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-[#E5E7EB] px-4">
        <button
          type="button"
          onClick={() => {
            onNavigate('overview');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#18181B] text-white">
            <Shield className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="text-[14px] font-semibold tracking-[-0.02em] text-[#111827]">
            BreakPoint AI
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-md text-[#4B5563] hover:bg-[#F3F4F6] lg:hidden"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      <nav aria-label="Primary" className="flex-1 space-y-0.5 px-2.5 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.route;
          const count =
            item.route === 'findings' && pendingReviewCount > 0
              ? pendingReviewCount
              : item.route === 'scans' && runningScanCount > 0
                ? runningScanCount
                : null;

          return (
            <button
              key={item.route}
              type="button"
              onClick={() => {
                onNavigate(item.route);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 min-h-[38px] lg:min-h-[34px] ${
                isActive
                  ? 'bg-[#F3F4F6] text-[#111827]'
                  : 'text-[#4B5563] hover:bg-[#F7F7F5] hover:text-[#111827]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#111827]' : 'text-[#6B7280]'}`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
              {count !== null && (
                <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#E5E7EB] px-4 py-3">
        <p className="text-[11px] font-medium text-[#4B5563]">
          Public Demo Environment
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-[#6B7280]">
          Synthetic fixtures only. Session keys stay in memory.
        </p>
      </div>
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  return (
    <>
      {/* Desktop fixed 220px sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] border-r border-[#E5E7EB] bg-white lg:block">
        <SidebarContent
          activeRoute={props.activeRoute}
          onNavigate={props.onNavigate}
          pendingReviewCount={props.pendingReviewCount}
          runningScanCount={props.runningScanCount}
          onCloseMobile={props.onCloseMobile}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      {props.mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#111827]/25"
            onClick={props.onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-[260px] max-w-[82vw] border-r border-[#E5E7EB] bg-white shadow-xl">
            <SidebarContent
              activeRoute={props.activeRoute}
              onNavigate={props.onNavigate}
              pendingReviewCount={props.pendingReviewCount}
              runningScanCount={props.runningScanCount}
              onCloseMobile={props.onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
