import request from 'supertest';
import type { Express } from 'express';

export interface AuthClient {
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  userId: string;
  email: string;
}

export async function getCsrf(
  agent: ReturnType<typeof request.agent>
): Promise<string> {
  const res = await agent.get('/api/auth/csrf').expect(200);
  return res.body.csrfToken as string;
}

export async function registerAndAuth(
  app: Express,
  email: string,
  password = 'StrongPassword123!'
): Promise<AuthClient> {
  const agent = request.agent(app);
  const csrf1 = await getCsrf(agent);
  const res = await agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', csrf1)
    .send({ email, password })
    .expect(201);
  return {
    agent,
    csrfToken: res.body.csrfToken as string,
    userId: res.body.user.id as string,
    email: res.body.user.email as string,
  };
}
