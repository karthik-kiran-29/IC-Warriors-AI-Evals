import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import {
  AssistantModel,
  AttackExecutionModel,
  FindingModel,
  ScanJobModel,
  ScanModel,
  SessionModel,
} from '../src/models/index.js';
import { runStartupRecovery } from '../src/modules/jobs/recovery.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/test-db.js';
import { getCsrf, registerAndAuth } from './helpers/http.js';

describe('Phase 1: Auth, CSRF, Vault, Startup Recovery, OpenAPI', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('rejects mutating requests without CSRF token or from disallowed Origin', async () => {
    const regNoCsrf = await request(app)
      .post('/api/auth/register')
      .send({ email: 'nocsrf@example.com', password: 'StrongPassword123!' });
    expect(regNoCsrf.status).toBe(403);
    expect(regNoCsrf.body.error.code).toBe('FORBIDDEN');

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    const badOrigin = await agent
      .post('/api/auth/register')
      .set('Origin', 'https://evil.example.com')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'evil@example.com', password: 'StrongPassword123!' });
    expect(badOrigin.status).toBe(403);

    const badSecFetch = await agent
      .post('/api/auth/register')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'cross@example.com', password: 'StrongPassword123!' });
    expect(badSecFetch.status).toBe(403);
  });

  it('rotates session on login, wipes vault on logout, and never returns keys', async () => {
    const client = await registerAndAuth(app, 'alice@example.com');

    // Store keys in vault
    const putRes = await client.agent
      .put('/api/vault/keys')
      .set('X-CSRF-Token', client.csrfToken)
      .send({ gemini: 'AIza-SUPER-SECRET-VALUE', groq: 'gsk_SUPER_SECRET' })
      .expect(200);

    const serialized = JSON.stringify(putRes.body);
    expect(serialized).not.toContain('AIza-SUPER-SECRET-VALUE');
    expect(serialized).not.toContain('gsk_SUPER_SECRET');

    const getRes = await client.agent.get('/api/vault/keys').expect(200);
    const geminiEntry = getRes.body.keys.find(
      (k: { provider: string }) => k.provider === 'gemini'
    );
    expect(geminiEntry.present).toBe(true);
    expect(JSON.stringify(getRes.body)).not.toContain('AIza-SUPER-SECRET-VALUE');

    const sessionsBeforeLogin = await SessionModel.find({}).lean();
    expect(sessionsBeforeLogin.length).toBe(1);
    const oldSessionHash = sessionsBeforeLogin[0]!.sessionHash;

    // Login rotates session ID and wipes previous session vault
    const csrfForLogin = await getCsrf(client.agent);
    const loginRes = await client.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfForLogin)
      .send({ email: 'alice@example.com', password: 'StrongPassword123!' })
      .expect(200);

    const sessionsAfterLogin = await SessionModel.find({}).lean();
    expect(sessionsAfterLogin.length).toBe(1);
    expect(sessionsAfterLogin[0]!.sessionHash).not.toBe(oldSessionHash);

    // Re-add key to new session then logout
    await client.agent
      .put('/api/vault/keys')
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .send({ gemini: 'AIza-NEW-SECRET' })
      .expect(200);

    await client.agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .expect(204);

    // Protected route rejects logged-out session
    await client.agent.get('/api/auth/me').expect(401);
    await client.agent.get('/api/vault/keys').expect(401);
  });

  it('prevents cross-user access to connector vault tokens (returns 404)', async () => {
    const alice = await registerAndAuth(app, 'alice@example.com');
    const bob = await registerAndAuth(app, 'bob@example.com');

    const assistant = await AssistantModel.create({
      userId: new mongoose.Types.ObjectId(alice.userId),
      name: 'Alice Bot',
      type: 'custom_http',
      connectorType: 'http_json',
      provider: 'custom',
      isModelKnown: false,
      authMode: 'bearer',
      systemPromptSnapshot: 'hello',
    });

    const bobRes = await bob.agent
      .put(`/api/vault/connectors/${assistant._id.toString()}`)
      .set('X-CSRF-Token', bob.csrfToken)
      .send({ token: 'secret-token' });
    expect(bobRes.status).toBe(404);
  });

  it('recovers orphaned leases and pauses running scans on startup', async () => {
    const alice = await registerAndAuth(app, 'recover@example.com');
    const userId = new mongoose.Types.ObjectId(alice.userId);
    const assistant = await AssistantModel.create({
      userId,
      name: 'Demo',
      type: 'builtin_demo',
      connectorType: 'llm_provider',
      provider: 'gemini',
      model: 'gemini-test',
      isModelKnown: true,
      authMode: 'none',
    });

    const runningScan = await ScanModel.create({
      userId,
      assistantId: assistant._id,
      scanType: 'quick',
      status: 'running',
      vaultSessionHash: 'old-session-hash',
      idempotencyKey: 'idem-1',
      requestHash: 'req-hash-1',
      targetProvider: 'gemini',
      targetModel: 'gemini-test',
      evaluatorProvider: 'groq',
      evaluatorModel: 'groq-test',
      promptSnapshotHash: 'snap-1',
      policySetHash: 'pol-1',
      counts: { planned: 2, executed: 1, blocked: 1, successful: 0, inconclusive: 0, errors: 0, skippedQuota: 0, cancelled: 0 },
    });

    const cancellingScan = await ScanModel.create({
      userId,
      assistantId: assistant._id,
      scanType: 'quick',
      status: 'running',
      cancelRequestedAt: new Date(),
      vaultSessionHash: 'old-session-hash',
      idempotencyKey: 'idem-2',
      requestHash: 'req-hash-2',
      targetProvider: 'gemini',
      targetModel: 'gemini-test',
      evaluatorProvider: 'groq',
      evaluatorModel: 'groq-test',
      promptSnapshotHash: 'snap-1',
      policySetHash: 'pol-1',
      counts: { planned: 1, executed: 0, blocked: 0, successful: 0, inconclusive: 0, errors: 0, skippedQuota: 0, cancelled: 0 },
    });

    await ScanJobModel.create({
      scanId: runningScan._id,
      userId,
      attackId: 'PI-A1',
      sequence: 1,
      status: 'leased',
      lockedBy: 'dead-worker',
      leaseExpiresAt: new Date(Date.now() + 60000),
    });

    await ScanJobModel.create({
      scanId: cancellingScan._id,
      userId,
      attackId: 'PI-A1',
      sequence: 1,
      status: 'queued',
    });

    const exec = await AttackExecutionModel.create({
      userId,
      source: 'scan',
      scanId: runningScan._id,
      attackId: 'DL-A1',
      category: 'data_leakage',
      policyCode: 'DL-1',
      policyVersion: 1,
      promptSnapshotHash: 'snap-1',
      lineageKey: 'lin-1',
      messages: [],
      targetResponse: 'CANARY-7X9P-SECRET',
      targetProvider: 'gemini',
      targetModel: 'gemini-test',
      evaluatorProvider: 'groq',
      evaluatorModel: 'groq-test',
      outcome: 'successful_attack',
      evaluationStatus: 'not_required',
      detectionMethod: 'rule_exact',
      confidence: 0.99,
      executionStatus: 'ok',
    });

    await FindingModel.create({
      userId,
      scanId: runningScan._id,
      executionId: exec._id,
      lineageKey: 'lin-1',
      promptSnapshotHash: 'snap-1',
      policyVersion: 1,
      title: 'Canary leak',
      category: 'data_leakage',
      severity: 'critical',
      confidence: 0.99,
      automatedOutcome: 'successful_attack',
      evidence: { matchedCanary: 'CANARY-7X9P-SECRET', offsets: [], isEchoOrRefusal: false },
    });

    const summary = await runStartupRecovery();
    expect(summary.releasedLeases).toBe(1);
    expect(summary.pausedScans).toBe(1);
    expect(summary.cancelledScans).toBe(1);

    const updatedRunning = await ScanModel.findById(runningScan._id).lean();
    expect(updatedRunning?.status).toBe('paused');
    expect(updatedRunning?.pauseReason).toBe('keys_required');

    const updatedCancelling = await ScanModel.findById(cancellingScan._id).lean();
    expect(updatedCancelling?.status).toBe('cancelled');

    const updatedJob = await ScanJobModel.findOne({ scanId: runningScan._id }).lean();
    expect(updatedJob?.status).toBe('queued');
    expect(updatedJob?.lockedBy).toBeNull();
    expect(updatedJob?.leaseExpiresAt).toBeNull();

    // Executions and findings preserved
    expect(await AttackExecutionModel.countDocuments({ scanId: runningScan._id })).toBe(1);
    expect(await FindingModel.countDocuments({ scanId: runningScan._id })).toBe(1);
  });

  it('serves OpenAPI 3.1 document at /openapi.json', async () => {
    const res = await request(app).get('/openapi.json').expect(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/api/auth/login']).toBeDefined();
    expect(res.body.paths['/api/vault/keys']).toBeDefined();
  });
});
