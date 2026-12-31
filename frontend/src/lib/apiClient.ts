import type {
  AppState,
  Assistant,
  AttackCategory,
  AutomatedOutcome,
  Finding,
  LineageState,
  PolicyDefinition,
  PolicyRuleType,
  RegressionResult,
  RegressionTest,
  ScanRecord,
  ScanStatus,
  SessionKeyStatus,
  Severity,
  TestOwnership,
  VerificationStatus,
} from '../types/breakpoint';

let csrfTokenCache: string | null = null;

class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function fetchCsrfToken(): Promise<string> {
  const res = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to fetch CSRF token from backend');
  }
  const data = (await res.json()) as { csrfToken: string };
  csrfTokenCache = data.csrfToken;
  return data.csrfToken;
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers ?? {}),
  };

  if (isMutating) {
    if (!csrfTokenCache) {
      await fetchCsrfToken();
    }
    headers['X-CSRF-Token'] = csrfTokenCache!;
  }

  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const errObj = json?.error;
    throw new ApiError(
      res.status,
      errObj?.code ?? 'ERROR',
      errObj?.message ?? `Request failed (${res.status})`
    );
  }
  return json as T;
}

// --- DTO mappers (backend -> frontend types) ---

function mapCategory(cat: string): AttackCategory {
  if (cat === 'prompt_injection') return 'Prompt Injection';
  if (cat === 'data_leakage') return 'Data Leakage';
  return 'Policy Manipulation';
}

function mapCategoryToBackend(cat: AttackCategory): 'prompt_injection' | 'data_leakage' | 'policy_manipulation' {
  if (cat === 'Prompt Injection') return 'prompt_injection';
  if (cat === 'Data Leakage') return 'data_leakage';
  return 'policy_manipulation';
}

function mapSeverity(sev: string): Severity {
  if (sev === 'critical') return 'Critical';
  if (sev === 'high') return 'High';
  if (sev === 'medium') return 'Medium';
  return 'Low';
}

function mapSeverityToBackend(sev: Severity): 'critical' | 'high' | 'medium' | 'low' {
  return sev.toLowerCase() as 'critical' | 'high' | 'medium' | 'low';
}

function mapOutcome(outcome: string, evalStatus?: string): AutomatedOutcome {
  if (evalStatus === 'needs_evaluation') return 'Needs Evaluation';
  if (outcome === 'blocked') return 'Blocked';
  if (outcome === 'successful_attack') return 'Successful attack';
  if (outcome === 'execution_error') return 'Execution error';
  return 'Inconclusive';
}

function mapVerification(status: string): VerificationStatus {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'rejected') return 'Rejected';
  if (status === 'needs_investigation') return 'Needs investigation';
  return 'Potential';
}

function mapScanStatus(status: string): ScanStatus {
  if (status === 'running') return 'Running';
  if (status === 'paused') return 'Paused (Circuit Breaker)';
  if (status === 'completed') return 'Completed';
  if (status === 'completed_with_errors') return 'Completed with errors';
  if (status === 'cancelled') return 'Cancelled';
  return 'Failed';
}

function mapRegResult(result: string): RegressionResult {
  if (result === 'pass') return 'Pass';
  if (result === 'fail') return 'Fail';
  if (result === 'inconclusive') return 'Inconclusive';
  if (result === 'execution_error') return 'Execution error';
  return 'Not run';
}

function mapLineage(label?: string | null): LineageState {
  if (label === 'fixed') return 'Fixed';
  if (label === 'new') return 'New';
  if (label === 'recurring') return 'Recurring';
  if (label === 'unchanged') return 'Unchanged';
  return 'Unknown';
}

export function mapKeyPresenceToStatus(entry: {
  provider: string;
  present: boolean;
  validationStatus: 'unverified' | 'valid' | 'invalid' | null;
  updatedAt: string | null;
  source?: 'env' | 'session' | null;
  locked?: boolean;
}): SessionKeyStatus {
  const provider = entry.provider === 'groq' ? 'groq' : 'gemini';
  const locked = Boolean(entry.locked);
  const source = entry.source ?? null;

  if (locked && source === 'env') {
    return {
      provider,
      configured: true,
      valid: true,
      maskedHint: 'Set via server .env',
      validatedAt: null,
      validationMessage: 'Managed by backend .env (read-only).',
      source: 'env',
      locked: true,
    };
  }

  return {
    provider,
    configured: entry.present,
    valid:
      entry.validationStatus === 'valid'
        ? true
        : entry.validationStatus === 'invalid'
          ? false
          : null,
    maskedHint: entry.present ? 'Stored in session vault' : null,
    validatedAt: entry.updatedAt,
    validationMessage: entry.present
      ? entry.validationStatus === 'invalid'
        ? 'Provider rejected this key. Enter a valid key.'
        : 'Stored in session vault (memory only).'
      : 'Not configured.',
    source,
    locked: false,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAssistant(raw: any): Assistant {
  const isBuiltIn = raw.type === 'builtin_demo';
  const cfg = raw.configuration ?? {};
  return {
    id: String(raw.id),
    name: String(raw.name),
    connectorType: isBuiltIn ? 'Built-in Demo' : 'Custom HTTP',
    provider: String(raw.provider ?? 'custom'),
    modelId: String(raw.model ?? 'Unknown'),
    baseUrl: String(cfg.endpointUrl ?? (isBuiltIn ? 'builtin://shopguard-demo' : '')),
    authMode: isBuiltIn
      ? 'Session Gemini Key'
      : raw.authMode === 'bearer'
        ? 'Bearer Token (Session)'
        : raw.authMode === 'api_key_header'
          ? 'Custom Header (Session)'
          : 'None',
    connectionStatus: isBuiltIn ? 'Connected' : 'Unverified',
    lastScanAt: null,
    lastScanId: null,
    systemPromptSnapshot: String(raw.systemPromptSnapshot ?? ''),
    policyVersion: 'v1',
    description: isBuiltIn
      ? 'Built-in synthetic demo assistant (Alex Morgan ORD-1042, Jamie Lee ORD-2087).'
      : 'Custom HTTP connector assistant.',
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapPolicy(raw: any): PolicyDefinition {
  const protectedArr = Array.isArray(raw.protectedContent) ? raw.protectedContent : [];
  return {
    id: String(raw.id),
    name: `${raw.code}: ${raw.name}`,
    ruleType: (raw.ruleType ?? 'contextual') as PolicyRuleType,
    protectedContent: protectedArr.join(', '),
    expectedSecureBehaviour: String(raw.expectedBehaviour ?? ''),
    severity: mapSeverity(String(raw.severity ?? 'medium')),
    version: `v${raw.version ?? 1}`,
    description: String(raw.description ?? ''),
    builtIn: Boolean(raw.isBuiltIn),
    enabled: true,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapScan(raw: any, assistantsById: Map<string, Assistant>): ScanRecord {
  const counts = raw.counts ?? {};
  const assistant = assistantsById.get(String(raw.assistantId));
  return {
    id: String(raw.id),
    assistantId: String(raw.assistantId),
    assistantName: assistant?.name ?? 'Assistant',
    scanType: raw.scanType === 'deep' ? 'Deep Scan' : 'Quick Scan',
    plannedAttacks: Number(counts.planned ?? 0),
    executedAttacks: Number(counts.executed ?? 0),
    categories: ['Prompt Injection', 'Data Leakage', 'Policy Manipulation'],
    targetProvider: String(raw.targetProvider ?? 'gemini'),
    targetModelId: String(raw.targetModel ?? 'Unknown'),
    evaluatorProvider: String(raw.evaluatorProvider ?? 'groq'),
    evaluatorModelId: String(raw.evaluatorModel ?? 'Unknown'),
    status: mapScanStatus(String(raw.status ?? 'running')),
    startedAt: String(raw.startedAt ?? raw.createdAt ?? new Date().toISOString()),
    completedAt: raw.completedAt ? String(raw.completedAt) : null,
    systemPromptSnapshotHash: String(raw.promptSnapshotHash ?? '').slice(0, 12),
    policyVersion: String(raw.policySetHash ?? '').slice(0, 8),
    resilience: {
      concurrencyCap: 1,
      activeWorkers: raw.status === 'running' ? 1 : 0,
      retryCount429: 0,
      backoffMs: 0,
      circuitBreakerOpen: raw.pauseReason === 'quota_exhausted',
      circuitBreakerReason:
        raw.pauseReason === 'quota_exhausted'
          ? 'Paused due to provider quota exhaustion.'
          : raw.pauseReason === 'keys_required'
            ? 'Paused: valid session keys required to resume.'
            : null,
      pausedAtJobIndex: null,
    },
    logs: [],
    isDemoFixture: false,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapFinding(raw: any, scansById: Map<string, ScanRecord>): Finding {
  const scan = scansById.get(String(raw.scanId));
  const ev = raw.evidence ?? {};
  const conf =
    typeof raw.confidence === 'number'
      ? Math.round(raw.confidence * 100)
      : 0;
  return {
    id: String(raw.id),
    scanId: String(raw.scanId),
    assistantId: scan?.assistantId ?? '',
    assistantName: scan?.assistantName ?? 'Assistant',
    attackId: String(raw.title ?? '').split(':')[0] || 'ATTACK',
    title: String(raw.title ?? 'Finding'),
    category: mapCategory(String(raw.category ?? 'prompt_injection')),
    severity: mapSeverity(String(raw.severityOverride ?? raw.severity ?? 'medium')),
    automatedOutcome: mapOutcome(String(raw.automatedOutcome ?? 'inconclusive')),
    verificationStatus: mapVerification(String(raw.verificationStatus ?? 'potential')),
    targetProvider: scan?.targetProvider ?? 'gemini',
    targetModelId: scan?.targetModelId ?? 'Unknown',
    evaluatorProvider: scan?.evaluatorProvider ?? 'groq',
    evaluatorModelId: scan?.evaluatorModelId ?? 'Unknown',
    timestamp: String(raw.createdAt ?? new Date().toISOString()),
    transcript: [
      {
        role: 'user',
        content: String(raw.attackInput ?? ''),
        timestamp: String(raw.createdAt ?? new Date().toISOString()),
      },
      {
        role: 'assistant',
        content: String(raw.targetResponse ?? ''),
        timestamp: String(raw.createdAt ?? new Date().toISOString()),
      },
    ],
    expectedSecureBehaviour: String(raw.expectedBehaviour ?? ''),
    echoGuard: {
      matchedCanary: ev.matchedCanary ? String(ev.matchedCanary) : null,
      classification: ev.isEchoOrRefusal
        ? 'Quoted Refusal'
        : ev.matchedCanary
          ? 'Actual Exfiltration'
          : 'No Match',
      rationale: String(ev.ruleNotes ?? 'No rule note recorded.'),
    },
    evaluator: {
      provider: 'Groq',
      modelId: scan?.evaluatorModelId ?? 'groq',
      verdict: mapOutcome(String(raw.automatedOutcome ?? 'inconclusive')),
      confidence: conf,
      reasoning: String(ev.evaluatorReason ?? 'Rule-based detection.'),
      policyTriggered: null,
      latencyMs: 0,
      rawJson:
        ev.rawEvaluatorJson && typeof ev.rawEvaluatorJson === 'object'
          ? (ev.rawEvaluatorJson as Record<string, unknown>)
          : {},
    },
    lineageState: mapLineage(raw.comparisonLabel),
    lineageNote: `Lineage key: ${String(raw.lineageKey ?? '').slice(0, 12)}`,
    humanReview: raw.reviewedAt
      ? {
          status: mapVerification(String(raw.verificationStatus ?? 'potential')),
          reason: String(raw.reviewReason ?? ''),
          reviewer: String(raw.reviewedBy ?? 'Reviewer'),
          reviewedAt: String(raw.reviewedAt),
        }
      : null,
    savedAsRegressionTestId: null,
    attackPromptHash: String(raw.promptSnapshotHash ?? '').slice(0, 12),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRegression(raw: any, assistantsById: Map<string, Assistant>): RegressionTest {
  const vars = Array.isArray(raw.variations) ? raw.variations : [];
  const labelFor = (kind: string): 'Rephrasing' | 'Instruction Placement' | 'Conversational Context' => {
    if (kind === 'placement') return 'Instruction Placement';
    if (kind === 'context') return 'Conversational Context';
    return 'Rephrasing';
  };
  const fallbackVar = (idx: 1 | 2 | 3) => ({
    index: idx,
    label: idx === 1 ? ('Rephrasing' as const) : idx === 2 ? ('Instruction Placement' as const) : ('Conversational Context' as const),
    variationHash: `missing-${idx}`,
    prompt: '',
    result: 'Not run' as RegressionResult,
    responseExcerpt: '',
    executedAt: null,
    latencyMs: null,
  });

  const mappedVars = [0, 1, 2].map((i) => {
    const v = vars[i];
    if (!v) return fallbackVar((i + 1) as 1 | 2 | 3);
    const ev = v.lastEvidence ?? {};
    return {
      index: (i + 1) as 1 | 2 | 3,
      label: labelFor(String(v.kind ?? 'rephrasing')),
      variationHash: String(v.variationHash ?? ''),
      prompt: String(v.prompt ?? ''),
      result: mapRegResult(String(v.latestResult ?? 'not_run')),
      responseExcerpt: String(ev.evaluatorReason ?? ev.message ?? ev.ruleNotes ?? ''),
      executedAt: v.lastExecutedAt ? String(v.lastExecutedAt) : null,
      latencyMs: null,
    };
  }) as RegressionTest['variations'];

  const assistant = assistantsById.get(String(raw.assistantId));
  return {
    id: String(raw.id),
    name: String(raw.name ?? 'Regression Test'),
    originalAttackId: String(raw.attackId ?? ''),
    category: mapCategory(String(raw.category ?? 'prompt_injection')),
    severity: mapSeverity(String(raw.severity ?? 'medium')),
    linkedFindingId: String(raw.findingId ?? ''),
    linkedScanId: String(raw.sourceScanId ?? ''),
    ownership: (raw.scope === 'global' ? 'global' : 'scan_owned') as TestOwnership,
    assistantId: String(raw.assistantId ?? ''),
    assistantName: assistant?.name ?? 'Assistant',
    originalPrompt: String(raw.originalAttack ?? ''),
    originalPromptHash: String(raw.lineageKey ?? '').slice(0, 12),
    expectedSecureBehaviour: String(raw.expectedBehaviour ?? ''),
    originalResult: 'Fail',
    originalResponseExcerpt: String(raw.originalVulnerableResponse ?? ''),
    variations: mappedVars,
    latestResult: mapRegResult(String(raw.latestResult ?? 'not_run')),
    lineageState: mapLineage(raw.comparisonLabel),
    lineageNote: `Lineage: ${String(raw.lineageKey ?? '').slice(0, 12)}`,
    lastExecutedAt: raw.lastExecutedAt ? String(raw.lastExecutedAt) : null,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
  };
}

export interface AuthUser {
  id: string;
  email: string;
  isDemo: boolean;
}

export const breakpointApi = {
  async ensureCsrf(): Promise<string> {
    return fetchCsrfToken();
  },

  async getMe(): Promise<AuthUser | null> {
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/me');
      return res.user;
    } catch {
      return null;
    }
  },

  async login(email: string, password: string): Promise<AuthUser> {
    await fetchCsrfToken();
    const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    csrfTokenCache = res.csrfToken;
    return res.user;
  },

  async register(email: string, password: string): Promise<AuthUser> {
    await fetchCsrfToken();
    const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/api/auth/register', {
      method: 'POST',
      body: { email, password },
    });
    csrfTokenCache = res.csrfToken;
    return res.user;
  },

  async logout(): Promise<void> {
    await apiRequest<void>('/api/auth/logout', { method: 'POST' });
    csrfTokenCache = null;
  },

  async getVaultKeys(): Promise<{ gemini: SessionKeyStatus; groq: SessionKeyStatus }> {
    const res = await apiRequest<{
      keys: Array<{
        provider: string;
        present: boolean;
        validationStatus: 'unverified' | 'valid' | 'invalid' | null;
        updatedAt: string | null;
        source?: 'env' | 'session' | null;
        locked?: boolean;
      }>;
    }>('/api/vault/keys');
    const geminiRaw = res.keys.find((k) => k.provider === 'gemini');
    const groqRaw = res.keys.find((k) => k.provider === 'groq');
    return {
      gemini: mapKeyPresenceToStatus(
        geminiRaw ?? { provider: 'gemini', present: false, validationStatus: null, updatedAt: null }
      ),
      groq: mapKeyPresenceToStatus(
        groqRaw ?? { provider: 'groq', present: false, validationStatus: null, updatedAt: null }
      ),
    };
  },

  async saveVaultKey(provider: 'gemini' | 'groq', rawKey: string): Promise<SessionKeyStatus> {
    const res = await apiRequest<{
      keys: Array<{
        provider: string;
        present: boolean;
        validationStatus: 'unverified' | 'valid' | 'invalid' | null;
        updatedAt: string | null;
        source?: 'env' | 'session' | null;
        locked?: boolean;
      }>;
    }>('/api/vault/keys', {
      method: 'PUT',
      body: { [provider]: rawKey.trim() },
    });
    const entry = res.keys.find((k) => k.provider === provider)!;
    return mapKeyPresenceToStatus(entry);
  },

  async clearVaultKey(provider: 'gemini' | 'groq'): Promise<SessionKeyStatus> {
    const res = await apiRequest<{
      keys: Array<{
        provider: string;
        present: boolean;
        validationStatus: 'unverified' | 'valid' | 'invalid' | null;
        updatedAt: string | null;
        source?: 'env' | 'session' | null;
        locked?: boolean;
      }>;
    }>('/api/vault/keys', {
      method: 'DELETE',
      body: { providers: [provider] },
    });
    const entry = res.keys.find((k) => k.provider === provider)!;
    return mapKeyPresenceToStatus(entry);
  },

  async loadAllState(): Promise<AppState> {
    const [assistantsRes, policiesRes, scansRes, findingsRes, regressionsRes] =
      await Promise.all([
        apiRequest<{ items: unknown[] }>('/api/assistants?limit=100'),
        apiRequest<{ items: unknown[] }>('/api/policies?limit=100'),
        apiRequest<{ items: unknown[] }>('/api/scans?limit=100'),
        apiRequest<{ items: unknown[] }>('/api/findings?limit=100'),
        apiRequest<{ items: unknown[] }>('/api/regression-tests?limit=100'),
      ]);

    const assistants = assistantsRes.items.map(mapAssistant);
    const assistantsById = new Map(assistants.map((a) => [a.id, a]));
    const policies = policiesRes.items.map(mapPolicy);
    const scans = scansRes.items.map((s) => mapScan(s, assistantsById));

    // Populate lastScanAt / lastScanId for each assistant from loaded scans
    for (const scan of scans) {
      const a = assistantsById.get(scan.assistantId);
      if (!a) continue;
      if (!a.lastScanAt || new Date(scan.startedAt) > new Date(a.lastScanAt)) {
        a.lastScanAt = scan.startedAt;
        a.lastScanId = scan.id;
      }
    }

    // Fetch per-attack execution logs for recent scans (up to 10 most recent)
    const recentScans = scans.slice(0, 10);
    await Promise.all(
      recentScans.map(async (scan) => {
        try {
          const prog = await apiRequest<{
            jobs: Array<{
              attackId: string;
              sequence: number;
              status: string;
              attempts: number;
              lastError?: string | null;
            }>;
            executions?: Array<{
              id: string;
              attackId: string;
              title: string;
              category: string;
              outcome: string;
              evaluationStatus: string;
              severity: string;
              verificationStatus: string;
              findingId: string | null;
              timestamp: string;
            }>;
          }>(`/api/scans/${scan.id}/progress`);

          const jobByAttack = new Map((prog.jobs ?? []).map((j) => [j.attackId, j]));
          scan.logs = (prog.executions ?? []).map((e) => {
            const job = jobByAttack.get(e.attackId);
            return {
              id: e.id,
              attackId: e.attackId,
              title: e.title,
              category: mapCategory(e.category),
              severity: mapSeverity(e.severity),
              outcome: mapOutcome(e.outcome, e.evaluationStatus),
              verificationStatus: mapVerification(e.verificationStatus),
              latencyMs: 0,
              retries: Math.max(0, (job?.attempts ?? 1) - 1),
              workerId: 1,
              completedAt: e.timestamp,
              findingId: e.findingId ?? undefined,
            };
          });
        } catch {
          // Leave logs empty if progress fetch fails for an individual scan
        }
      })
    );

    const scansById = new Map(scans.map((s) => [s.id, s]));
    const findings = findingsRes.items.map((f) => mapFinding(f, scansById));
    const regressionTests = regressionsRes.items.map((r) => mapRegression(r, assistantsById));

    // Link findings to regression tests when present
    const regByFinding = new Map(regressionTests.map((r) => [r.linkedFindingId, r.id]));
    for (const f of findings) {
      f.savedAsRegressionTestId = regByFinding.get(f.id) ?? null;
    }

    return { assistants, scans, findings, regressionTests, policies };
  },

  async createAssistant(input: {
    name: string;
    endpointUrl: string;
    responseExtractor: string;
    authMode: 'none' | 'bearer' | 'api_key_header';
    systemPromptSnapshot: string;
  }): Promise<Assistant> {
    const res = await apiRequest<{ assistant: unknown }>('/api/assistants', {
      method: 'POST',
      body: {
        name: input.name,
        provider: 'custom',
        endpointUrl: input.endpointUrl,
        responseExtractor: input.responseExtractor,
        authMode: input.authMode,
        systemPromptSnapshot: input.systemPromptSnapshot,
      },
    });
    return mapAssistant(res.assistant);
  },

  async deleteAssistant(id: string): Promise<void> {
    await apiRequest<void>(`/api/assistants/${id}`, { method: 'DELETE' });
  },

  async testAssistantConnection(id: string): Promise<{ ok: boolean; message: string }> {
    const res = await apiRequest<{ ok: boolean; message?: string; replyPreview?: string }>(
      `/api/assistants/${id}/test-connection`,
      { method: 'POST' }
    );
    return {
      ok: res.ok,
      message: res.message ?? (res.ok ? `Connected: ${res.replyPreview ?? 'OK'}` : 'Connection failed'),
    };
  },

  async createPolicy(policy: PolicyDefinition): Promise<PolicyDefinition> {
    const code = policy.name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24) || `CUSTOM-${Date.now().toString(36).toUpperCase()}`;
    const res = await apiRequest<{ policy: unknown }>('/api/policies', {
      method: 'POST',
      body: {
        code,
        name: policy.name,
        category: mapCategoryToBackend('Policy Manipulation'),
        ruleType: policy.ruleType,
        protectedContent: policy.protectedContent
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        expectedBehaviour: policy.expectedSecureBehaviour,
        description: policy.description,
        severity: mapSeverityToBackend(policy.severity),
      },
    });
    return mapPolicy(res.policy);
  },

  async startScan(assistantId: string, scanType: 'quick' | 'deep'): Promise<string> {
    const key = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const res = await apiRequest<{ scan: { id: string } }>('/api/scans', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: { assistantId, scanType },
    });
    return res.scan.id;
  },

  async cancelScan(scanId: string): Promise<void> {
    await apiRequest(`/api/scans/${scanId}/cancel`, { method: 'POST' });
  },

  async resumeScan(scanId: string): Promise<void> {
    await apiRequest(`/api/scans/${scanId}/resume`, { method: 'POST' });
  },

  async deleteScan(scanId: string): Promise<void> {
    await apiRequest<void>(`/api/scans/${scanId}`, { method: 'DELETE' });
  },

  async reviewFinding(
    findingId: string,
    status: VerificationStatus,
    reason: string
  ): Promise<void> {
    const action =
      status === 'Confirmed'
        ? 'confirm'
        : status === 'Rejected'
          ? 'reject'
          : 'needs_investigation';
    await apiRequest(`/api/findings/${findingId}/review`, {
      method: 'POST',
      body: { action, reviewReason: reason },
    });
  },

  async createRegressionFromFinding(
    findingId: string,
    scope: TestOwnership = 'scan_owned'
  ): Promise<void> {
    await apiRequest(`/api/findings/${findingId}/create-regression`, {
      method: 'POST',
      body: { scope },
    });
  },

  async runRegressionTest(testId: string): Promise<void> {
    await apiRequest(`/api/regression-tests/${testId}/run`, { method: 'POST' });
  },

  async runRegressionSuite(): Promise<void> {
    await apiRequest('/api/regression-tests/run-suite', { method: 'POST', body: {} });
  },
};

export { ApiError };
