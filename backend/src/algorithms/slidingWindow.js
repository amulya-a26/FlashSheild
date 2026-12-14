'use strict';

/**
 * SLIDING WINDOW COUNTER
 *
 * Fixes the boundary-burst flaw of Fixed Window without storing every request.
 * Each client keeps two counters: the PREVIOUS fixed window and the CURRENT one.
 * The previous window's count is weighted by how much of it still overlaps the
 * sliding window that ends "now":
 *
 *   elapsed   = nowMs - currentWindowStart              (0 .. windowMs)
 *   weighted  = previousCount * (1 - elapsed / windowMs) + currentCount
 *   allow if  weighted + 1 <= limit
 *
 * Example (limit 10 / 10s): 10 requests in window 0. Halfway through window 1
 * (elapsed = 5s) the weighted count is 10 * 0.5 + 0 = 5, so 5 more are allowed,
 * instead of a full 10 as Fixed Window would allow right after the edge.
 *
 *   Time : O(1) per request.
 *   Space: O(1) per client ({windowId, prev, curr}).
 *   Trade-off: an ESTIMATE. It assumes the previous window's requests were spread
 *   evenly; a Sliding Window LOG (store every timestamp) is exact but costs
 *   O(limit) memory per client.
 *
 * Pure step function: (state, config, nowMs) -> result. It never reads the clock
 * or touches storage, so it is deterministic and easy to test.
 */

const round2 = (x) => Math.round(x * 100) / 100;

/** Move the stored counters forward so they refer to `windowId`. */
function roll(state, windowId) {
  if (!state) return { windowId, prev: 0, curr: 0 };
  if (state.windowId === windowId) return { ...state };
  // Exactly one window later: the old "current" becomes "previous".
  if (state.windowId === windowId - 1) return { windowId, prev: state.curr, curr: 0 };
  // Two or more windows later: the old counts no longer overlap at all.
  return { windowId, prev: 0, curr: 0 };
}

/**
 * @param {{windowId:number, windowMs:number, prev:number, curr:number}|undefined} state
 * @param {{limit:number, windowMs:number}} config
 * @param {number} nowMs
 */
function slidingWindowStep(state, config, nowMs) {
  const { limit, windowMs } = config;
  const windowId = Math.floor(nowMs / windowMs);
  const elapsedMs = nowMs - windowId * windowMs;

  // A reconfigured window length makes old counters meaningless -> start fresh.
  const usable = state && state.windowMs === windowMs ? state : undefined;
  const s = roll(usable, windowId);

  const prevWeight = 1 - elapsedMs / windowMs; // share of the previous window still in view
  const weighted = s.prev * prevWeight + s.curr;
  const allowed = weighted + 1 <= limit + 1e-9;

  // Blocked requests do NOT increase the counter.
  if (allowed) s.curr += 1;
  const weightedAfter = s.prev * prevWeight + s.curr;

  // Earliest time one more request could fit. The previous window decays linearly,
  // so solve  weighted - prev * (d / windowMs) + 1 <= limit  for d. It cannot be
  // later than the window end, where the counters roll over.
  let retryAfterMs = 0;
  if (!allowed) {
    const untilWindowEnd = windowMs - elapsedMs;
    const excess = weighted + 1 - limit;
    retryAfterMs = s.prev > 0 ? Math.min(untilWindowEnd, Math.ceil((excess / s.prev) * windowMs)) : untilWindowEnd;
    retryAfterMs = Math.max(1, retryAfterMs);
  }

  return {
    allowed,
    remaining: Math.max(0, Math.floor(limit - weightedAfter + 1e-9)),
    retryAfterMs,
    state: { windowId, windowMs, prev: s.prev, curr: s.curr },
    details: {
      windowId,
      previousCount: s.prev,
      currentCount: s.curr,
      weightedCount: round2(allowed ? weightedAfter : weighted),
      elapsedMs,
    },
  };
}

/** Read-only view for the dashboard / state endpoint (does not mutate state). */
function slidingWindowDescribe(state, config, nowMs) {
  if (!state) return null;
  const windowMs = state.windowMs;
  const windowId = Math.floor(nowMs / windowMs);
  const s = roll(state, windowId);
  const elapsedMs = nowMs - windowId * windowMs;
  return {
    windowId,
    previousCount: s.prev,
    currentCount: s.curr,
    weightedCount: round2(s.prev * (1 - elapsedMs / windowMs) + s.curr),
    limit: config.limit,
    elapsedMs,
    windowDurationMs: windowMs,
  };
}

module.exports = { slidingWindowStep, slidingWindowDescribe };