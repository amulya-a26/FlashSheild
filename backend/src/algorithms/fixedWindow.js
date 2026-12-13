'use strict';

/**
 * FIXED WINDOW COUNTER  (Member 1)
 *
 * Time is cut into fixed, non-overlapping windows of `windowMs` milliseconds:
 *   windowId = floor(timestampMs / windowMs)
 * Each client keeps ONE counter for the window it is currently in. A request in a
 * newer window resets the counter to 0. Allow while count < limit.
 *
 *   Time : O(1) per request (one division, one comparison).
 *   Space: O(1) per client ({windowId, count}); O(C) for C clients.
 *
 * Known weakness (boundary burst): the counter forgets everything at a window edge,
 * so up to 2x `limit` requests can pass inside any interval of length `windowMs`
 * that straddles the edge.
 *
 * The algorithm is a PURE step function: (state, config, nowMs) -> result.
 * It never reads the clock or touches storage, so it is deterministic and testable.
 */

/**
 * @param {{windowId:number, windowMs:number, count:number}|undefined} state
 * @param {{limit:number, windowMs:number}} config
 * @param {number} nowMs
 */
function fixedWindowStep(state, config, nowMs) {
  const { limit, windowMs } = config;
  const windowId = Math.floor(nowMs / windowMs);
  const windowStartMs = windowId * windowMs;
  const windowEndMs = windowStartMs + windowMs;

  // New client, new window, or the window length was reconfigured -> fresh counter.
  const fresh = !state || state.windowId !== windowId || state.windowMs !== windowMs;
  const count = fresh ? 0 : state.count;

  const allowed = count < limit;
  // Blocked requests do NOT increase the counter.
  const newCount = allowed ? count + 1 : count;

  return {
    allowed,
    remaining: Math.max(0, limit - newCount),
    retryAfterMs: allowed ? 0 : windowEndMs - nowMs,
    state: { windowId, windowMs, count: newCount },
    details: { windowId, currentCount: newCount, windowStartMs, windowEndMs },
  };
}

/** Read-only view of a client's counter for the dashboard (does not mutate state). */
function fixedWindowDescribe(state, config, nowMs) {
  if (!state) return null;
  const windowStartMs = state.windowId * state.windowMs;
  return {
    windowId: state.windowId,
    currentCount: state.count,
    limit: config.limit,
    windowMs: state.windowMs,
    windowStartMs,
    windowEndMs: windowStartMs + state.windowMs,
    isCurrentWindow: state.windowId === Math.floor(nowMs / state.windowMs),
  };
}

/**
 * Class wrapper (per-client Map) for scripts, benchmarks and unit tests.
 * `check(clientId, timestampMs)` returns the same fields as the step function.
 */
class FixedWindowCounter {
  constructor({ limit, windowMs } = {}) {
    if (!Number.isInteger(limit) || limit <= 0) throw new RangeError('limit must be a positive integer');
    if (typeof windowMs !== 'number' || !Number.isFinite(windowMs) || windowMs <= 0) {
      throw new RangeError('windowMs must be a positive number (milliseconds)');
    }
    this.limit = limit;
    this.windowMs = windowMs;
    this.clients = new Map();
  }

  check(clientId, timestampMs) {
    if (typeof clientId !== 'string' || clientId === '') throw new TypeError('clientId must be a non-empty string');
    if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) {
      throw new TypeError('timestampMs must be a finite number');
    }
    const out = fixedWindowStep(this.clients.get(clientId), { limit: this.limit, windowMs: this.windowMs }, timestampMs);
    this.clients.set(clientId, out.state);
    return { allowed: out.allowed, remaining: out.remaining, limit: this.limit, retryAfterMs: out.retryAfterMs, ...out.details };
  }

  reset(clientId) {
    if (clientId === undefined) this.clients.clear();
    else this.clients.delete(clientId);
  }
}

/**
 * Largest number of ALLOWED requests inside any half-open interval [t, t + windowMs).
 * A correct limiter never exceeds `limit`; Fixed Window can reach 2x. O(n) after sorting.
 */
function maxInAnyWindow(allowedTimestampsMs, windowMs) {
  const ts = [...allowedTimestampsMs].sort((a, b) => a - b);
  let best = 0;
  let lo = 0;
  for (let hi = 0; hi < ts.length; hi++) {
    while (ts[hi] - ts[lo] >= windowMs) lo++;
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}

/** Run a list of timestamps (ms) through a FRESH limiter and summarise. */
function simulateTimestamps({ clientId = 'client-1', limit, windowMs, timestamps }) {
  const limiter = new FixedWindowCounter({ limit, windowMs });
  const results = timestamps.map((t) => ({ timestampMs: t, ...limiter.check(clientId, t) }));
  const allowedTs = results.filter((r) => r.allowed).map((r) => r.timestampMs);
  const maxAllowed = maxInAnyWindow(allowedTs, windowMs);
  return {
    results,
    summary: {
      total: results.length,
      allowed: allowedTs.length,
      blocked: results.length - allowedTs.length,
      maxAllowedInAnyWindow: maxAllowed,
      excessOverLimit: Math.max(0, maxAllowed - limit),
    },
  };
}

module.exports = { fixedWindowStep, fixedWindowDescribe, FixedWindowCounter, maxInAnyWindow, simulateTimestamps };
