import { expect, test } from 'vitest';
import { app } from './app';

test('health check answers', async () => {
  const response = await app.request('/api/health');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

test('unknown API paths return JSON, not the web page', async () => {
  const response = await app.request('/api/nope');
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'Not found' });
});
