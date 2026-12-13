import React from 'react';
import { BellRing, X } from 'lucide-react';
import { useTerminalStore } from '../store/useTerminalStore';

export const AlertBannerOverlay: React.FC = () => {
  const bannerEvents = useTerminalStore((s) => s.bannerEvents);
  const dismissBanner = useTerminalStore((s) => s.dismissBanner);

  if (bannerEvents.length === 0) return null;

  return (
    <div className="fixed top-14 right-4 z-40 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {bannerEvents.map((ev) => (
        <div
          key={ev.id}
          className="pointer-events-auto rounded-lg border border-amber-500/40 bg-white dark:bg-[#111827] px-3.5 py-2.5 shadow-xl flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <BellRing className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {ev.symbol} Alert Triggered
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {ev.message}
              </div>
              <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                {new Date(ev.timestamp).toLocaleTimeString()}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismissBanner(ev.id)}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
