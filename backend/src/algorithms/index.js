'use strict';

const { fixedWindowStep, fixedWindowDescribe } = require('./fixedWindow');
const { slidingWindowStep, slidingWindowDescribe } = require('./slidingWindow');
const { tokenBucketStep, tokenBucketDescribe } = require('./tokenBucket');

const ALGORITHM_IDS = ['fixed-window', 'sliding-window', 'token-bucket'];

const LIMITS = {
  maxLimit: 10000,
  minWindowMs: 100,
  maxWindowMs: 3600000,
  maxRefillPerSec: 100000,
};

/**
 * Validate + normalise a config body for one algorithm.
 * Window algorithms take { limit, windowMs }; token bucket takes { capacity, refillRatePerSec }.
 * @returns {{config?: object, error?: string}}
 */
function parseConfig(algorithm, body = {}) {
  if (algorithm === 'token-bucket') {
    const capacity = Number(body.capacity);
    const refill = Number(body.refillRatePerSec);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > LIMITS.maxLimit) {
      return { error: `Token Bucket capacity must be a whole number between 1 and ${LIMITS.maxLimit}.` };
    }
    if (!Number.isFinite(refill) || refill <= 0 || refill > LIMITS.maxRefillPerSec) {
      return { error: 'Token Bucket refillRatePerSec must be greater than 0.' };
    }
    return { config: { capacity, refillRatePerSec: refill } };
  }
  const limit = Number(body.limit);
  const windowMs = Math.round(Number(body.windowMs));
  if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.maxLimit) {
    return { error: `limit must be a whole number between 1 and ${LIMITS.maxLimit}.` };
  }
  if (!Number.isFinite(windowMs) || windowMs < LIMITS.minWindowMs || windowMs > LIMITS.maxWindowMs) {
    return { error: 'windowMs must be between 100 and 3600000 milliseconds (0.1s to 3600s).' };
  }
  return { config: { limit, windowMs } };
}

/** Public shape of one algorithm's config (always includes `limit`, plus `windowMs` for display). */
function publicAlgoConfig(algorithm, config) {
  if (algorithm === 'token-bucket') {
    return {
      capacity: config.capacity,
      refillRatePerSec: config.refillRatePerSec,
      limit: config.capacity,
      // informational: time to refill a completely empty bucket
      windowMs: Math.round((config.capacity / config.refillRatePerSec) * 1000),
    };
  }
  return { limit: config.limit, windowMs: config.windowMs };
}

const ALGORITHMS = {
  'fixed-window': { step: fixedWindowStep, describe: fixedWindowDescribe },
  'sliding-window': { step: slidingWindowStep, describe: slidingWindowDescribe },
  'token-bucket': { step: tokenBucketStep, describe: tokenBucketDescribe },
};

/** The `limit` number shown to users for a config (capacity for token bucket). */
const limitOf = (algorithm, config) => (algorithm === 'token-bucket' ? config.capacity : config.limit);

module.exports = { ALGORITHM_IDS, ALGORITHMS, LIMITS, parseConfig, publicAlgoConfig, limitOf };
