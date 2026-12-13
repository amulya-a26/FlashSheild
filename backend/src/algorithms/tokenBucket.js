
'use strict';

/**
 * TOKEN BUCKET ALGORITHM
 *
 * Project: FlashShield
 * Owner: Member 3
 *
 * Features:
 * - Lazy token refill
 * - Configurable bucket capacity
 * - Configurable refill rate
 * - Request acceptance and rejection
 * - Retry-after calculation
 * - Independent state for each client
 *
 * Time Complexity: O(1) per request
 * Space Complexity: O(1) per client
 *
 * No background timers required.
 */

const round3 = (value) =>
  Math.round(value * 1000) / 1000;


/**
 * Validate algorithm configuration.
 */
function validateConfig(config) {
  if (!config || typeof config !== 'object') {
    throw new TypeError('Token Bucket configuration is required');
  }

  const { capacity, refillRatePerSec } = config;

  if (!Number.isFinite(capacity) || capacity <= 0) {
    throw new RangeError(
      'Bucket capacity must be a positive finite number'
    );
  }

  if (
    !Number.isFinite(refillRatePerSec) ||
    refillRatePerSec < 0
  ) {
    throw new RangeError(
      'Refill rate must be a non-negative finite number'
    );
  }
}


/**
 * Calculate token availability and process one request.
 *
 * @param {Object|null} state Previous client state
 * @param {Object} config Bucket configuration
 * @param {number} nowMs Current timestamp in milliseconds
 *
 * @returns {Object} Request result and updated state
 */
function tokenBucketStep(state, config, nowMs) {
  validateConfig(config);

  const { capacity, refillRatePerSec } = config;

  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new RangeError('Invalid current timestamp');
  }

  // Initialize a new client with a full bucket.
  const isNewClient = !state;

  let previousTokens = capacity;
  let lastRefillMs = nowMs;

  if (state) {
    if (
      !Number.isFinite(state.tokens) ||
      !Number.isFinite(state.lastRefillMs)
    ) {
      throw new TypeError('Invalid Token Bucket state');
    }

    // Prevent token values from exceeding bucket capacity.
    previousTokens = Math.max(
      0,
      Math.min(capacity, state.tokens)
    );

    lastRefillMs = Math.max(0, state.lastRefillMs);
  }

  // Prevent time from moving backwards.
  const effectiveNowMs = Math.max(nowMs, lastRefillMs);

  // Calculate elapsed time.
  const elapsedMs = isNewClient
    ? 0
    : effectiveNowMs - lastRefillMs;

  const elapsedSeconds = elapsedMs / 1000;

  // Calculate newly available tokens.
  const tokensBeforeRefill = previousTokens;

  const availableTokens = Math.min(
    capacity,
    previousTokens + elapsedSeconds * refillRatePerSec
  );

  // Calculate actual tokens added.
  const refilledTokens = Math.max(
    0,
    availableTokens - tokensBeforeRefill
  );

  // A request requires one token.
  const allowed = availableTokens >= 1;

  // Consume one token if the request is allowed.
  const remainingTokens = allowed
    ? availableTokens - 1
    : availableTokens;

  // Calculate retry time for rejected requests.
  let retryAfterMs = 0;

  if (!allowed) {
    if (refillRatePerSec === 0) {
      // No tokens can ever be generated.
      retryAfterMs = null;
    } else {
      retryAfterMs = Math.ceil(
        ((1 - availableTokens) / refillRatePerSec) * 1000
      );
    }
  }

  // Updated client state.
  const newState = {
    tokens: remainingTokens,
    lastRefillMs: effectiveNowMs,
    capacity,
    refillRatePerSec
  };

  return {
    allowed,

    remaining: Math.floor(remainingTokens + 1e-9),

    retryAfterMs,

    state: newState,

    details: {
      tokensAvailable: round3(remainingTokens),
      capacity,
      refilledTokens: round3(refilledTokens),
      elapsedMs
    }
  };
}


/**
 * Describe current bucket status without consuming a token.
 *
 * @param {Object|null} state Previous client state
 * @param {Object} config Bucket configuration
 * @param {number} nowMs Current timestamp in milliseconds
 *
 * @returns {Object|null} Current bucket information
 */
function tokenBucketDescribe(state, config, nowMs) {
  if (!state) {
    return null;
  }

  validateConfig(config);

  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new RangeError('Invalid current timestamp');
  }

  if (
    !Number.isFinite(state.tokens) ||
    !Number.isFinite(state.lastRefillMs)
  ) {
    throw new TypeError('Invalid Token Bucket state');
  }

  const { capacity, refillRatePerSec } = config;

  const effectiveNowMs = Math.max(
    nowMs,
    state.lastRefillMs
  );

  const elapsedMs = effectiveNowMs - state.lastRefillMs;

  const previousTokens = Math.max(
    0,
    Math.min(capacity, state.tokens)
  );

  const availableTokens = Math.min(
    capacity,
    previousTokens + (elapsedMs / 1000) * refillRatePerSec
  );

  return {
    tokensAvailable: round3(availableTokens),
    capacity,
    refillRatePerSec,
    lastRefillMs: effectiveNowMs
  };
}


// Export functions for backend integration.
module.exports = {
  tokenBucketStep,
  tokenBucketDescribe
};

