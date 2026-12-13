import type { ConfluenceAnalysis } from '../../types/indicators';
import type { AlertBannerEvent, AlertConditionType, PriceAlert } from '../../types/trading';
import { notificationManager } from '../notifications/NotificationManager';

export function isPriceLevelAlert(type: AlertConditionType): boolean {
  return (
    type === 'PRICE_ABOVE' ||
    type === 'PRICE_BELOW' ||
    type === 'CROSSING_UP' ||
    type === 'CROSSING_DOWN'
  );
}

export const PriceAlertEvaluator = {
  evaluateTick(
    alerts: PriceAlert[],
    symbol: string,
    currentPrice: number,
    changePct?: number | null,
    confluence?: ConfluenceAnalysis | null
  ): {
    updatedAlerts: PriceAlert[];
    triggeredEvents: AlertBannerEvent[];
  } {
    const triggeredEvents: AlertBannerEvent[] = [];
    const updatedAlerts = alerts.map((alert) => {
      if (!alert.enabled || alert.triggered || alert.symbol !== symbol) {
        return alert;
      }

      const prevPrice = alert.lastEvaluatedPrice;
      let fired = false;
      let msg = '';

      switch (alert.type) {
        case 'PRICE_ABOVE':
          if (currentPrice >= alert.targetValue) {
            fired = true;
            msg = `${symbol} rose above ${alert.targetValue} (Current: ${currentPrice})`;
          }
          break;
        case 'PRICE_BELOW':
          if (currentPrice <= alert.targetValue) {
            fired = true;
            msg = `${symbol} dropped below ${alert.targetValue} (Current: ${currentPrice})`;
          }
          break;
        case 'CROSSING_UP':
          if (prevPrice !== undefined && prevPrice < alert.targetValue && currentPrice >= alert.targetValue) {
            fired = true;
            msg = `${symbol} crossed UP ${alert.targetValue}`;
          }
          break;
        case 'CROSSING_DOWN':
          if (prevPrice !== undefined && prevPrice > alert.targetValue && currentPrice <= alert.targetValue) {
            fired = true;
            msg = `${symbol} crossed DOWN ${alert.targetValue}`;
          }
          break;
        case 'PCT_CHANGE':
          if (changePct !== undefined && changePct !== null && Math.abs(changePct) >= Math.abs(alert.targetValue)) {
            fired = true;
            msg = `${symbol} moved ${changePct > 0 ? '+' : ''}${changePct.toFixed(2)}% (Threshold: ${alert.targetValue}%)`;
          }
          break;
        case 'STRONG_BUY':
          if (confluence && confluence.symbol === symbol && confluence.signal === 'STRONG BUY') {
            fired = true;
            msg = `${symbol} triggered STRONG BUY confluence (${confluence.agreementScore}%)`;
          }
          break;
        case 'STRONG_SELL':
          if (confluence && confluence.symbol === symbol && confluence.signal === 'STRONG SELL') {
            fired = true;
            msg = `${symbol} triggered STRONG SELL confluence (${confluence.agreementScore}%)`;
          }
          break;
        case 'RSI_THRESHOLD': {
          const rsiRow = confluence?.breakdown.find((b) => b.id === 'rsi');
          const rsiVal = rsiRow ? Number(rsiRow.currentValue) : NaN;
          if (Number.isFinite(rsiVal)) {
            if ((alert.targetValue >= 50 && rsiVal >= alert.targetValue) || (alert.targetValue < 50 && rsiVal <= alert.targetValue)) {
              fired = true;
              msg = `${symbol} RSI reached ${rsiVal.toFixed(1)} (Target: ${alert.targetValue})`;
            }
          }
          break;
        }
        case 'MACD_CROSSOVER': {
          const macdRow = confluence?.breakdown.find((b) => b.id === 'macd');
          if (macdRow && (macdRow.signal === 'BUY' || macdRow.signal === 'SELL')) {
            fired = true;
            msg = `${symbol} MACD crossover ${macdRow.signal}`;
          }
          break;
        }
      }

      if (fired) {
        const now = Date.now();
        if (alert.type === 'STRONG_BUY') notificationManager.playSound('STRONG_BUY');
        else if (alert.type === 'STRONG_SELL') notificationManager.playSound('STRONG_SELL');
        else notificationManager.playSound('PRICE_ALERT');

        triggeredEvents.push({
          id: `evt_${alert.id}_${now}`,
          alertId: alert.id,
          symbol,
          message: alert.label ? `${alert.label}: ${msg}` : msg,
          type: alert.type,
          price: currentPrice,
          timestamp: now,
        });

        return {
          ...alert,
          triggered: true,
          triggeredAt: now,
          lastEvaluatedPrice: currentPrice,
        };
      }

      return {
        ...alert,
        lastEvaluatedPrice: currentPrice,
      };
    });

    return { updatedAlerts, triggeredEvents };
  },
};
