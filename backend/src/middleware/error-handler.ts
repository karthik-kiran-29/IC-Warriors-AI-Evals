import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { getLogger } from '../config/logger.js';
import { AppError, type ErrorEnvelope } from '../utils/errors.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ErrorEnvelope = {
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`,
      details: null,
      requestId: req.requestId ?? 'unknown',
    },
  };
  res.status(404).json(body);
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    const body: ErrorEnvelope = {
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
        requestId,
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ErrorEnvelope = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: err.flatten(),
        requestId,
      },
    };
    res.status(422).json(body);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    const body: ErrorEnvelope = {
      error: {
        code: 'BAD_REQUEST',
        message: 'Malformed JSON body',
        details: null,
        requestId,
      },
    };
    res.status(400).json(body);
    return;
  }

  if (
    err &&
    typeof err === 'object' &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    const body: ErrorEnvelope = {
      error: {
        code: 'CONFLICT',
        message: 'Resource already exists',
        details: null,
        requestId,
      },
    };
    res.status(409).json(body);
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    const body: ErrorEnvelope = {
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found',
        details: null,
        requestId,
      },
    };
    res.status(404).json(body);
    return;
  }

  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.too.large') {
    const body: ErrorEnvelope = {
      error: {
        code: 'BAD_REQUEST',
        message: 'Request body too large',
        details: null,
        requestId,
      },
    };
    res.status(400).json(body);
    return;
  }

  getLogger().error(
    { err, requestId, path: req.path, method: req.method },
    'Unhandled server error'
  );

  const body: ErrorEnvelope = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      details: null,
      requestId,
    },
  };
  res.status(500).json(body);
};
