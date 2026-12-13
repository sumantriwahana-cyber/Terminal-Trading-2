import React from 'react';
import { Cpu, Pause, Play, RotateCcw, StepForward, X } from 'lucide-react';
import { createCustomInstrument } from '../config/instruments';
import { marketSimulator } from '../engine/simulator/MarketSimulator';
import { useTerminalStore } from '../store/useTerminalStore';
import type { SimulatorRegime } from '../types/trading';

const REGIMES: Array<{ id: SimulatorRegime; label: string }> = [
  { id: 'BULLISH', label: 'Trend Bullish' },
  { id: 'BEARISH', label: 'Trend Bearish' },
  { id: 'SIDEWAYS', label: 'Sideways Range' },
  { id: 'HIGH_VOLATILITY', label: 'High Volatility' },
  { id: 'SHOCK', label: 'Market Shock' },
];

export const SimulatorModal: React.FC = () => {
  const open = useTerminalStore((s) => s.simulatorModalOpen);
  const setOpen = useTerminalStore((s) => s.setSimulatorModalOpen);
  const simConfig = useTerminalStore((s) => s.simulatorConfig);
  const updateSimulatorConfig = useTerminalStore((s) => s.updateSimulatorConfig);
  const setSimulatorForActivePanel = useTerminalStore((s) => s.setSimulatorForActivePanel);
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panels = useTerminalStore((s) => s.panels);
  const instruments = useTerminalStore((s) => s.instruments);
  const ingestTick = useTerminalStore((s) => s.ingestTick);

  if (!open) return null;

  const activePanel = panels.find((p) => p.id === activePanelId) ?? panels[0];
  const isPanelSim = activePanel?.useSimulator || simConfig.enabled;

  const syncEngine = (patch: Partial<typeof simConfig>) => {
    marketSimulator.updateConfig(patch);
    updateSimulatorConfig(patch);
  };

  const handleStepTick = () => {
    const sym = activePanel?.symbol ?? simConfig.symbol;
    const inst = instruments.find((i) => i.symbol === sym) ?? createCustomInstrument(sym);
    const tick = marketSimulator.nextTick(inst);
    ingestTick(tick);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1523] shadow-2xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-blue-500" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                QUANTUM LIVE MARKET SIMULATOR
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Offline OHLCV &amp; tick generator. Strictly isolated and labeled SIMULATED.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Regime Selector */}
          <div>
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Market Regime
            </label>
            <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {REGIMES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => syncEngine({ regime: r.id })}
                  className={`py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    simConfig.regime === r.id
                      ? 'border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-500">Starting Price</label>
              <input
                type="number"
                step="any"
                value={simConfig.startingPrice}
                onChange={(e) => syncEngine({ startingPrice: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Tick Interval (ms)</label>
              <input
                type="number"
                min={100}
                max={5000}
                step={50}
                value={simConfig.tickIntervalMs}
                onChange={(e) => syncEngine({ tickIntervalMs: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Volatility (0.0005 - 0.02)</label>
              <input
                type="number"
                step={0.0005}
                min={0.0002}
                max={0.05}
                value={simConfig.volatility}
                onChange={(e) => syncEngine({ volatility: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Spread (bps)</label>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={simConfig.spreadBps}
                onChange={(e) => syncEngine({ spreadBps: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Trend Bias ({simConfig.trendBias.toFixed(2)})
              </span>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={simConfig.trendBias}
                onChange={(e) => syncEngine({ trendBias: Number(e.target.value) })}
                className="w-48 accent-blue-600"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Randomness ({Math.round(simConfig.randomness * 100)}%)
              </span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={simConfig.randomness}
                onChange={(e) => syncEngine({ randomness: Number(e.target.value) })}
                className="w-48 accent-blue-600"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Simulation Speed ({simConfig.speedMultiplier}x)
              </span>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={simConfig.speedMultiplier}
                onChange={(e) => syncEngine({ speedMultiplier: Number(e.target.value) })}
                className="w-48 accent-blue-600"
              />
            </div>
          </div>

          {/* Controls */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulatorForActivePanel(!isPanelSim)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold text-white cursor-pointer ${
                isPanelSim ? 'bg-amber-600 hover:bg-amber-500' : 'bg-blue-600 hover:bg-blue-500'
              }`}
            >
              {isPanelSim ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPanelSim ? `Stop Simulator (${activePanel?.symbol})` : `Run on ${activePanel?.symbol}`}
            </button>

            <button
              type="button"
              onClick={handleStepTick}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
            >
              <StepForward className="h-3.5 w-3.5" />
              Step Tick
            </button>

            <button
              type="button"
              onClick={() => marketSimulator.reset(simConfig.startingPrice)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
