'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { slidingWindowStep, slidingWindowDescribe } = require('../src/algorithms/slidingWindow');
const { fixedWindowStep, maxInAnyWindow } = require('../src/algorithms/fixedWindow');

/** Feed timestamps (ms) through an algorithm step function for one client. */
function run(step, config, timestamps) {
  let state;
  return timestamps.map((t) => {
    const out = step(state, config, t);
    state = out.state;
    return { t, ...out };
  });
}
const decisions = (rs) => rs.map((r) => (r.allowed ? 'allow' : 'block'));
const S = (sec) => sec * 1000;

test('allows up to the limit inside one window, then blocks', () => {
  const rs = run(slidingWindowStep, { limit: 3, windowMs: S(10) }, [0, 1, 2, 3].map(S));
  assert.deepEqual(decisions(rs), ['allow', 'allow', 'allow', 'block']);
  assert.equal(rs[2].remaining, 0);
});

test('blocked requests do not increase the counter', () => {
  const rs = run(slidingWindowStep, { limit: 2, windowMs: S(10) }, [0, 1, 2, 3, 4].map(S));
  assert.equal(rs[4].state.curr, 2);
});

test('previous window is weighted by the time that has passed (limit 10 / 10s)', () => {
  // 10 requests in window 0, then halfway through window 1 (t = 15s) the weighted count is 5.
  const first = Array(10).fill(0).map((_, i) => 1000 + i * 100);
  const second = Array(7).fill(S(15));
  const rs = run(slidingWindowStep, { limit: 10, windowMs: S(10) }, [...first, ...second]);
  assert.equal(rs.slice(0, 10).every((r) => r.allowed), true);
  const later = rs.slice(10);
  assert.deepEqual(decisions(later), ['allow', 'allow', 'allow', 'allow', 'allow', 'block', 'block']);
  assert.equal(later[0].details.previousCount, 10);
  assert.equal(later[0].details.elapsedMs, 5000);
});

test('boundary burst: Sliding Window stops what Fixed Window lets through', () => {
  // limit 5 / 10s, 25 requests just before and 25 just after t=10s (same pattern as the benchmark demo)
  const ts = [
    ...Array.from({ length: 25 }, (_, i) => 9000 + i * 40),
    ...Array.from({ length: 25 }, (_, i) => 10000 + i * 40),
  ];
  const cfg = { limit: 5, windowMs: 10000 };
  const fixed = run(fixedWindowStep, cfg, ts);
  const sliding = run(slidingWindowStep, cfg, ts);
  const fixedAllowed = fixed.filter((r) => r.allowed).map((r) => r.t);
  const slidingAllowed = sliding.filter((r) => r.allowed).map((r) => r.t);
  assert.equal(fixedAllowed.length, 10);
  assert.equal(maxInAnyWindow(fixedAllowed, 10000), 10); // 100% over the limit
  assert.equal(slidingAllowed.length, 5);
  assert.ok(maxInAnyWindow(slidingAllowed, 10000) <= 5);
});

test('project example t=[3,4,5,6], limit 3 / 5s: only 3 are allowed (Fixed Window allows 4)', () => {
  const ts = [3, 4, 5, 6].map(S);
  const sliding = run(slidingWindowStep, { limit: 3, windowMs: S(5) }, ts);
  assert.deepEqual(decisions(sliding), ['allow', 'allow', 'allow', 'block']);
  const fixed = run(fixedWindowStep, { limit: 3, windowMs: S(5) }, ts);
  assert.deepEqual(decisions(fixed), ['allow', 'allow', 'allow', 'allow']);
});

test('a gap of two or more windows forgets everything', () => {
  const rs = run(slidingWindowStep, { limit: 1, windowMs: S(10) }, [0, S(35)]);
  assert.equal(rs[1].allowed, true);
  assert.equal(rs[1].details.previousCount, 0);
});

test('retryAfterMs from a blocked request lets the retry succeed', () => {
  const cfg = { limit: 4, windowMs: S(10) };
  const warm = run(slidingWindowStep, cfg, [S(1), S(2), S(3), S(4)]);
  // fill window 1 as far as it will go at t = 10s (elapsed 0): weighted starts at 4 -> blocked
  const blocked = slidingWindowStep(warm[3].state, cfg, S(10));
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  const retry = slidingWindowStep(blocked.state, cfg, S(10) + blocked.retryAfterMs);
  assert.equal(retry.allowed, true);
});

test('hand-checked weighting: limit 4 / 10s, 4 requests in window 0, then t=12s is blocked (3.2 + 1 > 4)', () => {
  const cfg = { limit: 4, windowMs: S(10) };
  const warm = run(slidingWindowStep, cfg, [S(1), S(2), S(3), S(4)]);
  const r = slidingWindowStep(warm[3].state, cfg, S(12));
  assert.equal(r.allowed, false);
  assert.equal(r.details.weightedCount, 3.2);
  // at t=16s weighted = 4 * 0.4 = 1.6 -> allowed
  assert.equal(slidingWindowStep(warm[3].state, cfg, S(16)).allowed, true);
});

test('changing windowMs starts a fresh counter', () => {
  const a = slidingWindowStep(undefined, { limit: 1, windowMs: 10000 }, 1000);
  const b = slidingWindowStep(a.state, { limit: 1, windowMs: 1000 }, 1500);
  assert.equal(b.allowed, true);
});

test('describe returns the fields the Sliding Window page reads, and null for unknown clients', () => {
  assert.equal(slidingWindowDescribe(undefined, { limit: 5 }, 0), null);
  const out = slidingWindowStep(undefined, { limit: 5, windowMs: 10000 }, 2500);
  const view = slidingWindowDescribe(out.state, { limit: 5, windowMs: 10000 }, 2500);
  for (const f of ['windowId', 'previousCount', 'currentCount', 'weightedCount', 'limit', 'elapsedMs', 'windowDurationMs']) {
    assert.ok(view[f] !== undefined, `${f} missing`);
  }
  assert.equal(view.currentCount, 1);
  assert.equal(view.elapsedMs, 2500);
});