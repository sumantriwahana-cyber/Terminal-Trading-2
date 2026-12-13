import { useEffect } from 'react';
import { AlertBannerOverlay } from './components/AlertBannerOverlay';
import { BottomStatusBar } from './components/BottomStatusBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MarketOverviewStrip } from './components/MarketOverviewStrip';
import { MultiChartWorkspace } from './components/MultiChartWorkspace';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProviderConfigModal } from './components/ProviderConfigModal';
import { RightWorkspacePanel } from './components/RightWorkspacePanel';
import { SimulatorModal } from './components/SimulatorModal';
import { TopNavBar } from './components/TopNavBar';
import { WatchlistPanel } from './components/WatchlistPanel';
import { marketDataProviderManager } from './engine/data/MarketDataProviderManager';
import { notificationManager } from './engine/notifications/NotificationManager';
import { useTerminalStore } from './store/useTerminalStore';

export default function App() {
  const theme = useTerminalStore((s) => s.theme);
  const soundMuted = useTerminalStore((s) => s.soundMuted);
  const soundVolume = useTerminalStore((s) => s.soundVolume);

  // Sync theme on root <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Sync server provider credential status & audio preferences
  useEffect(() => {
    void marketDataProviderManager.syncServerCredentialStatus();
    notificationManager.setMuted(soundMuted);
    notificationManager.setVolume(soundVolume);

    const unlock = () => {
      notificationManager.unlockAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [soundMuted, soundVolume]);

  return (
    <ErrorBoundary>
      <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0F19] dark:text-slate-100">
        <TopNavBar />
        <MarketOverviewStrip />

        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          <WatchlistPanel />
          <MultiChartWorkspace />
          <RightWorkspacePanel />
        </div>

        <BottomStatusBar />
        <AlertBannerOverlay />
        <OfflineIndicator />
        <ProviderConfigModal />
        <SimulatorModal />
      </div>
    </ErrorBoundary>
  );
}
