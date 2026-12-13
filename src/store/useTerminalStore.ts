import { create } from 'zustand';
import {
  createCustomInstrument,
  DEFAULT_INSTRUMENTS,
} from '../config/instruments';
import { PriceAlertEvaluator } from '../engine/alerts/PriceAlertManager';
import { createDefaultIndicatorConfigs } from '../engine/indicators/IndicatorRegistry';
import { notificationManager } from '../engine/notifications/NotificationManager';
import { persistenceManager } from '../engine/persistence/PersistenceManager';
import { DEFAULT_SIMULATOR_CONFIG } from '../engine/simulator/MarketSimulator';
import {
  createInitialPaperState,
  PaperTradingEngine,
  type PaperTradingState,
} from '../engine/trading/PaperTradingEngine';
import type {
  ConfluenceAnalysis,
  ConfluenceMode,
  IndicatorInstanceConfig,
} from '../types/indicators';
import type {
  AssetClass,
  DataStatus,
  InstrumentDefinition,
  NormalizedTick,
  ProviderId,
  Timeframe,
  WatchlistCategory,
  WatchlistQuote,
} from '../types/market';
import type {
  AlertBannerEvent,
  AlertConditionType,
  PaperOrderRequest,
  PriceAlert,
  SimulatorConfig,
} from '../types/trading';

export type LayoutMode = 'single' | 'dual_vertical' | 'dual_horizontal' | 'quad';
export type RightPanelTab = 'signals' | 'indicators' | 'alerts' | 'trade' | 'portfolio';
export type WatchlistSortBy = 'default' | 'change' | 'volatility' | 'signal';

export interface ChartPanelConfig {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  chartType: 'candlestick' | 'heikin_ashi';
  showVolume: boolean;
  showBidAsk: boolean;
  showAlertLines: boolean;
  confluenceMode: ConfluenceMode;
  adjustCorrelationWeights: boolean;
  useSimulator: boolean;
  indicators: IndicatorInstanceConfig[];
}

export interface PanelRuntimeSnapshot {
  status: DataStatus;
  provider: ProviderId | null;
  error?: string;
  aggregatedNote?: string;
  lastPrice?: number;
  bid?: number;
  ask?: number;
  confluence?: ConfluenceAnalysis;
}

function createDefaultPanel(id: string, symbol: string, timeframe: Timeframe): ChartPanelConfig {
  return {
    id,
    symbol,
    timeframe,
    chartType: 'candlestick',
    showVolume: true,
    showBidAsk: true,
    showAlertLines: true,
    confluenceMode: 'CLOSED_CANDLE',
    adjustCorrelationWeights: true,
    useSimulator: false,
    indicators: createDefaultIndicatorConfigs(),
  };
}

interface PersistedLayoutSettings {
  theme: 'dark' | 'light';
  layout: LayoutMode;
  syncSymbol: boolean;
  syncTimeframe: boolean;
  syncCrosshair: boolean;
  panels: ChartPanelConfig[];
}

const DEFAULT_PERSISTED_LAYOUT: PersistedLayoutSettings = {
  theme: 'dark',
  layout: 'single',
  syncSymbol: false,
  syncTimeframe: false,
  syncCrosshair: true,
  panels: [
    createDefaultPanel('panel-1', 'BTCUSDT', 'M15'),
    createDefaultPanel('panel-2', 'ETHUSDT', 'H1'),
    createDefaultPanel('panel-3', 'EURUSD', 'H1'),
    createDefaultPanel('panel-4', 'XAUUSD', 'H4'),
  ],
};

function loadInitialLayout(): PersistedLayoutSettings {
  const saved = persistenceManager.loadSyncLocal<Partial<PersistedLayoutSettings>>('layout_v1', {});
  return {
    theme: saved.theme === 'light' ? 'light' : 'dark',
    layout: saved.layout ?? 'single',
    syncSymbol: Boolean(saved.syncSymbol),
    syncTimeframe: Boolean(saved.syncTimeframe),
    syncCrosshair: saved.syncCrosshair !== undefined ? Boolean(saved.syncCrosshair) : true,
    panels:
      Array.isArray(saved.panels) && saved.panels.length === 4
        ? saved.panels.map((p, idx) => ({
            ...DEFAULT_PERSISTED_LAYOUT.panels[idx],
            ...p,
            indicators:
              Array.isArray(p.indicators) && p.indicators.length > 0
                ? p.indicators
                : createDefaultIndicatorConfigs(),
          }))
        : DEFAULT_PERSISTED_LAYOUT.panels,
  };
}

const initialLayout = loadInitialLayout();

interface TerminalStore {
  // Appearance & Layout
  theme: 'dark' | 'light';
  layout: LayoutMode;
  activePanelId: string;
  panels: ChartPanelConfig[];
  panelRuntime: Record<string, PanelRuntimeSnapshot>;
  syncSymbol: boolean;
  syncTimeframe: boolean;
  syncCrosshair: boolean;
  crosshairSyncTime: number | null;
  crosshairSourcePanelId: string | null;

  // Navigation & Drawer State
  watchlistOpen: boolean;
  rightPanelOpen: boolean;
  overviewOpen: boolean;
  rightTab: RightPanelTab;
  providerModalOpen: boolean;
  simulatorModalOpen: boolean;

  // Watchlist & Quotes
  instruments: InstrumentDefinition[];
  favorites: string[];
  quotes: Record<string, WatchlistQuote>;
  watchlistCategory: WatchlistCategory | 'All' | 'Favorites';
  watchlistSearch: string;
  watchlistSortBy: WatchlistSortBy;

  // Alerts & Sound
  alerts: PriceAlert[];
  bannerEvents: AlertBannerEvent[];
  highlightedSymbol: string | null;
  soundMuted: boolean;
  soundVolume: number;

  // Paper Trading
  paperState: PaperTradingState;

  // Simulator
  simulatorConfig: SimulatorConfig;

  // Actions
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  setLayout: (layout: LayoutMode) => void;
  setActivePanelId: (id: string) => void;
  setPanelSymbol: (panelId: string, symbol: string) => void;
  setPanelTimeframe: (panelId: string, timeframe: Timeframe) => void;
  updatePanelConfig: (panelId: string, patch: Partial<ChartPanelConfig>) => void;
  togglePanelIndicator: (panelId: string, indicatorId: string) => void;
  updatePanelIndicator: (
    panelId: string,
    indicatorId: string,
    patch: Partial<IndicatorInstanceConfig>
  ) => void;
  setPanelRuntime: (panelId: string, patch: Partial<PanelRuntimeSnapshot>) => void;

  setSyncSymbol: (val: boolean) => void;
  setSyncTimeframe: (val: boolean) => void;
  setSyncCrosshair: (val: boolean) => void;
  setIndependentMode: () => void;
  broadcastCrosshair: (panelId: string, timeSec: number | null) => void;

  setWatchlistOpen: (open: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setOverviewOpen: (open: boolean) => void;
  setRightTab: (tab: RightPanelTab) => void;
  setProviderModalOpen: (open: boolean) => void;
  setSimulatorModalOpen: (open: boolean) => void;

  addInstrument: (symbol: string, assetClass?: AssetClass) => void;
  removeInstrument: (symbol: string) => void;
  toggleFavorite: (symbol: string) => void;
  setWatchlistCategory: (cat: WatchlistCategory | 'All' | 'Favorites') => void;
  setWatchlistSearch: (q: string) => void;
  setWatchlistSortBy: (s: WatchlistSortBy) => void;
  ingestTick: (tick: NormalizedTick, confluence?: ConfluenceAnalysis | null) => void;
  setQuote: (symbol: string, quote: Partial<WatchlistQuote>) => void;

  createAlert: (input: {
    symbol: string;
    type: AlertConditionType;
    targetValue: number;
    label?: string;
  }) => void;
  toggleAlert: (id: string) => void;
  deleteAlert: (id: string) => void;
  resetAlertTrigger: (id: string) => void;
  dismissBanner: (id: string) => void;
  setSoundMuted: (muted: boolean) => void;
  setSoundVolume: (vol: number) => void;

  placePaperOrder: (req: PaperOrderRequest) => { ok: boolean; error?: string };
  closePaperPosition: (positionId: string) => void;
  cancelPaperPendingOrder: (orderId: string) => void;
  setPaperInitialBalance: (amount: number) => void;
  resetPaperAccount: (initialBalance?: number) => void;

  updateSimulatorConfig: (patch: Partial<SimulatorConfig>) => void;
  setSimulatorForActivePanel: (enabled: boolean) => void;
}

function saveLayoutState(state: Pick<TerminalStore, 'theme' | 'layout' | 'syncSymbol' | 'syncTimeframe' | 'syncCrosshair' | 'panels'>) {
  persistenceManager.saveSyncLocal<PersistedLayoutSettings>('layout_v1', {
    theme: state.theme,
    layout: state.layout,
    syncSymbol: state.syncSymbol,
    syncTimeframe: state.syncTimeframe,
    syncCrosshair: state.syncCrosshair,
    panels: state.panels,
  });
}

export const useTerminalStore = create<TerminalStore>((set, get) => ({
  theme: initialLayout.theme,
  layout: initialLayout.layout,
  activePanelId: 'panel-1',
  panels: initialLayout.panels,
  panelRuntime: {},
  syncSymbol: initialLayout.syncSymbol,
  syncTimeframe: initialLayout.syncTimeframe,
  syncCrosshair: initialLayout.syncCrosshair,
  crosshairSyncTime: null,
  crosshairSourcePanelId: null,

  watchlistOpen: true,
  rightPanelOpen: true,
  overviewOpen: true,
  rightTab: 'signals',
  providerModalOpen: false,
  simulatorModalOpen: false,

  instruments: persistenceManager.loadSyncLocal<InstrumentDefinition[]>('instruments_v1', DEFAULT_INSTRUMENTS),
  favorites: persistenceManager.loadSyncLocal<string[]>('favorites_v1', ['BTCUSDT', 'ETHUSDT', 'EURUSD', 'XAUUSD', 'NAS100']),
  quotes: {},
  watchlistCategory: 'All',
  watchlistSearch: '',
  watchlistSortBy: 'default',

  alerts: persistenceManager.loadSyncLocal<PriceAlert[]>('alerts_v1', []),
  bannerEvents: [],
  highlightedSymbol: null,
  soundMuted: persistenceManager.loadSyncLocal<boolean>('sound_muted_v1', false),
  soundVolume: persistenceManager.loadSyncLocal<number>('sound_vol_v1', 0.45),

  paperState: persistenceManager.loadSyncLocal<PaperTradingState>(
    'paper_trading_v1',
    createInitialPaperState(100_000)
  ),

  simulatorConfig: DEFAULT_SIMULATOR_CONFIG,

  setTheme: (theme) => {
    set({ theme });
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    saveLayoutState(get());
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setLayout: (layout) => {
    set({ layout });
    saveLayoutState(get());
  },

  setActivePanelId: (activePanelId) => set({ activePanelId }),

  setPanelSymbol: (panelId, symbol) => {
    const { syncSymbol, panels } = get();
    const updated = panels.map((p) =>
      syncSymbol || p.id === panelId ? { ...p, symbol } : p
    );
    set({ panels: updated });
    saveLayoutState(get());
  },

  setPanelTimeframe: (panelId, timeframe) => {
    const { syncTimeframe, panels } = get();
    const updated = panels.map((p) =>
      syncTimeframe || p.id === panelId ? { ...p, timeframe } : p
    );
    set({ panels: updated });
    saveLayoutState(get());
  },

  updatePanelConfig: (panelId, patch) => {
    const updated = get().panels.map((p) => (p.id === panelId ? { ...p, ...patch } : p));
    set({ panels: updated });
    saveLayoutState(get());
  },

  togglePanelIndicator: (panelId, indicatorId) => {
    const updated = get().panels.map((p) => {
      if (p.id !== panelId) return p;
      return {
        ...p,
        indicators: p.indicators.map((ind) =>
          ind.id === indicatorId ? { ...ind, enabled: !ind.enabled } : ind
        ),
      };
    });
    set({ panels: updated });
    saveLayoutState(get());
  },

  updatePanelIndicator: (panelId, indicatorId, patch) => {
    const updated = get().panels.map((p) => {
      if (p.id !== panelId) return p;
      return {
        ...p,
        indicators: p.indicators.map((ind) =>
          ind.id === indicatorId ? { ...ind, ...patch } : ind
        ),
      };
    });
    set({ panels: updated });
    saveLayoutState(get());
  },

  setPanelRuntime: (panelId, patch) => {
    set((s) => ({
      panelRuntime: {
        ...s.panelRuntime,
        [panelId]: {
          ...(s.panelRuntime[panelId] ?? { status: 'CONNECTING', provider: null }),
          ...patch,
        },
      },
    }));
  },

  setSyncSymbol: (syncSymbol) => {
    set({ syncSymbol });
    saveLayoutState(get());
  },
  setSyncTimeframe: (syncTimeframe) => {
    set({ syncTimeframe });
    saveLayoutState(get());
  },
  setSyncCrosshair: (syncCrosshair) => {
    set({ syncCrosshair });
    saveLayoutState(get());
  },
  setIndependentMode: () => {
    set({ syncSymbol: false, syncTimeframe: false, syncCrosshair: false });
    saveLayoutState(get());
  },
  broadcastCrosshair: (panelId, timeSec) => {
    if (!get().syncCrosshair) return;
    set({ crosshairSyncTime: timeSec, crosshairSourcePanelId: panelId });
  },

  setWatchlistOpen: (watchlistOpen) => set({ watchlistOpen }),
  setRightPanelOpen: (rightPanelOpen) => set({ rightPanelOpen }),
  setOverviewOpen: (overviewOpen) => set({ overviewOpen }),
  setRightTab: (rightTab) => set({ rightTab, rightPanelOpen: true }),
  setProviderModalOpen: (providerModalOpen) => set({ providerModalOpen }),
  setSimulatorModalOpen: (simulatorModalOpen) => set({ simulatorModalOpen }),

  addInstrument: (symbol, assetClass) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    const existing = get().instruments;
    if (existing.some((i) => i.symbol === clean)) return;
    const next = [createCustomInstrument(clean, assetClass), ...existing];
    set({ instruments: next });
    persistenceManager.saveSyncLocal('instruments_v1', next);
  },

  removeInstrument: (symbol) => {
    const next = get().instruments.filter((i) => i.symbol !== symbol);
    set({ instruments: next });
    persistenceManager.saveSyncLocal('instruments_v1', next);
  },

  toggleFavorite: (symbol) => {
    const cur = get().favorites;
    const next = cur.includes(symbol) ? cur.filter((s) => s !== symbol) : [...cur, symbol];
    set({ favorites: next });
    persistenceManager.saveSyncLocal('favorites_v1', next);
  },

  setWatchlistCategory: (watchlistCategory) => set({ watchlistCategory }),
  setWatchlistSearch: (watchlistSearch) => set({ watchlistSearch }),
  setWatchlistSortBy: (watchlistSortBy) => set({ watchlistSortBy }),

  setQuote: (symbol, quote) => {
    set((s) => ({
      quotes: {
        ...s.quotes,
        [symbol]: {
          ...(s.quotes[symbol] ?? {
            symbol,
            lastPrice: null,
            changePct: null,
            volatilityPct: null,
            provider: null,
            status: 'CONNECTING',
            updatedAt: null,
          }),
          ...quote,
        },
      },
    }));
  },

  ingestTick: (tick, confluence) => {
    const state = get();
    const inst = state.instruments.find((i) => i.symbol === tick.symbol);
    const prevQuote = state.quotes[tick.symbol];

    // Update Watchlist quote
    const nextQuote: WatchlistQuote = {
      symbol: tick.symbol,
      lastPrice: tick.lastPrice,
      bid: tick.bid ?? prevQuote?.bid,
      ask: tick.ask ?? prevQuote?.ask,
      changePct: tick.change24hPct ?? prevQuote?.changePct ?? null,
      volatilityPct: prevQuote?.volatilityPct ?? null,
      provider: tick.dataSource,
      status: tick.dataStatus,
      updatedAt: tick.timestamp,
    };

    // Evaluate Alerts
    const { updatedAlerts, triggeredEvents } = PriceAlertEvaluator.evaluateTick(
      state.alerts,
      tick.symbol,
      tick.lastPrice,
      nextQuote.changePct,
      confluence
    );

    // Update Paper Trading positions / pending orders for this symbol
    const hasRelevantPaperActivity =
      state.paperState.positions.some((p) => p.symbol === tick.symbol) ||
      state.paperState.pendingOrders.some((o) => o.symbol === tick.symbol);

    const nextPaperState = hasRelevantPaperActivity
      ? PaperTradingEngine.processTick(state.paperState, tick, inst?.typicalSpread)
      : state.paperState;

    if (triggeredEvents.length > 0) {
      persistenceManager.saveSyncLocal('alerts_v1', updatedAlerts);
    }
    if (hasRelevantPaperActivity && nextPaperState !== state.paperState) {
      persistenceManager.saveSyncLocal('paper_trading_v1', nextPaperState);
    }

    set((s) => ({
      quotes: { ...s.quotes, [tick.symbol]: nextQuote },
      alerts: triggeredEvents.length > 0 ? updatedAlerts : s.alerts,
      bannerEvents:
        triggeredEvents.length > 0
          ? [...triggeredEvents, ...s.bannerEvents].slice(0, 5)
          : s.bannerEvents,
      highlightedSymbol: triggeredEvents.length > 0 ? tick.symbol : s.highlightedSymbol,
      paperState: nextPaperState,
    }));
  },

  createAlert: ({ symbol, type, targetValue, label }) => {
    const newAlert: PriceAlert = {
      id: `alt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      symbol,
      type,
      targetValue,
      label: label?.trim() || `${symbol} ${type.replace('_', ' ')}`,
      enabled: true,
      triggered: false,
      createdAt: Date.now(),
    };
    const next = [newAlert, ...get().alerts];
    set({ alerts: next });
    persistenceManager.saveSyncLocal('alerts_v1', next);
  },

  toggleAlert: (id) => {
    const next = get().alerts.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
    set({ alerts: next });
    persistenceManager.saveSyncLocal('alerts_v1', next);
  },

  deleteAlert: (id) => {
    const next = get().alerts.filter((a) => a.id !== id);
    set({ alerts: next });
    persistenceManager.saveSyncLocal('alerts_v1', next);
  },

  resetAlertTrigger: (id) => {
    const next = get().alerts.map((a) =>
      a.id === id ? { ...a, triggered: false, triggeredAt: undefined, enabled: true } : a
    );
    set({ alerts: next });
    persistenceManager.saveSyncLocal('alerts_v1', next);
  },

  dismissBanner: (id) => {
    set((s) => ({ bannerEvents: s.bannerEvents.filter((b) => b.id !== id) }));
  },

  setSoundMuted: (soundMuted) => {
    notificationManager.setMuted(soundMuted);
    set({ soundMuted });
    persistenceManager.saveSyncLocal('sound_muted_v1', soundMuted);
  },

  setSoundVolume: (soundVolume) => {
    notificationManager.setVolume(soundVolume);
    set({ soundVolume });
    persistenceManager.saveSyncLocal('sound_vol_v1', soundVolume);
  },

  placePaperOrder: (req) => {
    const state = get();
    const quote = state.quotes[req.symbol];
    const activePanel = state.panels.find((p) => p.symbol === req.symbol);
    const runtime = activePanel ? state.panelRuntime[activePanel.id] : undefined;
    const inst = state.instruments.find((i) => i.symbol === req.symbol);
    const refPrice = quote?.lastPrice ?? runtime?.lastPrice ?? 0;

    const { nextState, error } = PaperTradingEngine.placeOrder(state.paperState, req, {
      lastPrice: refPrice,
      bid: quote?.bid ?? runtime?.bid,
      ask: quote?.ask ?? runtime?.ask,
      typicalSpread: inst?.typicalSpread,
    });

    if (error) return { ok: false, error };
    set({ paperState: nextState });
    persistenceManager.saveSyncLocal('paper_trading_v1', nextState);
    return { ok: true };
  },

  closePaperPosition: (positionId) => {
    const state = get();
    const pos = state.paperState.positions.find((p) => p.id === positionId);
    if (!pos) return;
    const quote = state.quotes[pos.symbol];
    const inst = state.instruments.find((i) => i.symbol === pos.symbol);
    const next = PaperTradingEngine.closePosition(state.paperState, positionId, {
      lastPrice: quote?.lastPrice ?? pos.currentPrice,
      bid: quote?.bid,
      ask: quote?.ask,
      typicalSpread: inst?.typicalSpread,
    });
    set({ paperState: next });
    persistenceManager.saveSyncLocal('paper_trading_v1', next);
  },

  cancelPaperPendingOrder: (orderId) => {
    const next = PaperTradingEngine.cancelPendingOrder(get().paperState, orderId);
    set({ paperState: next });
    persistenceManager.saveSyncLocal('paper_trading_v1', next);
  },

  setPaperInitialBalance: (amount) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const next = createInitialPaperState(amount);
    set({ paperState: next });
    persistenceManager.saveSyncLocal('paper_trading_v1', next);
  },

  resetPaperAccount: (initialBalance) => {
    const target = initialBalance ?? get().paperState.initialBalance;
    const next = createInitialPaperState(target);
    set({ paperState: next });
    persistenceManager.saveSyncLocal('paper_trading_v1', next);
  },

  updateSimulatorConfig: (patch) => {
    set((s) => ({ simulatorConfig: { ...s.simulatorConfig, ...patch } }));
  },

  setSimulatorForActivePanel: (enabled) => {
    const { activePanelId, panels } = get();
    const updated = panels.map((p) => (p.id === activePanelId ? { ...p, useSimulator: enabled } : p));
    set((s) => ({
      panels: updated,
      simulatorConfig: { ...s.simulatorConfig, enabled, running: enabled },
    }));
    saveLayoutState(get());
  },
}));
