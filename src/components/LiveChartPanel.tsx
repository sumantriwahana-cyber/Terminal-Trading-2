import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import { BellPlus, Cpu, Layers, RefreshCw } from 'lucide-react';
import { ALL_TIMEFRAMES, createCustomInstrument } from '../config/instruments';
import { isPriceLevelAlert } from '../engine/alerts/PriceAlertManager';
import { CandleBuilder, getCandleCountdown } from '../engine/data/CandleBuilder';
import { marketDataProviderManager } from '../engine/data/MarketDataProviderManager';
import { toHeikinAshi } from '../engine/indicators/math';
import { technicalIndicatorEngine } from '../engine/indicators/TechnicalIndicatorEngine';
import { ConfluenceSignalEngine, signalHistoryManager } from '../engine/signals/ConfluenceSignalEngine';
import { marketSimulator } from '../engine/simulator/MarketSimulator';
import { useTerminalStore, type ChartPanelConfig } from '../store/useTerminalStore';
import type { DataStatus, NormalizedCandle, ProviderId, Timeframe } from '../types/market';
import { StatusTag } from './StatusTag';

interface LiveChartPanelProps {
  panel: ChartPanelConfig;
  isActive: boolean;
  compact?: boolean;
}

export const LiveChartPanel: React.FC<LiveChartPanelProps> = ({ panel, isActive, compact = false }) => {
  const theme = useTerminalStore((s) => s.theme);
  const instruments = useTerminalStore((s) => s.instruments);
  const alerts = useTerminalStore((s) => s.alerts);
  const simulatorConfig = useTerminalStore((s) => s.simulatorConfig);
  const crosshairSyncTime = useTerminalStore((s) => s.crosshairSyncTime);
  const crosshairSourcePanelId = useTerminalStore((s) => s.crosshairSourcePanelId);
  const syncCrosshair = useTerminalStore((s) => s.syncCrosshair);

  const setActivePanelId = useTerminalStore((s) => s.setActivePanelId);
  const setPanelSymbol = useTerminalStore((s) => s.setPanelSymbol);
  const setPanelTimeframe = useTerminalStore((s) => s.setPanelTimeframe);
  const updatePanelConfig = useTerminalStore((s) => s.updatePanelConfig);
  const setPanelRuntime = useTerminalStore((s) => s.setPanelRuntime);
  const broadcastCrosshair = useTerminalStore((s) => s.broadcastCrosshair);
  const ingestTick = useTerminalStore((s) => s.ingestTick);
  const createAlert = useTerminalStore((s) => s.createAlert);
  const setRightTab = useTerminalStore((s) => s.setRightTab);

  const instrument = useMemo(
    () => instruments.find((i) => i.symbol === panel.symbol) ?? createCustomInstrument(panel.symbol),
    [instruments, panel.symbol]
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick', Time> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram', Time> | null>(null);
  const indicatorSeriesRef = useRef<ISeriesApi<SeriesType, Time>[]>([]);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const candlesRef = useRef<NormalizedCandle[]>([]);
  const isApplyingExternalCrosshairRef = useRef(false);

  const [candles, setCandles] = useState<NormalizedCandle[]>([]);
  const [status, setStatus] = useState<DataStatus>('CONNECTING');
  const [provider, setProvider] = useState<ProviderId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aggregatedNote, setAggregatedNote] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() => getCandleCountdown(panel.timeframe).formatted);
  const [hoverBar, setHoverBar] = useState<NormalizedCandle | null>(null);
  const [bidAsk, setBidAsk] = useState<{ bid?: number; ask?: number }>({});
  const [reloadNonce, setReloadNonce] = useState(0);

  const useSim = panel.useSimulator || simulatorConfig.enabled;

  // 1. Initialize Lightweight Chart once per panel mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0B0F19' : '#FFFFFF' },
        textColor: isDark ? '#94A3B8' : '#475569',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(226, 232, 240, 0.7)' },
        horzLines: { color: isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(226, 232, 240, 0.7)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#3B82F6', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#3B82F6', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: isDark ? '#1E293B' : '#E2E8F0',
      },
      timeScale: {
        borderColor: isDark ? '#1E293B' : '#E2E8F0',
        timeVisible: true,
        secondsVisible: panel.timeframe === 'M1' || panel.timeframe === 'M2' || panel.timeframe === 'M3',
      },
    });

    const cSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderUpColor: '#10B981',
      borderDownColor: '#EF4444',
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
      priceFormat: {
        type: 'price',
        precision: instrument.precision,
        minMove: Math.pow(10, -instrument.precision),
      },
    });

    const vSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume_scale',
    });
    chart.priceScale('volume_scale').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chart.subscribeCrosshairMove((param) => {
      if (isApplyingExternalCrosshairRef.current) return;
      if (param.time !== undefined && typeof param.time === 'number') {
        const match = candlesRef.current.find((c) => Math.floor(c.timestamp / 1000) === param.time);
        setHoverBar(match ?? null);
        broadcastCrosshair(panel.id, param.time);
      } else {
        setHoverBar(null);
        broadcastCrosshair(panel.id, null);
      }
    });

    chartRef.current = chart;
    candleSeriesRef.current = cSeries;
    volumeSeriesRef.current = vSeries;

    return () => {
      indicatorSeriesRef.current = [];
      priceLinesRef.current = [];
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [panel.id]);

  // 2. Sync Theme & Precision Options without recreating chart
  useEffect(() => {
    const chart = chartRef.current;
    const cSeries = candleSeriesRef.current;
    if (!chart || !cSeries) return;
    const isDark = theme === 'dark';
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0B0F19' : '#FFFFFF' },
        textColor: isDark ? '#94A3B8' : '#475569',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(226, 232, 240, 0.7)' },
        horzLines: { color: isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(226, 232, 240, 0.7)' },
      },
      rightPriceScale: { borderColor: isDark ? '#1E293B' : '#E2E8F0' },
      timeScale: {
        borderColor: isDark ? '#1E293B' : '#E2E8F0',
        secondsVisible: panel.timeframe === 'M1' || panel.timeframe === 'M2' || panel.timeframe === 'M3',
      },
    });
    cSeries.applyOptions({
      priceFormat: {
        type: 'price',
        precision: instrument.precision,
        minMove: Math.pow(10, -instrument.precision),
      },
    });
  }, [theme, instrument.precision, panel.timeframe]);

  // 3. Crosshair synchronization from other panels (no fabricated candles!)
  useEffect(() => {
    if (!syncCrosshair || crosshairSourcePanelId === panel.id) return;
    const chart = chartRef.current;
    const cSeries = candleSeriesRef.current;
    if (!chart || !cSeries) return;

    isApplyingExternalCrosshairRef.current = true;
    try {
      if (crosshairSyncTime === null || candlesRef.current.length === 0) {
        chart.clearCrosshairPosition();
        setHoverBar(null);
      } else {
        // Find nearest existing bar timestamp
        let nearest = candlesRef.current[0];
        let minDiff = Math.abs(Math.floor(nearest.timestamp / 1000) - crosshairSyncTime);
        for (const c of candlesRef.current) {
          const diff = Math.abs(Math.floor(c.timestamp / 1000) - crosshairSyncTime);
          if (diff < minDiff) {
            minDiff = diff;
            nearest = c;
          }
        }
        const t = Math.floor(nearest.timestamp / 1000) as Time;
        chart.setCrosshairPosition(nearest.close, t, cSeries);
        setHoverBar(nearest);
      }
    } finally {
      isApplyingExternalCrosshairRef.current = false;
    }
  }, [crosshairSyncTime, crosshairSourcePanelId, syncCrosshair, panel.id]);

  // 4. Candle Countdown Ticker
  useEffect(() => {
    setCountdown(getCandleCountdown(panel.timeframe).formatted);
    const timer = setInterval(() => {
      setCountdown(getCandleCountdown(panel.timeframe).formatted);
    }, 1000);
    return () => clearInterval(timer);
  }, [panel.timeframe]);

  // 5. Historical Load + Live Stream / Simulator Subscription
  useEffect(() => {
    let active = true;
    let unsubLive: (() => void) | null = null;
    let simTimer: ReturnType<typeof setInterval> | null = null;

    const applySeriesSnapshot = (list: NormalizedCandle[]) => {
      candlesRef.current = list;
      setCandles(list);

      const displayBars = panel.chartType === 'heikin_ashi' ? toHeikinAshi(list) : list;
      candleSeriesRef.current?.setData(
        displayBars.map((c) => ({
          time: Math.floor(c.timestamp / 1000) as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      volumeSeriesRef.current?.setData(
        panel.showVolume
          ? list.map((c) => ({
              time: Math.floor(c.timestamp / 1000) as Time,
              value: c.volume,
              color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
            }))
          : []
      );
      chartRef.current?.timeScale().fitContent();
    };

    const handleIncomingTick = (tick: import('../types/market').NormalizedTick) => {
      if (!active) return;
      const result = CandleBuilder.applyTick(candlesRef.current, tick, panel.timeframe, instrument);
      if (!result) return;

      const list = [...candlesRef.current];
      if (result.isNewBar) {
        if (result.closedCandle && list.length > 0) {
          list[list.length - 1] = result.closedCandle;
        }
        list.push(result.updatedCandle);
        if (list.length > 500) list.shift();
      } else {
        list[list.length - 1] = result.updatedCandle;
      }

      candlesRef.current = list;
      setCandles(list);
      setBidAsk({ bid: tick.bid, ask: tick.ask });

      // Incremental chart update (no full setData redraw!)
      const barForChart =
        panel.chartType === 'heikin_ashi'
          ? toHeikinAshi(list.slice(-3)).pop()!
          : result.updatedCandle;

      candleSeriesRef.current?.update({
        time: Math.floor(barForChart.timestamp / 1000) as Time,
        open: barForChart.open,
        high: barForChart.high,
        low: barForChart.low,
        close: barForChart.close,
      });

      if (panel.showVolume) {
        volumeSeriesRef.current?.update({
          time: Math.floor(result.updatedCandle.timestamp / 1000) as Time,
          value: result.updatedCandle.volume,
          color:
            result.updatedCandle.close >= result.updatedCandle.open
              ? 'rgba(16, 185, 129, 0.35)'
              : 'rgba(239, 68, 68, 0.35)',
        });
      }

      // Compute confluence on bar close or LIVE mode
      const shouldEvalConfluence = panel.confluenceMode === 'LIVE' || result.isNewBar;
      const confluence = shouldEvalConfluence
        ? ConfluenceSignalEngine.evaluate(panel.symbol, panel.timeframe, list, panel.indicators, {
            mode: panel.confluenceMode,
            adjustCorrelationWeights: panel.adjustCorrelationWeights,
          })
        : undefined;

      if (confluence) {
        signalHistoryManager.recordIfChanged(confluence);
      }

      ingestTick(tick, confluence);
      setPanelRuntime(panel.id, {
        lastPrice: tick.lastPrice,
        bid: tick.bid,
        ask: tick.ask,
        status: tick.dataStatus,
        provider: tick.dataSource,
        ...(confluence ? { confluence } : {}),
      });
    };

    const boot = async () => {
      setErrorMsg(null);
      setAggregatedNote(null);

      if (useSim) {
        setStatus('SIMULATED');
        setProvider('simulator');
        marketSimulator.updateConfig({
          symbol: instrument.symbol,
          startingPrice:
            candlesRef.current[candlesRef.current.length - 1]?.close ??
            (instrument.assetClass === 'Forex' ? 1.085 : instrument.symbol === 'XAUUSD' ? 2650 : simulatorConfig.startingPrice),
        });
        const simBars = marketSimulator.generateHistoricalCandles(instrument, panel.timeframe, 220);
        if (!active) return;
        applySeriesSnapshot(simBars);
        const confluence = ConfluenceSignalEngine.evaluate(
          panel.symbol,
          panel.timeframe,
          simBars,
          panel.indicators,
          { mode: panel.confluenceMode, adjustCorrelationWeights: panel.adjustCorrelationWeights }
        );
        setPanelRuntime(panel.id, {
          status: 'SIMULATED',
          provider: 'simulator',
          lastPrice: simBars[simBars.length - 1]?.close,
          confluence,
        });

        if (simulatorConfig.running || panel.useSimulator) {
          const intervalMs = Math.max(120, Math.round(simulatorConfig.tickIntervalMs / simulatorConfig.speedMultiplier));
          simTimer = setInterval(() => {
            if (!active) return;
            const tick = marketSimulator.nextTick(instrument);
            handleIncomingTick(tick);
          }, intervalMs);
        }
        return;
      }

      // Real Market Data Mode
      setStatus('CONNECTING');
      setPanelRuntime(panel.id, { status: 'CONNECTING', error: undefined });

      try {
        const res = await marketDataProviderManager.fetchHistoricalWithFailover(
          instrument,
          panel.timeframe,
          300
        );
        if (!active) return;

        setStatus(res.status);
        setProvider(res.provider);
        setErrorMsg(res.error ?? null);
        setAggregatedNote(
          res.aggregated ? `Aggregated from ${res.sourceTimeframe}` : null
        );
        applySeriesSnapshot(res.candles);

        const lastBar = res.candles[res.candles.length - 1];
        const confluence = ConfluenceSignalEngine.evaluate(
          panel.symbol,
          panel.timeframe,
          res.candles,
          panel.indicators,
          { mode: panel.confluenceMode, adjustCorrelationWeights: panel.adjustCorrelationWeights }
        );
        signalHistoryManager.recordIfChanged(confluence);

        setPanelRuntime(panel.id, {
          status: res.status,
          provider: res.provider,
          lastPrice: lastBar?.close,
          aggregatedNote: res.aggregated ? `Aggregated from ${res.sourceTimeframe}` : undefined,
          error: res.error,
          confluence,
        });

        unsubLive = marketDataProviderManager.subscribeLiveUpdates({
          id: panel.id,
          instrument,
          timeframe: panel.timeframe,
          primaryProvider: res.provider,
          onTick: handleIncomingTick,
          onStatus: (nextStatus, nextProv, msg) => {
            if (!active) return;
            setStatus(nextStatus);
            setProvider(nextProv);
            setErrorMsg(msg ?? null);
            setPanelRuntime(panel.id, { status: nextStatus, provider: nextProv, error: msg });
          },
        });
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to fetch market data';
        setStatus('ERROR');
        setErrorMsg(msg);
        setPanelRuntime(panel.id, { status: 'ERROR', error: msg });
      }
    };

    void boot();

    return () => {
      active = false;
      if (unsubLive) unsubLive();
      if (simTimer) clearInterval(simTimer);
    };
  }, [
    panel.id,
    panel.symbol,
    panel.timeframe,
    panel.chartType,
    panel.showVolume,
    panel.useSimulator,
    simulatorConfig.enabled,
    simulatorConfig.running,
    simulatorConfig.tickIntervalMs,
    simulatorConfig.speedMultiplier,
    simulatorConfig.regime,
    simulatorConfig.volatility,
    reloadNonce,
  ]);

  // 6. Compute & Render Indicators + Alert Lines + Bid/Ask Lines
  const computedIndicators = useMemo(() => {
    return technicalIndicatorEngine.computeAll(
      candles,
      panel.indicators,
      `${panel.id}:${panel.symbol}:${panel.timeframe}`
    );
  }, [candles, panel.indicators, panel.id, panel.symbol, panel.timeframe]);

  const confluence = useMemo(() => {
    if (candles.length === 0) return null;
    return ConfluenceSignalEngine.evaluate(
      panel.symbol,
      panel.timeframe,
      candles,
      panel.indicators,
      { mode: panel.confluenceMode, adjustCorrelationWeights: panel.adjustCorrelationWeights }
    );
  }, [candles, panel.symbol, panel.timeframe, panel.indicators, panel.confluenceMode, panel.adjustCorrelationWeights]);

  useEffect(() => {
    if (confluence) {
      setPanelRuntime(panel.id, { confluence });
    }
  }, [confluence, panel.id, setPanelRuntime]);

  // Update Indicator Series on Lightweight Chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    // Remove previously attached indicator series
    for (const oldSeries of indicatorSeriesRef.current) {
      try {
        chart.removeSeries(oldSeries);
      } catch {}
    }
    indicatorSeriesRef.current = [];

    let nextOscPaneIndex = 1;

    for (const ind of computedIndicators) {
      if (ind.series.length === 0) continue;
      const paneIndex = ind.placement === 'overlay' ? 0 : nextOscPaneIndex++;

      for (const s of ind.series) {
        if (s.points.length === 0) continue;
        try {
          if (s.seriesType === 'histogram') {
            const hist = chart.addSeries(
              HistogramSeries,
              {
                priceLineVisible: false,
                lastValueVisible: false,
              },
              paneIndex
            );
            hist.setData(
              s.points.map((pt) => ({
                time: pt.time as Time,
                value: pt.value,
                color: pt.color,
              }))
            );
            indicatorSeriesRef.current.push(hist);
          } else {
            const line = chart.addSeries(
              LineSeries,
              {
                color: s.color,
                lineWidth: Math.min(4, Math.max(1, s.lineWidth)) as 1 | 2 | 3 | 4,
                lineStyle:
                  s.lineStyle === 'dashed'
                    ? LineStyle.Dashed
                    : s.lineStyle === 'dotted'
                      ? LineStyle.Dotted
                      : LineStyle.Solid,
                priceLineVisible: false,
                lastValueVisible: ind.placement === 'oscillator',
              },
              paneIndex
            );
            line.setData(s.points.map((pt) => ({ time: pt.time as Time, value: pt.value })));
            indicatorSeriesRef.current.push(line);
          }
        } catch {
          // Safely ignore transient pane index errors during chart teardown
        }
      }
    }
  }, [computedIndicators]);

  // Update Price Lines (Alerts, Bid/Ask, Pivots/Fib levels)
  useEffect(() => {
    const cSeries = candleSeriesRef.current;
    if (!cSeries) return;

    for (const line of priceLinesRef.current) {
      try {
        cSeries.removePriceLine(line);
      } catch {}
    }
    priceLinesRef.current = [];

    // Bid / Ask lines
    if (panel.showBidAsk) {
      if (bidAsk.bid !== undefined) {
        priceLinesRef.current.push(
          cSeries.createPriceLine({
            price: bidAsk.bid,
            color: '#10B981',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: false,
            title: 'BID',
          })
        );
      }
      if (bidAsk.ask !== undefined) {
        priceLinesRef.current.push(
          cSeries.createPriceLine({
            price: bidAsk.ask,
            color: '#EF4444',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: false,
            title: 'ASK',
          })
        );
      }
    }

    // Indicator structure price levels (Pivots / Auto Fibonacci)
    for (const ind of computedIndicators) {
      if (!ind.priceLevels) continue;
      for (const lvl of ind.priceLevels) {
        priceLinesRef.current.push(
          cSeries.createPriceLine({
            price: lvl.price,
            color: lvl.color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: lvl.label,
          })
        );
      }
    }

    // Chart Alert Lines
    if (panel.showAlertLines) {
      const symbolAlerts = alerts.filter(
        (a) => a.symbol === panel.symbol && a.enabled && !a.triggered && isPriceLevelAlert(a.type)
      );
      for (const al of symbolAlerts) {
        priceLinesRef.current.push(
          cSeries.createPriceLine({
            price: al.targetValue,
            color: al.type === 'PRICE_BELOW' || al.type === 'CROSSING_DOWN' ? '#EF4444' : '#F59E0B',
            lineWidth: 1,
            lineStyle: LineStyle.LargeDashed,
            axisLabelVisible: true,
            title: `ALERT ${al.type === 'PRICE_BELOW' || al.type === 'CROSSING_DOWN' ? '↓' : '↑'} ${al.label}`,
          })
        );
      }
    }
  }, [alerts, panel.symbol, panel.showAlertLines, panel.showBidAsk, bidAsk, computedIndicators]);

  const activeBar = hoverBar ?? candles[candles.length - 1] ?? null;

  const handleQuickAlert = () => {
    const price = activeBar?.close;
    if (!price) return;
    createAlert({
      symbol: panel.symbol,
      type: 'CROSSING_UP',
      targetValue: price,
      label: `Quick ${panel.symbol}`,
    });
    setRightTab('alerts');
  };

  return (
    <div
      onClick={() => setActivePanelId(panel.id)}
      className={`flex flex-col rounded-lg border bg-white dark:bg-[#0B0F19] overflow-hidden transition-colors min-h-0 ${
        isActive
          ? 'border-blue-500/80'
          : 'border-slate-200 dark:border-slate-800/90'
      }`}
    >
      {/* Chart Panel Toolbar */}
      <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1523] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <select
            aria-label="Chart Symbol"
            value={panel.symbol}
            onChange={(e) => setPanelSymbol(panel.id, e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
          >
            {instruments.map((inst) => (
              <option key={inst.symbol} value={inst.symbol}>
                {inst.symbol}
              </option>
            ))}
          </select>

          <select
            aria-label="Chart Timeframe"
            value={panel.timeframe}
            onChange={(e) => setPanelTimeframe(panel.id, e.target.value as Timeframe)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            {ALL_TIMEFRAMES.map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              updatePanelConfig(panel.id, {
                chartType: panel.chartType === 'candlestick' ? 'heikin_ashi' : 'candlestick',
              });
            }}
            title="Toggle Candlestick / Heikin Ashi"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Layers className="h-3 w-3" />
            {panel.chartType === 'heikin_ashi' ? 'HA' : 'Candles'}
          </button>

          <StatusTag status={useSim ? 'SIMULATED' : status} />

          {!compact && provider && (
            <span className="hidden sm:inline font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
              {provider}
            </span>
          )}

          {aggregatedNote && (
            <span className="hidden md:inline text-[10px] text-amber-600 dark:text-amber-400">
              {aggregatedNote}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {confluence && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActivePanelId(panel.id);
                setRightTab('signals');
              }}
              className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                confluence.signal === 'STRONG BUY'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : confluence.signal === 'STRONG SELL'
                    ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {confluence.signal} · {confluence.agreementScore}%
            </button>
          )}

          <span
            title="Active Candle Countdown (UTC)"
            className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300 bg-slate-200/70 dark:bg-slate-800/80 px-1.5 py-0.5 rounded"
          >
            {countdown}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleQuickAlert();
            }}
            title="Create Alert at Current Price"
            className="p-1 rounded text-slate-500 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <BellPlus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              updatePanelConfig(panel.id, { useSimulator: !panel.useSimulator });
            }}
            title="Toggle Offline Tick Simulator for this Chart"
            className={`p-1 rounded cursor-pointer ${
              panel.useSimulator
                ? 'text-blue-500 bg-blue-500/15'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setReloadNonce((n) => n + 1);
            }}
            title="Reload Chart Data"
            className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* OHLCV Readout Strip */}
      <div className="px-2.5 py-1 border-b border-slate-100 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
        {activeBar ? (
          <div className="flex flex-wrap items-center gap-3">
            <span>
              O <strong className="text-slate-900 dark:text-slate-200">{activeBar.open.toFixed(instrument.precision)}</strong>
            </span>
            <span>
              H <strong className="text-emerald-600 dark:text-emerald-400">{activeBar.high.toFixed(instrument.precision)}</strong>
            </span>
            <span>
              L <strong className="text-red-600 dark:text-red-400">{activeBar.low.toFixed(instrument.precision)}</strong>
            </span>
            <span>
              C <strong className="text-slate-900 dark:text-slate-200">{activeBar.close.toFixed(instrument.precision)}</strong>
            </span>
            <span>
              V <strong className="text-slate-800 dark:text-slate-300">{activeBar.volume.toFixed(2)}</strong>
            </span>
            {bidAsk.bid !== undefined && bidAsk.ask !== undefined && (
              <span className="hidden sm:inline">
                Bid/Ask{' '}
                <strong className="text-slate-900 dark:text-slate-200">
                  {bidAsk.bid.toFixed(instrument.precision)} / {bidAsk.ask.toFixed(instrument.precision)}
                </strong>
              </span>
            )}
          </div>
        ) : (
          <span>Loading OHLCV stream...</span>
        )}

        {errorMsg && (
          <span className="text-amber-600 dark:text-amber-400 truncate max-w-xs">{errorMsg}</span>
        )}
      </div>

      {/* Chart Canvas Container */}
      <div className="relative flex-1 min-h-[240px]">
        <div ref={containerRef} className="absolute inset-0 w-full h-full" />
        {candles.length === 0 && status === 'ERROR' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/90 dark:bg-[#0B0F19]/90 p-4 text-center">
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {errorMsg || 'Market data unavailable for this instrument'}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="px-3 py-1.5 rounded-md bg-slate-800 text-xs font-medium text-white hover:bg-slate-700 cursor-pointer"
              >
                Retry Connection
              </button>
              <button
                type="button"
                onClick={() => updatePanelConfig(panel.id, { useSimulator: true })}
                className="px-3 py-1.5 rounded-md bg-blue-600 text-xs font-medium text-white hover:bg-blue-500 cursor-pointer"
              >
                Run Offline Simulator
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
