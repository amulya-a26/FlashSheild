'use strict';

/**
 * Boundary-burst demonstration for Fixed Window Counter (Member 1 -> Member 3 handoff).
 * Run: npm run demo:boundary
 * Pure algorithm run with simulated timestamps (ms): no server, no clock, fully repeatable.
 */
const { simulateTimestamps } = require('../src/algorithms/fixedWindow');

const sec = (s) => Math.round(s * 1000);

function show(title, { limit, windowMs, timestamps }, { compact = false } = {}) {
  const { results, summary } = simulateTimestamps({ limit, windowMs, timestamps });
  console.log(`\n=== ${title} ===`);
  console.log(`limit=${limit} requests per ${windowMs / 1000}s window`);
  if (!compact) {
    for (const r of results) {
      console.log(
        `  t=${(String(r.timestampMs / 1000) + "s").padEnd(7)}windowId=${r.windowId} [${r.windowStartMs / 1000}s, ${r.windowEndMs / 1000}s)  ` +
        `${r.allowed ? 'ALLOW' : 'BLOCK'}  count=${r.currentCount}/${limit}`
      );
    }
  }
  console.log(`  allowed=${summary.allowed} blocked=${summary.blocked} | max allowed in any ${windowMs / 1000}s interval = ${summary.maxAllowedInAnyWindow} (limit ${limit}) -> excess = ${summary.excessOverLimit}`);
  return { results, summary };
}

console.log('FIXED WINDOW COUNTER - BOUNDARY BURST DEMONSTRATION');

const ex1 = show('Example 1 - normal traffic (project sample)', { limit: 3, windowMs: sec(5), timestamps: [0, 1, 2, 3, 6, 7].map(sec) });
console.log(`  decisions: [${ex1.results.map((r) => (r.allowed ? 'allow' : 'block')).join(', ')}]`);

const ex2 = show('Example 2 - boundary flaw (project sample)', { limit: 3, windowMs: sec(5), timestamps: [3, 4, 5, 6].map(sec) });
console.log(`  decisions: [${ex2.results.map((r) => (r.allowed ? 'allow' : 'block')).join(', ')}]`);
console.log(
  `\n  The interval [3s, 8s) is 5 seconds long and contains t=3,4,5,6 = ${ex2.summary.maxAllowedInAnyWindow} allowed requests,` +
  `\n  but the stated limit is 3 per 5s. t=3,4 fell in window [0,5); t=5,6 fell in window [5,10).`
);

// 50-request pattern clustered around a boundary (shape Member 3 needs for the benchmark)
const limit = 5;
const windowMs = sec(10);
const before = Array.from({ length: 25 }, (_, i) => sec(9) + i * 40); // 9.00s .. 9.96s
const after = Array.from({ length: 25 }, (_, i) => sec(10) + i * 40); // 10.00s .. 10.96s
const big = show('50-request boundary cluster (25 just before + 25 just after t=10s)', { limit, windowMs, timestamps: [...before, ...after] }, { compact: true });
const allowedTimes = big.results.filter((r) => r.allowed).map((r) => r.timestampMs / 1000);
console.log(`  allowed at t = [${allowedTimes.join(', ')}] seconds`);
console.log(
  `\n  Fixed Window admitted ${big.summary.maxAllowedInAnyWindow} requests inside one ${windowMs / 1000}s interval vs limit ${limit}: ` +
  `${big.summary.excessOverLimit} extra (${((big.summary.excessOverLimit / limit) * 100).toFixed(0)}% over the limit).`
);
