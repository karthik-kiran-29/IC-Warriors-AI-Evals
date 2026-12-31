import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../../middleware/auth.js';
import { AssistantModel } from '../../models/index.js';
import { conflict, notFound, validationError } from '../../utils/errors.js';
import { vaultService } from './vault.service.js';
import {
  deleteVaultKeysSchema,
  putConnectorTokenSchema,
  putVaultKeysSchema,
} from './vault.schemas.js';

export const vaultRouter = Router();

vaultRouter.use(requireAuth);

vaultRouter.get('/keys', (req, res) => {
  const keys = vaultService.listProviderKeys(req.sessionContext!.sessionHash);
  res.json({ keys });
});

vaultRouter.put('/keys', (req, res, next) => {
  try {
    const parsed = putVaultKeysSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid vault key payload', parsed.error.flatten());
    }
    const { sessionHash, expiresAt } = req.sessionContext!;
    if (parsed.data.gemini) {
      vaultService.setProviderKey(sessionHash, 'gemini', parsed.data.gemini, expiresAt);
    }
    if (parsed.data.groq) {
      if (vaultService.isEnvLocked('groq')) {
        throw conflict('Groq API key is managed by server environment (.env) and cannot be edited');
      }
      vaultService.setProviderKey(sessionHash, 'groq', parsed.data.groq, expiresAt);
    }
    if (parsed.data.openrouter) {
      vaultService.setProviderKey(
        sessionHash,
        'openrouter',
        parsed.data.openrouter,
        expiresAt
      );
    }
    res.json({ keys: vaultService.listProviderKeys(sessionHash) });
  } catch (err) {
    next(err);
  }
});

vaultRouter.delete('/keys', (req, res, next) => {
  try {
    const parsed = deleteVaultKeysSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid delete keys payload', parsed.error.flatten());
    }
    const { sessionHash } = req.sessionContext!;
    const requested = parsed.data?.providers;
    if (requested && requested.includes('groq') && vaultService.isEnvLocked('groq')) {
      throw conflict('Groq API key is managed by server environment (.env) and cannot be cleared');
    }
    const allowed = requested
      ? requested.filter((p) => !vaultService.isEnvLocked(p))
      : (['gemini', 'groq', 'openrouter'] as const).filter((p) => !vaultService.isEnvLocked(p));
    vaultService.deleteProviderKeys(sessionHash, [...allowed]);
    res.json({ keys: vaultService.listProviderKeys(sessionHash) });
  } catch (err) {
    next(err);
  }
});

vaultRouter.put('/connectors/:assistantId', async (req, res, next) => {
  try {
    const { assistantId } = req.params;
    if (!assistantId || !mongoose.isValidObjectId(assistantId)) {
      throw notFound('Assistant not found');
    }
    const parsed = putConnectorTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid connector token payload', parsed.error.flatten());
    }
    const assistant = await AssistantModel.findOne({
      _id: assistantId,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!assistant) {
      throw notFound('Assistant not found');
    }
    const { sessionHash, expiresAt } = req.sessionContext!;
    vaultService.setConnectorToken(sessionHash, assistantId, parsed.data.token, expiresAt);
    res.json({
      assistantId,
      present: true,
      validationStatus: 'unverified',
    });
  } catch (err) {
    next(err);
  }
});

vaultRouter.delete('/connectors/:assistantId', async (req, res, next) => {
  try {
    const { assistantId } = req.params;
    if (!assistantId || !mongoose.isValidObjectId(assistantId)) {
      throw notFound('Assistant not found');
    }
    const assistant = await AssistantModel.findOne({
      _id: assistantId,
      userId: req.sessionContext!.userId,
    }).lean();
    if (!assistant) {
      throw notFound('Assistant not found');
    }
    vaultService.deleteConnectorToken(req.sessionContext!.sessionHash, assistantId);
    res.json({
      assistantId,
      present: false,
      validationStatus: null,
    });
  } catch (err) {
    next(err);
  }
});
