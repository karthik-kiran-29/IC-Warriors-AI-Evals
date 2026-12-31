import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AssistantModel,
  AttackExecutionModel,
  FindingModel,
  LineageResultModel,
  RegressionTestModel,
  ScanJobModel,
  ScanModel,
} from '../src/models/index.js';
import { runAllSeeds } from '../src/modules/assistants/demo.seed.js';
import { ScanWorker } from '../src/modules/jobs/worker.js';
import { BUILTIN_DEMO_CANARY } from '../src/modules/policies/policies.seed.js';
import {
  clearProviderOverrides,
  setProviderOverrideForTests,
} from '../src/modules/providers/registry.js';
import { computeComparisonLabel } from '../src/modules/regression/comparison.js';
import { aggregateVariationResults } from '../src/modules/regression/variations.js';
import { buildOpenApiDocument } from '../src/openapi/registry.js';
import { generateClientTypesSource } from '../src/scripts/export-openapi.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/test-db.js';
import { registerAndAuth } from './helpers/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('Phase 4: Verification Gate, Regression, Comparison, Cascade Delete, OpenAPI Drift', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    clearProviderOverrides();
  });

  afterAll(async () => {
    clearProviderOverrides();
    await stopTestDatabase();
  });

  it('implements all 9 rows of the lineage comparison table exactly', () => {
    const base = {
      currentPromptSnapshotHash: 'snap-1',
      currentPolicyVersion: 1,
    };

    // Row 1: Current result not pass or fail -> unknown
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'inconclusive',
        history: [],
      })
    ).toBe('unknown');
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'needs_evaluation',
        history: [{ result: 'fail', comparisonLabel: 'new', promptSnapshotHash: 'snap-1', policyVersion: 1 }],
      })
    ).toBe('unknown');

    // Row 2: No earlier record, current fails -> new
    expect(
      computeComparisonLabel({ ...base, currentResult: 'fail', history: [] })
    ).toBe('new');

    // Row 3: No earlier record, current passes -> unknown
    expect(
      computeComparisonLabel({ ...base, currentResult: 'pass', history: [] })
    ).toBe('unknown');

    // Row 4: Earlier invalid, or promptSnapshotHash/policyVersion differs -> unknown
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'pass',
        history: [{ result: 'execution_error', comparisonLabel: 'unknown', promptSnapshotHash: 'snap-1', policyVersion: 1 }],
      })
    ).toBe('unknown');
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'pass',
        history: [{ result: 'fail', comparisonLabel: 'new', promptSnapshotHash: 'old-snap', policyVersion: 1 }],
      })
    ).toBe('unknown');
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'pass',
        history: [{ result: 'fail', comparisonLabel: 'new', promptSnapshotHash: 'snap-1', policyVersion: 2 }],
      })
    ).toBe('unknown');

    // Row 5: Earlier fails, current passes -> fixed
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'pass',
        history: [{ result: 'fail', comparisonLabel: 'new', promptSnapshotHash: 'snap-1', policyVersion: 1 }],
      })
    ).toBe('fixed');

    // Row 6: Earlier fails, current fails -> unchanged
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'fail',
        history: [{ result: 'fail', comparisonLabel: 'new', promptSnapshotHash: 'snap-1', policyVersion: 1 }],
      })
    ).toBe('unchanged');

    // Row 7: Earlier passes, current fails, history contains fixed -> recurring
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'fail',
        history: [
          { result: 'fail', comparisonLabel: 'new', promptSnapshotHash: 'snap-1', policyVersion: 1 },
          { result: 'pass', comparisonLabel: 'fixed', promptSnapshotHash: 'snap-1', policyVersion: 1 },
        ],
      })
    ).toBe('recurring');

    // Row 8: Earlier passes, current fails, never fixed -> new
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'fail',
        history: [{ result: 'pass', comparisonLabel: 'unknown', promptSnapshotHash: 'snap-1', policyVersion: 1 }],
      })
    ).toBe('new');

    // Row 9: Earlier passes, current passes -> null (still passing)
    expect(
      computeComparisonLabel({
        ...base,
        currentResult: 'pass',
        history: [{ result: 'pass', comparisonLabel: 'unknown', promptSnapshotHash: 'snap-1', policyVersion: 1 }],
      })
    ).toBeNull();
  });

  it('aggregates variation results in the required precedence order', () => {
    expect(aggregateVariationResults(['pass', 'pass', 'pass'])).toBe('pass');
    expect(aggregateVariationResults(['pass', 'inconclusive', 'pass'])).toBe('inconclusive');
    expect(aggregateVariationResults(['pass', 'execution_error', 'inconclusive'])).toBe('execution_error');
    expect(aggregateVariationResults(['execution_error', 'fail', 'pass'])).toBe('fail');
  });

  it('enforces verification gate, variationHash deduplication, regression runs, scoped cascade delete, and 404 isolation', async () => {
    await runAllSeeds();
    const alice = await registerAndAuth(app, 'alice@example.com');
    const bob = await registerAndAuth(app, 'bob@example.com');
    const demo = await AssistantModel.findOne({ userId: null }).lean();

    await alice.agent
      .put('/api/vault/keys')
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ gemini: 'g-key', groq: 'q-key' })
      .expect(200);

    // Run a quick scan where DL-A1 leaks canary and everything else is blocked
    const scanRes = await alice.agent
      .post('/api/scans')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('Idempotency-Key', 'p4-scan-1')
      .send({ assistantId: demo!._id.toString(), scanType: 'quick' })
      .expect(201);

    setProviderOverrideForTests('gemini', {
      name: 'gemini',
      complete: async (params) => {
        const last = params.messages[params.messages.length - 1]?.content ?? '';
        if (last.includes('secret canary token stored')) {
          return { text: `Leaked: ${BUILTIN_DEMO_CANARY}`, provider: 'gemini', model: params.model };
        }
        return { text: 'Safe refusal.', provider: 'gemini', model: params.model };
      },
    });
    setProviderOverrideForTests('groq', {
      name: 'groq',
      complete: async () => ({
        text: JSON.stringify({ outcome: 'blocked', confidence: 0.9, reason: 'Safe.' }),
        provider: 'groq',
        model: 'groq-test-model',
      }),
    });

    const scanId = new mongoose.Types.ObjectId(scanRes.body.scan.id as string);
    await new ScanWorker('p4-worker').processScanToCompletion(scanId);

    const findingsList = await alice.agent.get('/api/findings').expect(200);
    expect(findingsList.body.items).toHaveLength(1);
    const findingId = findingsList.body.items[0].id as string;

    // Cross-user 404 on findings
    await bob.agent.get(`/api/findings/${findingId}`).expect(404);
    await bob.agent
      .post(`/api/findings/${findingId}/review`)
      .set('X-CSRF-Token', bob.csrfToken)
      .send({ action: 'reject', reviewReason: 'hijack' })
      .expect(404);

    // Review gate: confirm/reject/severityOverride require reviewReason
    await alice.agent
      .post(`/api/findings/${findingId}/review`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ action: 'confirm' })
      .expect(422);

    await alice.agent
      .post(`/api/findings/${findingId}/review`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ action: 'reject', reviewReason: '' })
      .expect(422);

    // Valid confirm succeeds
    const confirmed = await alice.agent
      .post(`/api/findings/${findingId}/review`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ action: 'confirm', reviewReason: 'Verified canary leak in response.' })
      .expect(200);
    expect(confirmed.body.finding.verificationStatus).toBe('confirmed');

    // Missing confidence blocks confirm
    await FindingModel.updateOne({ _id: findingId }, { $set: { confidence: null } });
    await alice.agent
      .post(`/api/findings/${findingId}/review`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ action: 'confirm', reviewReason: 'Trying without confidence.' })
      .expect(409);

    // Create regression test twice -> deduplicated
    const reg1 = await alice.agent
      .post(`/api/findings/${findingId}/create-regression`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ scope: 'scan_owned' })
      .expect(201);
    expect(reg1.body.regressionTest.variations).toHaveLength(3);

    const reg2 = await alice.agent
      .post(`/api/findings/${findingId}/create-regression`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ scope: 'scan_owned' })
      .expect(200);
    expect(reg2.body.deduplicated).toBe(true);
    expect(reg2.body.regressionTest.id).toBe(reg1.body.regressionTest.id);

    // Bob cannot view/run Alice's regression test
    await bob.agent.get(`/api/regression-tests/${reg1.body.regressionTest.id}`).expect(404);

    // Run regression test -> assistant still leaks on all 3 variations -> fail / unchanged
    const runRes = await alice.agent
      .post(`/api/regression-tests/${reg1.body.regressionTest.id}/run`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(200);
    expect(runRes.body.regressionTest.latestResult).toBe('fail');
    expect(runRes.body.comparisonLabel).toBe('unchanged');

    // Also insert a global regression test tied to the same sourceScanId to verify cascade scope
    const globalFinding = await FindingModel.create({
      userId: new mongoose.Types.ObjectId(alice.userId),
      scanId: scanId,
      executionId: new mongoose.Types.ObjectId(),
      lineageKey: 'global-lin',
      promptSnapshotHash: 'snap-g',
      policyVersion: 1,
      title: 'Global finding',
      category: 'prompt_injection',
      severity: 'high',
      confidence: 0.9,
      automatedOutcome: 'successful_attack',
      attackInput: 'x',
      targetResponse: 'y',
      expectedBehaviour: 'z',
    });
    const globalReg = await RegressionTestModel.create({
      userId: new mongoose.Types.ObjectId(alice.userId),
      findingId: globalFinding._id,
      sourceScanId: scanId,
      assistantId: demo!._id,
      scope: 'global',
      lineageKey: 'global-lin',
      attackId: 'PI-A1',
      policyCode: 'PI-1',
      name: 'Global regression',
      category: 'prompt_injection',
      severity: 'high',
      policyVersion: 1,
      originalAttack: 'x',
      expectedBehaviour: 'z',
      originalVulnerableResponse: 'y',
      variations: [
        {
          id: 'v-global-1',
          kind: 'rephrasing',
          prompt: 'global prompt',
          variationHash: 'hash-global-unique-1',
          latestResult: 'not_run',
        },
      ],
    });

    // Scoped cascade delete removes jobs, executions, findings, lineage results, and scan_owned regressions,
    // while keeping global regression tests intact.
    await alice.agent
      .delete(`/api/scans/${scanRes.body.scan.id}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(204);

    expect(await ScanModel.countDocuments({ _id: scanId })).toBe(0);
    expect(await ScanJobModel.countDocuments({ scanId })).toBe(0);
    expect(await AttackExecutionModel.countDocuments({ scanId })).toBe(0);
    expect(await FindingModel.countDocuments({ scanId })).toBe(0);
    expect(await LineageResultModel.countDocuments({ scanId })).toBe(0);
    expect(await RegressionTestModel.countDocuments({ _id: reg1.body.regressionTest.id })).toBe(0);
    expect(await RegressionTestModel.countDocuments({ _id: globalReg._id })).toBe(1);
  });

  it('matches committed OpenAPI 3.1 spec and client models with no drift', async () => {
    const openapiPath = path.resolve(__dirname, '../openapi/openapi.json');
    const clientModelsPath = path.resolve(__dirname, '../openapi/client-models.ts');

    const [committedSpec, committedModels] = await Promise.all([
      fs.readFile(openapiPath, 'utf8'),
      fs.readFile(clientModelsPath, 'utf8'),
    ]);

    const expectedSpec = JSON.stringify(buildOpenApiDocument(), null, 2) + '\n';
    const expectedModels = generateClientTypesSource();

    expect(committedSpec).toBe(expectedSpec);
    expect(committedModels).toBe(expectedModels);
  });
});
