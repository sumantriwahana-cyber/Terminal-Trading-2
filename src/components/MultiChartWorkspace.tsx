import React from 'react';
import { Columns2, Grid2x2, Link2, Link2Off, Rows2, Square } from 'lucide-react';
import { useTerminalStore, type LayoutMode } from '../store/useTerminalStore';
import { LiveChartPanel } from './LiveChartPanel';

export const MultiChartWorkspace: React.FC = () => {
  const layout = useTerminalStore((s) => s.layout);
  const panels = useTerminalStore((s) => s.panels);
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const syncSymbol = useTerminalStore((s) => s.syncSymbol);
  const syncTimeframe = useTerminalStore((s) => s.syncTimeframe);
  const syncCrosshair = useTerminalStore((s) => s.syncCrosshair);

  const setLayout = useTerminalStore((s) => s.setLayout);
  const setSyncSymbol = useTerminalStore((s) => s.setSyncSymbol);
  const setSyncTimeframe = useTerminalStore((s) => s.setSyncTimeframe);
  const setSyncCrosshair = useTerminalStore((s) => s.setSyncCrosshair);
  const setIndependentMode = useTerminalStore((s) => s.setIndependentMode);

  const visiblePanels =
    layout === 'single'
      ? panels.slice(0, 1)
      : layout === 'dual_vertical' || layout === 'dual_horizontal'
        ? panels.slice(0, 2)
        : panels.slice(0, 4);

  const isIndependent = !syncSymbol && !syncTimeframe && !syncCrosshair;

  const layoutButtons: Array<{ id: LayoutMode; label: string; icon: React.ReactNode }> = [
    { id: 'single', label: 'Single', icon: <Square className="h-3.5 w-3.5" /> },
    { id: 'dual_vertical', label: 'Split V', icon: <Columns2 className="h-3.5 w-3.5" /> },
    { id: 'dual_horizontal', label: 'Split H', icon: <Rows2 className="h-3.5 w-3.5" /> },
    { id: 'quad', label: 'Quad 2x2', icon: <Grid2x2 className="h-3.5 w-3.5" /> },
  ];

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-100/70 dark:bg-[#080C15]">
      {/* Multi-Chart & Sync Toolbar */}
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F1523] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          {layoutButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setLayout(btn.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layout === btn.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {btn.icon}
              <span className="hidden sm:inline">{btn.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSyncSymbol(!syncSymbol)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
              syncSymbol
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/40'
                : 'text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Link2 className="h-3 w-3" />
            Sync Symbol
          </button>
          <button
            type="button"
            onClick={() => setSyncTimeframe(!syncTimeframe)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
              syncTimeframe
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/40'
                : 'text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Link2 className="h-3 w-3" />
            Sync TF
          </button>
          <button
            type="button"
            onClick={() => setSyncCrosshair(!syncCrosshair)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
              syncCrosshair
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/40'
                : 'text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Link2 className="h-3 w-3" />
            Sync Crosshair
          </button>
          <button
            type="button"
            onClick={setIndependentMode}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isIndependent
                ? 'bg-slate-800 text-white dark:bg-slate-700'
                : 'text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Link2Off className="h-3 w-3" />
            Independent
          </button>
        </div>
      </div>

      {/* Multi-Chart Grid */}
      <div
        className={`flex-1 p-2 gap-2 min-h-0 grid ${
          layout === 'single'
            ? 'grid-cols-1 grid-rows-1'
            : layout === 'dual_vertical'
              ? 'grid-cols-1 md:grid-cols-2 grid-rows-2 md:grid-rows-1'
              : layout === 'dual_horizontal'
                ? 'grid-cols-1 grid-rows-2'
                : 'grid-cols-1 md:grid-cols-2 grid-rows-4 md:grid-rows-2'
        }`}
      >
        {visiblePanels.map((p) => (
          <LiveChartPanel
            key={p.id}
            panel={p}
            isActive={p.id === activePanelId}
            compact={layout === 'quad'}
          />
        ))}
      </div>
    </main>
  );
};
