import React, { useEffect, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  RefreshIcon,
  ShieldIcon,
  ZapIcon,
} from '../components/Icons';
import {
  extractApiError,
  fetchAlgorithmState,
  fetchDashboard,
  sendIndependentTest,
} from '../services/api';

export default function FixedWindowPage({
  defaultClientId,
  activeConfig,
  onDataChanged,
  activePage,
  onNavigate,
}) {
  const [clientId, setClientId] = useState(defaultClientId || 'fw-tester-1');
  const [scope, setScope] = useState('test');
  const [testLimit, setTestLimit] = useState(
    activeConfig?.algorithms?.['fixed-window']?.limit || activeConfig?.limit || 5
  );
  const [testWindowSec, setTestWindowSec] = useState(
    (activeConfig?.algorithms?.['fixed-window']?.windowMs || activeConfig?.windowMs || 10000) / 1000
  );
  const [statePayload, setStatePayload] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [probeInfo, setProbeInfo] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  async function loadData(targetClient = clientId, targetScope = scope) {
    setLoading(true);
    setErrorMsg('');
    try {
      const [algoState, dashData] = await Promise.all([
        fetchAlgorithmState('fixed-window', {
          clientId: targetClient.trim() || 'fw-tester-1',
          scope: targetScope,
        }),
        fetchDashboard(),
      ]);
      setStatePayload(algoState);
      setDashboard(dashData);
      setNowMs(Date.now());
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData(clientId, scope);
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, [scope]);

  async function handleProbe() {
    setErrorMsg('');
    const parsedLimit = Number(testLimit);
    const parsedWindowMs = Math.round(Number(testWindowSec) * 1000);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 10000) {
      setErrorMsg('Test Limit must be a whole number between 1 and 10000.');
      return;
    }
    if (!Number.isFinite(parsedWindowMs) || parsedWindowMs < 100 || parsedWindowMs > 3600000) {
      setErrorMsg('Test Window Duration must be between 0.1 and 3600 seconds.');
      return;
    }

    try {
      const res = await sendIndependentTest('fixed-window', {
        clientId: clientId.trim() || 'fw-tester-1',
        productId: 'prod-101',
        limit: parsedLimit,
        windowMs: parsedWindowMs,
      });
      setProbeInfo(res);
      setScope('test');
      await loadData(clientId, 'test');
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    }
  }

  const effectiveConfig = statePayload?.config || {
    limit: Number(testLimit) || 5,
    windowMs: Math.round(Number(testWindowSec) * 1000) || 10000,
  };
  const windowDurationMs = effectiveConfig.windowMs || 10000;
  const limit = effectiveConfig.limit || 5;
  const currentWindowId = Math.floor(nowMs / windowDurationMs);
  const windowStartMs = currentWindowId * windowDurationMs;
  const resetAtMs = windowStartMs + windowDurationMs;
  const msUntilReset = Math.max(0, resetAtMs - nowMs);
  const elapsedMs = Math.max(0, nowMs - windowStartMs);
  const windowElapsedPct = Math.min(100, Math.round((elapsedMs / windowDurationMs) * 100));

  const activeClient = statePayload?.activeClient;
  const currentCount =
    activeClient && activeClient.windowId === currentWindowId ? activeClient.currentCount : 0;
  const remaining = Math.max(0, limit - currentCount);
  const usagePct = Math.min(100, Math.round((currentCount / limit) * 100));

  const fwSummary = dashboard?.algorithmBreakdown?.find((a) => a.algorithm === 'fixed-window') || {
    total: 0,
    allowed: 0,
    blocked: 0,
  };

  return (
    <AdminLayout
      activePage={activePage}
      onNavigate={onNavigate}
      activeAlgorithm={statePayload?.globalActiveAlgorithm || activeConfig?.algorithm}
    >
      <div className="section-heading" style={{ marginTop: 0 }}>
        <div>
          <h2>Fixed Window Counter Dashboard</h2>
          <p>
            Independent testing &amp; live state inspection. Discrete{' '}
            <span className="mono">{windowDurationMs / 1000}s</span> buckets reset at every boundary.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={() => loadData(clientId, scope)}>
            <RefreshIcon size={15} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handleProbe}>
            <ZapIcon size={15} />
            <span>Send 1 Fixed-Window Test</span>
          </button>
        </div>
      </div>

      <div className="alert alert-info">
        <ShieldIcon size={18} />
        <div style={{ fontSize: '0.85rem' }}>
          <strong>Isolated Independent Testing:</strong> Running tests here executes{' '}
          <code>fixed-window</code> using separate test counters (<code>test_rate_limit_states</code>
          ) and does <strong>not</strong> change the globally active Storefront algorithm (
          <span className="mono">{statePayload?.globalActiveAlgorithm || activeConfig?.algorithm}</span>
          ).
        </div>
      </div>

      <div className="panel">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="fw-client">Test Client ID</label>
            <input
              id="fw-client"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="fw-limit">Test Request Limit</label>
            <input
              id="fw-limit"
              type="number"
              min="1"
              max="10000"
              value={testLimit}
              onChange={(e) => setTestLimit(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="fw-window">Test Window (seconds)</label>
            <input
              id="fw-window"
              type="number"
              min="0.1"
              max="3600"
              step="0.5"
              value={testWindowSec}
              onChange={(e) => setTestWindowSec(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="fw-scope">Inspect Counter Scope</label>
            <select id="fw-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="test">Independent Test Counters</option>
              <option value="storefront">Live Storefront Counters</option>
            </select>
          </div>
        </div>
      </div>

      {probeInfo && (
        <div className={`alert ${probeInfo.allowed ? 'alert-success' : 'alert-danger'}`} role="status">
          {probeInfo.allowed ? <CheckCircleIcon size={18} /> : <AlertCircleIcon size={18} />}
          <div>
            <strong>
              {probeInfo.decision} (HTTP {probeInfo.httpStatus})
            </strong>{' '}
            — Independent Test count in window <span className="mono">{probeInfo.details.windowId}</span>:{' '}
            <strong>
              {probeInfo.details.currentCount} / {probeInfo.limit}
            </strong>{' '}
            ({probeInfo.responseTimeMs} ms)
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="alert alert-danger" role="alert">
          <AlertCircleIcon size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && !statePayload ? (
        <div className="panel">Loading Fixed Window telemetry...</div>
      ) : (
        <>
          <div className="grid-stats">
            <div className="stat-card">
              <div className="stat-label">Request Limit</div>
              <div className="stat-value">{limit}</div>
              <div className="stat-hint">Scope: {scope}</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Current Request Count</div>
              <div className="stat-value text-royal">{currentCount}</div>
              <div className="stat-hint">Client: {clientId.trim() || 'fw-tester-1'}</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Window Duration</div>
              <div className="stat-value">{(windowDurationMs / 1000).toFixed(1)}s</div>
              <div className="stat-hint">{windowDurationMs} ms</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Remaining Requests</div>
              <div className={`stat-value ${remaining === 0 ? 'text-danger' : 'text-success'}`}>
                {remaining}
              </div>
              <div className="stat-hint">Before HTTP 429</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                <span>Window Resets In</span>
                <ClockIcon size={14} />
              </div>
              <div className="stat-value text-teal">{(msUntilReset / 1000).toFixed(1)}s</div>
              <div className="stat-hint">At {new Date(resetAtMs).toLocaleTimeString()}</div>
            </div>
          </div>

          <div className="split-grid">
            <div className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Window Utilization &amp; Reset Cycle</h3>
                  <p className="panel-subtitle">
                    Counter resets immediately to 0 when the window timer reaches 100%.
                  </p>
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span>Quota Used ({clientId.trim() || 'fw-tester-1'})</span>
                  <span className="mono">
                    {currentCount} / {limit} ({usagePct}%)
                  </span>
                </div>
                <div className="bar-track" style={{ marginTop: '0.35rem' }}>
                  <div
                    className={`bar-fill ${usagePct >= 100 ? 'danger' : ''}`}
                    style={{ width: `${usagePct}%` }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '1.15rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span>Current Window Progress</span>
                  <span className="mono">{windowElapsedPct}% elapsed</span>
                </div>
                <div className="bar-track" style={{ marginTop: '0.35rem' }}>
                  <div className="bar-fill teal" style={{ width: `${windowElapsedPct}%` }} />
                </div>
              </div>

              <div className="formula-box">
                windowId = Math.floor(timestampMs / {windowDurationMs}) ={' '}
                <span className="formula-highlight">{currentWindowId}</span>
                <br />
                decision = currentCount ({currentCount}) &lt; limit ({limit}) →{' '}
                <span className="formula-highlight">
                  {currentCount < limit ? 'ALLOW (200)' : 'BLOCK (429)'}
                </span>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Fixed Window Recorded Totals</h3>
                  <p className="panel-subtitle">
                    Logged evaluations for <code>fixed-window</code> across Storefront and tests.
                  </p>
                </div>
              </div>

              <div className="grid-stats" style={{ marginBottom: '1rem' }}>
                <div className="stat-card">
                  <div className="stat-label">Total Logged</div>
                  <div className="stat-value">{fwSummary.total}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Allowed</div>
                  <div className="stat-value text-success">{fwSummary.allowed}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Blocked</div>
                  <div className="stat-value text-danger">{fwSummary.blocked}</div>
                </div>
              </div>

              <div className="alert alert-info" style={{ marginBottom: 0 }}>
                <AlertCircleIcon size={18} />
                <div style={{ fontSize: '0.84rem' }}>
                  <strong>Boundary Burst Limitation:</strong> Up to <code>{limit}</code> requests
                  near the end of a window plus <code>{limit}</code> requests right after reset
                  admits <strong>{limit * 2} requests</strong> across a single window span.
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </AdminLayout>
  );
}
