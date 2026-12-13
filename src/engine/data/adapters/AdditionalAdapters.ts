import type {
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  Timeframe,
} from '../../../types/market';
import { CandleBuilder } from '../CandleBuilder';
import { MarketDataNormalizer } from '../MarketDataNormalizer';
import type { HistoricalFetchResult, MarketDataAdapter } from './MarketDataAdapter';

const TWELVE_DATA_TF_MAP: Partial<Record<Timeframe, string>> = {
  M1: '1min',
  M5: '5min',
  M15: '15min',
  M30: '30min',
  H1: '1h',
  H2: '2h',
  H4: '4h',
  H8: '8h',
  D1: '1day',
};

export class TwelveDataAdapter implements MarketDataAdapter {
  readonly id = 'twelvedata' as const;
  readonly name = 'Twelve Data';
  readonly isDelayedByDefault = false;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return Boolean(instrument.providerMappings.twelvedata);
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 250
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = instrument.providerMappings.twelvedata;
    if (!mapped) throw new Error('Symbol not mapped for Twelve Data');
    const native = TWELVE_DATA_TF_MAP[timeframe];
    const sourceTf: Timeframe = native ? timeframe : 'M5';
    const interval = native ?? '5min';

    const res = await fetch(
      `/api/market/twelvedata/time_series?symbol=${encodeURIComponent(mapped)}&interval=${encodeURIComponent(interval)}&outputsize=${limit}`,
      { signal: AbortSignal.timeout(9000) }
    );
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `Twelve Data HTTP ${res.status}`);
    }
    if (!Array.isArray(json.values)) {
      throw new Error('No values returned by Twelve Data');
    }

    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      json.values.map((v: Record<string, string>) => ({
        timestamp: Date.parse(v.datetime.replace(' ', 'T') + 'Z'),
        open: v.open,
        high: v.high,
        low: v.low,
        close: v.close,
        volume: v.volume ?? 0,
        isClosed: true,
      })),
      instrument,
      'twelvedata',
      'LIVE'
    );

    const candles = native ? parsed : CandleBuilder.aggregateCandles(parsed, timeframe, sourceTf);
    return {
      candles,
      sourceTimeframe: sourceTf,
      aggregated: !native,
      provider: 'twelvedata',
      status: 'LIVE',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const res = await this.fetchHistoricalCandles(instrument, 'M1', 2);
    const last = res.candles[res.candles.length - 1];
    if (!last) return null;
    return MarketDataNormalizer.normalizeTick(
      { timestamp: last.timestamp, lastPrice: last.close, volume: last.volume },
      instrument,
      'twelvedata',
      'LIVE'
    );
  }
}

export class AlphaVantageAdapter implements MarketDataAdapter {
  readonly id = 'alphavantage' as const;
  readonly name = 'Alpha Vantage';
  readonly isDelayedByDefault = true;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return Boolean(instrument.providerMappings.alphavantage);
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 200
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = instrument.providerMappings.alphavantage;
    if (!mapped) throw new Error('Symbol not mapped for Alpha Vantage');

    const isFxOrMetal = instrument.assetClass === 'Forex' || instrument.assetClass === 'Metals';
    const [from, to] = mapped.includes('/') ? mapped.split('/') : [mapped, 'USD'];
    const fn = isFxOrMetal ? 'FX_INTRADAY' : 'TIME_SERIES_INTRADAY';
    const interval = timeframe === 'M1' ? '1min' : timeframe === 'M5' ? '5min' : timeframe === 'M15' ? '15min' : '60min';

    const url = isFxOrMetal
      ? `/api/market/alphavantage/query?fn=${fn}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&interval=${interval}`
      : `/api/market/alphavantage/query?fn=${fn}&symbol=${encodeURIComponent(mapped)}&interval=${interval}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(9500) });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `Alpha Vantage HTTP ${res.status}`);
    }

    const seriesKey = Object.keys(json).find((k) => k.startsWith('Time Series'));
    if (!seriesKey || typeof json[seriesKey] !== 'object') {
      throw new Error('No Alpha Vantage time series data');
    }

    const entries = Object.entries(json[seriesKey] as Record<string, Record<string, string>>);
    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      entries.map(([dt, bar]) => ({
        timestamp: Date.parse(dt.replace(' ', 'T') + 'Z'),
        open: bar['1. open'],
        high: bar['2. high'],
        low: bar['3. low'],
        close: bar['4. close'],
        volume: bar['5. volume'] ?? 0,
        isClosed: true,
      })),
      instrument,
      'alphavantage',
      'DELAYED'
    );

    const candles = CandleBuilder.aggregateCandles(parsed, timeframe);
    return {
      candles: candles.slice(-limit),
      sourceTimeframe: timeframe,
      aggregated: false,
      provider: 'alphavantage',
      status: 'DELAYED',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const res = await this.fetchHistoricalCandles(instrument, 'M5', 2);
    const last = res.candles[res.candles.length - 1];
    if (!last) return null;
    return MarketDataNormalizer.normalizeTick(
      { timestamp: last.timestamp, lastPrice: last.close },
      instrument,
      'alphavantage',
      'DELAYED'
    );
  }
}

export class FinnhubAdapter implements MarketDataAdapter {
  readonly id = 'finnhub' as const;
  readonly name = 'Finnhub';
  readonly isDelayedByDefault = false;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return Boolean(instrument.providerMappings.finnhub);
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 250
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = instrument.providerMappings.finnhub;
    if (!mapped) throw new Error('Symbol not mapped for Finnhub');

    const resMap: Partial<Record<Timeframe, string>> = {
      M1: '1',
      M5: '5',
      M15: '15',
      M30: '30',
      H1: '60',
      D1: 'D',
    };
    const resolution = resMap[timeframe] ?? '60';
    const to = Math.floor(Date.now() / 1000);
    const from = to - 86400 * (resolution === 'D' ? 365 : 14);

    const res = await fetch(
      `/api/market/finnhub/candle?symbol=${encodeURIComponent(mapped)}&resolution=${resolution}&from=${from}&to=${to}`,
      { signal: AbortSignal.timeout(9000) }
    );
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `Finnhub HTTP ${res.status}`);
    }
    if (json.s !== 'ok' || !Array.isArray(json.t)) {
      throw new Error('Finnhub returned no candle data');
    }

    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      (json.t as number[]).map((ts, i) => ({
        timestamp: ts * 1000,
        open: json.o[i],
        high: json.h[i],
        low: json.l[i],
        close: json.c[i],
        volume: json.v?.[i] ?? 0,
        isClosed: true,
      })),
      instrument,
      'finnhub',
      'LIVE'
    );

    const candles = resMap[timeframe] ? parsed : CandleBuilder.aggregateCandles(parsed, timeframe, 'H1');
    return {
      candles: candles.slice(-limit),
      sourceTimeframe: resMap[timeframe] ? timeframe : 'H1',
      aggregated: !resMap[timeframe],
      provider: 'finnhub',
      status: 'LIVE',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const res = await this.fetchHistoricalCandles(instrument, 'M5', 2);
    const last = res.candles[res.candles.length - 1];
    if (!last) return null;
    return MarketDataNormalizer.normalizeTick(
      { timestamp: last.timestamp, lastPrice: last.close, volume: last.volume },
      instrument,
      'finnhub',
      'LIVE'
    );
  }
}

export class FmpAdapter implements MarketDataAdapter {
  readonly id = 'fmp' as const;
  readonly name = 'Financial Modeling Prep';
  readonly isDelayedByDefault = true;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return Boolean(instrument.providerMappings.fmp);
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 250
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = instrument.providerMappings.fmp;
    if (!mapped) throw new Error('Symbol not mapped for FMP');

    const intervalMap: Partial<Record<Timeframe, string>> = {
      M1: '1min',
      M5: '5min',
      M15: '15min',
      M30: '30min',
      H1: '1hour',
      H4: '4hour',
    };
    const interval = intervalMap[timeframe] ?? '1hour';
    const res = await fetch(
      `/api/market/fmp/historical?symbol=${encodeURIComponent(mapped)}&interval=${interval}`,
      { signal: AbortSignal.timeout(9000) }
    );
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `FMP HTTP ${res.status}`);
    }
    if (!Array.isArray(json)) {
      throw new Error('Unexpected FMP payload');
    }

    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      json.map((bar: Record<string, string | number>) => ({
        timestamp: Date.parse(String(bar.date).replace(' ', 'T') + 'Z'),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume ?? 0,
        isClosed: true,
      })),
      instrument,
      'fmp',
      'DELAYED'
    );

    const candles = intervalMap[timeframe] ? parsed : CandleBuilder.aggregateCandles(parsed, timeframe, 'H1');
    return {
      candles: candles.slice(-limit),
      sourceTimeframe: intervalMap[timeframe] ? timeframe : 'H1',
      aggregated: !intervalMap[timeframe],
      provider: 'fmp',
      status: 'DELAYED',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const res = await this.fetchHistoricalCandles(instrument, 'M5', 2);
    const last = res.candles[res.candles.length - 1];
    if (!last) return null;
    return MarketDataNormalizer.normalizeTick(
      { timestamp: last.timestamp, lastPrice: last.close },
      instrument,
      'fmp',
      'DELAYED'
    );
  }
}

export class StooqAdapter implements MarketDataAdapter {
  readonly id = 'stooq' as const;
  readonly name = 'Stooq Historical CSV';
  readonly isDelayedByDefault = true;

  supportsInstrument(instrument: InstrumentDefinition): boolean {
    return Boolean(instrument.providerMappings.stooq);
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 250
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const mapped = instrument.providerMappings.stooq;
    if (!mapped) throw new Error('Symbol not mapped for Stooq');

    if (timeframe !== 'D1') {
      throw new Error('Stooq supports Daily (D1) historical reference data only');
    }

    const res = await fetch(
      `/api/market/stooq/historical?symbol=${encodeURIComponent(mapped)}`,
      { signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) {
      throw new Error(`Stooq HTTP ${res.status}`);
    }
    const csv = await res.text();
    const lines = csv.trim().split('\n');
    if (lines.length < 2) {
      throw new Error('Stooq returned empty CSV');
    }

    const rawRows = lines.slice(1).map((line) => {
      const [date, open, high, low, close, volume] = line.split(',');
      return {
        timestamp: Date.parse(`${date}T00:00:00Z`),
        open,
        high,
        low,
        close,
        volume: volume ?? 0,
        isClosed: true,
      };
    });

    const parsed: NormalizedCandle[] = MarketDataNormalizer.normalizeCandlesBatch(
      rawRows,
      instrument,
      'stooq',
      'DELAYED'
    );

    return {
      candles: parsed.slice(-limit),
      sourceTimeframe: 'D1',
      aggregated: false,
      provider: 'stooq',
      status: 'DELAYED',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const res = await this.fetchHistoricalCandles(instrument, 'D1', 2);
    const last = res.candles[res.candles.length - 1];
    if (!last) return null;
    return MarketDataNormalizer.normalizeTick(
      { timestamp: last.timestamp, lastPrice: last.close, volume: last.volume },
      instrument,
      'stooq',
      'DELAYED'
    );
  }
}

export class CustomProviderAdapter implements MarketDataAdapter {
  readonly id = 'custom' as const;
  readonly name = 'Custom Provider';
  readonly isDelayedByDefault = false;

  supportsInstrument(): boolean {
    return true;
  }

  async fetchHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    limit = 250
  ): Promise<HistoricalFetchResult> {
    const started = performance.now();
    const res = await fetch(
      `/api/market/custom/fetch?symbol=${encodeURIComponent(instrument.symbol)}&interval=${encodeURIComponent(timeframe)}`,
      { signal: AbortSignal.timeout(9000) }
    );
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `Custom provider HTTP ${res.status}`);
    }
    const rows = Array.isArray(json) ? json : json.candles ?? json.values ?? [];
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('Custom provider returned no candles');
    }

    const parsed = MarketDataNormalizer.normalizeCandlesBatch(
      rows,
      instrument,
      'custom',
      'LIVE'
    );

    return {
      candles: parsed.slice(-limit),
      sourceTimeframe: timeframe,
      aggregated: false,
      provider: 'custom',
      status: 'LIVE',
      latencyMs: Math.round(performance.now() - started),
    };
  }

  async fetchLatestQuote(instrument: InstrumentDefinition): Promise<NormalizedTick | null> {
    const res = await this.fetchHistoricalCandles(instrument, 'M1', 2);
    const last = res.candles[res.candles.length - 1];
    if (!last) return null;
    return MarketDataNormalizer.normalizeTick(
      { timestamp: last.timestamp, lastPrice: last.close },
      instrument,
      'custom',
      'LIVE'
    );
  }
}
