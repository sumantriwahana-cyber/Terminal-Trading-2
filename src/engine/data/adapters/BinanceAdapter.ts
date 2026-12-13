import type {
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  Timeframe,
} from '../../../types/market';
import { CandleBuilder } from '../CandleBuilder';
import { MarketDataNormalizer } from '../MarketDataNormalizer';
import type { HistoricalFetchResult, MarketDataAdapter } from './MarketDataAdapter';

const BINANCE_TF_MAP: Partial<Record<Timeframe, string>> = {
  M1: '1m',
  M3: '3m',
  M5: '5m',
  M15: '15m',
  M30: '30m',
  H1: '1h',
  H2: '2h',
  H4: '4h',
  H6: '6h',
  H8: '8h',
  H12: '12h',
  D1: '1d',
};

// Timeframes requiring aggregation from Binance M1/M5
const BINANCE_AGG_SOURCE: Partial<Record<Timeframe, Timeframe>> = {
  M2: 'M1',
  M10: 'M5',
};

export function toBinanceInterval(tf: Timeframe): string | null {
  return BINANCE_TF_MAP[tf] ?? null;
}

export class BinanceAdapter implements MarketDataAdapter {
  readonly id = 'binance' as const;
  readonly name = 'Binance Spot Public';
  readonly isDelayedByDefault = false;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return instrument.assetClass === 'Crypto' && Boolean(instrument.providerMappings.binance || instrument.symbol.endsWith('USDT'));
  }

  private getMappedSymbol(instrument: InstrumentDefinition): string {
    return (instrument.providerMappings.binance ?? instrument.symbol).toUpperCase();
  }

  private async fetchWithFallback(directUrl: string, proxyUrl: string): Promise<Response> {
    try {
      const res = await fetch(directUrl, { signal: AbortSignal.timeout(6500) });
      if (res.ok) return res;
    } catch {
      // Fallback to Express backend proxy if direct browser request fails
    }
    return fetch(proxyUrl, { signal: AbortSignal.timeout(8000) });
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 300
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = this.getMappedSymbol(instrument);
    const nativeInterval = BINANCE_TF_MAP[timeframe];
    const aggSourceTf = BINANCE_AGG_SOURCE[timeframe];
    const sourceTf = nativeInterval ? timeframe : aggSourceTf ?? 'M1';
    const interval = BINANCE_TF_MAP[sourceTf] ?? '1m';
    const fetchLimit = nativeInterval ? limit : Math.min(1000, limit * 2);

    const directUrl = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(mapped)}&interval=${interval}&limit=${fetchLimit}`;
    const proxyUrl = `/api/market/binance/klines?symbol=${encodeURIComponent(mapped)}&interval=${interval}&limit=${fetchLimit}`;

    const res = await this.fetchWithFallback(directUrl, proxyUrl);
    if (!res.ok) {
      throw new Error(`Binance klines HTTP ${res.status}`);
    }
    const rawRows: unknown = await res.json();
    if (!Array.isArray(rawRows)) {
      throw new Error('Unexpected Binance klines payload');
    }

    const now = Date.now();
    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      rawRows.map((row: unknown[]) => ({
        timestamp: Number(row[0]),
        open: row[1] as string | number,
        high: row[2] as string | number,
        low: row[3] as string | number,
        close: row[4] as string | number,
        volume: row[5] as string | number,
        isClosed: Number(row[6]) < now,
      })),
      instrument,
      'binance',
      'LIVE'
    );

    const candles: NormalizedCandle[] = nativeInterval
      ? parsed
      : CandleBuilder.aggregateCandles(parsed, timeframe, sourceTf);

    return {
      candles,
      sourceTimeframe: sourceTf,
      aggregated: !nativeInterval,
      provider: 'binance',
      status: 'LIVE',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const mapped = this.getMappedSymbol(instrument);
    const [tickerRes, bookRes] = await Promise.all([
      this.fetchWithFallback(
        `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(mapped)}`,
        `/api/market/binance/ticker24hr?symbol=${encodeURIComponent(mapped)}`
      ),
      this.fetchWithFallback(
        `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(mapped)}`,
        `/api/market/binance/bookTicker?symbol=${encodeURIComponent(mapped)}`
      ).catch(() => null),
    ]);

    if (!tickerRes.ok) {
      throw new Error(`Binance ticker HTTP ${tickerRes.status}`);
    }
    const ticker = await tickerRes.json();
    const book = bookRes && bookRes.ok ? await bookRes.json() : null;

    return MarketDataNormalizer.normalizeTick(
      {
        timestamp: Number(ticker.closeTime) || Date.now(),
        lastPrice: ticker.lastPrice,
        bid: book?.bidPrice ?? ticker.bidPrice,
        ask: book?.askPrice ?? ticker.askPrice,
        volume: ticker.volume,
        change24hPct: ticker.priceChangePercent,
        high24h: ticker.highPrice,
        low24h: ticker.lowPrice,
      },
      instrument,
      'binance',
      'LIVE'
    );
  }
}
