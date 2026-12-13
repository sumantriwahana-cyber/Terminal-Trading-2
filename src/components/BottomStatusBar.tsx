import React, { useEffect, useState } from 'react';
import { marketDataProviderManager } from '../engine/data/MarketDataProviderManager';
import { useTerminalStore } from '../store/useTerminalStore';
import { StatusTag } from './StatusTag';

export const BottomStatusBar: React.FC = () => {
  const layout = useTerminalStore((s) => s.layout);
  const syncSymbol = useTerminalStore((s) => s.syncSymbol);
  const syncTimeframe = useTerminalStore((s) => s.syncTimeframe);
  const syncCrosshair = useTerminalStore((s) => s.syncCrosshair);
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panels = useTerminalStore((s) => s.panels);
  const panelRuntime = useTerminalStore((s) => s.panelRuntime);
  const simulatorConfig = useTerminalStore((s) => s.simulatorConfig);

  const [utcTime, setUtcTime] = useState(() => new Date().toISOString().slice(11, 19));
  const [failoverCount, setFailoverCount] = useState(() => marketDataProviderManager.getFailoverLog().length);

  useEffect(() => {
    const t = setInterval(() => {
      setUtcTime(new Date().toISOString().slice(11, 19));
    }, 1000);
    const unsub = marketDataProviderManager.onUpdate(() => {
      setFailoverCount(marketDataProviderManager.getFailoverLog().length);
    });
    return () => {
      clearInterval(t);
      unsub();
    };
  }, []);

  const activePanel = panels.find((p) => p.id === activePanelId);
  const activeRuntime = activePanel ? panelRuntime[activePanel.id] : undefined;

  return (
    <footer className="h-8 border-t border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F1523] px-4 flex items-center justify-between gap-4 text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
      <div className="flex items-center gap-3 min-w-0 truncate">
        <span className="font-semibold text-slate-800 dark:text-slate-200">
          {activePanel?.symbol ?? '—'} · {activePanel?.timeframe ?? '—'}
        </span>
        <span aria-hidden="true">·</span>
        {activePanel?.useSimulator || simulatorConfig.enabled ? (
          <StatusTag status="SIMULATED" />
        ) : (
          <StatusTag status={activeRuntime?.status ?? 'CONNECTING'} />
        )}
        {activeRuntime?.provider && (
          <>
            <span aria-hidden="true">·</span>
            <span className="uppercase font-mono">{activeRuntime.provider}</span>
          </>
        )}
        {failoverCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-amber-600 dark:text-amber-400">
              Failovers: {failoverCount}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
        <span className="hidden sm:inline">
          Layout: {layout.replace('_', ' ')}
        </span>
        <span className="hidden md:inline">
          Sync: {[syncSymbol && 'SYM', syncTimeframe && 'TF', syncCrosshair && 'XH'].filter(Boolean).join('+') || 'Independent'}
        </span>
        <span>Paper Trading Only (No Live Broker Orders)</span>
        <span>{utcTime} UTC</span>
      </div>
    </footer>
  );
};
