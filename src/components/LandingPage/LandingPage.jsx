/**
 * LandingPage — the initial screen of DSX.
 *
 * Displays a tab bar with "Overview" and "Strategy" tabs.
 * The Strategy tab lets the user open the full editor workspace.
 */

import { useState } from 'react';
import OverviewTab from './OverviewTab';
import StrategyTab from './StrategyTab';
import './LandingPage.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'strategy', label: 'Strategy' },
];

export default function LandingPage({ onOpenEditor }) {
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="landing-page">
      <header className="landing-header">
        <h1 className="landing-logo">DSX</h1>
        <p className="landing-subtitle">Decision Strategy Experience</p>
      </header>

      <nav className="landing-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={`landing-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="landing-content">
        {activeTab === 'overview' && <OverviewTab />}
        {activeTab === 'strategy' && <StrategyTab onOpenEditor={onOpenEditor} />}
      </div>
    </div>
  );
}
