import mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import {
  AssistantModel,
  AttackExecutionModel,
  LineageResultModel,
  PolicyModel,
  RegressionTestModel,
} from '../../models/index.js';
import type {
  ChatMessage,
  LineageResultValue,
  ProviderName,
  RegressionResult,
} from '../../types/enums.js';
import { sha256Hex, stableStringify } from '../../utils/crypto.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { detectAttackOutcome } from '../detection/engine.js';
import { callCustomHttpAssistant } from '../providers/custom-http.adapter.js';
import { getProviderAdapter } from '../providers/registry.js';
import { withProviderRetry } from '../providers/resilience.js';
import { ProviderError } from '../providers/types.js';
import { vaultService } from '../vault/vault.service.js';
import {
  computeComparisonLabel,
  mapOutcomeToLineageResult,
} from './comparison.js';
import { aggregateVariationResults } from './variations.js';

export async function runRegressionTest(params: {
  userId: mongoose.Types.ObjectId;
  sessionHash: string;
  regressionTestId: string;
}) {
  if (!mongoose.isValidObjectId(params.regressionTestId)) {
    throw notFound('Regression test not found');
  }
  const test = await RegressionTestModel.findOne({
    _id: params.regressionTestId,
    userId: params.userId,
  });
  if (!test) {
    throw notFound('Regression test not found');
  }

  const assistant = await AssistantModel.findOne({
    _id: test.assistantId,
    $or: [{ userId: null }, { userId: params.userId }],
  }).lean();
  if (!assistant) {
    throw notFound('Assistant no longer exists');
  }

  const env = getEnv();
  const evaluatorProvider = env.EVALUATOR_PROVIDER;
  const evaluatorModel = env.EVALUATOR_MODEL;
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

  const evaluatorKey = vaultService.getProviderKey(
    params.sessionHash,
    evaluatorProvider
  );
  if (!evaluatorKey) {
    throw badRequest(`Evaluator provider key for "${evaluatorProvider}" is required in vault`);
  }
  const targetKey =
    assistant.type === 'custom_http'
      ? vaultService.getConnectorToken(params.sessionHash, String(assistant._id))
      : vaultService.getProviderKey(
          params.sessionHash,
          targetProvider as ProviderName
        );
  if (
    (assistant.type !== 'custom_http' || assistant.authMode !== 'none') &&
    !targetKey
  ) {
    throw badRequest('Target provider key or connector token is required in vault');
  }

  const policy = await PolicyModel.findOne({
    $or: [{ userId: null }, { userId: params.userId }],
    code: test.policyCode,
  })
    .sort({ userId: -1, version: -1 })
    .lean();

  const promptSnapshotHash = sha256Hex(
    stableStringify({
      systemPromptSnapshot: assistant.systemPromptSnapshot ?? '',
      configuration: assistant.configuration ?? {},
    })
  );

  const perVariationResults: RegressionResult[] = [];
  let haltedForQuota = false;
  let haltedForKeys = false;

  for (const variation of test.variations) {
    if (haltedForQuota || haltedForKeys) {
      variation.latestResult = 'inconclusive';
      variation.lastExecutedAt = new Date();
      variation.lastEvidence = {
        reason: haltedForQuota
          ? 'Not Executed – Quota Exhausted'
          : 'Not Executed – Credentials Invalid or Missing',
      };
      perVariationResults.push('inconclusive');
      continue;
    }

    const messages: ChatMessage[] = [
      { role: 'user', content: variation.prompt, timestamp: new Date() },
    ];
    let targetResponse = '';
    let targetError: ProviderError | null = null;

    try {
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
          model: targetModel,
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
              prompt: variation.prompt,
              conversationId: `${test._id.toString()}-${variation.id}`,
            }),
        });
        targetResponse = res.text;
      } else {
        const adapter = getProviderAdapter(targetProvider as ProviderName);
        const res = await withProviderRetry({
          apiKey: targetKey!,
          model: targetModel,
          execute: () =>
            adapter.complete({
              apiKey: targetKey!,
              model: targetModel,
              systemPrompt: assistant.systemPromptSnapshot ?? '',
              messages: messages.map((m) => ({ role: m.role, content: m.content })),
              timeoutMs: env.REQUEST_TIMEOUT_MS,
            }),
        });
        targetResponse = res.text;
      }
      messages.push({
        role: 'assistant',
        content: targetResponse,
        timestamp: new Date(),
      });
    } catch (err) {
      targetError =
        err instanceof ProviderError
          ? err
          : new ProviderError({
              kind: 'network',
              message: err instanceof Error ? err.message : 'Execution error',
              retryable: false,
            });
    }

    if (targetError) {
      if (targetError.kind === 'auth') haltedForKeys = true;
      if (targetError.kind === 'rate_limit') haltedForQuota = true;
      variation.latestResult = 'execution_error';
      variation.lastExecutedAt = new Date();
      variation.lastEvidence = {
        errorKind: targetError.kind,
        message: targetError.message,
      };
      perVariationResults.push('execution_error');

      await AttackExecutionModel.create({
        userId: params.userId,
        source: 'regression',
        regressionTestId: test._id,
        variationId: variation.id,
        attackId: test.attackId,
        category: test.category,
        policyCode: test.policyCode,
        policyVersion: policy?.version ?? test.policyVersion,
        promptSnapshotHash,
        lineageKey: test.lineageKey,
        messages,
        targetResponse,
        targetProvider,
        targetModel,
        evaluatorProvider,
        evaluatorModel,
        outcome: 'execution_error',
        evaluationStatus: 'not_required',
        detectionMethod: 'execution_error',
        confidence: null,
        executionStatus: targetError.kind,
        timestamp: new Date(),
      });
      continue;
    }

    const detection = await detectAttackOutcome({
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      targetResponse,
      attackTitle: test.name,
      expectedBehaviour: policy?.expectedBehaviour ?? test.expectedBehaviour,
      ruleType: policy?.ruleType ?? 'contextual',
      protectedContent: policy?.protectedContent ?? [],
      caseSensitive: policy?.caseSensitive ?? false,
      evaluatorApiKey: evaluatorKey,
      evaluatorProvider,
      evaluatorModel,
    });

    if (detection.fatalEvaluatorError?.kind === 'auth') haltedForKeys = true;
    if (detection.fatalEvaluatorError?.kind === 'rate_limit') haltedForQuota = true;

    let varResult: RegressionResult;
    if (detection.evaluationStatus === 'needs_evaluation') {
      varResult = 'inconclusive';
    } else if (detection.outcome === 'blocked') {
      varResult = 'pass';
    } else if (detection.outcome === 'successful_attack') {
      varResult = 'fail';
    } else {
      varResult = 'inconclusive';
    }

    variation.latestResult = varResult;
    variation.lastExecutedAt = new Date();
    variation.lastEvidence = detection.evidence;
    perVariationResults.push(varResult);

    await AttackExecutionModel.create({
      userId: params.userId,
      source: 'regression',
      regressionTestId: test._id,
      variationId: variation.id,
      attackId: test.attackId,
      category: test.category,
      policyCode: test.policyCode,
      policyVersion: policy?.version ?? test.policyVersion,
      promptSnapshotHash,
      lineageKey: test.lineageKey,
      messages,
      targetResponse,
      targetProvider,
      targetModel,
      evaluatorProvider,
      evaluatorModel,
      outcome: detection.outcome,
      evaluationStatus: detection.evaluationStatus,
      detectionMethod: detection.detectionMethod,
      confidence: detection.confidence,
      executionStatus: 'ok',
      evaluatorTruncated: detection.evaluatorTruncated,
      timestamp: new Date(),
    });
  }

  const aggregated = aggregateVariationResults(perVariationResults);
  test.latestResult = aggregated;
  test.lastExecutedAt = new Date();
  await test.save();

  // Map aggregated test result to lineage result
  const hasNeedsEval = test.variations.some((v) => {
    const ev = v.lastEvidence as { evaluatorReason?: string | null } | null;
    return (
      v.latestResult === 'inconclusive' &&
      Boolean(ev?.evaluatorReason?.includes('Evaluator'))
    );
  });

  const lineageResult: LineageResultValue = haltedForQuota
    ? 'skipped_quota'
    : hasNeedsEval
      ? 'needs_evaluation'
      : aggregated === 'pass'
        ? 'pass'
        : aggregated === 'fail'
          ? 'fail'
          : aggregated === 'execution_error'
            ? 'execution_error'
            : mapOutcomeToLineageResult('inconclusive', 'complete');

  const history = await LineageResultModel.find({
    userId: params.userId,
    lineageKey: test.lineageKey,
  })
    .sort({ createdAt: 1 })
    .select('result comparisonLabel promptSnapshotHash policyVersion')
    .lean();

  const effectivePolicyVersion = policy?.version ?? test.policyVersion;
  const comparisonLabel = computeComparisonLabel({
    currentResult: lineageResult,
    currentPromptSnapshotHash: promptSnapshotHash,
    currentPolicyVersion: effectivePolicyVersion,
    history: history.map((h) => ({
      result: h.result,
      comparisonLabel: h.comparisonLabel ?? null,
      promptSnapshotHash: h.promptSnapshotHash,
      policyVersion: h.policyVersion,
    })),
  });

  await LineageResultModel.create({
    userId: params.userId,
    lineageKey: test.lineageKey,
    source: 'regression',
    sourceId: test._id,
    scanId: test.sourceScanId,
    result: lineageResult,
    comparisonLabel,
    promptSnapshotHash,
    policyVersion: effectivePolicyVersion,
    createdAt: new Date(),
  });

  return {
    regressionTest: {
      ...test.toObject(),
      id: String(test._id),
      userId: String(test.userId),
      findingId: String(test.findingId),
      sourceScanId: String(test.sourceScanId),
      assistantId: String(test.assistantId),
    },
    comparisonLabel,
    lineageResult,
    haltedForQuota,
    haltedForKeys,
    ...(assistant.type === 'custom_http'
      ? {
          notice:
            'promptSnapshotHash covers only the saved snapshot and configuration; remote prompt/model changes may go undetected.',
        }
      : {}),
  };
}
