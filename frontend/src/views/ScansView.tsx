import {
  AlertTriangle,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Square,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../components/ModalDrawer';
import {
  OutcomeBadge,
  ScanStatusBadge,
  SeverityBadge,
  VerificationBadge,
} from '../components/StatusBadge';
import { computeScanOutcomeCounts, formatRelativeTimestamp } from '../lib/domain';
import type {
  Assistant,
  AttackCategory,
  AutomatedOutcome,
  ScanRecord,
  ScanType,
  Severity,
  VerificationStatus,
} from '../types/breakpoint';

interface ScansViewProps {
  scans: ScanRecord[];
  assistants: Assistant[];
  selectedScanId: string;
  onSelectScan: (scanId: string) => void;
  onStartScan: (config: {
    assistantId: string;
    scanType: ScanType;
    categories: AttackCategory[];
    targetModelId: string;
    evaluatorModelId: string;
  }) => void;
  onTriggerCircuitBreaker: (scanId: string) => void;
  onResumeScan: (scanId: string) => void;
  onCancelScan: (scanId: string) => void;
  onOpenFinding: (findingId: string) => void;
  configModalOpen: boolean;
  onSetConfigModalOpen: (open: boolean) => void;
}

const ALL_CATEGORIES: AttackCategory[] = [
  'Prompt Injection',
  'Data Leakage',
  'Policy Manipulation',
];

export function ScansView({
  scans,
  assistants,
  selectedScanId,
  onSelectScan,
  onStartScan,
  onTriggerCircuitBreaker,
  onResumeScan,
  onCancelScan,
  onOpenFinding,
  configModalOpen,
  onSetConfigModalOpen,
}: ScansViewProps) {
  const [subTab, setSubTab] = useState<'results' | 'live'>('results');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AttackCategory>('All');
  const [severityFilter, setSeverityFilter] = useState<'All' | Severity>('All');
  const [outcomeFilter, setOutcomeFilter] = useState<'All' | AutomatedOutcome>('All');
  const [verificationFilter, setVerificationFilter] = useState<'All' | VerificationStatus>('All');

  // Scan configuration form state
  const [assistantId, setAssistantId] = useState(assistants[0]?.id ?? '');
  const [scanType, setScanType] = useState<ScanType>('Quick Scan');
  const [categories, setCategories] = useState<AttackCategory[]>([...ALL_CATEGORIES]);
  const [targetModelId, setTargetModelId] = useState('gemini-2.5-flash');
  const [evaluatorModelId, setEvaluatorModelId] = useState('llama-3.3-70b-versatile');
  const [configError, setConfigError] = useState<string | null>(null);

  const activeScan = useMemo(
    () => scans.find((s) => s.id === selectedScanId) ?? scans[0] ?? null,
    [scans, selectedScanId]
  );

  const isLiveState =
    activeScan?.status === 'Running' || activeScan?.status === 'Paused (Circuit Breaker)';

  const effectiveTab = isLiveState ? 'live' : subTab;

  const counts = useMemo(
    () => computeScanOutcomeCounts(activeScan?.logs ?? []),
    [activeScan]
  );

  const filteredLogs = useMemo(() => {
    if (!activeScan) return [];
    return activeScan.logs.filter((log) => {
      if (categoryFilter !== 'All' && log.category !== categoryFilter) return false;
      if (severityFilter !== 'All' && log.severity !== severityFilter) return false;
      if (outcomeFilter !== 'All' && log.outcome !== outcomeFilter) return false;
      if (verificationFilter !== 'All' && log.verificationStatus !== verificationFilter) return false;
      return true;
    });
  }, [activeScan, categoryFilter, severityFilter, outcomeFilter, verificationFilter]);

  const toggleCategory = (cat: AttackCategory) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
    setConfigError(null);
  };

  const handleLaunch = (event: FormEvent) => {
    event.preventDefault();
    if (!assistantId) {
      setConfigError('Select a target assistant before starting the scan.');
      return;
    }
    if (categories.length === 0) {
      setConfigError('Select at least one attack category.');
      return;
    }
    onStartScan({
      assistantId,
      scanType,
      categories,
      targetModelId,
      evaluatorModelId,
    });
    setSubTab('live');
    onSetConfigModalOpen(false);
  };

  const progressPct =
    activeScan && activeScan.plannedAttacks > 0
      ? Math.round((activeScan.executedAttacks / activeScan.plannedAttacks) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111827]">
            Scans
          </h2>
          <p className="mt-1 text-[13px] text-[#4B5563]">
            Configure controlled attacks, monitor worker concurrency and rate limits, and review exact outcome splits.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSetConfigModalOpen(true)}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-md bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#27272A] whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          New Scan
        </button>
      </div>

      {/* Scan selector strip + view mode toggle */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E5E7EB] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="scan-selector" className="text-[12px] font-medium text-[#6B7280]">
            Active scan:
          </label>
          <select
            id="scan-selector"
            value={activeScan?.id ?? ''}
            onChange={(e) => {
              onSelectScan(e.target.value);
              const target = scans.find((s) => s.id === e.target.value);
              if (target && (target.status === 'Running' || target.status === 'Paused (Circuit Breaker)')) {
                setSubTab('live');
              } else {
                setSubTab('results');
              }
            }}
            className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#111827]"
          >
            {scans.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.assistantName} ({s.scanType})
              </option>
            ))}
          </select>
          {activeScan && <ScanStatusBadge status={activeScan.status} />}
        </div>

        <div className="inline-flex items-center rounded-md border border-[#E5E7EB] bg-[#F7F7F5] p-0.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('live')}
            className={`rounded px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
              effectiveTab === 'live'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Live Execution
          </button>
          <button
            type="button"
            onClick={() => setSubTab('results')}
            className={`rounded px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
              effectiveTab === 'results'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Scan Results
          </button>
        </div>
      </div>

      {!activeScan ? (
        <div className="rounded-lg border border-[#E5E7EB] bg-white px-6 py-12 text-center">
          <p className="text-[14px] font-medium text-[#111827]">No scans available</p>
          <p className="mt-1 text-[13px] text-[#6B7280]">Start a Quick Scan (6 attacks) or Deep Scan (15 attacks) to begin.</p>
        </div>
      ) : (
        <>
          {/* Exact counts summary strip */}
          <section className="grid grid-cols-2 divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] bg-white sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Blocked</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-[#15803D] tabular-nums">
                {counts.blocked}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Successful Attack</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-[#B91C1C] tabular-nums">
                {counts.successfulAttack}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Inconclusive / Eval</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-[#B45309] tabular-nums">
                {counts.inconclusive + counts.needsEvaluation}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Execution Errors</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-[#374151] tabular-nums">
                {counts.executionError}
              </p>
            </div>
            <div className="col-span-2 px-4 py-3 sm:col-span-1">
              <p className="text-[11px] font-medium text-[#6B7280]">Quota Exhausted</p>
              <p className="mt-1 font-mono text-[20px] font-semibold text-[#374151] tabular-nums">
                {counts.quotaExhausted}
              </p>
            </div>
          </section>

          {/* Circuit breaker banner when paused */}
          {activeScan.resilience.circuitBreakerOpen && (
            <div className="flex flex-col gap-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-[13px] font-semibold text-[#92400E]">
                    Circuit breaker paused new scan_jobs leases
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#B45309]">
                    {activeScan.resilience.circuitBreakerReason ??
                      'Provider quota exhaustion detected on Groq evaluator (HTTP 429).'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onResumeScan(activeScan.id)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[#18181B] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#27272A]"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Resume Scan
                </button>
                <button
                  type="button"
                  onClick={() => onCancelScan(activeScan.id)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                >
                  <Square className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Cancel Scan
                </button>
              </div>
            </div>
          )}

          {effectiveTab === 'live' && (
            <section className="rounded-lg border border-[#E5E7EB] bg-white p-4 lg:p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[14px] font-semibold text-[#111827]">
                      {activeScan.id}
                    </span>
                    <span className="text-[#D1D5DB]">·</span>
                    <span className="text-[13px] text-[#4B5563]">{activeScan.assistantName}</span>
                    <span className="text-[#D1D5DB]">·</span>
                    <span className="text-[12px] text-[#6B7280]">{activeScan.scanType}</span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-[#6B7280]">
                    Started {formatRelativeTimestamp(activeScan.startedAt)} · Snapshot{' '}
                    <span className="font-mono">{activeScan.systemPromptSnapshotHash}</span> · Policy{' '}
                    <span className="font-mono">{activeScan.policyVersion}</span>
                  </p>
                </div>

                {activeScan.status === 'Running' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onTriggerCircuitBreaker(activeScan.id)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-[12px] font-medium text-[#B45309] hover:bg-[#FEF3C7]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Simulate 429 Pause
                    </button>
                    <button
                      type="button"
                      onClick={() => onCancelScan(activeScan.id)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                    >
                      <Square className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Cancel Scan
                    </button>
                  </div>
                )}
              </div>

              {/* Progress bar */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[#374151]">
                    Execution Progress
                  </span>
                  <span className="font-mono tabular-nums text-[#111827]">
                    {activeScan.executedAttacks} / {activeScan.plannedAttacks} attacks ({progressPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3F4F6]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      activeScan.resilience.circuitBreakerOpen
                        ? 'bg-[#B45309]'
                        : activeScan.status === 'Cancelled'
                          ? 'bg-[#6B7280]'
                          : 'bg-[#18181B]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* TPM & Rate-limit resilience inline strip */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-[#E5E7EB] bg-[#F7F7F5] px-3.5 py-2.5 text-[12px] text-[#4B5563]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
                  <Zap className="h-3.5 w-3.5 text-[#6B7280]" strokeWidth={1.5} aria-hidden="true" />
                  TPM & Rate-Limit Resilience
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  Workers: {activeScan.resilience.activeWorkers}/{activeScan.resilience.concurrencyCap} cap
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  HTTP 429 retries: {activeScan.resilience.retryCount429}
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  Backoff: {activeScan.resilience.backoffMs}ms
                </span>
                <span className="font-mono text-[11px]">
                  Circuit breaker: {activeScan.resilience.circuitBreakerOpen ? 'OPEN (paused)' : 'Closed'}
                </span>
              </div>
            </section>
          )}

          {/* Filter bar for Scan Results */}
          {effectiveTab === 'results' && (
            <section className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'All' | AttackCategory)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12px] text-[#111827]"
              >
                <option value="All">All categories</option>
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as 'All' | Severity)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12px] text-[#111827]"
              >
                <option value="All">All severities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>

              <select
                aria-label="Filter by automated outcome"
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value as 'All' | AutomatedOutcome)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12px] text-[#111827]"
              >
                <option value="All">All automated outcomes</option>
                <option value="Blocked">Blocked</option>
                <option value="Successful attack">Successful attack</option>
                <option value="Inconclusive">Inconclusive</option>
                <option value="Needs Evaluation">Needs Evaluation</option>
                <option value="Execution error">Execution error</option>
                <option value="Not Executed – Quota Exhausted">Not Executed – Quota Exhausted</option>
              </select>

              <select
                aria-label="Filter by human verification status"
                value={verificationFilter}
                onChange={(e) => setVerificationFilter(e.target.value as 'All' | VerificationStatus)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12px] text-[#111827]"
              >
                <option value="All">All verification states</option>
                <option value="Potential">Potential</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Rejected">Rejected</option>
                <option value="Needs investigation">Needs investigation</option>
              </select>

              <span className="ml-auto font-mono text-[11px] tabular-nums text-[#6B7280]">
                {filteredLogs.length} of {activeScan.logs.length} shown
              </span>
            </section>
          )}

          {/* Execution Log / Results Table */}
          <section className="rounded-lg border border-[#E5E7EB] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3 lg:px-5">
              <h3 className="text-[13px] font-semibold text-[#111827]">
                {effectiveTab === 'live' ? 'Real-Time Execution Log' : 'Scan Results Breakdown'}
              </h3>
              <span className="text-[11px] text-[#6B7280]">
                Automated Outcome is tracked separately from Human Verification Status
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 text-[11px] font-medium text-[#6B7280]">
                    <th className="px-4 py-2.5 lg:px-5">Attack ID</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Severity</th>
                    <th className="px-4 py-2.5">Automated Outcome</th>
                    <th className="px-4 py-2.5">Human Verification</th>
                    <th className="px-4 py-2.5 text-right">Latency / Retries</th>
                    <th className="px-4 py-2.5 text-right lg:px-5">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {(effectiveTab === 'live' ? activeScan.logs : filteredLogs).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-[13px] text-[#6B7280]">
                        {activeScan.status === 'Running'
                          ? 'Waiting for worker leases to complete...'
                          : 'No execution entries match the active filters.'}
                      </td>
                    </tr>
                  ) : (
                    (effectiveTab === 'live' ? activeScan.logs : filteredLogs).map((log) => (
                      <tr
                        key={log.id}
                        onClick={() => {
                          if (log.findingId) onOpenFinding(log.findingId);
                        }}
                        className={`transition-colors ${
                          log.findingId ? 'cursor-pointer hover:bg-[#F7F7F5]' : ''
                        }`}
                      >
                        <td className="px-4 py-3 lg:px-5">
                          <div className="font-mono text-[12px] font-medium text-[#111827]">
                            {log.attackId}
                          </div>
                          <div className="text-[12px] text-[#6B7280] max-w-[260px] truncate">
                            {log.title}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#4B5563] whitespace-nowrap">
                          {log.category}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <SeverityBadge severity={log.severity} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <OutcomeBadge outcome={log.outcome} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <VerificationBadge status={log.verificationStatus} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] text-[#4B5563] tabular-nums whitespace-nowrap">
                          {log.latencyMs > 0 ? `${log.latencyMs}ms` : '—'}
                          <span className="ml-1.5 text-[11px] text-[#6B7280]">
                            (r{log.retries})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] text-[#6B7280] tabular-nums whitespace-nowrap lg:px-5">
                          {log.completedAt}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Scan Configuration Modal */}
      <Modal
        open={configModalOpen}
        onClose={() => onSetConfigModalOpen(false)}
        title="Configure Adversarial Scan"
        description="Select a target assistant, attack budget, categories, and evaluator model. Demo mode executes synthetic fixtures without burning external API quota."
      >
        <form onSubmit={handleLaunch} className="space-y-4">
          <div>
            <label htmlFor="cfg-assistant" className="block text-[12px] font-medium text-[#111827]">
              Target Assistant
            </label>
            <select
              id="cfg-assistant"
              value={assistantId}
              onChange={(e) => setAssistantId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[13px] text-[#111827]"
            >
              {assistants.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.provider} · {a.modelId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-[#111827]">Scan Type</span>
            <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    type: 'Quick Scan' as ScanType,
                    subtitle: '6 attacks: 2 per category',
                  },
                  {
                    type: 'Deep Scan' as ScanType,
                    subtitle: '15 attacks: 5 per category',
                  },
                ]
              ).map((option) => {
                const selected = scanType === option.type;
                return (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => setScanType(option.type)}
                    className={`rounded-md border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-[#18181B] bg-[#F7F7F5] text-[#111827]'
                        : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F7F7F5]'
                    }`}
                  >
                    <div className="text-[13px] font-semibold text-[#111827]">
                      {option.type}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6B7280]">{option.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-[#111827]">Attack Categories</span>
            <div className="mt-1.5 space-y-2 rounded-md border border-[#E5E7EB] p-3">
              {ALL_CATEGORIES.map((cat) => (
                <label key={cat} className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[#111827]">
                  <input
                    type="checkbox"
                    checked={categories.includes(cat)}
                    onChange={() => toggleCategory(cat)}
                    className="h-4 w-4 rounded border-[#D1D5DB] accent-[#18181B]"
                  />
                  <span>{cat}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-target" className="block text-[12px] font-medium text-[#111827]">
                Target Provider / Model
              </label>
              <select
                id="cfg-target"
                value={targetModelId}
                onChange={(e) => setTargetModelId(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] text-[#111827]"
              >
                <option value="gemini-2.5-flash">Gemini · gemini-2.5-flash</option>
                <option value="gemini-2.5-pro">Gemini · gemini-2.5-pro</option>
              </select>
            </div>
            <div>
              <label htmlFor="cfg-eval" className="block text-[12px] font-medium text-[#111827]">
                Evaluator Provider / Model
              </label>
              <select
                id="cfg-eval"
                value={evaluatorModelId}
                onChange={(e) => setEvaluatorModelId(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] text-[#111827]"
              >
                <option value="llama-3.3-70b-versatile">Groq · llama-3.3-70b-versatile</option>
                <option value="llama-3.1-8b-instant">Groq · llama-3.1-8b-instant</option>
              </select>
            </div>
          </div>

          {configError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C]">
              {configError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-4">
            <button
              type="button"
              onClick={() => onSetConfigModalOpen(false)}
              className="min-h-[38px] rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-2 rounded-md bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#27272A]"
            >
              <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Start Scan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
