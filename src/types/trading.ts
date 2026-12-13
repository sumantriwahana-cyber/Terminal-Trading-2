export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'MARKET' | 'LIMIT' | 'STOP';

export interface PaperOrderRequest {
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  limitOrStopPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface PendingPaperOrder {
  id: string;
  symbol: string;
  side: OrderSide;
  type: 'LIMIT' | 'STOP';
  quantity: number;
  targetPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  createdAt: number;
  status: 'PENDING' | 'FILLED' | 'CANCELLED';
}

export interface PaperPosition {
  id: string;
  symbol: string;
  side: OrderSide;
  quantity: number;
  entryPrice: number;
  executionPriceNote: 'BID_ASK' | 'ESTIMATED_LAST';
  currentPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  openFee: number;
  unrealizedPnl: number;
  openedAt: number;
}

export interface ClosedPaperTrade {
  id: string;
  symbol: string;
  side: OrderSide;
  quantity: number;
  entryPrice: number;
  exitPrice: number;
  realizedPnl: number;
  fees: number;
  closeReason: 'MANUAL' | 'STOP_LOSS' | 'TAKE_PROFIT';
  openedAt: number;
  closedAt: number;
  holdingDurationMs: number;
}

export interface PortfolioMetrics {
  initialBalance: number;
  balance: number;
  equity: number;
  floatingPnl: number;
  realizedPnl: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  profitFactor: number;
  maxDrawdownPct: number;
  peakEquity: number;
}

export type AlertConditionType =
  | 'PRICE_ABOVE'
  | 'PRICE_BELOW'
  | 'CROSSING_UP'
  | 'CROSSING_DOWN'
  | 'PCT_CHANGE'
  | 'STRONG_BUY'
  | 'STRONG_SELL'
  | 'RSI_THRESHOLD'
  | 'MACD_CROSSOVER';

export interface PriceAlert {
  id: string;
  symbol: string;
  type: AlertConditionType;
  targetValue: number;
  label: string;
  enabled: boolean;
  triggered: boolean;
  triggeredAt?: number;
  createdAt: number;
  lastEvaluatedPrice?: number;
}

export interface AlertBannerEvent {
  id: string;
  alertId: string;
  symbol: string;
  message: string;
  type: AlertConditionType;
  price: number;
  timestamp: number;
}

export type SimulatorRegime = 'BULLISH' | 'BEARISH' | 'SIDEWAYS' | 'HIGH_VOLATILITY' | 'SHOCK';

export interface SimulatorConfig {
  enabled: boolean;
  running: boolean;
  symbol: string;
  startingPrice: number;
  tickIntervalMs: number;
  volatility: number; // e.g. 0.002 = 0.2%
  trendBias: number; // -1..+1
  spreadBps: number;
  randomness: number; // 0..1
  speedMultiplier: number; // 1..10
  regime: SimulatorRegime;
}
