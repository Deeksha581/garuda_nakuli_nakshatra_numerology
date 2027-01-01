import { createApp } from '../server/app.js';
import { getDb } from '../server/db.js';
import { recordActiveVisitor } from '../server/lib/active-visitors.js';

let app;

export default async function handler(req, res) {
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

  const database = getDb();
  if (database.ready) await database.ready;
  if (!app) app = createApp();
  return app(req, res);
}
