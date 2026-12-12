import React, { useEffect, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import {
  AlertCircleIcon,
  CheckCircleIcon,
  DropletIcon,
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

export default function TokenBucketPage({
  defaultClientId,
  activeConfig,
  onDataChanged,
  activePage,
  onNavigate,
}) {
  const [clientId, setClientId] = useState(defaultClientId || 'tb-tester-1');
  const [scope, setScope] = useState('test');
  const [testCapacity, setTestCapacity] = useState(
    activeConfig?.algorithms?.['token-bucket']?.capacity || activeConfig?.limit || 5
  );
  const [testRefillRate, setTestRefillRate] = useState(
    activeConfig?.algorithms?.['token-bucket']?.refillRatePerSec ||
      activeConfig?.refillRatePerSec ||
      0.5
  );
  const [statePayload, setStatePayload] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [probeInfo, setProbeInfo] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  async function loadData(targetClient = clientId, targetScope = scope) {
    setLoading(true);
    setErrorMsg('');
    try {
      const [algoState, dashData] = await Promise.all([
        fetchAlgorithmState('token-bucket', {
          clientId: targetClient.trim() || 'tb-tester-1',
          scope: targetScope,
        }),
        fetchDashboard(),
      ]);
      setStatePayload(algoState);
      setDashboard(dashData);
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData(clientId, scope);
  }, [scope]);

  async function handleProbe() {
    setErrorMsg('');
    const parsedCapacity = Number(testCapacity);
    const parsedRefill = Number(testRefillRate);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 10000) {
      setErrorMsg('Test Bucket Capacity must be a whole number between 1 and 10000.');
      return;
    }
    if (!Number.isFinite(parsedRefill) || parsedRefill <= 0 || parsedRefill > 100000) {
      setErrorMsg('Test Refill Rate must be greater than 0.');
      return;
    }

    try {
      const res = await sendIndependentTest('token-bucket', {
        clientId: clientId.trim() || 'tb-tester-1',
        productId: 'prod-101',
        capacity: parsedCapacity,
        refillRatePerSec: parsedRefill,
      });
      setProbeInfo(res);
      setScope('test');
      await loadData(clientId, 'test');
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    }
  }

  const activeClient = statePayload?.activeClient;
  const capacity = activeClient?.capacity || Number(testCapacity) || 5;
  const refillRatePerSec = activeClient?.refillRatePerSec || Number(testRefillRate) || 0.5;
  const availableTokens = activeClient?.tokensAvailable ?? capacity;
  const fillPct = Math.min(100, Math.round((availableTokens / capacity) * 100));
  const wholeTokens = Math.floor(availableTokens + 1e-9);

  const tbSummary = dashboard?.algorithmBreakdown?.find((a) => a.algorithm === 'token-bucket') || {
    total: 0,
    allowed: 0,
    blocked: 0,
  };

  const slotCount = Math.min(capacity, 20);

  return (
    <AdminLayout
      activePage={activePage}
      onNavigate={onNavigate}
      activeAlgorithm={statePayload?.globalActiveAlgorithm || activeConfig?.algorithm}
    >
      <div className="section-heading" style={{ marginTop: 0 }}>
        <div>
          <h2>Token Bucket Dashboard</h2>
          <p>
            Independent lazy-refill testing &amp; live token inspection at{' '}
            <span className="mono">{refillRatePerSec} tokens/sec</span> without background timers.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={() => loadData(clientId, scope)}>
            <RefreshIcon size={15} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handleProbe}>
            <ZapIcon size={15} />
            <span>Send 1 Token-Bucket Test</span>
          </button>
        </div>
      </div>

      <div className="alert alert-info">
        <ShieldIcon size={18} />
        <div style={{ fontSize: '0.85rem' }}>
          <strong>Isolated Independent Testing:</strong> Testing here runs{' '}
          <code>token-bucket</code> against isolated test buckets and does <strong>not</strong>{' '}
          modify the globally active Storefront algorithm (
          <span className="mono">
            {statePayload?.globalActiveAlgorithm || activeConfig?.algorithm}
          </span>
          ).
        </div>
      </div>

      <div className="panel">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="tb-client">Test Client ID</label>
            <input
              id="tb-client"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="tb-capacity">Test Bucket Capacity</label>
            <input
              id="tb-capacity"
              type="number"
              min="1"
              max="10000"
              value={testCapacity}
              onChange={(e) => setTestCapacity(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="tb-rate">Test Refill Rate (tokens/sec)</label>
            <input
              id="tb-rate"
              type="number"
              min="0.01"
              max="100000"
              step="0.1"
              value={testRefillRate}
              onChange={(e) => setTestRefillRate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="tb-scope">Inspect Bucket Scope</label>
            <select id="tb-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="test">Independent Test Buckets</option>
              <option value="storefront">Live Storefront Buckets</option>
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
            — Tokens remaining: <strong>{probeInfo.details.tokensAvailable}</strong> /{' '}
            {probeInfo.details.capacity} (refilled +{probeInfo.details.refilledTokens} over{' '}
            {probeInfo.details.elapsedMs} ms)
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
        <div className="panel">Loading Token Bucket telemetry...</div>
      ) : (
        <>
          <div className="grid-stats">
            <div className="stat-card">
              <div className="stat-label">Bucket Capacity</div>
              <div className="stat-value">{capacity}</div>
              <div className="stat-hint">Scope: {scope}</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                <span>Available Tokens</span>
                <DropletIcon size={14} />
              </div>
              <div className={`stat-value ${wholeTokens >= 1 ? 'text-teal' : 'text-danger'}`}>
                {availableTokens}
              </div>
              <div className="stat-hint">Client: {clientId.trim() || 'tb-tester-1'}</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Refill Rate</div>
              <div className="stat-value text-royal">{refillRatePerSec}/s</div>
              <div className="stat-hint">1 token every {(1 / refillRatePerSec).toFixed(2)}s</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Allowed Requests</div>
              <div className="stat-value text-success">{tbSummary.allowed}</div>
              <div className="stat-hint">Recorded under token-bucket</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Blocked Requests</div>
              <div className="stat-value text-danger">{tbSummary.blocked}</div>
              <div className="stat-hint">Insufficient token (&lt; 1)</div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Bucket Level &amp; Lazy Refill Telemetry</h3>
                <p className="panel-subtitle">
                  Each admitted request consumes 1 token. Refreshing queries the backend&apos;s
                  lazy-refill calculation.
                </p>
              </div>
              <span className={`badge ${wholeTokens >= 1 ? 'badge-allow' : 'badge-block'}`}>
                {wholeTokens >= 1 ? 'Tokens Ready (ALLOW)' : 'Bucket Empty (BLOCK)'}
              </span>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                <span>Bucket Fill Level</span>
                <span className="mono">
                  {availableTokens} / {capacity} tokens ({fillPct}%)
                </span>
              </div>
              <div className="bar-track" style={{ marginTop: '0.35rem' }}>
                <div
                  className={`bar-fill ${wholeTokens < 1 ? 'danger' : 'teal'}`}
                  style={{ width: `${fillPct}%` }}
                />
              </div>

              <div className="token-slots" aria-label="Token slots">
                {Array.from({ length: slotCount }, (_, idx) => {
                  const filled = idx < wholeTokens;
                  return (
                    <div key={idx} className={`token-slot ${filled ? 'filled' : ''}`}>
                      {idx + 1}
                    </div>
                  );
                })}
                {capacity > slotCount && (
                  <span style={{ alignSelf: 'center', fontSize: '0.82rem', color: 'var(--muted)' }}>
                    +{capacity - slotCount} more
                  </span>
                )}
              </div>
            </div>

            <div className="formula-box">
              refilledTokens = (elapsedMs / 1000) × {refillRatePerSec}
              <br />
              availableTokens = min({capacity}, storedTokens + refilledTokens) ={' '}
              <span className="formula-highlight">{availableTokens}</span>
              <br />
              decision = availableTokens &gt;= 1 ?{' '}
              <span className="formula-highlight">
                {wholeTokens >= 1 ? 'ALLOW (consume 1 token)' : 'BLOCK (429)'}
              </span>
            </div>
          </div>
        </>
      )}
    </AdminLayout>
  );
}
