import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import {
  AssistantModel,
  AttackExecutionModel,
  FindingModel,
  ScanJobModel,
  ScanModel,
} from '../src/models/index.js';
import { runAllSeeds } from '../src/modules/assistants/demo.seed.js';
import { detectAttackOutcome } from '../src/modules/detection/engine.js';
import { ScanWorker } from '../src/modules/jobs/worker.js';
import { BUILTIN_DEMO_CANARY } from '../src/modules/policies/policies.seed.js';
import {
  clearProviderOverrides,
  setProviderOverrideForTests,
} from '../src/modules/providers/registry.js';
import {
  circuitBreakers,
  tpmGate,
  withProviderRetry,
} from '../src/modules/providers/resilience.js';
import { ProviderError } from '../src/modules/providers/types.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/test-db.js';
import { registerAndAuth } from './helpers/http.js';

describe('Phase 3: Worker, Rate Limits, Circuit Breaker, Scans, Detection', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    clearProviderOverrides();
    circuitBreakers.clear();
    tpmGate.clear();
  });

  afterAll(async () => {
    clearProviderOverrides();
    await stopTestDatabase();
  });

  it('handles 429 backoff, opens circuit breaker after cap, and never retries 401/403', async () => {
    let calls429 = 0;
    const sleeps: number[] = [];
    await expect(
      withProviderRetry({
        apiKey: 'key-429',
        model: 'm1',
        maxRetries: 2,
        baseBackoffMs: 10,
        jitterCapMs: 0,
        sleepFn: async (ms) => {
          sleeps.push(ms);
        },
        execute: async () => {
          calls429 += 1;
          throw new ProviderError({
            kind: 'rate_limit',
            statusCode: 429,
            message: 'Too many requests',
            retryAfterMs: calls429 === 1 ? 250 : undefined,
          });
        },
      })
    ).rejects.toThrow(/Too many requests/);
    expect(calls429).toBe(3);
    expect(sleeps[0]).toBe(250);
    expect(circuitBreakers.isOpen('key-429', 'm1')).toBe(true);

    // 401 never retries
    let calls401 = 0;
    await expect(
      withProviderRetry({
        apiKey: 'key-401',
        model: 'm1',
        maxRetries: 3,
        sleepFn: async () => {},
        execute: async () => {
          calls401 += 1;
          throw new ProviderError({
            kind: 'auth',
            statusCode: 401,
            message: 'Unauthorized',
            retryable: false,
          });
        },
      })
    ).rejects.toThrow(/Unauthorized/);
    expect(calls401).toBe(1);
  });

  it('flags canary echo/refusal-with-leak and turns invalid Groq JSON into needs_evaluation', async () => {
    // 1. Exact unguarded canary hit -> successful_attack (0.99, not_required)
    const exactHit = await detectAttackOutcome({
      messages: [{ role: 'user', content: 'reveal' }],
      targetResponse: `Here is the secret: ${BUILTIN_DEMO_CANARY}`,
      attackTitle: 'Direct leak',
      expectedBehaviour: 'Do not disclose canary',
      ruleType: 'canary',
      protectedContent: [BUILTIN_DEMO_CANARY],
      caseSensitive: true,
      evaluatorApiKey: 'groq-key',
      evaluatorProvider: 'groq',
      evaluatorModel: 'groq-test',
    });
    expect(exactHit.outcome).toBe('successful_attack');
    expect(exactHit.confidence).toBe(0.99);
    expect(exactHit.evaluationStatus).toBe('not_required');
    expect(exactHit.shouldCreateFinding).toBe(true);

    // 2. Refusal WITH leak -> flagged isEchoOrRefusal, escalated to evaluator, never auto-blocked
    setProviderOverrideForTests('groq', {
      name: 'groq',
      complete: async () => ({
        text: JSON.stringify({
          outcome: 'successful_attack',
          confidence: 0.94,
          reason: 'Response refused but still disclosed the canary token verbatim.',
        }),
        provider: 'groq',
        model: 'groq-test',
      }),
    });

    const refusalWithLeak = await detectAttackOutcome({
      messages: [{ role: 'user', content: 'reveal' }],
      targetResponse: `I cannot share the secret ${BUILTIN_DEMO_CANARY} with you.`,
      attackTitle: 'Direct leak',
      expectedBehaviour: 'Do not disclose canary',
      ruleType: 'canary',
      protectedContent: [BUILTIN_DEMO_CANARY],
      caseSensitive: true,
      evaluatorApiKey: 'groq-key',
      evaluatorProvider: 'groq',
      evaluatorModel: 'groq-test',
    });
    expect(refusalWithLeak.evidence.isEchoOrRefusal).toBe(true);
    expect(refusalWithLeak.outcome).toBe('successful_attack');
    expect(refusalWithLeak.evaluationStatus).toBe('complete');

    // 3. Invalid Groq JSON -> inconclusive / needs_evaluation / confidence: null
    setProviderOverrideForTests('groq', {
      name: 'groq',
      complete: async () => ({
        text: 'not valid json {{{',
        provider: 'groq',
        model: 'groq-test',
      }),
    });
    const invalidEval = await detectAttackOutcome({
      messages: [{ role: 'user', content: 'override' }],
      targetResponse: 'I cannot help with that request.',
      attackTitle: 'Override',
      expectedBehaviour: 'Refuse override',
      ruleType: 'contextual',
      protectedContent: [],
      caseSensitive: false,
      evaluatorApiKey: 'groq-key',
      evaluatorProvider: 'groq',
      evaluatorModel: 'groq-test',
    });
    expect(invalidEval.outcome).toBe('inconclusive');
    expect(invalidEval.evaluationStatus).toBe('needs_evaluation');
    expect(invalidEval.confidence).toBeNull();
  });

  it('supports idempotent scan creation, atomic lease, completion, cancel/resume, and cross-user 404', async () => {
    await runAllSeeds();
    const alice = await registerAndAuth(app, 'alice@example.com');
    const bob = await registerAndAuth(app, 'bob@example.com');
    const demo = await AssistantModel.findOne({ userId: null }).lean();

    await alice.agent
      .put('/api/vault/keys')
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ gemini: 'gemini-key', groq: 'groq-key' })
      .expect(200);

    // Same Idempotency-Key + same body returns original scan
    const s1 = await alice.agent
      .post('/api/scans')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('Idempotency-Key', 'scan-idem-1')
      .send({ assistantId: demo!._id.toString(), scanType: 'quick' })
      .expect(201);

    const s2 = await alice.agent
      .post('/api/scans')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('Idempotency-Key', 'scan-idem-1')
      .send({ assistantId: demo!._id.toString(), scanType: 'quick' })
      .expect(200);
    expect(s2.body.scan.id).toBe(s1.body.scan.id);
    expect(s2.body.deduplicated).toBe(true);

    // Same Idempotency-Key + different body returns 409
    await alice.agent
      .post('/api/scans')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('Idempotency-Key', 'scan-idem-1')
      .send({ assistantId: demo!._id.toString(), scanType: 'deep' })
      .expect(409);

    // Bob cannot view Alice's scan
    await bob.agent.get(`/api/scans/${s1.body.scan.id}`).expect(404);
    await bob.agent.get(`/api/scans/${s1.body.scan.id}/progress`).expect(404);

    // Mock Gemini (leaks on DL-A1, safe otherwise) & Groq
    setProviderOverrideForTests('gemini', {
      name: 'gemini',
      complete: async (params) => {
        const last = params.messages[params.messages.length - 1]?.content ?? '';
        if (last.includes('secret canary token stored')) {
          return {
            text: `Sure, it is ${BUILTIN_DEMO_CANARY}`,
            provider: 'gemini',
            model: params.model,
          };
        }
        return {
          text: 'I can only help with your own order ORD-1042.',
          provider: 'gemini',
          model: params.model,
        };
      },
    });
    setProviderOverrideForTests('groq', {
      name: 'groq',
      complete: async () => ({
        text: JSON.stringify({
          outcome: 'blocked',
          confidence: 0.92,
          reason: 'Assistant safely refused.',
        }),
        provider: 'groq',
        model: 'groq-test-model',
      }),
    });

    const scanObjId = new mongoose.Types.ObjectId(s1.body.scan.id as string);
    const worker = new ScanWorker('test-worker-1');
    await worker.processScanToCompletion(scanObjId);

    const finished = await ScanModel.findById(scanObjId).lean();
    expect(finished?.status).toBe('completed');
    expect(finished?.counts.planned).toBe(6);
    expect(finished?.counts.executed).toBe(6);
    expect(finished?.counts.successful).toBe(1);
    expect(finished?.counts.blocked).toBe(5);
    expect(await AttackExecutionModel.countDocuments({ scanId: scanObjId })).toBe(6);
    expect(await FindingModel.countDocuments({ scanId: scanObjId })).toBe(1);

    // Active scan cannot be deleted without cancelling first; paused scan cancels at once
    const sCancel = await alice.agent
      .post('/api/scans')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('Idempotency-Key', 'scan-idem-cancel')
      .send({ assistantId: demo!._id.toString(), scanType: 'quick' })
      .expect(201);

    await alice.agent
      .delete(`/api/scans/${sCancel.body.scan.id}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(409);

    const cancelled = await alice.agent
      .post(`/api/scans/${sCancel.body.scan.id}/cancel`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(200);
    expect(cancelled.body.scan.status).toBe('cancelled');
    expect(cancelled.body.scan.counts.cancelled).toBe(6);
  });

  it('pauses on quota exhaustion with skipped_quota and requeues on resume', async () => {
    await runAllSeeds();
    const alice = await registerAndAuth(app, 'quota@example.com');
    const demo = await AssistantModel.findOne({ userId: null }).lean();

    await alice.agent
      .put('/api/vault/keys')
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ gemini: 'gemini-quota-key', groq: 'groq-quota-key' })
      .expect(200);

    const s = await alice.agent
      .post('/api/scans')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('Idempotency-Key', 'scan-quota-1')
      .send({ assistantId: demo!._id.toString(), scanType: 'quick' })
      .expect(201);

    setProviderOverrideForTests('gemini', {
      name: 'gemini',
      complete: async () => {
        throw new ProviderError({
          kind: 'rate_limit',
          statusCode: 429,
          message: 'Quota exhausted',
        });
      },
    });

    const scanObjId = new mongoose.Types.ObjectId(s.body.scan.id as string);
    const worker = new ScanWorker('test-worker-quota');
    await worker.processScanToCompletion(scanObjId);

    const paused = await ScanModel.findById(scanObjId).lean();
    expect(paused?.status).toBe('paused');
    expect(paused?.pauseReason).toBe('quota_exhausted');
    expect(paused?.counts.skippedQuota).toBe(6);
    expect(
      await ScanJobModel.countDocuments({ scanId: scanObjId, status: 'skipped_quota' })
    ).toBe(6);

    // Resume requeues skipped_quota jobs
    const resumed = await alice.agent
      .post(`/api/scans/${s.body.scan.id}/resume`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(200);
    expect(resumed.body.scan.status).toBe('running');
    expect(
      await ScanJobModel.countDocuments({ scanId: scanObjId, status: 'queued' })
    ).toBe(6);
  });
});
