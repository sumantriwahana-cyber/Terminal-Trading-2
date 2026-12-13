import React, { useEffect, useState } from 'react';
import { getCandleCountdown } from '../../engine/data/CandleBuilder';
import { signalHistoryManager } from '../../engine/signals/ConfluenceSignalEngine';
import { useTerminalStore } from '../../store/useTerminalStore';

export const SignalBreakdownPanel: React.FC = () => {
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panels = useTerminalStore((s) => s.panels);
  const panelRuntime = useTerminalStore((s) => s.panelRuntime);
  const updatePanelConfig = useTerminalStore((s) => s.updatePanelConfig);

  const panel = panels.find((p) => p.id === activePanelId) ?? panels[0];
  const runtime = panel ? panelRuntime[panel.id] : undefined;
  const analysis = runtime?.confluence;

  const [countdown, setCountdown] = useState(() =>
    panel ? getCandleCountdown(panel.timeframe).formatted : '00:00'
  );

  useEffect(() => {
    if (!panel) return;
    const t = setInterval(() => {
      setCountdown(getCandleCountdown(panel.timeframe).formatted);
    }, 1000);
    return () => clearInterval(t);
  }, [panel]);

  if (!panel) return null;

  const history = signalHistoryManager.getHistory(panel.symbol);

  const signalBannerClasses =
    analysis?.signal === 'STRONG BUY'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
      : analysis?.signal === 'STRONG SELL'
        ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
        : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300';

  return (
    <div className="p-3 space-y-3 text-xs">
      {/* Header & Mode Switch */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          QUANTUM SIGNAL ANALYSIS
        </span>
        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {panel.symbol} · {panel.timeframe}
        </span>
      </div>

      {/* Mode Controls */}
      <div className="flex items-center justify-between gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => updatePanelConfig(panel.id, { confluenceMode: 'CLOSED_CANDLE' })}
          className={`flex-1 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            panel.confluenceMode === 'CLOSED_CANDLE'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Closed Candle
        </button>
        <button
          type="button"
          onClick={() => updatePanelConfig(panel.id, { confluenceMode: 'LIVE' })}
          className={`flex-1 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            panel.confluenceMode === 'LIVE'
              ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Live Candle
        </button>
      </div>

      <label className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
        <span>Adjust correlated indicator weights</span>
        <input
          type="checkbox"
          checked={panel.adjustCorrelationWeights}
          onChange={(e) =>
            updatePanelConfig(panel.id, { adjustCorrelationWeights: e.target.checked })
          }
          className="accent-blue-600"
        />
      </label>

      {analysis ? (
        <>
          {/* Primary Signal Result */}
          <div className={`rounded-lg border p-3 ${signalBannerClasses}`}>
            <div className="flex items-center justify-between">
              <span className="text-base font-bold tracking-tight">{analysis.signal}</span>
              <span className="font-mono text-sm font-semibold tabular-nums">
                {analysis.agreementScore}% Align
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] opacity-85 font-mono tabular-nums">
              <span>Price: {analysis.currentPrice}</span>
              <span>Countdown: {countdown}</span>
            </div>
            <div className="mt-1 text-[10px] opacity-80">
              {analysis.isConfirmedCandle
                ? 'Confirmed on last closed candle (non-repainting)'
                : 'Unconfirmed: evaluated on active forming candle'}
            </div>
          </div>

          {/* Summary Counts */}
          <div className="grid grid-cols-4 gap-1.5 text-center font-mono tabular-nums">
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-1.5">
              <div className="text-[10px] text-slate-500">BUY</div>
              <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                {analysis.buyCount}
              </div>
            </div>
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-1.5">
              <div className="text-[10px] text-slate-500">SELL</div>
              <div className="font-semibold text-red-600 dark:text-red-400">
                {analysis.sellCount}
              </div>
            </div>
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-1.5">
              <div className="text-[10px] text-slate-500">NEUTRAL</div>
              <div className="font-semibold text-slate-600 dark:text-slate-300">
                {analysis.neutralCount}
              </div>
            </div>
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-1.5">
              <div className="text-[10px] text-slate-500">ACTIVE</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {analysis.activeCount}
              </div>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Minimum 3 aligned active indicators required for STRONG BUY / STRONG SELL. Alignment score measures indicator consensus, not profit probability.
          </p>

          {/* Breakdown Rows */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Indicator Breakdown
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {analysis.breakdown.map((row) => (
                <div
                  key={row.id}
                  className="px-2.5 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#0B0F19]"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {row.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {row.reason}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        row.signal === 'BUY'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : row.signal === 'SELL'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {row.signal}
                    </span>
                    <div className="font-mono text-[10px] tabular-nums text-slate-500">
                      {row.currentValue}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Signal Timestamp & History */}
          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 flex justify-between">
            <span>Candle: {new Date(analysis.evaluatedCandleTimestamp).toISOString().slice(11, 19)} UTC</span>
            <span>Updated: {new Date(analysis.lastUpdate).toLocaleTimeString()}</span>
          </div>

          {history.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Signal History ({panel.symbol})
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {history.slice(0, 12).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between text-[11px] font-mono tabular-nums py-1 border-b border-slate-100 dark:border-slate-800/60"
                  >
                    <span
                      className={
                        h.signal === 'STRONG BUY'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : h.signal === 'STRONG SELL'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : 'text-slate-500'
                      }
                    >
                      {h.signal} ({h.timeframe})
                    </span>
                    <span className="text-slate-500">
                      @{h.price} · {new Date(h.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="p-4 text-center text-slate-500 dark:text-slate-400">
          Waiting for candlestick data to compute confluence...
        </div>
      )}
    </div>
  );
};
