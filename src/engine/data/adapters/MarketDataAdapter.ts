import type {
  DataStatus,
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  ProviderId,
  Timeframe,
} from '../../../types/market';

export interface HistoricalFetchResult {
  candles: NormalizedCandle[];
  sourceTimeframe: Timeframe;
  aggregated: boolean;
  provider: ProviderId;
  status: DataStatus;
  latencyMs: number;
  error?: string;
}

export interface MarketDataAdapter {
  readonly id: ProviderId;
  readonly name: string;
  readonly isDelayedByDefault: boolean;
  supportsInstrument(instrument: InstrumentDefinition): boolean;
  fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit?: number
  ): Promise<HistoricalFetchResult>;
  fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null>;
}
