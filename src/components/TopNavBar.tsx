import React from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  Moon,
  PanelLeft,
  PanelRight,
  PlugZap,
  Sun,
} from 'lucide-react';
import { useTerminalStore } from '../store/useTerminalStore';
import { PWAInstallButton } from './PWAInstallButton';

export const TopNavBar: React.FC = () => {
  const theme = useTerminalStore((s) => s.theme);
  const toggleTheme = useTerminalStore((s) => s.toggleTheme);
  const watchlistOpen = useTerminalStore((s) => s.watchlistOpen);
  const setWatchlistOpen = useTerminalStore((s) => s.setWatchlistOpen);
  const rightPanelOpen = useTerminalStore((s) => s.rightPanelOpen);
  const setRightPanelOpen = useTerminalStore((s) => s.setRightPanelOpen);
  const overviewOpen = useTerminalStore((s) => s.overviewOpen);
  const setOverviewOpen = useTerminalStore((s) => s.setOverviewOpen);
  const setProviderModalOpen = useTerminalStore((s) => s.setProviderModalOpen);
  const setSimulatorModalOpen = useTerminalStore((s) => s.setSimulatorModalOpen);
  const setRightTab = useTerminalStore((s) => s.setRightTab);

  return (
    <header className="h-12 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F1523] px-4 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single-line Brand Wordmark */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setWatchlistOpen(!watchlistOpen)}
          title="Toggle Watchlist Panel"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Quantum Terminal
        </span>
      </div>

      {/* Zone 2: Clean single-line navigation controls */}
      <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-300">
        <button
          type="button"
          onClick={() => setOverviewOpen(!overviewOpen)}
          className={`inline-flex items-center gap-1.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            overviewOpen
              ? 'text-blue-600 dark:text-blue-400'
              : 'hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Overview
        </button>
        <button
          type="button"
          onClick={() => setProviderModalOpen(true)}
          className="inline-flex items-center gap-1.5 py-1 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <PlugZap className="h-3.5 w-3.5" />
          Providers
        </button>
        <button
          type="button"
          onClick={() => setSimulatorModalOpen(true)}
          className="inline-flex items-center gap-1.5 py-1 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Cpu className="h-3.5 w-3.5" />
          Simulator
        </button>
        <button
          type="button"
          onClick={() => setRightTab('signals')}
          className="inline-flex items-center gap-1.5 py-1 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Activity className="h-3.5 w-3.5" />
          Confluence
        </button>
      </nav>

      {/* Zone 3: Theme + Primary Paper Trade / Drawer Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton />
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setRightTab('trade')}
          className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Paper Trade
        </button>
        <button
          type="button"
          onClick={() => setRightPanelOpen(!rightPanelOpen)}
          title="Toggle Analysis & Trading Panel"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
