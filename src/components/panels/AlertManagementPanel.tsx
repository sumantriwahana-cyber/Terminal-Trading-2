import React, { useEffect, useState } from 'react';
import { Bell, RotateCcw, Trash2, Volume2, VolumeX } from 'lucide-react';
import { notificationManager } from '../../engine/notifications/NotificationManager';
import { useTerminalStore } from '../../store/useTerminalStore';
import type { AlertConditionType } from '../../types/trading';

const ALERT_TYPES: Array<{ value: AlertConditionType; label: string; needsTarget: boolean }> = [
  { value: 'PRICE_ABOVE', label: 'Price Above', needsTarget: true },
  { value: 'PRICE_BELOW', label: 'Price Below', needsTarget: true },
  { value: 'CROSSING_UP', label: 'Crossing Up', needsTarget: true },
  { value: 'CROSSING_DOWN', label: 'Crossing Down', needsTarget: true },
  { value: 'PCT_CHANGE', label: '% Change Threshold', needsTarget: true },
  { value: 'STRONG_BUY', label: 'STRONG BUY Confluence', needsTarget: false },
  { value: 'STRONG_SELL', label: 'STRONG SELL Confluence', needsTarget: false },
  { value: 'RSI_THRESHOLD', label: 'RSI Threshold', needsTarget: true },
  { value: 'MACD_CROSSOVER', label: 'MACD Crossover', needsTarget: false },
];

export const AlertManagementPanel: React.FC = () => {
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panels = useTerminalStore((s) => s.panels);
  const quotes = useTerminalStore((s) => s.quotes);
  const alerts = useTerminalStore((s) => s.alerts);
  const soundMuted = useTerminalStore((s) => s.soundMuted);
  const soundVolume = useTerminalStore((s) => s.soundVolume);

  const createAlert = useTerminalStore((s) => s.createAlert);
  const toggleAlert = useTerminalStore((s) => s.toggleAlert);
  const deleteAlert = useTerminalStore((s) => s.deleteAlert);
  const resetAlertTrigger = useTerminalStore((s) => s.resetAlertTrigger);
  const setSoundMuted = useTerminalStore((s) => s.setSoundMuted);
  const setSoundVolume = useTerminalStore((s) => s.setSoundVolume);

  const activePanel = panels.find((p) => p.id === activePanelId) ?? panels[0];
  const symbol = activePanel?.symbol ?? 'BTCUSDT';
  const currentPrice = quotes[symbol]?.lastPrice ?? 0;

  const [type, setType] = useState<AlertConditionType>('CROSSING_UP');
  const [target, setTarget] = useState<string>(currentPrice ? String(currentPrice) : '');
  const [label, setLabel] = useState('');

  useEffect(() => {
    if (currentPrice && !target) {
      setTarget(String(currentPrice));
    }
  }, [currentPrice, target]);

  const selectedMeta = ALERT_TYPES.find((a) => a.value === type);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    notificationManager.unlockAudio();
    const numericTarget = Number(target);
    if (selectedMeta?.needsTarget && (!Number.isFinite(numericTarget) || numericTarget <= 0)) {
      return;
    }
    createAlert({
      symbol,
      type,
      targetValue: selectedMeta?.needsTarget ? numericTarget : 0,
      label,
    });
    setLabel('');
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      {/* Audio Notification Settings */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 bg-slate-50/70 dark:bg-slate-900/40">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Web Audio Alerts
          </span>
          <button
            type="button"
            onClick={() => {
              notificationManager.unlockAudio();
              setSoundMuted(!soundMuted);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
              soundMuted
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {soundMuted ? 'Muted' : 'Sound ON'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={soundVolume}
            onChange={(e) => setSoundVolume(Number(e.target.value))}
            className="flex-1 accent-blue-600"
          />
          <span className="font-mono text-[11px] w-8 text-right">
            {Math.round(soundVolume * 100)}%
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              notificationManager.unlockAudio();
              notificationManager.playSound('PRICE_ALERT');
            }}
            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Test Price
          </button>
          <button
            type="button"
            onClick={() => {
              notificationManager.unlockAudio();
              notificationManager.playSound('STRONG_BUY');
            }}
            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Test Buy
          </button>
          <button
            type="button"
            onClick={() => {
              notificationManager.unlockAudio();
              notificationManager.playSound('STRONG_SELL');
            }}
            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] text-red-600 dark:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Test Sell
          </button>
          <button
            type="button"
            onClick={() => {
              notificationManager.unlockAudio();
              notificationManager.playSound('CONNECTION_LOST');
            }}
            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Test Disconnect
          </button>
        </div>
      </div>

      {/* Create Alert Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-2"
      >
        <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
          <span>New Alert ({symbol})</span>
          {currentPrice > 0 && (
            <button
              type="button"
              onClick={() => setTarget(String(currentPrice))}
              className="font-mono text-[10px] text-blue-500 hover:underline cursor-pointer"
            >
              Use Last: {currentPrice}
            </button>
          )}
        </div>

        <select
          value={type}
          onChange={(e) => setType(e.target.value as AlertConditionType)}
          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
        >
          {ALERT_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        {selectedMeta?.needsTarget && (
          <input
            type="number"
            step="any"
            placeholder="Target value / price"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono text-xs"
          />
        )}

        <input
          type="text"
          placeholder="Optional alert note"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
        />

        <button
          type="submit"
          className="w-full rounded-md bg-blue-600 hover:bg-blue-500 py-1.5 text-xs font-semibold text-white cursor-pointer"
        >
          Create Alert
        </button>
      </form>

      {/* Alert List & History */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          Configured Alerts ({alerts.length})
        </div>

        {alerts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-slate-500">
            No alerts configured. Price alerts appear as dashed lines directly on the chart.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {alerts.map((al) => (
              <div
                key={al.id}
                className="px-2.5 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#0B0F19]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Bell
                      className={`h-3 w-3 shrink-0 ${
                        al.triggered
                          ? 'text-amber-500'
                          : al.enabled
                            ? 'text-blue-500'
                            : 'text-slate-400'
                      }`}
                    />
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {al.symbol} · {al.type.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {al.targetValue > 0 ? `Target: ${al.targetValue} · ` : ''}
                    {al.triggered && al.triggeredAt
                      ? `Triggered ${new Date(al.triggeredAt).toLocaleTimeString()}`
                      : al.enabled
                        ? 'Active'
                        : 'Paused'}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {al.triggered && (
                    <button
                      type="button"
                      onClick={() => resetAlertTrigger(al.id)}
                      title="Re-arm Alert"
                      className="p-1 text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <input
                    type="checkbox"
                    checked={al.enabled}
                    onChange={() => toggleAlert(al.id)}
                    title="Enable/Disable Alert"
                    className="accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => deleteAlert(al.id)}
                    title="Delete Alert"
                    className="p-1 text-slate-400 hover:text-red-500 rounded cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
