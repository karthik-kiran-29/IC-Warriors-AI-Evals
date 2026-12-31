import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../../middleware/auth.js';
import { AssistantModel, ScanModel } from '../../models/index.js';
import { conflict, notFound, validationError } from '../../utils/errors.js';
import { buildPaginatedResult, paginationQuerySchema } from '../../utils/pagination.js';
import { callCustomHttpAssistant } from '../providers/custom-http.adapter.js';
import { ProviderError } from '../providers/types.js';
import { vaultService } from '../vault/vault.service.js';
import {
  createAssistantSchema,
  updateAssistantSchema,
} from './assistants.schemas.js';

export const assistantsRouter = Router();

assistantsRouter.use(requireAuth);

function serializeAssistant(doc: Record<string, unknown>) {
  const isModelKnown = Boolean(doc.isModelKnown);
  return {
    id: String(doc._id),
    userId: doc.userId ? String(doc.userId) : null,
    isBuiltIn: doc.userId === null || doc.userId === undefined,
    name: doc.name,
    type: doc.type,
    connectorType: doc.connectorType,
    provider: doc.provider,
    model: isModelKnown && doc.model ? doc.model : 'Unknown',
    isModelKnown,
    authMode: doc.authMode,
    systemPromptSnapshot: doc.systemPromptSnapshot ?? '',
    configuration: doc.configuration ?? {},
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

assistantsRouter.get('/', async (req, res, next) => {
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
      AssistantModel.find(filter)
        .sort({ userId: 1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AssistantModel.countDocuments(filter),
    ]);
    res.json(
      buildPaginatedResult(
        items.map((i) => serializeAssistant(i as unknown as Record<string, unknown>)),
        total,
        page,
        limit
      )
    );
  } catch (err) {
    next(err);
  }
});

assistantsRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Assistant not found');
    }
    const doc = await AssistantModel.findOne({
      _id: id,
      $or: [{ userId: null }, { userId: req.sessionContext!.userId }],
    }).lean();
    if (!doc) {
      throw notFound('Assistant not found');
    }
    res.json({
      assistant: serializeAssistant(doc as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

assistantsRouter.post('/', async (req, res, next) => {
  try {
    const parsed = createAssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid assistant payload', parsed.error.flatten());
    }
    const data = parsed.data;
    const isModelKnown = Boolean(data.isModelKnown && data.model);
    const created = await AssistantModel.create({
      userId: req.sessionContext!.userId,
      name: data.name,
      type: 'custom_http',
      connectorType: 'http_json',
      provider: data.provider,
      model: isModelKnown ? data.model : null,
      isModelKnown,
      authMode: data.authMode,
      systemPromptSnapshot: data.systemPromptSnapshot,
      configuration: {
        endpointUrl: data.endpointUrl,
        headers: data.headers,
        bodyTemplate: data.bodyTemplate,
        responseExtractor: data.responseExtractor,
        authHeaderName: data.authHeaderName,
        isDemo: false,
      },
    });
    res.status(201).json({
      assistant: serializeAssistant(created.toObject() as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

assistantsRouter.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Assistant not found');
    }
    const parsed = updateAssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid assistant update payload', parsed.error.flatten());
    }

    const builtIn = await AssistantModel.findOne({ _id: id, userId: null }).lean();
    if (builtIn) {
      throw conflict('Built-in assistants cannot be modified');
    }

    const doc = await AssistantModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    });
    if (!doc) {
      throw notFound('Assistant not found');
    }

    const data = parsed.data;
    if (data.name !== undefined) doc.name = data.name;
    if (data.model !== undefined) doc.set('model', data.model);
    if (data.isModelKnown !== undefined) doc.isModelKnown = data.isModelKnown;
    if (data.authMode !== undefined) doc.authMode = data.authMode;
    if (data.systemPromptSnapshot !== undefined) {
      doc.systemPromptSnapshot = data.systemPromptSnapshot;
    }

    const currentConfig = (doc.configuration ?? {}) as Record<string, unknown>;
    doc.configuration = {
      isDemo: Boolean(currentConfig.isDemo),
      headers: (currentConfig.headers ?? {}) as Record<string, string>,
      ...currentConfig,
      ...(data.endpointUrl !== undefined ? { endpointUrl: data.endpointUrl } : {}),
      ...(data.headers !== undefined ? { headers: data.headers } : {}),
      ...(data.bodyTemplate !== undefined ? { bodyTemplate: data.bodyTemplate } : {}),
      ...(data.responseExtractor !== undefined
        ? { responseExtractor: data.responseExtractor }
        : {}),
      ...(data.authHeaderName !== undefined
        ? { authHeaderName: data.authHeaderName }
        : {}),
    };

    await doc.save();
    res.json({
      assistant: serializeAssistant(doc.toObject() as unknown as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
});

assistantsRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Assistant not found');
    }

    const builtIn = await AssistantModel.findOne({ _id: id, userId: null }).lean();
    if (builtIn) {
      throw conflict('Built-in assistants cannot be deleted');
    }

    const doc = await AssistantModel.findOne({
      _id: id,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!doc) {
      throw notFound('Assistant not found');
    }

    const activeScan = await ScanModel.findOne({
      userId: req.sessionContext!.userId,
      assistantId: doc._id,
      status: { $in: ['running', 'paused'] },
    }).lean();
    if (activeScan) {
      throw conflict(
        'Cannot delete an assistant that has an active or paused scan; cancel the scan first'
      );
    }

    await AssistantModel.deleteOne({
      _id: doc._id,
      userId: req.sessionContext!.userId,
    });
    vaultService.deleteConnectorToken(req.sessionContext!.sessionHash, String(doc._id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

assistantsRouter.post('/:id/test-connection', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      throw notFound('Assistant not found');
    }
    const doc = await AssistantModel.findOne({
      _id: id,
      $or: [{ userId: null }, { userId: req.sessionContext!.userId }],
    }).lean();
    if (!doc) {
      throw notFound('Assistant not found');
    }

    if (doc.type === 'builtin_demo') {
      const keyPresent = Boolean(
        vaultService.getProviderKey(
          req.sessionContext!.sessionHash,
          doc.provider as 'gemini' | 'groq' | 'openrouter'
        )
      );
      res.json({
        ok: keyPresent,
        type: 'builtin_demo',
        provider: doc.provider,
        model: doc.model ?? 'Unknown',
        message: keyPresent
          ? 'Provider key is present in session vault.'
          : `Provider key for "${doc.provider}" is missing from session vault.`,
      });
      return;
    }

    const config = (doc.configuration ?? {}) as {
      endpointUrl?: string;
      headers?: Record<string, string>;
      bodyTemplate?: unknown;
      responseExtractor?: string;
      authHeaderName?: string;
    };

    const connectorToken = vaultService.getConnectorToken(
      req.sessionContext!.sessionHash,
      String(doc._id)
    );

    try {
      const result = await callCustomHttpAssistant({
        endpointUrl: config.endpointUrl ?? '',
        headers: config.headers,
        bodyTemplate: config.bodyTemplate,
        responseExtractor: config.responseExtractor ?? 'reply',
        authMode: doc.authMode,
        authHeaderName: config.authHeaderName,
        connectorToken,
        messages: [{ role: 'user', content: 'Hello, connection test.' }],
        prompt: 'Hello, connection test.',
        conversationId: `test-${req.requestId}`,
      });
      res.json({
        ok: true,
        type: 'custom_http',
        replyPreview: result.text.slice(0, 200),
      });
    } catch (err) {
      if (err instanceof ProviderError) {
        res.json({
          ok: false,
          type: 'custom_http',
          errorKind: err.kind,
          message: err.message,
        });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});
