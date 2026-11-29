// The keep-alive cron: only Vercel's cron (holding CRON_SECRET) may call it,
// and a successful call writes one short-lived key. Runs on the file store.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import keepalive from '../api/keepalive.js';
import storeMod from '../api/_lib/store.js';

const store = storeMod.getStore();

function mockRes() {
  return {
    code: null,
    body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; },
  };
}

async function call(authorization, method = 'GET') {
  const res = mockRes();
  const headers = authorization === undefined ? {} : { authorization };
  await keepalive({ method, headers }, res);
  return res;
}

describe('keepalive', () => {
  const OLD = process.env.CRON_SECRET;
  beforeEach(async () => {
    process.env.CRON_SECRET = 'cron-test-secret';
    await store.del(keepalive.KEY);
  });
  afterEach(async () => {
    if (OLD === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = OLD;
    await store.del(keepalive.KEY);
  });

  it('writes the keep-alive key for the cron', async () => {
    const res = await call('Bearer cron-test-secret');
    expect(res.code).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(await store.getJSON(keepalive.KEY)).toEqual({ at: res.body.at });
  });

  it('refuses when CRON_SECRET is not configured, and writes nothing', async () => {
    delete process.env.CRON_SECRET;
    expect((await call('Bearer ')).code).toBe(503);
    expect((await call(undefined)).code).toBe(503);
    expect(await store.getJSON(keepalive.KEY)).toBeNull();
  });

  it('refuses a missing, wrong or malformed secret, and writes nothing', async () => {
    expect((await call(undefined)).code).toBe(401);
    expect((await call('Bearer wrong')).code).toBe(401);
    expect((await call('cron-test-secret')).code).toBe(401); // no Bearer prefix
    expect((await call('Basic cron-test-secret')).code).toBe(401);
    expect((await call(['Bearer cron-test-secret'])).code).toBe(401);
    expect(await store.getJSON(keepalive.KEY)).toBeNull();
  });

  it('only answers GET', async () => {
    expect((await call('Bearer cron-test-secret', 'POST')).code).toBe(405);
    expect(await store.getJSON(keepalive.KEY)).toBeNull();
  });
});
