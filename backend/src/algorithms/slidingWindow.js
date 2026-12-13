'use strict';

/**
 * SLIDING WINDOW COUNTER - reference implementation (owner: Member 2).
 * Included so the whole FlashShield app runs end to end. Member 2 can replace the
 * body of slidingWindowStep/slidingWindowDescribe; keep the same inputs and outputs.
 *
 *   estimated = previousCount * (1 - elapsedInWindow / windowMs) + currentCount
 *   allow if estimated + 1 <= limit
 * O(1) time, O(1) space per client ({windowId, prev, curr}).
 */

function roll(state, windowId) {
  if (!state) return { windowId, prev: 0, curr: 0 };
  if (state.windowId === windowId) return { ...state };
  if (state.windowId === windowId - 1) return { windowId, prev: state.curr, curr: 0 };
  return { windowId, prev: 0, curr: 0 }; // gap of 2+ windows: old counts are irrelevant
}

const round2 = (x) => Math.round(x * 100) / 100;

function slidingWindowStep(state, config, nowMs) {
  const { limit, windowMs } = config;
  const windowId = Math.floor(nowMs / windowMs);
  const windowStartMs = windowId * windowMs;
  const elapsedMs = nowMs - windowStartMs;
  const s = roll(state, windowId);

  const weighted = s.prev * (1 - elapsedMs / windowMs) + s.curr;
  const allowed = weighted + 1 <= limit + 1e-9;
  if (allowed) s.curr += 1;

  const newWeighted = s.prev * (1 - elapsedMs / windowMs) + s.curr;
  // Time until the weighted count drops enough for one more request (0 if allowed).
  let retryAfterMs = 0;
  if (!allowed) {
    const needed = weighted + 1 - limit; // how much must decay
    retryAfterMs = s.prev > 0 ? Math.min(windowMs - elapsedMs, Math.ceil((needed / s.prev) * windowMs)) : windowMs - elapsedMs;
    retryAfterMs = Math.max(1, retryAfterMs);
  }
  return {
    allowed,
    remaining: Math.max(0, Math.floor(limit - newWeighted + 1e-9)),
    retryAfterMs,
    state: { windowId, windowMs, prev: s.prev, curr: s.curr },
    details: {
      windowId,
      previousCount: s.prev,
      currentCount: s.curr,
      weightedCount: round2(allowed ? newWeighted : weighted),
      elapsedMs,
    },
  };
}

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
