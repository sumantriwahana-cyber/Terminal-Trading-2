import type {
  AssetClass,
  DataStatus,
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  ProviderId,
} from '../../types/market';

export function roundToPrecision(value: number, precision: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, precision);
  return Math.round(value * factor) / factor;
}

export function normalizeTimestampMs(rawTs: number): number {
  if (!Number.isFinite(rawTs) || rawTs <= 0) return 0;
  // Convert seconds (< 1e12) to milliseconds
  return rawTs < 1_000_000_000_000 ? Math.floor(rawTs * 1000) : Math.floor(rawTs);
}

export interface RawOhlcvInput {
  timestamp: number;
  open: number | string;
  high: number | string;
  low: number | string;
  close: number | string;
  volume?: number | string;
  bid?: number | string;
  ask?: number | string;
  isClosed?: boolean;
}

export const MarketDataNormalizer = {
  normalizeCandle(
    raw: RawOhlcvInput,
    instrument: InstrumentDefinition,
    dataSource: ProviderId,
    dataStatus: DataStatus
  ): NormalizedCandle | null {
    const ts = normalizeTimestampMs(raw.timestamp);
    const open = Number(raw.open);
    const highRaw = Number(raw.high);
    const lowRaw = Number(raw.low);
    const close = Number(raw.close);
    const volume = Number(raw.volume ?? 0);

    if (
      ts <= 0 ||
      !Number.isFinite(open) ||
      !Number.isFinite(highRaw) ||
      !Number.isFinite(lowRaw) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      close <= 0
    ) {
      return null;
    }

    const p = instrument.precision;
    const high = Math.max(highRaw, open, close);
    const low = Math.min(lowRaw, open, close);
    const bid = raw.bid !== undefined && Number.isFinite(Number(raw.bid)) ? roundToPrecision(Number(raw.bid), p) : undefined;
    const ask = raw.ask !== undefined && Number.isFinite(Number(raw.ask)) ? roundToPrecision(Number(raw.ask), p) : undefined;

    return {
      symbol: instrument.symbol,
      assetClass: instrument.assetClass,
      exchange: instrument.exchange,
      timestamp: ts,
      open: roundToPrecision(open, p),
      high: roundToPrecision(high, p),
      low: roundToPrecision(low, p),
      close: roundToPrecision(close, p),
      volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
      bid,
      ask,
      lastPrice: roundToPrecision(close, p),
      dataSource,
      dataStatus,
      isClosed: raw.isClosed,
    };
  },

  normalizeCandlesBatch(
    rawList: RawOhlcvInput[],
    instrument: InstrumentDefinition,
    dataSource: ProviderId,
    dataStatus: DataStatus
  ): NormalizedCandle[] {
    const byTs = new Map<number, NormalizedCandle>();
    for (const raw of rawList) {
      const normalized = this.normalizeCandle(raw, instrument, dataSource, dataStatus);
      if (normalized) {
        byTs.set(normalized.timestamp, normalized);
      }
    }
    return Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
  },

  normalizeTick(
    input: {
      timestamp: number;
      lastPrice: number | string;
      bid?: number | string;
      ask?: number | string;
      volume?: number | string;
      change24hPct?: number | string;
      high24h?: number | string;
      low24h?: number | string;
    },
    instrument: InstrumentDefinition,
    dataSource: ProviderId,
    dataStatus: DataStatus
  ): NormalizedTick | null {
    const ts = normalizeTimestampMs(input.timestamp);
    const lastPrice = Number(input.lastPrice);
    if (ts <= 0 || !Number.isFinite(lastPrice) || lastPrice <= 0) {
      return null;
    }
    const p = instrument.precision;
    const bidNum = input.bid !== undefined ? Number(input.bid) : NaN;
    const askNum = input.ask !== undefined ? Number(input.ask) : NaN;
    const chgNum = input.change24hPct !== undefined ? Number(input.change24hPct) : NaN;
    const volNum = input.volume !== undefined ? Number(input.volume) : NaN;
    const highNum = input.high24h !== undefined ? Number(input.high24h) : NaN;
    const lowNum = input.low24h !== undefined ? Number(input.low24h) : NaN;

    return {
      symbol: instrument.symbol,
      assetClass: instrument.assetClass as AssetClass,
      exchange: instrument.exchange,
      timestamp: ts,
      lastPrice: roundToPrecision(lastPrice, p),
      bid: Number.isFinite(bidNum) && bidNum > 0 ? roundToPrecision(bidNum, p) : undefined,
      ask: Number.isFinite(askNum) && askNum > 0 ? roundToPrecision(askNum, p) : undefined,
      volume: Number.isFinite(volNum) && volNum >= 0 ? volNum : undefined,
      change24hPct: Number.isFinite(chgNum) ? Number(chgNum.toFixed(2)) : undefined,
      high24h: Number.isFinite(highNum) ? roundToPrecision(highNum, p) : undefined,
      low24h: Number.isFinite(lowNum) ? roundToPrecision(lowNum, p) : undefined,
      dataSource,
      dataStatus,
    };
  },

  isStale(lastUpdateMs: number | null, maxAgeMs: number, nowMs = Date.now()): boolean {
    if (!lastUpdateMs) return true;
    return nowMs - lastUpdateMs > maxAgeMs;
  },
};
