import React from 'react';
import { ShieldIcon } from './Icons';

export default function Footer({ onNavigate, backendOnline, databaseInfo }) {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-grid">
          <div className="footer-col">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
              <span className="brand-mark" style={{ width: 28, height: 28, borderRadius: 7 }}>
                <ShieldIcon size={15} />
              </span>
              <strong style={{ color: 'var(--navy)', fontSize: '0.96rem' }}>FlashShield</strong>
            </div>
            <p>
              E-commerce flash-sale protection system built on Node.js, Express, MySQL, and React
              using Fixed Window, Sliding Window, and Token Bucket rate-limiting algorithms.
            </p>
          </div>

          <div className="footer-col">
            <h4>Storefront</h4>
            <ul className="footer-links">
              <li>
                <button type="button" className="footer-link-btn" onClick={() => onNavigate('home')}>
                  Flash Sale Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('products')}
                >
                  All Products
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('simulator')}
                >
                  Burst Request Simulator
                </button>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Rate Limiters</h4>
            <ul className="footer-links">
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('fixed-window')}
                >
                  Fixed Window Counter
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('sliding-window')}
                >
                  Sliding Window Counter
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('token-bucket')}
                >
                  Token Bucket
                </button>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Telemetry</h4>
            <ul className="footer-links">
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('admin')}
                >
                  Admin Dashboard
                </button>
              </li>
              <li>
                <button type="button" className="footer-link-btn" onClick={() => onNavigate('logs')}>
                  Request Audit Logs
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => onNavigate('comparison')}
                >
                  Algorithm Comparison
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>FlashShield • E-commerce flash-sale protection</span>
          <span>
            API: {backendOnline ? 'Online' : 'Offline'} • Storage:{' '}
            {databaseInfo?.engine ? databaseInfo.engine.toUpperCase() : 'Checking'}
          </span>
        </div>
      </div>
    </footer>
  );
}
