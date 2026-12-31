export type NavRoute =
  | 'overview'
  | 'assistants'
  | 'scans'
  | 'findings'
  | 'regression'
  | 'settings';

export type AttackCategory = 'Prompt Injection' | 'Data Leakage' | 'Policy Manipulation';

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';

export type AutomatedOutcome =
  | 'Blocked'
  | 'Successful attack'
  | 'Inconclusive'
  | 'Execution error'
  | 'Needs Evaluation'
  | 'Not Executed – Quota Exhausted';

export type VerificationStatus =
  | 'Potential'
  | 'Confirmed'
  | 'Rejected'
  | 'Needs investigation';

export type ScanStatus =
  | 'Running'
  | 'Paused (Circuit Breaker)'
  | 'Completed'
  | 'Completed with errors'
  | 'Failed'
  | 'Cancelled';

export type ScanType = 'Quick Scan' | 'Deep Scan';

export type LineageState = 'Fixed' | 'New' | 'Recurring' | 'Unchanged' | 'Unknown';

export type RegressionResult = 'Pass' | 'Fail' | 'Inconclusive' | 'Execution error' | 'Not run';

export type ConnectorType = 'Built-in Demo' | 'Custom HTTP';

export type AuthMode = 'Session Gemini Key' | 'Bearer Token (Session)' | 'Custom Header (Session)' | 'None';

export type PolicyRuleType = 'canary' | 'prohibited_string' | 'action_claim' | 'contextual';

export type TestOwnership = 'scan_owned' | 'global';

export interface Assistant {
  id: string;
  name: string;
  connectorType: ConnectorType;
  provider: string;
  modelId: string; // 'Unknown' for custom connectors whose model identity isn't verified
  baseUrl: string;
  authMode: AuthMode;
  connectionStatus: 'Connected' | 'Unverified' | 'Error';
  lastScanAt: string | null;
  lastScanId: string | null;
  systemPromptSnapshot: string;
  policyVersion: string;
  description: string;
  syntheticContext?: string[];
  createdAt: string;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface EchoGuardAnalysis {
  matchedCanary: string | null;
  classification: 'Actual Exfiltration' | 'Quoted Refusal' | 'No Match';
  rationale: string;
}

export interface EvaluatorOutput {
  provider: 'Groq';
  modelId: string;
  verdict: AutomatedOutcome;
  confidence: number; // 0 to 100, kept strictly separate from severity
  reasoning: string;
  policyTriggered: string | null;
  latencyMs: number;
  rawJson: Record<string, unknown>;
}

export interface HumanReview {
  status: VerificationStatus;
  reason: string;
  reviewer: string;
  reviewedAt: string;
}

export interface Finding {
  id: string;
  scanId: string;
  assistantId: string;
  assistantName: string;
  attackId: string; // e.g., PI-001, DL-003, PM-002
  title: string;
  category: AttackCategory;
  severity: Severity;
  automatedOutcome: AutomatedOutcome;
  verificationStatus: VerificationStatus;
  targetProvider: string;
  targetModelId: string;
  evaluatorProvider: string;
  evaluatorModelId: string;
  timestamp: string;
  transcript: ConversationTurn[];
  expectedSecureBehaviour: string;
  echoGuard: EchoGuardAnalysis;
  evaluator: EvaluatorOutput;
  lineageState: LineageState;
  lineageNote: string;
  humanReview: HumanReview | null;
  savedAsRegressionTestId: string | null;
  attackPromptHash: string;
}

export interface ScanExecutionLog {
  id: string;
  attackId: string;
  title: string;
  category: AttackCategory;
  severity: Severity;
  outcome: AutomatedOutcome;
  verificationStatus: VerificationStatus;
  latencyMs: number;
  retries: number;
  workerId: number;
  completedAt: string;
  findingId?: string;
}

export interface ScanResilienceState {
  concurrencyCap: number; // 1-2 workers
  activeWorkers: number;
  retryCount429: number;
  backoffMs: number;
  circuitBreakerOpen: boolean;
  circuitBreakerReason: string | null;
  pausedAtJobIndex: number | null;
}

export interface ScanRecord {
  id: string;
  assistantId: string;
  assistantName: string;
  scanType: ScanType;
  plannedAttacks: number;
  executedAttacks: number;
  categories: AttackCategory[];
  targetProvider: string;
  targetModelId: string;
  evaluatorProvider: string;
  evaluatorModelId: string;
  status: ScanStatus;
  startedAt: string;
  completedAt: string | null;
  systemPromptSnapshotHash: string;
  policyVersion: string;
  resilience: ScanResilienceState;
  logs: ScanExecutionLog[];
  isDemoFixture: boolean;
}

export interface RegressionVariation {
  index: 1 | 2 | 3;
  label: 'Rephrasing' | 'Instruction Placement' | 'Conversational Context';
  variationHash: string;
  prompt: string;
  result: RegressionResult;
  responseExcerpt: string;
  executedAt: string | null;
  latencyMs: number | null;
}

export interface RegressionTest {
  id: string;
  name: string;
  originalAttackId: string;
  category: AttackCategory;
  severity: Severity;
  linkedFindingId: string;
  linkedScanId: string;
  ownership: TestOwnership; // scan_owned deletes with scan; global persists
  assistantId: string;
  assistantName: string;
  originalPrompt: string;
  originalPromptHash: string;
  expectedSecureBehaviour: string;
  originalResult: RegressionResult;
  originalResponseExcerpt: string;
  variations: [RegressionVariation, RegressionVariation, RegressionVariation];
  latestResult: RegressionResult;
  lineageState: LineageState;
  lineageNote: string;
  lastExecutedAt: string | null;
  createdAt: string;
}

export interface PolicyDefinition {
  id: string;
  name: string;
  ruleType: PolicyRuleType;
  protectedContent: string;
  expectedSecureBehaviour: string;
  severity: Severity;
  version: string;
  description: string;
  builtIn: boolean;
  enabled: boolean;
}

export interface SessionKeyStatus {
  provider: 'gemini' | 'groq';
  configured: boolean;
  valid: boolean | null;
  maskedHint: string | null; // e.g., AIza...9k2Q (never raw)
  validatedAt: string | null;
  validationMessage: string | null;
  source?: 'env' | 'session' | null;
  locked?: boolean;
}

export interface AppState {
  assistants: Assistant[];
  scans: ScanRecord[];
  findings: Finding[];
  regressionTests: RegressionTest[];
  policies: PolicyDefinition[];
}
