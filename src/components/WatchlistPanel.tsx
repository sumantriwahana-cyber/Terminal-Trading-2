import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Star, Trash2, X } from 'lucide-react';
import { marketDataProviderManager } from '../engine/data/MarketDataProviderManager';
import { useTerminalStore, type WatchlistSortBy } from '../store/useTerminalStore';
import type { AssetClass, WatchlistCategory } from '../types/market';
import { StatusTag } from './StatusTag';

const CATEGORIES: Array<WatchlistCategory | 'All' | 'Favorites'> = [
  'All',
  'Favorites',
  'Forex',
  'Metals',
  'Indices',
  'Cryptocurrency',
  'Other',
];

export const WatchlistPanel: React.FC = () => {
  const watchlistOpen = useTerminalStore((s) => s.watchlistOpen);
  const instruments = useTerminalStore((s) => s.instruments);
  const favorites = useTerminalStore((s) => s.favorites);
  const quotes = useTerminalStore((s) => s.quotes);
  const panels = useTerminalStore((s) => s.panels);
  const activePanelId = useTerminalStore((s) => s.activePanelId);
  const panelRuntime = useTerminalStore((s) => s.panelRuntime);
  const highlightedSymbol = useTerminalStore((s) => s.highlightedSymbol);

  const watchlistCategory = useTerminalStore((s) => s.watchlistCategory);
  const watchlistSearch = useTerminalStore((s) => s.watchlistSearch);
  const watchlistSortBy = useTerminalStore((s) => s.watchlistSortBy);

  const setWatchlistCategory = useTerminalStore((s) => s.setWatchlistCategory);
  const setWatchlistSearch = useTerminalStore((s) => s.setWatchlistSearch);
  const setWatchlistSortBy = useTerminalStore((s) => s.setWatchlistSortBy);
  const toggleFavorite = useTerminalStore((s) => s.toggleFavorite);
  const addInstrument = useTerminalStore((s) => s.addInstrument);
  const removeInstrument = useTerminalStore((s) => s.removeInstrument);
  const setPanelSymbol = useTerminalStore((s) => s.setPanelSymbol);
  const ingestTick = useTerminalStore((s) => s.ingestTick);
  const setQuote = useTerminalStore((s) => s.setQuote);

  const [searchDraft, setSearchDraft] = useState(watchlistSearch);
  const [newSymbol, setNewSymbol] = useState('');
  const [newAssetClass, setNewAssetClass] = useState<AssetClass>('Crypto');
  const [showAddForm, setShowAddForm] = useState(false);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => setWatchlistSearch(searchDraft), 180);
    return () => clearTimeout(t);
  }, [searchDraft, setWatchlistSearch]);

  // Background Watchlist Quote Refresh (batched Binance 24hr + staggered Yahoo/other quotes)
  useEffect(() => {
    let active = true;
    const refreshWatchlist = async () => {
      // 1. Batch crypto quotes from Binance 24hr ticker
      try {
        const res = await fetch('/api/market/binance/ticker24hr', { signal: AbortSignal.timeout(7000) });
        if (res.ok && active) {
          const all = await res.json();
          if (Array.isArray(all)) {
            const bySym = new Map<string, Record<string, string | number>>();
            for (const item of all) {
              if (item?.symbol) bySym.set(String(item.symbol), item);
            }
            for (const inst of instruments) {
              if (inst.assetClass !== 'Crypto') continue;
              const raw = bySym.get(inst.providerMappings.binance ?? inst.symbol);
              if (raw) {
                const last = Number(raw.lastPrice);
                const hi = Number(raw.highPrice);
                const lo = Number(raw.lowPrice);
                const volPct = last > 0 && hi > lo ? ((hi - lo) / last) * 100 : null;
                ingestTick({
                  symbol: inst.symbol,
                  assetClass: inst.assetClass,
                  exchange: inst.exchange,
                  timestamp: Number(raw.closeTime) || Date.now(),
                  lastPrice: last,
                  bid: Number(raw.bidPrice) || undefined,
                  ask: Number(raw.askPrice) || undefined,
                  change24hPct: Number(raw.priceChangePercent),
                  volume: Number(raw.volume),
                  dataSource: 'binance',
                  dataStatus: 'LIVE',
                });
                if (volPct !== null) {
                  setQuote(inst.symbol, { volatilityPct: Number(volPct.toFixed(2)) });
                }
              }
            }
          }
        }
      } catch {
        // Ignore transient watchlist batch error; failover handled per symbol below
      }

      // 2. Refresh non-crypto priority watchlist items gently (staggered)
      const nonCrypto = instruments.filter((i) => i.assetClass !== 'Crypto').slice(0, 12);
      for (const inst of nonCrypto) {
        if (!active) break;
        try {
          const tick = await marketDataProviderManager.fetchQuoteWithFailover(inst);
          if (tick && active) {
            ingestTick(tick);
            if (tick.high24h && tick.low24h && tick.lastPrice > 0) {
              const volPct = ((tick.high24h - tick.low24h) / tick.lastPrice) * 100;
              setQuote(inst.symbol, { volatilityPct: Number(volPct.toFixed(2)) });
            }
          }
        } catch {
          if (active) {
            setQuote(inst.symbol, { status: 'ERROR' });
          }
        }
      }
    };

    void refreshWatchlist();
    const timer = setInterval(refreshWatchlist, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [instruments, ingestTick, setQuote]);

  const activePanel = panels.find((p) => p.id === activePanelId);
  const activeSymbol = activePanel?.symbol;

  const signalBySymbol = useMemo(() => {
    const map = new Map<string, string>();
    for (const rt of Object.values(panelRuntime)) {
      if (rt.confluence) {
        map.set(rt.confluence.symbol, rt.confluence.signal);
      }
    }
    return map;
  }, [panelRuntime]);

  const filtered = useMemo(() => {
    const q = watchlistSearch.trim().toLowerCase();
    const list = instruments.filter((inst) => {
      if (watchlistCategory === 'Favorites' && !favorites.includes(inst.symbol)) return false;
      if (
        watchlistCategory !== 'All' &&
        watchlistCategory !== 'Favorites' &&
        inst.category !== watchlistCategory
      ) {
        return false;
      }
      if (q && !inst.symbol.toLowerCase().includes(q) && !inst.displayName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (watchlistSortBy === 'default') return list;

    return [...list].sort((a, b) => {
      const qa = quotes[a.symbol];
      const qb = quotes[b.symbol];
      if (watchlistSortBy === 'change') {
        return (qb?.changePct ?? -9999) - (qa?.changePct ?? -9999);
      }
      if (watchlistSortBy === 'volatility') {
        return (qb?.volatilityPct ?? -1) - (qa?.volatilityPct ?? -1);
      }
      if (watchlistSortBy === 'signal') {
        const rank = (sym: string) => {
          const s = signalBySymbol.get(sym);
          return s === 'STRONG BUY' ? 3 : s === 'STRONG SELL' ? 2 : 1;
        };
        return rank(b.symbol) - rank(a.symbol);
      }
      return 0;
    });
  }, [instruments, favorites, watchlistCategory, watchlistSearch, watchlistSortBy, quotes, signalBySymbol]);

  if (!watchlistOpen) return null;

  const handleAddSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSymbol.trim()) return;
    addInstrument(newSymbol, newAssetClass);
    setNewSymbol('');
    setShowAddForm(false);
  };

  return (
    <aside className="w-full lg:w-[290px] xl:w-[310px] shrink-0 border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F1523] flex flex-col min-h-0 max-h-[380px] lg:max-h-none">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Multi-Asset Watchlist
        </span>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Sort watchlist"
            value={watchlistSortBy}
            onChange={(e) => setWatchlistSortBy(e.target.value as WatchlistSortBy)}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-1 text-[11px] text-slate-700 dark:text-slate-300"
          >
            <option value="default">Sort: Default</option>
            <option value="change">Sort: % Change</option>
            <option value="volatility">Sort: Volatility</option>
            <option value="signal">Sort: Signal</option>
          </select>
          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            title="Add Symbol"
            className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Add Symbol Drawer */}
      {showAddForm && (
        <form
          onSubmit={handleAddSymbol}
          className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-col gap-2"
        >
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Symbol (e.g. ADAUSDT, TSLA)"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value)}
              className="flex-1 min-w-0 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
            />
            <select
              value={newAssetClass}
              onChange={(e) => setNewAssetClass(e.target.value as AssetClass)}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="Crypto">Crypto</option>
              <option value="Forex">Forex</option>
              <option value="Metals">Metals</option>
              <option value="Indices">Indices</option>
              <option value="Stocks">Stocks</option>
              <option value="ETFs">ETFs</option>
              <option value="Commodities">Commodities</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full rounded-md bg-blue-600 hover:bg-blue-500 py-1 text-xs font-medium text-white cursor-pointer"
          >
            Add to Watchlist
          </button>
        </form>
      )}

      {/* Search */}
      <div className="p-2 border-b border-slate-200 dark:border-slate-800">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search symbol or asset..."
            className="w-full rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="px-2 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setWatchlistCategory(cat)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              watchlistCategory === cat
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {cat === 'Cryptocurrency' ? 'Crypto' : cat}
          </button>
        ))}
      </div>

      {/* Instrument List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching instruments found.
          </div>
        ) : (
          filtered.map((inst) => {
            const q = quotes[inst.symbol];
            const isSelected = activeSymbol === inst.symbol;
            const isFav = favorites.includes(inst.symbol);
            const isHighlighted = highlightedSymbol === inst.symbol;
            const chg = q?.changePct;
            const sig = signalBySymbol.get(inst.symbol);

            return (
              <div
                key={inst.symbol}
                onClick={() => setPanelSymbol(activePanelId, inst.symbol)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPanelSymbol(activePanelId, inst.symbol);
                  }
                }}
                className={`group px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-blue-50/90 dark:bg-blue-950/35'
                    : isHighlighted
                      ? 'bg-amber-50/70 dark:bg-amber-950/25'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(inst.symbol);
                      }}
                      title="Toggle Favorite"
                      className="text-slate-400 hover:text-amber-400 cursor-pointer"
                    >
                      <Star
                        className={`h-3 w-3 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`}
                      />
                    </button>
                    <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                      {inst.symbol}
                    </span>
                    {sig && sig !== 'NEUTRAL' && (
                      <span
                        className={`text-[10px] font-mono font-semibold ${
                          sig === 'STRONG BUY'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {sig === 'STRONG BUY' ? 'BUY' : 'SELL'}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    <span>{inst.assetClass}</span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{q?.provider ?? 'pending'}</span>
                    {q?.status && (
                      <>
                        <span aria-hidden="true">·</span>
                        <StatusTag status={q.status} compact />
                      </>
                    )}
                  </div>
                  {q?.bid !== undefined && q?.ask !== undefined && (
                    <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                      B {q.bid.toFixed(inst.precision)} / A {q.ask.toFixed(inst.precision)}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 flex items-center gap-2">
                  <div>
                    <div className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {q?.lastPrice !== null && q?.lastPrice !== undefined
                        ? q.lastPrice.toFixed(inst.precision)
                        : '—'}
                    </div>
                    <div
                      className={`font-mono text-[11px] tabular-nums ${
                        chg === null || chg === undefined
                          ? 'text-slate-400'
                          : chg >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {chg !== null && chg !== undefined
                        ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`
                        : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeInstrument(inst.symbol);
                    }}
                    title="Remove Symbol"
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
