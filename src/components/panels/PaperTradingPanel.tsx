import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { resolveExecutionPrice } from '../../engine/trading/PaperTradingEngine';
import { useTerminalStore } from '../../store/useTerminalStore';
import type { OrderSide, OrderType } from '../../types/trading';

export const PaperTradingPanel: React.FC = () => {
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panels = useTerminalStore((s) => s.panels);
  const instruments = useTerminalStore((s) => s.instruments);
  const quotes = useTerminalStore((s) => s.quotes);
  const panelRuntime = useTerminalStore((s) => s.panelRuntime);
  const paperState = useTerminalStore((s) => s.paperState);

  const placePaperOrder = useTerminalStore((s) => s.placePaperOrder);
  const closePaperPosition = useTerminalStore((s) => s.closePaperPosition);
  const cancelPaperPendingOrder = useTerminalStore((s) => s.cancelPaperPendingOrder);

  const activePanel = panels.find((p) => p.id === activePanelId) ?? panels[0];
  const [symbol, setSymbol] = useState(activePanel?.symbol ?? 'BTCUSDT');
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [quantity, setQuantity] = useState<string>('0.1');
  const [limitPrice, setLimitPrice] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (activePanel?.symbol) {
      setSymbol(activePanel.symbol);
    }
  }, [activePanel?.symbol]);

  const inst = instruments.find((i) => i.symbol === symbol);
  const quote = quotes[symbol];
  const runtime = panels.find((p) => p.symbol === symbol)
    ? panelRuntime[panels.find((p) => p.symbol === symbol)!.id]
    : undefined;

  const lastPrice = quote?.lastPrice ?? runtime?.lastPrice ?? 0;
  const bid = quote?.bid ?? runtime?.bid;
  const ask = quote?.ask ?? runtime?.ask;
  const precision = inst?.precision ?? 2;

  const execPreview =
    lastPrice > 0
      ? resolveExecutionPrice(
          side,
          { lastPrice, bid, ask, typicalSpread: inst?.typicalSpread },
          paperState.slippageBps
        )
      : null;

  const entryRef = orderType === 'MARKET' ? execPreview?.price ?? lastPrice : Number(limitPrice) || 0;
  const qtyNum = Number(quantity) || 0;
  const slNum = Number(stopLoss);
  const tpNum = Number(takeProfit);
  const estFee = entryRef * qtyNum * (paperState.feeRateBps / 10_000);

  let riskReward: string = '—';
  if (entryRef > 0 && slNum > 0 && tpNum > 0) {
    const risk = Math.abs(entryRef - slNum);
    const reward = Math.abs(tpNum - entryRef);
    if (risk > 0) riskReward = `1 : ${(reward / risk).toFixed(2)}`;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = placePaperOrder({
      symbol,
      side,
      type: orderType,
      quantity: qtyNum,
      limitOrStopPrice: orderType === 'MARKET' ? undefined : Number(limitPrice),
      stopLoss: slNum > 0 ? slNum : undefined,
      takeProfit: tpNum > 0 ? tpNum : undefined,
    });
    if (res.ok) {
      setFeedback({ ok: true, msg: `${side} ${orderType} order submitted (${symbol})` });
    } else {
      setFeedback({ ok: false, msg: res.error ?? 'Order rejected' });
    }
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          Paper Order Ticket
        </span>
        <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
          LOCAL SIMULATED ONLY
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-2.5 bg-white dark:bg-[#0B0F19]"
      >
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-slate-500">Symbol</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
            >
              {instruments.map((i) => (
                <option key={i.symbol} value={i.symbol}>
                  {i.symbol}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] text-slate-500">Order Type</label>
            <select
              value={orderType}
              onChange={(e) => {
                const nextType = e.target.value as OrderType;
                setOrderType(nextType);
                if (nextType !== 'MARKET' && !limitPrice && lastPrice > 0) {
                  setLimitPrice(lastPrice.toFixed(precision));
                }
              }}
              className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
            >
              <option value="MARKET">Market</option>
              <option value="LIMIT">Limit</option>
              <option value="STOP">Stop</option>
            </select>
          </div>
        </div>

        {/* Side Switch */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSide('BUY')}
            className={`py-1.5 rounded-md font-semibold text-xs transition-colors cursor-pointer ${
              side === 'BUY'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            BUY {ask !== undefined ? `@ ${ask.toFixed(precision)}` : ''}
          </button>
          <button
            type="button"
            onClick={() => setSide('SELL')}
            className={`py-1.5 rounded-md font-semibold text-xs transition-colors cursor-pointer ${
              side === 'SELL'
                ? 'bg-red-600 text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            SELL {bid !== undefined ? `@ ${bid.toFixed(precision)}` : ''}
          </button>
        </div>

        {orderType !== 'MARKET' && (
          <div>
            <label className="text-[10px] text-slate-500">
              {orderType === 'LIMIT' ? 'Limit Price' : 'Stop Trigger Price'}
            </label>
            <input
              type="number"
              step="any"
              value={limitPrice}
              onChange={(e) => setLimitPrice(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-xs"
            />
          </div>
        )}

        <div>
          <label className="text-[10px] text-slate-500">Quantity / Units</label>
          <input
            type="number"
            step="any"
            min="0.0001"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-slate-500">Stop Loss (opt)</label>
            <input
              type="number"
              step="any"
              placeholder="None"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-500">Take Profit (opt)</label>
            <input
              type="number"
              step="any"
              placeholder="None"
              value={takeProfit}
              onChange={(e) => setTakeProfit(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-xs"
            />
          </div>
        </div>

        {/* Cost & Risk Readout */}
        <div className="rounded bg-slate-50 dark:bg-slate-900/70 p-2 space-y-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
          <div className="flex justify-between">
            <span>Est. Fill ({execPreview?.note === 'BID_ASK' ? 'Bid/Ask' : 'Est. Last'})</span>
            <span className="text-slate-900 dark:text-slate-100">
              {entryRef > 0 ? entryRef.toFixed(precision) : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Risk / Reward</span>
            <span className="text-slate-900 dark:text-slate-100">{riskReward}</span>
          </div>
          <div className="flex justify-between">
            <span>Est. Fee ({paperState.feeRateBps} bps)</span>
            <span className="text-slate-900 dark:text-slate-100">${estFee.toFixed(2)}</span>
          </div>
        </div>

        {feedback && (
          <div
            className={`text-[11px] px-2 py-1 rounded ${
              feedback.ok
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-red-500/15 text-red-600 dark:text-red-400'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        <button
          type="submit"
          disabled={lastPrice <= 0}
          className={`w-full py-2 rounded-md font-semibold text-xs text-white transition-colors cursor-pointer disabled:opacity-50 ${
            side === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-red-600 hover:bg-red-500'
          }`}
        >
          Confirm Simulated {side} Order
        </button>
      </form>

      {/* Open Positions */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          Open Positions ({paperState.positions.length})
        </div>
        {paperState.positions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-3 text-center text-slate-500">
            No open paper positions.
          </div>
        ) : (
          <div className="space-y-1.5">
            {paperState.positions.map((pos) => {
              const holdSec = Math.floor((Date.now() - pos.openedAt) / 1000);
              const holdStr =
                holdSec >= 3600
                  ? `${Math.floor(holdSec / 3600)}h ${Math.floor((holdSec % 3600) / 60)}m`
                  : `${Math.floor(holdSec / 60)}m ${holdSec % 60}s`;
              return (
                <div
                  key={pos.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 bg-white dark:bg-[#0B0F19] space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      <span
                        className={
                          pos.side === 'BUY'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {pos.side}
                      </span>{' '}
                      {pos.symbol} × {pos.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => closePaperPosition(pos.id)}
                      className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-red-500 hover:text-white text-[11px] font-medium cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex justify-between font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    <span>
                      Entry {pos.entryPrice.toFixed(precision)} → {pos.currentPrice.toFixed(precision)}
                    </span>
                    <span
                      className={`font-semibold ${
                        pos.unrealizedPnl >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {pos.unrealizedPnl >= 0 ? '+' : ''}${pos.unrealizedPnl.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono text-[10px] text-slate-400">
                    <span>
                      SL: {pos.stopLoss ?? '—'} · TP: {pos.takeProfit ?? '—'}
                    </span>
                    <span>{holdStr}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pending Orders */}
      {paperState.pendingOrders.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Pending Orders ({paperState.pendingOrders.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {paperState.pendingOrders.map((ord) => (
              <div
                key={ord.id}
                className="px-2.5 py-2 flex items-center justify-between bg-white dark:bg-[#0B0F19]"
              >
                <div className="font-mono text-[11px]">
                  <span className={ord.side === 'BUY' ? 'text-emerald-500' : 'text-red-500'}>
                    {ord.side} {ord.type}
                  </span>{' '}
                  {ord.symbol} × {ord.quantity} @ {ord.targetPrice}
                </div>
                <button
                  type="button"
                  onClick={() => cancelPaperPendingOrder(ord.id)}
                  title="Cancel Order"
                  className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
