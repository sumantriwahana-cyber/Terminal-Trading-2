import React from 'react';
import { Activity, Bell, Briefcase, CandlestickChart, Sliders } from 'lucide-react';
import { useTerminalStore, type RightPanelTab } from '../store/useTerminalStore';
import { AlertManagementPanel } from './panels/AlertManagementPanel';
import { PaperTradingPanel } from './panels/PaperTradingPanel';
import { PortfolioOverviewPanel } from './panels/PortfolioOverviewPanel';
import { SignalBreakdownPanel } from './panels/SignalBreakdownPanel';
import { TechnicalAnalysisPanel } from './panels/TechnicalAnalysisPanel';

const TABS: Array<{ id: RightPanelTab; label: string; icon: React.ReactNode }> = [
  { id: 'signals', label: 'Signals', icon: <Activity className="h-3.5 w-3.5" /> },
  { id: 'indicators', label: 'Indicators', icon: <Sliders className="h-3.5 w-3.5" /> },
  { id: 'alerts', label: 'Alerts', icon: <Bell className="h-3.5 w-3.5" /> },
  { id: 'trade', label: 'Trade', icon: <CandlestickChart className="h-3.5 w-3.5" /> },
  { id: 'portfolio', label: 'Portfolio', icon: <Briefcase className="h-3.5 w-3.5" /> },
];

export const RightWorkspacePanel: React.FC = () => {
  const rightPanelOpen = useTerminalStore((s) => s.rightPanelOpen);
  const rightTab = useTerminalStore((s) => s.rightTab);
  const setRightTab = useTerminalStore((s) => s.setRightTab);

  if (!rightPanelOpen) return null;

  return (
    <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 border-l border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F1523] flex flex-col min-h-0">
      {/* Tab Strip */}
      <div className="grid grid-cols-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1320] shrink-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setRightTab(t.id)}
            className={`py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-[10px] font-medium border-b-2 transition-colors cursor-pointer ${
              rightTab === t.id
                ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-white dark:bg-[#0F1523]'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t.icon}
            <span className="truncate">{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {rightTab === 'signals' && <SignalBreakdownPanel />}
        {rightTab === 'indicators' && <TechnicalAnalysisPanel />}
        {rightTab === 'alerts' && <AlertManagementPanel />}
        {rightTab === 'trade' && <PaperTradingPanel />}
        {rightTab === 'portfolio' && <PortfolioOverviewPanel />}
      </div>
    </aside>
  );
};
