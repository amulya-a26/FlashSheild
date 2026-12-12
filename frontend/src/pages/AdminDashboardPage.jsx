import React, { useEffect, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import {
  ActivityIcon,
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  DropletIcon,
  RefreshIcon,
  ShieldIcon,
} from '../components/Icons';
import {
  activatePolicy,
  extractApiError,
  fetchDashboard,
  resetBackendState,
} from '../services/api';

function formatSourceBadge(source) {
  if (source === 'storefront' || source === 'buy-now') {
    return { label: 'Storefront', className: 'badge-teal' };
  }
  if (source === 'simulator') {
    return { label: 'Simulator Test', className: 'badge-muted' };
  }
  return { label: 'Independent Test', className: 'badge-muted' };
}

export default function AdminDashboardPage({ onDataChanged, activePage, onNavigate }) {
  const [dashboard, setDashboard] = useState(null);
  const [fwLimit, setFwLimit] = useState(5);
  const [fwWindowSec, setFwWindowSec] = useState(10);
  const [swLimit, setSwLimit] = useState(5);
  const [swWindowSec, setSwWindowSec] = useState(10);
  const [tbCapacity, setTbCapacity] = useState(5);
  const [tbRefillRate, setTbRefillRate] = useState(0.5);

  const [loading, setLoading] = useState(true);
  const [activatingAlgo, setActivatingAlgo] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  function hydrateInputsFromConfig(cfg) {
    if (!cfg) return;
    const algos = cfg.algorithms || {};
    const fw = algos['fixed-window'] || cfg;
    const sw = algos['sliding-window'] || cfg;
    const tb = algos['token-bucket'] || cfg;

    setFwLimit(fw.limit ?? cfg.limit ?? 5);
    setFwWindowSec(Number(((fw.windowMs ?? cfg.windowMs ?? 10000) / 1000).toFixed(2)));

    setSwLimit(sw.limit ?? cfg.limit ?? 5);
    setSwWindowSec(Number(((sw.windowMs ?? cfg.windowMs ?? 10000) / 1000).toFixed(2)));

    setTbCapacity(tb.capacity ?? cfg.limit ?? 5);
    setTbRefillRate(tb.refillRatePerSec ?? cfg.refillRatePerSec ?? 0.5);
  }

  async function loadDashboard() {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchDashboard();
      setDashboard(data);
      hydrateInputsFromConfig(data.config);
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleActivate(targetAlgorithm) {
    setStatusMsg('');
    setErrorMsg('');

    let payload;
    if (targetAlgorithm === 'fixed-window') {
      const parsedLimit = Number(fwLimit);
      const parsedWindowMs = Math.round(Number(fwWindowSec) * 1000);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 10000) {
        setErrorMsg('Fixed Window Request Limit must be a whole number between 1 and 10000.');
        return;
      }
      if (!Number.isFinite(parsedWindowMs) || parsedWindowMs < 100 || parsedWindowMs > 3600000) {
        setErrorMsg('Fixed Window Duration must be between 0.1 and 3600 seconds.');
        return;
      }
      payload = { algorithm: 'fixed-window', limit: parsedLimit, windowMs: parsedWindowMs };
    } else if (targetAlgorithm === 'sliding-window') {
      const parsedLimit = Number(swLimit);
      const parsedWindowMs = Math.round(Number(swWindowSec) * 1000);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 10000) {
        setErrorMsg('Sliding Window Request Limit must be a whole number between 1 and 10000.');
        return;
      }
      if (!Number.isFinite(parsedWindowMs) || parsedWindowMs < 100 || parsedWindowMs > 3600000) {
        setErrorMsg('Sliding Window Duration must be between 0.1 and 3600 seconds.');
        return;
      }
      payload = { algorithm: 'sliding-window', limit: parsedLimit, windowMs: parsedWindowMs };
    } else {
      const parsedCapacity = Number(tbCapacity);
      const parsedRefill = Number(tbRefillRate);
      if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 10000) {
        setErrorMsg('Token Bucket Capacity must be a whole number between 1 and 10000.');
        return;
      }
      if (!Number.isFinite(parsedRefill) || parsedRefill <= 0 || parsedRefill > 100000) {
        setErrorMsg('Token Bucket Refill Rate must be greater than 0.');
        return;
      }
      payload = {
        algorithm: 'token-bucket',
        capacity: parsedCapacity,
        refillRatePerSec: parsedRefill,
      };
    }

    setActivatingAlgo(targetAlgorithm);
    try {
      const res = await activatePolicy(payload);
      setStatusMsg(
        `Global Storefront algorithm updated to ${res.activeAlgorithm}. Subsequent Buy Now requests will enforce this policy.`
      );
      await loadDashboard();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setActivatingAlgo(null);
    }
  }

  async function handleReset() {
    setStatusMsg('');
    setErrorMsg('');
    try {
      await resetBackendState();
      setStatusMsg('All rate limiter counters, logs, and dashboard statistics have been reset.');
      await loadDashboard();
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    }
  }

  const activeAlgorithm = dashboard?.selectedAlgorithm;
  const maxAlgoTotal = dashboard
    ? Math.max(1, ...dashboard.algorithmBreakdown.map((item) => item.total))
    : 1;

  return (
    <AdminLayout
      activePage={activePage}
      onNavigate={onNavigate}
      activeAlgorithm={activeAlgorithm}
    >
      <div className="section-heading" style={{ marginTop: 0 }}>
        <div>
          <h2>Admin Overview &amp; Policy Control</h2>
          <p>
            Activate the global Storefront rate-limiting algorithm, monitor real traffic, and
            inspect audit records persisted in MySQL.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={loadDashboard}>
            <RefreshIcon size={15} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn btn-danger-outline" onClick={handleReset}>
            Reset Data
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="alert alert-success" role="status">
          <CheckCircleIcon size={18} />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="alert alert-danger" role="alert">
          <AlertCircleIcon size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && !dashboard ? (
        <div className="panel">Loading dashboard telemetry...</div>
      ) : dashboard ? (
        <>
          <section className="panel" aria-labelledby="control-center-heading">
            <div className="panel-header">
              <div>
                <h3 id="control-center-heading" className="panel-title" style={{ fontSize: '1.15rem' }}>
                  Algorithm Control Center
                </h3>
                <p className="panel-subtitle">
                  Only one algorithm is globally active on the Storefront at a time. Activating a
                  card persists the policy in MySQL across restarts.
                </p>
              </div>
              {dashboard.config?.updatedAt && (
                <span className="status-pill">
                  Last Updated: {new Date(dashboard.config.updatedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            <div className="control-center-grid">
              {/* Card 1: Fixed Window Counter */}
              <article
                className={`algo-control-card ${
                  activeAlgorithm === 'fixed-window' ? 'is-active' : ''
                }`}
              >
                <div className="algo-card-top">
                  <div>
                    <h4 className="algo-card-title">
                      <ClockIcon size={15} style={{ verticalAlign: '-2px', marginRight: '6px' }} />
                      Fixed Window Counter
                    </h4>
                    <p className="algo-card-desc">
                      Discrete interval counter; resets at each fixed window boundary.
                    </p>
                  </div>
                  <span
                    className={
                      activeAlgorithm === 'fixed-window'
                        ? 'status-active-pill'
                        : 'status-inactive-pill'
                    }
                  >
                    {activeAlgorithm === 'fixed-window' ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>

                <div className="field">
                  <label htmlFor="cc-fw-limit">Request Limit</label>
                  <input
                    id="cc-fw-limit"
                    type="number"
                    min="1"
                    max="10000"
                    value={fwLimit}
                    onChange={(e) => setFwLimit(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="cc-fw-window">Window Duration (seconds)</label>
                  <input
                    id="cc-fw-window"
                    type="number"
                    min="0.1"
                    max="3600"
                    step="0.5"
                    value={fwWindowSec}
                    onChange={(e) => setFwWindowSec(e.target.value)}
                  />
                </div>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className={`btn ${
                      activeAlgorithm === 'fixed-window' ? 'btn-navy' : 'btn-primary'
                    }`}
                    disabled={activatingAlgo !== null}
                    onClick={() => handleActivate('fixed-window')}
                  >
                    {activatingAlgo === 'fixed-window'
                      ? 'Activating...'
                      : 'Activate Fixed Window'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onNavigate('fixed-window')}
                  >
                    Open Fixed Window Tester
                  </button>
                </div>
              </article>

              {/* Card 2: Sliding Window Counter */}
              <article
                className={`algo-control-card ${
                  activeAlgorithm === 'sliding-window' ? 'is-active' : ''
                }`}
              >
                <div className="algo-card-top">
                  <div>
                    <h4 className="algo-card-title">
                      <ActivityIcon
                        size={15}
                        style={{ verticalAlign: '-2px', marginRight: '6px' }}
                      />
                      Sliding Window Counter
                    </h4>
                    <p className="algo-card-desc">
                      Weighted overlap formula smoothing boundary burst spikes.
                    </p>
                  </div>
                  <span
                    className={
                      activeAlgorithm === 'sliding-window'
                        ? 'status-active-pill'
                        : 'status-inactive-pill'
                    }
                  >
                    {activeAlgorithm === 'sliding-window' ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>

                <div className="field">
                  <label htmlFor="cc-sw-limit">Request Limit</label>
                  <input
                    id="cc-sw-limit"
                    type="number"
                    min="1"
                    max="10000"
                    value={swLimit}
                    onChange={(e) => setSwLimit(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="cc-sw-window">Window Duration (seconds)</label>
                  <input
                    id="cc-sw-window"
                    type="number"
                    min="0.1"
                    max="3600"
                    step="0.5"
                    value={swWindowSec}
                    onChange={(e) => setSwWindowSec(e.target.value)}
                  />
                </div>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className={`btn ${
                      activeAlgorithm === 'sliding-window' ? 'btn-navy' : 'btn-primary'
                    }`}
                    disabled={activatingAlgo !== null}
                    onClick={() => handleActivate('sliding-window')}
                  >
                    {activatingAlgo === 'sliding-window'
                      ? 'Activating...'
                      : 'Activate Sliding Window'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onNavigate('sliding-window')}
                  >
                    Open Sliding Window Tester
                  </button>
                </div>
              </article>

              {/* Card 3: Token Bucket */}
              <article
                className={`algo-control-card ${
                  activeAlgorithm === 'token-bucket' ? 'is-active' : ''
                }`}
              >
                <div className="algo-card-top">
                  <div>
                    <h4 className="algo-card-title">
                      <DropletIcon
                        size={15}
                        style={{ verticalAlign: '-2px', marginRight: '6px' }}
                      />
                      Token Bucket
                    </h4>
                    <p className="algo-card-desc">
                      Controlled burst capacity with continuous lazy token refill.
                    </p>
                  </div>
                  <span
                    className={
                      activeAlgorithm === 'token-bucket'
                        ? 'status-active-pill'
                        : 'status-inactive-pill'
                    }
                  >
                    {activeAlgorithm === 'token-bucket' ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>

                <div className="field">
                  <label htmlFor="cc-tb-capacity">Bucket Capacity</label>
                  <input
                    id="cc-tb-capacity"
                    type="number"
                    min="1"
                    max="10000"
                    value={tbCapacity}
                    onChange={(e) => setTbCapacity(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="cc-tb-refill">Token Refill Rate (tokens/sec)</label>
                  <input
                    id="cc-tb-refill"
                    type="number"
                    min="0.01"
                    max="100000"
                    step="0.1"
                    value={tbRefillRate}
                    onChange={(e) => setTbRefillRate(e.target.value)}
                  />
                </div>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className={`btn ${
                      activeAlgorithm === 'token-bucket' ? 'btn-navy' : 'btn-primary'
                    }`}
                    disabled={activatingAlgo !== null}
                    onClick={() => handleActivate('token-bucket')}
                  >
                    {activatingAlgo === 'token-bucket'
                      ? 'Activating...'
                      : 'Activate Token Bucket'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onNavigate('token-bucket')}
                  >
                    Open Token Bucket Tester
                  </button>
                </div>
              </article>
            </div>
          </section>

          <div className="grid-stats">
            <div className="stat-card">
              <div className="stat-label">
                <span>Total Requests</span>
                <ActivityIcon size={14} />
              </div>
              <div className="stat-value">{dashboard.totalRequests}</div>
              <div className="stat-hint">
                Storefront: {dashboard.storefrontStats?.total ?? 0} · Tests:{' '}
                {dashboard.testStats?.total ?? 0}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Allowed (200)</div>
              <div className="stat-value text-success">{dashboard.allowedRequests}</div>
              <div className="stat-hint">
                Storefront: {dashboard.storefrontStats?.allowed ?? 0} · Tests:{' '}
                {dashboard.testStats?.allowed ?? 0}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Blocked (429)</div>
              <div className="stat-value text-danger">{dashboard.blockedRequests}</div>
              <div className="stat-hint">
                Storefront: {dashboard.storefrontStats?.blocked ?? 0} · Tests:{' '}
                {dashboard.testStats?.blocked ?? 0}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Success Rate</div>
              <div className="stat-value text-royal">{dashboard.successRate}%</div>
              <div className="stat-hint">Avg latency: {dashboard.avgResponseTimeMs} ms</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                <span>Active Storefront Policy</span>
                <ShieldIcon size={14} />
              </div>
              <div className="stat-value" style={{ fontSize: '1.1rem', paddingTop: '0.25rem' }}>
                {dashboard.selectedAlgorithm}
              </div>
              <div className="stat-hint">
                {dashboard.selectedAlgorithm === 'token-bucket'
                  ? `Cap ${dashboard.config.limit} · ${dashboard.config.refillRatePerSec} tok/s`
                  : `Limit ${dashboard.config.limit} / ${dashboard.config.windowMs / 1000}s`}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Request Activity by Algorithm</h3>
                <p className="panel-subtitle">
                  Combined Storefront and Independent Test evaluations across all three algorithms.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {dashboard.algorithmBreakdown.map((item) => {
                const allowedPct = Math.round((item.allowed / maxAlgoTotal) * 100);
                const blockedPct = Math.round((item.blocked / maxAlgoTotal) * 100);
                return (
                  <div key={item.algorithm}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.84rem',
                        marginBottom: '0.35rem',
                      }}
                    >
                      <span style={{ fontWeight: 600, color: 'var(--navy)' }}>
                        {item.algorithm}
                      </span>
                      <span className="mono" style={{ color: 'var(--muted)' }}>
                        {item.allowed} allowed · {item.blocked} blocked ({item.total} total)
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        height: '12px',
                        background: 'var(--surface-muted)',
                        borderRadius: '999px',
                        overflow: 'hidden',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div
                        style={{ width: `${allowedPct}%`, background: 'var(--teal)' }}
                        title={`Allowed: ${item.allowed}`}
                      />
                      <div
                        style={{ width: `${blockedPct}%`, background: 'var(--danger)' }}
                        title={`Blocked: ${item.blocked}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Recent Request Logs</h3>
                <p className="panel-subtitle">
                  Shows real algorithm used and whether traffic originated from Storefront or
                  Independent Testing.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('logs')}
              >
                View All Logs
              </button>
            </div>

            {dashboard.recentActivity.length === 0 ? (
              <p style={{ color: 'var(--muted)', margin: 0 }}>
                No requests logged yet. Click Buy Now on the Storefront or run an Independent Test.
              </p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>Source</th>
                      <th>Client ID</th>
                      <th>Product</th>
                      <th>Algorithm</th>
                      <th>Decision</th>
                      <th>HTTP</th>
                      <th>Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.recentActivity.slice(0, 8).map((log) => {
                      const sourceBadge = formatSourceBadge(log.source);
                      return (
                        <tr key={log.requestId}>
                          <td className="mono">{log.requestId}</td>
                          <td>
                            <span className={`badge ${sourceBadge.className}`}>
                              {sourceBadge.label}
                            </span>
                          </td>
                          <td className="mono">{log.clientId}</td>
                          <td>{log.productName || log.productId}</td>
                          <td>
                            <span className="badge badge-algo">{log.algorithm}</span>
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                log.decision === 'ALLOW' ? 'badge-allow' : 'badge-block'
                              }`}
                            >
                              {log.decision}
                            </span>
                          </td>
                          <td className="mono">{log.httpStatus}</td>
                          <td className="mono">{log.responseTimeMs} ms</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Client-Wise Request Statistics</h3>
                <p className="panel-subtitle">Per-client quota consumption and block ratios.</p>
              </div>
            </div>

            {dashboard.clientStats.length === 0 ? (
              <p style={{ color: 'var(--muted)', margin: 0 }}>
                No client traffic recorded yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Client ID</th>
                      <th>Total</th>
                      <th>Allowed</th>
                      <th>Blocked</th>
                      <th>Success Rate</th>
                      <th>Last Algorithm</th>
                      <th>Last Seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.clientStats.map((client) => (
                      <tr key={client.clientId}>
                        <td className="mono">{client.clientId}</td>
                        <td>{client.total}</td>
                        <td className="text-success" style={{ fontWeight: 600 }}>
                          {client.allowed}
                        </td>
                        <td className="text-danger" style={{ fontWeight: 600 }}>
                          {client.blocked}
                        </td>
                        <td>{client.successRate}%</td>
                        <td>
                          <span className="badge badge-algo">{client.lastAlgorithm}</span>
                        </td>
                        <td className="mono">{new Date(client.lastSeen).toLocaleTimeString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </AdminLayout>
  );
}
