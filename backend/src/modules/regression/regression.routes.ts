import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { RegressionTestModel } from '../../models/index.js';
import { notFound, validationError } from '../../utils/errors.js';
import { buildPaginatedResult, paginationQuerySchema } from '../../utils/pagination.js';
import { runRegressionTest } from './regression.service.js';

export const regressionRouter = Router();

regressionRouter.use(requireAuth);

const runSuiteSchema = z
  .object({
    testIds: z.array(z.string()).optional(),
  })
  .optional();

function serializeRegression(doc: Record<string, unknown>) {
  return {
    ...doc,
    id: String(doc._id),
    userId: String(doc.userId),
    findingId: String(doc.findingId),
    sourceScanId: String(doc.sourceScanId),
    assistantId: String(doc.assistantId),
  };
}

regressionRouter.get('/', async (req, res, next) => {
  try {
    const qp = paginationQuerySchema.safeParse(req.query);
    if (!qp.success) {
      throw validationError('Invalid pagination query', qp.error.flatten());
    }
    const { page, limit } = qp.data;
    const filter: Record<string, unknown> = { userId: req.sessionContext!.userId };
    if (typeof req.query.scope === 'string') {
      filter.scope = req.query.scope;
    }

    const [items, total] = await Promise.all([
      RegressionTestModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      RegressionTestModel.countDocuments(filter),
    ]);

    res.json(
      buildPaginatedResult(
        items.map((i) => serializeRegression(i as unknown as Record<string, unknown>)),
        total,
        page,
        limit
      )
    );
  } catch (err) {
    next(err);
  }
});

regressionRouter.post('/run-suite', async (req, res, next) => {
  try {
    const parsed = runSuiteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid run-suite payload', parsed.error.flatten());
    }

    const filter: Record<string, unknown> = { userId: req.sessionContext!.userId };
    if (parsed.data?.testIds && parsed.data.testIds.length > 0) {
      const validIds = parsed.data.testIds
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      filter._id = { $in: validIds };
    }

    const tests = await RegressionTestModel.find(filter).select('_id').lean();
    const results = [];
    for (const t of tests) {
      const r = await runRegressionTest({
        userId: req.sessionContext!.userId,
        sessionHash: req.sessionContext!.sessionHash,
        regressionTestId: String(t._id),
      });
      results.push(r);
      if (r.haltedForQuota || r.haltedForKeys) break;
    }

    res.json({
      totalRequested: tests.length,
      totalExecuted: results.length,
      results,
    });
  } catch (err) {
    next(err);
  }
});

regressionRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Regression test not found');
    }
    const doc = await RegressionTestModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!doc) {
      throw notFound('Regression test not found');
    }
    res.json({
      regressionTest: serializeRegression(doc as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

regressionRouter.post('/:id/run', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id) throw notFound('Regression test not found');
    const result = await runRegressionTest({
      userId: req.sessionContext!.userId,
      sessionHash: req.sessionContext!.sessionHash,
      regressionTestId: id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
