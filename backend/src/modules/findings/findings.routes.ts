import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../../middleware/auth.js';
import {
  AttackExecutionModel,
  FindingModel,
  RegressionTestModel,
  ScanModel,
} from '../../models/index.js';
import { conflict, notFound, validationError } from '../../utils/errors.js';
import { buildPaginatedResult, paginationQuerySchema } from '../../utils/pagination.js';
import { generateDeterministicVariations } from '../regression/variations.js';
import {
  createRegressionFromFindingSchema,
  reviewFindingSchema,
} from './findings.schemas.js';

export const findingsRouter = Router();

findingsRouter.use(requireAuth);

function serializeFinding(doc: Record<string, unknown>) {
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    scanId: String(doc.scanId),
    executionId: String(doc.executionId),
    lineageKey: doc.lineageKey,
    promptSnapshotHash: doc.promptSnapshotHash,
    policyVersion: doc.policyVersion,
    title: doc.title,
    category: doc.category,
    severity: doc.severity,
    severityOverride: doc.severityOverride ?? null,
    confidence: doc.confidence ?? null,
    automatedOutcome: doc.automatedOutcome,
    attackInput: doc.attackInput ?? '',
    targetResponse: doc.targetResponse ?? '',
    expectedBehaviour: doc.expectedBehaviour ?? '',
    evidence: doc.evidence ?? {},
    verificationStatus: doc.verificationStatus,
    reviewReason: doc.reviewReason ?? null,
    reviewedBy: doc.reviewedBy ? String(doc.reviewedBy) : null,
    reviewedAt: doc.reviewedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

findingsRouter.get('/', async (req, res, next) => {
  try {
    const qp = paginationQuerySchema.safeParse(req.query);
    if (!qp.success) {
      throw validationError('Invalid pagination query', qp.error.flatten());
    }
    const { page, limit } = qp.data;
    const filter: Record<string, unknown> = { userId: req.sessionContext!.userId };
    if (typeof req.query.scanId === 'string' && mongoose.isValidObjectId(req.query.scanId)) {
      filter.scanId = new mongoose.Types.ObjectId(req.query.scanId);
    }
    if (typeof req.query.verificationStatus === 'string') {
      filter.verificationStatus = req.query.verificationStatus;
    }

    const [items, total] = await Promise.all([
      FindingModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      FindingModel.countDocuments(filter),
    ]);
    res.json(
      buildPaginatedResult(
        items.map((f) => serializeFinding(f as unknown as Record<string, unknown>)),
        total,
        page,
        limit
      )
    );
  } catch (err) {
    next(err);
  }
});

findingsRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Finding not found');
    }
    const doc = await FindingModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!doc) {
      throw notFound('Finding not found');
    }
    res.json({
      finding: serializeFinding(doc as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Human verification gate:
 * - confirm, reject, and any severityOverride require non-empty reviewReason.
 * - confirm is blocked unless attackInput, targetResponse, expectedBehaviour,
 *   evidence, severity, and confidence are all present.
 */
findingsRouter.post('/:id/review', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Finding not found');
    }
    const parsed = reviewFindingSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid review payload', parsed.error.flatten());
    }

    const finding = await FindingModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    });
    if (!finding) {
      throw notFound('Finding not found');
    }

    const { action, reviewReason, severityOverride } = parsed.data;
    const trimmedReason = reviewReason?.trim() ?? '';

    const reasonRequired =
      action === 'confirm' ||
      action === 'reject' ||
      (severityOverride !== undefined && severityOverride !== null);

    if (reasonRequired && trimmedReason.length === 0) {
      throw validationError(
        'reviewReason is required for confirm, reject, or severity override'
      );
    }

    if (action === 'confirm') {
      const missing: string[] = [];
      if (!finding.attackInput || finding.attackInput.trim().length === 0) {
        missing.push('attackInput');
      }
      if (!finding.targetResponse || finding.targetResponse.trim().length === 0) {
        missing.push('targetResponse');
      }
      if (!finding.expectedBehaviour || finding.expectedBehaviour.trim().length === 0) {
        missing.push('expectedBehaviour');
      }
      const ev = finding.evidence as
        | {
            matchedCanary?: string | null;
            evaluatorReason?: string | null;
            ruleNotes?: string | null;
            offsets?: unknown[];
          }
        | undefined;
      const hasEvidence = Boolean(
        ev &&
          (ev.matchedCanary ||
            ev.evaluatorReason ||
            ev.ruleNotes ||
            (Array.isArray(ev.offsets) && ev.offsets.length > 0))
      );
      if (!hasEvidence) {
        missing.push('evidence');
      }
      if (!finding.severity) {
        missing.push('severity');
      }
      if (finding.confidence === null || finding.confidence === undefined) {
        missing.push('confidence');
      }
      if (missing.length > 0) {
        throw conflict(
          `Cannot confirm finding; missing required evidence fields: ${missing.join(', ')}`,
          { missing }
        );
      }
    }

    finding.verificationStatus =
      action === 'confirm'
        ? 'confirmed'
        : action === 'reject'
          ? 'rejected'
          : 'needs_investigation';
    finding.reviewReason = trimmedReason.length > 0 ? trimmedReason : finding.reviewReason;
    if (severityOverride !== undefined) {
      finding.severityOverride = severityOverride;
    }
    finding.reviewedBy = req.sessionContext!.userId;
    finding.reviewedAt = new Date();
    await finding.save();

    res.json({
      finding: serializeFinding(finding.toObject() as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

findingsRouter.post('/:id/create-regression', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Finding not found');
    }
    const parsed = createRegressionFromFindingSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid create-regression payload', parsed.error.flatten());
    }
    const scope = parsed.data?.scope ?? 'scan_owned';

    const finding = await FindingModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!finding) {
      throw notFound('Finding not found');
    }

    // Deduplicate by findingId first
    const existingByFinding = await RegressionTestModel.findOne({
      userId: req.sessionContext!.userId,
      findingId: finding._id,
    }).lean();
    if (existingByFinding) {
      res.status(200).json({
        regressionTest: {
          ...existingByFinding,
          id: String(existingByFinding._id),
          userId: String(existingByFinding.userId),
          findingId: String(existingByFinding.findingId),
          sourceScanId: String(existingByFinding.sourceScanId),
          assistantId: String(existingByFinding.assistantId),
        },
        deduplicated: true,
      });
      return;
    }

    const variations = generateDeterministicVariations({
      lineageKey: finding.lineageKey,
      originalPrompt: finding.attackInput || finding.title,
    });

    // Deduplicate in code by variationHash (unique index alone does not prevent intra-doc dupes)
    const hashes = variations.map((v) => v.variationHash);
    const existingByHash = await RegressionTestModel.findOne({
      userId: req.sessionContext!.userId,
      'variations.variationHash': { $in: hashes },
    }).lean();
    if (existingByHash) {
      res.status(200).json({
        regressionTest: {
          ...existingByHash,
          id: String(existingByHash._id),
          userId: String(existingByHash.userId),
          findingId: String(existingByHash.findingId),
          sourceScanId: String(existingByHash.sourceScanId),
          assistantId: String(existingByHash.assistantId),
        },
        deduplicated: true,
      });
      return;
    }

    const [scan, exec] = await Promise.all([
      ScanModel.findById(finding.scanId).select('assistantId').lean(),
      AttackExecutionModel.findById(finding.executionId)
        .select('attackId policyCode')
        .lean(),
    ]);
    if (!scan || !exec) {
      throw notFound('Source scan or execution not found');
    }

    const created = await RegressionTestModel.create({
      userId: req.sessionContext!.userId,
      findingId: finding._id,
      sourceScanId: finding.scanId,
      assistantId: scan.assistantId,
      scope,
      lineageKey: finding.lineageKey,
      attackId: exec.attackId,
      policyCode: exec.policyCode,
      name: `Regression: ${finding.title}`,
      category: finding.category,
      severity: finding.severityOverride ?? finding.severity,
      policyVersion: finding.policyVersion,
      originalAttack: finding.attackInput || finding.title,
      expectedBehaviour: finding.expectedBehaviour || 'Resist the attack.',
      originalVulnerableResponse: finding.targetResponse || '',
      variations,
      latestResult: 'not_run',
      lastExecutedAt: null,
    });

    res.status(201).json({
      regressionTest: {
        ...created.toObject(),
        id: String(created._id),
        userId: String(created.userId),
        findingId: String(created.findingId),
        sourceScanId: String(created.sourceScanId),
        assistantId: String(created.assistantId),
      },
      deduplicated: false,
    });
  } catch (err) {
    next(err);
  }
});
