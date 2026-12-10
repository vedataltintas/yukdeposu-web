import React, { useEffect, useState } from 'react';
import { Clock, Lock, Zap } from 'lucide-react';

export function useAuctionRemainingMs(auctionEndsAt?: string | null): number | null {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!auctionEndsAt) return;
    const endMs = new Date(auctionEndsAt).getTime();
    if (!Number.isFinite(endMs)) return;

    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [auctionEndsAt]);

  if (!auctionEndsAt) return null;
  const endMs = new Date(auctionEndsAt).getTime();
  if (!Number.isFinite(endMs)) return null;
  return Math.max(0, endMs - now);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

interface AuctionCountdownBadgeProps {
  auctionEndsAt?: string | null;
  status: string;
  auctionExtendedCount?: number;
  lastExtensionAt?: string | null;
  lang: 'tr' | 'en';
  compact?: boolean;
}

export const AuctionCountdownBadge: React.FC<AuctionCountdownBadgeProps> = ({
  auctionEndsAt,
  status,
  auctionExtendedCount = 0,
  lang,
  compact = false,
}) => {
  const remainingMs = useAuctionRemainingMs(auctionEndsAt);

  if (status !== 'open' || remainingMs === null) {
    return null;
  }

  const isExpired = remainingMs <= 0;
  const isUrgent = !isExpired && remainingMs <= 60 * 1000;
  const isWarning = !isExpired && !isUrgent && remainingMs <= 5 * 60 * 1000;

  if (isExpired) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
        <Lock className="h-3 w-3" />
        {lang === 'tr' ? 'İhale Süresi Doldu' : 'Auction Closed'}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums transition-colors ${
        isUrgent
          ? 'bg-red-100 text-red-700 ring-1 ring-red-300 animate-pulse'
          : isWarning
            ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
            : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
      }`}
      title={
        isUrgent
          ? lang === 'tr'
            ? 'Son 60 saniye — Yeni en düşük teklifte süre +1 dk uzar'
            : 'Final 60s — New lowest bid auto-extends +1 min'
          : undefined
      }
    >
      {isUrgent ? <Zap className="h-3 w-3 text-red-600" /> : <Clock className="h-3 w-3" />}
      <span>{formatCountdownMmSs(remainingMs)}</span>
      {!compact && isUrgent && (
        <span className="text-[10px] font-extrabold uppercase tracking-wide">
          {lang === 'tr' ? '+60sn Koruma' : 'Anti-Snipe'}
        </span>
      )}
      {!compact && !isUrgent && auctionExtendedCount > 0 && (
        <span className="text-[10px] font-semibold opacity-80">
          {lang === 'tr' ? `(+${auctionExtendedCount} dk)` : `(+${auctionExtendedCount}m)`}
        </span>
      )}
    </span>
  );
};
