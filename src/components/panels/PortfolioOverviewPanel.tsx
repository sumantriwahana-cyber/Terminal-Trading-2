import React, { useMemo, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { PaperTradingEngine } from '../../engine/trading/PaperTradingEngine';
import { useTerminalStore } from '../../store/useTerminalStore';

export const PortfolioOverviewPanel: React.FC = () => {
  const paperState = useTerminalStore((s) => s.paperState);
  const setPaperInitialBalance = useTerminalStore((s) => s.setPaperInitialBalance);
  const resetPaperAccount = useTerminalStore((s) => s.resetPaperAccount);

  const [initInput, setInitInput] = useState(String(paperState.initialBalance));

  const metrics = useMemo(() => PaperTradingEngine.computeMetrics(paperState), [paperState]);

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          Paper Portfolio Overview
        </span>
        <button
          type="button"
          onClick={() => resetPaperAccount()}
          className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-500 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      {/* Key KPI Grid */}
      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-white dark:bg-[#0B0F19]">
          <div className="text-[10px] text-slate-500 font-sans">Equity</div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            ${metrics.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-white dark:bg-[#0B0F19]">
          <div className="text-[10px] text-slate-500 font-sans">Balance</div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            ${metrics.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-white dark:bg-[#0B0F19]">
          <div className="text-[10px] text-slate-500 font-sans">Floating P/L</div>
          <div
            className={`text-sm font-bold mt-0.5 ${
              metrics.floatingPnl >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {metrics.floatingPnl >= 0 ? '+' : ''}${metrics.floatingPnl.toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-white dark:bg-[#0B0F19]">
          <div className="text-[10px] text-slate-500 font-sans">Realized P/L</div>
          <div
            className={`text-sm font-bold mt-0.5 ${
              metrics.realizedPnl >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {metrics.realizedPnl >= 0 ? '+' : ''}${metrics.realizedPnl.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Performance Stats */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5 font-mono text-[11px] tabular-nums bg-white dark:bg-[#0B0F19]">
        <div className="flex justify-between">
          <span className="text-slate-500 font-sans">Initial Balance</span>
          <span>${metrics.initialBalance.toLocaleString('en-US')}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500 font-sans">Total Trades (W / L)</span>
          <span>
            {metrics.totalTrades} ({metrics.winningTrades}W / {metrics.losingTrades}L)
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500 font-sans">Win Rate</span>
          <span>{metrics.winRate.toFixed(1)}%</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500 font-sans">Profit Factor</span>
          <span>{Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '∞'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500 font-sans">Max Drawdown</span>
          <span className="text-red-500">{metrics.maxDrawdownPct.toFixed(2)}%</span>
        </div>
      </div>

      {/* Initial Balance Config */}
      <div className="flex gap-2">
        <input
          type="number"
          min={100}
          step={1000}
          value={initInput}
          onChange={(e) => setInitInput(e.target.value)}
          className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-xs"
        />
        <button
          type="button"
          onClick={() => setPaperInitialBalance(Number(initInput))}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium cursor-pointer"
        >
          Set Starting Capital
        </button>
      </div>

      {/* Export Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() =>
            downloadFile(
              PaperTradingEngine.exportTradesCSV(paperState.closedTrades),
              'quantum_paper_trades.csv',
              'text/csv'
            )
          }
          className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
        <button
          type="button"
          onClick={() =>
            downloadFile(
              JSON.stringify(paperState, null, 2),
              'quantum_paper_portfolio.json',
              'application/json'
            )
          }
          className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Export JSON
        </button>
      </div>

      {/* Closed Trades History */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          Closed Trade History ({paperState.closedTrades.length})
        </div>
        {paperState.closedTrades.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-3 text-center text-slate-500">
            No closed trades yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
            {paperState.closedTrades.map((t) => (
              <div
                key={t.id}
                className="px-2.5 py-2 flex items-center justify-between bg-white dark:bg-[#0B0F19]"
              >
                <div>
                  <div className="font-semibold">
                    <span className={t.side === 'BUY' ? 'text-emerald-500' : 'text-red-500'}>
                      {t.side}
                    </span>{' '}
                    {t.symbol} · {t.closeReason}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {t.entryPrice.toFixed(2)} → {t.exitPrice.toFixed(2)} (Qty {t.quantity})
                  </div>
                </div>
                <div
                  className={`font-mono font-semibold tabular-nums ${
                    t.realizedPnl >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {t.realizedPnl >= 0 ? '+' : ''}${t.realizedPnl.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
