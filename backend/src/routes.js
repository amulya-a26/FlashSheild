'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { ALGORITHM_IDS, parseConfig, publicAlgoConfig, limitOf } = require('./algorithms');

const MAX_SIM_REQUESTS = 200;
const MAX_SIM_DELAY_MS = 2000;
// The frontend aborts any request after 10s, so a simulation must finish well before that.
const MAX_SIM_TOTAL_DELAY_MS = 8000;
const MAX_LOG_ROWS = 500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const msSince = (t0) => Math.round((Number(process.hrtime.bigint() - t0) / 1e6) * 1000) / 1000;
const bad = (message, status = 400, extra = {}) => ({ status, body: { error: status === 404 ? 'NOT_FOUND' : 'BAD_REQUEST', message, ...extra } });
const isNonEmptyString = (v, max = 100) => typeof v === 'string' && v.trim() !== '' && v.length <= max;

function createRoutes(state, { benchmarkFile } = {}) {
  /** Convert an algorithm result into the response fields shared by every endpoint. */
  function decisionFields(algorithm, config, out) {
    const retryAfterMs = out.allowed ? 0 : out.retryAfterMs;
    return {
      allowed: out.allowed,
      decision: out.allowed ? 'ALLOW' : 'BLOCK',
      httpStatus: out.allowed ? 200 : 429,
      algorithm,
      limit: limitOf(algorithm, config),
      remaining: out.remaining,
      retryAfterMs,
      retryAfter: out.allowed ? null : Math.ceil(retryAfterMs / 1000), // seconds (team API contract)
    };
  }
  const blockedMessage = (retryAfterMs) => `Rate limit exceeded. Please retry in about ${Math.max(1, Math.ceil(retryAfterMs / 1000))}s.`;

  function logEntry({ requestId, source, clientId, product, algorithm, fields, responseTimeMs, timestamp, idempotencyKey, httpStatus }) {
    state.addLog({
      requestId, source, clientId,
      productId: product.id, productName: product.name,
      algorithm, decision: fields.decision, httpStatus: httpStatus ?? fields.httpStatus,
      responseTimeMs, timestamp, idempotencyKey: idempotencyKey || null,
      remaining: fields.remaining,
    });
  }

  // ------------------------------------------------------------------ health / catalog / config
  const health = () => ({
    status: 200,
    body: { status: 'ok', uptimeSeconds: Math.round(process.uptime()), database: { engine: 'json-file', connected: true } },
  });

  const products = () => ({ status: 200, body: { products: state.productCatalog() } });

  const getConfig = () => ({ status: 200, body: { config: state.publicPolicy() } });

  function activate({ body }) {
    const algorithm = body?.algorithm;
    if (!ALGORITHM_IDS.includes(algorithm)) return bad(`algorithm must be one of: ${ALGORITHM_IDS.join(', ')}`);
    const { config, error } = parseConfig(algorithm, body);
    if (error) return bad(error);
    state.activatePolicy(algorithm, config);
    return { status: 200, body: { activeAlgorithm: algorithm, config: state.publicPolicy() } };
  }

  // PUT /api/config: same as activate but the algorithm defaults to the currently active one.
  const putConfig = ({ body }) => activate({ body: { algorithm: state.getAlgorithm(), ...body } });

  // ------------------------------------------------------------------ storefront purchase
  function purchase({ body, headers }) {
    const t0 = process.hrtime.bigint();
    const { clientId, productId } = body || {};
    if (!isNonEmptyString(clientId)) return bad('clientId must be a non-empty string (max 100 characters).');
    if (!isNonEmptyString(productId)) return bad('productId is required.');
    const product = state.findProduct(productId);
    if (!product) return bad(`Unknown product: ${productId}`, 404);

    const rawKey = headers['idempotency-key'];
    const idempotencyKey = typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : null;
    if (idempotencyKey && idempotencyKey.length > 200) return bad('Idempotency-Key must be at most 200 characters.');

    // Idempotent replay: same key + same payload returns the stored result and does NOT
    // touch the rate limiter, the logs or the stock a second time.
    const fingerprint = `${clientId}|${productId}`;
    if (idempotencyKey) {
      const hit = state.getIdempotent(idempotencyKey);
      if (hit) {
        if (hit.fingerprint !== fingerprint) {
          return bad('This Idempotency-Key was already used with a different request.', 422, { error: 'IDEMPOTENCY_KEY_REUSED' });
        }
        return {
          status: hit.status,
          headers: { 'Idempotent-Replayed': 'true', ...(hit.status === 429 ? { 'Retry-After': String(hit.body.retryAfter) } : {}) },
          body: { ...hit.body, replayed: true },
        };
      }
    }

    const algorithm = state.getAlgorithm();
    const config = state.activeConfigFor(algorithm);
    const nowMs = Date.now();
    const out = state.evaluate(algorithm, 'storefront', clientId, config, nowMs);
    const fields = decisionFields(algorithm, config, out);

    let status = fields.httpStatus;
    let message = fields.allowed ? `Purchase accepted for ${product.name}.` : blockedMessage(fields.retryAfterMs);
    if (fields.allowed && !state.reserveStock(product.id)) {
      status = 409;
      message = `${product.name} is sold out.`;
    }

    const requestId = state.nextRequestId();
    const responseTimeMs = msSince(t0);
    const responseBody = {
      ...fields,
      httpStatus: status,
      message,
      requestId,
      responseTimeMs,
      clientId,
      timestamp: nowMs,
      product: { id: product.id, name: product.name },
      idempotencyKey,
      ...(status === 429 ? { error: 'RATE_LIMITED' } : {}),
    };
    logEntry({ requestId, source: 'storefront', clientId, product, algorithm, fields, responseTimeMs, timestamp: nowMs, idempotencyKey, httpStatus: status });
    if (idempotencyKey) state.putIdempotent(idempotencyKey, { fingerprint, status, body: responseBody });

    return { status, headers: status === 429 ? { 'Retry-After': String(fields.retryAfter) } : {}, body: responseBody };
  }

  // ------------------------------------------------------------------ independent algorithm test
  function independentTest({ params, body }) {
    const t0 = process.hrtime.bigint();
    const algorithm = params.algorithm;
    if (!ALGORITHM_IDS.includes(algorithm)) return bad(`Unknown algorithm: ${algorithm}`, 404);
    const { clientId, productId = 'prod-101' } = body || {};
    if (!isNonEmptyString(clientId)) return bad('clientId must be a non-empty string (max 100 characters).');
    const product = state.findProduct(productId);
    if (!product) return bad(`Unknown product: ${productId}`, 404);
    const { config, error } = parseConfig(algorithm, body);
    if (error) return bad(error);

    const nowMs = Date.now();
    const out = state.evaluate(algorithm, 'test', clientId, config, nowMs);
    const fields = decisionFields(algorithm, config, out);
    const requestId = state.nextRequestId();
    const responseTimeMs = msSince(t0);
    logEntry({ requestId, source: 'test', clientId, product, algorithm, fields, responseTimeMs, timestamp: nowMs });

    return {
      status: fields.httpStatus,
      headers: fields.allowed ? {} : { 'Retry-After': String(fields.retryAfter) },
      body: {
        ...fields,
        message: fields.allowed ? 'Independent test request allowed.' : blockedMessage(fields.retryAfterMs),
        requestId, responseTimeMs, clientId, timestamp: nowMs,
        config: publicAlgoConfig(algorithm, config),
        details: out.details,
        ...(fields.allowed ? {} : { error: 'RATE_LIMITED' }),
      },
    };
  }

  // ------------------------------------------------------------------ algorithm state inspection
  function algorithmState({ params, query }) {
    const algorithm = params.algorithm;
    if (!ALGORITHM_IDS.includes(algorithm)) return bad(`Unknown algorithm: ${algorithm}`, 404);
    const scope = query.scope === 'storefront' ? 'storefront' : 'test';
    const clientId = typeof query.clientId === 'string' ? query.clientId.trim() : '';
    const nowMs = Date.now();
    return {
      status: 200,
      body: {
        algorithm, scope,
        serverTimeMs: nowMs,
        globalActiveAlgorithm: state.getAlgorithm(),
        config: state.configForScope(algorithm, scope),
        activeClient: clientId ? state.describeClient(algorithm, scope, clientId, nowMs) : null,
        clients: state.describeAllClients(algorithm, scope, nowMs),
      },
    };
  }

  // The Sliding Window page uses its own URL; same payload as the generic endpoint.
  const slidingWindowState = ({ query }) => algorithmState({ params: { algorithm: 'sliding-window' }, query });

  // ------------------------------------------------------------------ burst simulator
  async function simulate({ body }) {
    const { clientId, productId = 'prod-101', algorithm } = body || {};
    if (!isNonEmptyString(clientId)) return bad('clientId must be a non-empty string (max 100 characters).');
    if (!ALGORITHM_IDS.includes(algorithm)) return bad(`algorithm must be one of: ${ALGORITHM_IDS.join(', ')}`);
    const product = state.findProduct(productId);
    if (!product) return bad(`Unknown product: ${productId}`, 404);

    const requestCount = Number(body.requestCount);
    const delayMs = Number(body.delayMs ?? 0);
    if (!Number.isInteger(requestCount) || requestCount < 1 || requestCount > MAX_SIM_REQUESTS) {
      return bad(`requestCount must be a whole number between 1 and ${MAX_SIM_REQUESTS}.`);
    }
    if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > MAX_SIM_DELAY_MS) {
      return bad(`delayMs must be between 0 and ${MAX_SIM_DELAY_MS}.`);
    }
    if (delayMs * (requestCount - 1) > MAX_SIM_TOTAL_DELAY_MS) {
      return bad(`Total delay (delayMs x (requests - 1)) must not exceed ${MAX_SIM_TOTAL_DELAY_MS} ms. Lower the delay or the request count.`);
    }

    // The simulator form sends { limit, windowMs } for every algorithm. For Token Bucket the
    // bucket holds `limit` tokens and refills completely once per window.
    let configInput = body;
    if (algorithm === 'token-bucket') {
      const limit = Number(body.limit);
      const windowMs = Number(body.windowMs);
      configInput = { capacity: limit, refillRatePerSec: limit / (windowMs / 1000) };
    }
    const { config, error } = parseConfig(algorithm, configInput);
    if (error) return bad(error);
    if (algorithm !== 'token-bucket' && !Number.isFinite(Number(body.windowMs))) return bad('windowMs is required.');

    // Every run starts from a clean counter for this client so a demo is repeatable.
    state.clearClientCounter(algorithm, 'test', clientId);

    const started = process.hrtime.bigint();
    const results = [];
    for (let i = 0; i < requestCount; i++) {
      if (i > 0 && delayMs > 0) await sleep(delayMs);
      const t0 = process.hrtime.bigint();
      const nowMs = Date.now();
      const out = state.evaluate(algorithm, 'test', clientId, config, nowMs);
      const fields = decisionFields(algorithm, config, out);
      const requestId = state.nextRequestId();
      const responseTimeMs = msSince(t0);
      const message = fields.allowed ? 'Request allowed.' : blockedMessage(fields.retryAfterMs);
      logEntry({ requestId, source: 'simulator', clientId, product, algorithm, fields, responseTimeMs, timestamp: nowMs });
      results.push({ requestId, timestamp: nowMs, allowed: fields.allowed, decision: fields.decision, httpStatus: fields.httpStatus, remaining: fields.remaining, retryAfterMs: fields.retryAfterMs, responseTimeMs, message });
    }
    const allowedCount = results.filter((r) => r.allowed).length;
    const pub = publicAlgoConfig(algorithm, config);
    return {
      status: 200,
      body: {
        summary: {
          clientId, algorithm,
          totalRequests: results.length,
          allowedCount,
          blockedCount: results.length - allowedCount,
          successRate: Math.round((allowedCount / results.length) * 1000) / 10,
          totalDurationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
          limit: pub.limit,
          windowMs: pub.windowMs,
          ...(algorithm === 'token-bucket' ? { capacity: pub.capacity, refillRatePerSec: pub.refillRatePerSec } : {}),
        },
        results,
      },
    };
  }

  // ------------------------------------------------------------------ dashboard / logs
  const isStorefront = (l) => l.source === 'storefront';
  function tally(list) {
    const allowed = list.filter((l) => l.decision === 'ALLOW').length;
    return { total: list.length, allowed, blocked: list.length - allowed };
  }
  const pct = (a, b) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 10);

  function dashboard() {
    const logs = state.allLogs();
    const all = tally(logs);
    const avg = logs.length ? Math.round((logs.reduce((s, l) => s + l.responseTimeMs, 0) / logs.length) * 1000) / 1000 : 0;

    const byClient = new Map();
    for (const l of logs) {
      const c = byClient.get(l.clientId) || { clientId: l.clientId, total: 0, allowed: 0, blocked: 0, lastAlgorithm: l.algorithm, lastSeen: l.timestamp };
      c.total += 1;
      if (l.decision === 'ALLOW') c.allowed += 1; else c.blocked += 1;
      if (l.timestamp >= c.lastSeen) { c.lastSeen = l.timestamp; c.lastAlgorithm = l.algorithm; }
      byClient.set(l.clientId, c);
    }
    const clientStats = [...byClient.values()]
      .map((c) => ({ ...c, successRate: pct(c.allowed, c.total) }))
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 50);

    return {
      status: 200,
      body: {
        selectedAlgorithm: state.getAlgorithm(),
        config: state.publicPolicy(),
        totalRequests: all.total,
        allowedRequests: all.allowed,
        blockedRequests: all.blocked,
        successRate: pct(all.allowed, all.total),
        avgResponseTimeMs: avg,
        storefrontStats: tally(logs.filter(isStorefront)),
        testStats: tally(logs.filter((l) => !isStorefront(l))),
        algorithmBreakdown: ALGORITHM_IDS.map((id) => ({ algorithm: id, ...tally(logs.filter((l) => l.algorithm === id)) })),
        recentActivity: logs.slice(-20).reverse(),
        clientStats,
      },
    };
  }

  function getLogs({ query }) {
    const { decision = 'ALL', algorithm = 'ALL', source = 'ALL', search = '', sort = 'newest' } = query;
    let rows = state.allLogs().filter((l) => {
      if (decision !== 'ALL' && l.decision !== decision) return false;
      if (algorithm !== 'ALL' && l.algorithm !== algorithm) return false;
      if (source === 'storefront' && !isStorefront(l)) return false;
      if (source === 'test' && isStorefront(l)) return false;
      return true;
    });
    const q = String(search).trim().toLowerCase();
    if (q) {
      rows = rows.filter((l) => [l.requestId, l.clientId, l.productId, l.productName, l.idempotencyKey].some((v) => v && String(v).toLowerCase().includes(q)));
    }
    const total = rows.length;
    if (sort === 'oldest') rows = [...rows];
    else if (sort === 'slowest') rows = [...rows].sort((a, b) => b.responseTimeMs - a.responseTimeMs);
    else rows = [...rows].reverse();
    return { status: 200, body: { logs: rows.slice(0, MAX_LOG_ROWS), total } };
  }

  // ------------------------------------------------------------------ benchmarks / reset
  function benchmarks() {
    try {
      if (benchmarkFile && fs.existsSync(benchmarkFile)) {
        return { status: 200, body: { available: true, results: JSON.parse(fs.readFileSync(benchmarkFile, 'utf8')) } };
      }
    } catch (err) {
      return { status: 200, body: { available: false, message: `Benchmark file could not be read: ${err.message}` } };
    }
    return {
      status: 200,
      body: { available: false, message: `No benchmark results yet. Run the benchmark script to generate ${path.basename(benchmarkFile || 'benchmark-results.json')}.` },
    };
  }

  function reset() {
    state.resetAll();
    return { status: 200, body: { reset: true, message: 'All counters, logs and statistics were reset.' } };
  }

  return [
    ['GET', '/api/health', health],
    ['GET', '/api/products', products],
    ['GET', '/api/config', getConfig],
    ['PUT', '/api/config', putConfig],
    ['POST', '/api/policy/activate', activate],
    ['POST', '/api/purchase', purchase],
    ['POST', '/api/test/:algorithm', independentTest],
    ['GET', '/api/algorithms/:algorithm/state', algorithmState],
    ['GET', '/api/sliding-window-state', slidingWindowState],
    ['POST', '/api/simulate', simulate],
    ['GET', '/api/dashboard', dashboard],
    ['GET', '/api/logs', getLogs],
    ['GET', '/api/benchmarks', benchmarks],
    ['POST', '/api/reset', reset],
  ];
}

module.exports = { createRoutes };
