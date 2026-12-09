import db from '../database/db.js';

export function getHealth(req, res) {
  let database = 'connected';

  try {
    db.prepare('SELECT 1').get();
  } catch (err) {
    database = 'disconnected';
  }

  const ok = database === 'connected';

  res.status(ok ? 200 : 503).json({
    status: ok ? 'ok' : 'error',
    database,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
