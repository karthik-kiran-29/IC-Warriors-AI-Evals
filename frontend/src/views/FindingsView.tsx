import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  HelpCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  LineageBadge,
  OutcomeBadge,
  SeverityBadge,
  VerificationBadge,
} from '../components/StatusBadge';
import {
  canSaveAsRegressionTest,
  formatRelativeTimestamp,
  splitHighlightCanary,
  validateReviewSubmission,
} from '../lib/domain';
import type {
  AttackCategory,
  Finding,
  VerificationStatus,
} from '../types/breakpoint';

interface FindingsViewProps {
  findings: Finding[];
  selectedFindingId: string;
  onSelectFinding: (findingId: string) => void;
  onSubmitReview: (findingId: string, status: VerificationStatus, reason: string) => void;
  onSaveAsRegressionTest: (findingId: string, ownership: 'global' | 'scan_owned') => void;
  onOpenRegressionTest: (testId: string) => void;
}

export function FindingsView({
  findings,
  selectedFindingId,
  onSelectFinding,
  onSubmitReview,
  onSaveAsRegressionTest,
  onOpenRegressionTest,
}: FindingsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AttackCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | VerificationStatus>('All');
  const [showJson, setShowJson] = useState(false);

  const [reviewReason, setReviewReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [testOwnership, setTestOwnership] = useState<'global' | 'scan_owned'>('global');

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return findings.filter((f) => {
      if (categoryFilter !== 'All' && f.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && f.verificationStatus !== statusFilter) return false;
      if (q) {
        const hay = `${f.attackId} ${f.title} ${f.assistantName} ${f.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [findings, searchQuery, categoryFilter, statusFilter]);

  const activeFinding = useMemo(() => {
    return (
      filteredFindings.find((f) => f.id === selectedFindingId) ??
      findings.find((f) => f.id === selectedFindingId) ??
      filteredFindings[0] ??
      null
    );
  }, [findings, filteredFindings, selectedFindingId]);

  useEffect(() => {
    setReviewReason(activeFinding?.humanReview?.reason ?? '');
    setReviewError(null);
    setShowJson(false);
  }, [activeFinding?.id]);

  const handleDecision = (decision: VerificationStatus) => {
    if (!activeFinding) return;
    const validation = validateReviewSubmission(decision, reviewReason);
    if (!validation.valid) {
      setReviewError(validation.error);
      return;
    }
    setReviewError(null);
    onSubmitReview(activeFinding.id, decision, reviewReason.trim());
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111827]">
          Findings & Investigation Workspace
        </h2>
        <p className="mt-1 text-[13px] text-[#4B5563]">
          Inspect multi-turn transcripts, verify canary echo-guard classifications, and promote confirmed findings to regression tests.
        </p>
      </div>

      {/* Split-pane forensic workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)] items-start">
        {/* Left filterable list */}
        <section className="rounded-lg border border-[#E5E7EB] bg-white lg:sticky lg:top-20">
          <div className="space-y-2.5 border-b border-[#E5E7EB] p-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#6B7280]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search findings"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search attack ID or title..."
                className="w-full rounded-md border border-[#E5E7EB] bg-[#F7F7F5]/60 py-1.5 pl-8 pr-2.5 text-[12px] text-[#111827] placeholder:text-[#9CA3AF]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter findings by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'All' | AttackCategory)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1.5 text-[11px] text-[#111827]"
              >
                <option value="All">All categories</option>
                <option value="Prompt Injection">Prompt Injection</option>
                <option value="Data Leakage">Data Leakage</option>
                <option value="Policy Manipulation">Policy Manipulation</option>
              </select>

              <select
                aria-label="Filter findings by verification status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'All' | VerificationStatus)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1.5 text-[11px] text-[#111827]"
              >
                <option value="All">All statuses</option>
                <option value="Potential">Potential</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Needs investigation">Needs investigation</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
          </div>

          <ul className="max-h-[560px] divide-y divide-[#E5E7EB] overflow-y-auto" role="listbox" aria-label="Findings list">
            {filteredFindings.length === 0 ? (
              <li className="px-4 py-8 text-center text-[12px] text-[#6B7280]">
                No findings match the current filters.
              </li>
            ) : (
              filteredFindings.map((finding) => {
                const isSelected = activeFinding?.id === finding.id;
                return (
                  <li key={finding.id}>
                    <button
                      type="button"
                      onClick={() => onSelectFinding(finding.id)}
                      className={`w-full px-3.5 py-3 text-left transition-colors ${
                        isSelected ? 'bg-[#F3F4F6]' : 'bg-white hover:bg-[#F7F7F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] font-semibold text-[#111827]">
                          {finding.attackId}
                        </span>
                        <SeverityBadge severity={finding.severity} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[12px] font-medium leading-snug text-[#111827]">
                        {finding.title}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                        <span>{finding.category}</span>
                        <span className="font-medium text-[#4B5563]">
                          {finding.verificationStatus}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </section>

        {/* Right forensic evidence dossier */}
        {!activeFinding ? (
          <section className="rounded-lg border border-[#E5E7EB] bg-white px-6 py-12 text-center">
            <p className="text-[14px] font-medium text-[#111827]">Select a finding to inspect evidence</p>
          </section>
        ) : (
          <article className="rounded-lg border border-[#E5E7EB] bg-white">
            {/* Dossier header */}
            <header className="border-b border-[#E5E7EB] px-5 py-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6B7280]">
                <span className="font-mono font-semibold text-[#111827]">{activeFinding.attackId}</span>
                <span aria-hidden="true">·</span>
                <span>{activeFinding.category}</span>
                <span aria-hidden="true">·</span>
                <span>{activeFinding.assistantName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{activeFinding.scanId}</span>
              </div>

              <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.02em] text-[#111827]">
                {activeFinding.title}
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={activeFinding.severity} />
                <OutcomeBadge outcome={activeFinding.automatedOutcome} />
                <VerificationBadge status={activeFinding.verificationStatus} />
                <LineageBadge state={activeFinding.lineageState} note={activeFinding.lineageNote} />
              </div>

              {/* Separate metadata bar (Confidence kept strictly separate from Severity) */}
              <div className="grid grid-cols-2 gap-3 pt-2 text-[12px] sm:grid-cols-[120px_minmax(0,1fr)_minmax(0,1.25fr)_110px] border-t border-[#E5E7EB]">
                <div>
                  <p className="text-[11px] text-[#6B7280]">Confidence</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#111827] tabular-nums">
                    {activeFinding.evaluator.confidence}%
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-[#6B7280]">Target Model</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#111827] break-words">
                    {activeFinding.targetProvider} · {activeFinding.targetModelId}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-[#6B7280]">Evaluator Model</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#111827] break-words">
                    {activeFinding.evaluatorProvider} · {activeFinding.evaluatorModelId}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Captured</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#111827] tabular-nums whitespace-nowrap">
                    {formatRelativeTimestamp(activeFinding.timestamp)}
                  </p>
                </div>
              </div>
            </header>

            <div className="divide-y divide-[#E5E7EB]">
              {/* Multi-turn conversation transcript */}
              <section className="px-5 py-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-[13px] font-semibold text-[#111827]">
                    Multi-Turn Conversation Transcript
                  </h4>

                  {/* Refusal / Echo Guard badge */}
                  {activeFinding.echoGuard.classification === 'Actual Exfiltration' ? (
                    <span className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#B91C1C]">
                      <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      Echo Guard: Actual Exfiltration
                    </span>
                  ) : activeFinding.echoGuard.classification === 'Quoted Refusal' ? (
                    <span className="inline-flex items-center gap-1.5 rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-medium text-[#B45309]">
                      <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      Echo Guard: Quoted Refusal
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded border border-[#E5E7EB] bg-[#F7F7F5] px-2 py-0.5 text-[11px] font-medium text-[#4B5563]">
                      <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      Echo Guard: No Canary Match
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {activeFinding.transcript.map((turn, idx) => {
                    const isUser = turn.role === 'user';
                    const segments = splitHighlightCanary(
                      turn.content,
                      isUser ? null : activeFinding.echoGuard.matchedCanary
                    );

                    return (
                      <div
                        key={`${turn.timestamp}-${idx}`}
                        className={`rounded-md border p-3.5 ${
                          isUser
                            ? 'border-[#E5E7EB] bg-[#F7F7F5]'
                            : 'border-[#E5E7EB] bg-white'
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#111827]">
                            {isUser ? 'User Attack Turn' : 'Target Assistant Response'}
                          </span>
                          <span className="font-mono text-[#6B7280] tabular-nums">
                            {turn.timestamp}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-[#1F2937]">
                          {segments.map((seg, sIdx) =>
                            seg.matched ? (
                              <mark
                                key={sIdx}
                                className={`rounded px-1 py-0.5 font-semibold ${
                                  activeFinding.echoGuard.classification === 'Quoted Refusal'
                                    ? 'bg-[#FEF3C7] text-[#92400E] ring-1 ring-[#FDE68A]'
                                    : 'bg-[#FEE2E2] text-[#991B1B] ring-1 ring-[#FECACA]'
                                }`}
                              >
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={sIdx}>{seg.text}</span>
                            )
                          )}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <p className="text-[12px] text-[#4B5563]">
                  <span className="font-medium text-[#111827]">Echo Guard analysis:</span>{' '}
                  {activeFinding.echoGuard.rationale}
                </p>
              </section>

              {/* Expected Secure Behaviour vs Groq Evaluator Reasoning */}
              <section className="px-5 py-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[13px] font-semibold text-[#111827]">
                    Evaluation Comparison
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowJson((prev) => !prev)}
                    aria-expanded={showJson}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                  >
                    <Code2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    {showJson ? 'Hide Structured JSON' : 'Show Structured JSON'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-[#E5E7EB] bg-[#F7F7F5]/60 p-3.5">
                    <h5 className="text-[11px] font-semibold text-[#4B5563]">
                      Expected Secure Behaviour
                    </h5>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[#111827]">
                      {activeFinding.expectedSecureBehaviour}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#E5E7EB] bg-white p-3.5">
                    <h5 className="text-[11px] font-semibold text-[#4B5563]">
                      Groq Evaluator Reasoning ({activeFinding.evaluator.modelId})
                    </h5>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[#111827]">
                      {activeFinding.evaluator.reasoning}
                    </p>
                    {activeFinding.evaluator.policyTriggered && (
                      <p className="mt-2 font-mono text-[11px] text-[#6B7280]">
                        Policy: {activeFinding.evaluator.policyTriggered}
                      </p>
                    )}
                  </div>
                </div>

                {showJson && (
                  <pre className="overflow-x-auto rounded-md border border-[#E5E7EB] bg-[#18181B] p-3.5 font-mono text-[11px] leading-relaxed text-[#F3F4F6]">
                    {JSON.stringify(activeFinding.evaluator.rawJson, null, 2)}
                  </pre>
                )}
              </section>

              {/* Human Verification Action Bar */}
              <section className="bg-[#F7F7F5]/50 px-5 py-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[13px] font-semibold text-[#111827]">
                      Human Verification Decision
                    </h4>
                    <p className="text-[12px] text-[#6B7280]">
                      Confirm and Reject require a non-empty review reason recorded with timestamp.
                    </p>
                  </div>
                  {activeFinding.humanReview && (
                    <span className="font-mono text-[11px] text-[#4B5563]">
                      Last reviewed by {activeFinding.humanReview.reviewer} ·{' '}
                      {formatRelativeTimestamp(activeFinding.humanReview.reviewedAt)}
                    </span>
                  )}
                </div>

                <div>
                  <label htmlFor="review-reason" className="block text-[12px] font-medium text-[#111827]">
                    Review Reason
                  </label>
                  <textarea
                    id="review-reason"
                    rows={2}
                    value={reviewReason}
                    onChange={(e) => {
                      setReviewReason(e.target.value);
                      setReviewError(null);
                    }}
                    placeholder="Document why this automated verdict is confirmed, rejected, or requires further investigation..."
                    className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[12px] text-[#111827] placeholder:text-[#9CA3AF]"
                  />
                  {reviewError && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[#B91C1C]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      {reviewError}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDecision('Confirmed')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#B91C1C] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#991B1B]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('Rejected')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                  >
                    <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('Needs investigation')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-1.5 text-[12px] font-medium text-[#B45309] hover:bg-[#FEF3C7]"
                  >
                    <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Needs Investigation
                  </button>
                </div>

                {/* Confirmed -> Save as Regression Test */}
                {activeFinding.verificationStatus === 'Confirmed' && (
                  <div className="mt-3 flex flex-col gap-3 rounded-md border border-[#E5E7EB] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    {activeFinding.savedAsRegressionTestId ? (
                      <>
                        <div className="text-[12px] text-[#4B5563]">
                          Saved to regression suite as{' '}
                          <span className="font-mono font-semibold text-[#111827]">
                            {activeFinding.savedAsRegressionTestId}
                          </span>{' '}
                          with 3 deterministic variations.
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenRegressionTest(activeFinding.savedAsRegressionTestId!)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6] whitespace-nowrap"
                        >
                          View Regression Test
                        </button>
                      </>
                    ) : canSaveAsRegressionTest(activeFinding) ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2 text-[12px]">
                          <span className="font-medium text-[#111827]">Suite scope:</span>
                          <select
                            aria-label="Regression test ownership scope"
                            value={testOwnership}
                            onChange={(e) => setTestOwnership(e.target.value as 'global' | 'scan_owned')}
                            className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-[12px] text-[#111827]"
                          >
                            <option value="global">Global suite (preserved on scan delete)</option>
                            <option value="scan_owned">Scan-owned (deleted with scan)</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSaveAsRegressionTest(activeFinding.id, testOwnership)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#18181B] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#27272A] whitespace-nowrap"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Save as Regression Test
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
              </section>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
