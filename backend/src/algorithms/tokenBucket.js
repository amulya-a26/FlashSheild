'use strict';

/**
 * TOKEN BUCKET (lazy refill) - reference implementation (owner: Member 3).
 * Included so the whole FlashShield app runs end to end. Member 3 can replace the
 * body of tokenBucketStep/tokenBucketDescribe; keep the same inputs and outputs.
 *
 * No timers: tokens are refilled when a request arrives, from elapsed time:
 *   tokens = min(capacity, tokens + elapsedSeconds * refillRatePerSec)
 * A request consumes 1 token; blocked if tokens < 1.  O(1) time, O(1) space per client.
 */

const round3 = (x) => Math.round(x * 1000) / 1000;

function tokenBucketStep(state, config, nowMs) {
  const { capacity, refillRatePerSec } = config;
  const last = state ? state.lastRefillMs : nowMs;
  const elapsedMs = Math.max(0, nowMs - last);
  const before = state ? state.tokens : capacity; // new clients start with a full bucket
  const available = Math.min(capacity, before + (elapsedMs / 1000) * refillRatePerSec);
  const refilledTokens = state ? Math.max(0, available - before) : 0; // tokens actually added (capped)

  const allowed = available >= 1;
  const tokens = allowed ? available - 1 : available;
  const retryAfterMs = allowed ? 0 : Math.ceil(((1 - available) / refillRatePerSec) * 1000);

  return {
    allowed,
    remaining: Math.floor(tokens + 1e-9),
    retryAfterMs,
    state: { tokens, lastRefillMs: nowMs, capacity, refillRatePerSec },
    details: {
      tokensAvailable: round3(tokens),
      capacity,
      refilledTokens: round3(refilledTokens),
      elapsedMs: state ? elapsedMs : 0,
    },
  };
}

function tokenBucketDescribe(state, config, nowMs) {
  if (!state) return null;
  const elapsedMs = Math.max(0, nowMs - state.lastRefillMs);
  const tokens = Math.min(state.capacity, state.tokens + (elapsedMs / 1000) * state.refillRatePerSec);
  return {
    tokensAvailable: round3(tokens),
    capacity: state.capacity,
    refillRatePerSec: state.refillRatePerSec,
    lastRefillMs: state.lastRefillMs,
  };
}

module.exports = { tokenBucketStep, tokenBucketDescribe };
