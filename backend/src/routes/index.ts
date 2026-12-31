import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { vaultRouter } from '../modules/vault/vault.routes.js';
import { assistantsRouter } from '../modules/assistants/assistants.routes.js';
import { policiesRouter } from '../modules/policies/policies.routes.js';
import { scansRouter } from '../modules/scans/scans.routes.js';
import { findingsRouter } from '../modules/findings/findings.routes.js';
import { regressionRouter } from '../modules/regression/regression.routes.js';

export function buildApiRouter(): Router {
  const router = Router();
  router.use('/auth', authRouter);
  router.use('/vault', vaultRouter);
  router.use('/assistants', assistantsRouter);
  router.use('/policies', policiesRouter);
  router.use('/scans', scansRouter);
  router.use('/findings', findingsRouter);
  router.use('/regression-tests', regressionRouter);
  return router;
}
