const ACTIVE_VISITORS_KEY = 'nakuli:active-visitors';
const ACTIVE_VISITOR_PAGES_KEY = 'nakuli:active-visitor-pages';
const ACTIVE_WINDOW_MS = 60_000;
const fallbackVisitors = new Map();

function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) return null;
  if (!url || !token) {
    throw new Error('Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required.');
  }
  return { url: url.replace(/\/$/, ''), token };
}

async function runRedisPipeline(commands) {
  const config = getRedisConfig();
  if (!config) throw new Error('Upstash Redis is not configured.');

  const response = await fetch(`${config.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  const results = await response.json();
  if (!response.ok || !Array.isArray(results)) {
    throw new Error('Upstash Redis request failed.');
  }
  const error = results.find((result) => result.error);
  if (error) throw new Error(`Upstash Redis request failed: ${error.error}`);
  return results.map((result) => result.result);
}

function cleanPagePath(page) {
  const safePath = String(page || '/').split(/[?#]/, 1)[0].slice(0, 160);
  return safePath.startsWith('/') ? safePath : '/';
}

export async function recordActiveVisitor(sessionId, page) {
  const pagePath = cleanPagePath(page);
  const now = Date.now();
  const config = getRedisConfig();
  if (config) {
    await runRedisPipeline([
      ['ZADD', ACTIVE_VISITORS_KEY, String(now), sessionId],
      ['HSET', ACTIVE_VISITOR_PAGES_KEY, sessionId, pagePath],
      ['EXPIRE', ACTIVE_VISITORS_KEY, '120'],
      ['EXPIRE', ACTIVE_VISITOR_PAGES_KEY, '120'],
    ]);
    return { storage: 'upstash' };
  }

  for (const [id, visitor] of fallbackVisitors) {
    if (now - visitor.lastSeen > ACTIVE_WINDOW_MS) fallbackVisitors.delete(id);
  }
  fallbackVisitors.set(sessionId, { page: pagePath, lastSeen: now });
  return { storage: 'memory-fallback' };
}

export async function getActiveVisitorStats() {
  const now = Date.now();
  const cutoff = now - ACTIVE_WINDOW_MS;
  const config = getRedisConfig();
  let visitors;
  let storage;

  if (config) {
    const [expiredIds] = await runRedisPipeline([
      ['ZRANGEBYSCORE', ACTIVE_VISITORS_KEY, '-inf', String(cutoff)],
      ['ZREMRANGEBYSCORE', ACTIVE_VISITORS_KEY, '-inf', String(cutoff)],
    ]);
    for (let offset = 0; offset < expiredIds.length; offset += 500) {
      await runRedisPipeline([
        ['HDEL', ACTIVE_VISITOR_PAGES_KEY, ...expiredIds.slice(offset, offset + 500)],
      ]);
    }
    const [ids, rawPages] = await runRedisPipeline([
      ['ZRANGE', ACTIVE_VISITORS_KEY, '0', '-1'],
      ['HGETALL', ACTIVE_VISITOR_PAGES_KEY],
    ]);
    const pageById = new Map();
    for (let index = 0; index < rawPages.length; index += 2) {
      pageById.set(rawPages[index], rawPages[index + 1]);
    }
    visitors = ids.map((id) => ({ page: cleanPagePath(pageById.get(id)) }));
    storage = 'upstash';
  } else {
    for (const [id, visitor] of fallbackVisitors) {
      if (now - visitor.lastSeen > ACTIVE_WINDOW_MS) fallbackVisitors.delete(id);
    }
    visitors = Array.from(fallbackVisitors.values());
    storage = 'memory-fallback';
  }

  const pages = new Map();
  for (const visitor of visitors) {
    pages.set(visitor.page, (pages.get(visitor.page) || 0) + 1);
  }

  return {
    activeVisitors: visitors.length,
    pages: Array.from(pages, ([page, count]) => ({ page, count }))
      .sort((left, right) => right.count - left.count || left.page.localeCompare(right.page)),
    storage,
    checkedAt: new Date(now).toISOString(),
  };
}
