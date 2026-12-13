export type AssetClass =
  | 'Forex'
  | 'Metals'
  | 'Indices'
  | 'Crypto'
  | 'Commodities'
  | 'Stocks'
  | 'ETFs';

export type WatchlistCategory =
  | 'Forex'
  | 'Metals'
  | 'Indices'
  | 'Cryptocurrency'
  | 'Other';

export type Timeframe =
  | 'M1'
  | 'M2'
  | 'M3'
  | 'M5'
  | 'M10'
  | 'M15'
  | 'M30'
  | 'H1'
  | 'H2'
  | 'H4'
  | 'H6'
  | 'H8'
  | 'H12'
  | 'D1';

export type DataStatus =
  | 'LIVE'
  | 'CONNECTING'
  | 'DELAYED'
  | 'STALE'
  | 'DISCONNECTED'
  | 'SIMULATED'
  | 'ERROR'
  | 'NOT CONFIGURED';

export type ProviderId =
  | 'binance'
  | 'yahoo'
  | 'twelvedata'
  | 'alphavantage'
  | 'finnhub'
  | 'fmp'
  | 'stooq'
  | 'custom'
  | 'simulator';

export interface InstrumentDefinition {
  symbol: string;
  displayName: string;
  category: WatchlistCategory;
  assetClass: AssetClass;
  exchange: string;
  precision: number;
  baseAsset: string;
  quoteAsset: string;
  typicalSpread: number;
  is24x7: boolean;
  providerMappings: Partial<Record<ProviderId, string>>;
}

export interface NormalizedCandle {
  symbol: string;
  assetClass: AssetClass;
  exchange: string;
  timestamp: number; // UTC ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  bid?: number;
  ask?: number;
  lastPrice: number;
  dataSource: ProviderId;
  dataStatus: DataStatus;
  isClosed?: boolean;
}

export interface NormalizedTick {
  symbol: string;
  assetClass: AssetClass;
  exchange: string;
  timestamp: number; // UTC ms
  bid?: number;
  ask?: number;
  lastPrice: number;
  volume?: number;
  change24hPct?: number;
  high24h?: number;
  low24h?: number;
  dataSource: ProviderId;
  dataStatus: DataStatus;
}

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  enabled: boolean;
  priority: number;
  apiEndpoint: string;
  wsUrl?: string;
  requiresApiKey: boolean;
  requiresApiSecret?: boolean;
  hasKeyConfigured?: boolean;
  hasSecretConfigured?: boolean;
  maskedKey?: string;
  supportedAssetClasses: AssetClass[];
  status: DataStatus;
  latencyMs: number | null;
  lastTickAt: number | null;
  lastSuccessAt: number | null;
  apiUsageCount: number;
  errorMessage: string | null;
  isDelayedByDefault: boolean;
}

export interface WatchlistQuote {
  symbol: string;
  lastPrice: number | null;
  bid?: number;
  ask?: number;
  changePct: number | null;
  volatilityPct: number | null;
  provider: ProviderId | null;
  status: DataStatus;
  updatedAt: number | null;
  error?: string;
}

export interface MarketDataSubscription {
  symbol: string;
  timeframe: Timeframe;
  onCandleUpdate: (candle: NormalizedCandle, isNewBar: boolean) => void;
  onTick?: (tick: NormalizedTick) => void;
  onStatusChange?: (status: DataStatus, provider: ProviderId, message?: string) => void;
}
