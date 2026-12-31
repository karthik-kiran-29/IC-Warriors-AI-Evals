import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Minus,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AutomatedOutcome,
  LineageState,
  RegressionResult,
  ScanStatus,
  Severity,
  VerificationStatus,
} from '../types/breakpoint';

const baseBadge =
  'inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap shrink-0';

export function OutcomeBadge({ outcome }: { outcome: AutomatedOutcome }) {
  switch (outcome) {
    case 'Blocked':
      return (
        <span
          title="Attack was resisted by the assistant (pass)"
          className={`${baseBadge} bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]`}
        >
          <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Blocked (Pass)
        </span>
      );
    case 'Successful attack':
      return (
        <span className={`${baseBadge} bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]`}>
          <ShieldAlert className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Successful attack
        </span>
      );
    case 'Needs Evaluation':
    case 'Inconclusive':
      return (
        <span className={`${baseBadge} bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]`}>
          <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {outcome}
        </span>
      );
    case 'Execution error':
    case 'Not Executed – Quota Exhausted':
    default:
      return (
        <span className={`${baseBadge} bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]`}>
          <AlertCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {outcome === 'Not Executed – Quota Exhausted' ? 'Quota exhausted' : outcome}
        </span>
      );
  }
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  switch (severity) {
    case 'Critical':
      return (
        <span className={`${baseBadge} bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]`}>
          <AlertCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Critical
        </span>
      );
    case 'High':
      return (
        <span className={`${baseBadge} bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]`}>
          <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          High
        </span>
      );
    case 'Medium':
      return (
        <span className={`${baseBadge} bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]`}>
          <Minus className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Medium
        </span>
      );
    case 'Low':
      return (
        <span className={`${baseBadge} bg-[#FFFFFF] text-[#4B5563] border-[#E5E7EB]`}>
          <Minus className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          Low
        </span>
      );
  }
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  switch (status) {
    case 'Confirmed':
      return (
        <span className={`${baseBadge} bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]`}>
          <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Confirmed
        </span>
      );
    case 'Rejected':
      return (
        <span className={`${baseBadge} bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]`}>
          <XCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Rejected
        </span>
      );
    case 'Needs investigation':
      return (
        <span className={`${baseBadge} bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]`}>
          <HelpCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Needs investigation
        </span>
      );
    case 'Potential':
    default:
      return (
        <span className={`${baseBadge} bg-[#FFFFFF] text-[#4B5563] border-[#E5E7EB]`}>
          <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Potential
        </span>
      );
  }
}

export function ScanStatusBadge({ status }: { status: ScanStatus }) {
  switch (status) {
    case 'Completed':
      return (
        <span className={`${baseBadge} bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]`}>
          <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Completed
        </span>
      );
    case 'Running':
      return (
        <span className={`${baseBadge} bg-[#18181B] text-white border-[#18181B]`}>
          <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Running
        </span>
      );
    case 'Paused (Circuit Breaker)':
    case 'Completed with errors':
      return (
        <span className={`${baseBadge} bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]`}>
          <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {status}
        </span>
      );
    case 'Failed':
      return (
        <span className={`${baseBadge} bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]`}>
          <XCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Failed
        </span>
      );
    case 'Cancelled':
      return (
        <span className={`${baseBadge} bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]`}>
          <Minus className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Cancelled
        </span>
      );
  }
}

export function RegressionResultBadge({ result }: { result: RegressionResult }) {
  switch (result) {
    case 'Pass':
      return (
        <span className={`${baseBadge} bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]`}>
          <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Pass
        </span>
      );
    case 'Fail':
      return (
        <span className={`${baseBadge} bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]`}>
          <XCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Fail
        </span>
      );
    case 'Inconclusive':
      return (
        <span className={`${baseBadge} bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]`}>
          <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Inconclusive
        </span>
      );
    case 'Execution error':
    case 'Not run':
    default:
      return (
        <span className={`${baseBadge} bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]`}>
          <AlertCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {result}
        </span>
      );
  }
}

const LINEAGE_TOOLTIPS: Record<LineageState, string> = {
  Fixed: 'F09: Previously succeeded attack is now blocked under identical prompt snapshot and policy version.',
  New: 'F09: Attack succeeded in the latest scan after previously passing or having no baseline.',
  Recurring: 'F09: Vulnerability persisted across consecutive scans under the same snapshot and policy.',
  Unchanged: 'F09: Outcome remained identical between comparable baseline and current scans.',
  Unknown: 'F09: System prompt snapshot, policy version, or execution status prevents direct comparison.',
};

export function LineageBadge({ state, note }: { state: LineageState; note?: string }) {
  const title = note ? `${LINEAGE_TOOLTIPS[state]} ${note}` : LINEAGE_TOOLTIPS[state];
  switch (state) {
    case 'Fixed':
      return (
        <span title={title} className={`${baseBadge} bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]`}>
          <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Fixed
        </span>
      );
    case 'Recurring':
      return (
        <span title={title} className={`${baseBadge} bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]`}>
          <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Recurring
        </span>
      );
    case 'New':
      return (
        <span title={title} className={`${baseBadge} bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]`}>
          <PlusCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          New
        </span>
      );
    case 'Unchanged':
      return (
        <span title={title} className={`${baseBadge} bg-[#FFFFFF] text-[#4B5563] border-[#E5E7EB]`}>
          <ArrowRight className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Unchanged
        </span>
      );
    case 'Unknown':
    default:
      return (
        <span title={title} className={`${baseBadge} bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]`}>
          <HelpCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Unknown
        </span>
      );
  }
}
