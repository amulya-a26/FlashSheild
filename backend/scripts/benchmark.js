
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createState } = require('../src/state');

const CONFIG = {
  requestCount: 20000,
  clientCount: 50,
  limit: 100,
  windowMs: 1000,
  rounds: 5,
  warmupRequests: 5000,
};

const ALGORITHMS = [
  'fixed-window',
  'sliding-window',
  'token-bucket',
];

// Give all algorithms equivalent rate-limit settings.
function getConfig(algorithm) {
  if (algorithm === 'token-bucket') {
    return {
      capacity: CONFIG.limit,
      refillRatePerSec: CONFIG.limit / (CONFIG.windowMs / 1000),
    };
  }

  return {
    limit: CONFIG.limit,
    windowMs: CONFIG.windowMs,
  };
}

// Run the same workload for each algorithm.
function runBenchmark(algorithm, requestCount) {
  const state = createState({
    dataFile: null,
    now: () => 0,
  });

  const config = getConfig(algorithm);

  let allowed = 0;
  let blocked = 0;

  const memoryBefore = process.memoryUsage().heapUsed;
  const start = process.hrtime.bigint();

  for (let i = 0; i < requestCount; i++) {
    const clientId = `client-${i % CONFIG.clientCount}`;

    // Each client sends one request every 5 milliseconds.
    const nowMs = Math.floor(i / CONFIG.clientCount) * 5;

    const result = state.evaluate(
      algorithm,
      'test',
      clientId,
      config,
      nowMs
    );

    if (result.allowed) {
      allowed++;
    } else {
      blocked++;
    }
  }

  const end = process.hrtime.bigint();
  const memoryAfter = process.memoryUsage().heapUsed;

  const durationMs = Number(end - start) / 1e6;
  const durationSeconds = durationMs / 1000;

  return {
    algorithm,
    totalRequests: requestCount,
    allowedRequests: allowed,
    blockedRequests: blocked,
    executionTimeMs: Number(durationMs.toFixed(3)),
    throughputRps: Math.round(requestCount / durationSeconds),
    memoryDeltaBytes: memoryAfter - memoryBefore,
  };
}

// Calculate median execution time across benchmark rounds.
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  return sorted[middle];
}

function main() {
  console.log('\n======================================');
  console.log(' FLASHSHIELD ALGORITHM BENCHMARK');
  console.log('======================================\n');

  console.log('Warming up algorithms...');

  for (const algorithm of ALGORITHMS) {
    runBenchmark(algorithm, CONFIG.warmupRequests);
  }

  const results = [];

  for (const algorithm of ALGORITHMS) {
    console.log(`Benchmarking ${algorithm}...`);

    const rounds = [];

    for (let i = 0; i < CONFIG.rounds; i++) {
      rounds.push(
        runBenchmark(algorithm, CONFIG.requestCount)
      );
    }

    const executionTimes = rounds.map(
      (round) => round.executionTimeMs
    );

    const medianTime = median(executionTimes);
    const lastRound = rounds[rounds.length - 1];

    results.push({
      algorithm,
      totalRequests: CONFIG.requestCount,
      allowedRequests: lastRound.allowedRequests,
      blockedRequests: lastRound.blockedRequests,
      medianExecutionTimeMs: Number(medianTime.toFixed(3)),
      throughputRps: Math.round(
        CONFIG.requestCount / (medianTime / 1000)
      ),
      memoryDeltaBytes: lastRound.memoryDeltaBytes,
    });
  }

  // Save results where the backend expects the benchmark file.
  const outputDirectory = path.join(
    __dirname,
    '..',
    'benchmarks',
    'results'
  );

  fs.mkdirSync(outputDirectory, { recursive: true });

  const outputFile = path.join(
    outputDirectory,
    'benchmark-results.json'
  );

  const report = {
    generatedAt: new Date().toISOString(),
    settings: CONFIG,
    results,
  };

  fs.writeFileSync(
    outputFile,
    JSON.stringify(report, null, 2),
    'utf8'
  );

  console.log('\n======================================');
  console.log(' BENCHMARK RESULTS');
  console.log('======================================\n');

  console.table(
    results.map((result) => ({
      Algorithm: result.algorithm,
      Allowed: result.allowedRequests,
      Blocked: result.blockedRequests,
      'Time (ms)': result.medianExecutionTimeMs,
      'Throughput (req/s)': result.throughputRps,
      'Memory delta (bytes)': result.memoryDeltaBytes,
    }))
  );

  console.log(`\nResults saved to:\n${outputFile}`);
  console.log('\nBenchmark completed successfully!\n');
}

main();
