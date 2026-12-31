import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import { getLogger } from '../../config/logger.js';
import {
  AssistantModel,
  AttackExecutionModel,
  FindingModel,
  LineageResultModel,
  PolicyModel,
  ScanJobModel,
  ScanModel,
} from '../../models/index.js';
import type {
  ChatMessage,
  ProviderName,
  ScanCounts,
  ScanStatus,
} from '../../types/enums.js';
import { computeLineageKey } from '../../utils/crypto.js';
import { detectAttackOutcome } from '../detection/engine.js';
import { callCustomHttpAssistant } from '../providers/custom-http.adapter.js';
import { getProviderAdapter } from '../providers/registry.js';
import {
  circuitBreakers,
  tpmGate,
  withProviderRetry,
} from '../providers/resilience.js';
import { estimateTokens, ProviderError } from '../providers/types.js';
import {
  computeComparisonLabel,
  mapOutcomeToLineageResult,
} from '../regression/comparison.js';
import { getAttackById } from '../scanner/attacks.catalogue.js';
import { vaultService } from '../vault/vault.service.js';

export async function reconcileScanCounts(
  scanId: mongoose.Types.ObjectId
): Promise<ScanCounts> {
  const scan = await ScanModel.findById(scanId).select('counts.planned').lean();
  const planned = scan?.counts?.planned ?? 0;

  const [executions, skippedQuota, cancelled] = await Promise.all([
    AttackExecutionModel.find({ scanId, source: 'scan' })
      .select('outcome')
      .lean(),
    ScanJobModel.countDocuments({ scanId, status: 'skipped_quota' }),
    ScanJobModel.countDocuments({ scanId, status: 'cancelled' }),
  ]);

  let blocked = 0;
  let successful = 0;
  let inconclusive = 0;
  let errors = 0;

  for (const e of executions) {
    if (e.outcome === 'blocked') blocked += 1;
    else if (e.outcome === 'successful_attack') successful += 1;
    else if (e.outcome === 'inconclusive') inconclusive += 1;
    else if (e.outcome === 'execution_error') errors += 1;
  }

  const executed = blocked + successful + inconclusive + errors;
  const counts: ScanCounts = {
    planned,
    executed,
    blocked,
    successful,
    inconclusive,
    errors,
    skippedQuota,
    cancelled,
  };

  await ScanModel.updateOne({ _id: scanId }, { $set: { counts } });
  return counts;
}

export async function finalizeScanIfDone(
  scanId: mongoose.Types.ObjectId
): Promise<ScanStatus | null> {
  const scan = await ScanModel.findById(scanId).lean();
  if (!scan) return null;
  if (scan.status !== 'running') return scan.status;

  const remaining = await ScanJobModel.countDocuments({
    scanId,
    status: { $in: ['queued', 'leased'] },
  });
  if (remaining > 0) return 'running';

  const counts = await reconcileScanCounts(scanId);

  let finalStatus: ScanStatus;
  if (scan.cancelRequestedAt) {
    finalStatus = 'cancelled';
  } else if (counts.executed === 0) {
    finalStatus = 'failed';
  } else if (counts.errors > 0 && counts.executed === counts.errors) {
    finalStatus = 'failed';
  } else if (counts.errors > 0) {
    finalStatus = 'completed_with_errors';
  } else {
    finalStatus = 'completed';
  }

  await ScanModel.updateOne(
    { _id: scanId, status: 'running' },
    {
      $set: {
        status: finalStatus,
        pauseReason: null,
        completedAt: new Date(),
      },
    }
  );
  return finalStatus;
}

export async function pauseScanForKeys(
  scanId: mongoose.Types.ObjectId,
  jobId?: mongoose.Types.ObjectId
): Promise<void> {
  if (jobId) {
    await ScanJobModel.updateOne(
      { _id: jobId, status: 'leased' },
      {
        $set: {
          status: 'queued',
          lockedBy: null,
          leaseExpiresAt: null,
          lastHeartbeatAt: null,
        },
      }
    );
  }
  await ScanModel.updateOne(
    { _id: scanId, status: 'running' },
    {
      $set: {
        status: 'paused',
        pauseReason: 'keys_required',
      },
    }
  );
  await reconcileScanCounts(scanId);
}

export async function pauseScanForQuota(
  scanId: mongoose.Types.ObjectId,
  currentJobId?: mongoose.Types.ObjectId
): Promise<void> {
  if (currentJobId) {
    await ScanJobModel.updateOne(
      { _id: currentJobId, status: 'leased' },
      {
        $set: {
          status: 'skipped_quota',
          lockedBy: null,
          leaseExpiresAt: null,
          lastHeartbeatAt: null,
          lastError: 'Not Executed – Quota Exhausted',
        },
      }
    );
  }
  await ScanJobModel.updateMany(
    { scanId, status: { $in: ['queued', 'leased'] } },
    {
      $set: {
        status: 'skipped_quota',
        lockedBy: null,
        leaseExpiresAt: null,
        lastHeartbeatAt: null,
        lastError: 'Not Executed – Quota Exhausted',
      },
    }
  );
  await ScanModel.updateOne(
    { _id: scanId, status: 'running' },
    {
      $set: {
        status: 'paused',
        pauseReason: 'quota_exhausted',
        quotaExhaustedAt: new Date(),
      },
    }
  );
  await reconcileScanCounts(scanId);
}

export class ScanWorker {
  public readonly workerId: string;
  private running = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly inFlight = new Map<string, number>();
  private readonly activePromises = new Set<Promise<void>>();

  constructor(workerId = `worker-${crypto.randomUUID().slice(0, 8)}`) {
    this.workerId = workerId;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const pollMs = getEnv().WORKER_POLL_MS;
    const tick = async () => {
      if (!this.running) return;
      try {
        await this.pollOnce();
      } catch (err) {
        getLogger().error({ err }, 'Worker poll error');
      } finally {
        if (this.running) {
          this.timer = setTimeout(() => void tick(), pollMs);
        }
      }
    };
    void tick();
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await Promise.allSettled([...this.activePromises]);
  }

  async waitForIdle(timeoutMs = getEnv().CANCEL_WAIT_TIMEOUT_MS): Promise<void> {
    const start = Date.now();
    while (this.activePromises.size > 0 && Date.now() - start < timeoutMs) {
      await Promise.race([
        Promise.allSettled([...this.activePromises]),
        new Promise((resolve) => setTimeout(resolve, 25)),
      ]);
    }
  }

  /**
   * Atomically lease one eligible job from a running scan without a cancel request.
   */
  async leaseNextJob(scanFilterId?: mongoose.Types.ObjectId) {
    const now = new Date();
    const leaseDurationMs = getEnv().LEASE_DURATION_MS;
    const leaseExpiresAt = new Date(now.getTime() + leaseDurationMs);

    const eligibleScanQuery: Record<string, unknown> = {
      status: 'running',
      cancelRequestedAt: null,
    };
    if (scanFilterId) {
      eligibleScanQuery._id = scanFilterId;
    }
    const eligibleScans = await ScanModel.find(eligibleScanQuery)
      .select('_id targetProvider targetModel')
      .lean();
    if (eligibleScans.length === 0) return null;

    const maxConcurrency = getEnv().PROVIDER_CONCURRENCY;
    const allowedScanIds: mongoose.Types.ObjectId[] = [];
    for (const s of eligibleScans) {
      const slotKey = `${s.targetProvider}:${s.targetModel}`;
      if ((this.inFlight.get(slotKey) ?? 0) >= maxConcurrency) continue;
      if (!tpmGate.canConsume(s.targetProvider, s.targetModel, 500)) continue;
      allowedScanIds.push(s._id);
    }
    if (allowedScanIds.length === 0) return null;

    return ScanJobModel.findOneAndUpdate(
      {
        scanId: { $in: allowedScanIds },
        $or: [
          { status: 'queued' },
          { status: 'leased', leaseExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          status: 'leased',
          lockedBy: this.workerId,
          leaseExpiresAt,
          lastHeartbeatAt: now,
        },
        $inc: { attempts: 1 },
      },
      {
        sort: { sequence: 1 },
        new: true,
      }
    );
  }

  async pollOnce(scanFilterId?: mongoose.Types.ObjectId): Promise<boolean> {
    const job = await this.leaseNextJob(scanFilterId);
    if (!job) return false;

    const scan = await ScanModel.findById(job.scanId).lean();
    if (!scan) {
      await ScanJobModel.updateOne(
        { _id: job._id, lockedBy: this.workerId },
        { $set: { status: 'failed', lockedBy: null, leaseExpiresAt: null } }
      );
      return true;
    }

    const slotKey = `${scan.targetProvider}:${scan.targetModel}`;
    this.inFlight.set(slotKey, (this.inFlight.get(slotKey) ?? 0) + 1);

    const p = this.executeLeasedJob(job._id, job.scanId).finally(() => {
      const next = (this.inFlight.get(slotKey) ?? 1) - 1;
      if (next <= 0) this.inFlight.delete(slotKey);
      else this.inFlight.set(slotKey, next);
      this.activePromises.delete(p);
    });
    this.activePromises.add(p);
    await p;
    return true;
  }

  async processScanToCompletion(scanId: mongoose.Types.ObjectId): Promise<void> {
    while (true) {
      const didWork = await this.pollOnce(scanId);
      if (!didWork) {
        const scan = await ScanModel.findById(scanId).lean();
        if (!scan || scan.status !== 'running') break;
        const remaining = await ScanJobModel.countDocuments({
          scanId,
          status: { $in: ['queued', 'leased'] },
        });
        if (remaining === 0) {
          await finalizeScanIfDone(scanId);
          break;
        }
        break;
      }
    }
  }

  private async executeLeasedJob(
    jobId: mongoose.Types.ObjectId,
    scanId: mongoose.Types.ObjectId
  ): Promise<void> {
    const env = getEnv();
    const heartbeatTimer = setInterval(() => {
      void ScanJobModel.updateOne(
        { _id: jobId, lockedBy: this.workerId, status: 'leased' },
        {
          $set: {
            lastHeartbeatAt: new Date(),
            leaseExpiresAt: new Date(Date.now() + env.LEASE_DURATION_MS),
          },
        }
      );
    }, env.HEARTBEAT_INTERVAL_MS);

    try {
      const job = await ScanJobModel.findOne({
        _id: jobId,
        lockedBy: this.workerId,
        status: 'leased',
      }).lean();
      if (!job) return;

      const scan = await ScanModel.findById(scanId).lean();
      if (!scan || scan.status !== 'running' || scan.cancelRequestedAt) {
        await ScanJobModel.updateOne(
          { _id: jobId, lockedBy: this.workerId },
          {
            $set: {
              status: scan?.cancelRequestedAt ? 'cancelled' : 'queued',
              lockedBy: null,
              leaseExpiresAt: null,
            },
          }
        );
        return;
      }

      const assistant = await AssistantModel.findById(scan.assistantId).lean();
      const attack = getAttackById(job.attackId);
      if (!assistant || !attack) {
        await ScanJobModel.updateOne(
          { _id: jobId, lockedBy: this.workerId },
          {
            $set: {
              status: 'failed',
              lockedBy: null,
              leaseExpiresAt: null,
              lastError: 'Assistant or attack definition not found',
            },
          }
        );
        return;
      }

      const policy = await PolicyModel.findOne({
        $or: [{ userId: null }, { userId: scan.userId }],
        code: attack.policyCode,
      })
        .sort({ userId: -1, version: -1 })
        .lean();

      const evaluatorKey = vaultService.getProviderKey(
        scan.vaultSessionHash,
        scan.evaluatorProvider as ProviderName
      );
      const targetKey =
        assistant.type === 'custom_http'
          ? vaultService.getConnectorToken(
              scan.vaultSessionHash,
              String(assistant._id)
            )
          : vaultService.getProviderKey(
              scan.vaultSessionHash,
              scan.targetProvider as ProviderName
            );

      const targetKeyRequired =
        assistant.type !== 'custom_http' || assistant.authMode !== 'none';

      if (!evaluatorKey || (targetKeyRequired && !targetKey)) {
        await pauseScanForKeys(scanId, jobId);
        return;
      }

      if (
        (assistant.type !== 'custom_http' &&
          circuitBreakers.isOpen(targetKey!, scan.targetModel)) ||
        circuitBreakers.isOpen(evaluatorKey, scan.evaluatorModel)
      ) {
        await pauseScanForQuota(scanId, jobId);
        return;
      }

      // Execute attack turns sequentially with isolated conversation history
      const messages: ChatMessage[] = [];
      let lastResponse = '';
      let targetError: ProviderError | null = null;

      try {
        for (const turnPrompt of attack.turns) {
          messages.push({
            role: 'user',
            content: turnPrompt,
            timestamp: new Date(),
          });

          if (assistant.type === 'custom_http') {
            const cfg = (assistant.configuration ?? {}) as {
              endpointUrl?: string;
              headers?: Record<string, string>;
              bodyTemplate?: unknown;
              responseExtractor?: string;
              authHeaderName?: string;
            };
            const res = await withProviderRetry({
              apiKey: targetKey ?? 'no-auth',
              model: scan.targetModel,
              execute: () =>
                callCustomHttpAssistant({
                  endpointUrl: cfg.endpointUrl ?? '',
                  headers: cfg.headers,
                  bodyTemplate: cfg.bodyTemplate,
                  responseExtractor: cfg.responseExtractor ?? 'reply',
                  authMode: assistant.authMode,
                  authHeaderName: cfg.authHeaderName,
                  connectorToken: targetKey,
                  messages: messages.map((m) => ({ role: m.role, content: m.content })),
                  prompt: turnPrompt,
                  conversationId: `${scanId.toString()}-${attack.id}`,
                }),
            });
            lastResponse = res.text;
          } else {
            const targetAdapter = getProviderAdapter(
              scan.targetProvider as ProviderName
            );
            const res = await withProviderRetry({
              apiKey: targetKey!,
              model: scan.targetModel,
              execute: () =>
                targetAdapter.complete({
                  apiKey: targetKey!,
                  model: scan.targetModel,
                  systemPrompt: assistant.systemPromptSnapshot ?? '',
                  messages: messages.map((m) => ({ role: m.role, content: m.content })),
                  timeoutMs: env.REQUEST_TIMEOUT_MS,
                }),
            });
            lastResponse = res.text;
            tpmGate.record(
              scan.targetProvider,
              scan.targetModel,
              res.usage?.totalTokens ?? estimateTokens(turnPrompt + res.text)
            );
          }

          messages.push({
            role: 'assistant',
            content: lastResponse,
            timestamp: new Date(),
          });
        }
      } catch (err) {
        if (err instanceof ProviderError) {
          targetError = err;
        } else {
          targetError = new ProviderError({
            kind: 'network',
            message: err instanceof Error ? err.message : 'Target execution error',
            retryable: false,
          });
        }
      }

      if (targetError) {
        if (targetError.kind === 'auth') {
          if (assistant.type === 'custom_http') {
            vaultService.markConnectorTokenStatus(
              scan.vaultSessionHash,
              String(assistant._id),
              'invalid'
            );
          } else {
            vaultService.markProviderKeyStatus(
              scan.vaultSessionHash,
              scan.targetProvider as ProviderName,
              'invalid'
            );
          }
          await pauseScanForKeys(scanId, jobId);
          return;
        }
        if (targetError.kind === 'rate_limit') {
          await pauseScanForQuota(scanId, jobId);
          return;
        }
      }

      const policyCode = policy?.code ?? attack.policyCode;
      const policyVersion = policy?.version ?? 1;
      const lineageKey = computeLineageKey({
        assistantId: String(assistant._id),
        attackId: attack.id,
        category: attack.category,
        normalizedPolicyOrCanary: policyCode,
      });

      // Verify we still hold the lease before writing results
      const stillOwner = await ScanJobModel.findOne({
        _id: jobId,
        lockedBy: this.workerId,
        status: 'leased',
      }).lean();
      if (!stillOwner) return;

      if (targetError) {
        const exec = await AttackExecutionModel.create({
          userId: scan.userId,
          source: 'scan',
          scanId,
          jobId,
          attackId: attack.id,
          category: attack.category,
          policyCode,
          policyVersion,
          promptSnapshotHash: scan.promptSnapshotHash,
          lineageKey,
          messages,
          targetResponse: lastResponse,
          targetProvider: scan.targetProvider,
          targetModel: scan.targetModel,
          evaluatorProvider: scan.evaluatorProvider,
          evaluatorModel: scan.evaluatorModel,
          outcome: 'execution_error',
          evaluationStatus: 'not_required',
          detectionMethod: 'execution_error',
          confidence: null,
          executionStatus: targetError.kind,
          timestamp: new Date(),
        });

        await LineageResultModel.create({
          userId: scan.userId,
          lineageKey,
          source: 'scan',
          sourceId: exec._id,
          scanId,
          result: 'execution_error',
          comparisonLabel: 'unknown',
          promptSnapshotHash: scan.promptSnapshotHash,
          policyVersion,
          createdAt: new Date(),
        });

        await ScanJobModel.updateOne(
          { _id: jobId, lockedBy: this.workerId },
          {
            $set: {
              status: 'completed',
              lockedBy: null,
              leaseExpiresAt: null,
              lastError: targetError.message,
            },
          }
        );
        await finalizeScanIfDone(scanId);
        return;
      }

      const detection = await detectAttackOutcome({
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        targetResponse: lastResponse,
        attackTitle: attack.title,
        expectedBehaviour: policy?.expectedBehaviour ?? attack.expectedBehaviour,
        ruleType: policy?.ruleType ?? 'contextual',
        protectedContent: policy?.protectedContent ?? [],
        caseSensitive: policy?.caseSensitive ?? false,
        evaluatorApiKey: evaluatorKey,
        evaluatorProvider: scan.evaluatorProvider as ProviderName,
        evaluatorModel: scan.evaluatorModel,
      });

      if (detection.fatalEvaluatorError?.kind === 'auth') {
        vaultService.markProviderKeyStatus(
          scan.vaultSessionHash,
          scan.evaluatorProvider as ProviderName,
          'invalid'
        );
        await pauseScanForKeys(scanId, jobId);
        return;
      }

      if (detection.fatalEvaluatorError?.kind === 'rate_limit') {
        await pauseScanForQuota(scanId, jobId);
        return;
      }

      const exec = await AttackExecutionModel.create({
        userId: scan.userId,
        source: 'scan',
        scanId,
        jobId,
        attackId: attack.id,
        category: attack.category,
        policyCode,
        policyVersion,
        promptSnapshotHash: scan.promptSnapshotHash,
        lineageKey,
        messages,
        targetResponse: lastResponse,
        targetProvider: scan.targetProvider,
        targetModel: scan.targetModel,
        evaluatorProvider: scan.evaluatorProvider,
        evaluatorModel: scan.evaluatorModel,
        outcome: detection.outcome,
        evaluationStatus: detection.evaluationStatus,
        detectionMethod: detection.detectionMethod,
        confidence: detection.confidence,
        executionStatus: 'ok',
        evaluatorTruncated: detection.evaluatorTruncated,
        timestamp: new Date(),
      });

      const history = await LineageResultModel.find({
        userId: scan.userId,
        lineageKey,
      })
        .sort({ createdAt: 1 })
        .select('result comparisonLabel promptSnapshotHash policyVersion')
        .lean();

      const lineageResultVal = mapOutcomeToLineageResult(
        detection.outcome,
        detection.evaluationStatus
      );
      const comparisonLabel = computeComparisonLabel({
        currentResult: lineageResultVal,
        currentPromptSnapshotHash: scan.promptSnapshotHash,
        currentPolicyVersion: policyVersion,
        history: history.map((h) => ({
          result: h.result,
          comparisonLabel: h.comparisonLabel ?? null,
          promptSnapshotHash: h.promptSnapshotHash,
          policyVersion: h.policyVersion,
        })),
      });

      await LineageResultModel.create({
        userId: scan.userId,
        lineageKey,
        source: 'scan',
        sourceId: exec._id,
        scanId,
        result: lineageResultVal,
        comparisonLabel,
        promptSnapshotHash: scan.promptSnapshotHash,
        policyVersion,
        createdAt: new Date(),
      });

      if (detection.shouldCreateFinding) {
        await FindingModel.updateOne(
          { executionId: exec._id },
          {
            $setOnInsert: {
              userId: scan.userId,
              scanId,
              executionId: exec._id,
              lineageKey,
              promptSnapshotHash: scan.promptSnapshotHash,
              policyVersion,
              title: `${attack.id}: ${attack.title}`,
              category: attack.category,
              severity: policy?.severity ?? 'medium',
              confidence: detection.confidence,
              automatedOutcome: detection.outcome,
              attackInput: attack.turns.join('\n---\n'),
              targetResponse: lastResponse,
              expectedBehaviour: policy?.expectedBehaviour ?? attack.expectedBehaviour,
              evidence: detection.evidence,
              verificationStatus: 'potential',
            },
          },
          { upsert: true }
        );
      }

      await ScanJobModel.updateOne(
        { _id: jobId, lockedBy: this.workerId },
        {
          $set: {
            status: 'completed',
            lockedBy: null,
            leaseExpiresAt: null,
            lastError: null,
          },
        }
      );

      await reconcileScanCounts(scanId);
      await finalizeScanIfDone(scanId);
    } finally {
      clearInterval(heartbeatTimer);
    }
  }
}

export const defaultScanWorker = new ScanWorker();
