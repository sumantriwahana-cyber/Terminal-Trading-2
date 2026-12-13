import type {
  DataStatus,
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  ProviderConfig,
  ProviderId,
  Timeframe,
} from '../../types/market';
import {
  AlphaVantageAdapter,
  CustomProviderAdapter,
  FinnhubAdapter,
  FmpAdapter,
  StooqAdapter,
  TwelveDataAdapter,
} from './adapters/AdditionalAdapters';
import { BinanceAdapter } from './adapters/BinanceAdapter';
import type { HistoricalFetchResult, MarketDataAdapter } from './adapters/MarketDataAdapter';
import { YahooFinanceAdapter } from './adapters/YahooFinanceAdapter';
import { historicalDataManager } from './HistoricalDataManager';
import { webSocketManager } from './WebSocketManager';

export const DEFAULT_PROVIDER_CONFIGS: ProviderConfig[] = [
  {
    id: 'binance',
    name: 'Binance Public Market Data',
    enabled: true,
    priority: 1,
    apiEndpoint: 'https://data-api.binance.vision/api/v3',
    wsUrl: 'wss://data-stream.binance.vision:443/ws',
    requiresApiKey: false,
    requiresApiSecret: false,
    hasKeyConfigured: true,
    supportedAssetClasses: ['Crypto'],
    status: 'CONNECTING',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: null,
    isDelayedByDefault: false,
  },
  {
    id: 'twelvedata',
    name: 'Twelve Data',
    enabled: true,
    priority: 2,
    apiEndpoint: 'https://api.twelvedata.com',
    requiresApiKey: true,
    hasKeyConfigured: false,
    supportedAssetClasses: ['Forex', 'Metals', 'Indices', 'Stocks', 'ETFs', 'Crypto', 'Commodities'],
    status: 'NOT CONFIGURED',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: 'API key not configured',
    isDelayedByDefault: false,
  },
  {
    id: 'finnhub',
    name: 'Finnhub Real-Time',
    enabled: true,
    priority: 3,
    apiEndpoint: 'https://finnhub.io/api/v1',
    requiresApiKey: true,
    hasKeyConfigured: false,
    supportedAssetClasses: ['Forex', 'Metals', 'Indices', 'Stocks', 'ETFs', 'Crypto'],
    status: 'NOT CONFIGURED',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: 'API key not configured',
    isDelayedByDefault: false,
  },
  {
    id: 'yahoo',
    name: 'Yahoo Finance (Reference)',
    enabled: true,
    priority: 4,
    apiEndpoint: 'https://query1.finance.yahoo.com/v8/finance',
    requiresApiKey: false,
    hasKeyConfigured: true,
    supportedAssetClasses: ['Forex', 'Metals', 'Indices', 'Stocks', 'ETFs', 'Commodities', 'Crypto'],
    status: 'CONNECTING',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: null,
    isDelayedByDefault: true,
  },
  {
    id: 'alphavantage',
    name: 'Alpha Vantage',
    enabled: true,
    priority: 5,
    apiEndpoint: 'https://www.alphavantage.co',
    requiresApiKey: true,
    hasKeyConfigured: false,
    supportedAssetClasses: ['Forex', 'Metals', 'Stocks', 'ETFs'],
    status: 'NOT CONFIGURED',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: 'API key not configured',
    isDelayedByDefault: true,
  },
  {
    id: 'fmp',
    name: 'Financial Modeling Prep',
    enabled: true,
    priority: 6,
    apiEndpoint: 'https://financialmodelingprep.com/api/v3',
    requiresApiKey: true,
    hasKeyConfigured: false,
    supportedAssetClasses: ['Forex', 'Metals', 'Indices', 'Stocks', 'ETFs', 'Commodities', 'Crypto'],
    status: 'NOT CONFIGURED',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: 'API key not configured',
    isDelayedByDefault: true,
  },
  {
    id: 'stooq',
    name: 'Stooq Historical CSV',
    enabled: true,
    priority: 7,
    apiEndpoint: 'https://stooq.com/q/d/l',
    requiresApiKey: false,
    hasKeyConfigured: true,
    supportedAssetClasses: ['Forex', 'Metals', 'Indices', 'Stocks', 'ETFs', 'Commodities'],
    status: 'DELAYED',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: null,
    isDelayedByDefault: true,
  },
  {
    id: 'custom',
    name: 'Custom Provider',
    enabled: false,
    priority: 8,
    apiEndpoint: '',
    wsUrl: '',
    requiresApiKey: false,
    hasKeyConfigured: false,
    supportedAssetClasses: ['Forex', 'Metals', 'Indices', 'Stocks', 'ETFs', 'Commodities', 'Crypto'],
    status: 'NOT CONFIGURED',
    latencyMs: null,
    lastTickAt: null,
    lastSuccessAt: null,
    apiUsageCount: 0,
    errorMessage: 'Endpoint not configured',
    isDelayedByDefault: false,
  },
];

export interface FailoverEvent {
  timestamp: number;
  symbol: string;
  fromProvider: ProviderId;
  toProvider: ProviderId;
  reason: string;
}

class MarketDataProviderManager {
  private adapters = new Map<ProviderId, MarketDataAdapter>();
  private configs: ProviderConfig[] = DEFAULT_PROVIDER_CONFIGS.map((c) => ({ ...c }));
  private listeners = new Set<() => void>();
  private failoverLog: FailoverEvent[] = [];

  constructor() {
    const list: MarketDataAdapter[] = [
      new BinanceAdapter(),
      new YahooFinanceAdapter(),
      new TwelveDataAdapter(),
      new AlphaVantageAdapter(),
      new FinnhubAdapter(),
      new FmpAdapter(),
      new StooqAdapter(),
      new CustomProviderAdapter(),
    ];
    for (const adapter of list) {
      this.adapters.set(adapter.id, adapter);
    }
  }

  onUpdate(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emitUpdate() {
    for (const cb of this.listeners) cb();
  }

  getConfigs(): ProviderConfig[] {
    return [...this.configs].sort((a, b) => a.priority - b.priority);
  }

  getFailoverLog(): FailoverEvent[] {
    return this.failoverLog;
  }

  updateConfig(providerId: ProviderId, patch: Partial<ProviderConfig>) {
    this.configs = this.configs.map((c) => (c.id === providerId ? { ...c, ...patch } : c));
    if (providerId === 'binance' && patch.wsUrl) {
      webSocketManager.setBaseUrl(patch.wsUrl);
    }
    this.emitUpdate();
  }

  async syncServerCredentialStatus(): Promise<void> {
    try {
      const res = await fetch('/api/providers/status', { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return;
      const json = await res.json();
      const map = json.providers as Record<string, { hasKeyConfigured: boolean; hasSecretConfigured: boolean; maskedKey?: string; apiEndpoint?: string }>;
      this.configs = this.configs.map((cfg) => {
        const srv = map?.[cfg.id];
        if (!srv) return cfg;
        const hasKey = cfg.requiresApiKey ? srv.hasKeyConfigured : true;
        return {
          ...cfg,
          hasKeyConfigured: hasKey,
          hasSecretConfigured: srv.hasSecretConfigured,
          maskedKey: srv.maskedKey,
          apiEndpoint: srv.apiEndpoint || cfg.apiEndpoint,
          status:
            cfg.requiresApiKey && !srv.hasKeyConfigured
              ? 'NOT CONFIGURED'
              : cfg.status === 'NOT CONFIGURED'
                ? 'CONNECTING'
                : cfg.status,
          errorMessage:
            cfg.requiresApiKey && !srv.hasKeyConfigured
              ? 'API key not configured'
              : cfg.errorMessage === 'API key not configured'
                ? null
                : cfg.errorMessage,
        };
      });
      this.emitUpdate();
    } catch {
      // Offline / backend unreachable
    }
  }

  getEligibleProviders(instrument: InstrumentDefinition): ProviderConfig[] {
    return this.getConfigs().filter((cfg) => {
      if (!cfg.enabled) return false;
      if (cfg.requiresApiKey && !cfg.hasKeyConfigured) return false;
      if (!cfg.supportedAssetClasses.includes(instrument.assetClass)) return false;
      const adapter = this.adapters.get(cfg.id);
      return adapter ? adapter.supportsInstrument(instrument) : false;
    });
  }

  async fetchHistoricalWithFailover(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 300
  ): Promise<HistoricalFetchResult> {
    const eligible = this.getEligibleProviders(instrument);
    let lastError = 'No compatible configured providers available';
    let previousFailed: ProviderId | null = null;

    for (const cfg of eligible) {
      const adapter = this.adapters.get(cfg.id);
      if (!adapter) continue;

      this.updateConfig(cfg.id, { status: 'CONNECTING', apiUsageCount: cfg.apiUsageCount + 1 });

      try {
        const result = await adapter.fetchHistoricalCandles(instrument, timeframe, limit);
        if (result.candles.length === 0) {
          throw new Error('Provider returned 0 valid candles');
        }

        if (previousFailed) {
          this.failoverLog = [
            {
              timestamp: Date.now(),
              symbol: instrument.symbol,
              fromProvider: previousFailed,
              toProvider: cfg.id,
              reason: lastError,
            },
            ...this.failoverLog.slice(0, 49),
          ];
        }

        this.updateConfig(cfg.id, {
          status: result.status,
          latencyMs: result.latencyMs,
          lastSuccessAt: Date.now(),
          errorMessage: null,
        });

        historicalDataManager.setCached(instrument.symbol, timeframe, result.candles);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Provider fetch failed';
        lastError = msg;
        previousFailed = cfg.id;
        this.updateConfig(cfg.id, {
          status: 'ERROR',
          errorMessage: msg,
        });
      }
    }

    // Offline / cached historical fallback (explicitly labeled STALE, never LIVE)
    const cached = await historicalDataManager.loadOfflineFallback(instrument.symbol, timeframe);
    if (cached && cached.length > 0) {
      return {
        candles: cached,
        sourceTimeframe: timeframe,
        aggregated: false,
        provider: cached[0].dataSource,
        status: 'STALE',
        latencyMs: 0,
        error: `Using cached historical data (${lastError})`,
      };
    }

    throw new Error(lastError);
  }

  async fetchQuoteWithFailover(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const eligible = this.getEligibleProviders(instrument);
    for (const cfg of eligible) {
      const adapter = this.adapters.get(cfg.id);
      if (!adapter) continue;
      try {
        const started = performance.now();
        const tick = await adapter.fetchLatestQuote(instrument);
        if (tick) {
          this.updateConfig(cfg.id, {
            status: tick.dataStatus,
            latencyMs: Math.round(performance.now() - started),
            lastTickAt: tick.timestamp,
            lastSuccessAt: Date.now(),
            errorMessage: null,
          });
          return tick;
        }
      } catch (err) {
        this.updateConfig(cfg.id, {
          status: 'ERROR',
          errorMessage: err instanceof Error ? err.message : 'Quote failed',
        });
      }
    }
    return null;
  }

  /**
   * Subscribes to real-time updates for an instrument & timeframe.
   * Uses Binance WebSocket for Crypto when Binance is active, and adaptive REST polling for REST-only providers.
   */
  subscribeLiveUpdates(params: {
    id: string;
    instrument: InstrumentDefinition;
    timeframe: Timeframe;
    primaryProvider: ProviderId;
    onTick: (tick: NormalizedTick) => void;
    onStatus: (status: DataStatus, provider: ProviderId, message?: string) => void;
  }): () => void {
    const { id, instrument, timeframe, primaryProvider, onTick, onStatus } = params;

    if (primaryProvider === 'binance' && instrument.assetClass === 'Crypto') {
      return webSocketManager.subscribeBinance({
        id,
        symbol: instrument.symbol,
        timeframe,
        instrument,
        onTick: (tick) => {
          this.updateConfig('binance', {
            status: 'LIVE',
            lastTickAt: tick.timestamp,
            lastSuccessAt: Date.now(),
            errorMessage: null,
          });
          onTick(tick);
        },
        onStatus: (status, message) => {
          this.updateConfig('binance', { status, errorMessage: message ?? null });
          onStatus(status, 'binance', message);
        },
      });
    }

    // REST Polling with backoff for Yahoo / TwelveData / Finnhub / etc.
    let active = true;
    let consecutiveFailures = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (!active) return;
      try {
        const tick = await this.fetchQuoteWithFailover(instrument);
        if (tick && active) {
          consecutiveFailures = 0;
          onStatus(tick.dataStatus, tick.dataSource);
          onTick(tick);
        }
      } catch (err) {
        consecutiveFailures += 1;
        if (active) {
          onStatus('ERROR', primaryProvider, err instanceof Error ? err.message : 'Polling error');
        }
      }

      if (active) {
        const baseInterval = primaryProvider === 'yahoo' ? 12_000 : 8_000;
        const nextDelay = Math.min(60_000, baseInterval * Math.pow(1.5, Math.min(consecutiveFailures, 4)));
        timer = setTimeout(poll, nextDelay);
      }
    };

    timer = setTimeout(poll, 8000);

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }

  async testProvider(providerId: ProviderId): Promise<{ ok: boolean; status: DataStatus; latencyMs: number | null; error?: string }> {
    try {
      const res = await fetch('/api/providers/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = await res.json();
      this.updateConfig(providerId, {
        status: json.status ?? (json.ok ? 'LIVE' : 'ERROR'),
        latencyMs: json.latencyMs ?? null,
        lastSuccessAt: json.ok ? Date.now() : undefined,
        errorMessage: json.error ?? null,
      });
      return json;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test request failed';
      this.updateConfig(providerId, { status: 'ERROR', errorMessage: msg });
      return { ok: false, status: 'ERROR', latencyMs: null, error: msg };
    }
  }
}

export const marketDataProviderManager = new MarketDataProviderManager();
