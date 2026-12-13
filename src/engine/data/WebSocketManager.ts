import type { DataStatus, InstrumentDefinition, NormalizedTick, Timeframe } from '../../types/market';
import { MarketDataNormalizer } from './MarketDataNormalizer';
import { toBinanceInterval } from './adapters/BinanceAdapter';

type StreamListener = {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  instrument: InstrumentDefinition;
  onTick: (tick: NormalizedTick, klineOpenTime?: number, isKlineClosed?: boolean) => void;
  onStatus: (status: DataStatus, message?: string) => void;
};

interface StreamGroup {
  key: string;
  symbol: string;
  wsInterval: string;
  listeners: Map<string, StreamListener>;
  ws: WebSocket | null;
  bookWs: WebSocket | null;
  reconnectAttempt: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  staleTimer: ReturnType<typeof setInterval> | null;
  lastMessageAt: number;
  latestBid?: number;
  latestAsk?: number;
  closedIntentionally: boolean;
}

export class WebSocketManager {
  private groups = new Map<string, StreamGroup>();
  private wsBaseUrl = 'wss://data-stream.binance.vision:443/ws';

  setBaseUrl(url: string) {
    if (url && url.startsWith('wss://')) {
      this.wsBaseUrl = url.replace(/\/$/, '');
    }
  }

  subscribeBinance(listener: StreamListener): () => void {
    const mapped = (listener.instrument.providerMappings.binance ?? listener.symbol).toLowerCase();
    const wsInterval = toBinanceInterval(listener.timeframe) ?? '1m';
    const key = `binance:${mapped}:${wsInterval}`;

    let group = this.groups.get(key);
    if (!group) {
      group = {
        key,
        symbol: mapped,
        wsInterval,
        listeners: new Map(),
        ws: null,
        bookWs: null,
        reconnectAttempt: 0,
        reconnectTimer: null,
        staleTimer: null,
        lastMessageAt: 0,
        closedIntentionally: false,
      };
      this.groups.set(key, group);
      group.listeners.set(listener.id, listener);
      this.connectGroup(group);
    } else {
      group.listeners.set(listener.id, listener);
      if (group.ws && group.ws.readyState === WebSocket.OPEN) {
        listener.onStatus('LIVE');
      } else {
        listener.onStatus('CONNECTING');
      }
    }

    return () => {
      const g = this.groups.get(key);
      if (!g) return;
      g.listeners.delete(listener.id);
      if (g.listeners.size === 0) {
        this.teardownGroup(key);
      }
    };
  }

  private connectGroup(group: StreamGroup) {
    if (typeof WebSocket === 'undefined') {
      this.notifyStatus(group, 'ERROR', 'WebSocket unavailable in environment');
      return;
    }

    group.closedIntentionally = false;
    this.notifyStatus(group, 'CONNECTING');

    const klineUrl = `${this.wsBaseUrl}/${group.symbol}@kline_${group.wsInterval}`;
    const bookUrl = `${this.wsBaseUrl}/${group.symbol}@bookTicker`;

    try {
      const ws = new WebSocket(klineUrl);
      group.ws = ws;

      ws.onopen = () => {
        group.reconnectAttempt = 0;
        group.lastMessageAt = Date.now();
        this.notifyStatus(group, 'LIVE');
      };

      ws.onmessage = (event) => {
        group.lastMessageAt = Date.now();
        try {
          const payload = JSON.parse(event.data);
          const k = payload?.k;
          if (!k) return;
          for (const listener of group.listeners.values()) {
            const tick = MarketDataNormalizer.normalizeTick(
              {
                timestamp: Number(payload.E) || Date.now(),
                lastPrice: k.c,
                bid: group.latestBid,
                ask: group.latestAsk,
                volume: Number(k.v) * 0.01,
              },
              listener.instrument,
              'binance',
              'LIVE'
            );
            if (tick) {
              // Pass exact candle OHLC via custom tick enrichment
              listener.onTick(
                {
                  ...tick,
                  lastPrice: Number(k.c),
                },
                Number(k.t),
                Boolean(k.x)
              );
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        this.notifyStatus(group, 'ERROR', 'WebSocket stream error');
      };

      ws.onclose = () => {
        group.ws = null;
        if (!group.closedIntentionally && group.listeners.size > 0) {
          this.scheduleReconnect(group);
        }
      };

      // Secondary bookTicker stream for true Bid/Ask spread
      const bookWs = new WebSocket(bookUrl);
      group.bookWs = bookWs;
      bookWs.onmessage = (event) => {
        try {
          const d = JSON.parse(event.data);
          const b = Number(d.b);
          const a = Number(d.a);
          if (Number.isFinite(b) && b > 0) group.latestBid = b;
          if (Number.isFinite(a) && a > 0) group.latestAsk = a;
        } catch {
          // Ignore malformed bookTicker
        }
      };

      // Stale detection monitor every 5s
      if (group.staleTimer) clearInterval(group.staleTimer);
      group.staleTimer = setInterval(() => {
        if (group.lastMessageAt > 0 && Date.now() - group.lastMessageAt > 15000) {
          this.notifyStatus(group, 'STALE', 'No ticks received for > 15s');
        }
      }, 5000);
    } catch (err) {
      this.notifyStatus(group, 'ERROR', err instanceof Error ? err.message : 'WebSocket open failed');
      this.scheduleReconnect(group);
    }
  }

  private scheduleReconnect(group: StreamGroup) {
    if (group.reconnectTimer) clearTimeout(group.reconnectTimer);
    group.reconnectAttempt += 1;
    const delayMs = Math.min(30000, 1000 * Math.pow(2, group.reconnectAttempt - 1));
    this.notifyStatus(group, 'DISCONNECTED', `Reconnecting in ${(delayMs / 1000).toFixed(0)}s`);

    group.reconnectTimer = setTimeout(() => {
      if (group.listeners.size > 0 && !group.closedIntentionally) {
        this.connectGroup(group);
      }
    }, delayMs);
  }

  private notifyStatus(group: StreamGroup, status: DataStatus, message?: string) {
    for (const listener of group.listeners.values()) {
      listener.onStatus(status, message);
    }
  }

  private teardownGroup(key: string) {
    const group = this.groups.get(key);
    if (!group) return;
    group.closedIntentionally = true;
    if (group.reconnectTimer) clearTimeout(group.reconnectTimer);
    if (group.staleTimer) clearInterval(group.staleTimer);
    try {
      group.ws?.close();
    } catch {}
    try {
      group.bookWs?.close();
    } catch {}
    this.groups.delete(key);
  }

  disconnectAll() {
    for (const key of Array.from(this.groups.keys())) {
      this.teardownGroup(key);
    }
  }
}

export const webSocketManager = new WebSocketManager();
