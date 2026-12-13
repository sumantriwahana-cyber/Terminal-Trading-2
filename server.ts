import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface ServerProviderCredentials {
  apiKey?: string;
  apiSecret?: string;
  apiEndpoint?: string;
  wsUrl?: string;
}

const providerSecrets = new Map<string, ServerProviderCredentials>();

function initProviderSecretsFromEnv() {
  if (process.env.TWELVE_DATA_API_KEY) {
    providerSecrets.set('twelvedata', { apiKey: process.env.TWELVE_DATA_API_KEY });
  }
  if (process.env.ALPHA_VANTAGE_API_KEY) {
    providerSecrets.set('alphavantage', { apiKey: process.env.ALPHA_VANTAGE_API_KEY });
  }
  if (process.env.FINNHUB_API_KEY) {
    providerSecrets.set('finnhub', { apiKey: process.env.FINNHUB_API_KEY });
  }
  if (process.env.FMP_API_KEY) {
    providerSecrets.set('fmp', { apiKey: process.env.FMP_API_KEY });
  }
  if (process.env.BINANCE_API_KEY || process.env.BINANCE_API_SECRET) {
    providerSecrets.set('binance', {
      apiKey: process.env.BINANCE_API_KEY,
      apiSecret: process.env.BINANCE_API_SECRET,
    });
  }
}

initProviderSecretsFromEnv();

function maskSecret(val?: string): string | undefined {
  if (!val || val.length === 0) return undefined;
  if (val.length <= 4) return '••••';
  return `••••${val.slice(-4)}`;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  // IPv4 private / link-local ranges
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 0) return true;
  }
  return false;
}

function validateSafeExternalUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeSymbolParam(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9.=^_/: -]/g, '').trim().slice(0, 32);
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 9000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'QuantumTradingTerminal/1.0',
        ...(init?.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Provider configuration status (returns masked secrets only, never raw keys/secrets)
  app.get('/api/providers/status', (_req, res) => {
    const providers = ['binance', 'yahoo', 'twelvedata', 'alphavantage', 'finnhub', 'fmp', 'stooq', 'custom'];
    const result: Record<string, { hasKeyConfigured: boolean; hasSecretConfigured: boolean; maskedKey?: string; apiEndpoint?: string }> = {};
    for (const id of providers) {
      const creds = providerSecrets.get(id);
      result[id] = {
        hasKeyConfigured: Boolean(creds?.apiKey),
        hasSecretConfigured: Boolean(creds?.apiSecret),
        maskedKey: maskSecret(creds?.apiKey),
        apiEndpoint: creds?.apiEndpoint,
      };
    }
    res.json({ providers: result });
  });

  app.post('/api/providers/config', (req, res) => {
    const { providerId, apiKey, apiSecret, apiEndpoint, wsUrl, reset } = req.body ?? {};
    if (typeof providerId !== 'string' || !/^[a-z0-9_-]{2,24}$/.test(providerId)) {
      res.status(400).json({ error: 'Invalid providerId' });
      return;
    }

    if (reset) {
      providerSecrets.delete(providerId);
      initProviderSecretsFromEnv();
      const current = providerSecrets.get(providerId);
      res.json({
        ok: true,
        hasKeyConfigured: Boolean(current?.apiKey),
        hasSecretConfigured: Boolean(current?.apiSecret),
        maskedKey: maskSecret(current?.apiKey),
      });
      return;
    }

    if (apiEndpoint && typeof apiEndpoint === 'string' && apiEndpoint.trim() !== '') {
      const validated = validateSafeExternalUrl(apiEndpoint.trim());
      if (!validated) {
        res.status(400).json({ error: 'Invalid or disallowed API endpoint URL' });
        return;
      }
    }

    const existing = providerSecrets.get(providerId) ?? {};
    const updated: ServerProviderCredentials = {
      apiKey: typeof apiKey === 'string' && apiKey.trim() !== '' ? apiKey.trim() : existing.apiKey,
      apiSecret: typeof apiSecret === 'string' && apiSecret.trim() !== '' ? apiSecret.trim() : existing.apiSecret,
      apiEndpoint: typeof apiEndpoint === 'string' && apiEndpoint.trim() !== '' ? apiEndpoint.trim() : existing.apiEndpoint,
      wsUrl: typeof wsUrl === 'string' && wsUrl.trim() !== '' ? wsUrl.trim() : existing.wsUrl,
    };
    providerSecrets.set(providerId, updated);

    res.json({
      ok: true,
      hasKeyConfigured: Boolean(updated.apiKey),
      hasSecretConfigured: Boolean(updated.apiSecret),
      maskedKey: maskSecret(updated.apiKey),
    });
  });

  // Test provider connection & measure real latency
  app.post('/api/providers/test', async (req, res) => {
    const { providerId } = req.body ?? {};
    if (typeof providerId !== 'string') {
      res.status(400).json({ ok: false, error: 'Missing providerId' });
      return;
    }
    const started = Date.now();
    try {
      if (providerId === 'binance') {
        const r = await fetchWithTimeout('https://data-api.binance.vision/api/v3/ping');
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'LIVE', latencyMs });
        return;
      }
      if (providerId === 'yahoo') {
        const r = await fetchWithTimeout('https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?interval=1d&range=5d');
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'DELAYED', latencyMs });
        return;
      }
      if (providerId === 'stooq') {
        const r = await fetchWithTimeout('https://stooq.com/q/d/l/?s=eurusd&i=d');
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'DELAYED', latencyMs });
        return;
      }

      const creds = providerSecrets.get(providerId);
      if (!creds?.apiKey && providerId !== 'custom') {
        res.json({ ok: false, status: 'NOT CONFIGURED', latencyMs: null, error: 'API key not configured' });
        return;
      }

      if (providerId === 'twelvedata') {
        const r = await fetchWithTimeout(
          `https://api.twelvedata.com/time_series?symbol=EUR/USD&interval=1h&outputsize=5&apikey=${encodeURIComponent(creds!.apiKey!)}`
        );
        const latencyMs = Date.now() - started;
        const json = await r.json();
        if (!r.ok || json.status === 'error') {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: json.message || `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'LIVE', latencyMs });
        return;
      }

      if (providerId === 'alphavantage') {
        const r = await fetchWithTimeout(
          `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=AAPL&apikey=${encodeURIComponent(creds!.apiKey!)}`
        );
        const latencyMs = Date.now() - started;
        const json = await r.json();
        if (!r.ok || json['Error Message'] || json['Note']) {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: json['Error Message'] || json['Note'] || `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'DELAYED', latencyMs });
        return;
      }

      if (providerId === 'finnhub') {
        const r = await fetchWithTimeout(
          `https://finnhub.io/api/v1/quote?symbol=AAPL&token=${encodeURIComponent(creds!.apiKey!)}`
        );
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'LIVE', latencyMs });
        return;
      }

      if (providerId === 'fmp') {
        const r = await fetchWithTimeout(
          `https://financialmodelingprep.com/api/v3/quote/AAPL?apikey=${encodeURIComponent(creds!.apiKey!)}`
        );
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          res.json({ ok: false, status: 'ERROR', latencyMs, error: `HTTP ${r.status}` });
          return;
        }
        res.json({ ok: true, status: 'DELAYED', latencyMs });
        return;
      }

      if (providerId === 'custom') {
        if (!creds?.apiEndpoint) {
          res.json({ ok: false, status: 'NOT CONFIGURED', latencyMs: null, error: 'Custom endpoint URL not configured' });
          return;
        }
        const safeUrl = validateSafeExternalUrl(creds.apiEndpoint);
        if (!safeUrl) {
          res.json({ ok: false, status: 'ERROR', latencyMs: null, error: 'Disallowed custom endpoint URL' });
          return;
        }
        const r = await fetchWithTimeout(safeUrl.toString());
        const latencyMs = Date.now() - started;
        res.json({ ok: r.ok, status: r.ok ? 'LIVE' : 'ERROR', latencyMs, error: r.ok ? null : `HTTP ${r.status}` });
        return;
      }

      res.json({ ok: false, status: 'ERROR', latencyMs: null, error: 'Unknown provider' });
    } catch (err) {
      res.json({
        ok: false,
        status: 'ERROR',
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : 'Connection failed',
      });
    }
  });

  // Binance Public REST Proxy (fallback when browser CORS/ISP blocks direct)
  app.get('/api/market/binance/klines', async (req, res) => {
    const symbol = sanitizeSymbolParam(req.query.symbol).toUpperCase();
    const interval = sanitizeSymbolParam(req.query.interval);
    const limit = Math.min(Math.max(Number(req.query.limit) || 300, 10), 1000);
    if (!symbol || !interval) {
      res.status(400).json({ error: 'Missing symbol or interval' });
      return;
    }
    try {
      const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `Binance HTTP ${r.status}` });
        return;
      }
      const data = await r.json();
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Binance upstream error' });
    }
  });

  app.get('/api/market/binance/ticker24hr', async (req, res) => {
    const symbol = sanitizeSymbolParam(req.query.symbol).toUpperCase();
    try {
      const url = symbol
        ? `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`
        : `https://data-api.binance.vision/api/v3/ticker/24hr`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `Binance HTTP ${r.status}` });
        return;
      }
      const data = await r.json();
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Binance upstream error' });
    }
  });

  app.get('/api/market/binance/bookTicker', async (req, res) => {
    const symbol = sanitizeSymbolParam(req.query.symbol).toUpperCase();
    if (!symbol) {
      res.status(400).json({ error: 'Missing symbol' });
      return;
    }
    try {
      const url = `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(symbol)}`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `Binance HTTP ${r.status}` });
        return;
      }
      res.json(await r.json());
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Binance upstream error' });
    }
  });

  // Yahoo Finance Chart Proxy (clearly marked DELAYED on client)
  app.get('/api/market/yahoo/chart', async (req, res) => {
    const symbol = sanitizeSymbolParam(req.query.symbol);
    const interval = sanitizeSymbolParam(req.query.interval) || '1h';
    const range = sanitizeSymbolParam(req.query.range) || '1mo';
    if (!symbol) {
      res.status(400).json({ error: 'Missing symbol' });
      return;
    }
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&includePrePost=false`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `Yahoo Finance HTTP ${r.status}` });
        return;
      }
      const data = await r.json();
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Yahoo Finance upstream error' });
    }
  });

  // Twelve Data Proxy
  app.get('/api/market/twelvedata/time_series', async (req, res) => {
    const creds = providerSecrets.get('twelvedata');
    if (!creds?.apiKey) {
      res.status(401).json({ error: 'NOT_CONFIGURED', message: 'Twelve Data API key not configured' });
      return;
    }
    const symbol = sanitizeSymbolParam(req.query.symbol);
    const interval = sanitizeSymbolParam(req.query.interval) || '1h';
    const outputsize = Math.min(Math.max(Number(req.query.outputsize) || 250, 10), 500);
    try {
      const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&outputsize=${outputsize}&apikey=${encodeURIComponent(creds.apiKey)}`;
      const r = await fetchWithTimeout(url);
      const data = await r.json();
      if (!r.ok || data.status === 'error') {
        res.status(r.ok ? 400 : r.status).json({ error: data.message || 'Twelve Data error' });
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Twelve Data upstream error' });
    }
  });

  // Alpha Vantage Proxy
  app.get('/api/market/alphavantage/query', async (req, res) => {
    const creds = providerSecrets.get('alphavantage');
    if (!creds?.apiKey) {
      res.status(401).json({ error: 'NOT_CONFIGURED', message: 'Alpha Vantage API key not configured' });
      return;
    }
    const fn = sanitizeSymbolParam(req.query.fn) || 'FX_INTRADAY';
    const from = sanitizeSymbolParam(req.query.from);
    const to = sanitizeSymbolParam(req.query.to);
    const symbol = sanitizeSymbolParam(req.query.symbol);
    const interval = sanitizeSymbolParam(req.query.interval) || '60min';
    try {
      const params = new URLSearchParams({ function: fn, apikey: creds.apiKey });
      if (from) params.set('from_symbol', from);
      if (to) params.set('to_symbol', to);
      if (symbol) params.set('symbol', symbol);
      if (fn.includes('INTRADAY')) params.set('interval', interval);
      const url = `https://www.alphavantage.co/query?${params.toString()}`;
      const r = await fetchWithTimeout(url);
      const data = await r.json();
      if (!r.ok || data['Error Message'] || data['Note']) {
        res.status(429).json({ error: data['Error Message'] || data['Note'] || 'Alpha Vantage error' });
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Alpha Vantage upstream error' });
    }
  });

  // Finnhub Proxy
  app.get('/api/market/finnhub/candle', async (req, res) => {
    const creds = providerSecrets.get('finnhub');
    if (!creds?.apiKey) {
      res.status(401).json({ error: 'NOT_CONFIGURED', message: 'Finnhub API key not configured' });
      return;
    }
    const symbol = sanitizeSymbolParam(req.query.symbol);
    const resolution = sanitizeSymbolParam(req.query.resolution) || '60';
    const from = Number(req.query.from) || Math.floor(Date.now() / 1000) - 86400 * 14;
    const to = Number(req.query.to) || Math.floor(Date.now() / 1000);
    try {
      const url = `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(symbol)}&resolution=${encodeURIComponent(resolution)}&from=${from}&to=${to}&token=${encodeURIComponent(creds.apiKey)}`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `Finnhub HTTP ${r.status}` });
        return;
      }
      res.json(await r.json());
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Finnhub upstream error' });
    }
  });

  // Financial Modeling Prep Proxy
  app.get('/api/market/fmp/historical', async (req, res) => {
    const creds = providerSecrets.get('fmp');
    if (!creds?.apiKey) {
      res.status(401).json({ error: 'NOT_CONFIGURED', message: 'FMP API key not configured' });
      return;
    }
    const symbol = sanitizeSymbolParam(req.query.symbol);
    const interval = sanitizeSymbolParam(req.query.interval) || '1hour';
    try {
      const url = `https://financialmodelingprep.com/api/v3/historical-chart/${encodeURIComponent(interval)}/${encodeURIComponent(symbol)}?apikey=${encodeURIComponent(creds.apiKey)}`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `FMP HTTP ${r.status}` });
        return;
      }
      res.json(await r.json());
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'FMP upstream error' });
    }
  });

  // Stooq Historical CSV Proxy
  app.get('/api/market/stooq/historical', async (req, res) => {
    const symbol = sanitizeSymbolParam(req.query.symbol).toLowerCase();
    if (!symbol) {
      res.status(400).json({ error: 'Missing symbol' });
      return;
    }
    try {
      const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(symbol)}&i=d`;
      const r = await fetchWithTimeout(url);
      if (!r.ok) {
        res.status(r.status).json({ error: `Stooq HTTP ${r.status}` });
        return;
      }
      const csv = await r.text();
      res.type('text/plain').send(csv);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Stooq upstream error' });
    }
  });

  // Custom Provider Proxy (SSRF-protected)
  app.get('/api/market/custom/fetch', async (req, res) => {
    const creds = providerSecrets.get('custom');
    if (!creds?.apiEndpoint) {
      res.status(401).json({ error: 'NOT_CONFIGURED', message: 'Custom provider endpoint not configured' });
      return;
    }
    const safeBase = validateSafeExternalUrl(creds.apiEndpoint);
    if (!safeBase) {
      res.status(400).json({ error: 'Disallowed custom endpoint URL' });
      return;
    }
    const symbol = sanitizeSymbolParam(req.query.symbol);
    const interval = sanitizeSymbolParam(req.query.interval);
    safeBase.searchParams.set('symbol', symbol);
    if (interval) safeBase.searchParams.set('interval', interval);

    try {
      const headers: Record<string, string> = {};
      if (creds.apiKey) {
        headers['Authorization'] = `Bearer ${creds.apiKey}`;
      }
      const r = await fetchWithTimeout(safeBase.toString(), { headers });
      if (!r.ok) {
        res.status(r.status).json({ error: `Custom provider HTTP ${r.status}` });
        return;
      }
      res.json(await r.json());
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Custom provider upstream error' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Quantum Trading Terminal server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
