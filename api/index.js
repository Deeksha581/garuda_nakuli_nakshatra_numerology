import { recordActiveVisitor } from '../server/lib/active-visitors.js';

let appPromise;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const [{ createApp }, { getDb }] = await Promise.all([
        import('../server/app.js'),
        import('../server/db.js'),
      ]);
      const database = getDb();
      if (database.ready) await database.ready;
      return createApp();
    })();
  }

  try {
    return await appPromise;
  } catch (error) {
    appPromise = null;
    throw error;
  }
}

function restoreApiPathFromRewrite(req) {
  const requestUrl = new URL(req.url || '/', 'http://vercel.local');
  if (requestUrl.pathname !== '/api') return;

  const rewrittenPath = req.query?._vercel_path ?? requestUrl.searchParams.get('_vercel_path');
  if (rewrittenPath === undefined || rewrittenPath === null) return;

  const routePath = (Array.isArray(rewrittenPath) ? rewrittenPath.join('/') : String(rewrittenPath))
    .replace(/^\/+/, '');
  const segments = routePath.split('/').filter(Boolean);
  if (!segments.length || segments.some((segment) => segment === '.' || segment === '..')) {
    return false;
  }

  requestUrl.searchParams.delete('_vercel_path');
  req.url = `/api/${segments.join('/')}${requestUrl.search}`;
  return true;
}

export default async function handler(req, res) {
  const restored = restoreApiPathFromRewrite(req);
  if (restored === false) {
    return res.status(400).json({ error: 'Invalid API route.' });
  }

  const path = String(req.url || '').split('?', 1)[0];
  if (req.method === 'POST' && path === '/api/heartbeat') {
    const sessionId = String(req.body?.sessionId || '');
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(sessionId)) {
      return res.status(400).json({ error: 'A valid anonymous session ID is required.' });
    }
    try {
      const { storage } = await recordActiveVisitor(sessionId, req.body?.page);
      return res.status(200).json({ recorded: true, storage });
    } catch (error) {
      console.error('Unable to record active visitor heartbeat:', error);
      return res.status(503).json({ error: 'Live visitor tracking is temporarily unavailable.' });
    }
  }

  if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
    return res.status(503).json({
      error: 'Persistent API storage is not configured. Add DATABASE_URL to the Vercel project environment.',
    });
  }

  try {
    const app = await getApp();
    return app(req, res);
  } catch (error) {
    console.error('Unable to initialize the Vercel API application:', error);
    return res.status(503).json({ error: 'The API service could not be initialized. Check the Vercel function logs.' });
  }
}
