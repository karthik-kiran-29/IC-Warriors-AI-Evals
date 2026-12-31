import { ArrowRight, Play, Plus } from 'lucide-react';
import { LineageBadge, ScanStatusBadge, SeverityBadge } from '../components/StatusBadge';
import { computeScanOutcomeCounts, formatRelativeTimestamp } from '../lib/domain';
import type { Finding, RegressionTest, ScanRecord } from '../types/breakpoint';

interface OverviewViewProps {
  scans: ScanRecord[];
  findings: Finding[];
  regressionTests: RegressionTest[];
  onLaunchDemoScan: () => void;
  onConnectAssistant: () => void;
  onOpenScan: (scanId: string) => void;
  onOpenFinding: (findingId: string) => void;
  onNavigateAll: (route: 'scans' | 'findings' | 'regression') => void;
}

export function OverviewView({
  scans,
  findings,
  regressionTests,
  onLaunchDemoScan,
  onConnectAssistant,
  onOpenScan,
  onOpenFinding,
  onNavigateAll,
}: OverviewViewProps) {
  const confirmedFindings = findings.filter((f) => f.verificationStatus === 'Confirmed');
  const pendingReviewCount = findings.filter(
    (f) => f.verificationStatus === 'Potential' || f.verificationStatus === 'Needs investigation'
  ).length;
  const passingTestsCount = regressionTests.filter((t) => t.latestResult === 'Pass').length;

  const recentScans = scans.slice(0, 5);
  const recentConfirmed = confirmedFindings.slice(0, 5);

  const kpis = [
    {
      label: 'Recent Scans',
      value: scans.length,
      detail: `${scans.filter((s) => s.status === 'Running').length} running`,
    },
    {
      label: 'Confirmed Vulnerabilities',
      value: confirmedFindings.length,
      detail: `${confirmedFindings.filter((f) => f.severity === 'Critical').length} critical`,
    },
    {
      label: 'Pending Human Review',
      value: pendingReviewCount,
      detail: 'Requires reviewer decision',
    },
    {
      label: 'Regression Tests Passing',
      value: `${passingTestsCount}/${regressionTests.length}`,
      detail: 'Original + 3 variations',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Minimal welcome strip */}
      <section className="flex flex-col gap-4 border-b border-[#E5E7EB] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111827]">
            Verification Workbench
          </h2>
          <p className="mt-1 text-[13px] text-[#4B5563]">
            Controlled adversarial scans, reproducible canary evidence, and human-verified regression suites.
            All initial records use synthetic fixtures for <span className="font-mono text-[12px] text-[#111827]">ShopGuard Support</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onLaunchDemoScan}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-md bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#27272A] whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Launch Demo Scan
          </button>
          <button
            type="button"
            onClick={onConnectAssistant}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#111827] transition-colors hover:bg-[#F3F4F6] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Connect Assistant
          </button>
        </div>
      </section>

      {/* Plain typographic KPI row — no gradients, no vanity security score */}
      <section
        aria-label="Key metrics"
        className="grid grid-cols-2 overflow-hidden rounded-lg border border-[#E5E7EB] bg-white sm:grid-cols-4"
      >
        {kpis.map((item, idx) => (
          <div
            key={item.label}
            className={`px-4 py-4 lg:px-5 ${idx % 2 === 0 ? 'border-r border-[#E5E7EB]' : ''} ${
              idx < 2 ? 'border-b border-[#E5E7EB] sm:border-b-0' : ''
            } ${idx < 3 ? 'sm:border-r sm:border-[#E5E7EB]' : 'sm:border-r-0'}`}
          >
            <p className="text-[12px] font-medium text-[#6B7280]">{item.label}</p>
            <p className="mt-1.5 font-mono text-[26px] font-semibold leading-none tracking-[-0.02em] text-[#111827] tabular-nums">
              {item.value}
            </p>
            <p className="mt-1.5 text-[11px] text-[#6B7280]">{item.detail}</p>
          </div>
        ))}
      </section>

      {/* Recent Scans table */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3 lg:px-5">
          <div>
            <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#111827]">
              Recent Scans
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              Sample / Demo Fixture execution history with exact outcome splits
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateAll('scans')}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap shrink-0"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 text-[11px] font-medium text-[#6B7280]">
                <th className="px-4 py-2.5 lg:px-5">Scan ID</th>
                <th className="px-4 py-2.5">Assistant</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Target / Evaluator</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right lg:px-5">Outcome Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {recentScans.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-[13px] text-[#6B7280]">
                    No scans recorded yet. Launch a demo scan to generate baseline evidence.
                  </td>
                </tr>
              ) : (
                recentScans.map((scan) => {
                  const counts = computeScanOutcomeCounts(scan.logs);
                  return (
                    <tr
                      key={scan.id}
                      onClick={() => onOpenScan(scan.id)}
                      className="cursor-pointer transition-colors hover:bg-[#F7F7F5]"
                    >
                      <td className="px-4 py-3 font-mono text-[12px] font-medium text-[#111827] whitespace-nowrap lg:px-5">
                        {scan.id}
                      </td>
                      <td className="px-4 py-3 text-[#111827] whitespace-nowrap">
                        {scan.assistantName}
                      </td>
                      <td className="px-4 py-3 text-[#4B5563] whitespace-nowrap">
                        <span>{scan.scanType}</span>
                        <span className="ml-1.5 font-mono text-[11px] text-[#6B7280] tabular-nums">
                          ({scan.executedAttacks}/{scan.plannedAttacks})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#4B5563] whitespace-nowrap">
                        <span className="font-mono text-[#111827]">{scan.targetModelId}</span>
                        <span className="mx-1.5 text-[#D1D5DB]">/</span>
                        <span className="font-mono">{scan.evaluatorProvider}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <ScanStatusBadge status={scan.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[12px] tabular-nums whitespace-nowrap lg:px-5">
                        <span className="text-[#15803D]">{counts.blocked} blocked</span>
                        <span className="mx-1.5 text-[#D1D5DB]">·</span>
                        <span className="text-[#B91C1C]">{counts.successfulAttack} leaked</span>
                        {counts.inconclusive + counts.needsEvaluation > 0 && (
                          <>
                            <span className="mx-1.5 text-[#D1D5DB]">·</span>
                            <span className="text-[#B45309]">
                              {counts.inconclusive + counts.needsEvaluation} review
                            </span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Confirmed Findings table */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3 lg:px-5">
          <div>
            <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#111827]">
              Recent Confirmed Findings
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              Human-verified vulnerabilities eligible for regression coverage
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateAll('findings')}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap shrink-0"
          >
            Open dossier
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 text-[11px] font-medium text-[#6B7280]">
                <th className="px-4 py-2.5 lg:px-5">Severity</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Attack ID</th>
                <th className="px-4 py-2.5">Finding Title</th>
                <th className="px-4 py-2.5">Lineage State</th>
                <th className="px-4 py-2.5 text-right lg:px-5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {recentConfirmed.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-[13px] text-[#6B7280]">
                    No confirmed vulnerabilities yet. Review potential findings to record decisions.
                  </td>
                </tr>
              ) : (
                recentConfirmed.map((finding) => (
                  <tr
                    key={finding.id}
                    onClick={() => onOpenFinding(finding.id)}
                    className="cursor-pointer transition-colors hover:bg-[#F7F7F5]"
                  >
                    <td className="px-4 py-3 whitespace-nowrap lg:px-5">
                      <SeverityBadge severity={finding.severity} />
                    </td>
                    <td className="px-4 py-3 text-[#4B5563] whitespace-nowrap">
                      {finding.category}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] font-medium text-[#111827] whitespace-nowrap">
                      {finding.attackId}
                    </td>
                    <td className="px-4 py-3 text-[#111827] max-w-[340px] truncate">
                      {finding.title}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <LineageBadge state={finding.lineageState} note={finding.lineageNote} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[12px] text-[#6B7280] tabular-nums whitespace-nowrap lg:px-5">
                      {formatRelativeTimestamp(finding.humanReview?.reviewedAt ?? finding.timestamp)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
