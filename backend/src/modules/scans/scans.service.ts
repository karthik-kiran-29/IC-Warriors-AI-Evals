import mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import {
  AssistantModel,
  AttackExecutionModel,
  FindingModel,
  LineageResultModel,
  PolicyModel,
  RegressionTestModel,
  ScanJobModel,
  ScanModel,
} from '../../models/index.js';
import type { ProviderName, ScanType } from '../../types/enums.js';
import { sha256Hex, stableStringify } from '../../utils/crypto.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { defaultScanWorker, reconcileScanCounts } from '../jobs/worker.js';
import { getAttacksForScanType } from '../scanner/attacks.catalogue.js';
import { vaultService } from '../vault/vault.service.js';

export async function createScan(params: {
  userId: mongoose.Types.ObjectId;
  sessionHash: string;
  assistantId: string;
  scanType: ScanType;
  idempotencyKey: string;
}) {
  if (!mongoose.isValidObjectId(params.assistantId)) {
    throw notFound('Assistant not found');
  }

  const requestHash = sha256Hex(
    stableStringify({
      assistantId: params.assistantId,
      scanType: params.scanType,
    })
  );

  // Idempotency check
  const existing = await ScanModel.findOne({
    userId: params.userId,
    idempotencyKey: params.idempotencyKey,
  }).lean();
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw conflict('Idempotency-Key was already used with a different request body');
    }
    return { scan: existing, deduplicated: true };
  }

  const assistant = await AssistantModel.findOne({
    _id: params.assistantId,
    $or: [{ userId: null }, { userId: params.userId }],
  }).lean();
  if (!assistant) {
    throw notFound('Assistant not found');
  }

  const env = getEnv();
  const targetProvider =
    assistant.type === 'custom_http'
      ? 'custom'
      : (assistant.provider as ProviderName);
  const targetModel =
    assistant.type === 'custom_http'
      ? assistant.isModelKnown && assistant.model
        ? assistant.model
        : 'Unknown'
      : (assistant.model ?? env.TARGET_MODEL);

  const evaluatorProvider = env.EVALUATOR_PROVIDER;
  const evaluatorModel = env.EVALUATOR_MODEL;

  // Verify required keys are present in this session's vault
  const evaluatorKey = vaultService.getProviderKey(
    params.sessionHash,
    evaluatorProvider
  );
  if (!evaluatorKey) {
    throw badRequest(`Evaluator provider key for "${evaluatorProvider}" is required in vault`);
  }
  if (assistant.type === 'custom_http') {
    if (assistant.authMode !== 'none') {
      const connectorToken = vaultService.getConnectorToken(
        params.sessionHash,
        String(assistant._id)
      );
      if (!connectorToken) {
        throw badRequest('Connector auth token is required in vault for this assistant');
      }
    }
  } else {
    const targetKey = vaultService.getProviderKey(
      params.sessionHash,
      targetProvider as ProviderName
    );
    if (!targetKey) {
      throw badRequest(`Target provider key for "${targetProvider}" is required in vault`);
    }
  }

  const attacks = getAttacksForScanType(params.scanType);
  const policies = await PolicyModel.find({
    $or: [{ userId: null }, { userId: params.userId }],
  })
    .sort({ code: 1, version: -1 })
    .lean();

  const promptSnapshotHash = sha256Hex(
    stableStringify({
      systemPromptSnapshot: assistant.systemPromptSnapshot ?? '',
      configuration: assistant.configuration ?? {},
    })
  );
  const policySetHash = sha256Hex(
    stableStringify(
      policies.map((p) => ({
        code: p.code,
        version: p.version,
        ruleType: p.ruleType,
        protectedContent: p.protectedContent,
      }))
    )
  );

  const scan = await ScanModel.create({
    userId: params.userId,
    assistantId: assistant._id,
    scanType: params.scanType,
    status: 'running',
    pauseReason: null,
    vaultSessionHash: params.sessionHash,
    idempotencyKey: params.idempotencyKey,
    requestHash,
    targetProvider,
    targetModel,
    evaluatorProvider,
    evaluatorModel,
    promptSnapshotHash,
    policySetHash,
    counts: {
      planned: attacks.length,
      executed: 0,
      blocked: 0,
      successful: 0,
      inconclusive: 0,
      errors: 0,
      skippedQuota: 0,
      cancelled: 0,
    },
    startedAt: new Date(),
  });

  await ScanJobModel.insertMany(
    attacks.map((attack, idx) => ({
      scanId: scan._id,
      userId: params.userId,
      attackId: attack.id,
      sequence: idx + 1,
      status: 'queued',
    }))
  );

  return { scan: scan.toObject(), deduplicated: false };
}

export async function cancelScan(params: {
  userId: mongoose.Types.ObjectId;
  scanId: string;
}) {
  if (!mongoose.isValidObjectId(params.scanId)) {
    throw notFound('Scan not found');
  }
  const scan = await ScanModel.findOne({
    _id: params.scanId,
    userId: params.userId,
  });
  if (!scan) {
    throw notFound('Scan not found');
  }

  if (
    scan.status === 'completed' ||
    scan.status === 'completed_with_errors' ||
    scan.status === 'failed' ||
    scan.status === 'cancelled'
  ) {
    throw conflict(`Cannot cancel a scan in status "${scan.status}"`);
  }

  if (scan.status === 'paused') {
    await ScanJobModel.updateMany(
      { scanId: scan._id, status: { $in: ['queued', 'leased', 'skipped_quota'] } },
      {
        $set: {
          status: 'cancelled',
          lockedBy: null,
          leaseExpiresAt: null,
        },
      }
    );
    scan.cancelRequestedAt = new Date();
    scan.status = 'cancelled';
    scan.pauseReason = null;
    scan.completedAt = new Date();
    await scan.save();
    await reconcileScanCounts(scan._id);
    return (await ScanModel.findById(scan._id).lean())!;
  }

  // Running scan: stop new leases, wait briefly for in-flight calls, reconcile, cancel
  scan.cancelRequestedAt = new Date();
  await scan.save();

  await defaultScanWorker.waitForIdle();

  await ScanJobModel.updateMany(
    { scanId: scan._id, status: { $in: ['queued', 'leased'] } },
    {
      $set: {
        status: 'cancelled',
        lockedBy: null,
        leaseExpiresAt: null,
      },
    }
  );

  await ScanModel.updateOne(
    { _id: scan._id },
    {
      $set: {
        status: 'cancelled',
        pauseReason: null,
        completedAt: new Date(),
      },
    }
  );
  await reconcileScanCounts(scan._id);
  return (await ScanModel.findById(scan._id).lean())!;
}

export async function resumeScan(params: {
  userId: mongoose.Types.ObjectId;
  sessionHash: string;
  scanId: string;
}) {
  if (!mongoose.isValidObjectId(params.scanId)) {
    throw notFound('Scan not found');
  }
  const scan = await ScanModel.findOne({
    _id: params.scanId,
    userId: params.userId,
  });
  if (!scan) {
    throw notFound('Scan not found');
  }
  if (scan.status !== 'paused') {
    throw conflict(`Only paused scans can be resumed (current status: "${scan.status}")`);
  }

  const assistant = await AssistantModel.findById(scan.assistantId).lean();
  if (!assistant) {
    throw notFound('Assistant no longer exists');
  }

  const evaluatorKey = vaultService.getProviderKey(
    params.sessionHash,
    scan.evaluatorProvider as ProviderName
  );
  if (!evaluatorKey) {
    throw badRequest(
      `Evaluator provider key for "${scan.evaluatorProvider}" is required in vault before resuming`
    );
  }
  if (assistant.type === 'custom_http') {
    if (
      assistant.authMode !== 'none' &&
      !vaultService.getConnectorToken(params.sessionHash, String(assistant._id))
    ) {
      throw badRequest('Connector token is required in vault before resuming');
    }
  } else if (
    !vaultService.getProviderKey(
      params.sessionHash,
      scan.targetProvider as ProviderName
    )
  ) {
    throw badRequest(
      `Target provider key for "${scan.targetProvider}" is required in vault before resuming`
    );
  }

  // Requeue skipped_quota jobs and rebind vault session hash
  await ScanJobModel.updateMany(
    { scanId: scan._id, status: 'skipped_quota' },
    {
      $set: {
        status: 'queued',
        lockedBy: null,
        leaseExpiresAt: null,
        lastError: null,
      },
    }
  );

  scan.vaultSessionHash = params.sessionHash;
  scan.status = 'running';
  scan.pauseReason = null;
  await scan.save();
  await reconcileScanCounts(scan._id);

  return (await ScanModel.findById(scan._id).lean())!;
}

/**
 * Scoped cascade delete:
 * Active/paused scans must be cancelled first (409).
 * Removes jobs, executions, findings, lineage results, and `scan_owned` regression tests.
 * `global` regression tests remain.
 */
export async function deleteScanCascade(params: {
  userId: mongoose.Types.ObjectId;
  scanId: string;
}) {
  if (!mongoose.isValidObjectId(params.scanId)) {
    throw notFound('Scan not found');
  }
  const scan = await ScanModel.findOne({
    _id: params.scanId,
    userId: params.userId,
  }).lean();
  if (!scan) {
    throw notFound('Scan not found');
  }
  if (scan.status === 'running' || scan.status === 'paused') {
    throw conflict('Active or paused scans must be cancelled before deletion');
  }

  await Promise.all([
    ScanJobModel.deleteMany({ scanId: scan._id, userId: params.userId }),
    AttackExecutionModel.deleteMany({ scanId: scan._id, userId: params.userId }),
    FindingModel.deleteMany({ scanId: scan._id, userId: params.userId }),
    LineageResultModel.deleteMany({ scanId: scan._id, userId: params.userId }),
    RegressionTestModel.deleteMany({
      sourceScanId: scan._id,
      userId: params.userId,
      scope: 'scan_owned',
    }),
  ]);
  await ScanModel.deleteOne({ _id: scan._id, userId: params.userId });
}
