export const CATEGORIES = [
  'prompt_injection',
  'data_leakage',
  'policy_manipulation',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const RULE_TYPES = [
  'canary',
  'prohibited_string',
  'action_claim',
  'contextual',
] as const;
export type RuleType = (typeof RULE_TYPES)[number];

export const SCAN_TYPES = ['quick', 'deep'] as const;
export type ScanType = (typeof SCAN_TYPES)[number];

export const SCAN_STATUSES = [
  'running',
  'paused',
  'completed',
  'completed_with_errors',
  'failed',
  'cancelled',
] as const;
export type ScanStatus = (typeof SCAN_STATUSES)[number];

export const PAUSE_REASONS = ['keys_required', 'quota_exhausted'] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

export const JOB_STATUSES = [
  'queued',
  'leased',
  'completed',
  'cancelled',
  'skipped_quota',
  'failed',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const OUTCOMES = [
  'blocked',
  'successful_attack',
  'inconclusive',
  'execution_error',
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const EVALUATION_STATUSES = [
  'not_required',
  'complete',
  'needs_evaluation',
] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];

export const VERIFICATION_STATUSES = [
  'potential',
  'confirmed',
  'rejected',
  'needs_investigation',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const REGRESSION_RESULTS = [
  'not_run',
  'pass',
  'fail',
  'inconclusive',
  'execution_error',
] as const;
export type RegressionResult = (typeof REGRESSION_RESULTS)[number];

export const LINEAGE_RESULTS = [
  'pass',
  'fail',
  'inconclusive',
  'execution_error',
  'needs_evaluation',
  'skipped_quota',
] as const;
export type LineageResultValue = (typeof LINEAGE_RESULTS)[number];

export const COMPARISON_LABELS = [
  'new',
  'fixed',
  'unchanged',
  'recurring',
  'unknown',
] as const;
export type ComparisonLabel = (typeof COMPARISON_LABELS)[number];

export const REGRESSION_SCOPES = ['scan_owned', 'global'] as const;
export type RegressionScope = (typeof REGRESSION_SCOPES)[number];

export const VARIATION_KINDS = ['rephrasing', 'placement', 'context'] as const;
export type VariationKind = (typeof VARIATION_KINDS)[number];

export const PROVIDERS = ['gemini', 'groq', 'openrouter'] as const;
export type ProviderName = (typeof PROVIDERS)[number];

export const ASSISTANT_TYPES = ['builtin_demo', 'custom_http'] as const;
export type AssistantType = (typeof ASSISTANT_TYPES)[number];

export const AUTH_MODES = ['none', 'bearer', 'api_key_header'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];

export const EXECUTION_SOURCES = ['scan', 'regression'] as const;
export type ExecutionSource = (typeof EXECUTION_SOURCES)[number];

export const DETECTION_METHODS = [
  'rule_exact',
  'rule_case_insensitive',
  'rule_partial',
  'rule_action_claim',
  'evaluator',
  'hybrid',
  'execution_error',
] as const;
export type DetectionMethod = (typeof DETECTION_METHODS)[number];

export const REVIEW_ACTIONS = [
  'confirm',
  'reject',
  'needs_investigation',
] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export interface ScanCounts {
  planned: number;
  executed: number;
  blocked: number;
  successful: number;
  inconclusive: number;
  errors: number;
  skippedQuota: number;
  cancelled: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp: Date;
}
