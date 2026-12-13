'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { FixedWindowCounter, fixedWindowStep, maxInAnyWindow, simulateTimestamps } = require('../src/algorithms/fixedWindow');

const S = (sec) => sec * 1000;
const decisions = (rs) => rs.map((r) => (r.allowed ? 'allow' : 'block'));

test('below the limit: allowed, remaining counts down', () => {
  const fw = new FixedWindowCounter({ limit: 3, windowMs: S(5) });
  assert.equal(fw.check('a', S(0)).remaining, 2);
  assert.equal(fw.check('a', S(1)).remaining, 1);
});

test('at the limit: 3rd request allowed with remaining 0', () => {
  const fw = new FixedWindowCounter({ limit: 3, windowMs: S(5) });
  fw.check('a', S(0)); fw.check('a', S(1));
  const r = fw.check('a', S(2));
  assert.equal(r.allowed, true);
  assert.equal(r.remaining, 0);
});

test('above the limit: 4th blocked, retryAfterMs = time to window end', () => {
  const fw = new FixedWindowCounter({ limit: 3, windowMs: S(5) });
  [0, 1, 2].forEach((t) => fw.check('a', S(t)));
  const r = fw.check('a', S(3));
  assert.equal(r.allowed, false);
  assert.equal(r.retryAfterMs, 2000);
  assert.equal(r.remaining, 0);
});

test('blocked requests do not inflate the counter', () => {
  const fw = new FixedWindowCounter({ limit: 2, windowMs: S(10) });
  [0, 1, 2, 3, 4].forEach((t) => fw.check('a', S(t)));
  assert.equal(fw.clients.get('a').count, 2);
});

test('1 ms before the boundary still blocked; exactly at the boundary allowed', () => {
  const fw = new FixedWindowCounter({ limit: 3, windowMs: S(5) });
  [0, 1, 2].forEach((t) => fw.check('a', S(t)));
  assert.equal(fw.check('a', 4999).allowed, false);
  const r = fw.check('a', 5000);
  assert.equal(r.allowed, true);
  assert.equal(r.windowId, 1);
  assert.equal(r.remaining, 2);
});

test('project Example 1: limit 3 / 5s, t=[0,1,2,3,6,7]', () => {
  const { results } = simulateTimestamps({ limit: 3, windowMs: S(5), timestamps: [0, 1, 2, 3, 6, 7].map(S) });
  assert.deepEqual(decisions(results), ['allow', 'allow', 'allow', 'block', 'allow', 'allow']);
});

test('project Example 2 (boundary flaw): t=[3,4,5,6] all allowed, excess 1', () => {
  const { results, summary } = simulateTimestamps({ limit: 3, windowMs: S(5), timestamps: [3, 4, 5, 6].map(S) });
  assert.deepEqual(decisions(results), ['allow', 'allow', 'allow', 'allow']);
  assert.equal(summary.maxAllowedInAnyWindow, 4);
  assert.equal(summary.excessOverLimit, 1);
});

test('exercise: limit 4 / 10s, t=[8,9,10,11,18,19] all allowed', () => {
  const { results } = simulateTimestamps({ limit: 4, windowMs: S(10), timestamps: [8, 9, 10, 11, 18, 19].map(S) });
  assert.deepEqual(decisions(results), Array(6).fill('allow'));
});

test('clients are independent', () => {
  const fw = new FixedWindowCounter({ limit: 1, windowMs: S(5) });
  assert.equal(fw.check('a', 0).allowed, true);
  assert.equal(fw.check('a', 1).allowed, false);
  assert.equal(fw.check('b', 1).allowed, true);
});

test('skipping many empty windows still resets', () => {
  const fw = new FixedWindowCounter({ limit: 1, windowMs: S(5) });
  fw.check('a', 0);
  assert.equal(fw.check('a', S(100)).allowed, true);
});

test('changing windowMs for a client starts a fresh counter', () => {
  const a = fixedWindowStep(undefined, { limit: 1, windowMs: 10000 }, 1000);
  const b = fixedWindowStep(a.state, { limit: 1, windowMs: 1000 }, 1500);
  assert.equal(b.allowed, true);
});

test('reset() clears one client or all', () => {
  const fw = new FixedWindowCounter({ limit: 1, windowMs: S(5) });
  fw.check('a', 0); fw.check('b', 0);
  fw.reset('a');
  assert.equal(fw.check('a', 1).allowed, true);
  assert.equal(fw.check('b', 1).allowed, false);
  fw.reset();
  assert.equal(fw.check('b', 1).allowed, true);
});

test('invalid config and inputs are rejected', () => {
  assert.throws(() => new FixedWindowCounter({ limit: 0, windowMs: 5 }), RangeError);
  assert.throws(() => new FixedWindowCounter({ limit: 1.5, windowMs: 5 }), RangeError);
  assert.throws(() => new FixedWindowCounter({ limit: 3, windowMs: -1 }), RangeError);
  const fw = new FixedWindowCounter({ limit: 3, windowMs: 5 });
  assert.throws(() => fw.check('', 1), TypeError);
  assert.throws(() => fw.check('a', NaN), TypeError);
});

test('maxInAnyWindow uses half-open intervals', () => {
  assert.equal(maxInAnyWindow([0, 5000], 5000), 1);
  assert.equal(maxInAnyWindow([0, 4900], 5000), 2);
  assert.equal(maxInAnyWindow([], 5000), 0);
});

test('50-request boundary cluster: limit 5 / 10s admits 10 (5 excess)', () => {
  const before = Array.from({ length: 25 }, (_, i) => 9000 + i * 40);
  const after = Array.from({ length: 25 }, (_, i) => 10000 + i * 40);
  const { summary } = simulateTimestamps({ limit: 5, windowMs: 10000, timestamps: [...before, ...after] });
  assert.equal(summary.allowed, 10);
  assert.equal(summary.maxAllowedInAnyWindow, 10);
  assert.equal(summary.excessOverLimit, 5);
});
