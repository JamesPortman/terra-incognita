// Daily keep-alive for the Upstash Redis database, called by the Vercel cron
// in vercel.json. Upstash archives a free database that goes a few weeks
// without commands (it warned on 29 Nov 2026), and rooms are the only thing
// that touch Redis, so a quiet spell would take live rooms offline until the
// database was restored. One write a day keeps it active.
//
// Vercel sends `Authorization: Bearer $CRON_SECRET` on cron requests when the
// variable is set. Without it the endpoint refuses (fails closed), so nobody
// else can spend the database's command allowance through it.
const { getStore } = require('./_lib/store.js');
const { sendJSON, fail } = require('./_lib/rooms.js');
const { tokenMatches } = require('./_lib/auth.js');

const KEY = 'keepalive';
const TTL_SEC = 3 * 24 * 3600; // outlives a missed day, never accumulates

module.exports = async (req, res) => {
  if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', 'method not allowed');
  const expected = process.env.CRON_SECRET;
  if (!expected) return fail(res, 503, 'cron_not_configured', 'cron is not configured');
  const auth = req.headers?.authorization;
  const given = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!tokenMatches(given, expected)) return fail(res, 401, 'unauthorized', 'unauthorized');

  const at = new Date().toISOString();
  await getStore().setJSON(KEY, { at }, TTL_SEC);
  sendJSON(res, 200, { ok: true, at });
};

module.exports.KEY = KEY;
