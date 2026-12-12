import React from 'react';
import ProductCard from '../components/ProductCard';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  RefreshIcon,
  ShieldIcon,
  SlidersIcon,
  ZapIcon,
} from '../components/Icons';

const CLIENT_PRESETS = ['shopper-1', 'shopper-2', 'burst-tester'];

export default function HomePage({
  products,
  clientId,
  onClientIdChange,
  activeConfig,
  databaseInfo,
  onBuyNow,
  onReplayPurchase,
  buyingProductId,
  lastPurchaseResult,
  onNavigate,
}) {
  return (
    <div>
      <section className="hero-card">
        <div>
          <span className="hero-eyebrow">
            <ShieldIcon size={14} />
            <span>Protected Flash Sale Event</span>
          </span>
          <h1>Fair flash-sale checkout, protected against request bursts.</h1>
          <p>
            Browse limited-time electronics deals below. Every Buy Now request is evaluated by the
            globally active rate-limiting policy configured in the Admin Control Center.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('products')}>
              <span>Explore All Deals</span>
              <ArrowRightIcon size={16} />
            </button>
            <button
              type="button"
              className="btn btn-hero-secondary"
              onClick={() => onNavigate('simulator')}
            >
              <ZapIcon size={16} />
              <span>Test Burst Traffic</span>
            </button>
          </div>
        </div>

        <div className="hero-policy-box">
          <div
            style={{
              fontSize: '0.78rem',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#94a3b8',
              fontWeight: 600,
              marginBottom: '0.45rem',
            }}
          >
            Globally Active Storefront Policy
          </div>
          <div className="hero-policy-row">
            <span className="hero-policy-label">Active Algorithm</span>
            <span className="hero-policy-val">
              {activeConfig ? activeConfig.algorithm : 'Connecting...'}
            </span>
          </div>
          <div className="hero-policy-row">
            <span className="hero-policy-label">Configured Quota</span>
            <span className="hero-policy-val">
              {activeConfig
                ? activeConfig.algorithm === 'token-bucket'
                  ? `Cap ${activeConfig.limit} · ${activeConfig.refillRatePerSec} tok/s`
                  : `${activeConfig.limit} requests / ${activeConfig.windowMs / 1000}s`
                : '—'}
            </span>
          </div>
          <div className="hero-policy-row">
            <span className="hero-policy-label">Persistence Engine</span>
            <span className="hero-policy-val">
              {databaseInfo?.engine ? databaseInfo.engine.toUpperCase() : 'Checking...'}
            </span>
          </div>
          <div style={{ marginTop: '0.9rem' }}>
            <button
              type="button"
              className="btn btn-hero-secondary"
              style={{ width: '100%' }}
              onClick={() => onNavigate('admin')}
            >
              <SlidersIcon size={15} />
              <span>Open Algorithm Control Center</span>
            </button>
          </div>
        </div>
      </section>

      <div className="session-bar">
        <div className="session-controls">
          <label
            htmlFor="home-client-id"
            style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--navy)' }}
          >
            Customer Session ID:
          </label>
          <input
            id="home-client-id"
            type="text"
            className="input"
            value={clientId}
            onChange={(e) => onClientIdChange(e.target.value)}
            placeholder="e.g. shopper-1"
            style={{ width: '175px' }}
          />
          {CLIENT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`preset-chip ${clientId === preset ? 'active' : ''}`}
              onClick={() => onClientIdChange(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
        <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
          Enforced automatically by backend policy ({activeConfig?.algorithm || 'loading'}).
        </span>
      </div>

      {lastPurchaseResult && (
        <div
          className={`alert ${lastPurchaseResult.allowed ? 'alert-success' : 'alert-danger'}`}
          role="status"
        >
          <div style={{ marginTop: '2px', flexShrink: 0 }}>
            {lastPurchaseResult.allowed ? (
              <CheckCircleIcon size={19} />
            ) : (
              <AlertCircleIcon size={19} />
            )}
          </div>
          <div style={{ flex: 1 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <strong>
                {lastPurchaseResult.allowed ? 'Request Accepted (HTTP 200)' : 'Rate Limited (HTTP 429)'}{' '}
                — {lastPurchaseResult.message}
              </strong>
              <span className="mono">
                {lastPurchaseResult.requestId} · {lastPurchaseResult.responseTimeMs} ms
              </span>
            </div>
            <div
              style={{
                fontSize: '0.84rem',
                marginTop: '0.35rem',
                opacity: 0.94,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.6rem',
              }}
            >
              <span>
                Item: <strong>{lastPurchaseResult.product?.name}</strong> · Algorithm used:{' '}
                <span className="mono">{lastPurchaseResult.algorithm}</span> · Remaining quota:{' '}
                <strong>{lastPurchaseResult.remaining}</strong>
                {!lastPurchaseResult.allowed && lastPurchaseResult.retryAfterMs > 0
                  ? ` · Retry after ~${Math.ceil(lastPurchaseResult.retryAfterMs / 1000)}s`
                  : ''}
                {lastPurchaseResult.idempotencyKey
                  ? ` · Key: ${lastPurchaseResult.idempotencyKey}`
                  : ''}
                {lastPurchaseResult.wasReplayAttempt ? ' (Idempotent Replay)' : ''}
              </span>

              {lastPurchaseResult.idempotencyKey && onReplayPurchase && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                  onClick={onReplayPurchase}
                  disabled={Boolean(buyingProductId)}
                >
                  <RefreshIcon size={13} />
                  <span>Replay Same Key</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="section-heading">
        <div>
          <h2>Featured Flash Deals</h2>
          <p>Limited-allocation hardware deals protected by real-time API throttling.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => onNavigate('products')}>
          View Full Catalog
        </button>
      </div>

      <div className="grid-products">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onBuyNow={onBuyNow}
            isBuying={buyingProductId === product.id}
          />
        ))}
      </div>

      <section className="trust-grid" aria-label="Platform capabilities">
        <div className="trust-item">
          <div className="trust-icon">
            <ShieldIcon size={18} />
          </div>
          <div>
            <h4>Fair Access Enforcement</h4>
            <p>
              Prevents automated purchase scripts from exhausting flash-sale stock at window
              boundaries.
            </p>
          </div>
        </div>
        <div className="trust-item">
          <div className="trust-icon">
            <ClockIcon size={18} />
          </div>
          <div>
            <h4>Idempotent Purchase Protection</h4>
            <p>
              Each Buy Now operation carries a unique Idempotency-Key persisted in MySQL to prevent
              duplicate orders.
            </p>
          </div>
        </div>
        <div className="trust-item">
          <div className="trust-icon">
            <SlidersIcon size={18} />
          </div>
          <div>
            <h4>Global Policy Control</h4>
            <p>
              Admins switch between Fixed Window, Sliding Window, and Token Bucket from one Control
              Center.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
