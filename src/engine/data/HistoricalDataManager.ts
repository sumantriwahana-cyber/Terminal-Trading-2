import type { NormalizedCandle, Timeframe } from '../../types/market';
import { persistenceManager } from '../persistence/PersistenceManager';

interface MemoryCacheEntry {
  candles: NormalizedCandle[];
  fetchedAt: number;
}

class HistoricalDataManager {
  private memoryCache = new Map<string, MemoryCacheEntry>();
  private inFlight = new Map<string, Promise<NormalizedCandle[]>>();

  private getKey(symbol: string, timeframe: Timeframe): string {
    return `${symbol}:${timeframe}`;
  }

  getCached(symbol: string, timeframe: Timeframe): NormalizedCandle[] | null {
    const entry = this.memoryCache.get(this.getKey(symbol, timeframe));
    return entry ? entry.candles : null;
  }

  isFresh(symbol: string, timeframe: Timeframe, maxAgeMs = 30_000): boolean {
    const entry = this.memoryCache.get(this.getKey(symbol, timeframe));
    if (!entry) return false;
    return Date.now() - entry.fetchedAt < maxAgeMs;
  }

  setCached(symbol: string, timeframe: Timeframe, candles: NormalizedCandle[]): void {
    const key = this.getKey(symbol, timeframe);
    this.memoryCache.set(key, {
      candles,
      fetchedAt: Date.now(),
    });
    void persistenceManager.saveCandles(symbol, timeframe, candles);
  }

  async loadOfflineFallback(symbol: string, timeframe: Timeframe): Promise<NormalizedCandle[] | null> {
    const mem = this.getCached(symbol, timeframe);
    if (mem && mem.length > 0) return mem;
    const stored = await persistenceManager.loadCandles(symbol, timeframe);
    if (stored && stored.candles.length > 0) {
      // Mark offline cached candles explicitly as STALE
      const staleCandles = stored.candles.map((c) => ({
        ...c,
        dataStatus: 'STALE' as const,
      }));
      return staleCandles;
    }
    return null;
  }

  async deduplicateFetch(
    symbol: string,
    timeframe: Timeframe,
    fetcher: () => Promise<NormalizedCandle[]>
  ): Promise<NormalizedCandle[]> {
    const key = this.getKey(symbol, timeframe);
    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const promise = fetcher().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, promise);
    return promise;
  }
}

export const historicalDataManager = new HistoricalDataManager();
