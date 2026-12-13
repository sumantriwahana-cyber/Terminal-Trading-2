# QUANTUM MULTI-ASSET LIVE TRADING TERMINAL

An integrated multi-asset live trading terminal combining TradingView Lightweight Charts, a universal multi-provider market data engine with automatic failover, a modular technical indicator & confluence signal engine, real-time price & indicator alerts with Web Audio API sound synthesis, local paper trading, and an offline market tick simulator.

## Architecture Overview

```
src/
├── config/
│   └── instruments.ts            # Multi-asset instrument definitions (Forex, Metals, Indices, Crypto, Commodities, Stocks, ETFs)
├── engine/
│   ├── alerts/
│   │   └── PriceAlertManager.ts  # Price level, crossing, %, RSI, MACD, and Confluence alert evaluation
│   ├── data/
│   │   ├── adapters/             # Binance, Yahoo Finance, Twelve Data, Alpha Vantage, Finnhub, FMP, Stooq, Custom
│   │   ├── CandleBuilder.ts      # Incremental tick updates, UTC candle countdown, deterministic timeframe aggregation
│   │   ├── HistoricalDataManager.ts
│   │   ├── MarketDataNormalizer.ts
│   │   ├── MarketDataProviderManager.ts # Priority routing, instrument compatibility, automatic failover
│   │   └── WebSocketManager.ts   # Deduplicated WebSocket subscriptions with exponential backoff & stale detection
│   ├── indicators/
│   │   ├── IndicatorRegistry.ts  # 30+ standard & MT5-aligned indicator definitions + custom adapter API
│   │   ├── math.ts               # Pure local OHLCV math functions
│   │   └── TechnicalIndicatorEngine.ts
│   ├── notifications/
│   │   └── NotificationManager.ts # Web Audio API tone synthesizer with autoplay unlock
│   ├── persistence/
│   │   └── PersistenceManager.ts # IndexedDB + localStorage persistence
│   ├── signals/
│   │   └── ConfluenceSignalEngine.ts # 3+ indicator alignment rule, closed-candle non-repainting, history
│   ├── simulator/
│   │   └── MarketSimulator.ts    # Offline OHLCV & tick generator strictly labeled SIMULATED
│   └── trading/
│       └── PaperTradingEngine.ts # Local simulated Market/Limit/Stop orders, Bid/Ask fills, SL/TP, P/L, CSV/JSON export
├── store/
│   └── useTerminalStore.ts       # Zustand state management for multi-chart layouts, sync modes, watchlist, trading
├── components/
│   ├── LiveChartPanel.tsx        # Lightweight Charts v5 candlestick, volume, sub-panes, alert lines, crosshair sync
│   ├── MultiChartWorkspace.tsx   # Single, Dual Vertical, Dual Horizontal, Quad 2x2 + Symbol/TF/Crosshair Sync
│   ├── WatchlistPanel.tsx        # Multi-category watchlist with search, sort, favorites, Bid/Ask, status
│   ├── MarketOverviewStrip.tsx   # Live movers, volatility, active Strong Buy/Sell setups
│   ├── ProviderConfigModal.tsx   # Secure server-side API key management, connection testing, failover log
│   ├── SimulatorModal.tsx        # Offline tick simulator controls
│   └── panels/                   # SignalBreakdown, TechnicalAnalysis, AlertManagement, PaperTrading, PortfolioOverview
└── tests/
    └── terminal.test.ts          # Vitest suite
server.ts                         # Express backend + Vite middleware + SSRF-protected market data proxies
```

## Installation & Running

1. Install dependencies:
   ```bash
   npm install
   ```

2. (Optional) Configure server-side market data provider API keys in environment variables (see `.env.example`):
   - `TWELVE_DATA_API_KEY`
   - `ALPHA_VANTAGE_API_KEY`
   - `FINNHUB_API_KEY`
   - `FMP_API_KEY`
   - `BINANCE_API_KEY` / `BINANCE_API_SECRET`

   Note: Crypto pairs (`BTCUSDT`, `ETHUSDT`, etc.) stream live via Binance Public REST & WebSocket without requiring an API key. Forex, Metals, Indices, Stocks, and Commodities use Yahoo Finance (explicitly labeled `DELAYED`) or Stooq out of the box, and support live upgrades when Twelve Data or Finnhub keys are configured via the Providers modal or environment variables.

3. Start the development server (Express + Vite on port 3000):
   ```bash
   npm run dev
   ```

4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Testing & Verification

Run the automated Vitest test suite, TypeScript check, and production build:

```bash
npm test
npm run lint
npm run build
```

## Important Disclaimer

- Paper Trading executes 100% locally with simulated balances and never places real brokerage orders.
- Confluence Alignment Scores represent indicator consensus on historical/live OHLCV data, not a guarantee of trading profit.
- Delayed (`DELAYED`), cached (`STALE`), and simulated (`SIMULATED`) feeds are always explicitly labeled and never presented as `LIVE`.
