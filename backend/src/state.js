'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ALGORITHM_IDS, ALGORITHMS, publicAlgoConfig, limitOf } = require('./algorithms');

const MAX_LOGS = 10000;
const MAX_IDEMPOTENCY_KEYS = 10000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

const SEED_PRODUCTS = [
  { id: 'prod-101', name: 'Studio Pro Wireless Headphones', category: 'Audio', badge: 'Flash Deal', image: '/products/headphones.svg', description: 'Active noise cancelling, 40-hour battery, plush over-ear fit.', originalPrice: 12999, flashPrice: 6499, stock: 500 },
  { id: 'prod-102', name: 'Aero Smartwatch S2', category: 'Wearables', badge: 'Hot', image: '/products/smartwatch.svg', description: 'AMOLED display, GPS, heart-rate and sleep tracking.', originalPrice: 8999, flashPrice: 4499, stock: 400 },
  { id: 'prod-103', name: 'TurboCharge 65W GaN Charger', category: 'Accessories', badge: 'Limited', image: '/products/charger.svg', description: 'Charge a laptop and phone together from one compact brick.', originalPrice: 3499, flashPrice: 1749, stock: 600 },
  { id: 'prod-104', name: 'MechaType Mechanical Keyboard', category: 'Accessories', badge: 'Flash Deal', image: '/products/keyboard.svg', description: 'Hot-swappable switches, RGB backlight, aluminium frame.', originalPrice: 5999, flashPrice: 2999, stock: 350 },
  { id: 'prod-105', name: 'LensX 4K Action Camera', category: 'Cameras', badge: 'Top Seller', image: '/products/camera.svg', description: '4K 60fps, waterproof to 10 m, stabilised video.', originalPrice: 15999, flashPrice: 9599, stock: 250 },
  { id: 'prod-106', name: 'SwiftDrive 1TB Portable SSD', category: 'Storage', badge: 'Hot', image: '/products/ssd.svg', description: 'Up to 1050 MB/s, shock-resistant, USB-C.', originalPrice: 9499, flashPrice: 5699, stock: 450 },
];

const defaultConfig = () => ({
  algorithm: 'fixed-window',
  algorithms: {
    'fixed-window': { limit: 5, windowMs: 10000 },
    'sliding-window': { limit: 5, windowMs: 10000 },
    'token-bucket': { capacity: 5, refillRatePerSec: 0.5 },
  },
  updatedAt: new Date().toISOString(),
});

/**
 * All mutable server state lives in one object so it is easy to reset, persist and test.
 * Rate-limit evaluation is fully synchronous: Node cannot interleave two requests between
 * the read of a counter and its write, so counters are exact (no lost updates).
 */
function createState({ dataFile = null, now = () => Date.now() } = {}) {
  let policy = defaultConfig();
  let logs = []; // newest last
  let seq = 0;
  const stock = new Map(SEED_PRODUCTS.map((p) => [p.id, { stock: p.stock, acceptedOrders: 0 }]));
  const counters = { storefront: new Map(), test: new Map() };
  const lastTestConfig = {}; // algorithm -> last config used by an independent test / simulation
  const idempotency = new Map(); // key -> { fingerprint, status, body, createdAt }

  // ---------- persistence (JSON file, atomic write, debounced) ----------
  let saveTimer = null;
  function load() {
    if (!dataFile || !fs.existsSync(dataFile)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
      if (saved.policy && saved.policy.algorithms && ALGORITHM_IDS.includes(saved.policy.algorithm)) policy = saved.policy;
      if (Array.isArray(saved.logs)) logs = saved.logs.slice(-MAX_LOGS);
      if (Number.isInteger(saved.seq)) seq = saved.seq;
      for (const [id, v] of Object.entries(saved.stock || {})) if (stock.has(id)) stock.set(id, v);
    } catch (err) {
      console.warn(`[state] could not read ${dataFile} (${err.message}); starting fresh`);
    }
  }
  function flush() {
    if (!dataFile) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true });
      const tmp = `${dataFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ policy, logs, seq, stock: Object.fromEntries(stock) }));
      fs.renameSync(tmp, dataFile);
    } catch (err) {
      console.warn(`[state] save failed: ${err.message}`);
    }
  }
  function scheduleSave() {
    if (!dataFile || saveTimer) return;
    saveTimer = setTimeout(flush, 500);
    saveTimer.unref();
  }
  load();

  // ---------- policy ----------
  function publicPolicy() {
    const active = publicAlgoConfig(policy.algorithm, policy.algorithms[policy.algorithm]);
    const algorithms = {};
    for (const id of ALGORITHM_IDS) algorithms[id] = publicAlgoConfig(id, policy.algorithms[id]);
    return {
      algorithm: policy.algorithm,
      ...active,
      algorithms,
      updatedAt: policy.updatedAt,
    };
  }
  function activatePolicy(algorithm, config) {
    policy = {
      ...policy,
      algorithm,
      algorithms: { ...policy.algorithms, [algorithm]: config },
      updatedAt: new Date().toISOString(),
    };
    counters.storefront.clear(); // a policy change starts every shopper with fresh counters
    scheduleSave();
  }
  const activeConfigFor = (algorithm) => policy.algorithms[algorithm];

  // ---------- rate-limit evaluation ----------
  function evaluate(algorithm, scope, clientId, config, nowMs) {
    const map = counters[scope];
    const key = `${algorithm}|${clientId}`;
    const out = ALGORITHMS[algorithm].step(map.get(key), config, nowMs);
    map.set(key, out.state);
    if (scope === 'test') lastTestConfig[algorithm] = config;
    return out;
  }
  function clearClientCounter(algorithm, scope, clientId) {
    counters[scope].delete(`${algorithm}|${clientId}`);
  }
  function describeClient(algorithm, scope, clientId, nowMs) {
    const config = scope === 'test' ? lastTestConfig[algorithm] || policy.algorithms[algorithm] : policy.algorithms[algorithm];
    const st = counters[scope].get(`${algorithm}|${clientId}`);
    const view = ALGORITHMS[algorithm].describe(st, config, nowMs);
    return view ? { clientId, ...view } : null;
  }
  function describeAllClients(algorithm, scope, nowMs) {
    const config = scope === 'test' ? lastTestConfig[algorithm] || policy.algorithms[algorithm] : policy.algorithms[algorithm];
    const prefix = `${algorithm}|`;
    const out = [];
    for (const [key, st] of counters[scope]) {
      if (!key.startsWith(prefix)) continue;
      const view = ALGORITHMS[algorithm].describe(st, config, nowMs);
      if (view) out.push({ clientId: key.slice(prefix.length), ...view });
    }
    return out;
  }
  function configForScope(algorithm, scope) {
    const cfg = scope === 'test' ? lastTestConfig[algorithm] || policy.algorithms[algorithm] : policy.algorithms[algorithm];
    return publicAlgoConfig(algorithm, cfg);
  }

  // ---------- products ----------
  const productCatalog = () =>
    SEED_PRODUCTS.map(({ stock: _s, ...p }) => ({
      ...p,
      discountPercent: Math.round((1 - p.flashPrice / p.originalPrice) * 100),
      stockAvailable: stock.get(p.id).stock,
      acceptedOrders: stock.get(p.id).acceptedOrders,
    }));
  const findProduct = (id) => productCatalog().find((p) => p.id === id) || null;
  function reserveStock(productId) {
    const s = stock.get(productId);
    if (!s || s.stock <= 0) return false;
    s.stock -= 1;
    s.acceptedOrders += 1;
    scheduleSave();
    return true;
  }

  // ---------- logs ----------
  function nextRequestId() {
    seq += 1;
    return `req-${String(seq).padStart(6, '0')}-${crypto.randomBytes(2).toString('hex')}`;
  }
  function addLog(entry) {
    logs.push(entry);
    if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
    scheduleSave();
  }
  const allLogs = () => logs;

  // ---------- idempotency ----------
  function getIdempotent(key) {
    const hit = idempotency.get(key);
    if (!hit) return null;
    if (now() - hit.createdAt > IDEMPOTENCY_TTL_MS) {
      idempotency.delete(key);
      return null;
    }
    return hit;
  }
  function putIdempotent(key, record) {
    idempotency.set(key, { ...record, createdAt: now() });
    if (idempotency.size > MAX_IDEMPOTENCY_KEYS) idempotency.delete(idempotency.keys().next().value);
  }

  // ---------- reset ----------
  function resetAll() {
    logs = [];
    counters.storefront.clear();
    counters.test.clear();
    idempotency.clear();
    for (const k of Object.keys(lastTestConfig)) delete lastTestConfig[k];
    for (const p of SEED_PRODUCTS) stock.set(p.id, { stock: p.stock, acceptedOrders: 0 });
    flush();
  }

  return {
    publicPolicy, activatePolicy, activeConfigFor, getAlgorithm: () => policy.algorithm,
    evaluate, clearClientCounter, describeClient, describeAllClients, configForScope,
    productCatalog, findProduct, reserveStock,
    nextRequestId, addLog, allLogs,
    getIdempotent, putIdempotent,
    resetAll, flush,
    limitOf,
  };
}

module.exports = { createState, SEED_PRODUCTS };
