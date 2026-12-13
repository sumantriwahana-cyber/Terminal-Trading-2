import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { IndicatorRegistry } from '../../engine/indicators/IndicatorRegistry';
import { useTerminalStore } from '../../store/useTerminalStore';
import type { IndicatorCategory } from '../../types/indicators';

const CATEGORIES: Array<IndicatorCategory | 'All'> = [
  'All',
  'Trend',
  'Momentum',
  'Volatility',
  'Volume',
  'Structure',
];

export const TechnicalAnalysisPanel: React.FC = () => {
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panels = useTerminalStore((s) => s.panels);
  const togglePanelIndicator = useTerminalStore((s) => s.togglePanelIndicator);
  const updatePanelIndicator = useTerminalStore((s) => s.updatePanelIndicator);

  const [category, setCategory] = useState<IndicatorCategory | 'All'>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const panel = panels.find((p) => p.id === activePanelId) ?? panels[0];
  if (!panel) return null;

  const catalog = IndicatorRegistry.getAllDefinitions();
  const filtered = catalog.filter((d) => category === 'All' || d.category === category);

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          Indicator Engine ({panel.symbol})
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {panel.indicators.filter((i) => i.enabled).length} active
        </span>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
              category === c
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Indicator List */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {filtered.map((def) => {
          const cfg = panel.indicators.find((i) => i.id === def.id);
          if (!cfg) return null;
          const isExpanded = expandedId === def.id;

          return (
            <div key={def.id} className="bg-white dark:bg-[#0B0F19]">
              <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : def.id)}
                  className="flex items-center gap-1.5 text-left min-w-0 flex-1 cursor-pointer"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {def.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {def.placement === 'overlay' ? 'Price Overlay' : 'Sub-Pane'}
                      {def.mt5Equivalent ? ` · MT5: ${def.mt5Equivalent}` : ''}
                    </div>
                  </div>
                </button>

                <label className="inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={() => togglePanelIndicator(panel.id, def.id)}
                    className="accent-blue-600 h-4 w-4 cursor-pointer"
                  />
                </label>
              </div>

              {isExpanded && (
                <div className="px-3 pb-3 pt-1.5 border-t border-slate-100 dark:border-slate-800/70 space-y-2 bg-slate-50/70 dark:bg-slate-900/40">
                  {def.paramSchema.map((schema) => (
                    <div key={schema.key} className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-600 dark:text-slate-400">
                        {schema.label}
                      </label>
                      <input
                        type="number"
                        min={schema.min}
                        max={schema.max}
                        step={schema.step}
                        value={cfg.params[schema.key] ?? schema.defaultValue}
                        onChange={(e) =>
                          updatePanelIndicator(panel.id, def.id, {
                            params: {
                              ...cfg.params,
                              [schema.key]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 font-mono text-xs text-right"
                      />
                    </div>
                  ))}

                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-slate-600 dark:text-slate-400">
                      Line Color &amp; Width
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={cfg.color}
                        onChange={(e) =>
                          updatePanelIndicator(panel.id, def.id, { color: e.target.value })
                        }
                        className="h-6 w-8 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
                      />
                      <select
                        value={cfg.lineWidth}
                        onChange={(e) =>
                          updatePanelIndicator(panel.id, def.id, {
                            lineWidth: Number(e.target.value),
                          })
                        }
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-0.5 font-mono text-xs"
                      >
                        <option value={1}>1px</option>
                        <option value={2}>2px</option>
                        <option value={3}>3px</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-slate-600 dark:text-slate-400">
                      Confluence Weight
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      step={0.5}
                      value={cfg.weight}
                      onChange={(e) =>
                        updatePanelIndicator(panel.id, def.id, {
                          weight: Number(e.target.value),
                        })
                      }
                      className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 font-mono text-xs text-right"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
        All {catalog.length} standard indicators execute locally on normalized OHLCV candles. Compiled MT5 .ex5 binaries require porting via the IndicatorRegistry custom adapter API.
      </p>
    </div>
  );
};
