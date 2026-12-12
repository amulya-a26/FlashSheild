import React, { useEffect, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import { AlertCircleIcon, BarChartIcon } from '../components/Icons';
import { extractApiError, fetchBenchmarks } from '../services/api';

const ALGORITHM_PROFILES = [
  {
    id: 'fixed-window',
    name: 'Fixed Window Counter (Naive Baseline)',
    timeComplexity: 'O(1) per request',
    spaceComplexity: 'O(1) per client (2 fields)',
    boundaryBehavior: 'Vulnerable to 2x boundary burst across window edges.',
    tradeOff: 'Fastest simple counter reset, but admits double the quota around boundaries.',
  },
  {
    id: 'sliding-window',
    name: 'Sliding Window Counter (Improved)',
    timeComplexity: 'O(1) per request',
    spaceComplexity: 'O(1) per client (3 fields)',
    boundaryBehavior: 'Eliminates boundary spike using weighted previous-window overlap.',
    tradeOff: 'Uses constant arithmetic to smooth boundary bursts.',
  },
  {
    id: 'token-bucket',
    name: 'Token Bucket (Lazy Refill)',
    timeComplexity: 'O(1) per request (no timers)',
    spaceComplexity: 'O(1) per client (2 fields)',
    boundaryBehavior: 'Caps initial burst to bucket capacity and refills steadily over time.',
    tradeOff: 'Balances burst tolerance and steady rate; requires capacity & refill tuning.',
  },
];

export default function ComparisonPage({ activeConfig, activePage, onNavigate }) {
  const [benchPayload, setBenchPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function loadBenchmarks() {
      setLoading(true);
      setErrorMsg('');
      try {
        const data = await fetchBenchmarks();
        setBenchPayload(data);
      } catch (err) {
        setErrorMsg(extractApiError(err).message);
      } finally {
        setLoading(false);
      }
    }
    loadBenchmarks();
  }, []);

  const results = benchPayload?.results;
  const boundaryRows = results?.workloads?.boundaryCluster?.results || [];
  const sustainedRows = results?.workloads?.sustainedTraffic?.results || [];
  const memoryRows = results?.memoryFootprint?.results || [];

  return (
    <AdminLayout
      activePage={activePage}
      onNavigate={onNavigate}
      activeAlgorithm={activeConfig?.algorithm}
    >
      <div className="section-heading" style={{ marginTop: 0 }}>
        <div>
          <h2>Algorithm Comparison &amp; Measured Benchmarks</h2>
          <p>
            Comparing naive Fixed Window Counter against Sliding Window Counter and Token Bucket
            from <code>benchmarks/results/benchmark-results.json</code>.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="alert alert-danger" role="alert">
          <AlertCircleIcon size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="panel">Loading measured benchmark results...</div>
      ) : !benchPayload?.available || !results ? (
        <div className="alert alert-info">
          <BarChartIcon size={18} />
          <span>{benchPayload?.message || 'No benchmark results available yet.'}</span>
        </div>
      ) : (
        <>
          <div className="alert alert-info">
            <BarChartIcon size={19} />
            <div>
              <strong>Headline Benchmark Result:</strong> {results.headlineFinding.description}
              <p className="panel-subtitle" style={{ margin: '0.5rem 0 0' }}>
                Simulated timestamps: {results.workloads.boundaryCluster.timeSpanMs[0]}–
                {results.workloads.boundaryCluster.timeSpanMs[1]} ms (
                {results.headlineFinding.boundaryClusterSpanMs} ms span). Execution time is
                separately measured with <code>process.hrtime.bigint()</code>; it excludes HTTP,
                MySQL, and frontend overhead.
              </p>
              <p className="panel-subtitle" style={{ margin: '0.25rem 0 0' }}>
                Generated {new Date(results.generatedAt).toLocaleString()} on Node.js{' '}
                {results.nodeVersion} ({results.platform}).
              </p>
            </div>
          </div>

          <div className="grid-stats">
            <div className="stat-card">
              <div className="stat-label">Configured Limit</div>
              <div className="stat-value">
                {results.configuration.limit} / {results.configuration.windowMs / 1000}s
              </div>
              <div className="stat-hint">
                {results.workloads.boundaryCluster.datasetSize} clustered requests in{' '}
                {results.headlineFinding.boundaryClusterSpanMs}ms
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Fixed Window Admitted</div>
              <div className="stat-value text-danger">
                {results.headlineFinding.fixedWindowAllowed}
              </div>
              <div className="stat-hint">
                +{results.headlineFinding.fixedWindowExcessRequests} excess (2× limit)
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Sliding Window Admitted</div>
              <div className="stat-value text-success">
                {results.headlineFinding.slidingWindowAllowed}
              </div>
              <div className="stat-hint">
                {results.headlineFinding.slidingWindowExcessRequests} excess requests
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Token Bucket Admitted</div>
              <div className="stat-value text-success">
                {results.headlineFinding.tokenBucketAllowed}
              </div>
              <div className="stat-hint">
                {results.headlineFinding.tokenBucketExcessRequests} excess requests
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Workload 1: {results.workloads.boundaryCluster.name}</h3>
                <p className="panel-subtitle">
                  Demonstrates boundary-burst over-admission by Fixed Window Counter.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Algorithm</th>
                    <th>Total</th>
                    <th>Allowed</th>
                    <th>Blocked</th>
                    <th>Excess Over Limit</th>
                    <th>Avg Exec / Req</th>
                    <th>Throughput</th>
                    <th>Admission Comparison</th>
                  </tr>
                </thead>
                <tbody>
                  {boundaryRows.map((row) => (
                    <tr key={row.algorithm}>
                      <td>
                        <span className="badge badge-algo">{row.algorithm}</span>
                      </td>
                      <td>{row.totalRequests}</td>
                      <td>{row.allowed}</td>
                      <td>{row.blocked}</td>
                      <td
                        className={row.excessOverLimit > 0 ? 'text-danger' : 'text-success'}
                        style={{ fontWeight: 700 }}
                      >
                        {row.excessOverLimit}
                      </td>
                      <td className="mono">{row.avgExecTimePerRequestUs} us</td>
                      <td className="mono">{row.throughputReqPerSec.toLocaleString()} req/s</td>
                      <td style={{ minWidth: '160px' }}>
                        <div className="bar-track">
                          <div
                            className={`bar-fill ${row.excessOverLimit > 0 ? 'danger' : 'teal'}`}
                            style={{ width: `${Math.min(100, (row.allowed / 25) * 100)}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="split-grid">
            <div className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Workload 2: Sustained Traffic (40s)</h3>
                  <p className="panel-subtitle">200 requests spaced evenly across 4 windows.</p>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Algorithm</th>
                      <th>Allowed</th>
                      <th>Blocked</th>
                      <th>Avg Exec</th>
                      <th>Throughput</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sustainedRows.map((row) => (
                      <tr key={row.algorithm}>
                        <td>
                          <span className="badge badge-algo">{row.algorithm}</span>
                        </td>
                        <td>{row.allowed}</td>
                        <td>{row.blocked}</td>
                        <td className="mono">{row.avgExecTimePerRequestUs} us</td>
                        <td className="mono">{row.throughputReqPerSec.toLocaleString()} req/s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">
                    Memory Footprint ({results.memoryFootprint.clientCount.toLocaleString()} Clients)
                  </h3>
                  <p className="panel-subtitle">
                    Approximate V8 heap delta for unique client state; not exact retained size.
                  </p>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Algorithm</th>
                      <th>Clients</th>
                      <th>Heap Delta</th>
                      <th>Est. / Client</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memoryRows.map((m) => (
                      <tr key={m.algorithm}>
                        <td>
                          <span className="badge badge-algo">{m.algorithm}</span>
                        </td>
                        <td>{m.clientCount.toLocaleString()}</td>
                        <td className="mono">{m.heapDeltaKB} KB</td>
                        <td className="mono">~{m.bytesPerClientEstimate} B</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Algorithm Characteristics, Complexity &amp; Trade-Offs</h3>
            <p className="panel-subtitle">Summary of asymptotic guarantees and design trade-offs.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Algorithm</th>
                <th>Time Complexity</th>
                <th>Space Complexity</th>
                <th>Boundary Burst Behavior</th>
                <th>Trade-Off Summary</th>
              </tr>
            </thead>
            <tbody>
              {ALGORITHM_PROFILES.map((p) => (
                <tr key={p.id}>
                  <td className="wrap">
                    <strong>{p.name}</strong>
                  </td>
                  <td>{p.timeComplexity}</td>
                  <td>{p.spaceComplexity}</td>
                  <td className="wrap">{p.boundaryBehavior}</td>
                  <td className="wrap">{p.tradeOff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
