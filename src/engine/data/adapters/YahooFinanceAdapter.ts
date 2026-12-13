import type {
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  Timeframe,
} from '../../../types/market';
import { CandleBuilder } from '../CandleBuilder';
import { MarketDataNormalizer } from '../MarketDataNormalizer';
import type { HistoricalFetchResult, MarketDataAdapter } from './MarketDataAdapter';

const YAHOO_TF_MAP: Partial<Record<Timeframe, { interval: string; range: string }>> = {
  M1: { interval: '1m', range: '5d' },
  M2: { interval: '2m', range: '5d' },
  M5: { interval: '5m', range: '1mo' },
  M15: { interval: '15m', range: '1mo' },
  M30: { interval: '30m', range: '1mo' },
  H1: { interval: '60m', range: '3mo' },
  D1: { interval: '1d', range: '2y' },
};

const YAHOO_AGG_SOURCE: Partial<Record<Timeframe, Timeframe>> = {
  M3: 'M1',
  M10: 'M5',
  H2: 'H1',
  H4: 'H1',
  H6: 'H1',
  H8: 'H1',
  H12: 'H1',
};

export class YahooFinanceAdapter implements MarketDataAdapter {
  readonly id = 'yahoo' as const;
  readonly name = 'Yahoo Finance (Delayed Reference)';
  readonly isDelayedByDefault = true;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return Boolean(instrument.providerMappings.yahoo);
  }

  private getMappedSymbol(instrument: InstrumentDefinition): string {
    return instrument.providerMappings.yahoo ?? instrument.symbol;
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 300
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = this.getMappedSymbol(instrument);
    const native = YAHOO_TF_MAP[timeframe];
    const sourceTf = native ? timeframe : YAHOO_AGG_SOURCE[timeframe] ?? 'H1';
    const params = YAHOO_TF_MAP[sourceTf] ?? { interval: '60m', range: '3mo' };

    const res = await fetch(
      `/api/market/yahoo/chart?symbol=${encodeURIComponent(mapped)}&interval=${encodeURIComponent(params.interval)}&range=${encodeURIComponent(params.range)}`,
      { signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) {
      throw new Error(`Yahoo Finance HTTP ${res.status}`);
    }

    const json = await res.json();
    const result = json?.chart?.result?.[0];
    if (!result || !Array.isArray(result.timestamp)) {
      throw new Error(json?.chart?.error?.description || 'No Yahoo Finance chart data');
    }

    const timestamps: number[] = result.timestamp;
    const quote = result.indicators?.quote?.[0] ?? {};
    const opens: Array<number | null> = quote.open ?? [];
    const highs: Array<number | null> = quote.high ?? [];
    const lows: Array<number | null> = quote.low ?? [];
    const closes: Array<number | null> = quote.close ?? [];
    const volumes: Array<number | null> = quote.volume ?? [];

    const rawRows = timestamps
      .map((ts, idx) => ({
        timestamp: ts * 1000,
        open: opens[idx] ?? 0,
        high: highs[idx] ?? 0,
        low: lows[idx] ?? 0,
        close: closes[idx] ?? 0,
        volume: volumes[idx] ?? 0,
        isClosed: idx < timestamps.length - 1,
      }))
      .filter((r) => r.open > 0 && r.close > 0);

    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      rawRows,
      instrument,
      'yahoo',
      'DELAYED'
    );

    const aggregated: NormalizedCandle[] = native
      ? parsed
      : CandleBuilder.aggregateCandles(parsed, timeframe, sourceTf);

    return {
      candles: aggregated.slice(-limit),
      sourceTimeframe: sourceTf,
      aggregated: !native,
      provider: 'yahoo',
      status: 'DELAYED',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const mapped = this.getMappedSymbol(instrument);
    const res = await fetch(
      `/api/market/yahoo/chart?symbol=${encodeURIComponent(mapped)}&interval=1m&range=1d`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) {
      throw new Error(`Yahoo Finance quote HTTP ${res.status}`);
    }
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta || !Number.isFinite(Number(meta.regularMarketPrice))) {
      return null;
    }

    const price = Number(meta.regularMarketPrice);
    const prevClose = Number(meta.chartPreviousClose ?? meta.previousClose);
    const changePct =
      Number.isFinite(prevClose) && prevClose > 0
        ? ((price - prevClose) / prevClose) * 100
        : undefined;

    return MarketDataNormalizer.normalizeTick(
      {
        timestamp: (Number(meta.regularMarketTime) || Math.floor(Date.now() / 1000)) * 1000,
        lastPrice: price,
        volume: meta.regularMarketVolume,
        change24hPct: changePct,
        high24h: meta.regularMarketDayHigh,
        low24h: meta.regularMarketDayLow,
      },
      instrument,
      'yahoo',
      'DELAYED'
    );
  }
}
