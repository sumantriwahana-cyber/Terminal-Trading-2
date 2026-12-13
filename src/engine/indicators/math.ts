import type { NormalizedCandle } from '../../types/market';

export function calcSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function calcEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calcWMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let weightedSum = 0;
    for (let j = 0; j < period; j++) {
      weightedSum += values[i - j] * (period - j);
    }
    out[i] = weightedSum / denom;
  }
  return out;
}

export function calcVWMA(candles: NormalizedCandle[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (period <= 0 || candles.length < period) return out;
  for (let i = period - 1; i < candles.length; i++) {
    let pv = 0;
    let vol = 0;
    for (let j = 0; j < period; j++) {
      const c = candles[i - j];
      const v = c.volume > 0 ? c.volume : 1;
      pv += c.close * v;
      vol += v;
    }
    out[i] = vol > 0 ? pv / vol : candles[i].close;
  }
  return out;
}

export function calcDEMA(values: number[], period: number): Array<number | null> {
  const ema1 = calcEMA(values, period);
  const compact1 = ema1.map((v) => v ?? 0);
  const ema2 = calcEMA(compact1, period);
  return values.map((_, i) => {
    const e1 = ema1[i];
    const e2 = ema2[i];
    if (e1 === null || e2 === null || i < period * 2 - 2) return null;
    return 2 * e1 - e2;
  });
}

export function calcTEMA(values: number[], period: number): Array<number | null> {
  const ema1 = calcEMA(values, period);
  const ema2 = calcEMA(ema1.map((v) => v ?? 0), period);
  const ema3 = calcEMA(ema2.map((v) => v ?? 0), period);
  return values.map((_, i) => {
    const e1 = ema1[i];
    const e2 = ema2[i];
    const e3 = ema3[i];
    if (e1 === null || e2 === null || e3 === null || i < period * 3 - 3) return null;
    return 3 * e1 - 3 * e2 + e3;
  });
}

export function calcHMA(values: number[], period: number): Array<number | null> {
  if (period < 2 || values.length < period) return new Array(values.length).fill(null);
  const half = Math.max(1, Math.floor(period / 2));
  const sqrtP = Math.max(1, Math.round(Math.sqrt(period)));
  const wmaHalf = calcWMA(values, half);
  const wmaFull = calcWMA(values, period);
  const diff = values.map((_, i) => {
    const h = wmaHalf[i];
    const f = wmaFull[i];
    return h !== null && f !== null ? 2 * h - f : 0;
  });
  const hma = calcWMA(diff, sqrtP);
  return hma.map((v, i) => (i < period + sqrtP - 2 ? null : v));
}

export function calcRSI(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period || period <= 0) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calcMACD(
  values: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): {
  macd: Array<number | null>;
  signal: Array<number | null>;
  histogram: Array<number | null>;
} {
  const fastEma = calcEMA(values, fastPeriod);
  const slowEma = calcEMA(values, slowPeriod);
  const macd: Array<number | null> = values.map((_, i) => {
    const f = fastEma[i];
    const s = slowEma[i];
    return f !== null && s !== null ? f - s : null;
  });

  const validStart = macd.findIndex((v) => v !== null);
  const signal: Array<number | null> = new Array(values.length).fill(null);
  const histogram: Array<number | null> = new Array(values.length).fill(null);

  if (validStart !== -1) {
    const macdSlice = macd.slice(validStart).map((v) => v ?? 0);
    const sigSlice = calcEMA(macdSlice, signalPeriod);
    for (let i = 0; i < sigSlice.length; i++) {
      const idx = validStart + i;
      signal[idx] = sigSlice[i];
      if (sigSlice[i] !== null && macd[idx] !== null) {
        histogram[idx] = macd[idx]! - sigSlice[i]!;
      }
    }
  }
  return { macd, signal, histogram };
}

export function calcTrueRange(candles: NormalizedCandle[]): number[] {
  return candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prevClose = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  });
}

export function calcATR(candles: NormalizedCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length < period) return out;
  const tr = calcTrueRange(candles);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  let atr = sum / period;
  out[period - 1] = atr;
  for (let i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}

export function calcBollingerBands(
  values: number[],
  period = 20,
  mult = 2
): {
  upper: Array<number | null>;
  middle: Array<number | null>;
  lower: Array<number | null>;
  stdDev: Array<number | null>;
} {
  const middle = calcSMA(values, period);
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);
  const stdDev: Array<number | null> = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i++) {
    const mean = middle[i];
    if (mean === null) continue;
    let sqSum = 0;
    for (let j = 0; j < period; j++) {
      const d = values[i - j] - mean;
      sqSum += d * d;
    }
    const sd = Math.sqrt(sqSum / period);
    stdDev[i] = sd;
    upper[i] = mean + mult * sd;
    lower[i] = mean - mult * sd;
  }
  return { upper, middle, lower, stdDev };
}

export function calcKeltnerChannels(
  candles: NormalizedCandle[],
  emaPeriod = 20,
  atrPeriod = 10,
  mult = 2
) {
  const closes = candles.map((c) => c.close);
  const middle = calcEMA(closes, emaPeriod);
  const atr = calcATR(candles, atrPeriod);
  const upper = closes.map((_, i) => (middle[i] !== null && atr[i] !== null ? middle[i]! + mult * atr[i]! : null));
  const lower = closes.map((_, i) => (middle[i] !== null && atr[i] !== null ? middle[i]! - mult * atr[i]! : null));
  return { upper, middle, lower };
}

export function calcDonchianChannels(candles: NormalizedCandle[], period = 20) {
  const upper: Array<number | null> = new Array(candles.length).fill(null);
  const lower: Array<number | null> = new Array(candles.length).fill(null);
  const middle: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = 0; j < period; j++) {
      hi = Math.max(hi, candles[i - j].high);
      lo = Math.min(lo, candles[i - j].low);
    }
    upper[i] = hi;
    lower[i] = lo;
    middle[i] = (hi + lo) / 2;
  }
  return { upper, middle, lower };
}

export function calcStochastic(candles: NormalizedCandle[], kPeriod = 14, dPeriod = 3) {
  const k: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = 0; j < kPeriod; j++) {
      hi = Math.max(hi, candles[i - j].high);
      lo = Math.min(lo, candles[i - j].low);
    }
    k[i] = hi === lo ? 50 : ((candles[i].close - lo) / (hi - lo)) * 100;
  }
  const d = calcSMA(k.map((v) => v ?? 50), dPeriod).map((v, i) => (i < kPeriod + dPeriod - 2 ? null : v));
  return { k, d };
}

export function calcCCI(candles: NormalizedCandle[], period = 20): Array<number | null> {
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  const smaTp = calcSMA(tp, period);
  const out: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    const mean = smaTp[i]!;
    let mad = 0;
    for (let j = 0; j < period; j++) mad += Math.abs(tp[i - j] - mean);
    mad /= period;
    out[i] = mad === 0 ? 0 : (tp[i] - mean) / (0.015 * mad);
  }
  return out;
}

export function calcROC(values: number[], period = 12): Array<number | null> {
  return values.map((v, i) => {
    if (i < period || values[i - period] === 0) return null;
    return ((v - values[i - period]) / values[i - period]) * 100;
  });
}

export function calcMomentum(values: number[], period = 10): Array<number | null> {
  return values.map((v, i) => (i < period ? null : v - values[i - period]));
}

export function calcWilliamsR(candles: NormalizedCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = 0; j < period; j++) {
      hi = Math.max(hi, candles[i - j].high);
      lo = Math.min(lo, candles[i - j].low);
    }
    out[i] = hi === lo ? -50 : ((hi - candles[i].close) / (hi - lo)) * -100;
  }
  return out;
}

export function calcTRIX(values: number[], period = 15): Array<number | null> {
  const ema1 = calcEMA(values, period);
  const ema2 = calcEMA(ema1.map((v) => v ?? 0), period);
  const ema3 = calcEMA(ema2.map((v) => v ?? 0), period);
  return values.map((_, i) => {
    if (i < period * 3 || ema3[i] === null || ema3[i - 1] === null || ema3[i - 1] === 0) return null;
    return ((ema3[i]! - ema3[i - 1]!) / ema3[i - 1]!) * 100;
  });
}

export function calcAwesomeOscillator(candles: NormalizedCandle[]): Array<number | null> {
  const mid = candles.map((c) => (c.high + c.low) / 2);
  const sma5 = calcSMA(mid, 5);
  const sma34 = calcSMA(mid, 34);
  return candles.map((_, i) => (sma5[i] !== null && sma34[i] !== null ? sma5[i]! - sma34[i]! : null));
}

export function calcUltimateOscillator(candles: NormalizedCandle[], p1 = 7, p2 = 14, p3 = 28): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= p3) return out;
  const bp: number[] = [0];
  const tr: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const prevClose = candles[i - 1].close;
    const minLow = Math.min(candles[i].low, prevClose);
    const maxHigh = Math.max(candles[i].high, prevClose);
    bp.push(candles[i].close - minLow);
    tr.push(maxHigh - minLow);
  }
  for (let i = p3; i < candles.length; i++) {
    const avg = (len: number) => {
      let sBp = 0;
      let sTr = 0;
      for (let j = 0; j < len; j++) {
        sBp += bp[i - j];
        sTr += tr[i - j];
      }
      return sTr === 0 ? 0 : sBp / sTr;
    };
    out[i] = (100 * (4 * avg(p1) + 2 * avg(p2) + avg(p3))) / 7;
  }
  return out;
}

export function calcADX(candles: NormalizedCandle[], period = 14) {
  const len = candles.length;
  const adx: Array<number | null> = new Array(len).fill(null);
  const plusDI: Array<number | null> = new Array(len).fill(null);
  const minusDI: Array<number | null> = new Array(len).fill(null);
  if (len < period * 2) return { adx, plusDI, minusDI };

  const tr = calcTrueRange(candles);
  const dmPlus: number[] = [0];
  const dmMinus: number[] = [0];
  for (let i = 1; i < len; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    dmPlus.push(up > down && up > 0 ? up : 0);
    dmMinus.push(down > up && down > 0 ? down : 0);
  }

  let trSmooth = 0;
  let plusSmooth = 0;
  let minusSmooth = 0;
  for (let i = 1; i <= period; i++) {
    trSmooth += tr[i];
    plusSmooth += dmPlus[i];
    minusSmooth += dmMinus[i];
  }

  const dx: number[] = new Array(len).fill(0);
  for (let i = period; i < len; i++) {
    if (i > period) {
      trSmooth = trSmooth - trSmooth / period + tr[i];
      plusSmooth = plusSmooth - plusSmooth / period + dmPlus[i];
      minusSmooth = minusSmooth - minusSmooth / period + dmMinus[i];
    }
    const pdi = trSmooth === 0 ? 0 : (100 * plusSmooth) / trSmooth;
    const mdi = trSmooth === 0 ? 0 : (100 * minusSmooth) / trSmooth;
    plusDI[i] = pdi;
    minusDI[i] = mdi;
    dx[i] = pdi + mdi === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / (pdi + mdi);
  }

  let adxVal = 0;
  for (let i = period; i < period * 2; i++) adxVal += dx[i];
  adxVal /= period;
  adx[period * 2 - 1] = adxVal;
  for (let i = period * 2; i < len; i++) {
    adxVal = (adxVal * (period - 1) + dx[i]) / period;
    adx[i] = adxVal;
  }
  return { adx, plusDI, minusDI };
}

export function calcAroon(candles: NormalizedCandle[], period = 14) {
  const aroonUp: Array<number | null> = new Array(candles.length).fill(null);
  const aroonDown: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = period; i < candles.length; i++) {
    let hiIdx = i;
    let loIdx = i;
    for (let j = i - period; j <= i; j++) {
      if (candles[j].high >= candles[hiIdx].high) hiIdx = j;
      if (candles[j].low <= candles[loIdx].low) loIdx = j;
    }
    aroonUp[i] = ((period - (i - hiIdx)) / period) * 100;
    aroonDown[i] = ((period - (i - loIdx)) / period) * 100;
  }
  return { aroonUp, aroonDown };
}

export function calcSupertrend(candles: NormalizedCandle[], period = 10, mult = 3) {
  const atr = calcATR(candles, period);
  const line: Array<number | null> = new Array(candles.length).fill(null);
  const dir: Array<1 | -1 | null> = new Array(candles.length).fill(null);
  if (candles.length < period) return { line, dir };

  let prevUpper = 0;
  let prevLower = 0;
  let prevDir: 1 | -1 = 1;

  for (let i = period - 1; i < candles.length; i++) {
    const a = atr[i];
    if (a === null) continue;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    let upper = hl2 + mult * a;
    let lower = hl2 - mult * a;

    if (i > period - 1) {
      const prevClose = candles[i - 1].close;
      upper = upper < prevUpper || prevClose > prevUpper ? upper : prevUpper;
      lower = lower > prevLower || prevClose < prevLower ? lower : prevLower;
    }

    let curDir: 1 | -1 = prevDir;
    if (candles[i].close > prevUpper && prevUpper > 0) curDir = 1;
    else if (candles[i].close < prevLower && prevLower > 0) curDir = -1;

    line[i] = curDir === 1 ? lower : upper;
    dir[i] = curDir;
    prevUpper = upper;
    prevLower = lower;
    prevDir = curDir;
  }
  return { line, dir };
}

export function calcParabolicSAR(candles: NormalizedCandle[], step = 0.02, max = 0.2) {
  const sar: Array<number | null> = new Array(candles.length).fill(null);
  const isBull: Array<boolean> = new Array(candles.length).fill(true);
  if (candles.length < 3) return { sar, isBull };

  let bull = candles[1].close >= candles[0].close;
  let af = step;
  let ep = bull ? candles[0].high : candles[0].low;
  let currentSar = bull ? candles[0].low : candles[0].high;
  sar[0] = currentSar;
  isBull[0] = bull;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    currentSar = currentSar + af * (ep - currentSar);
    if (bull) {
      if (c.low < currentSar) {
        bull = false;
        currentSar = ep;
        ep = c.low;
        af = step;
      } else {
        if (c.high > ep) {
          ep = c.high;
          af = Math.min(max, af + step);
        }
      }
    } else {
      if (c.high > currentSar) {
        bull = true;
        currentSar = ep;
        ep = c.high;
        af = step;
      } else {
        if (c.low < ep) {
          ep = c.low;
          af = Math.min(max, af + step);
        }
      }
    }
    sar[i] = currentSar;
    isBull[i] = bull;
  }
  return { sar, isBull };
}

export function calcIchimoku(candles: NormalizedCandle[], tenkanP = 9, kijunP = 26, senkouBP = 52) {
  const midHighLow = (idx: number, p: number): number | null => {
    if (idx < p - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = 0; j < p; j++) {
      hi = Math.max(hi, candles[idx - j].high);
      lo = Math.min(lo, candles[idx - j].low);
    }
    return (hi + lo) / 2;
  };
  const tenkan = candles.map((_, i) => midHighLow(i, tenkanP));
  const kijun = candles.map((_, i) => midHighLow(i, kijunP));
  const senkouA = candles.map((_, i) => (tenkan[i] !== null && kijun[i] !== null ? (tenkan[i]! + kijun[i]!) / 2 : null));
  const senkouB = candles.map((_, i) => midHighLow(i, senkouBP));
  return { tenkan, kijun, senkouA, senkouB };
}

export function calcOBV(candles: NormalizedCandle[]): number[] {
  const out: number[] = [0];
  for (let i = 1; i < candles.length; i++) {
    const prev = out[i - 1];
    if (candles[i].close > candles[i - 1].close) out.push(prev + candles[i].volume);
    else if (candles[i].close < candles[i - 1].close) out.push(prev - candles[i].volume);
    else out.push(prev);
  }
  return out;
}

export function calcMFI(candles: NormalizedCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  for (let i = period; i < candles.length; i++) {
    let posFlow = 0;
    let negFlow = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const mf = tp[j] * (candles[j].volume || 1);
      if (tp[j] > tp[j - 1]) posFlow += mf;
      else if (tp[j] < tp[j - 1]) negFlow += mf;
    }
    out[i] = negFlow === 0 ? 100 : 100 - 100 / (1 + posFlow / negFlow);
  }
  return out;
}

export function calcAccumDist(candles: NormalizedCandle[]): number[] {
  const out: number[] = [];
  let sum = 0;
  for (const c of candles) {
    const range = c.high - c.low;
    const mfm = range === 0 ? 0 : (c.close - c.low - (c.high - c.close)) / range;
    sum += mfm * (c.volume || 1);
    out.push(sum);
  }
  return out;
}

export function calcCMF(candles: NormalizedCandle[], period = 20): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let mfvSum = 0;
    let volSum = 0;
    for (let j = 0; j < period; j++) {
      const c = candles[i - j];
      const range = c.high - c.low;
      const mfm = range === 0 ? 0 : (c.close - c.low - (c.high - c.close)) / range;
      const v = c.volume || 1;
      mfvSum += mfm * v;
      volSum += v;
    }
    out[i] = volSum === 0 ? 0 : mfvSum / volSum;
  }
  return out;
}

export function calcVWAP(candles: NormalizedCandle[]): number[] {
  let cumPV = 0;
  let cumV = 0;
  return candles.map((c) => {
    const tp = (c.high + c.low + c.close) / 3;
    const v = c.volume > 0 ? c.volume : 1;
    cumPV += tp * v;
    cumV += v;
    return cumPV / cumV;
  });
}

export function calcHistoricalVolatility(values: number[], period = 20): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  const logRet: number[] = [0];
  for (let i = 1; i < values.length; i++) {
    logRet.push(values[i - 1] > 0 ? Math.log(values[i] / values[i - 1]) : 0);
  }
  for (let i = period; i < values.length; i++) {
    let mean = 0;
    for (let j = 0; j < period; j++) mean += logRet[i - j];
    mean /= period;
    let sq = 0;
    for (let j = 0; j < period; j++) sq += (logRet[i - j] - mean) ** 2;
    out[i] = Math.sqrt(sq / period) * Math.sqrt(252) * 100;
  }
  return out;
}

export function toHeikinAshi(candles: NormalizedCandle[]): NormalizedCandle[] {
  if (candles.length === 0) return [];
  const out: NormalizedCandle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      ...c,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      lastPrice: haClose,
    });
  }
  return out;
}

export function calcPivotPoints(candles: NormalizedCandle[]) {
  if (candles.length < 2) return [];
  const ref = candles[candles.length - 2];
  const pp = (ref.high + ref.low + ref.close) / 3;
  const r1 = 2 * pp - ref.low;
  const s1 = 2 * pp - ref.high;
  const r2 = pp + (ref.high - ref.low);
  const s2 = pp - (ref.high - ref.low);
  return [
    { price: r2, label: 'R2', color: '#EF4444' },
    { price: r1, label: 'R1', color: '#F87171' },
    { price: pp, label: 'PP', color: '#F59E0B' },
    { price: s1, label: 'S1', color: '#34D399' },
    { price: s2, label: 'S2', color: '#10B981' },
  ];
}

export function calcAutoFibonacciLevels(candles: NormalizedCandle[], lookback = 80) {
  const slice = candles.slice(-Math.min(candles.length, lookback));
  if (slice.length < 10) return [];
  let hi = -Infinity;
  let lo = Infinity;
  let hiIdx = 0;
  let loIdx = 0;
  slice.forEach((c, idx) => {
    if (c.high > hi) {
      hi = c.high;
      hiIdx = idx;
    }
    if (c.low < lo) {
      lo = c.low;
      loIdx = idx;
    }
  });
  const diff = hi - lo;
  if (diff <= 0) return [];
  const uptrend = loIdx < hiIdx;
  const ratios = [0.236, 0.382, 0.5, 0.618, 0.786];
  return ratios.map((r) => ({
    price: uptrend ? hi - diff * r : lo + diff * r,
    label: `Fib ${(r * 100).toFixed(1)}%`,
    color: '#A855F7',
  }));
}
