import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { marketDataProviderManager } from '../engine/data/MarketDataProviderManager';
import { webSocketManager } from '../engine/data/WebSocketManager';
import { useTerminalStore } from '../store/useTerminalStore';
import type { ProviderConfig, ProviderId } from '../types/market';
import { StatusTag } from './StatusTag';

export const ProviderConfigModal: React.FC = () => {
  const open = useTerminalStore((s) => s.providerModalOpen);
  const setOpen = useTerminalStore((s) => s.setProviderModalOpen);

  const [providers, setProviders] = useState<ProviderConfig[]>(() =>
    marketDataProviderManager.getConfigs()
  );
  const [selectedId, setSelectedId] = useState<ProviderId>('binance');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [apiSecretDraft, setApiSecretDraft] = useState('');
  const [endpointDraft, setEndpointDraft] = useState('');
  const [wsUrlDraft, setWsUrlDraft] = useState('');
  const [priorityDraft, setPriorityDraft] = useState(1);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void marketDataProviderManager.syncServerCredentialStatus();
    setProviders(marketDataProviderManager.getConfigs());
    return marketDataProviderManager.onUpdate(() => {
      setProviders(marketDataProviderManager.getConfigs());
    });
  }, [open]);

  const selected = providers.find((p) => p.id === selectedId) ?? providers[0];

  useEffect(() => {
    if (!selected) return;
    setEndpointDraft(selected.apiEndpoint);
    setWsUrlDraft(selected.wsUrl ?? '');
    setPriorityDraft(selected.priority);
    setApiKeyDraft('');
    setApiSecretDraft('');
    setStatusMessage(null);
  }, [selectedId]);

  if (!open || !selected) return null;

  const failoverLog = marketDataProviderManager.getFailoverLog();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    marketDataProviderManager.updateConfig(selected.id, {
      priority: priorityDraft,
      apiEndpoint: endpointDraft,
      wsUrl: wsUrlDraft || undefined,
    });

    try {
      const res = await fetch('/api/providers/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: selected.id,
          apiKey: apiKeyDraft || undefined,
          apiSecret: apiSecretDraft || undefined,
          apiEndpoint: endpointDraft || undefined,
          wsUrl: wsUrlDraft || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMessage(json.error || 'Failed to save configuration');
        return;
      }
      setApiKeyDraft('');
      setApiSecretDraft('');
      await marketDataProviderManager.syncServerCredentialStatus();
      setStatusMessage('Configuration saved securely on server.');
    } catch {
      setStatusMessage('Unable to reach server configuration endpoint.');
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMessage(null);
    const res = await marketDataProviderManager.testProvider(selected.id);
    setTesting(false);
    setStatusMessage(
      res.ok
        ? `Connected (${res.status}) · Latency: ${res.latencyMs ?? 0}ms`
        : `Test failed (${res.status}): ${res.error ?? 'Unknown error'}`
    );
  };

  const handleReset = async () => {
    await fetch('/api/providers/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: selected.id, reset: true }),
    }).catch(() => {});
    await marketDataProviderManager.syncServerCredentialStatus();
    setStatusMessage('Provider configuration reset to defaults.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[88vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1523] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Market Data Provider Configuration &amp; Failover
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              API keys and secrets are stored exclusively on the backend server and never saved in browser localStorage.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-y-auto">
          {/* Provider List */}
          <div className="md:col-span-5 border-r border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-y-auto">
            {providers.map((p) => (
              <div
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedId(p.id)}
                className={`px-4 py-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selected.id === p.id
                    ? 'bg-blue-50/80 dark:bg-blue-950/35'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-slate-400">#{p.priority}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {p.supportedAssetClasses.join(', ')}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <StatusTag status={p.status} compact />
                  <div className="font-mono text-[10px] text-slate-400">
                    {p.latencyMs !== null ? `${p.latencyMs}ms` : '—'}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Selected Provider Settings */}
          <div className="md:col-span-7 p-4 space-y-4 overflow-y-auto text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {selected.name}
                </h3>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selected.isDelayedByDefault
                    ? 'Delayed / Historical Reference Feed'
                    : 'Real-Time Streaming / Low-Latency Feed'}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <span>Enabled</span>
                <input
                  type="checkbox"
                  checked={selected.enabled}
                  onChange={(e) =>
                    marketDataProviderManager.updateConfig(selected.id, {
                      enabled: e.target.checked,
                    })
                  }
                  className="accent-blue-600 h-4 w-4"
                />
              </label>
            </div>

            {/* Live Diagnostics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px]">
              <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
                <div className="text-[10px] text-slate-500 font-sans">Status</div>
                <div className="mt-0.5">
                  <StatusTag status={selected.status} />
                </div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
                <div className="text-[10px] text-slate-500 font-sans">Latency</div>
                <div className="mt-0.5 font-semibold">
                  {selected.latencyMs !== null ? `${selected.latencyMs} ms` : '—'}
                </div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
                <div className="text-[10px] text-slate-500 font-sans">API Calls</div>
                <div className="mt-0.5 font-semibold">{selected.apiUsageCount}</div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
                <div className="text-[10px] text-slate-500 font-sans">Last Update</div>
                <div className="mt-0.5 font-semibold">
                  {selected.lastSuccessAt
                    ? new Date(selected.lastSuccessAt).toLocaleTimeString()
                    : '—'}
                </div>
              </div>
            </div>

            {selected.errorMessage && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-600 dark:text-red-400">
                {selected.errorMessage}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-[11px] text-slate-500">REST API Endpoint</label>
                  <input
                    type="url"
                    value={endpointDraft}
                    onChange={(e) => setEndpointDraft(e.target.value)}
                    placeholder="https://..."
                    className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Priority</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={priorityDraft}
                    onChange={(e) => setPriorityDraft(Number(e.target.value))}
                    className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              {(selected.wsUrl !== undefined || selected.id === 'custom') && (
                <div>
                  <label className="text-[11px] text-slate-500">WebSocket URL</label>
                  <input
                    type="text"
                    value={wsUrlDraft}
                    onChange={(e) => setWsUrlDraft(e.target.value)}
                    placeholder="wss://..."
                    className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-slate-500">
                    API Key {selected.requiresApiKey ? '(Required)' : '(Optional)'}
                  </label>
                  {selected.hasKeyConfigured && selected.maskedKey && (
                    <span className="font-mono text-[10px] text-emerald-500 inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Configured ({selected.maskedKey})
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  autoComplete="off"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder={selected.hasKeyConfigured ? 'Enter new key to replace...' : 'Paste API Key'}
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>

              {(selected.requiresApiSecret || selected.id === 'binance') && (
                <div>
                  <label className="text-[11px] text-slate-500">
                    API Secret {selected.hasSecretConfigured ? '(Configured on server)' : '(Optional)'}
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={apiSecretDraft}
                    onChange={(e) => setApiSecretDraft(e.target.value)}
                    placeholder="Enter secret (write-only)"
                    className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}

              {statusMessage && (
                <div className="rounded bg-blue-500/10 border border-blue-500/30 px-2.5 py-1.5 text-[11px] text-blue-600 dark:text-blue-400">
                  {statusMessage}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                >
                  Save Configuration
                </button>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTest}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
                  Test Connection
                </button>
                <button
                  type="button"
                  onClick={() => {
                    webSocketManager.disconnectAll();
                    marketDataProviderManager.updateConfig(selected.id, { status: 'DISCONNECTED' });
                    setStatusMessage('Disconnected active stream.');
                  }}
                  className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                >
                  Disconnect
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3 py-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </form>

            {/* Failover Log */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-semibold text-[11px] text-slate-700 dark:text-slate-300">
                Automatic Failover Event Log ({failoverLog.length})
              </div>
              {failoverLog.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No automatic failovers triggered in this session.
                </p>
              ) : (
                <div className="max-h-28 overflow-y-auto space-y-1 font-mono text-[10px]">
                  {failoverLog.map((ev, i) => (
                    <div key={i} className="text-amber-600 dark:text-amber-400">
                      [{new Date(ev.timestamp).toLocaleTimeString()}] {ev.symbol}: {ev.fromProvider} →{' '}
                      {ev.toProvider} ({ev.reason})
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
