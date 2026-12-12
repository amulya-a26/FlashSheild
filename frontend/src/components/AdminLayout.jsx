import React from 'react';
import {
  ActivityIcon,
  BarChartIcon,
  ClockIcon,
  DashboardIcon,
  DropletIcon,
  FileTextIcon,
  ShoppingBagIcon,
  ZapIcon,
} from './Icons';

const SIDEBAR_GROUPS = [
  {
    label: 'Operations',
    items: [
      { id: 'admin', label: 'Overview', icon: DashboardIcon },
      { id: 'logs', label: 'Request Logs', icon: FileTextIcon },
      { id: 'simulator', label: 'Request Simulator', icon: ZapIcon },
    ],
  },
  {
    label: 'Algorithms',
    items: [
      { id: 'fixed-window', label: 'Fixed Window', icon: ClockIcon, algoKey: 'fixed-window' },
      { id: 'sliding-window', label: 'Sliding Window', icon: ActivityIcon, algoKey: 'sliding-window' },
      { id: 'token-bucket', label: 'Token Bucket', icon: DropletIcon, algoKey: 'token-bucket' },
    ],
  },
  {
    label: 'Evaluation',
    items: [
      { id: 'comparison', label: 'Algorithm Comparison', icon: BarChartIcon },
      { id: 'home', label: 'Back to Storefront', icon: ShoppingBagIcon },
    ],
  },
];

export default function AdminLayout({ activePage, onNavigate, activeAlgorithm, children }) {
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Monitoring navigation">
        {SIDEBAR_GROUPS.map((group) => (
          <React.Fragment key={group.label}>
            <div className="sidebar-group-label">{group.label}</div>
            {group.items.map((item) => {
              const IconComp = item.icon;
              const isCurrentAlgo = item.algoKey && activeAlgorithm === item.algoKey;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-btn ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                >
                  <span className="sidebar-btn-main">
                    <IconComp size={16} />
                    <span>{item.label}</span>
                  </span>
                  {isCurrentAlgo && <span className="sidebar-badge">Active</span>}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </aside>

      <div className="admin-main">{children}</div>
    </div>
  );
}
