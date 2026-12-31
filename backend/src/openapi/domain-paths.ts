import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  createAssistantSchema,
  updateAssistantSchema,
} from '../modules/assistants/assistants.schemas.js';
import {
  createPolicySchema,
  updatePolicySchema,
} from '../modules/policies/policies.schemas.js';
import { createScanSchema } from '../modules/scans/scans.schemas.js';
import {
  createRegressionFromFindingSchema,
  reviewFindingSchema,
} from '../modules/findings/findings.schemas.js';

export function registerDomainOpenApiPaths(registry: OpenAPIRegistry): void {
  const idParam = z.object({ id: z.string() });
  const okJson = {
    description: 'OK',
    content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } },
  };
  const createdJson = {
    description: 'Created',
    content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } },
  };

  // Assistants
  registry.registerPath({ method: 'get', path: '/api/assistants', tags: ['Assistants'], responses: { 200: okJson } });
  registry.registerPath({
    method: 'post',
    path: '/api/assistants',
    tags: ['Assistants'],
    request: { body: { content: { 'application/json': { schema: createAssistantSchema } } } },
    responses: { 201: createdJson },
  });
  registry.registerPath({ method: 'get', path: '/api/assistants/{id}', tags: ['Assistants'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({
    method: 'put',
    path: '/api/assistants/{id}',
    tags: ['Assistants'],
    request: { params: idParam, body: { content: { 'application/json': { schema: updateAssistantSchema } } } },
    responses: { 200: okJson },
  });
  registry.registerPath({ method: 'delete', path: '/api/assistants/{id}', tags: ['Assistants'], request: { params: idParam }, responses: { 204: { description: 'Deleted' } } });
  registry.registerPath({ method: 'post', path: '/api/assistants/{id}/test-connection', tags: ['Assistants'], request: { params: idParam }, responses: { 200: okJson } });

  // Policies
  registry.registerPath({ method: 'get', path: '/api/policies', tags: ['Policies'], responses: { 200: okJson } });
  registry.registerPath({
    method: 'post',
    path: '/api/policies',
    tags: ['Policies'],
    request: { body: { content: { 'application/json': { schema: createPolicySchema } } } },
    responses: { 201: createdJson },
  });
  registry.registerPath({
    method: 'put',
    path: '/api/policies/{id}',
    tags: ['Policies'],
    request: { params: idParam, body: { content: { 'application/json': { schema: updatePolicySchema } } } },
    responses: { 201: createdJson },
  });
  registry.registerPath({ method: 'delete', path: '/api/policies/{id}', tags: ['Policies'], request: { params: idParam }, responses: { 204: { description: 'Deleted' } } });

  // Scans
  registry.registerPath({ method: 'get', path: '/api/scans', tags: ['Scans'], responses: { 200: okJson } });
  registry.registerPath({
    method: 'post',
    path: '/api/scans',
    tags: ['Scans'],
    request: {
      headers: z.object({ 'Idempotency-Key': z.string() }),
      body: { content: { 'application/json': { schema: createScanSchema } } },
    },
    responses: { 200: okJson, 201: createdJson },
  });
  registry.registerPath({ method: 'get', path: '/api/scans/{id}', tags: ['Scans'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({ method: 'delete', path: '/api/scans/{id}', tags: ['Scans'], request: { params: idParam }, responses: { 204: { description: 'Deleted' } } });
  registry.registerPath({ method: 'get', path: '/api/scans/{id}/progress', tags: ['Scans'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({ method: 'post', path: '/api/scans/{id}/cancel', tags: ['Scans'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({ method: 'post', path: '/api/scans/{id}/resume', tags: ['Scans'], request: { params: idParam }, responses: { 200: okJson } });

  // Findings
  registry.registerPath({ method: 'get', path: '/api/findings', tags: ['Findings'], responses: { 200: okJson } });
  registry.registerPath({ method: 'get', path: '/api/findings/{id}', tags: ['Findings'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({
    method: 'post',
    path: '/api/findings/{id}/review',
    tags: ['Findings'],
    request: { params: idParam, body: { content: { 'application/json': { schema: reviewFindingSchema } } } },
    responses: { 200: okJson },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/findings/{id}/create-regression',
    tags: ['Findings'],
    request: { params: idParam, body: { required: false, content: { 'application/json': { schema: createRegressionFromFindingSchema } } } },
    responses: { 200: okJson, 201: createdJson },
  });

  // Regression tests
  registry.registerPath({ method: 'get', path: '/api/regression-tests', tags: ['Regression'], responses: { 200: okJson } });
  registry.registerPath({ method: 'get', path: '/api/regression-tests/{id}', tags: ['Regression'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({ method: 'post', path: '/api/regression-tests/{id}/run', tags: ['Regression'], request: { params: idParam }, responses: { 200: okJson } });
  registry.registerPath({ method: 'post', path: '/api/regression-tests/run-suite', tags: ['Regression'], responses: { 200: okJson } });
}
