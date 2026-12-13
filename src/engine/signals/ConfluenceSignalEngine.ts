import type {
  ComputedIndicatorResult,
  ConfluenceAnalysis,
  ConfluenceIndicatorBreakdown,
  ConfluenceMode,
  ConfluenceSignalType,
  IndicatorInstanceConfig,
  SignalHistoryEntry,
} from '../../types/indicators';
import type { NormalizedCandle, Timeframe } from '../../types/market';
import { IndicatorRegistry } from '../indicators/IndicatorRegistry';
import { computeIndicator } from '../indicators/TechnicalIndicatorEngine';

export interface ConfluenceOptions {
  mode: ConfluenceMode;
  adjustCorrelationWeights?: boolean;
}

export const ConfluenceSignalEngine = {
  evaluate(
    symbol: string,
    timeframe: Timeframe,
    candles: NormalizedCandle[],
    indicatorConfigs: IndicatorInstanceConfig[],
    options: ConfluenceOptions = { mode: 'CLOSED_CANDLE', adjustCorrelationWeights: true }
  ): ConfluenceAnalysis {
    const enabled = indicatorConfigs.filter((c) => c.enabled);

    // In CLOSED_CANDLE mode, strip the live forming candle so signals never repaint intra-bar
    const useClosedSlice = options.mode === 'CLOSED_CANDLE' && candles.length >= 2;
    const evalCandles = useClosedSlice ? candles.slice(0, -1) : candles;
    const evalCandle = evalCandles[evalCandles.length - 1];
    const latestCandle = candles[candles.length - 1];

    const computed: ComputedIndicatorResult[] = enabled.map((cfg) => computeIndicator(evalCandles, cfg));

    // Count indicators per correlation group so highly correlated oscillators/MAs don't double-count unfairly
    const groupCounts = new Map<string, number>();
    if (options.adjustCorrelationWeights) {
      for (const cfg of enabled) {
        const def = IndicatorRegistry.getDefinition(cfg.id);
        const grp = def?.correlationGroup ?? cfg.id;
        groupCounts.set(grp, (groupCounts.get(grp) ?? 0) + 1);
      }
    }

    let buyCount = 0;
    let sellCount = 0;
    let neutralCount = 0;
    let totalWeight = 0;
    let signedWeightSum = 0;

    const breakdown: ConfluenceIndicatorBreakdown[] = [];

    for (let i = 0; i < enabled.length; i++) {
      const cfg = enabled[i];
      const res = computed[i];
      const def = IndicatorRegistry.getDefinition(cfg.id);
      const grp = def?.correlationGroup ?? cfg.id;
      const grpCount = groupCounts.get(grp) ?? 1;
      const effectiveWeight =
        options.adjustCorrelationWeights && grpCount > 2
          ? Number((cfg.weight * (2 / grpCount)).toFixed(2))
          : cfg.weight;

      if (res.signal === 'BUY') {
        buyCount += 1;
        signedWeightSum += effectiveWeight;
      } else if (res.signal === 'SELL') {
        sellCount += 1;
        signedWeightSum -= effectiveWeight;
      } else {
        neutralCount += 1;
      }
      totalWeight += effectiveWeight;

      breakdown.push({
        id: res.id,
        name: res.name,
        category: res.category,
        signal: res.signal,
        weight: cfg.weight,
        effectiveWeight,
        currentValue: res.currentValue !== null ? Number(res.currentValue).toFixed(4).replace(/\.?0+$/, '') : '—',
        reason: res.reason,
      });
    }

    const activeCount = enabled.length;

    // Core Confluence Rule: Minimum 3 aligned indicators required for STRONG BUY / STRONG SELL
    let signal: ConfluenceSignalType = 'NEUTRAL';
    if (buyCount >= 3 && buyCount > sellCount && signedWeightSum > 0) {
      signal = 'STRONG BUY';
    } else if (sellCount >= 3 && sellCount > buyCount && signedWeightSum < 0) {
      signal = 'STRONG SELL';
    }

    const dominantAligned =
      signal === 'STRONG BUY'
        ? buyCount
        : signal === 'STRONG SELL'
          ? sellCount
          : Math.max(buyCount, sellCount);

    const agreementScore =
      activeCount > 0 ? Math.round((dominantAligned / activeCount) * 100) : 0;

    const weightedScore =
      totalWeight > 0 ? Math.round((signedWeightSum / totalWeight) * 100) : 0;

    return {
      symbol,
      timeframe,
      mode: options.mode,
      isConfirmedCandle: useClosedSlice,
      signal,
      currentPrice: latestCandle?.close ?? 0,
      buyCount,
      sellCount,
      neutralCount,
      activeCount,
      agreementScore,
      weightedScore,
      signalTimestamp: Date.now(),
      evaluatedCandleTimestamp: evalCandle?.timestamp ?? Date.now(),
      lastUpdate: Date.now(),
      breakdown,
    };
  },
};

class SignalHistoryManager {
  private history: SignalHistoryEntry[] = [];
  private lastSignalByKey = new Map<string, ConfluenceSignalType>();

  recordIfChanged(analysis: ConfluenceAnalysis): SignalHistoryEntry | null {
    const key = `${analysis.symbol}:${analysis.timeframe}:${analysis.mode}`;
    const prev = this.lastSignalByKey.get(key);
    this.lastSignalByKey.set(key, analysis.signal);

    if (prev !== undefined && prev === analysis.signal) {
      return null;
    }
    if (prev === undefined && analysis.signal === 'NEUTRAL') {
      return null;
    }

    const entry: SignalHistoryEntry = {
      id: `${key}:${analysis.evaluatedCandleTimestamp}:${Date.now()}`,
      symbol: analysis.symbol,
      timeframe: analysis.timeframe,
      signal: analysis.signal,
      previousSignal: prev ?? 'NEUTRAL',
      price: analysis.currentPrice,
      agreementScore: analysis.agreementScore,
      mode: analysis.mode,
      timestamp: Date.now(),
    };
    this.history = [entry, ...this.history.slice(0, 199)];
    return entry;
  }

  getHistory(symbol?: string): SignalHistoryEntry[] {
    return symbol ? this.history.filter((h) => h.symbol === symbol) : this.history;
  }

  clear() {
    this.history = [];
    this.lastSignalByKey.clear();
  }
}

export const signalHistoryManager = new SignalHistoryManager();
