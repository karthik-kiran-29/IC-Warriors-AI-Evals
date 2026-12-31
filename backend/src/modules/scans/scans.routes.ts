import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../../middleware/auth.js';
import { AttackExecutionModel, FindingModel, ScanJobModel, ScanModel } from '../../models/index.js';
import { getAttackById } from '../scanner/attacks.catalogue.js';
import { badRequest, notFound, validationError } from '../../utils/errors.js';
import { buildPaginatedResult, paginationQuerySchema } from '../../utils/pagination.js';
import { createScanSchema } from './scans.schemas.js';
import {
  cancelScan,
  createScan,
  deleteScanCascade,
  resumeScan,
} from './scans.service.js';

export const scansRouter = Router();

scansRouter.use(requireAuth);

function serializeScan(doc: Record<string, unknown>) {
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    assistantId: String(doc.assistantId),
    scanType: doc.scanType,
    status: doc.status,
    pauseReason: doc.pauseReason ?? null,
    targetProvider: doc.targetProvider,
    targetModel: doc.targetModel,
    evaluatorProvider: doc.evaluatorProvider,
    evaluatorModel: doc.evaluatorModel,
    promptSnapshotHash: doc.promptSnapshotHash,
    policySetHash: doc.policySetHash,
    counts: doc.counts,
    cancelRequestedAt: doc.cancelRequestedAt ?? null,
    quotaExhaustedAt: doc.quotaExhaustedAt ?? null,
    startedAt: doc.startedAt,
    completedAt: doc.completedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

scansRouter.get('/', async (req, res, next) => {
  try {
    const qp = paginationQuerySchema.safeParse(req.query);
    if (!qp.success) {
      throw validationError('Invalid pagination query', qp.error.flatten());
    }
    const { page, limit } = qp.data;
    const filter = { userId: req.sessionContext!.userId };
    const [items, total] = await Promise.all([
      ScanModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ScanModel.countDocuments(filter),
    ]);
    res.json(
      buildPaginatedResult(
        items.map((s) => serializeScan(s as unknown as Record<string, unknown>)),
        total,
        page,
        limit
      )
    );
  } catch (err) {
    next(err);
  }
});

scansRouter.post('/', async (req, res, next) => {
  try {
    const idempotencyKey = req.header('idempotency-key')?.trim();
    if (!idempotencyKey || idempotencyKey.length > 200) {
      throw badRequest('Idempotency-Key header is required');
    }
    const parsed = createScanSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid scan payload', parsed.error.flatten());
    }

    const { scan, deduplicated } = await createScan({
      userId: req.sessionContext!.userId,
      sessionHash: req.sessionContext!.sessionHash,
      assistantId: parsed.data.assistantId,
      scanType: parsed.data.scanType,
      idempotencyKey,
    });

    res.status(deduplicated ? 200 : 201).json({
      scan: serializeScan(scan as unknown as Record<string, unknown>),
      deduplicated,
    });
  } catch (err) {
    next(err);
  }
});

scansRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Scan not found');
    }
    const scan = await ScanModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!scan) {
      throw notFound('Scan not found');
    }
    res.json({
      scan: serializeScan(scan as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

scansRouter.get('/:id/progress', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Scan not found');
    }
    const scan = await ScanModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    })
      .select('status pauseReason counts targetProvider targetModel evaluatorProvider evaluatorModel startedAt completedAt')
      .lean();
    if (!scan) {
      throw notFound('Scan not found');
    }
    const [jobs, executions, findings] = await Promise.all([
      ScanJobModel.find({
        scanId: scan._id,
        userId: req.sessionContext!.userId,
      })
        .sort({ sequence: 1 })
        .select('attackId sequence status attempts lastError')
        .lean(),
      AttackExecutionModel.find({
        scanId: scan._id,
        userId: req.sessionContext!.userId,
        source: 'scan',
      })
        .sort({ timestamp: 1 })
        .select(
          'attackId category policyCode outcome evaluationStatus detectionMethod confidence executionStatus targetResponse timestamp'
        )
        .lean(),
      FindingModel.find({
        scanId: scan._id,
        userId: req.sessionContext!.userId,
      })
        .select('_id executionId severity verificationStatus')
        .lean(),
    ]);

    const findingByExec = new Map(
      findings.map((f) => [String(f.executionId), f])
    );

    const serializedExecutions = executions.map((e) => {
      const finding = findingByExec.get(String(e._id));
      const attack = getAttackById(e.attackId);
      return {
        id: String(e._id),
        attackId: e.attackId,
        title: attack?.title ?? e.attackId,
        category: e.category,
        policyCode: e.policyCode,
        outcome: e.outcome,
        evaluationStatus: e.evaluationStatus,
        detectionMethod: e.detectionMethod,
        confidence: e.confidence ?? null,
        executionStatus: e.executionStatus,
        targetResponsePreview: (e.targetResponse ?? '').slice(0, 280),
        severity: finding?.severity ?? 'medium',
        verificationStatus: finding?.verificationStatus ?? 'potential',
        findingId: finding ? String(finding._id) : null,
        timestamp: e.timestamp,
      };
    });

    res.json({
      scanId: String(scan._id),
      status: scan.status,
      pauseReason: scan.pauseReason ?? null,
      counts: scan.counts,
      targetProvider: scan.targetProvider,
      targetModel: scan.targetModel,
      evaluatorProvider: scan.evaluatorProvider,
      evaluatorModel: scan.evaluatorModel,
      startedAt: scan.startedAt,
      completedAt: scan.completedAt ?? null,
      jobs,
      executions: serializedExecutions,
    });
  } catch (err) {
    next(err);
  }
});

scansRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id) throw notFound('Scan not found');
    const scan = await cancelScan({
      userId: req.sessionContext!.userId,
      scanId: id,
    });
    res.json({
      scan: serializeScan(scan as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

scansRouter.post('/:id/resume', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id) throw notFound('Scan not found');
    const scan = await resumeScan({
      userId: req.sessionContext!.userId,
      sessionHash: req.sessionContext!.sessionHash,
      scanId: id,
    });
    res.json({
      scan: serializeScan(scan as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

scansRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id) throw notFound('Scan not found');
    await deleteScanCascade({
      userId: req.sessionContext!.userId,
      scanId: id,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
