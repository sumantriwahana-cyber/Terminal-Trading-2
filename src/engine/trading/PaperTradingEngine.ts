import type { NormalizedTick } from '../../types/market';
import type {
  ClosedPaperTrade,
  OrderSide,
  PaperOrderRequest,
  PaperPosition,
  PendingPaperOrder,
  PortfolioMetrics,
} from '../../types/trading';

export interface PaperTradingState {
  initialBalance: number;
  balance: number;
  peakEquity: number;
  maxDrawdownPct: number;
  feeRateBps: number; // e.g., 5 = 0.05%
  slippageBps: number; // e.g., 2 = 0.02%
  positions: PaperPosition[];
  pendingOrders: PendingPaperOrder[];
  closedTrades: ClosedPaperTrade[];
}

export function createInitialPaperState(initialBalance = 100_000): PaperTradingState {
  return {
    initialBalance,
    balance: initialBalance,
    peakEquity: initialBalance,
    maxDrawdownPct: 0,
    feeRateBps: 5,
    slippageBps: 2,
    positions: [],
    pendingOrders: [],
    closedTrades: [],
  };
}

export function resolveExecutionPrice(
  side: OrderSide,
  quote: { lastPrice: number; bid?: number; ask?: number; typicalSpread?: number },
  slippageBps: number
): { price: number; note: 'BID_ASK' | 'ESTIMATED_LAST' } {
  const slipFactor = slippageBps / 10_000;
  if (side === 'BUY') {
    if (quote.ask !== undefined && quote.ask > 0) {
      return { price: quote.ask * (1 + slipFactor), note: 'BID_ASK' };
    }
    const halfSpread = (quote.typicalSpread ?? quote.lastPrice * 0.0002) / 2;
    return { price: (quote.lastPrice + halfSpread) * (1 + slipFactor), note: 'ESTIMATED_LAST' };
  }
  if (quote.bid !== undefined && quote.bid > 0) {
    return { price: quote.bid * (1 - slipFactor), note: 'BID_ASK' };
  }
  const halfSpread = (quote.typicalSpread ?? quote.lastPrice * 0.0002) / 2;
  return { price: Math.max(0.00001, (quote.lastPrice - halfSpread) * (1 - slipFactor)), note: 'ESTIMATED_LAST' };
}

export function calcUnrealizedPnl(pos: PaperPosition, currentPrice: number): number {
  const diff = pos.side === 'BUY' ? currentPrice - pos.entryPrice : pos.entryPrice - currentPrice;
  return diff * pos.quantity;
}

export function validateOrderRequest(
  req: PaperOrderRequest,
  referencePrice: number,
  balance: number
): string | null {
  if (!req.symbol) return 'Symbol is required';
  if (!Number.isFinite(req.quantity) || req.quantity <= 0) return 'Quantity must be greater than 0';
  if (!Number.isFinite(referencePrice) || referencePrice <= 0) return 'No valid market price available';

  const execRef = req.type === 'MARKET' ? referencePrice : req.limitOrStopPrice ?? 0;
  if (req.type !== 'MARKET' && (!Number.isFinite(execRef) || execRef <= 0)) {
    return 'Target price must be greater than 0 for Limit/Stop orders';
  }

  const notional = req.quantity * execRef;
  if (notional > balance * 10) {
    return 'Order notional exceeds maximum 10x simulated buying power';
  }

  if (req.stopLoss !== undefined && req.stopLoss > 0) {
    if (req.side === 'BUY' && req.stopLoss >= execRef) {
      return 'Stop Loss for BUY must be below entry price';
    }
    if (req.side === 'SELL' && req.stopLoss <= execRef) {
      return 'Stop Loss for SELL must be above entry price';
    }
  }

  if (req.takeProfit !== undefined && req.takeProfit > 0) {
    if (req.side === 'BUY' && req.takeProfit <= execRef) {
      return 'Take Profit for BUY must be above entry price';
    }
    if (req.side === 'SELL' && req.takeProfit >= execRef) {
      return 'Take Profit for SELL must be below entry price';
    }
  }

  return null;
}

export const PaperTradingEngine = {
  placeOrder(
    state: PaperTradingState,
    req: PaperOrderRequest,
    quote: { lastPrice: number; bid?: number; ask?: number; typicalSpread?: number }
  ): { nextState: PaperTradingState; error?: string } {
    const err = validateOrderRequest(req, quote.lastPrice, state.balance);
    if (err) return { nextState: state, error: err };

    const now = Date.now();
    const uid = `${req.symbol}_${now}_${Math.random().toString(36).slice(2, 7)}`;

    if (req.type === 'MARKET') {
      const { price, note } = resolveExecutionPrice(req.side, quote, state.slippageBps);
      const fee = price * req.quantity * (state.feeRateBps / 10_000);
      const position: PaperPosition = {
        id: `pos_${uid}`,
        symbol: req.symbol,
        side: req.side,
        quantity: req.quantity,
        entryPrice: price,
        executionPriceNote: note,
        currentPrice: price,
        stopLoss: req.stopLoss,
        takeProfit: req.takeProfit,
        openFee: fee,
        unrealizedPnl: 0,
        openedAt: now,
      };
      return {
        nextState: {
          ...state,
          balance: state.balance - fee,
          positions: [position, ...state.positions],
        },
      };
    }

    const pending: PendingPaperOrder = {
      id: `ord_${uid}`,
      symbol: req.symbol,
      side: req.side,
      type: req.type,
      quantity: req.quantity,
      targetPrice: req.limitOrStopPrice!,
      stopLoss: req.stopLoss,
      takeProfit: req.takeProfit,
      createdAt: now,
      status: 'PENDING',
    };

    return {
      nextState: {
        ...state,
        pendingOrders: [pending, ...state.pendingOrders],
      },
    };
  },

  closePosition(
    state: PaperTradingState,
    positionId: string,
    exitQuote: { lastPrice: number; bid?: number; ask?: number; typicalSpread?: number },
    reason: 'MANUAL' | 'STOP_LOSS' | 'TAKE_PROFIT' = 'MANUAL'
  ): PaperTradingState {
    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) return state;

    const closeSide: OrderSide = pos.side === 'BUY' ? 'SELL' : 'BUY';
    const { price: exitPrice } = resolveExecutionPrice(closeSide, exitQuote, state.slippageBps);
    const closeFee = exitPrice * pos.quantity * (state.feeRateBps / 10_000);
    const grossPnl =
      pos.side === 'BUY'
        ? (exitPrice - pos.entryPrice) * pos.quantity
        : (pos.entryPrice - exitPrice) * pos.quantity;
    const netPnl = grossPnl - closeFee;
    const now = Date.now();

    const closed: ClosedPaperTrade = {
      id: `trd_${pos.id}`,
      symbol: pos.symbol,
      side: pos.side,
      quantity: pos.quantity,
      entryPrice: pos.entryPrice,
      exitPrice,
      realizedPnl: netPnl - pos.openFee,
      fees: pos.openFee + closeFee,
      closeReason: reason,
      openedAt: pos.openedAt,
      closedAt: now,
      holdingDurationMs: Math.max(0, now - pos.openedAt),
    };

    const nextBalance = state.balance + grossPnl - closeFee;
    const remainingPositions = state.positions.filter((p) => p.id !== positionId);
    return this.recomputeDrawdown({
      ...state,
      balance: nextBalance,
      positions: remainingPositions,
      closedTrades: [closed, ...state.closedTrades],
    });
  },

  cancelPendingOrder(state: PaperTradingState, orderId: string): PaperTradingState {
    return {
      ...state,
      pendingOrders: state.pendingOrders.filter((o) => o.id !== orderId),
    };
  },

  /**
   * Processes a live price tick for a symbol:
   * 1. Checks pending Limit/Stop orders (executes once and removes from pending)
   * 2. Updates unrealized P/L on open positions
   * 3. Triggers Stop Loss / Take Profit automatically
   */
  processTick(state: PaperTradingState, tick: NormalizedTick, typicalSpread?: number): PaperTradingState {
    let next = state;
    const askPrice = tick.ask ?? tick.lastPrice + (typicalSpread ?? 0) / 2;
    const bidPrice = tick.bid ?? Math.max(0.00001, tick.lastPrice - (typicalSpread ?? 0) / 2);

    // 1. Trigger matching pending orders (idempotent: only PENDING orders match)
    const remainingPending: PendingPaperOrder[] = [];
    const newlyOpened: PaperPosition[] = [];
    let pendingFeeDeduction = 0;

    for (const ord of next.pendingOrders) {
      if (ord.symbol !== tick.symbol || ord.status !== 'PENDING') {
        remainingPending.push(ord);
        continue;
      }

      let shouldFill = false;
      if (ord.side === 'BUY' && ord.type === 'LIMIT' && askPrice <= ord.targetPrice) shouldFill = true;
      if (ord.side === 'BUY' && ord.type === 'STOP' && askPrice >= ord.targetPrice) shouldFill = true;
      if (ord.side === 'SELL' && ord.type === 'LIMIT' && bidPrice >= ord.targetPrice) shouldFill = true;
      if (ord.side === 'SELL' && ord.type === 'STOP' && bidPrice <= ord.targetPrice) shouldFill = true;

      if (shouldFill) {
        const fillPrice = ord.side === 'BUY' ? askPrice : bidPrice;
        const fee = fillPrice * ord.quantity * (next.feeRateBps / 10_000);
        pendingFeeDeduction += fee;
        newlyOpened.push({
          id: `pos_${ord.id}`,
          symbol: ord.symbol,
          side: ord.side,
          quantity: ord.quantity,
          entryPrice: fillPrice,
          executionPriceNote: tick.bid && tick.ask ? 'BID_ASK' : 'ESTIMATED_LAST',
          currentPrice: tick.lastPrice,
          stopLoss: ord.stopLoss,
          takeProfit: ord.takeProfit,
          openFee: fee,
          unrealizedPnl: 0,
          openedAt: Date.now(),
        });
      } else {
        remainingPending.push(ord);
      }
    }

    if (newlyOpened.length > 0) {
      next = {
        ...next,
        balance: next.balance - pendingFeeDeduction,
        pendingOrders: remainingPending,
        positions: [...newlyOpened, ...next.positions],
      };
    }

    // 2. Update open positions & check SL/TP
    const toClose: Array<{ id: string; reason: 'STOP_LOSS' | 'TAKE_PROFIT' }> = [];
    const updatedPositions = next.positions.map((pos) => {
      if (pos.symbol !== tick.symbol) return pos;
      const markPrice = pos.side === 'BUY' ? bidPrice : askPrice;
      const unrealizedPnl = calcUnrealizedPnl(pos, markPrice);

      if (pos.stopLoss !== undefined && pos.stopLoss > 0) {
        if ((pos.side === 'BUY' && markPrice <= pos.stopLoss) || (pos.side === 'SELL' && markPrice >= pos.stopLoss)) {
          toClose.push({ id: pos.id, reason: 'STOP_LOSS' });
        }
      }
      if (pos.takeProfit !== undefined && pos.takeProfit > 0) {
        if ((pos.side === 'BUY' && markPrice >= pos.takeProfit) || (pos.side === 'SELL' && markPrice <= pos.takeProfit)) {
          toClose.push({ id: pos.id, reason: 'TAKE_PROFIT' });
        }
      }

      return {
        ...pos,
        currentPrice: markPrice,
        unrealizedPnl,
      };
    });

    next = { ...next, positions: updatedPositions };

    for (const item of toClose) {
      next = this.closePosition(
        next,
        item.id,
        { lastPrice: tick.lastPrice, bid: tick.bid, ask: tick.ask, typicalSpread },
        item.reason
      );
    }

    return this.recomputeDrawdown(next);
  },

  recomputeDrawdown(state: PaperTradingState): PaperTradingState {
    const floating = state.positions.reduce((s, p) => s + p.unrealizedPnl, 0);
    const equity = state.balance + floating;
    const peakEquity = Math.max(state.peakEquity, equity);
    const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    return {
      ...state,
      peakEquity,
      maxDrawdownPct: Math.max(state.maxDrawdownPct, dd),
    };
  },

  computeMetrics(state: PaperTradingState): PortfolioMetrics {
    const floatingPnl = state.positions.reduce((s, p) => s + p.unrealizedPnl, 0);
    const equity = state.balance + floatingPnl;
    const realizedPnl = state.closedTrades.reduce((s, t) => s + t.realizedPnl, 0);
    const totalTrades = state.closedTrades.length;
    const winningTrades = state.closedTrades.filter((t) => t.realizedPnl > 0).length;
    const losingTrades = state.closedTrades.filter((t) => t.realizedPnl <= 0).length;
    const grossProfit = state.closedTrades.filter((t) => t.realizedPnl > 0).reduce((s, t) => s + t.realizedPnl, 0);
    const grossLoss = Math.abs(state.closedTrades.filter((t) => t.realizedPnl < 0).reduce((s, t) => s + t.realizedPnl, 0));

    return {
      initialBalance: state.initialBalance,
      balance: state.balance,
      equity,
      floatingPnl,
      realizedPnl,
      totalTrades,
      winningTrades,
      losingTrades,
      winRate: totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
      maxDrawdownPct: state.maxDrawdownPct,
      peakEquity: state.peakEquity,
    };
  },

  exportTradesCSV(trades: ClosedPaperTrade[]): string {
    const header = 'ID,Symbol,Side,Quantity,EntryPrice,ExitPrice,RealizedPnL,Fees,Reason,OpenedAt,ClosedAt';
    const rows = trades.map((t) =>
      [
        t.id,
        t.symbol,
        t.side,
        t.quantity,
        t.entryPrice,
        t.exitPrice,
        t.realizedPnl.toFixed(2),
        t.fees.toFixed(4),
        t.closeReason,
        new Date(t.openedAt).toISOString(),
        new Date(t.closedAt).toISOString(),
      ].join(',')
    );
    return [header, ...rows].join('\n');
  },
};
