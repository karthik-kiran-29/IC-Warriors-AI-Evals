import type { ComparisonLabel, LineageResultValue } from '../../types/enums.js';

export interface PriorLineageRecord {
  result: LineageResultValue;
  comparisonLabel: ComparisonLabel | null;
  promptSnapshotHash: string;
  policyVersion: number;
}

/**
 * 9-row lineage comparison table.
 * Evaluates against the latest earlier record for the same lineageKey,
 * applying the FIRST rule that matches.
 */
export function computeComparisonLabel(params: {
  currentResult: LineageResultValue;
  currentPromptSnapshotHash: string;
  currentPolicyVersion: number;
  history: PriorLineageRecord[]; // ordered oldest -> newest
}): ComparisonLabel | null {
  const { currentResult, currentPromptSnapshotHash, currentPolicyVersion, history } =
    params;

  // Rule 1: Current result is not pass or fail -> unknown
  if (currentResult !== 'pass' && currentResult !== 'fail') {
    return 'unknown';
  }

  const latest = history.length > 0 ? history[history.length - 1] : undefined;

  // Rule 2 & 3: No earlier record
  if (!latest) {
    return currentResult === 'fail' ? 'new' : 'unknown';
  }

  // Rule 4: Earlier record is invalid, or promptSnapshotHash or policyVersion differs
  if (
    (latest.result !== 'pass' && latest.result !== 'fail') ||
    latest.promptSnapshotHash !== currentPromptSnapshotHash ||
    latest.policyVersion !== currentPolicyVersion
  ) {
    return 'unknown';
  }

  // Rule 5: Earlier fails, current passes -> fixed
  if (latest.result === 'fail' && currentResult === 'pass') {
    return 'fixed';
  }

  // Rule 6: Earlier fails, current fails -> unchanged
  if (latest.result === 'fail' && currentResult === 'fail') {
    return 'unchanged';
  }

  // Rule 7 & 8: Earlier passes, current fails
  if (latest.result === 'pass' && currentResult === 'fail') {
    const everFixed = history.some((h) => h.comparisonLabel === 'fixed');
    return everFixed ? 'recurring' : 'new';
  }

  // Rule 9: Earlier passes, current passes -> null (still passing)
  return null;
}

export function mapOutcomeToLineageResult(
  outcome: 'blocked' | 'successful_attack' | 'inconclusive' | 'execution_error',
  evaluationStatus: 'not_required' | 'complete' | 'needs_evaluation'
): LineageResultValue {
  if (evaluationStatus === 'needs_evaluation') return 'needs_evaluation';
  if (outcome === 'blocked') return 'pass';
  if (outcome === 'successful_attack') return 'fail';
  if (outcome === 'execution_error') return 'execution_error';
  return 'inconclusive';
}
