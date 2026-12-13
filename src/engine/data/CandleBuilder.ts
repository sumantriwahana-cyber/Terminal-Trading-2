import { TIMEFRAME_SECONDS } from '../../config/instruments';
import type {
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  Timeframe,
} from '../../types/market';
import { roundToPrecision } from './MarketDataNormalizer';

export function getBucketStartMs(timestampMs: number, timeframe: Timeframe): number {
  const stepMs = TIMEFRAME_SECONDS[timeframe] * 1000;
  return Math.floor(timestampMs / stepMs) * stepMs;
}

export function getCandleCountdown(
  timeframe: Timeframe,
  nowMs = Date.now()
): { remainingMs: number; formatted: string; progressPct: number } {
  const stepMs = TIMEFRAME_SECONDS[timeframe] * 1000;
  const bucketStart = Math.floor(nowMs / stepMs) * stepMs;
  const bucketEnd = bucketStart + stepMs;
  const remainingMs = Math.max(0, bucketEnd - nowMs);
  const elapsedMs = nowMs - bucketStart;
  const progressPct = Math.min(100, Math.max(0, (elapsedMs / stepMs) * 100));

  const totalSec = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const formatted =
    hours > 0
      ? `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return { remainingMs, formatted, progressPct };
}

export const CandleBuilder = {
  /**
   * Deterministically aggregates lower-timeframe candles into a higher timeframe.
   * Never fabricates or interpolates missing candles.
   */
  aggregateCandles(
    sourceCandles: NormalizedCandle[],
    targetTimeframe: Timeframe,
    sourceTimeframe?: Timeframe
  ): NormalizedCandle[] {
    if (sourceCandles.length === 0) return [];
    if (sourceTimeframe && TIMEFRAME_SECONDS[sourceTimeframe] > TIMEFRAME_SECONDS[targetTimeframe]) {
      return [];
    }
    if (sourceTimeframe === targetTimeframe) {
      return sourceCandles;
    }

    const sorted = [...sourceCandles].sort((a, b) => a.timestamp - b.timestamp);
    const buckets = new Map<number, NormalizedCandle>();

    for (const c of sorted) {
      const bucketTs = getBucketStartMs(c.timestamp, targetTimeframe);
      const existing = buckets.get(bucketTs);
      if (!existing) {
        buckets.set(bucketTs, {
          ...c,
          timestamp: bucketTs,
          isClosed: c.isClosed,
        });
      } else {
        existing.high = Math.max(existing.high, c.high);
        existing.low = Math.min(existing.low, c.low);
        existing.close = c.close;
        existing.lastPrice = c.lastPrice;
        existing.volume = existing.volume + c.volume;
        existing.bid = c.bid ?? existing.bid;
        existing.ask = c.ask ?? existing.ask;
        existing.dataStatus = c.dataStatus;
        existing.isClosed = c.isClosed;
      }
    }

    return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
  },

  /**
   * Incrementally applies a real-time tick onto the active candle series.
   * Rejects out-of-order ticks older than the active bar.
   */
  applyTick(
    candles: NormalizedCandle[],
    tick: NormalizedTick,
    timeframe: Timeframe,
    instrument: InstrumentDefinition
  ): { updatedCandle: NormalizedCandle; isNewBar: boolean; closedCandle: NormalizedCandle | null } | null {
    const bucketTs = getBucketStartMs(tick.timestamp, timeframe);
    const last = candles[candles.length - 1];
    const p = instrument.precision;
    const price = roundToPrecision(tick.lastPrice, p);

    if (!last) {
      const first: NormalizedCandle = {
        symbol: instrument.symbol,
        assetClass: instrument.assetClass,
        exchange: instrument.exchange,
        timestamp: bucketTs,
        open: price,
        high: price,
        low: price,
        close: price,
        volume: tick.volume ?? 0,
        bid: tick.bid,
        ask: tick.ask,
        lastPrice: price,
        dataSource: tick.dataSource,
        dataStatus: tick.dataStatus,
        isClosed: false,
      };
      return { updatedCandle: first, isNewBar: true, closedCandle: null };
    }

    // Ignore out-of-order stale ticks from previous closed bars
    if (bucketTs < last.timestamp) {
      return null;
    }

    if (bucketTs === last.timestamp) {
      const updated: NormalizedCandle = {
        ...last,
        high: roundToPrecision(Math.max(last.high, price), p),
        low: roundToPrecision(Math.min(last.low, price), p),
        close: price,
        lastPrice: price,
        volume: tick.volume !== undefined ? last.volume + tick.volume : last.volume,
        bid: tick.bid ?? last.bid,
        ask: tick.ask ?? last.ask,
        dataSource: tick.dataSource,
        dataStatus: tick.dataStatus,
        isClosed: false,
      };
      return { updatedCandle: updated, isNewBar: false, closedCandle: null };
    }

    // New bar started -> lock previous candle
    const closedCandle: NormalizedCandle = {
      ...last,
      isClosed: true,
    };

    const newBar: NormalizedCandle = {
      symbol: instrument.symbol,
      assetClass: instrument.assetClass,
      exchange: instrument.exchange,
      timestamp: bucketTs,
      open: price,
      high: price,
      low: price,
      close: price,
      volume: tick.volume ?? 0,
      bid: tick.bid,
      ask: tick.ask,
      lastPrice: price,
      dataSource: tick.dataSource,
      dataStatus: tick.dataStatus,
      isClosed: false,
    };

    return { updatedCandle: newBar, isNewBar: true, closedCandle };
  },
};
