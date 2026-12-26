import { useMemo, useState } from 'react';
import { Award, Crown, ShieldCheck, Trophy } from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import type { LeaderboardEntry, MatchResult, Tournament } from '../shared/types';
import { AvatarImg } from './AvatarImg';

interface LeaderboardViewProps {
  currency: string;
  leaderboard: LeaderboardEntry[];
  tournaments: Tournament[];
  results: MatchResult[];
  onSelectTournament: (t: Tournament) => void;
}

type RankModeFilter = 'overall' | 'perkill' | 'survival' | 'free_match' | 'squad' | 'duo_per_kill';
type RankPeriod = 'all' | 'month' | 'week';

export function LeaderboardView({
  currency,
  leaderboard,
  tournaments,
  results,
  onSelectTournament,
}: LeaderboardViewProps) {
  const [tab, setTab] = useState<'leaderboard' | 'winners'>('leaderboard');
  const [period, setPeriod] = useState<RankPeriod>('all');
  const [modeFilter, setModeFilter] = useState<RankModeFilter>('overall');

  const completedWithResults = tournaments.filter(
    (t) => t.status === 'completed' || results.some((r) => r.tournamentId === t.id)
  );

  const rankedRows = useMemo(() => {
    const now = Date.now();
    const cutoff =
      period === 'week'
        ? now - 7 * 24 * 60 * 60 * 1000
        : period === 'month'
          ? now - 30 * 24 * 60 * 60 * 1000
          : 0;

    if (modeFilter === 'overall' && period === 'all') return leaderboard;

    const matchingTournamentIds = new Set(
      tournaments
        .filter((t) => {
          if (cutoff > 0) {
            const ts = Date.parse(t.scheduledAt);
            if (!Number.isNaN(ts) && ts < cutoff) return false;
          }
          if (modeFilter === 'perkill') return t.perKillReward >= 20;
          if (modeFilter === 'survival') return t.gameMode === 'br' && t.feeType === 'paid';
          if (modeFilter === 'free_match') return t.feeType === 'free';
          if (modeFilter === 'squad') return t.teamMode === 'squad';
          if (modeFilter === 'duo_per_kill') return t.teamMode === 'duo';
          return true;
        })
        .map((t) => t.id)
    );
    const agg = new Map<string, LeaderboardEntry>();
    for (const r of results) {
      if (!matchingTournamentIds.has(r.tournamentId)) continue;
      const existing = agg.get(r.userId);
      const basePlayer = leaderboard.find((p) => p.userId === r.userId);
      if (existing) {
        existing.matchesPlayed += 1;
        existing.matchesWon += r.rank === 1 ? 1 : 0;
        existing.totalKills += r.kills;
        existing.totalEarnings += r.prizeWon;
        existing.points += r.killPoints;
      } else {
        agg.set(r.userId, {
          userId: r.userId,
          name: basePlayer?.name || r.ffName,
          ffUid: r.ffUid,
          ffName: r.ffName,
          avatarUrl: basePlayer?.avatarUrl || '/pwa-192x192.png',
          verified: basePlayer?.verified ?? true,
          matchesPlayed: 1,
          matchesWon: r.rank === 1 ? 1 : 0,
          totalKills: r.kills,
          totalEarnings: r.prizeWon,
          points: r.killPoints,
        });
      }
    }
    return Array.from(agg.values()).sort(
      (a, b) => b.points - a.points || b.totalEarnings - a.totalEarnings
    );
  }, [modeFilter, period, leaderboard, tournaments, results]);

  const topThree = rankedRows.slice(0, 3);
  const restRows = rankedRows.slice(3);

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Leaderboard</h1>
          <p className="text-sm text-slate-400">
            Real top players, mode rankings, and verified match winners.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-[#0B1220] rounded-xl border border-blue-500/25 self-start">
          <button
            type="button"
            onClick={() => setTab('leaderboard')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'leaderboard'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Ranks Podium
          </button>
          <button
            type="button"
            onClick={() => setTab('winners')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'winners'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Winner List
          </button>
        </div>
      </div>

      {tab === 'leaderboard' ? (
        <div className="space-y-5">
          {/* All time | Month | Week */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B1220] border border-blue-500/25 max-w-md">
            {(
              [
                { id: 'all', label: 'All time' },
                { id: 'month', label: 'Month' },
                { id: 'week', label: 'Week' },
              ] as Array<{ id: RankPeriod; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  period === opt.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Horizontal Mode Filter Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[
              { id: 'overall', label: 'Overall' },
              { id: 'perkill', label: 'Per Kill' },
              { id: 'survival', label: 'Survival' },
              { id: 'free_match', label: 'Free Match' },
              { id: 'squad', label: 'Squad' },
              { id: 'duo_per_kill', label: 'Duo Per Kill' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setModeFilter(pill.id as RankModeFilter)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                  modeFilter === pill.id
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-[#0B1220] text-slate-300 border-blue-500/20 hover:border-blue-400/50 hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Top 3 Podium */}
          {topThree.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 items-end pt-2">
              <div className="order-1">
                {topThree[1] && (
                  <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-3 sm:p-5 text-center space-y-2">
                    <span className="inline-block font-mono text-[11px] font-extrabold text-slate-300">
                      #2
                    </span>
                    <div className="flex justify-center">
                      <AvatarImg src={topThree[1].avatarUrl} alt={topThree[1].ffName} sizeClass="w-12 h-12 sm:w-14 sm:h-14" />
                    </div>
                    <div className="font-bold text-white text-xs sm:text-sm truncate">{topThree[1].ffName}</div>
                    <div className="text-[11px] font-mono text-slate-400">{topThree[1].points} pts</div>
                    <div className="text-xs sm:text-sm font-extrabold text-emerald-400 font-mono tabular-nums">
                      {formatMoney(topThree[1].totalEarnings, currency)}
                    </div>
                  </div>
                )}
              </div>

              <div className="order-2">
                {topThree[0] && (
                  <div className="rounded-2xl bg-gradient-to-b from-[#0E1E3D] to-[#0B1220] border border-blue-400/60 p-4 sm:p-6 text-center space-y-2">
                    <Crown className="w-6 h-6 text-amber-400 mx-auto" />
                    <span className="inline-block font-mono text-[11px] font-extrabold text-amber-300">
                      #1 TOP
                    </span>
                    <div className="flex justify-center">
                      <AvatarImg src={topThree[0].avatarUrl} alt={topThree[0].ffName} sizeClass="w-14 h-14 sm:w-16 sm:h-16" />
                    </div>
                    <div className="font-extrabold text-white text-sm sm:text-base truncate">{topThree[0].ffName}</div>
                    <div className="text-[11px] sm:text-xs font-mono text-blue-300 leading-snug">
                      <span className="whitespace-nowrap">{topThree[0].points} pts</span>
                      <span className="hidden sm:inline"> · </span>
                      <span className="block sm:inline whitespace-nowrap">{topThree[0].totalKills} kills</span>
                    </div>
                    <div className="text-sm sm:text-base font-extrabold text-emerald-400 font-mono tabular-nums">
                      {formatMoney(topThree[0].totalEarnings, currency)}
                    </div>
                  </div>
                )}
              </div>

              <div className="order-3">
                {topThree[2] && (
                  <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-3 sm:p-5 text-center space-y-2">
                    <span className="inline-block font-mono text-[11px] font-extrabold text-amber-300/80">
                      #3
                    </span>
                    <div className="flex justify-center">
                      <AvatarImg src={topThree[2].avatarUrl} alt={topThree[2].ffName} sizeClass="w-12 h-12 sm:w-14 sm:h-14" />
                    </div>
                    <div className="font-bold text-white text-xs sm:text-sm truncate">{topThree[2].ffName}</div>
                    <div className="text-[11px] font-mono text-slate-400">{topThree[2].points} pts</div>
                    <div className="text-xs sm:text-sm font-extrabold text-emerald-400 font-mono tabular-nums">
                      {formatMoney(topThree[2].totalEarnings, currency)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Standings Table */}
          <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 overflow-hidden">
            {rankedRows.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <Trophy className="w-8 h-8 mx-auto text-blue-400/60" />
                <div className="text-sm font-bold text-white">No ranked players yet</div>
                <p className="text-xs text-slate-400">
                  Real player rankings appear automatically once matches are completed.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#070B14] text-xs font-bold text-slate-400 border-b border-blue-500/15">
                    <tr>
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-4">Player</th>
                      <th className="py-3 px-4">UID</th>
                      <th className="py-3 px-4 text-right">Wins</th>
                      <th className="py-3 px-4 text-right">Kills</th>
                      <th className="py-3 px-4 text-right">Points</th>
                      <th className="py-3 px-4 text-right">Winnings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-500/10">
                    {(restRows.length > 0 ? restRows : rankedRows).map((row, idx) => {
                      const rankNum = restRows.length > 0 ? idx + 4 : idx + 1;
                      return (
                        <tr key={row.userId} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-3 px-4 font-mono font-extrabold text-blue-400 tabular-nums">
                            #{rankNum}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <AvatarImg src={row.avatarUrl} alt={row.ffName} sizeClass="w-8 h-8 shrink-0" />
                              <div className="font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span>{row.ffName}</span>
                                {row.verified && (
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-label="Verified UID" />
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-400">{row.ffUid}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">{row.matchesWon}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">{row.totalKills}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300 font-bold">
                            {row.points}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 font-bold">
                            {formatMoney(row.totalEarnings, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {completedWithResults.length === 0 ? (
            <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-10 text-center space-y-1.5">
              <Trophy className="w-8 h-8 mx-auto text-blue-400/60" />
              <div className="text-sm font-bold text-white">No completed match results yet</div>
              <p className="text-xs text-slate-400">
                Verified tournament winner tables will be listed here after results are published.
              </p>
            </div>
          ) : (
            completedWithResults.map((t) => {
              const tResults = results
                .filter((r) => r.tournamentId === t.id)
                .sort((a, b) => a.rank - b.rank);
              return (
                <div
                  key={t.id}
                  className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-400">
                        {t.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} ·{' '}
                        {t.teamMode.toUpperCase()} · {formatDateTime(t.scheduledAt)}
                      </div>
                      <h3 className="text-lg font-extrabold text-white flex items-center gap-2 mt-0.5">
                        <Award className="w-4 h-4 text-amber-400" />
                        {t.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectTournament(t)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#101C33] hover:bg-[#17284A] text-xs font-bold text-white border border-blue-500/25 self-start whitespace-nowrap cursor-pointer"
                    >
                      Inspect Match
                    </button>
                  </div>

                  {tResults.length === 0 ? (
                    <p className="text-xs text-slate-400">Results pending publication.</p>
                  ) : (
                    <div className="overflow-x-auto border border-blue-500/15 rounded-xl">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-[#070B14] text-xs font-bold text-slate-400 border-b border-blue-500/15">
                          <tr>
                            <th className="py-2 px-3">Rank</th>
                            <th className="py-2 px-3">Winner / Player IGN</th>
                            <th className="py-2 px-3">UID</th>
                            <th className="py-2 px-3 text-right">Kills</th>
                            <th className="py-2 px-3 text-right">Points</th>
                            <th className="py-2 px-3 text-right">Prize</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-500/10">
                          {tResults.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2 px-3 font-mono font-bold text-blue-400">#{r.rank}</td>
                              <td className="py-2 px-3 font-bold text-white">{r.ffName}</td>
                              <td className="py-2 px-3 font-mono text-xs text-slate-400">{r.ffUid}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-200">{r.kills}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-200">{r.killPoints}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-400">
                                {formatMoney(r.prizeWon, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
