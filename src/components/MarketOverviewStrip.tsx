import React, { useEffect, useState } from 'react';
import { marketDataProviderManager } from '../engine/data/MarketDataProviderManager';
import { useTerminalStore } from '../store/useTerminalStore';
import type { ProviderConfig } from '../types/market';

export const MarketOverviewStrip: React.FC = () => {
  const overviewOpen = useTerminalStore((s) => s.overviewOpen);
  const instruments = useTerminalStore((s) => s.instruments);
  const quotes = useTerminalStore((s) => s.quotes);
  const panelRuntime = useTerminalStore((s) => s.panelRuntime);
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const setPanelSymbol = useTerminalStore((s) => s.setPanelSymbol);
  const setProviderModalOpen = useTerminalStore((s) => s.setProviderModalOpen);

  const [providers, setProviders] = useState<ProviderConfig[]>(() =>
    marketDataProviderManager.getConfigs()
  );

  useEffect(() => {
    setProviders(marketDataProviderManager.getConfigs());
    return marketDataProviderManager.onUpdate(() => {
      setProviders(marketDataProviderManager.getConfigs());
    });
  }, []);

  if (!overviewOpen) return null;

  const validQuotes = Object.values(quotes).filter(
    (q) => q.lastPrice !== null && Number.isFinite(q.lastPrice) && q.lastPrice > 0
  );

  const sortedByChange = [...validQuotes]
    .filter((q) => q.changePct !== null && Number.isFinite(q.changePct))
    .sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0));

  const topGainer = sortedByChange[0];
  const topLoser = sortedByChange.length > 0 ? sortedByChange[sortedByChange.length - 1] : undefined;

  const highestVolatility = [...validQuotes]
    .filter((q) => q.volatilityPct !== null && Number.isFinite(q.volatilityPct))
    .sort((a, b) => (b.volatilityPct ?? 0) - (a.volatilityPct ?? 0))[0];

  const runtimes = Object.values(panelRuntime);
  const strongBuys = runtimes.filter((r) => r.confluence?.signal === 'STRONG BUY').map((r) => r.confluence!);
  const strongSells = runtimes.filter((r) => r.confluence?.signal === 'STRONG SELL').map((r) => r.confluence!);

  const liveProviders = providers.filter((p) => p.status === 'LIVE' || p.status === 'DELAYED').length;
  const activeProviders = providers.filter((p) => p.enabled && (!p.requiresApiKey || p.hasKeyConfigured)).length;

  return (
    <section
      aria-label="Market Overview"
      className="border-b border-slate-200 dark:border-slate-800/90 bg-slate-50/80 dark:bg-[#0D1320] px-4 py-2 shrink-0"
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 text-xs">
        <div className="flex flex-col justify-center border-r border-slate-200/70 dark:border-slate-800/70 pr-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Watchlist Coverage</span>
          <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {validQuotes.length} / {instruments.length} active
          </span>
        </div>

        <button
          type="button"
          disabled={!topGainer}
          onClick={() => topGainer && setPanelSymbol(activePanelId, topGainer.symbol)}
          className="flex flex-col justify-center text-left border-r border-slate-200/70 dark:border-slate-800/70 pr-3 hover:opacity-85 disabled:opacity-60 cursor-pointer"
        >
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Top Gainer</span>
          {topGainer ? (
            <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
              {topGainer.symbol}{' '}
              {topGainer.changePct !== null ? `+${topGainer.changePct.toFixed(2)}%` : ''}
            </span>
          ) : (
            <span className="font-mono text-slate-400 mt-0.5">Awaiting ticks</span>
          )}
        </button>

        <button
          type="button"
          disabled={!topLoser}
          onClick={() => topLoser && setPanelSymbol(activePanelId, topLoser.symbol)}
          className="flex flex-col justify-center text-left border-r border-slate-200/70 dark:border-slate-800/70 pr-3 hover:opacity-85 disabled:opacity-60 cursor-pointer"
        >
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Top Loser</span>
          {topLoser ? (
            <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400 mt-0.5 truncate">
              {topLoser.symbol}{' '}
              {topLoser.changePct !== null ? `${topLoser.changePct.toFixed(2)}%` : ''}
            </span>
          ) : (
            <span className="font-mono text-slate-400 mt-0.5">Awaiting ticks</span>
          )}
        </button>

        <button
          type="button"
          disabled={!highestVolatility}
          onClick={() => highestVolatility && setPanelSymbol(activePanelId, highestVolatility.symbol)}
          className="flex flex-col justify-center text-left border-r border-slate-200/70 dark:border-slate-800/70 pr-3 hover:opacity-85 disabled:opacity-60 cursor-pointer"
        >
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Highest Volatility</span>
          {highestVolatility ? (
            <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5 truncate">
              {highestVolatility.symbol} {highestVolatility.volatilityPct?.toFixed(2)}%
            </span>
          ) : (
            <span className="font-mono text-slate-400 mt-0.5">Calculating ATR</span>
          )}
        </button>

        <div className="flex flex-col justify-center border-r border-slate-200/70 dark:border-slate-800/70 pr-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Strong Buy Setups</span>
          <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
            {strongBuys.length > 0 ? strongBuys.map((s) => s.symbol).join(', ') : 'None active'}
          </span>
        </div>

        <div className="flex flex-col justify-center border-r border-slate-200/70 dark:border-slate-800/70 pr-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Strong Sell Setups</span>
          <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400 mt-0.5 truncate">
            {strongSells.length > 0 ? strongSells.map((s) => s.symbol).join(', ') : 'None active'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setProviderModalOpen(true)}
          className="flex flex-col justify-center text-left hover:opacity-85 cursor-pointer"
        >
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Data Providers</span>
          <span className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
            {liveProviders} connected · {activeProviders} ready
          </span>
        </button>
      </div>
    </section>
  );
};
