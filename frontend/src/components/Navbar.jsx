import React, { useState } from 'react';
import {
  BarChartIcon,
  CloseIcon,
  DashboardIcon,
  MenuIcon,
  PackageIcon,
  ShieldIcon,
  ShoppingBagIcon,
  ZapIcon,
} from './Icons';

const TOP_NAV_ITEMS = [
  { id: 'home', label: 'Storefront', icon: ShoppingBagIcon },
  { id: 'products', label: 'Catalog', icon: PackageIcon },
  { id: 'simulator', label: 'Simulator', icon: ZapIcon },
  { id: 'admin', label: 'Admin Console', icon: DashboardIcon },
  { id: 'comparison', label: 'Benchmarks', icon: BarChartIcon },
];

const ADMIN_ROUTE_IDS = new Set([
  'admin',
  'fixed-window',
  'sliding-window',
  'token-bucket',
  'logs',
  'comparison',
]);

export default function Navbar({
  activePage,
  onNavigate,
  backendOnline,
  databaseInfo,
  activeConfig,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleSelect(pageId) {
    onNavigate(pageId);
    setMobileOpen(false);
  }

  return (
    <>
      <div className="announcement-bar">
        <div className="announcement-inner">
          <div className="announcement-pill">
            <span className="live-dot" />
            <span>
              Flash Sale Protection Active — Real-time API rate limiting on checkout requests
            </span>
          </div>
          {activeConfig && (
            <span className="mono">
              Policy: {activeConfig.algorithm} ({activeConfig.limit} req /{' '}
              {activeConfig.windowMs / 1000}s)
            </span>
          )}
        </div>
      </div>

      <header className="navbar">
        <div className="navbar-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => handleSelect('home')}
          >
            <span className="brand-mark">
              <ShieldIcon size={18} />
            </span>
            <span>
              <span className="brand-title">FlashShield</span>
              <span className="brand-sub">Commerce Protection</span>
            </span>
          </button>

          <nav className="nav-links" aria-label="Primary navigation">
            {TOP_NAV_ITEMS.map((item) => {
              const IconComp = item.icon;
              const isActive =
                item.id === 'admin'
                  ? ADMIN_ROUTE_IDS.has(activePage) && activePage !== 'comparison'
                  : activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-btn ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelect(item.id)}
                >
                  <IconComp size={15} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="nav-right">
            {activeConfig && (
              <span className="status-pill policy-pill">
                {activeConfig.algorithm}
              </span>
            )}
            <span className={`status-pill ${backendOnline ? 'online' : 'offline'}`}>
              {backendOnline
                ? `Connected${databaseInfo?.engine ? ` (${databaseInfo.engine})` : ''}`
                : 'Service Offline'}
            </span>
            <button
              type="button"
              className="mobile-menu-toggle"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              {mobileOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
            </button>
          </div>
        </div>

        <div className={`mobile-nav-drawer ${mobileOpen ? 'open' : ''}`}>
          {[
            { id: 'home', label: 'Flash Sale Storefront' },
            { id: 'products', label: 'Product Catalog' },
            { id: 'simulator', label: 'Request Simulator' },
            { id: 'admin', label: 'Admin Dashboard' },
            { id: 'fixed-window', label: 'Fixed Window Dashboard' },
            { id: 'sliding-window', label: 'Sliding Window Dashboard' },
            { id: 'token-bucket', label: 'Token Bucket Dashboard' },
            { id: 'logs', label: 'Request Logs' },
            { id: 'comparison', label: 'Algorithm Comparison' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn ${activePage === item.id ? 'active' : ''}`}
              onClick={() => handleSelect(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>
    </>
  );
}
