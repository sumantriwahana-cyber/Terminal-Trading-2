import React from 'react';
import type { DataStatus } from '../types/market';

interface StatusTagProps {
  status: DataStatus;
  compact?: boolean;
}

const STATUS_STYLES: Record<DataStatus, { text: string; dot: string }> = {
  LIVE: {
    text: 'text-emerald-600 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  CONNECTING: {
    text: 'text-blue-600 dark:text-blue-400',
    dot: 'bg-blue-500',
  },
  DELAYED: {
    text: 'text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  STALE: {
    text: 'text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-600',
  },
  DISCONNECTED: {
    text: 'text-slate-500 dark:text-slate-400',
    dot: 'bg-slate-400',
  },
  SIMULATED: {
    text: 'text-blue-600 dark:text-blue-300',
    dot: 'bg-blue-400',
  },
  ERROR: {
    text: 'text-red-600 dark:text-red-400',
    dot: 'bg-red-500',
  },
  'NOT CONFIGURED': {
    text: 'text-slate-500 dark:text-slate-400',
    dot: 'bg-slate-500',
  },
};

export const StatusTag: React.FC<StatusTagProps> = ({ status, compact = false }) => {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.DISCONNECTED;
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-tight whitespace-nowrap shrink-0 ${style.text}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dot} ${status === 'LIVE' ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      />
      {compact && status === 'NOT CONFIGURED' ? 'NO KEY' : status}
    </span>
  );
};
