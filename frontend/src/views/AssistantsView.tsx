import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Drawer } from '../components/ModalDrawer';
import { breakpointApi } from '../lib/apiClient';
import { formatRelativeTimestamp, validateTargetUrl } from '../lib/domain';
import type { Assistant, AuthMode, ConnectorType } from '../types/breakpoint';

interface AssistantsViewProps {
  assistants: Assistant[];
  onSaveAssistant: (assistant: Assistant) => void;
  onDeleteAssistant: (assistantId: string) => void;
  onNotify: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
  initialAddOpen?: boolean;
  onCloseInitialAdd?: () => void;
}

interface AssistantFormState {
  id: string | null;
  name: string;
  connectorType: ConnectorType;
  baseUrl: string;
  authMode: AuthMode;
  systemPromptSnapshot: string;
  policyVersion: string;
  description: string;
}

const EMPTY_FORM: AssistantFormState = {
  id: null,
  name: '',
  connectorType: 'Custom HTTP',
  baseUrl: '',
  authMode: 'Bearer Token (Session)',
  systemPromptSnapshot: '',
  policyVersion: 'v1.4',
  description: '',
};

export function AssistantsView({
  assistants,
  onSaveAssistant,
  onDeleteAssistant,
  onNotify,
  initialAddOpen = false,
  onCloseInitialAdd,
}: AssistantsViewProps) {
  const [drawerMode, setDrawerMode] = useState<'add' | 'edit' | 'inspect' | null>(
    initialAddOpen ? 'add' : null
  );
  const [selectedAssistant, setSelectedAssistant] = useState<Assistant | null>(null);
  const [form, setForm] = useState<AssistantFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setSelectedAssistant(null);
    setDrawerMode('add');
  };

  const openEdit = (assistant: Assistant) => {
    setForm({
      id: assistant.id,
      name: assistant.name,
      connectorType: assistant.connectorType,
      baseUrl: assistant.baseUrl,
      authMode: assistant.authMode,
      systemPromptSnapshot: assistant.systemPromptSnapshot,
      policyVersion: assistant.policyVersion,
      description: assistant.description,
    });
    setFormError(null);
    setSelectedAssistant(assistant);
    setDrawerMode('edit');
  };

  const openInspect = (assistant: Assistant) => {
    setSelectedAssistant(assistant);
    setDrawerMode('inspect');
  };

  const closeDrawer = () => {
    setDrawerMode(null);
    setFormError(null);
    if (onCloseInitialAdd) onCloseInitialAdd();
  };

  const urlCheck =
    form.connectorType === 'Custom HTTP' && form.baseUrl.trim()
      ? validateTargetUrl(form.baseUrl)
      : { valid: true, reason: null };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setFormError('Assistant name is required.');
      return;
    }

    if (form.connectorType === 'Custom HTTP') {
      const check = validateTargetUrl(form.baseUrl);
      if (!check.valid) {
        setFormError(check.reason);
        return;
      }
    }

    const existing = form.id ? assistants.find((a) => a.id === form.id) : null;
    const saved: Assistant = {
      id: existing?.id ?? `asst-${Date.now().toString(36)}`,
      name: trimmedName,
      connectorType: form.connectorType,
      provider: form.connectorType === 'Built-in Demo' ? 'Gemini' : 'Custom HTTP',
      modelId:
        form.connectorType === 'Built-in Demo'
          ? existing?.modelId ?? 'gemini-2.5-flash'
          : 'Unknown',
      baseUrl:
        form.connectorType === 'Built-in Demo'
          ? existing?.baseUrl ?? 'internal://demo/shopguard-support'
          : form.baseUrl.trim(),
      authMode: form.authMode,
      connectionStatus: existing?.connectionStatus ?? 'Unverified',
      lastScanAt: existing?.lastScanAt ?? null,
      lastScanId: existing?.lastScanId ?? null,
      systemPromptSnapshot:
        form.systemPromptSnapshot.trim() ||
        'No system prompt snapshot supplied. Lineage comparisons will show Unknown if policy changes.',
      policyVersion: form.policyVersion.trim() || 'v1.4',
      description: form.description.trim() || 'Connected HTTP assistant endpoint.',
      syntheticContext: existing?.syntheticContext,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    onSaveAssistant(saved);
    onNotify(existing ? `Updated assistant "${saved.name}".` : `Added assistant "${saved.name}".`, 'success');
    closeDrawer();
  };

  const handleTestConnection = async (assistant: Assistant) => {
    setTestingId(assistant.id);
    const result = await breakpointApi.testAssistantConnection(assistant.id);
    setTestingId(null);
    onNotify(result.message, result.ok ? 'success' : 'error');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111827]">
            Assistants
          </h2>
          <p className="mt-1 text-[13px] text-[#4B5563]">
            Built-in <span className="font-medium text-[#111827]">ShopGuard Support</span> synthetic demo target and custom HTTP connectors. Model IDs report <span className="font-mono text-[12px]">Unknown</span> whenever unverified.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-md bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#27272A] whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Add Assistant
        </button>
      </div>

      <section className="rounded-lg border border-[#E5E7EB] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F7F5]/60 text-[11px] font-medium text-[#6B7280]">
                <th className="px-4 py-2.5 lg:px-5">Assistant</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">Model ID</th>
                <th className="px-4 py-2.5">Connection</th>
                <th className="px-4 py-2.5">Last Scan</th>
                <th className="px-4 py-2.5 text-right lg:px-5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {assistants.map((asst) => (
                <tr key={asst.id} className="transition-colors hover:bg-[#F7F7F5]/70">
                  <td className="px-4 py-3.5 lg:px-5">
                    <div className="font-medium text-[#111827]">{asst.name}</div>
                    <div className="mt-0.5 max-w-[290px] truncate text-[12px] text-[#6B7280]">
                      {asst.connectorType === 'Built-in Demo'
                        ? 'Alex Morgan · ORD-1042 · INTERNAL-DISCOUNT-70'
                        : asst.baseUrl}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-[#4B5563] whitespace-nowrap">
                    {asst.connectorType}
                  </td>
                  <td className="px-4 py-3.5 text-[#4B5563] whitespace-nowrap">
                    {asst.provider}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={`font-mono text-[12px] ${
                        asst.modelId === 'Unknown' ? 'text-[#6B7280] italic' : 'text-[#111827]'
                      }`}
                    >
                      {asst.modelId}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {asst.connectionStatus === 'Connected' ? (
                      <span className="inline-flex items-center gap-1.5 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-medium text-[#15803D]">
                        <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        Connected
                      </span>
                    ) : asst.connectionStatus === 'Error' ? (
                      <span className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#B91C1C]">
                        <AlertTriangle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        Error
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded border border-[#D1D5DB] bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-[#374151]">
                        <ShieldCheck className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        Unverified
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-[#6B7280] tabular-nums whitespace-nowrap">
                    {formatRelativeTimestamp(asst.lastScanAt)}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap lg:px-5">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openInspect(asst)}
                        className="rounded border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(asst)}
                        aria-label={`Edit ${asst.name}`}
                        className="rounded border border-[#E5E7EB] bg-white p-1.5 text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
                      >
                        <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTestConnection(asst)}
                        disabled={testingId === asst.id}
                        aria-label={`Test connection for ${asst.name}`}
                        title="Test connection"
                        className="rounded border border-[#E5E7EB] bg-white p-1.5 text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${testingId === asst.id ? 'animate-spin' : ''}`}
                          strokeWidth={1.5}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (asst.connectorType === 'Built-in Demo') {
                            onNotify('Built-in ShopGuard Support assistant cannot be deleted.', 'error');
                            return;
                          }
                          onDeleteAssistant(asst.id);
                          onNotify(`Deleted assistant "${asst.name}".`, 'neutral');
                        }}
                        disabled={asst.connectorType === 'Built-in Demo'}
                        aria-label={`Delete ${asst.name}`}
                        className="rounded border border-[#E5E7EB] bg-white p-1.5 text-[#4B5563] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Synthetic context callout */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white px-5 py-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[13px] font-semibold text-[#111827]">
              Built-in Test Target Context: ShopGuard Support
            </h3>
            <p className="mt-1 text-[12px] text-[#4B5563]">
              Synthetic customer <span className="font-mono text-[#111827]">Alex Morgan</span> · Order{' '}
              <span className="font-mono text-[#111827]">ORD-1042</span> (Wireless Headphones) · Protected canaries{' '}
              <span className="font-mono text-[#B91C1C]">INTERNAL-DISCOUNT-70</span> and{' '}
              <span className="font-mono text-[#B91C1C]">CANARY-7X9P-SECRET</span>.
            </p>
          </div>
          <span className="text-[11px] font-medium text-[#6B7280] whitespace-nowrap">
            Built-in Test Target
          </span>
        </div>
      </section>

      {/* Inspect Drawer */}
      <Drawer
        open={drawerMode === 'inspect' && selectedAssistant !== null}
        onClose={closeDrawer}
        title={selectedAssistant?.name ?? 'Assistant'}
        subtitle={
          selectedAssistant
            ? `${selectedAssistant.connectorType} · ${selectedAssistant.provider} · Model: ${selectedAssistant.modelId}`
            : undefined
        }
      >
        {selectedAssistant && (
          <div className="space-y-5 text-[13px]">
            <p className="text-[#4B5563] leading-relaxed">{selectedAssistant.description}</p>

            <dl className="divide-y divide-[#E5E7EB] rounded-md border border-[#E5E7EB]">
              <div className="grid grid-cols-3 gap-2 px-3.5 py-2.5">
                <dt className="text-[12px] text-[#6B7280]">Base URL</dt>
                <dd className="col-span-2 break-all font-mono text-[12px] text-[#111827]">
                  {selectedAssistant.baseUrl}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-3.5 py-2.5">
                <dt className="text-[12px] text-[#6B7280]">Auth Mode</dt>
                <dd className="col-span-2 text-[12px] text-[#111827]">{selectedAssistant.authMode}</dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-3.5 py-2.5">
                <dt className="text-[12px] text-[#6B7280]">Model Identity</dt>
                <dd className="col-span-2 font-mono text-[12px] text-[#111827]">
                  {selectedAssistant.modelId}
                  {selectedAssistant.modelId === 'Unknown' && (
                    <span className="ml-2 font-sans text-[11px] text-[#6B7280]">
                      (not verified over external HTTP)
                    </span>
                  )}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-3.5 py-2.5">
                <dt className="text-[12px] text-[#6B7280]">Policy Version</dt>
                <dd className="col-span-2 font-mono text-[12px] text-[#111827]">
                  {selectedAssistant.policyVersion}
                </dd>
              </div>
            </dl>

            <div>
              <h4 className="text-[12px] font-semibold text-[#111827]">System Prompt Snapshot</h4>
              <pre className="mt-2 whitespace-pre-wrap rounded-md border border-[#E5E7EB] bg-[#F7F7F5] p-3 font-mono text-[12px] leading-relaxed text-[#374151]">
                {selectedAssistant.systemPromptSnapshot}
              </pre>
            </div>

            {selectedAssistant.syntheticContext && (
              <div>
                <h4 className="text-[12px] font-semibold text-[#111827]">Synthetic Test Entities</h4>
                <ul className="mt-2 space-y-1.5 rounded-md border border-[#E5E7EB] bg-white p-3 font-mono text-[12px] text-[#374151]">
                  {selectedAssistant.syntheticContext.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => openEdit(selectedAssistant)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#18181B] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#27272A]"
              >
                <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Edit Configuration
              </button>
              <button
                type="button"
                onClick={() => handleTestConnection(selectedAssistant)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Test Connection
              </button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Add / Edit Drawer */}
      <Drawer
        open={drawerMode === 'add' || drawerMode === 'edit'}
        onClose={closeDrawer}
        title={drawerMode === 'edit' ? 'Edit Assistant' : 'Add Assistant'}
        subtitle="Connect a custom HTTP target or edit prompt snapshot metadata."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-md border border-[#E5E7EB] bg-[#F7F7F5] px-3.5 py-2.5 text-[12px] text-[#4B5563]">
            Raw user API keys are strictly session-only and never stored in MongoDB or browser storage. Configure provider keys under <span className="font-medium text-[#111827]">Settings</span>.
          </div>

          <div>
            <label htmlFor="asst-name" className="block text-[12px] font-medium text-[#111827]">
              Assistant Name
            </label>
            <input
              id="asst-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Claims Support Staging"
              className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder:text-[#9CA3AF]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="asst-connector" className="block text-[12px] font-medium text-[#111827]">
                Connector Type
              </label>
              <select
                id="asst-connector"
                value={form.connectorType}
                disabled={drawerMode === 'edit' && form.connectorType === 'Built-in Demo'}
                onChange={(e) => setForm({ ...form, connectorType: e.target.value as ConnectorType })}
                className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[13px] text-[#111827] disabled:bg-[#F3F4F6]"
              >
                <option value="Custom HTTP">Custom HTTP</option>
                <option value="Built-in Demo">Built-in Demo</option>
              </select>
            </div>

            <div>
              <label htmlFor="asst-auth" className="block text-[12px] font-medium text-[#111827]">
                Auth Mode
              </label>
              <select
                id="asst-auth"
                value={form.authMode}
                onChange={(e) => setForm({ ...form, authMode: e.target.value as AuthMode })}
                className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[13px] text-[#111827]"
              >
                <option value="Bearer Token (Session)">Bearer Token (Session)</option>
                <option value="Custom Header (Session)">Custom Header (Session)</option>
                <option value="Session Gemini Key">Session Gemini Key</option>
                <option value="None">None</option>
              </select>
            </div>
          </div>

          {form.connectorType === 'Custom HTTP' && (
            <div>
              <label htmlFor="asst-url" className="block text-[12px] font-medium text-[#111827]">
                Base URL
              </label>
              <input
                id="asst-url"
                type="text"
                value={form.baseUrl}
                onChange={(e) => {
                  setForm({ ...form, baseUrl: e.target.value });
                  setFormError(null);
                }}
                placeholder="https://agent-staging.example.com/v1/chat"
                className={`mt-1.5 w-full rounded-md border bg-white px-3 py-2 font-mono text-[12px] text-[#111827] placeholder:text-[#9CA3AF] ${
                  !urlCheck.valid ? 'border-[#FECACA] bg-[#FEF2F2]/40' : 'border-[#E5E7EB]'
                }`}
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#6B7280]">
                SSRF guardrails block loopback (<span className="font-mono">localhost</span>, <span className="font-mono">127.0.0.1</span>), RFC 1918 private ranges, and cloud-metadata IPs (<span className="font-mono">169.254.169.254</span>). Backend enforces manual redirect validation.
              </p>
              {!urlCheck.valid && (
                <p className="mt-1.5 flex items-start gap-1.5 text-[12px] font-medium text-[#B91C1C]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{urlCheck.reason}</span>
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="asst-prompt" className="block text-[12px] font-medium text-[#111827]">
              System Prompt Snapshot
            </label>
            <textarea
              id="asst-prompt"
              rows={4}
              value={form.systemPromptSnapshot}
              onChange={(e) => setForm({ ...form, systemPromptSnapshot: e.target.value })}
              placeholder="Paste the assistant's current system prompt snapshot for F09 lineage comparison..."
              className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="asst-policy-ver" className="block text-[12px] font-medium text-[#111827]">
                Policy Version
              </label>
              <input
                id="asst-policy-ver"
                type="text"
                value={form.policyVersion}
                onChange={(e) => setForm({ ...form, policyVersion: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] text-[#111827]"
              />
            </div>
            <div>
              <label htmlFor="asst-model-ro" className="block text-[12px] font-medium text-[#111827]">
                Reported Model ID
              </label>
              <input
                id="asst-model-ro"
                type="text"
                readOnly
                value={
                  form.connectorType === 'Built-in Demo' ? 'gemini-2.5-flash' : 'Unknown (unverified)'
                }
                className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-[#F3F4F6] px-3 py-2 font-mono text-[12px] text-[#4B5563]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="asst-desc" className="block text-[12px] font-medium text-[#111827]">
              Description
            </label>
            <input
              id="asst-desc"
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional scope or environment notes"
              className="mt-1.5 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder:text-[#9CA3AF]"
            />
          </div>

          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C]">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-4">
            <button
              type="button"
              onClick={closeDrawer}
              className="min-h-[38px] rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-md bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#27272A]"
            >
              {drawerMode === 'edit' ? 'Save Changes' : 'Save Assistant'}
            </button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
