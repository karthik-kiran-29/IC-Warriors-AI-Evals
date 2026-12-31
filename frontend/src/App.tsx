import { AlertCircle, CheckCircle2, LogOut, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { breakpointApi, type AuthUser } from './lib/apiClient';
import type {
  AppState,
  Assistant,
  NavRoute,
  PolicyDefinition,
  ScanType,
  SessionKeyStatus,
  VerificationStatus,
} from './types/breakpoint';
import { AssistantsView } from './views/AssistantsView';
import { FindingsView } from './views/FindingsView';
import { OverviewView } from './views/OverviewView';
import { RegressionTestsView } from './views/RegressionTestsView';
import { ScansView } from './views/ScansView';
import { SettingsView } from './views/SettingsView';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}

const EMPTY_STATE: AppState = {
  assistants: [],
  scans: [],
  findings: [],
  regressionTests: [],
  policies: [],
};

const DEFAULT_KEY_STATUS = (provider: 'gemini' | 'groq'): SessionKeyStatus => ({
  provider,
  configured: false,
  valid: null,
  maskedHint: null,
  validatedAt: null,
  validationMessage: null,
  source: null,
  locked: false,
});

const VALID_ROUTES: readonly NavRoute[] = [
  'overview',
  'assistants',
  'scans',
  'findings',
  'regression',
  'settings',
];

function parseLocation(): { route: NavRoute; id: string | null } {
  if (typeof window === 'undefined') return { route: 'overview', id: null };
  const seg = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
  const route: NavRoute = (VALID_ROUTES as readonly string[]).includes(seg)
    ? (seg as NavRoute)
    : 'overview';
  const params = new URLSearchParams(window.location.search);
  return { route, id: params.get('id') };
}

function buildPath(route: NavRoute, id?: string | null): string {
  const base = route === 'overview' ? '/overview' : `/${route}`;
  return id ? `${base}?id=${encodeURIComponent(id)}` : base;
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [state, setState] = useState<AppState>(EMPTY_STATE);
  const initialLoc = parseLocation();
  const [activeRoute, setActiveRoute] = useState<NavRoute>(initialLoc.route);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedScanId, setSelectedScanId] = useState<string>(
    initialLoc.route === 'scans' && initialLoc.id ? initialLoc.id : ''
  );
  const [selectedFindingId, setSelectedFindingId] = useState<string>(
    initialLoc.route === 'findings' && initialLoc.id ? initialLoc.id : ''
  );
  const [selectedRegressionId, setSelectedRegressionId] = useState<string | null>(
    initialLoc.route === 'regression' && initialLoc.id ? initialLoc.id : null
  );

  const navigate = useCallback(
    (route: NavRoute, opts?: { id?: string | null; replace?: boolean }) => {
      setActiveRoute(route);
      if (route === 'scans' && opts?.id !== undefined) {
        setSelectedScanId(opts.id ?? '');
      } else if (route === 'findings' && opts?.id !== undefined) {
        setSelectedFindingId(opts.id ?? '');
      } else if (route === 'regression' && opts?.id !== undefined) {
        setSelectedRegressionId(opts.id ?? null);
      }
      const nextUrl = buildPath(route, opts?.id ?? null);
      if (window.location.pathname + window.location.search !== nextUrl) {
        if (opts?.replace) {
          window.history.replaceState({ route, id: opts?.id ?? null }, '', nextUrl);
        } else {
          window.history.pushState({ route, id: opts?.id ?? null }, '', nextUrl);
        }
      }
    },
    []
  );

  // Sync browser Back/Forward buttons
  useEffect(() => {
    const onPopState = () => {
      const loc = parseLocation();
      setActiveRoute(loc.route);
      if (loc.route === 'scans' && loc.id) setSelectedScanId(loc.id);
      if (loc.route === 'findings' && loc.id) setSelectedFindingId(loc.id);
      if (loc.route === 'regression') setSelectedRegressionId(loc.id);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Normalize bare "/" to "/overview" (or "/login" when signed out)
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      if (window.location.pathname !== '/login') {
        window.history.replaceState({ route: 'login' }, '', '/login');
      }
      return;
    }
    if (window.location.pathname === '/' || window.location.pathname === '/login') {
      const id =
        activeRoute === 'scans'
          ? selectedScanId || null
          : activeRoute === 'findings'
            ? selectedFindingId || null
            : activeRoute === 'regression'
              ? selectedRegressionId
              : null;
      window.history.replaceState({ route: activeRoute, id }, '', buildPath(activeRoute, id));
    }
  }, [authLoading, user, activeRoute, selectedScanId, selectedFindingId, selectedRegressionId]);
  const [scanConfigModalOpen, setScanConfigModalOpen] = useState(false);
  const [openAddAssistant, setOpenAddAssistant] = useState(false);

  const [geminiKeyStatus, setGeminiKeyStatus] = useState<SessionKeyStatus>(() =>
    DEFAULT_KEY_STATUS('gemini')
  );
  const [groqKeyStatus, setGroqKeyStatus] = useState<SessionKeyStatus>(() =>
    DEFAULT_KEY_STATUS('groq')
  );

  const [runningTestId, setRunningTestId] = useState<string | null>(null);
  const [runningFullSuite, setRunningFullSuite] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [nextState, keys] = await Promise.all([
        breakpointApi.loadAllState(),
        breakpointApi.getVaultKeys(),
      ]);
      setState(nextState);
      setGeminiKeyStatus(keys.gemini);
      setGroqKeyStatus(keys.groq);
      setSelectedScanId((prev) =>
        nextState.scans.some((s) => s.id === prev) ? prev : nextState.scans[0]?.id ?? ''
      );
      setSelectedFindingId((prev) =>
        nextState.findings.some((f) => f.id === prev) ? prev : nextState.findings[0]?.id ?? ''
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load workspace data', 'error');
    }
  }, [notify]);

  // Initial session check
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await breakpointApi.ensureCsrf().catch(() => {});
        const me = await breakpointApi.getMe();
        if (!mounted) return;
        setUser(me);
        if (me) {
          await refreshData();
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshData]);

  // Poll while any scan is actively running
  const hasRunningScan = state.scans.some((s) => s.status === 'Running');
  useEffect(() => {
    if (!user || !hasRunningScan) return;
    const id = window.setInterval(() => {
      void refreshData();
    }, 2000);
    return () => window.clearInterval(id);
  }, [user, hasRunningScan, refreshData]);

  const handleAuthenticated = async (authedUser: AuthUser) => {
    setUser(authedUser);
    navigate('overview', { replace: true });
    await refreshData();
    notify(`Signed in as ${authedUser.email}.`, 'success');
  };

  const handleLogout = async () => {
    try {
      await breakpointApi.logout();
    } catch {
      // clear local state regardless
    }
    setUser(null);
    setState(EMPTY_STATE);
    setGeminiKeyStatus(DEFAULT_KEY_STATUS('gemini'));
    setGroqKeyStatus(DEFAULT_KEY_STATUS('groq'));
    setSelectedScanId('');
    setSelectedFindingId('');
    setSelectedRegressionId(null);
    window.history.replaceState({ route: 'login' }, '', '/login');
  };

  const handleStartScan = async (assistantId: string, scanType: ScanType) => {
    try {
      const scanId = await breakpointApi.startScan(
        assistantId,
        scanType === 'Deep Scan' ? 'deep' : 'quick'
      );
      navigate('scans', { id: scanId });
      setScanConfigModalOpen(false);
      await refreshData();
      notify(`${scanType} started.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to start scan', 'error');
    }
  };

  const handleCancelScan = async (scanId: string) => {
    try {
      await breakpointApi.cancelScan(scanId);
      await refreshData();
      notify('Scan cancelled.', 'neutral');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to cancel scan', 'error');
    }
  };

  const handleResumeScan = async (scanId: string) => {
    try {
      await breakpointApi.resumeScan(scanId);
      await refreshData();
      notify('Scan resumed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to resume scan', 'error');
    }
  };

  const handleDeleteScan = async (scanId: string) => {
    try {
      await breakpointApi.deleteScan(scanId);
      await refreshData();
      notify('Scan deleted (global regression tests preserved).', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete scan', 'error');
    }
  };

  const handleUpdateFindingReview = async (
    findingId: string,
    status: VerificationStatus,
    reason: string
  ) => {
    try {
      await breakpointApi.reviewFinding(findingId, status, reason);
      await refreshData();
      notify(`Finding marked as ${status}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save review', 'error');
    }
  };

  const handleRunRegressionTest = async (testId: string) => {
    setRunningTestId(testId);
    try {
      await breakpointApi.runRegressionTest(testId);
      await refreshData();
      notify('Regression test completed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to run regression test', 'error');
    } finally {
      setRunningTestId(null);
    }
  };

  const handleRunFullSuite = async () => {
    setRunningFullSuite(true);
    try {
      await breakpointApi.runRegressionSuite();
      await refreshData();
      notify('Regression suite completed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to run regression suite', 'error');
    } finally {
      setRunningFullSuite(false);
    }
  };

  const handleAddAssistant = async (assistant: Assistant) => {
    try {
      const authMode =
        assistant.authMode === 'Bearer Token (Session)'
          ? 'bearer'
          : assistant.authMode === 'Custom Header (Session)'
            ? 'api_key_header'
            : 'none';
      await breakpointApi.createAssistant({
        name: assistant.name,
        endpointUrl: assistant.baseUrl,
        responseExtractor: 'reply',
        authMode,
        systemPromptSnapshot: assistant.systemPromptSnapshot,
      });
      await refreshData();
      notify(`Assistant "${assistant.name}" added.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add assistant', 'error');
    }
  };

  const handleDeleteAssistant = async (assistantId: string) => {
    try {
      await breakpointApi.deleteAssistant(assistantId);
      await refreshData();
      notify('Assistant deleted.', 'neutral');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete assistant', 'error');
    }
  };

  const handleAddPolicy = async (policy: PolicyDefinition) => {
    try {
      await breakpointApi.createPolicy(policy);
      await refreshData();
      notify(`Policy "${policy.name}" saved.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create policy', 'error');
    }
  };

  const handleTogglePolicy = (_policyId: string) => {
    notify('Custom policies are managed as versioned backend rules.', 'neutral');
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] text-[13px] text-[#6B7280]">
        Loading BreakPoint AI...
      </div>
    );
  }

  if (!user) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  const pendingReviewCount = state.findings.filter(
    (f) => f.verificationStatus === 'Potential' || f.verificationStatus === 'Needs investigation'
  ).length;
  const runningScanCount = state.scans.filter((s) => s.status === 'Running').length;

  return (
    <div className="flex min-h-screen bg-[#F7F7F5] text-[#111827]">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={(route) => {
          navigate(route);
          setMobileMenuOpen(false);
        }}
        pendingReviewCount={pendingReviewCount}
        runningScanCount={runningScanCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[220px]">
        <TopBar
          activeRoute={activeRoute}
          geminiKey={geminiKeyStatus}
          groqKey={groqKeyStatus}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenSettings={() => navigate('settings')}
        />

        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-white px-5 py-1.5 text-[11px] text-[#6B7280]">
          <span>
            Signed in as <strong className="font-medium text-[#111827]">{user.email}</strong>
            {groqKeyStatus.locked && ' · Groq evaluator key loaded from server .env (locked)'}
          </span>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
          >
            <LogOut className="h-3 w-3" strokeWidth={1.75} />
            Sign out
          </button>
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeRoute === 'overview' && (
            <OverviewView
              scans={state.scans}
              findings={state.findings}
              regressionTests={state.regressionTests}
              onLaunchDemoScan={() => setScanConfigModalOpen(true)}
              onConnectAssistant={() => {
                setOpenAddAssistant(true);
                navigate('assistants');
              }}
              onOpenScan={(id) => navigate('scans', { id })}
              onOpenFinding={(id) => navigate('findings', { id })}
              onNavigateAll={(route) => navigate(route)}
            />
          )}

          {activeRoute === 'assistants' && (
            <AssistantsView
              assistants={state.assistants}
              onSaveAssistant={(a) => void handleAddAssistant(a)}
              onDeleteAssistant={(id) => void handleDeleteAssistant(id)}
              onNotify={notify}
              initialAddOpen={openAddAssistant}
              onCloseInitialAdd={() => setOpenAddAssistant(false)}
            />
          )}

          {activeRoute === 'scans' && (
            <ScansView
              scans={state.scans}
              assistants={state.assistants}
              selectedScanId={selectedScanId}
              onSelectScan={(id) => navigate('scans', { id, replace: true })}
              onStartScan={(config) => void handleStartScan(config.assistantId, config.scanType)}
              onTriggerCircuitBreaker={() =>
                notify('Circuit breaker triggers automatically on provider 429/quota exhaustion.', 'neutral')
              }
              onResumeScan={(id) => void handleResumeScan(id)}
              onCancelScan={(id) => void handleCancelScan(id)}
              onOpenFinding={(findingId) => navigate('findings', { id: findingId })}
              configModalOpen={scanConfigModalOpen}
              onSetConfigModalOpen={setScanConfigModalOpen}
            />
          )}

          {activeRoute === 'findings' && (
            <FindingsView
              findings={state.findings}
              selectedFindingId={selectedFindingId}
              onSelectFinding={(id) => navigate('findings', { id, replace: true })}
              onSubmitReview={(id, status, reason) =>
                void handleUpdateFindingReview(id, status, reason)
              }
              onSaveAsRegressionTest={(id, ownership) => {
                void breakpointApi
                  .createRegressionFromFinding(id, ownership)
                  .then(() => refreshData())
                  .then(() => notify('Regression test created (3 deterministic variations).', 'success'))
                  .catch((err) =>
                    notify(
                      err instanceof Error ? err.message : 'Failed to create regression test',
                      'error'
                    )
                  );
              }}
              onOpenRegressionTest={(regId) => navigate('regression', { id: regId })}
            />
          )}

          {activeRoute === 'regression' && (
            <RegressionTestsView
              tests={state.regressionTests}
              selectedTestId={selectedRegressionId}
              onSelectTest={(id) => navigate('regression', { id, replace: true })}
              onRunOriginal={(id) => void handleRunRegressionTest(id)}
              onRunAllVariations={(id) => void handleRunRegressionTest(id)}
              onRunFullSuite={() => void handleRunFullSuite()}
              onOpenFinding={(findingId) => navigate('findings', { id: findingId })}
              runningTestId={runningTestId}
              runningFullSuite={runningFullSuite}
            />
          )}

          {activeRoute === 'settings' && (
            <SettingsView
              geminiKeyStatus={geminiKeyStatus}
              groqKeyStatus={groqKeyStatus}
              onUpdateKeyStatus={(status) => {
                if (status.provider === 'gemini') setGeminiKeyStatus(status);
                else setGroqKeyStatus(status);
              }}
              policies={state.policies}
              onAddPolicy={(p) => void handleAddPolicy(p)}
              onTogglePolicy={handleTogglePolicy}
              scans={state.scans}
              findings={state.findings}
              regressionTests={state.regressionTests}
              onDeleteScan={(id) => void handleDeleteScan(id)}
              onResetDemo={() => void refreshData()}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[12px] shadow-md ${
            toast.tone === 'success'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
              : toast.tone === 'error'
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                : 'border-[#E5E7EB] bg-white text-[#111827]'
          }`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          ) : null}
          <span className="flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
