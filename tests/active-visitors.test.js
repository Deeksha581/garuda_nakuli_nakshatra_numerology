import test from 'node:test';
import assert from 'node:assert/strict';
import { getActiveVisitorStats, recordActiveVisitor } from '../server/lib/active-visitors.js';

test('active visitor fallback sanitizes page paths and expires sessions after 60 seconds', async () => {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const originalNow = Date.now;
  let now = originalNow();
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  Date.now = () => now;

  try {
    await recordActiveVisitor('active-session-001', '/services?email=private');
    let stats = await getActiveVisitorStats();
    assert.equal(stats.activeVisitors, 1);
    assert.deepEqual(stats.pages, [{ page: '/services', count: 1 }]);
    assert.equal(stats.storage, 'memory-fallback');

    now += 60_001;
    stats = await getActiveVisitorStats();
    assert.equal(stats.activeVisitors, 0);
    assert.deepEqual(stats.pages, []);
  } finally {
    Date.now = originalNow;
    if (redisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = redisUrl;
    if (redisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = redisToken;
  }
});
