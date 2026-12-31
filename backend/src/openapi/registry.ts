import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { registerDomainOpenApiPaths } from './domain-paths.js';
import {
  loginSchema,
  registerSchema,
  userViewSchema,
} from '../modules/auth/auth.schemas.js';
import {
  deleteVaultKeysSchema,
  keyPresenceViewSchema,
  putConnectorTokenSchema,
  putVaultKeysSchema,
} from '../modules/vault/vault.schemas.js';
import {
  CATEGORIES,
  COMPARISON_LABELS,
  EVALUATION_STATUSES,
  OUTCOMES,
  PAUSE_REASONS,
  REGRESSION_RESULTS,
  REGRESSION_SCOPES,
  REVIEW_ACTIONS,
  RULE_TYPES,
  SCAN_STATUSES,
  SCAN_TYPES,
  SEVERITIES,
  VERIFICATION_STATUSES,
} from '../types/enums.js';

extendZodWithOpenApi(z);

export interface OpenApiRegistryExtension {
  (registry: OpenAPIRegistry): void;
}

const extensions: OpenApiRegistryExtension[] = [];

export function registerOpenApiExtension(ext: OpenApiRegistryExtension): void {
  extensions.push(ext);
}

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

  const errorEnvelopeSchema = registry.register(
    'ErrorEnvelope',
    z.object({
      error: z.object({
        code: z.string(),
        message: z.string(),
        details: z.unknown().nullable(),
        requestId: z.string(),
      }),
    })
  );

  const csrfResponseSchema = registry.register(
    'CsrfResponse',
    z.object({ csrfToken: z.string() })
  );

  registry.register('RegisterRequest', registerSchema);
  registry.register('LoginRequest', loginSchema);
  registry.register('UserView', userViewSchema);
  registry.register('PutVaultKeysRequest', putVaultKeysSchema);
  registry.register('DeleteVaultKeysRequest', z.object({ providers: z.array(z.string()).optional() }));
  registry.register('PutConnectorTokenRequest', putConnectorTokenSchema);
  registry.register('KeyPresenceView', keyPresenceViewSchema);

  // Domain enum exports for typed frontend models
  registry.register('Category', z.enum(CATEGORIES));
  registry.register('Severity', z.enum(SEVERITIES));
  registry.register('RuleType', z.enum(RULE_TYPES));
  registry.register('ScanType', z.enum(SCAN_TYPES));
  registry.register('ScanStatus', z.enum(SCAN_STATUSES));
  registry.register('PauseReason', z.enum(PAUSE_REASONS));
  registry.register('Outcome', z.enum(OUTCOMES));
  registry.register('EvaluationStatus', z.enum(EVALUATION_STATUSES));
  registry.register('VerificationStatus', z.enum(VERIFICATION_STATUSES));
  registry.register('RegressionResult', z.enum(REGRESSION_RESULTS));
  registry.register('RegressionScope', z.enum(REGRESSION_SCOPES));
  registry.register('ComparisonLabel', z.enum(COMPARISON_LABELS));
  registry.register('ReviewAction', z.enum(REVIEW_ACTIONS));

  // Health
  registry.registerPath({
    method: 'get',
    path: '/health',
    tags: ['System'],
    responses: {
      200: {
        description: 'Service health',
        content: {
          'application/json': {
            schema: z.object({ status: z.literal('ok') }),
          },
        },
      },
    },
  });

  // Auth routes
  registry.registerPath({
    method: 'get',
    path: '/api/auth/csrf',
    tags: ['Auth'],
    responses: {
      200: {
        description: 'Issued CSRF token',
        content: { 'application/json': { schema: csrfResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/auth/me',
    tags: ['Auth'],
    responses: {
      200: {
        description: 'Current user',
        content: {
          'application/json': {
            schema: z.object({ user: userViewSchema }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: errorEnvelopeSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/auth/register',
    tags: ['Auth'],
    request: {
      body: { content: { 'application/json': { schema: registerSchema } } },
    },
    responses: {
      201: {
        description: 'Registered user',
        content: {
          'application/json': {
            schema: z.object({ user: userViewSchema, csrfToken: z.string() }),
          },
        },
      },
      403: { description: 'CSRF failure', content: { 'application/json': { schema: errorEnvelopeSchema } } },
      409: { description: 'Duplicate email', content: { 'application/json': { schema: errorEnvelopeSchema } } },
      422: { description: 'Validation error', content: { 'application/json': { schema: errorEnvelopeSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/auth/login',
    tags: ['Auth'],
    request: {
      body: { content: { 'application/json': { schema: loginSchema } } },
    },
    responses: {
      200: {
        description: 'Authenticated user',
        content: {
          'application/json': {
            schema: z.object({ user: userViewSchema, csrfToken: z.string() }),
          },
        },
      },
      401: { description: 'Invalid credentials', content: { 'application/json': { schema: errorEnvelopeSchema } } },
      403: { description: 'CSRF failure', content: { 'application/json': { schema: errorEnvelopeSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/auth/logout',
    tags: ['Auth'],
    responses: {
      204: { description: 'Logged out' },
      403: { description: 'CSRF failure', content: { 'application/json': { schema: errorEnvelopeSchema } } },
    },
  });

  // Vault routes
  registry.registerPath({
    method: 'get',
    path: '/api/vault/keys',
    tags: ['Vault'],
    responses: {
      200: {
        description: 'Presence and validation status of provider keys',
        content: {
          'application/json': {
            schema: z.object({ keys: z.array(keyPresenceViewSchema) }),
          },
        },
      },
      401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeSchema } } },
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/vault/keys',
    tags: ['Vault'],
    request: {
      body: { content: { 'application/json': { schema: putVaultKeysSchema } } },
    },
    responses: {
      200: {
        description: 'Updated key presence',
        content: {
          'application/json': {
            schema: z.object({ keys: z.array(keyPresenceViewSchema) }),
          },
        },
      },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/vault/keys',
    tags: ['Vault'],
    request: {
      body: {
        required: false,
        content: { 'application/json': { schema: deleteVaultKeysSchema } },
      },
    },
    responses: {
      200: {
        description: 'Remaining key presence',
        content: {
          'application/json': {
            schema: z.object({ keys: z.array(keyPresenceViewSchema) }),
          },
        },
      },
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/vault/connectors/{assistantId}',
    tags: ['Vault'],
    request: {
      params: z.object({ assistantId: z.string() }),
      body: { content: { 'application/json': { schema: putConnectorTokenSchema } } },
    },
    responses: {
      200: {
        description: 'Connector token stored in ephemeral vault',
        content: {
          'application/json': {
            schema: z.object({
              assistantId: z.string(),
              present: z.boolean(),
              validationStatus: z.string(),
            }),
          },
        },
      },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/vault/connectors/{assistantId}',
    tags: ['Vault'],
    request: {
      params: z.object({ assistantId: z.string() }),
    },
    responses: {
      200: {
        description: 'Connector token removed',
        content: {
          'application/json': {
            schema: z.object({
              assistantId: z.string(),
              present: z.boolean(),
              validationStatus: z.string().nullable(),
            }),
          },
        },
      },
    },
  });

  for (const ext of extensions) {
    ext(registry);
  }
  registerDomainOpenApiPaths(registry);

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'BreakPoint AI Backend API',
      version: '1.0.0',
      description:
        'Adversarial testing, detection, human-verification and regression-comparison API for AI assistants. Single-instance deployment only (in-memory vault, TPM buckets, and circuit breakers).',
    },
    servers: [{ url: '/' }],
  });
}
