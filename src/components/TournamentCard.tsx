import { Calendar, KeyRound, Users } from 'lucide-react';
import { formatDateTime, formatMoney, formatTimeRemaining } from '../lib/api';
import type { Tournament } from '../shared/types';
import { BannerImg } from './AvatarImg';

interface TournamentCardProps {
  tournament: Tournament;
  currency: string;
  slotCount: number;
  isJoined: boolean;
  onSelect: (tournament: Tournament) => void;
}

export function TournamentCard({
  tournament,
  currency,
  slotCount,
  isJoined,
  onSelect,
}: TournamentCardProps) {
  const isFull = slotCount >= tournament.maxPlayers;
  const fillPct = Math.min(100, Math.round((slotCount / Math.max(1, tournament.maxPlayers)) * 100));

  const statusText =
    tournament.status === 'live'
      ? 'Live Now'
      : tournament.status === 'upcoming'
        ? formatTimeRemaining(tournament.scheduledAt)
        : tournament.status === 'completed'
          ? 'Completed'
          : 'Cancelled';

  const statusColor =
    tournament.status === 'live'
      ? 'text-emerald-400'
      : tournament.status === 'upcoming'
        ? 'text-amber-300'
        : tournament.status === 'completed'
          ? 'text-slate-400'
          : 'text-rose-400';

  return (
    <article className="rounded-2xl bg-[#0B1220] border border-blue-500/20 overflow-hidden flex flex-col justify-between transition-colors hover:border-blue-400/60">
      <div>
        {tournament.bannerUrl && !tournament.bannerUrl.startsWith('/src/assets/images/') ? (
          <div className="relative h-28 overflow-hidden">
            <BannerImg src={tournament.bannerUrl} alt={tournament.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/45 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-xs font-semibold">
              <span className="text-blue-200">
                {tournament.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} ·{' '}
                {tournament.teamMode.toUpperCase()} · {tournament.mapName}
              </span>
              <span className={statusColor}>{statusText}</span>
            </div>
          </div>
        ) : (
          <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2 text-xs font-semibold bg-gradient-to-r from-[#070B14] via-[#0B1730] to-[#0B1220] border-b border-blue-500/15">
            <span className="text-blue-200">
              {tournament.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} ·{' '}
              {tournament.teamMode.toUpperCase()} · {tournament.mapName}
            </span>
            <span className={statusColor}>{statusText}</span>
          </div>
        )}

        <div className="p-4 space-y-3">
          <div>
            <h3 className="text-base font-extrabold text-white leading-snug line-clamp-1">
              {tournament.title}
            </h3>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
              <Calendar className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>{formatDateTime(tournament.scheduledAt)}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-blue-500/15 text-left">
            <div>
              <div className="text-[11px] text-slate-400">Prize Pool</div>
              <div className="text-sm font-extrabold text-amber-300 tabular-nums">
                {formatMoney(tournament.prizePool, currency)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Per Kill</div>
              <div className="text-sm font-bold text-white tabular-nums">
                {formatMoney(tournament.perKillReward, currency)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Entry Fee</div>
              <div className="text-sm font-extrabold text-blue-400 tabular-nums">
                {tournament.entryFee === 0 ? 'FREE' : formatMoney(tournament.entryFee, currency)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 pb-4 pt-1 space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3 h-3 text-blue-400" />
              {slotCount}/{tournament.maxPlayers} Joined
            </span>
            <span>{Math.max(0, tournament.maxPlayers - slotCount)} slots left</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#070B14] overflow-hidden">
            <div
              className="h-full bg-[#2563EB] rounded-full transition-all"
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelect(tournament)}
          className={`w-full py-2.5 px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer ${
            isJoined
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
              : tournament.status === 'upcoming' && !isFull
                ? 'bg-[#2563EB] hover:bg-[#3B82F6] text-white'
                : 'bg-[#101C33] hover:bg-[#17284A] text-white border border-blue-500/25'
          }`}
        >
          {isJoined && <KeyRound className="w-3.5 h-3.5" />}
          <span>
            {isJoined
              ? 'Joined · View Room ID'
              : tournament.status === 'completed'
                ? 'View Results & Winners'
                : isFull
                  ? 'Lobby Full'
                  : tournament.status === 'live'
                    ? 'Inspect Live Room'
                    : 'Join Lobby'}
          </span>
        </button>
      </div>
    </article>
  );
}
