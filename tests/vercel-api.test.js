import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../api/index.js';

test('Vercel SPA fallback leaves API routes available to functions', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const [apiRewrite, spaRewrite] = config.rewrites;
  const sourcePattern = spaRewrite.source.match(/^\/:path\((.*)\)$/);
  assert.ok(sourcePattern, 'SPA rewrite should use a named path pattern');
  const matchesSpaFallback = new RegExp(`^/${sourcePattern[1]}$`);

  assert.equal(apiRewrite.destination, '/api?_vercel_path=:path*');
  assert.equal(apiRewrite.source, '/api/:path((?!kundali/match$).*)');
  assert.equal(spaRewrite.destination, '/index.html');
  assert.equal(matchesSpaFallback.test('/admin'), true);
  assert.equal(matchesSpaFallback.test('/api'), false);
  assert.equal(matchesSpaFallback.test('/api/heartbeat'), false);
});

test('Vercel API entrypoint restores the rewritten route before handling it', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  process.env.NODE_ENV = 'production';
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;

  try {
    const response = createResponse();
    await handler({
      method: 'POST',
      url: '/api?_vercel_path=heartbeat&source=spa',
      query: { _vercel_path: 'heartbeat', source: 'spa' },
      body: { sessionId: 'rewritten-session-001', page: '/admin' },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { recorded: true, storage: 'memory-fallback' });
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalRedisUrl;
    if (originalRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalRedisToken;
  }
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

test('Vercel API entrypoint serves heartbeat without requiring a database', async () => {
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

test('Vercel API entrypoint explains missing persistent storage', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.NODE_ENV = 'production';
  delete process.env.DATABASE_URL;

  try {
    const response = createResponse();
    await handler({
      method: 'GET',
      url: '/api?_vercel_path=admin/dashboard',
      query: { _vercel_path: 'admin/dashboard' },
    }, response);
    assert.equal(response.statusCode, 503);
    assert.match(response.body.error, /DATABASE_URL/);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  }
});
