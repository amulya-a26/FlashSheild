import React, { useRef, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import { AlertCircleIcon, CheckCircleIcon, ZapIcon } from '../components/Icons';
import { extractApiError, runSimulation } from '../services/api';

export default function SimulatorPage({
  products,
  activeConfig,
  onDataChanged,
  onNavigate,
  activePage,
}) {
  const [clientId, setClientId] = useState('sim-customer-1');
  const [productId, setProductId] = useState(products[0]?.id || 'prod-101');
  const [algorithm, setAlgorithm] = useState(activeConfig?.algorithm || 'sliding-window');
  const [limit, setLimit] = useState(activeConfig?.limit || 5);
  const [windowSeconds, setWindowSeconds] = useState((activeConfig?.windowMs || 10000) / 1000);
  const [requestCount, setRequestCount] = useState(12);
  const [delayMs, setDelayMs] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [report, setReport] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const submitLockRef = useRef(false);

  async function handleRun(e) {
    e.preventDefault();
    if (submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    setIsRunning(true);
    setErrorMsg('');
    try {
      const data = await runSimulation({
        clientId,
        productId,
        algorithm,
        limit: Number(limit),
        windowMs: Number(windowSeconds) * 1000,
        requestCount: Number(requestCount),
        delayMs: Number(delayMs),
      });
      setReport(data);
      if (onDataChanged) {
        await onDataChanged();
      }
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      submitLockRef.current = false;
      setIsRunning(false);
    }
  }

  function applyPreset(presetLimit, presetWindow, presetCount) {
    setLimit(presetLimit);
    setWindowSeconds(presetWindow);
    setRequestCount(presetCount);
  }

  return (
    <AdminLayout
      activePage={activePage}
      onNavigate={onNavigate}
      activeAlgorithm={activeConfig?.algorithm}
    >
      <div className="section-heading" style={{ marginTop: 0 }}>
        <div>
          <h2>Purchase Request Burst Simulator</h2>
          <p>
            Dispatch real request bursts to <code>POST /api/simulate</code> and inspect live
            ALLOW/BLOCK outcomes using isolated test counters.
          </p>
        </div>
      </div>

      <div className="alert alert-info">
        <AlertCircleIcon size={18} />
        <div style={{ fontSize: '0.85rem' }}>
          <strong>Isolated Simulation:</strong> Simulations run in independent test mode (
          <code>source = simulator</code>) and never overwrite the globally active Storefront
          algorithm (<span className="mono">{activeConfig?.algorithm || 'loading'}</span>).
        </div>
      </div>

      {errorMsg && (
        <div className="alert alert-danger" role="alert">
          <AlertCircleIcon size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="simulator-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Simulation Parameters</h3>
              <p className="panel-subtitle">Applies active policy and runs sequential requests.</p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <button
              type="button"
              className="preset-chip"
              onClick={() => applyPreset(5, 10, 5)}
            >
              Within Limit (5/5)
            </button>
            <button
              type="button"
              className="preset-chip"
              onClick={() => applyPreset(5, 10, 12)}
            >
              Burst Overflow (12/5)
            </button>
            <button
              type="button"
              className="preset-chip"
              onClick={() => applyPreset(10, 10, 25)}
            >
              Flash Spike (25/10)
            </button>
          </div>

          <form onSubmit={handleRun} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="field">
              <label htmlFor="sim-client">Client ID</label>
              <input
                id="sim-client"
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="sim-product">Target Product</label>
              <select
                id="sim-product"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="sim-algo">Rate-Limiting Algorithm</label>
              <select
                id="sim-algo"
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value)}
              >
                <option value="fixed-window">Fixed Window Counter (Baseline)</option>
                <option value="sliding-window">Sliding Window Counter</option>
                <option value="token-bucket">Token Bucket</option>
              </select>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="sim-limit">Request Limit</label>
                <input
                  id="sim-limit"
                  type="number"
                  min="1"
                  max="500"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="sim-window">Window (sec)</label>
                <input
                  id="sim-window"
                  type="number"
                  min="1"
                  max="3600"
                  value={windowSeconds}
                  onChange={(e) => setWindowSeconds(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="sim-count">Requests (1-200)</label>
                <input
                  id="sim-count"
                  type="number"
                  min="1"
                  max="200"
                  value={requestCount}
                  onChange={(e) => setRequestCount(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="sim-delay">Step Delay (ms)</label>
                <input
                  id="sim-delay"
                  type="number"
                  min="0"
                  max="2000"
                  value={delayMs}
                  onChange={(e) => setDelayMs(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={isRunning}>
              <ZapIcon size={16} />
              <span>{isRunning ? 'Executing Burst...' : 'Send Requests'}</span>
            </button>
          </form>
        </div>

        <div>
          {!report ? (
            <div className="panel" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
              <h3 className="panel-title">Ready to Simulate Traffic</h3>
              <p className="panel-subtitle" style={{ maxWidth: '420px', margin: '0.4rem auto 0' }}>
                Configure your client ID, algorithm, and burst size on the left, then click{' '}
                <strong>Send Requests</strong> to inspect HTTP 200 vs 429 decisions.
              </p>
            </div>
          ) : (
            <>
              <div className="grid-stats">
                <div className="stat-card">
                  <div className="stat-label">Total Sent</div>
                  <div className="stat-value">{report.summary.totalRequests}</div>
                  <div className="stat-hint mono">{report.summary.algorithm}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Allowed (200)</div>
                  <div className="stat-value text-success">{report.summary.allowedCount}</div>
                  <div className="stat-hint">{report.summary.successRate}% acceptance</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Blocked (429)</div>
                  <div className="stat-value text-danger">{report.summary.blockedCount}</div>
                  <div className="stat-hint">Rate-limit enforced</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Total Duration</div>
                  <div className="stat-value">{report.summary.totalDurationMs} ms</div>
                  <div className="stat-hint">
                    Quota {report.summary.limit} / {report.summary.windowMs / 1000}s
                  </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <div>
                    <h3 className="panel-title">Individual Request Outcomes</h3>
                    <p className="panel-subtitle">
                      Real backend responses for client <code>{report.summary.clientId}</code>
                    </p>
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Request ID</th>
                        <th>Decision</th>
                        <th>Status</th>
                        <th>Remaining</th>
                        <th>Latency</th>
                        <th>Response Message</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.results.map((item, idx) => (
                        <tr key={item.requestId}>
                          <td>{idx + 1}</td>
                          <td className="mono">{item.requestId}</td>
                          <td>
                            <span className={`badge ${item.allowed ? 'badge-allow' : 'badge-block'}`}>
                              {item.allowed ? (
                                <CheckCircleIcon size={12} />
                              ) : (
                                <AlertCircleIcon size={12} />
                              )}
                              <span>{item.decision}</span>
                            </span>
                          </td>
                          <td className="mono">{item.httpStatus}</td>
                          <td>{item.remaining}</td>
                          <td className="mono">{item.responseTimeMs} ms</td>
                          <td className="wrap">{item.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
