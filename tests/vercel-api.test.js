import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../api/[...path].js';

test('Vercel SPA fallback leaves API routes available to functions', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const [spaRewrite] = config.rewrites;
  const sourcePattern = spaRewrite.source.match(/^\/:path\((.*)\)$/);
  assert.ok(sourcePattern, 'SPA rewrite should use a named path pattern');
  const matchesSpaFallback = new RegExp(`^/${sourcePattern[1]}$`);

  assert.equal(spaRewrite.destination, '/index.html');
  assert.equal(matchesSpaFallback.test('/admin'), true);
  assert.equal(matchesSpaFallback.test('/api'), false);
  assert.equal(matchesSpaFallback.test('/api/heartbeat'), false);
});

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('Vercel catch-all serves heartbeat without requiring a database', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  process.env.NODE_ENV = 'production';
  delete process.env.DATABASE_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;

  try {
    const response = createResponse();
    await handler({
      method: 'POST',
      url: '/api/heartbeat',
      body: { sessionId: 'vercel-session-001', page: '/blog' },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { recorded: true, storage: 'memory-fallback' });
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalRedisUrl;
    if (originalRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalRedisToken;
  }
});

test('Vercel catch-all explains missing persistent storage instead of returning a missing route', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.NODE_ENV = 'production';
  delete process.env.DATABASE_URL;

  try {
    const response = createResponse();
    await handler({ method: 'GET', url: '/api/admin/dashboard' }, response);
    assert.equal(response.statusCode, 503);
    assert.match(response.body.error, /DATABASE_URL/);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  }
});
