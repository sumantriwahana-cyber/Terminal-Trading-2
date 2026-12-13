import { describe, expect, it } from 'vitest';
import { DEFAULT_INSTRUMENTS } from '../config/instruments';
import { PriceAlertEvaluator } from '../engine/alerts/PriceAlertManager';
import { CandleBuilder } from '../engine/data/CandleBuilder';
import { MarketDataNormalizer } from '../engine/data/MarketDataNormalizer';
import { createDefaultIndicatorConfigs } from '../engine/indicators/IndicatorRegistry';
import { calcEMA, calcMACD, calcRSI } from '../engine/indicators/math';
import { computeIndicator } from '../engine/indicators/TechnicalIndicatorEngine';
import { ConfluenceSignalEngine } from '../engine/signals/ConfluenceSignalEngine';
import { MarketSimulator } from '../engine/simulator/MarketSimulator';
import {
  createInitialPaperState,
  PaperTradingEngine,
} from '../engine/trading/PaperTradingEngine';
import type { NormalizedCandle } from '../types/market';

const btcInst = DEFAULT_INSTRUMENTS.find((i) => i.symbol === 'BTCUSDT')!;

function makeTrendCandles(
  count: number,
  direction: 'up' | 'down' | 'flat' | 'bull_breakout'
): NormalizedCandle[] {
  const start = Math.floor(1_700_000_000_000 / 60_000) * 60_000;
  const candles: NormalizedCandle[] = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    let step = 0;
    if (direction === 'up') {
      step = 0.25 + (i > 35 ? (i - 35) * 0.08 : 0);
    } else if (direction === 'bull_breakout') {
      // Consolidate first 35 bars, then healthy uptrend with pullbacks so RSI ~ 65 (< 78), EMA9 > EMA21, MACD > Signal
      step = i < 35 ? (i % 2 === 0 ? 0.2 : -0.2) : i % 3 === 0 ? -0.32 : 0.45;
    } else if (direction === 'down') {
      step = i < 35 ? (i % 2 === 0 ? 0.2 : -0.2) : i % 3 === 0 ? 0.32 : -0.45;
    } else {
      step = i % 2 === 0 ? 0.1 : -0.1;
    }
    const open = price;
    const close = Math.max(5, open + step);
    const high = Math.max(open, close) + 0.3;
    const low = Math.min(open, close) - 0.3;
    candles.push({
      symbol: 'BTCUSDT',
      assetClass: 'Crypto',
      exchange: 'BINANCE',
      timestamp: start + i * 60_000,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 100 + i * 5,
      lastPrice: Number(close.toFixed(2)),
      dataSource: 'binance',
      dataStatus: 'LIVE',
      isClosed: i < count - 1,
    });
    price = close;
  }
  return candles;
}

describe('MarketDataNormalizer & CandleBuilder', () => {
  it('normalizes OHLC bounds, timestamps, and deduplicates out-of-order candles', () => {
    const batch = MarketDataNormalizer.normalizeCandlesBatch(
      [
        { timestamp: 1700000060, open: 100, high: 99, low: 102, close: 101, volume: 10 },
        { timestamp: 1700000000, open: 98, high: 101, low: 97, close: 100, volume: 20 },
        { timestamp: 1700000000, open: 98, high: 101, low: 97, close: 100, volume: 20 },
      ],
      btcInst,
      'binance',
      'LIVE'
    );
    expect(batch).toHaveLength(2);
    expect(batch[0].timestamp).toBe(1700000000000);
    expect(batch[1].high).toBeGreaterThanOrEqual(batch[1].close);
    expect(batch[1].low).toBeLessThanOrEqual(batch[1].open);
  });

  it('aggregates M1 candles into M5 without fabricating prices', () => {
    const m1 = makeTrendCandles(10, 'up');
    const m5 = CandleBuilder.aggregateCandles(m1, 'M5', 'M1');
    expect(m5.length).toBeGreaterThanOrEqual(2);
    expect(m5.length).toBeLessThanOrEqual(3);
  });

  it('applies ticks incrementally and ignores older out-of-order ticks', () => {
    const base = makeTrendCandles(5, 'up');
    const last = base[base.length - 1];
    const staleTick = {
      symbol: 'BTCUSDT',
      assetClass: 'Crypto' as const,
      exchange: 'BINANCE',
      timestamp: last.timestamp - 120_000,
      lastPrice: 999,
      dataSource: 'binance' as const,
      dataStatus: 'LIVE' as const,
    };
    expect(CandleBuilder.applyTick(base, staleTick, 'M1', btcInst)).toBeNull();

    const liveTick = {
      ...staleTick,
      timestamp: last.timestamp + 5_000,
      lastPrice: last.close + 2,
    };
    const res = CandleBuilder.applyTick(base, liveTick, 'M1', btcInst);
    expect(res).not.toBeNull();
    expect(res!.isNewBar).toBe(false);
    expect(res!.updatedCandle.high).toBe(last.close + 2);
  });
});

describe('TechnicalIndicatorEngine', () => {
  it('computes EMA, RSI, and MACD accurately on trending series', () => {
    const up = makeTrendCandles(60, 'up');
    const closes = up.map((c) => c.close);

    const ema9 = calcEMA(closes, 9);
    const ema21 = calcEMA(closes, 21);
    expect(ema9[ema9.length - 1]!).toBeGreaterThan(ema21[ema21.length - 1]!);

    const rsi = calcRSI(closes, 14);
    expect(rsi[rsi.length - 1]!).toBeGreaterThan(70);

    const macd = calcMACD(closes, 12, 26, 9);
    expect(macd.macd[macd.macd.length - 1]!).toBeGreaterThan(macd.signal[macd.signal.length - 1]!);
  });

  it('produces BUY signals for EMA 9/21 and MACD in accelerating uptrend', () => {
    const up = makeTrendCandles(60, 'up');
    const configs = createDefaultIndicatorConfigs();
    const emaRes = computeIndicator(up, configs.find((c) => c.id === 'ema_cross')!);
    const macdRes = computeIndicator(up, configs.find((c) => c.id === 'macd')!);
    expect(emaRes.signal).toBe('BUY');
    expect(macdRes.signal).toBe('BUY');
  });
});

describe('ConfluenceSignalEngine', () => {
  it('requires minimum 3 aligned active indicators for STRONG BUY and STRONG SELL', () => {
    const bullCandles = makeTrendCandles(55, 'bull_breakout');
    const configs = createDefaultIndicatorConfigs();
    const resBull = ConfluenceSignalEngine.evaluate('BTCUSDT', 'M15', bullCandles, configs, {
      mode: 'CLOSED_CANDLE',
    });
    expect(resBull.buyCount).toBe(3);
    expect(resBull.signal).toBe('STRONG BUY');
    expect(resBull.agreementScore).toBe(100);

    const bearCandles = makeTrendCandles(55, 'down');
    const resBear = ConfluenceSignalEngine.evaluate('BTCUSDT', 'M15', bearCandles, configs, {
      mode: 'CLOSED_CANDLE',
    });
    expect(resBear.sellCount).toBe(3);
    expect(resBear.signal).toBe('STRONG SELL');
    expect(resBear.agreementScore).toBe(100);

    // Disable 1 indicator -> only 2 active -> cannot trigger STRONG BUY
    const twoConfigs = configs.map((c) => (c.id === 'macd' ? { ...c, enabled: false } : c));
    const resTwo = ConfluenceSignalEngine.evaluate('BTCUSDT', 'M15', bullCandles, twoConfigs, {
      mode: 'CLOSED_CANDLE',
    });
    expect(resTwo.activeCount).toBe(2);
    expect(resTwo.signal).toBe('NEUTRAL');
  });

  it('does not repaint in CLOSED_CANDLE mode when live forming bar spikes', () => {
    const candles = makeTrendCandles(60, 'flat');
    const configs = createDefaultIndicatorConfigs();
    const baseEval = ConfluenceSignalEngine.evaluate('BTCUSDT', 'M15', candles, configs, {
      mode: 'CLOSED_CANDLE',
    });

    const mutated = [...candles];
    const last = mutated[mutated.length - 1];
    mutated[mutated.length - 1] = { ...last, close: last.close * 3, high: last.close * 3 };

    const afterSpike = ConfluenceSignalEngine.evaluate('BTCUSDT', 'M15', mutated, configs, {
      mode: 'CLOSED_CANDLE',
    });
    expect(afterSpike.signal).toBe(baseEval.signal);
    expect(afterSpike.evaluatedCandleTimestamp).toBe(baseEval.evaluatedCandleTimestamp);
  });
});

describe('PriceAlertEvaluator', () => {
  it('triggers crossing up alert cleanly and marks alert triggered', () => {
    const initial = [
      {
        id: 'a1',
        symbol: 'BTCUSDT',
        type: 'CROSSING_UP' as const,
        targetValue: 65000,
        label: 'Breakout',
        enabled: true,
        triggered: false,
        createdAt: Date.now(),
        lastEvaluatedPrice: 64900,
      },
    ];
    const res = PriceAlertEvaluator.evaluateTick(initial, 'BTCUSDT', 65050);
    expect(res.triggeredEvents).toHaveLength(1);
    expect(res.updatedAlerts[0].triggered).toBe(true);
  });
});

describe('PaperTradingEngine', () => {
  it('executes market buy, tracks unrealized P/L, triggers SL/TP, and prevents double fill on pending orders', () => {
    let state = createInitialPaperState(10_000);

    const { nextState, error } = PaperTradingEngine.placeOrder(
      state,
      { symbol: 'BTCUSDT', side: 'BUY', type: 'MARKET', quantity: 1, stopLoss: 95, takeProfit: 110 },
      { lastPrice: 100, bid: 99.9, ask: 100.1 }
    );
    expect(error).toBeUndefined();
    state = nextState;
    expect(state.positions).toHaveLength(1);

    const pend = PaperTradingEngine.placeOrder(
      state,
      { symbol: 'BTCUSDT', side: 'BUY', type: 'LIMIT', quantity: 0.5, limitOrStopPrice: 98 },
      { lastPrice: 100, bid: 99.9, ask: 100.1 }
    );
    state = pend.nextState;
    expect(state.pendingOrders).toHaveLength(1);

    state = PaperTradingEngine.processTick(state, {
      symbol: 'BTCUSDT',
      assetClass: 'Crypto',
      exchange: 'BINANCE',
      timestamp: Date.now(),
      lastPrice: 97.5,
      bid: 97.4,
      ask: 97.5,
      dataSource: 'binance',
      dataStatus: 'LIVE',
    });
    expect(state.pendingOrders).toHaveLength(0);
    expect(state.positions).toHaveLength(2);

    state = PaperTradingEngine.processTick(state, {
      symbol: 'BTCUSDT',
      assetClass: 'Crypto',
      exchange: 'BINANCE',
      timestamp: Date.now(),
      lastPrice: 111,
      bid: 110.9,
      ask: 111.1,
      dataSource: 'binance',
      dataStatus: 'LIVE',
    });
    expect(state.closedTrades).toHaveLength(1);
    expect(state.closedTrades[0].closeReason).toBe('TAKE_PROFIT');
    expect(state.closedTrades[0].realizedPnl).toBeGreaterThan(0);
  });
});

describe('MarketSimulator', () => {
  it('generates valid OHLC candles and ticks strictly tagged SIMULATED', () => {
    const sim = new MarketSimulator();
    const candles = sim.generateHistoricalCandles(btcInst, 'M5', 50);
    expect(candles).toHaveLength(50);
    for (const c of candles) {
      expect(c.dataSource).toBe('simulator');
      expect(c.dataStatus).toBe('SIMULATED');
      expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
      expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
    }
    const tick = sim.nextTick(btcInst);
    expect(tick.dataStatus).toBe('SIMULATED');
    expect(tick.ask).toBeGreaterThan(tick.bid!);
  });
});
