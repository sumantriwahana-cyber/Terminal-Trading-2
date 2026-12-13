import type { Timeframe } from './market';

export type IndicatorCategory = 'Trend' | 'Momentum' | 'Volatility' | 'Volume' | 'Structure';

export type IndicatorPlacement = 'overlay' | 'oscillator';

export type SignalDirection = 'BUY' | 'SELL' | 'NEUTRAL';

export type ConfluenceSignalType = 'STRONG BUY' | 'STRONG SELL' | 'NEUTRAL';

export type ConfluenceMode = 'CLOSED_CANDLE' | 'LIVE';

export interface IndicatorParamSchema {
  key: string;
  label: string;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
}

export interface IndicatorDefinition {
  id: string;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  placement: IndicatorPlacement;
  mt5Equivalent?: string;
  implemented: boolean;
  correlationGroup: 'trend_ma' | 'trend_dir' | 'momentum_osc' | 'volatility' | 'volume' | 'structure';
  defaultParams: Record<string, number>;
  paramSchema: IndicatorParamSchema[];
  defaultColor: string;
  defaultLineWidth: number;
  defaultWeight: number;
}

export interface IndicatorInstanceConfig {
  id: string;
  enabled: boolean;
  params: Record<string, number>;
  color: string;
  lineWidth: number;
  weight: number;
}

export interface IndicatorLineSeries {
  id: string;
  name: string;
  color: string;
  lineWidth: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  seriesType?: 'line' | 'histogram';
  points: Array<{ time: number; value: number; color?: string }>;
}

export interface ComputedIndicatorResult {
  id: string;
  name: string;
  category: IndicatorCategory;
  placement: IndicatorPlacement;
  status: 'READY' | 'INSUFFICIENT_DATA' | 'ERROR';
  currentValue: number | null;
  secondaryValues?: Record<string, number | null>;
  signal: SignalDirection;
  reason: string;
  series: IndicatorLineSeries[];
  priceLevels?: Array<{ price: number; label: string; color: string }>;
}

export interface ConfluenceIndicatorBreakdown {
  id: string;
  name: string;
  category: IndicatorCategory;
  signal: SignalDirection;
  weight: number;
  effectiveWeight: number;
  currentValue: string;
  reason: string;
}

export interface ConfluenceAnalysis {
  symbol: string;
  timeframe: Timeframe;
  mode: ConfluenceMode;
  isConfirmedCandle: boolean;
  signal: ConfluenceSignalType;
  currentPrice: number;
  buyCount: number;
  sellCount: number;
  neutralCount: number;
  activeCount: number;
  agreementScore: number; // 0..100 transparent indicator alignment %
  weightedScore: number; // -100..+100
  signalTimestamp: number;
  evaluatedCandleTimestamp: number;
  lastUpdate: number;
  breakdown: ConfluenceIndicatorBreakdown[];
}

export interface SignalHistoryEntry {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  signal: ConfluenceSignalType;
  previousSignal: ConfluenceSignalType;
  price: number;
  agreementScore: number;
  mode: ConfluenceMode;
  timestamp: number;
}
