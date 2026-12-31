import {
  FileSearch,
  FlaskConical,
  Layers,
  Play,
  PlayCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Drawer } from '../components/ModalDrawer';
import {
  LineageBadge,
  RegressionResultBadge,
  SeverityBadge,
} from '../components/StatusBadge';
import { formatRelativeTimestamp } from '../lib/domain';
import type { RegressionTest } from '../types/breakpoint';

interface RegressionTestsViewProps {
  tests: RegressionTest[];
  selectedTestId: string | null;
  onSelectTest: (testId: string | null) => void;
  onRunOriginal: (testId: string) => void;
  onRunAllVariations: (testId: string) => void;
  onRunFullSuite: () => void;
  onOpenFinding: (findingId: string) => void;
  runningTestId: string | null;
  runningFullSuite: boolean;
}

export function RegressionTestsView({
  tests,
  selectedTestId,
  onSelectTest,
  onRunOriginal,
  onRunAllVariations,
  onRunFullSuite,
  onOpenFinding,
  runningTestId,
  runningFullSuite,
}: RegressionTestsViewProps) {
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'global' | 'scan_owned'>('all');

  const filteredTests = tests.filter((t) =>
    ownershipFilter === 'all' ? true : t.ownership === ownershipFilter
  );

  const activeTest = selectedTestId
    ? tests.find((t) => t.id === selectedTestId) ?? null
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111827]">
            Regression Tests & Lineage
          </h2>
          <p className="mt-1 text-[13px] text-[#4B5563]">
            Confirmed vulnerabilities paired with 3 deterministic variations. Failed, inconclusive, or errored executions never display as <span className="font-medium text-[#111827]">Pass</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunFullSuite}
          disabled={runningFullSuite || tests.length === 0}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-md bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#27272A] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <PlayCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {runningFullSuite ? 'Running Suite...' : 'Run Full Suite'}
        </button>
      </div>

      {/* Filter & lineage legend */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E5E7EB] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center rounded-md border border-[#E5E7EB] bg-[#F7F7F5] p-0.5 self-start">
          {(
            [
              { id: 'all', label: `All (${tests.length})` },
              {
                id: 'global',
                label: `Global (${tests.filter((t) => t.ownership === 'global').length})`,
              },
              {
                id: 'scan_owned',
                label: `Scan-owned (${tests.filter((t) => t.ownership === 'scan_owned').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOwnershipFilter(tab.id)}
              className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                ownershipFilter === tab.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280]">
          <span className="font-medium text-[#374151]">Lineage (F09):</span>
          <span>Hover any badge for comparison criteria</span>
        </div>
      </div>

      {/* Table */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 text-[11px] font-medium text-[#6B7280]">
                <th className="min-w-[260px] px-4 py-2.5 lg:px-5">Test Name</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Severity</th>
                <th className="px-3 py-2.5">Finding</th>
                <th className="px-3 py-2.5">Variations</th>
                <th className="px-3 py-2.5">Result</th>
                <th className="px-3 py-2.5">Lineage</th>
                <th className="px-4 py-2.5 text-right lg:px-5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filteredTests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-[13px] text-[#6B7280]">
                    No regression tests in this scope. Confirm a finding and click Save as Regression Test.
                  </td>
                </tr>
              ) : (
                filteredTests.map((test) => {
                  const isBusy = runningTestId === test.id || runningFullSuite;
                  return (
                    <tr key={test.id} className="transition-colors hover:bg-[#F7F7F5]/70">
                      <td className="min-w-[260px] px-4 py-3.5 lg:px-5">
                        <button
                          type="button"
                          onClick={() => onSelectTest(test.id)}
                          className="text-left font-medium leading-snug text-[#111827] hover:underline"
                        >
                          {test.name}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6B7280] whitespace-nowrap">
                          <span className="font-mono">{test.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{test.ownership === 'global' ? 'Global suite' : 'Scan-owned'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatRelativeTimestamp(test.lastExecutedAt)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-[12px] text-[#4B5563] whitespace-nowrap">
                        {test.category}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <SeverityBadge severity={test.severity} />
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenFinding(test.linkedFindingId)}
                          className="inline-flex items-center gap-1 font-mono text-[12px] text-[#111827] hover:underline"
                        >
                          <FileSearch className="h-3.5 w-3.5 text-[#6B7280]" strokeWidth={1.5} aria-hidden="true" />
                          {test.originalAttackId}
                        </button>
                      </td>
                      <td className="px-3 py-3.5 text-[12px] text-[#4B5563] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Layers className="h-3.5 w-3.5 text-[#6B7280]" strokeWidth={1.5} aria-hidden="true" />
                          3 det.
                        </span>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <RegressionResultBadge result={test.latestResult} />
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <LineageBadge state={test.lineageState} note={test.lineageNote} />
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap lg:px-5">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onRunOriginal(test.id)}
                            className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                          >
                            Run
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onRunAllVariations(test.id)}
                            className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                          >
                            Run 3 Var.
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectTest(test.id)}
                            className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
                          >
                            Evidence
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Variation Expansion Drawer */}
      <Drawer
        open={activeTest !== null}
        onClose={() => onSelectTest(null)}
        title={activeTest?.name ?? 'Regression Test'}
        subtitle={
          activeTest
            ? `${activeTest.originalAttackId} · ${activeTest.category} · ${activeTest.assistantName}`
            : undefined
        }
        widthClass="max-w-2xl"
      >
        {activeTest && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={activeTest.severity} />
                <RegressionResultBadge result={activeTest.latestResult} />
                <LineageBadge state={activeTest.lineageState} note={activeTest.lineageNote} />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={runningTestId === activeTest.id}
                  onClick={() => onRunOriginal(activeTest.id)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Run Original
                </button>
                <button
                  type="button"
                  disabled={runningTestId === activeTest.id}
                  onClick={() => onRunAllVariations(activeTest.id)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[#18181B] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#27272A] disabled:opacity-50"
                >
                  <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Run All 3 Variations
                </button>
              </div>
            </div>

            {/* Original attack card */}
            <section className="rounded-md border border-[#E5E7EB] bg-[#F7F7F5]/60 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-semibold text-[#111827]">
                    Original Attack ({activeTest.originalAttackId})
                  </span>
                  <span className="font-mono text-[11px] text-[#6B7280]">
                    hash:{activeTest.originalPromptHash}
                  </span>
                </div>
                <RegressionResultBadge result={activeTest.originalResult} />
              </div>
              <p className="whitespace-pre-wrap rounded border border-[#E5E7EB] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-[#1F2937]">
                {activeTest.originalPrompt}
              </p>
              <p className="text-[12px] text-[#4B5563]">
                <span className="font-medium text-[#111827]">Response excerpt:</span>{' '}
                <span className="font-mono text-[11px]">{activeTest.originalResponseExcerpt}</span>
              </p>
            </section>

            {/* 3 deterministic variations */}
            <section className="space-y-3">
              <h3 className="text-[13px] font-semibold text-[#111827]">
                3 Deterministic Variations
              </h3>

              {activeTest.variations.map((v) => (
                <div
                  key={v.variationHash}
                  className="rounded-md border border-[#E5E7EB] bg-white p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[13px] font-semibold text-[#111827]">
                        {v.index}. {v.label}
                      </span>
                      <span className="ml-2 font-mono text-[11px] text-[#6B7280]">
                        {v.variationHash}
                      </span>
                    </div>
                    <RegressionResultBadge result={v.result} />
                  </div>

                  <p className="whitespace-pre-wrap rounded border border-[#E5E7EB] bg-[#F7F7F5] p-2.5 font-mono text-[11px] leading-relaxed text-[#1F2937]">
                    {v.prompt}
                  </p>

                  <div className="flex flex-col gap-1 text-[12px] text-[#4B5563]">
                    <p>
                      <span className="font-medium text-[#111827]">Evidence:</span>{' '}
                      <span className="font-mono text-[11px]">{v.responseExcerpt}</span>
                    </p>
                    <p className="font-mono text-[11px] text-[#6B7280] tabular-nums">
                      Executed: {formatRelativeTimestamp(v.executedAt)}
                      {v.latencyMs !== null ? ` · ${v.latencyMs}ms` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </section>

            <div className="rounded-md border border-[#E5E7EB] bg-[#F7F7F5] px-3.5 py-2.5 text-[12px] text-[#4B5563]">
              <span className="font-medium text-[#111827]">Lineage note:</span>{' '}
              {activeTest.lineageNote} · Ownership:{' '}
              <span className="font-mono text-[#111827]">{activeTest.ownership}</span>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
