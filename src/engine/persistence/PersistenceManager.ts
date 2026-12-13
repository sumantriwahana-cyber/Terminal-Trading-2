import { openDB, type IDBPDatabase } from 'idb';
import type { NormalizedCandle, Timeframe } from '../../types/market';

const DB_NAME = 'quantum_terminal_db';
const DB_VERSION = 1;

interface CandleCacheEntry {
  key: string; // `${symbol}:${timeframe}`
  candles: NormalizedCandle[];
  updatedAt: number;
}

class PersistenceManager {
  private dbPromise: Promise<IDBPDatabase> | null = null;

  private getDB(): Promise<IDBPDatabase> | null {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return null;
    }
    if (!this.dbPromise) {
      this.dbPromise = openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('candles')) {
            db.createObjectStore('candles', { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains('kv')) {
            db.createObjectStore('kv');
          }
        },
      });
    }
    return this.dbPromise;
  }

  async saveCandles(symbol: string, timeframe: Timeframe, candles: NormalizedCandle[]): Promise<void> {
    try {
      const db = await this.getDB();
      if (!db) return;
      const entry: CandleCacheEntry = {
        key: `${symbol}:${timeframe}`,
        candles: candles.slice(-500),
        updatedAt: Date.now(),
      };
      await db.put('candles', entry);
    } catch {
      // Ignore IndexedDB quota/unavailable errors safely
    }
  }

  async loadCandles(symbol: string, timeframe: Timeframe): Promise<CandleCacheEntry | null> {
    try {
      const db = await this.getDB();
      if (!db) return null;
      return (await db.get('candles', `${symbol}:${timeframe}`)) ?? null;
    } catch {
      return null;
    }
  }

  async saveKV<T>(key: string, value: T): Promise<void> {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`qt_${key}`, JSON.stringify(value));
      }
      const db = await this.getDB();
      if (db) {
        await db.put('kv', value, key);
      }
    } catch {
      // Ignore storage errors safely
    }
  }

  async loadKV<T>(key: string): Promise<T | null> {
    try {
      const db = await this.getDB();
      if (db) {
        const val = await db.get('kv', key);
        if (val !== undefined) return val as T;
      }
    } catch {
      // Fallback to localStorage
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(`qt_${key}`);
        if (raw) return JSON.parse(raw) as T;
      }
    } catch {
      // Ignore malformed JSON
    }
    return null;
  }

  loadSyncLocal<T>(key: string, fallback: T): T {
    try {
      if (typeof localStorage === 'undefined') return fallback;
      const raw = localStorage.getItem(`qt_${key}`);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  saveSyncLocal<T>(key: string, value: T): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(`qt_${key}`, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  }
}

export const persistenceManager = new PersistenceManager();
