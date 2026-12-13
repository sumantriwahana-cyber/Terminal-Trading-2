import { TIMEFRAME_SECONDS } from '../../config/instruments';
import type {
  InstrumentDefinition,
  NormalizedCandle,
  NormalizedTick,
  Timeframe,
} from '../../types/market';
import type { SimulatorConfig } from '../../types/trading';
import { roundToPrecision } from '../data/MarketDataNormalizer';

export const DEFAULT_SIMULATOR_CONFIG: SimulatorConfig = {
  enabled: false,
  running: false,
  symbol: 'BTCUSDT',
  startingPrice: 65000,
  tickIntervalMs: 500,
  volatility: 0.0018,
  trendBias: 0.15,
  spreadBps: 3,
  randomness: 0.7,
  speedMultiplier: 1,
  regime: 'BULLISH',
};

export class MarketSimulator {
  private lastPrice: number;
  private simTimeMs: number;
  private config: SimulatorConfig;

  constructor(initialConfig: SimulatorConfig = DEFAULT_SIMULATOR_CONFIG) {
    this.config = { ...initialConfig };
    this.lastPrice = initialConfig.startingPrice;
    this.simTimeMs = Date.now();
  }

  updateConfig(patch: Partial<SimulatorConfig>) {
    const prevStart = this.config.startingPrice;
    this.config = { ...this.config, ...patch };
    if (patch.startingPrice !== undefined && patch.startingPrice !== prevStart) {
      this.lastPrice = patch.startingPrice;
    }
  }

  getConfig(): SimulatorConfig {
    return { ...this.config };
  }

  reset(price?: number) {
    this.lastPrice = price ?? this.config.startingPrice;
    this.simTimeMs = Date.now();
  }

  private getEffectiveDriftAndVol(): { drift: number; vol: number } {
    const baseVol = Math.max(0.0001, this.config.volatility);
    switch (this.config.regime) {
      case 'BULLISH':
        return { drift: Math.abs(this.config.trendBias) * baseVol * 0.45 + 0.0002, vol: baseVol };
      case 'BEARISH':
        return { drift: -(Math.abs(this.config.trendBias) * baseVol * 0.45 + 0.0002), vol: baseVol };
      case 'SIDEWAYS':
        return { drift: 0, vol: baseVol * 0.65 };
      case 'HIGH_VOLATILITY':
        return { drift: this.config.trendBias * baseVol * 0.2, vol: baseVol * 2.4 };
      case 'SHOCK':
        return {
          drift: (Math.random() > 0.5 ? 1 : -1) * baseVol * 3.5,
          vol: baseVol * 4.5,
        };
    }
  }

  /**
   * Generates a valid historical sequence of simulated OHLCV candles strictly labeled SIMULATED.
   */
  generateHistoricalCandles(
    instrument: InstrumentDefinition,
    timeframe: Timeframe,
    count = 200
  ): NormalizedCandle[] {
    const stepMs = TIMEFRAME_SECONDS[timeframe] * 1000;
    const now = Date.now();
    const startTs = Math.floor((now - count * stepMs) / stepMs) * stepMs;
    const p = instrument.precision;

    let price = this.config.startingPrice > 0 ? this.config.startingPrice : 100;
    const { drift, vol } = this.getEffectiveDriftAndVol();
    const candles: NormalizedCandle[] = [];

    for (let i = 0; i < count; i++) {
      const ts = startTs + i * stepMs;
      const open = price;
      const rnd1 = (Math.random() - 0.5) * 2 * this.config.randomness;
      const rnd2 = Math.random();
      const move = open * (drift + rnd1 * vol);
      const close = Math.max(0.00001, open + move);
      const wickUp = open * vol * (0.2 + rnd2 * 0.9);
      const wickDown = open * vol * (0.2 + Math.random() * 0.9);
      const high = Math.max(open, close) + wickUp;
      const low = Math.max(0.00001, Math.min(open, close) - wickDown);
      const volume = Math.round(50 + Math.random() * 450 * (1 + Math.abs(move / open) * 80));

      candles.push({
        symbol: instrument.symbol,
        assetClass: instrument.assetClass,
        exchange: 'QUANTUM_SIM',
        timestamp: ts,
        open: roundToPrecision(open, p),
        high: roundToPrecision(high, p),
        low: roundToPrecision(low, p),
        close: roundToPrecision(close, p),
        volume,
        lastPrice: roundToPrecision(close, p),
        dataSource: 'simulator',
        dataStatus: 'SIMULATED',
        isClosed: i < count - 1,
      });

      price = close;
    }

    this.lastPrice = price;
    this.simTimeMs = now;
    return candles;
  }

  /**
   * Generates a single incremental simulated tick strictly labeled SIMULATED.
   */
  nextTick(instrument: InstrumentDefinition): NormalizedTick {
    const { drift, vol } = this.getEffectiveDriftAndVol();
    const stepScale = Math.sqrt(Math.max(1, this.config.speedMultiplier)) * 0.35;
    const rnd = (Math.random() - 0.5) * 2 * (0.3 + this.config.randomness * 0.7);
    const delta = this.lastPrice * (drift * stepScale + rnd * vol * stepScale);
    const nextPrice = Math.max(0.00001, this.lastPrice + delta);
    this.lastPrice = nextPrice;

    // Advance simulated clock smoothly based on speed multiplier
    this.simTimeMs = Math.max(this.simTimeMs + this.config.tickIntervalMs * this.config.speedMultiplier, Date.now());

    const p = instrument.precision;
    const spreadHalf = (nextPrice * (this.config.spreadBps / 10_000)) / 2;

    return {
      symbol: instrument.symbol,
      assetClass: instrument.assetClass,
      exchange: 'QUANTUM_SIM',
      timestamp: this.simTimeMs,
      lastPrice: roundToPrecision(nextPrice, p),
      bid: roundToPrecision(nextPrice - spreadHalf, p),
      ask: roundToPrecision(nextPrice + spreadHalf, p),
      volume: Math.round(1 + Math.random() * 25),
      dataSource: 'simulator',
      dataStatus: 'SIMULATED',
    };
  }
}

export const marketSimulator = new MarketSimulator();
