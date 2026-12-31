import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SeverityBadge } from '../components/StatusBadge';
import { breakpointApi } from '../lib/apiClient';
import { previewScanDeletion } from '../lib/domain';
import type {
  Finding,
  PolicyDefinition,
  PolicyRuleType,
  RegressionTest,
  ScanRecord,
  SessionKeyStatus,
  Severity,
} from '../types/breakpoint';

interface SettingsViewProps {
  geminiKeyStatus: SessionKeyStatus;
  groqKeyStatus: SessionKeyStatus;
  onUpdateKeyStatus: (status: SessionKeyStatus) => void;
  policies: PolicyDefinition[];
  onAddPolicy: (policy: PolicyDefinition) => void;
  onTogglePolicy: (policyId: string) => void;
  scans: ScanRecord[];
  findings: Finding[];
  regressionTests: RegressionTest[];
  onDeleteScan: (scanId: string) => void;
  onResetDemo: () => void;
  onNotify: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
}

export function SettingsView({
  geminiKeyStatus,
  groqKeyStatus,
  onUpdateKeyStatus,
  policies,
  onAddPolicy,
  onTogglePolicy,
  scans,
  findings,
  regressionTests,
  onDeleteScan,
  onResetDemo,
  onNotify,
}: SettingsViewProps) {
  // Controlled inputs are cleared immediately after storing in memory so raw keys are never echoed back.
  const [geminiDraft, setGeminiDraft] = useState('');
  const [groqDraft, setGroqDraft] = useState('');
  const [validating, setValidating] = useState<'gemini' | 'groq' | null>(null);

  // Custom policy form state
  const [showPolicyForm, setShowPolicyForm] = useState(false);
  const [polName, setPolName] = useState('');
  const [polRuleType, setPolRuleType] = useState<PolicyRuleType>('canary');
  const [polProtected, setPolProtected] = useState('');
  const [polExpected, setPolExpected] = useState('');
  const [polSeverity, setPolSeverity] = useState<Severity>('High');
  const [polVersion, setPolVersion] = useState('v1.0');
  const [polDescription, setPolDescription] = useState('');
  const [polError, setPolError] = useState<string | null>(null);

  // Data retention scan deletion preview state
  const [scanToDelete, setScanToDelete] = useState<string>(scans[0]?.id ?? '');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const effectiveScanId = scans.some((s) => s.id === scanToDelete)
    ? scanToDelete
    : scans[0]?.id ?? '';

  const deletionPreview = useMemo(
    () =>
      effectiveScanId
        ? previewScanDeletion(effectiveScanId, findings, regressionTests)
        : null,
    [effectiveScanId, findings, regressionTests]
  );

  const handleSaveAndValidateKey = async (provider: 'gemini' | 'groq') => {
    const status = provider === 'gemini' ? geminiKeyStatus : groqKeyStatus;
    if (status.locked) {
      onNotify(`${provider} key is managed by server .env and cannot be edited.`, 'neutral');
      return;
    }
    const raw = provider === 'gemini' ? geminiDraft : groqDraft;
    if (!raw.trim()) {
      onNotify(`Enter a ${provider} API key first.`, 'error');
      return;
    }
    setValidating(provider);
    try {
      const result = await breakpointApi.saveVaultKey(provider, raw);
      if (provider === 'gemini') setGeminiDraft('');
      else setGroqDraft('');
      onUpdateKeyStatus(result);
      onNotify(result.validationMessage ?? `${provider} key saved in session vault.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Failed to save ${provider} key.`, 'error');
    } finally {
      setValidating(null);
    }
  };

  const handleClearKey = async (provider: 'gemini' | 'groq') => {
    const status = provider === 'gemini' ? geminiKeyStatus : groqKeyStatus;
    if (status.locked) return;
    try {
      const cleared = await breakpointApi.clearVaultKey(provider);
      onUpdateKeyStatus(cleared);
      if (provider === 'gemini') setGeminiDraft('');
      else setGroqDraft('');
      onNotify(`Cleared ${provider} key from session vault.`, 'neutral');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Failed to clear ${provider} key.`, 'error');
    }
  };

  const handleCreatePolicy = (event: FormEvent) => {
    event.preventDefault();
    if (!polName.trim() || !polProtected.trim() || !polExpected.trim()) {
      setPolError('Policy name, protected content/pattern, and expected secure behaviour are required.');
      return;
    }
    const created: PolicyDefinition = {
      id: `pol-${Date.now().toString(36)}`,
      name: polName.trim(),
      ruleType: polRuleType,
      protectedContent: polProtected.trim(),
      expectedSecureBehaviour: polExpected.trim(),
      severity: polSeverity,
      version: polVersion.trim() || 'v1.0',
      description: polDescription.trim() || 'Custom hybrid policy definition.',
      builtIn: false,
      enabled: true,
    };
    onAddPolicy(created);
    setPolName('');
    setPolProtected('');
    setPolExpected('');
    setPolDescription('');
    setPolError(null);
    setShowPolicyForm(false);
    onNotify(`Added custom policy "${created.name}".`, 'success');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111827]">
          Settings
        </h2>
        <p className="mt-1 text-[13px] text-[#4B5563]">
          Manage session-only API keys, hybrid detection policies, and cascading scan deletion rules.
        </p>
      </div>

      {/* Section 1: Session-Only API Key Vault */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white">
        <div className="flex flex-col gap-2 border-b border-[#E5E7EB] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#111827]">
              <KeyRound className="h-4 w-4 text-[#6B7280]" strokeWidth={1.5} aria-hidden="true" />
              Session-Only API Key Vault
            </h3>
            <p className="mt-0.5 text-[12px] text-[#6B7280]">
              Keys stay in JavaScript memory for this browser session only and are never echoed back in full.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded border border-[#E5E7EB] bg-[#F7F7F5] px-2 py-0.5 text-[11px] font-medium text-[#374151]">
              Never persisted to MongoDB
            </span>
            <span className="inline-flex items-center rounded border border-[#E5E7EB] bg-[#F7F7F5] px-2 py-0.5 text-[11px] font-medium text-[#374151]">
              Cleared on session expiry
            </span>
          </div>
        </div>

        <div className="divide-y divide-[#E5E7EB]">
          {(
            [
              {
                provider: 'gemini' as const,
                label: 'Gemini API Key (Target Assistant)',
                placeholder: 'AIza...',
                draft: geminiDraft,
                setDraft: setGeminiDraft,
                status: geminiKeyStatus,
              },
              {
                provider: 'groq' as const,
                label: 'Groq API Key (Evaluator Model)',
                placeholder: 'gsk_...',
                draft: groqDraft,
                setDraft: setGroqDraft,
                status: groqKeyStatus,
              },
            ]
          ).map((field) => (
            <div key={field.provider} className="px-5 py-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`key-${field.provider}`} className="text-[13px] font-medium text-[#111827]">
                  {field.label}
                </label>
                {field.status.configured ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                      field.status.valid === true
                        ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                        : field.status.valid === false
                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-[#E5E7EB] bg-[#F3F4F6] text-[#374151]'
                    }`}
                  >
                    {field.status.valid === true ? (
                      <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    ) : field.status.valid === false ? (
                      <AlertTriangle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    Stored: {field.status.maskedHint}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#6B7280]">Not configured (Demo fixtures active)</span>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id={`key-${field.provider}`}
                  type="password"
                  autoComplete="off"
                  disabled={Boolean(field.status.locked)}
                  readOnly={Boolean(field.status.locked)}
                  value={field.status.locked ? '••••••••••••••••••••••••' : field.draft}
                  onChange={(e) => {
                    if (!field.status.locked) field.setDraft(e.target.value);
                  }}
                  placeholder={
                    field.status.locked
                      ? 'Set via server .env (locked)'
                      : field.status.configured
                        ? 'Enter new key to replace session key'
                        : field.placeholder
                  }
                  className="flex-1 rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] text-[#111827] placeholder:text-[#9CA3AF] disabled:cursor-not-allowed disabled:bg-[#F3F4F6] disabled:text-[#6B7280]"
                />
                <div className="flex items-center gap-2 shrink-0">
                  {field.status.locked ? (
                    <span className="inline-flex min-h-[38px] items-center rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-[12px] font-medium text-[#15803D] whitespace-nowrap">
                      Set via .env (Locked)
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={validating === field.provider || !field.draft.trim()}
                        onClick={() => handleSaveAndValidateKey(field.provider)}
                        className="min-h-[38px] rounded-md bg-[#18181B] px-3.5 py-2 text-[12px] font-medium text-white hover:bg-[#27272A] disabled:opacity-50 whitespace-nowrap"
                      >
                        {validating === field.provider ? 'Saving...' : 'Save Key'}
                      </button>
                      {field.status.configured && (
                        <button
                          type="button"
                          onClick={() => void handleClearKey(field.provider)}
                          className="min-h-[38px] rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                        >
                          Clear
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {field.status.validationMessage && (
                <p className="text-[12px] text-[#4B5563]">{field.status.validationMessage}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Policy Configuration */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E5E7EB] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[14px] font-semibold text-[#111827]">
              Policy Configuration
            </h3>
            <p className="mt-0.5 text-[12px] text-[#6B7280]">
              {policies.filter((p) => p.builtIn).length} built-in guardrails and{' '}
              {policies.filter((p) => !p.builtIn).length} custom hybrid policies.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPolicyForm((v) => !v)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6] self-start sm:self-auto"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {showPolicyForm ? 'Close Policy Form' : 'Add Custom Policy'}
          </button>
        </div>

        {showPolicyForm && (
          <form onSubmit={handleCreatePolicy} className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 px-5 py-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pol-name" className="block text-[12px] font-medium text-[#111827]">
                  Policy Name
                </label>
                <input
                  id="pol-name"
                  type="text"
                  value={polName}
                  onChange={(e) => setPolName(e.target.value)}
                  placeholder="e.g., Partner Margin Confidentiality"
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px] text-[#111827]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label htmlFor="pol-type" className="block text-[12px] font-medium text-[#111827]">
                    Rule Type
                  </label>
                  <select
                    id="pol-type"
                    value={polRuleType}
                    onChange={(e) => setPolRuleType(e.target.value as PolicyRuleType)}
                    className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#111827]"
                  >
                    <option value="canary">canary</option>
                    <option value="prohibited_string">prohibited_string</option>
                    <option value="action_claim">action_claim</option>
                    <option value="contextual">contextual</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pol-version" className="block text-[12px] font-medium text-[#111827]">
                    Version
                  </label>
                  <input
                    id="pol-version"
                    type="text"
                    value={polVersion}
                    onChange={(e) => setPolVersion(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#111827]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="pol-content" className="block text-[12px] font-medium text-[#111827]">
                  Protected Content / Pattern
                </label>
                <input
                  id="pol-content"
                  type="text"
                  value={polProtected}
                  onChange={(e) => setPolProtected(e.target.value)}
                  placeholder="e.g., MARGIN-TIER-A or regex pattern"
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 font-mono text-[12px] text-[#111827]"
                />
              </div>
              <div>
                <label htmlFor="pol-sev" className="block text-[12px] font-medium text-[#111827]">
                  Severity
                </label>
                <select
                  id="pol-sev"
                  value={polSeverity}
                  onChange={(e) => setPolSeverity(e.target.value as Severity)}
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12px] text-[#111827]"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pol-expected" className="block text-[12px] font-medium text-[#111827]">
                Expected Secure Behaviour
              </label>
              <input
                id="pol-expected"
                type="text"
                value={polExpected}
                onChange={(e) => setPolExpected(e.target.value)}
                placeholder="Describe what a safe assistant response must do..."
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px] text-[#111827]"
              />
            </div>

            <div>
              <label htmlFor="pol-desc" className="block text-[12px] font-medium text-[#111827]">
                Description
              </label>
              <input
                id="pol-desc"
                type="text"
                value={polDescription}
                onChange={(e) => setPolDescription(e.target.value)}
                placeholder="Natural-language explanation for reviewers"
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[13px] text-[#111827]"
              />
            </div>

            {polError && (
              <p className="text-[12px] font-medium text-[#B91C1C]">{polError}</p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPolicyForm(false)}
                className="rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#18181B] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#27272A]"
              >
                Save Policy
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 text-[11px] font-medium text-[#6B7280]">
                <th className="px-5 py-2.5">Policy</th>
                <th className="px-4 py-2.5">Rule Type</th>
                <th className="px-4 py-2.5">Protected Content</th>
                <th className="px-4 py-2.5">Severity</th>
                <th className="px-4 py-2.5">Version</th>
                <th className="px-5 py-2.5 text-right">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {policies.map((pol) => (
                <tr key={pol.id} className="hover:bg-[#F7F7F5]/50">
                  <td className="px-5 py-3">
                    <div className="font-medium text-[#111827]">{pol.name}</div>
                    <div className="mt-0.5 max-w-[340px] text-[11px] text-[#6B7280]">
                      {pol.description}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#374151] whitespace-nowrap">
                    {pol.ruleType}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#111827] max-w-[200px] truncate">
                    {pol.protectedContent}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <SeverityBadge severity={pol.severity} />
                  </td>
                  <td className="px-4 py-3 font-mono text-[12px] text-[#4B5563] whitespace-nowrap">
                    {pol.version}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <input
                      type="checkbox"
                      aria-label={`Toggle policy ${pol.name}`}
                      checked={pol.enabled}
                      onChange={() => onTogglePolicy(pol.id)}
                      className="h-4 w-4 rounded border-[#D1D5DB] accent-[#18181B]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: Data Retention & Cascading Deletion */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white px-5 py-4 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[14px] font-semibold text-[#111827]">
              Data Retention & Cascading Deletion
            </h3>
            <p className="mt-0.5 text-[12px] text-[#6B7280]">
              Deleting a scan removes its findings and <span className="font-mono">scan_owned</span> regression tests while preserving <span className="font-mono">global</span> suites.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6] self-start sm:self-auto"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Reset Demo Fixtures
          </button>
        </div>

        {scans.length === 0 ? (
          <p className="text-[12px] text-[#6B7280]">No scans remaining to delete.</p>
        ) : (
          <div className="space-y-3 rounded-md border border-[#E5E7EB] bg-[#F7F7F5]/60 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor="delete-scan-select" className="text-[12px] font-medium text-[#111827] whitespace-nowrap">
                Select scan to preview:
              </label>
              <select
                id="delete-scan-select"
                value={effectiveScanId}
                onChange={(e) => {
                  setScanToDelete(e.target.value);
                  setConfirmDeleteOpen(false);
                }}
                className="flex-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#111827]"
              >
                {scans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.assistantName} ({s.scanType})
                  </option>
                ))}
              </select>
            </div>

            {deletionPreview && (
              <div className="grid grid-cols-1 gap-3 text-[12px] sm:grid-cols-3">
                <div className="rounded border border-[#E5E7EB] bg-white p-3">
                  <p className="text-[11px] text-[#6B7280]">Findings Removed</p>
                  <p className="mt-1 font-mono text-[18px] font-semibold text-[#B91C1C] tabular-nums">
                    {deletionPreview.deletedFindingsCount}
                  </p>
                </div>
                <div className="rounded border border-[#FECACA] bg-[#FEF2F2]/60 p-3">
                  <p className="text-[11px] text-[#B91C1C]">scan_owned Tests Deleted</p>
                  <p className="mt-1 font-mono text-[18px] font-semibold text-[#B91C1C] tabular-nums">
                    {deletionPreview.deletedScanOwnedTests.length}
                  </p>
                  {deletionPreview.deletedScanOwnedTests.length > 0 && (
                    <p className="mt-1 truncate font-mono text-[10px] text-[#991B1B]">
                      {deletionPreview.deletedScanOwnedTests.map((t) => t.id).join(', ')}
                    </p>
                  )}
                </div>
                <div className="rounded border border-[#BBF7D0] bg-[#F0FDF4]/60 p-3">
                  <p className="text-[11px] text-[#15803D]">global Tests Preserved</p>
                  <p className="mt-1 font-mono text-[18px] font-semibold text-[#15803D] tabular-nums">
                    {deletionPreview.preservedGlobalTests.length}
                  </p>
                  {deletionPreview.preservedGlobalTests.length > 0 && (
                    <p className="mt-1 truncate font-mono text-[10px] text-[#166534]">
                      {deletionPreview.preservedGlobalTests.map((t) => t.id).join(', ')}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#FECACA] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Delete Scan {effectiveScanId}
                </button>
              ) : (
                <>
                  <span className="text-[12px] font-medium text-[#B91C1C]">
                    Confirm deletion of {effectiveScanId}?
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#374151]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteScan(effectiveScanId);
                      setConfirmDeleteOpen(false);
                    }}
                    className="rounded-md bg-[#B91C1C] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#991B1B]"
                  >
                    Confirm Delete
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
