'use strict';

// End-to-end tests: a real HTTP server, called exactly the way the React frontend calls it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');

// A 1-hour window means a test never straddles a window boundary by accident.
const HOUR = 3600000;

async function boot(opts = {}) {
  const { server, state } = createApp(opts);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, json: await res.json() };
  };
  return { base, call, state, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}

test('health, products, config match what the frontend reads', async () => {
  const app = await boot();
  const h = await app.call('GET', '/api/health');
  assert.equal(h.json.database.engine, 'json-file');

  const p = await app.call('GET', '/api/products');
  assert.equal(p.json.products.length, 6);
  const prod = p.json.products[0];
  for (const f of ['id', 'name', 'category', 'description', 'image', 'badge', 'flashPrice', 'originalPrice', 'discountPercent', 'stockAvailable', 'acceptedOrders']) {
    assert.ok(prod[f] !== undefined, `product.${f} missing`);
  }

  const c = await app.call('GET', '/api/config');
  assert.equal(c.json.config.algorithm, 'fixed-window');
  assert.equal(c.json.config.limit, 5);
  assert.equal(c.json.config.windowMs, 10000);
  assert.ok(c.json.config.algorithms['token-bucket'].capacity);
  await app.close();
});

test('policy activation: validation + switching + token-bucket config shape', async () => {
  const app = await boot();
  assert.equal((await app.call('POST', '/api/policy/activate', { algorithm: 'nope' })).status, 400);
  assert.equal((await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 0, windowMs: 1000 })).status, 400);
  assert.equal((await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 3, windowMs: 50 })).status, 400);
  assert.equal((await app.call('POST', '/api/policy/activate', { algorithm: 'token-bucket', capacity: 5, refillRatePerSec: 0 })).status, 400);

  const ok = await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 3, windowMs: 20000 });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.activeAlgorithm, 'fixed-window');
  assert.equal((await app.call('GET', '/api/config')).json.config.limit, 3);

  await app.call('POST', '/api/policy/activate', { algorithm: 'token-bucket', capacity: 8, refillRatePerSec: 2 });
  const cfg = (await app.call('GET', '/api/config')).json.config;
  assert.equal(cfg.algorithm, 'token-bucket');
  assert.equal(cfg.limit, 8);
  assert.equal(cfg.refillRatePerSec, 2);
  assert.equal(cfg.windowMs, 4000); // never undefined, so the navbar never shows NaN
  await app.close();
});

test('purchase under Fixed Window: 200 x limit then 429 with the full response contract', async () => {
  const app = await boot();
  await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 3, windowMs: HOUR });
  const buy = (key) => app.call('POST', '/api/purchase', { clientId: 'shopper-1', productId: 'prod-101' }, { 'Idempotency-Key': key });

  for (let i = 1; i <= 3; i++) {
    const r = await buy(`k${i}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.allowed, true);
    assert.equal(r.json.decision, 'ALLOW');
    assert.equal(r.json.remaining, 3 - i);
    assert.equal(r.json.algorithm, 'fixed-window');
    assert.equal(r.json.product.id, 'prod-101');
    assert.equal(r.json.retryAfter, null);
  }
  const blocked = await buy('k4');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.allowed, false);
  assert.equal(blocked.json.decision, 'BLOCK');
  assert.equal(blocked.json.remaining, 0);
  assert.ok(blocked.json.retryAfterMs > 0);
  assert.ok(blocked.json.retryAfter > 0);
  assert.ok(blocked.headers.get('retry-after'));
  assert.ok(blocked.json.message);
  assert.ok(blocked.json.requestId);
  assert.equal(typeof blocked.json.responseTimeMs, 'number');

  // another shopper is unaffected
  const other = await app.call('POST', '/api/purchase', { clientId: 'shopper-2', productId: 'prod-101' });
  assert.equal(other.status, 200);
  await app.close();
});

test('idempotency: replaying a key returns the same result and is not counted twice', async () => {
  const app = await boot();
  await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 2, windowMs: HOUR });
  const body = { clientId: 'idem-1', productId: 'prod-102' };
  const first = await app.call('POST', '/api/purchase', body, { 'Idempotency-Key': 'same-key' });
  assert.equal(first.status, 200);
  for (let i = 0; i < 5; i++) {
    const again = await app.call('POST', '/api/purchase', body, { 'Idempotency-Key': 'same-key' });
    assert.equal(again.status, 200);
    assert.equal(again.json.requestId, first.json.requestId);
    assert.equal(again.json.replayed, true);
  }
  // the 5 replays consumed no quota: one more fresh request is still allowed (limit 2)
  const fresh = await app.call('POST', '/api/purchase', body, { 'Idempotency-Key': 'fresh-key' });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.json.remaining, 0);

  const logs = (await app.call('GET', '/api/logs?source=storefront')).json;
  assert.equal(logs.total, 2);
  const stock = (await app.call('GET', '/api/products')).json.products.find((p) => p.id === 'prod-102');
  assert.equal(stock.acceptedOrders, 2);

  // same key, different payload -> 422
  const clash = await app.call('POST', '/api/purchase', { clientId: 'idem-1', productId: 'prod-103' }, { 'Idempotency-Key': 'same-key' });
  assert.equal(clash.status, 422);
  await app.close();
});

test('a replayed 429 stays a 429', async () => {
  const app = await boot();
  await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 1, windowMs: HOUR });
  const body = { clientId: 'r429', productId: 'prod-101' };
  await app.call('POST', '/api/purchase', body, { 'Idempotency-Key': 'a' });
  const blocked = await app.call('POST', '/api/purchase', body, { 'Idempotency-Key': 'b' });
  const replay = await app.call('POST', '/api/purchase', body, { 'Idempotency-Key': 'b' });
  assert.equal(blocked.status, 429);
  assert.equal(replay.status, 429);
  assert.equal(replay.json.requestId, blocked.json.requestId);
  await app.close();
});

test('purchase validation', async () => {
  const app = await boot();
  assert.equal((await app.call('POST', '/api/purchase', { productId: 'prod-101' })).status, 400);
  assert.equal((await app.call('POST', '/api/purchase', { clientId: 'x', productId: 'nope' })).status, 404);
  assert.ok((await app.call('POST', '/api/purchase', { clientId: '', productId: 'prod-101' })).json.message);
  await app.close();
});

test('independent test: isolated counters, details.windowId/currentCount, does not change policy', async () => {
  const app = await boot();
  const payload = { clientId: 'fw-tester-1', productId: 'prod-101', limit: 2, windowMs: HOUR };
  const a = await app.call('POST', '/api/test/fixed-window', payload);
  const b = await app.call('POST', '/api/test/fixed-window', payload);
  const c = await app.call('POST', '/api/test/fixed-window', payload);
  assert.deepEqual([a.status, b.status, c.status], [200, 200, 429]);
  assert.equal(a.json.decision, 'ALLOW');
  assert.equal(c.json.decision, 'BLOCK');
  assert.equal(c.json.httpStatus, 429);
  assert.equal(c.json.limit, 2);
  assert.equal(c.json.details.currentCount, 2);
  assert.equal(typeof c.json.details.windowId, 'number');
  assert.equal(typeof c.json.responseTimeMs, 'number');

  // storefront is untouched by tests
  assert.equal((await app.call('GET', '/api/config')).json.config.algorithm, 'fixed-window');
  const sf = await app.call('GET', '/api/algorithms/fixed-window/state?scope=storefront&clientId=fw-tester-1');
  assert.equal(sf.json.activeClient, null);
  assert.equal((await app.call('POST', '/api/test/bogus', payload)).status, 404);
  assert.equal((await app.call('POST', '/api/test/fixed-window', { ...payload, limit: -1 })).status, 400);
  await app.close();
});

test('state endpoint returns what the Fixed Window page needs', async () => {
  const app = await boot();
  await app.call('POST', '/api/test/fixed-window', { clientId: 'st-1', limit: 4, windowMs: HOUR });
  await app.call('POST', '/api/test/fixed-window', { clientId: 'st-1', limit: 4, windowMs: HOUR });
  const s = (await app.call('GET', '/api/algorithms/fixed-window/state?scope=test&clientId=st-1')).json;
  assert.equal(s.globalActiveAlgorithm, 'fixed-window');
  assert.equal(s.config.limit, 4);
  assert.equal(s.config.windowMs, HOUR);
  assert.equal(s.activeClient.currentCount, 2);
  assert.equal(s.activeClient.windowId, Math.floor(Date.now() / HOUR));
  assert.equal(s.clients.length, 1);
  await app.close();
});

test('simulate: Fixed Window burst gives 5 allowed then blocked, repeatable runs', async () => {
  const app = await boot();
  const req = { clientId: 'sim-1', productId: 'prod-101', algorithm: 'fixed-window', limit: 5, windowMs: HOUR, requestCount: 12, delayMs: 0 };
  for (let run = 0; run < 2; run++) {
    const r = await app.call('POST', '/api/simulate', req);
    assert.equal(r.status, 200);
    assert.equal(r.json.summary.totalRequests, 12);
    assert.equal(r.json.summary.allowedCount, 5);
    assert.equal(r.json.summary.blockedCount, 7);
    assert.equal(r.json.summary.successRate, 41.7);
    assert.equal(r.json.summary.algorithm, 'fixed-window');
    assert.equal(r.json.summary.limit, 5);
    assert.equal(r.json.summary.windowMs, HOUR);
    assert.equal(r.json.results.length, 12);
    const ids = new Set(r.json.results.map((x) => x.requestId));
    assert.equal(ids.size, 12, 'requestId must be unique (React keys)');
    assert.equal(r.json.results[5].decision, 'BLOCK');
    assert.equal(r.json.results[5].httpStatus, 429);
  }
  assert.equal((await app.call('POST', '/api/simulate', { ...req, requestCount: 201 })).status, 400);
  assert.equal((await app.call('POST', '/api/simulate', { ...req, requestCount: 200, delayMs: 2000 })).status, 400);
  assert.equal((await app.call('POST', '/api/simulate', { ...req, algorithm: 'x' })).status, 400);
  await app.close();
});

test('simulate boundary demo against the live server: delayed requests across a window edge', async () => {
  const app = await boot();
  // 1s window; 3 quick requests, wait for the next window, 3 more -> Fixed Window allows all 6
  const t = Date.now();
  const toNext = 1000 - (t % 1000);
  const wait = toNext < 150 ? toNext + 1000 : toNext; // avoid starting right on an edge
  await new Promise((r) => setTimeout(r, Math.max(0, wait - 100)));
  const r = await app.call('POST', '/api/simulate', { clientId: 'edge', algorithm: 'fixed-window', limit: 3, windowMs: 1000, requestCount: 6, delayMs: 60 });
  assert.equal(r.status, 200);
  assert.ok(r.json.summary.allowedCount >= 4, `expected a boundary burst, got ${r.json.summary.allowedCount} allowed`);
  await app.close();
});

test('sliding window and token bucket reference algorithms run through the same endpoints', async () => {
  const app = await boot();
  const sw = await app.call('POST', '/api/simulate', { clientId: 'sw', algorithm: 'sliding-window', limit: 5, windowMs: HOUR, requestCount: 8, delayMs: 0 });
  assert.equal(sw.json.summary.allowedCount, 5);
  const tb = await app.call('POST', '/api/simulate', { clientId: 'tb', algorithm: 'token-bucket', limit: 5, windowMs: HOUR, requestCount: 8, delayMs: 0 });
  assert.equal(tb.json.summary.allowedCount, 5);
  assert.equal(tb.json.summary.capacity, 5);

  const swState = (await app.call('GET', '/api/sliding-window-state?clientId=sw&scope=test')).json;
  assert.equal(swState.activeClient.currentCount, 5);
  assert.equal(swState.activeClient.windowDurationMs, HOUR);
  assert.ok(Array.isArray(swState.clients));
  const tbState = (await app.call('GET', '/api/algorithms/token-bucket/state?clientId=tb&scope=test')).json;
  assert.ok(tbState.activeClient.tokensAvailable < 1);
  assert.equal(tbState.activeClient.capacity, 5);

  const tbProbe = await app.call('POST', '/api/test/token-bucket', { clientId: 'tbp', productId: 'prod-101', capacity: 2, refillRatePerSec: 0.001 });
  assert.equal(tbProbe.json.details.capacity, 2);
  assert.ok('refilledTokens' in tbProbe.json.details && 'elapsedMs' in tbProbe.json.details);
  const swProbe = await app.call('POST', '/api/test/sliding-window', { clientId: 'swp', productId: 'prod-101', limit: 3, windowMs: HOUR });
  assert.ok('weightedCount' in swProbe.json.details);
  await app.close();
});

test('dashboard and logs reflect real traffic', async () => {
  const app = await boot();
  await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 2, windowMs: HOUR });
  for (let i = 0; i < 4; i++) await app.call('POST', '/api/purchase', { clientId: 'dash-1', productId: 'prod-101' }, { 'Idempotency-Key': `d${i}` });
  await app.call('POST', '/api/test/fixed-window', { clientId: 'tester', limit: 1, windowMs: HOUR });

  const d = (await app.call('GET', '/api/dashboard')).json;
  assert.equal(d.selectedAlgorithm, 'fixed-window');
  assert.equal(d.totalRequests, 5);
  assert.equal(d.allowedRequests, 3);
  assert.equal(d.blockedRequests, 2);
  assert.equal(d.successRate, 60);
  assert.deepEqual(d.storefrontStats, { total: 4, allowed: 2, blocked: 2 });
  assert.deepEqual(d.testStats, { total: 1, allowed: 1, blocked: 0 });
  assert.equal(d.algorithmBreakdown.length, 3);
  assert.deepEqual(d.algorithmBreakdown.find((a) => a.algorithm === 'fixed-window'), { algorithm: 'fixed-window', total: 5, allowed: 3, blocked: 2 });
  assert.equal(d.algorithmBreakdown.find((a) => a.algorithm === 'token-bucket').total, 0);
  assert.equal(d.recentActivity.length, 5);
  assert.equal(d.recentActivity[0].clientId, 'tester'); // newest first
  const c = d.clientStats.find((x) => x.clientId === 'dash-1');
  assert.equal(c.total, 4);
  assert.equal(c.successRate, 50);
  assert.equal(c.lastAlgorithm, 'fixed-window');
  assert.equal(typeof c.lastSeen, 'number');

  const blockedLogs = (await app.call('GET', '/api/logs?decision=BLOCK&algorithm=ALL&source=ALL&search=&sort=newest')).json;
  assert.equal(blockedLogs.total, 2);
  assert.ok(blockedLogs.logs.every((l) => l.decision === 'BLOCK' && l.httpStatus === 429));
  assert.equal((await app.call('GET', '/api/logs?source=test')).json.total, 1);
  assert.equal((await app.call('GET', '/api/logs?search=dash-1')).json.total, 4);
  assert.equal((await app.call('GET', '/api/logs?search=d2')).json.logs[0].idempotencyKey, 'd2');
  const oldest = (await app.call('GET', '/api/logs?sort=oldest')).json.logs;
  assert.equal(oldest[0].clientId, 'dash-1');
  const log = oldest[0];
  for (const f of ['requestId', 'source', 'clientId', 'productId', 'productName', 'algorithm', 'decision', 'httpStatus', 'responseTimeMs', 'timestamp']) {
    assert.ok(log[f] !== undefined, `log.${f} missing`);
  }
  await app.close();
});

test('reset clears counters, logs, stock; keeps the policy', async () => {
  const app = await boot();
  await app.call('POST', '/api/policy/activate', { algorithm: 'fixed-window', limit: 1, windowMs: HOUR });
  await app.call('POST', '/api/purchase', { clientId: 'z', productId: 'prod-101' });
  assert.equal((await app.call('POST', '/api/purchase', { clientId: 'z', productId: 'prod-101' })).status, 429);
  assert.equal((await app.call('POST', '/api/reset')).status, 200);
  assert.equal((await app.call('GET', '/api/dashboard')).json.totalRequests, 0);
  assert.equal((await app.call('POST', '/api/purchase', { clientId: 'z', productId: 'prod-101' })).status, 200);
  assert.equal((await app.call('GET', '/api/config')).json.config.limit, 1);
  await app.close();
});

test('policy and logs survive a restart (JSON file persistence)', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fs-')), 'state.json');
  let app = await boot({ dataFile: file });
  await app.call('POST', '/api/policy/activate', { algorithm: 'token-bucket', capacity: 9, refillRatePerSec: 3 });
  await app.call('POST', '/api/purchase', { clientId: 'persist', productId: 'prod-101' });
  await app.close(); // flushes
  app = await boot({ dataFile: file });
  const cfg = (await app.call('GET', '/api/config')).json.config;
  assert.equal(cfg.algorithm, 'token-bucket');
  assert.equal(cfg.capacity, 9);
  assert.equal((await app.call('GET', '/api/logs')).json.total, 1);
  await app.close();
});

test('benchmarks endpoint: graceful when no file, serves file when present', async () => {
  let app = await boot({ benchmarkFile: path.join(os.tmpdir(), 'does-not-exist.json') });
  const none = (await app.call('GET', '/api/benchmarks')).json;
  assert.equal(none.available, false);
  assert.ok(none.message);
  await app.close();

  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bm-')), 'b.json');
  fs.writeFileSync(f, JSON.stringify({ hello: 'world' }));
  app = await boot({ benchmarkFile: f });
  const yes = (await app.call('GET', '/api/benchmarks')).json;
  assert.equal(yes.available, true);
  assert.equal(yes.results.hello, 'world');
  await app.close();
});

test('transport: CORS preflight, malformed JSON, unknown route, wrong method', async () => {
  const app = await boot();
  const pre = await fetch(`${app.base}/api/purchase`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'idempotency-key,content-type' },
  });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  assert.match(pre.headers.get('access-control-allow-headers'), /Idempotency-Key/i);

  const malformed = await fetch(`${app.base}/api/purchase`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
  assert.equal(malformed.status, 400);
  assert.match((await malformed.json()).message, /valid JSON/);

  const empty = await app.call('POST', '/api/purchase', undefined);
  assert.equal(empty.status, 400);
  assert.ok(empty.json.message);
  assert.equal((await app.call('GET', '/api/nope')).status, 404);
  assert.equal((await app.call('POST', '/api/health', {})).status, 405);
  await app.close();
});
