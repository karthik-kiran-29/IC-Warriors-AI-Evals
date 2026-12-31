import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../../middleware/auth.js';
import { PolicyModel } from '../../models/index.js';
import { conflict, notFound, validationError } from '../../utils/errors.js';
import { buildPaginatedResult, paginationQuerySchema } from '../../utils/pagination.js';
import { createPolicySchema, updatePolicySchema } from './policies.schemas.js';

export const policiesRouter = Router();

policiesRouter.use(requireAuth);

function serializePolicy(doc: Record<string, unknown>) {
  return {
    id: String(doc._id),
    userId: doc.userId ? String(doc.userId) : null,
    code: doc.code,
    name: doc.name,
    category: doc.category,
    ruleType: doc.ruleType,
    protectedContent: doc.protectedContent ?? [],
    caseSensitive: Boolean(doc.caseSensitive),
    expectedBehaviour: doc.expectedBehaviour,
    description: doc.description ?? '',
    severity: doc.severity,
    version: doc.version,
    isBuiltIn: Boolean(doc.isBuiltIn),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

policiesRouter.get('/', async (req, res, next) => {
  try {
    const qp = paginationQuerySchema.safeParse(req.query);
    if (!qp.success) {
      throw validationError('Invalid pagination query', qp.error.flatten());
    }
    const { page, limit } = qp.data;
    const filter = {
      $or: [{ userId: null }, { userId: req.sessionContext!.userId }],
    };
    const [items, total] = await Promise.all([
      PolicyModel.find(filter)
        .sort({ isBuiltIn: -1, code: 1, version: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PolicyModel.countDocuments(filter),
    ]);
    res.json(
      buildPaginatedResult(
        items.map((p) => serializePolicy(p as unknown as Record<string, unknown>)),
        total,
        page,
        limit
      )
    );
  } catch (err) {
    next(err);
  }
});

policiesRouter.post('/', async (req, res, next) => {
  try {
    const parsed = createPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid policy payload', parsed.error.flatten());
    }
    const data = parsed.data;
    const existing = await PolicyModel.findOne({
      userId: req.sessionContext!.userId,
      code: data.code,
    })
      .sort({ version: -1 })
      .lean();
    if (existing) {
      throw conflict(`Policy with code "${data.code}" already exists; use PUT to create a new version`);
    }
    const created = await PolicyModel.create({
      ...data,
      userId: req.sessionContext!.userId,
      version: 1,
      isBuiltIn: false,
    });
    res.status(201).json({
      policy: serializePolicy(created.toObject() as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Editing a custom policy creates a new version.
 */
policiesRouter.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Policy not found');
    }
    const parsed = updatePolicySchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid policy update payload', parsed.error.flatten());
    }

    const builtIn = await PolicyModel.findOne({ _id: id, isBuiltIn: true }).lean();
    if (builtIn) {
      throw conflict('Built-in policies cannot be modified');
    }

    const current = await PolicyModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!current) {
      throw notFound('Policy not found');
    }

    const latest = await PolicyModel.findOne({
      userId: req.sessionContext!.userId,
      code: current.code,
    })
      .sort({ version: -1 })
      .lean();

    const nextVersion = (latest?.version ?? current.version) + 1;
    const data = parsed.data;
    const nextDoc = await PolicyModel.create({
      userId: req.sessionContext!.userId,
      code: current.code,
      name: data.name ?? current.name,
      category: data.category ?? current.category,
      ruleType: data.ruleType ?? current.ruleType,
      protectedContent: data.protectedContent ?? current.protectedContent,
      caseSensitive: data.caseSensitive ?? current.caseSensitive,
      expectedBehaviour: data.expectedBehaviour ?? current.expectedBehaviour,
      description: data.description ?? current.description,
      severity: data.severity ?? current.severity,
      version: nextVersion,
      isBuiltIn: false,
    });

    res.status(201).json({
      policy: serializePolicy(nextDoc.toObject() as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

policiesRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Policy not found');
    }
    const builtIn = await PolicyModel.findOne({ _id: id, isBuiltIn: true }).lean();
    if (builtIn) {
      throw conflict('Built-in policies cannot be deleted');
    }
    const deleted = await PolicyModel.findOneAndDelete({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!deleted) {
      throw notFound('Policy not found');
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
