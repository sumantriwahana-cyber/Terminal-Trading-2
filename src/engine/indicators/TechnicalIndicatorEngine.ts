import type {
  ComputedIndicatorResult,
  IndicatorInstanceConfig,
  SignalDirection,
} from '../../types/indicators';
import type { NormalizedCandle } from '../../types/market';
import { IndicatorRegistry } from './IndicatorRegistry';
import {
  calcAccumDist,
  calcADX,
  calcAroon,
  calcATR,
  calcAutoFibonacciLevels,
  calcAwesomeOscillator,
  calcBollingerBands,
  calcCCI,
  calcCMF,
  calcDEMA,
  calcDonchianChannels,
  calcEMA,
  calcHistoricalVolatility,
  calcHMA,
  calcIchimoku,
  calcKeltnerChannels,
  calcMACD,
  calcMFI,
  calcMomentum,
  calcOBV,
  calcParabolicSAR,
  calcPivotPoints,
  calcROC,
  calcRSI,
  calcSMA,
  calcStochastic,
  calcSupertrend,
  calcTEMA,
  calcTRIX,
  calcUltimateOscillator,
  calcVWAP,
  calcVWMA,
  calcWilliamsR,
  calcWMA,
} from './math';

function toPoints(candles: NormalizedCandle[], values: Array<number | null>) {
  const pts: Array<{ time: number; value: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      pts.push({ time: Math.floor(candles[i].timestamp / 1000), value: v });
    }
  }
  return pts;
}

function lastValid(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i--) {
    if (values[i] !== null && Number.isFinite(values[i]!)) return values[i]!;
  }
  return null;
}

export function computeIndicator(
  candles: NormalizedCandle[],
  config: IndicatorInstanceConfig
): ComputedIndicatorResult {
  const def = IndicatorRegistry.getDefinition(config.id);
  if (!def) {
    return {
      id: config.id,
      name: config.id,
      category: 'Trend',
      placement: 'overlay',
      status: 'ERROR',
      currentValue: null,
      signal: 'NEUTRAL',
      reason: 'Unknown indicator',
      series: [],
    };
  }

  const customEval = IndicatorRegistry.getCustomEvaluator(config.id);
  if (customEval) {
    return customEval(candles, config);
  }

  if (candles.length < 5) {
    return {
      id: def.id,
      name: def.name,
      category: def.category,
      placement: def.placement,
      status: 'INSUFFICIENT_DATA',
      currentValue: null,
      signal: 'NEUTRAL',
      reason: 'Insufficient candles',
      series: [],
    };
  }

  const closes = candles.map((c) => c.close);
  const lastClose = closes[closes.length - 1];
  const p = config.params;

  switch (config.id) {
    case 'ema_cross': {
      const fastP = p.fast ?? 9;
      const slowP = p.slow ?? 21;
      const fast = calcEMA(closes, fastP);
      const slow = calcEMA(closes, slowP);
      const fVal = lastValid(fast);
      const sVal = lastValid(slow);
      let signal: SignalDirection = 'NEUTRAL';
      let reason = `EMA ${fastP} = EMA ${slowP}`;
      if (fVal !== null && sVal !== null) {
        if (fVal > sVal) {
          signal = 'BUY';
          reason = `EMA ${fastP} (${fVal.toFixed(2)}) > EMA ${slowP} (${sVal.toFixed(2)})`;
        } else if (fVal < sVal) {
          signal = 'SELL';
          reason = `EMA ${fastP} (${fVal.toFixed(2)}) < EMA ${slowP} (${sVal.toFixed(2)})`;
        }
      }
      return {
        id: def.id,
        name: `EMA ${fastP}/${slowP}`,
        category: def.category,
        placement: def.placement,
        status: fVal !== null && sVal !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: fVal,
        secondaryValues: { slow: sVal },
        signal,
        reason,
        series: [
          { id: 'ema_fast', name: `EMA ${fastP}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, fast) },
          { id: 'ema_slow', name: `EMA ${slowP}`, color: '#F59E0B', lineWidth: config.lineWidth, points: toPoints(candles, slow) },
        ],
      };
    }

    case 'sma':
    case 'wma':
    case 'vwma':
    case 'hma':
    case 'dema':
    case 'tema': {
      const period = p.period ?? 20;
      const vals =
        config.id === 'sma'
          ? calcSMA(closes, period)
          : config.id === 'wma'
            ? calcWMA(closes, period)
            : config.id === 'vwma'
              ? calcVWMA(candles, period)
              : config.id === 'hma'
                ? calcHMA(closes, period)
                : config.id === 'dema'
                  ? calcDEMA(closes, period)
                  : calcTEMA(closes, period);
      const cur = lastValid(vals);
      const signal: SignalDirection =
        cur === null ? 'NEUTRAL' : lastClose > cur ? 'BUY' : lastClose < cur ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `${def.shortName} (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `Price ${lastClose > cur ? '>' : '<'} ${def.shortName}(${period})` : 'Insufficient bars',
        series: [{ id: def.id, name: `${def.shortName} ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'rsi': {
      const period = p.period ?? 14;
      const upper = p.upperExtreme ?? 78;
      const lower = p.lowerExtreme ?? 22;
      const vals = calcRSI(closes, period);
      const cur = lastValid(vals);
      let signal: SignalDirection = 'NEUTRAL';
      let reason = 'Neutral zone';
      if (cur !== null) {
        if (cur > 50 && cur < upper) {
          signal = 'BUY';
          reason = `RSI ${cur.toFixed(1)} > 50 (bullish momentum)`;
        } else if (cur < 50 && cur > lower) {
          signal = 'SELL';
          reason = `RSI ${cur.toFixed(1)} < 50 (bearish momentum)`;
        } else if (cur >= upper) {
          signal = 'NEUTRAL';
          reason = `RSI ${cur.toFixed(1)} overbought >= ${upper}`;
        } else {
          signal = 'NEUTRAL';
          reason = `RSI ${cur.toFixed(1)} oversold <= ${lower}`;
        }
      }
      return {
        id: def.id,
        name: `RSI (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason,
        series: [{ id: 'rsi', name: `RSI ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'macd': {
      const fast = p.fast ?? 12;
      const slow = p.slow ?? 26;
      const sigP = p.signal ?? 9;
      const { macd, signal: sig, histogram } = calcMACD(closes, fast, slow, sigP);
      const mVal = lastValid(macd);
      const sVal = lastValid(sig);
      const hVal = lastValid(histogram);
      let signal: SignalDirection = 'NEUTRAL';
      let reason = 'MACD neutral';
      if (mVal !== null && sVal !== null && hVal !== null) {
        if (mVal > sVal && hVal > 0) {
          signal = 'BUY';
          reason = 'MACD > Signal & positive histogram';
        } else if (mVal < sVal && hVal < 0) {
          signal = 'SELL';
          reason = 'MACD < Signal & negative histogram';
        }
      }
      const histPoints = histogram
        .map((v, i) =>
          v !== null
            ? {
                time: Math.floor(candles[i].timestamp / 1000),
                value: v,
                color: v >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)',
              }
            : null
        )
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return {
        id: def.id,
        name: `MACD (${fast},${slow},${sigP})`,
        category: def.category,
        placement: def.placement,
        status: mVal !== null && sVal !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: mVal,
        secondaryValues: { signal: sVal, histogram: hVal },
        signal,
        reason,
        series: [
          { id: 'macd_hist', name: 'Hist', color: '#10B981', lineWidth: 1, seriesType: 'histogram', points: histPoints },
          { id: 'macd_line', name: 'MACD', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, macd) },
          { id: 'macd_sig', name: 'Signal', color: '#F59E0B', lineWidth: 1, points: toPoints(candles, sig) },
        ],
      };
    }

    case 'supertrend': {
      const period = p.period ?? 10;
      const mult = p.mult ?? 3;
      const { line, dir } = calcSupertrend(candles, period, mult);
      const cur = lastValid(line);
      const d = dir[dir.length - 1];
      const signal: SignalDirection = d === 1 ? 'BUY' : d === -1 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `Supertrend (${period},${mult})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: d === 1 ? 'Price above Supertrend' : d === -1 ? 'Price below Supertrend' : 'Insufficient bars',
        series: [{ id: 'supertrend', name: 'Supertrend', color: d === 1 ? '#10B981' : '#EF4444', lineWidth: config.lineWidth, points: toPoints(candles, line) }],
      };
    }

    case 'ichimoku': {
      const { tenkan, kijun, senkouA, senkouB } = calcIchimoku(candles, p.tenkan ?? 9, p.kijun ?? 26, p.senkouB ?? 52);
      const t = lastValid(tenkan);
      const k = lastValid(kijun);
      const sa = lastValid(senkouA);
      const sb = lastValid(senkouB);
      let signal: SignalDirection = 'NEUTRAL';
      if (t !== null && k !== null && sa !== null && sb !== null) {
        if (lastClose > Math.max(sa, sb) && t >= k) signal = 'BUY';
        else if (lastClose < Math.min(sa, sb) && t <= k) signal = 'SELL';
      }
      return {
        id: def.id,
        name: def.shortName,
        category: def.category,
        placement: def.placement,
        status: t !== null && k !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: t,
        secondaryValues: { kijun: k },
        signal,
        reason: signal === 'BUY' ? 'Above Kumo & Tenkan >= Kijun' : signal === 'SELL' ? 'Below Kumo & Tenkan <= Kijun' : 'Inside Kumo / mixed',
        series: [
          { id: 'ichi_tenkan', name: 'Tenkan', color: '#3B82F6', lineWidth: 1, points: toPoints(candles, tenkan) },
          { id: 'ichi_kijun', name: 'Kijun', color: '#EF4444', lineWidth: 1, points: toPoints(candles, kijun) },
          { id: 'ichi_sa', name: 'Senkou A', color: '#10B981', lineWidth: 1, lineStyle: 'dashed', points: toPoints(candles, senkouA) },
          { id: 'ichi_sb', name: 'Senkou B', color: '#F59E0B', lineWidth: 1, lineStyle: 'dashed', points: toPoints(candles, senkouB) },
        ],
      };
    }

    case 'psar': {
      const { sar, isBull } = calcParabolicSAR(candles, p.step ?? 0.02, p.max ?? 0.2);
      const cur = lastValid(sar);
      const bull = isBull[isBull.length - 1];
      return {
        id: def.id,
        name: 'Parabolic SAR',
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal: bull ? 'BUY' : 'SELL',
        reason: bull ? 'SAR below price (bullish)' : 'SAR above price (bearish)',
        series: [{ id: 'psar', name: 'PSAR', color: config.color, lineWidth: 1, lineStyle: 'dotted', points: toPoints(candles, sar) }],
      };
    }

    case 'adx': {
      const period = p.period ?? 14;
      const threshold = p.threshold ?? 20;
      const { adx, plusDI, minusDI } = calcADX(candles, period);
      const a = lastValid(adx);
      const pdi = lastValid(plusDI);
      const mdi = lastValid(minusDI);
      let signal: SignalDirection = 'NEUTRAL';
      if (a !== null && pdi !== null && mdi !== null && a >= threshold) {
        signal = pdi > mdi ? 'BUY' : 'SELL';
      }
      return {
        id: def.id,
        name: `ADX (${period})`,
        category: def.category,
        placement: def.placement,
        status: a !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: a,
        secondaryValues: { plusDI: pdi, minusDI: mdi },
        signal,
        reason: a !== null ? `ADX ${a.toFixed(1)} (+DI ${pdi?.toFixed(1)} / -DI ${mdi?.toFixed(1)})` : 'Insufficient bars',
        series: [
          { id: 'adx', name: 'ADX', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, adx) },
          { id: 'pdi', name: '+DI', color: '#10B981', lineWidth: 1, points: toPoints(candles, plusDI) },
          { id: 'mdi', name: '-DI', color: '#EF4444', lineWidth: 1, points: toPoints(candles, minusDI) },
        ],
      };
    }

    case 'aroon': {
      const period = p.period ?? 14;
      const { aroonUp, aroonDown } = calcAroon(candles, period);
      const up = lastValid(aroonUp);
      const dn = lastValid(aroonDown);
      const signal: SignalDirection = up !== null && dn !== null ? (up > dn && up > 50 ? 'BUY' : dn > up && dn > 50 ? 'SELL' : 'NEUTRAL') : 'NEUTRAL';
      return {
        id: def.id,
        name: `Aroon (${period})`,
        category: def.category,
        placement: def.placement,
        status: up !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: up,
        secondaryValues: { down: dn },
        signal,
        reason: up !== null && dn !== null ? `Up ${up.toFixed(0)} / Down ${dn.toFixed(0)}` : 'Insufficient bars',
        series: [
          { id: 'aroon_up', name: 'Aroon Up', color: '#10B981', lineWidth: 1, points: toPoints(candles, aroonUp) },
          { id: 'aroon_dn', name: 'Aroon Down', color: '#EF4444', lineWidth: 1, points: toPoints(candles, aroonDown) },
        ],
      };
    }

    case 'stochastic': {
      const kP = p.k ?? 14;
      const dP = p.d ?? 3;
      const { k, d } = calcStochastic(candles, kP, dP);
      const kv = lastValid(k);
      const dv = lastValid(d);
      let signal: SignalDirection = 'NEUTRAL';
      if (kv !== null && dv !== null) {
        if (kv > dv && kv < 80) signal = 'BUY';
        else if (kv < dv && kv > 20) signal = 'SELL';
      }
      return {
        id: def.id,
        name: `Stoch (${kP},${dP})`,
        category: def.category,
        placement: def.placement,
        status: kv !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: kv,
        secondaryValues: { d: dv },
        signal,
        reason: kv !== null && dv !== null ? `%K ${kv.toFixed(1)} / %D ${dv.toFixed(1)}` : 'Insufficient bars',
        series: [
          { id: 'stoch_k', name: '%K', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, k) },
          { id: 'stoch_d', name: '%D', color: '#F59E0B', lineWidth: 1, points: toPoints(candles, d) },
        ],
      };
    }

    case 'cci': {
      const period = p.period ?? 20;
      const vals = calcCCI(candles, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 100 ? 'BUY' : cur < -100 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `CCI (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `CCI ${cur.toFixed(1)}` : 'Insufficient bars',
        series: [{ id: 'cci', name: `CCI ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'roc': {
      const period = p.period ?? 12;
      const vals = calcROC(closes, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 0 ? 'BUY' : cur < 0 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `ROC (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `ROC ${cur.toFixed(2)}%` : 'Insufficient bars',
        series: [{ id: 'roc', name: `ROC ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'momentum': {
      const period = p.period ?? 10;
      const vals = calcMomentum(closes, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 0 ? 'BUY' : cur < 0 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `MOM (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `MOM ${cur.toFixed(4)}` : 'Insufficient bars',
        series: [{ id: 'mom', name: `MOM ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'williams_r': {
      const period = p.period ?? 14;
      const vals = calcWilliamsR(candles, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > -50 && cur < -20 ? 'BUY' : cur < -50 && cur > -80 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `%R (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `%R ${cur.toFixed(1)}` : 'Insufficient bars',
        series: [{ id: 'wr', name: `%R ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'trix': {
      const period = p.period ?? 15;
      const vals = calcTRIX(closes, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 0 ? 'BUY' : cur < 0 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `TRIX (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `TRIX ${cur.toFixed(4)}%` : 'Insufficient bars',
        series: [{ id: 'trix', name: 'TRIX', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'awesome_osc': {
      const vals = calcAwesomeOscillator(candles);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 0 ? 'BUY' : cur < 0 ? 'SELL' : 'NEUTRAL';
      const pts = vals
        .map((v, i) =>
          v !== null
            ? { time: Math.floor(candles[i].timestamp / 1000), value: v, color: v >= 0 ? '#10B981' : '#EF4444' }
            : null
        )
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return {
        id: def.id,
        name: 'AO',
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `AO ${cur.toFixed(4)}` : 'Insufficient bars',
        series: [{ id: 'ao', name: 'AO', color: config.color, lineWidth: 1, seriesType: 'histogram', points: pts }],
      };
    }

    case 'ultimate_osc': {
      const vals = calcUltimateOscillator(candles, p.p1 ?? 7, p.p2 ?? 14, p.p3 ?? 28);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 55 ? 'BUY' : cur < 45 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: 'Ultimate Osc',
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `UO ${cur.toFixed(1)}` : 'Insufficient bars',
        series: [{ id: 'uo', name: 'UO', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'bollinger': {
      const period = p.period ?? 20;
      const mult = p.mult ?? 2;
      const { upper, middle, lower } = calcBollingerBands(closes, period, mult);
      const u = lastValid(upper);
      const m = lastValid(middle);
      const l = lastValid(lower);
      const signal: SignalDirection = m === null ? 'NEUTRAL' : lastClose > m ? 'BUY' : lastClose < m ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `BB (${period},${mult})`,
        category: def.category,
        placement: def.placement,
        status: m !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: m,
        secondaryValues: { upper: u, lower: l },
        signal,
        reason: m !== null ? `Close ${lastClose > m ? 'above' : 'below'} BB mid` : 'Insufficient bars',
        series: [
          { id: 'bb_up', name: 'BB Upper', color: config.color, lineWidth: 1, points: toPoints(candles, upper) },
          { id: 'bb_mid', name: 'BB Mid', color: '#94A3B8', lineWidth: 1, lineStyle: 'dashed', points: toPoints(candles, middle) },
          { id: 'bb_lo', name: 'BB Lower', color: config.color, lineWidth: 1, points: toPoints(candles, lower) },
        ],
      };
    }

    case 'keltner': {
      const { upper, middle, lower } = calcKeltnerChannels(candles, p.emaPeriod ?? 20, p.atrPeriod ?? 10, p.mult ?? 2);
      const m = lastValid(middle);
      const signal: SignalDirection = m === null ? 'NEUTRAL' : lastClose > m ? 'BUY' : lastClose < m ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: 'Keltner',
        category: def.category,
        placement: def.placement,
        status: m !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: m,
        signal,
        reason: m !== null ? `Close ${lastClose > m ? 'above' : 'below'} KC mid` : 'Insufficient bars',
        series: [
          { id: 'kc_up', name: 'KC Upper', color: config.color, lineWidth: 1, points: toPoints(candles, upper) },
          { id: 'kc_mid', name: 'KC Mid', color: '#94A3B8', lineWidth: 1, lineStyle: 'dashed', points: toPoints(candles, middle) },
          { id: 'kc_lo', name: 'KC Lower', color: config.color, lineWidth: 1, points: toPoints(candles, lower) },
        ],
      };
    }

    case 'donchian': {
      const period = p.period ?? 20;
      const { upper, middle, lower } = calcDonchianChannels(candles, period);
      const m = lastValid(middle);
      const signal: SignalDirection = m === null ? 'NEUTRAL' : lastClose > m ? 'BUY' : lastClose < m ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `Donchian (${period})`,
        category: def.category,
        placement: def.placement,
        status: m !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: m,
        signal,
        reason: m !== null ? `Mid ${m.toFixed(2)}` : 'Insufficient bars',
        series: [
          { id: 'dc_up', name: 'DC Upper', color: config.color, lineWidth: 1, points: toPoints(candles, upper) },
          { id: 'dc_lo', name: 'DC Lower', color: config.color, lineWidth: 1, points: toPoints(candles, lower) },
        ],
      };
    }

    case 'atr': {
      const period = p.period ?? 14;
      const vals = calcATR(candles, period);
      const cur = lastValid(vals);
      return {
        id: def.id,
        name: `ATR (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal: 'NEUTRAL',
        reason: cur !== null ? `Volatility ATR ${cur.toFixed(4)}` : 'Insufficient bars',
        series: [{ id: 'atr', name: `ATR ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'stddev': {
      const period = p.period ?? 20;
      const { stdDev } = calcBollingerBands(closes, period, 2);
      const cur = lastValid(stdDev);
      return {
        id: def.id,
        name: `StdDev (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal: 'NEUTRAL',
        reason: cur !== null ? `StdDev ${cur.toFixed(4)}` : 'Insufficient bars',
        series: [{ id: 'stddev', name: `StdDev ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, stdDev) }],
      };
    }

    case 'hist_vol': {
      const period = p.period ?? 20;
      const vals = calcHistoricalVolatility(closes, period);
      const cur = lastValid(vals);
      return {
        id: def.id,
        name: `Hist Vol (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal: 'NEUTRAL',
        reason: cur !== null ? `Annualized HV ${cur.toFixed(1)}%` : 'Insufficient bars',
        series: [{ id: 'hv', name: `HV ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'vwap': {
      const vals = calcVWAP(candles);
      const cur = vals[vals.length - 1];
      const signal: SignalDirection = lastClose > cur ? 'BUY' : lastClose < cur ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: 'VWAP',
        category: def.category,
        placement: def.placement,
        status: 'READY',
        currentValue: cur,
        signal,
        reason: lastClose > cur ? 'Price above VWAP' : 'Price below VWAP',
        series: [{ id: 'vwap', name: 'VWAP', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'obv': {
      const vals = calcOBV(candles);
      const sma = calcSMA(vals, 14);
      const cur = vals[vals.length - 1];
      const ref = lastValid(sma);
      const signal: SignalDirection = ref !== null ? (cur > ref ? 'BUY' : cur < ref ? 'SELL' : 'NEUTRAL') : 'NEUTRAL';
      return {
        id: def.id,
        name: 'OBV',
        category: def.category,
        placement: def.placement,
        status: 'READY',
        currentValue: cur,
        signal,
        reason: ref !== null ? `OBV ${cur > ref ? '>' : '<'} OBV SMA(14)` : 'Ready',
        series: [{ id: 'obv', name: 'OBV', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'mfi': {
      const period = p.period ?? 14;
      const vals = calcMFI(candles, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 50 && cur < 80 ? 'BUY' : cur < 50 && cur > 20 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `MFI (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `MFI ${cur.toFixed(1)}` : 'Insufficient bars',
        series: [{ id: 'mfi', name: `MFI ${period}`, color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'ad_line': {
      const vals = calcAccumDist(candles);
      const sma = calcSMA(vals, 14);
      const cur = vals[vals.length - 1];
      const ref = lastValid(sma);
      const signal: SignalDirection = ref !== null ? (cur > ref ? 'BUY' : 'SELL') : 'NEUTRAL';
      return {
        id: def.id,
        name: 'A/D Line',
        category: def.category,
        placement: def.placement,
        status: 'READY',
        currentValue: cur,
        signal,
        reason: ref !== null ? `A/D ${cur > ref ? 'accumulation' : 'distribution'}` : 'Ready',
        series: [{ id: 'ad', name: 'A/D', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'cmf': {
      const period = p.period ?? 20;
      const vals = calcCMF(candles, period);
      const cur = lastValid(vals);
      const signal: SignalDirection = cur === null ? 'NEUTRAL' : cur > 0.05 ? 'BUY' : cur < -0.05 ? 'SELL' : 'NEUTRAL';
      return {
        id: def.id,
        name: `CMF (${period})`,
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal,
        reason: cur !== null ? `CMF ${cur.toFixed(3)}` : 'Insufficient bars',
        series: [{ id: 'cmf', name: 'CMF', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, vals) }],
      };
    }

    case 'vol_osc': {
      const vols = candles.map((c) => c.volume);
      const fast = calcEMA(vols, p.fast ?? 5);
      const slow = calcEMA(vols, p.slow ?? 20);
      const osc = vols.map((_, i) =>
        fast[i] !== null && slow[i] !== null && slow[i]! > 0 ? ((fast[i]! - slow[i]!) / slow[i]!) * 100 : null
      );
      const cur = lastValid(osc);
      return {
        id: def.id,
        name: 'Vol Osc',
        category: def.category,
        placement: def.placement,
        status: cur !== null ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: cur,
        signal: 'NEUTRAL',
        reason: cur !== null ? `VolOsc ${cur.toFixed(1)}%` : 'Insufficient bars',
        series: [{ id: 'vol_osc', name: 'VolOsc', color: config.color, lineWidth: config.lineWidth, points: toPoints(candles, osc) }],
      };
    }

    case 'pivots': {
      const levels = calcPivotPoints(candles);
      const pp = levels.find((l) => l.label === 'PP')?.price ?? null;
      const signal: SignalDirection = pp !== null ? (lastClose > pp ? 'BUY' : lastClose < pp ? 'SELL' : 'NEUTRAL') : 'NEUTRAL';
      return {
        id: def.id,
        name: 'Pivot Points',
        category: def.category,
        placement: def.placement,
        status: levels.length > 0 ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: pp,
        signal,
        reason: pp !== null ? `Close ${lastClose > pp ? 'above' : 'below'} PP` : 'Insufficient bars',
        series: [],
        priceLevels: levels,
      };
    }

    case 'fibonacci': {
      const levels = calcAutoFibonacciLevels(candles, p.lookback ?? 80);
      return {
        id: def.id,
        name: 'Auto Fibonacci',
        category: def.category,
        placement: def.placement,
        status: levels.length > 0 ? 'READY' : 'INSUFFICIENT_DATA',
        currentValue: levels[2]?.price ?? null,
        signal: 'NEUTRAL',
        reason: levels.length > 0 ? `${levels.length} retracement levels` : 'Insufficient bars',
        series: [],
        priceLevels: levels,
      };
    }

    default:
      return {
        id: def.id,
        name: def.name,
        category: def.category,
        placement: def.placement,
        status: 'ERROR',
        currentValue: null,
        signal: 'NEUTRAL',
        reason: 'Unsupported indicator',
        series: [],
      };
  }
}

export class TechnicalIndicatorEngine {
  private cache = new Map<string, ComputedIndicatorResult[]>();

  computeAll(
    candles: NormalizedCandle[],
    configs: IndicatorInstanceConfig[],
    cacheKey?: string
  ): ComputedIndicatorResult[] {
    const enabled = configs.filter((c) => c.enabled);
    if (cacheKey && candles.length > 0) {
      const last = candles[candles.length - 1];
      const sig = `${cacheKey}:${candles.length}:${last.timestamp}:${last.close}:${enabled
        .map((e) => `${e.id}:${JSON.stringify(e.params)}`)
        .join('|')}`;
      const hit = this.cache.get(sig);
      if (hit) return hit;
      const res = enabled.map((cfg) => computeIndicator(candles, cfg));
      if (this.cache.size > 40) this.cache.clear();
      this.cache.set(sig, res);
      return res;
    }
    return enabled.map((cfg) => computeIndicator(candles, cfg));
  }
}

export const technicalIndicatorEngine = new TechnicalIndicatorEngine();
