import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Award,
  Ban,
  Camera,
  Edit3,
  KeyRound,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../../lib/api';
import {
  adminCreateOrUpdateTournament,
  adminDeleteTournament,
  adminDisqualifyPlayer,
  adminIssueRefund,
  adminPublishResults,
  adminUpdateRoomCredentials,
  adminUpdateTournamentState,
  fetchRoomSecret,
} from '../../lib/firestoreService';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import { calculateMatchPayout } from '../../shared/rules';
import type {
  GameItem,
  GameMode,
  MatchResult,
  Registration,
  TeamMode,
  Tournament,
  TournamentStatus,
  User,
} from '../../shared/types';

interface AdminTournamentsTabProps {
  section: 'tournaments' | 'results';
  currency: string;
  tournaments: Tournament[];
  games?: GameItem[];
  registrations: Registration[];
  users: User[];
  results: MatchResult[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

interface RankPrizeRow {
  id: string;
  rank: string;
  prize: string;
}

function parseRulesAndPrizes(raw: string): { rules: string; rankPrizes: RankPrizeRow[] } {
  const marker = '\n\nPrizes by rank:';
  const idx = raw.indexOf(marker);
  if (idx === -1) return { rules: raw, rankPrizes: [] };
  const rules = raw.slice(0, idx).trim();
  const tail = raw.slice(idx + marker.length).trim();
  const rows: RankPrizeRow[] = [];
  for (const part of tail.split(',')) {
    const m = part.trim().match(/^#?(\d+)\s*:\s*(?:Rs\.?\s*)?(\d+(?:\.\d+)?)$/i);
    if (m) {
      rows.push({ id: `rp_${m[1]}_${rows.length}`, rank: m[1], prize: m[2] });
    }
  }
  return { rules, rankPrizes: rows };
}

function combineRulesAndPrizes(rules: string, rankPrizes: RankPrizeRow[]): string {
  const cleanRules = rules.trim();
  const validRows = rankPrizes.filter((r) => Number(r.rank) > 0 && Number(r.prize) >= 0);
  if (validRows.length === 0) return cleanRules.slice(0, 500);
  const prizeSummary = validRows
    .map((r) => `#${Number(r.rank)}: ${Number(r.prize)}`)
    .join(', ');
  const combined = cleanRules
    ? `${cleanRules}\n\nPrizes by rank: ${prizeSummary}`
    : `Prizes by rank: ${prizeSummary}`;
  return combined.slice(0, 500);
}

export function AdminTournamentsTab({
  section,
  currency,
  tournaments,
  games = [],
  registrations,
  users,
  results,
  onNotice,
  onError,
}: AdminTournamentsTabProps) {
  const tournamentGames = useMemo(
    () =>
      games
        .filter((g) => g.active && (g.gameType === 'tournament' || g.gameType === 'both'))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [games]
  );

  // Navigation mode: list | form | detail | results
  const [view, setView] = useState<'list' | 'form' | 'detail' | 'results'>('list');
  const [activeTournamentId, setActiveTournamentId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TournamentStatus>('all');
  const [rosterSearch, setRosterSearch] = useState('');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [teamMode, setTeamMode] = useState<TeamMode>('solo');
  const [gameMode, setGameMode] = useState<GameMode>('br');
  const [selectedGameId, setSelectedGameId] = useState<string>('');
  const [entryFee, setEntryFee] = useState('0');
  const [prizePool, setPrizePool] = useState('0');
  const [perKillReward, setPerKillReward] = useState('0');
  const [maxPlayers, setMaxPlayers] = useState('48');
  const [mapName, setMapName] = useState('Bermuda');
  const [scheduledAt, setScheduledAt] = useState(
    new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 16)
  );
  const [rulesText, setRulesText] = useState('No emulators. Fair play enforced.');
  const [rankPrizes, setRankPrizes] = useState<RankPrizeRow[]>([]);
  const [bannerUrl, setBannerUrl] = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);

  // Modals: Publish room & Start match confirm
  const [roomTarget, setRoomTarget] = useState<Tournament | null>(null);
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [roomPublished, setRoomPublished] = useState(true);
  const [startConfirmTarget, setStartConfirmTarget] = useState<Tournament | null>(null);
  const [dqTarget, setDqTarget] = useState<Registration | null>(null);
  const [dqReason, setDqReason] = useState('Rule violation (emulator / teaming / unfair play)');

  // Results & Winners state
  const [resultTournamentId, setResultTournamentId] = useState(tournaments[0]?.id || '');
  const [rankMap, setRankMap] = useState<Record<string, string>>({});
  const [killMap, setKillMap] = useState<Record<string, string>>({});
  const [creditPrizes, setCreditPrizes] = useState(true);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || null,
    [tournaments, activeTournamentId]
  );

  const editingJoinedCount = editingId
    ? registrations.filter((r) => r.tournamentId === editingId && r.status === 'joined').length
    : 0;

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setTeamMode('solo');
    setGameMode('br');
    setSelectedGameId(tournamentGames[0]?.id || '');
    setEntryFee('0');
    setPrizePool('0');
    setPerKillReward('0');
    setMaxPlayers('48');
    setMapName('Bermuda');
    setScheduledAt(new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 16));
    setRulesText('No emulators. Fair play enforced.');
    setRankPrizes([]);
    setBannerUrl('');
  };

  const openCreateForm = () => {
    resetForm();
    setView('form');
  };

  const startEdit = (t: Tournament) => {
    const parsed = parseRulesAndPrizes(t.rulesSummary || '');
    setEditingId(t.id);
    setTitle(t.title);
    setTeamMode(t.teamMode);
    setGameMode(t.gameMode);
    setSelectedGameId(t.gameId || '');
    setEntryFee(String(t.entryFee));
    setPrizePool(String(t.prizePool));
    setPerKillReward(String(t.perKillReward));
    setMaxPlayers(String(t.maxPlayers));
    setMapName(t.mapName);
    setScheduledAt(t.scheduledAt.slice(0, 16));
    setRulesText(parsed.rules);
    setRankPrizes(parsed.rankPrizes);
    setBannerUrl(t.bannerUrl && !t.bannerUrl.startsWith('/src/assets/images/') ? t.bannerUrl : '');
    setView('form');
  };

  const openDetail = (t: Tournament) => {
    setActiveTournamentId(t.id);
    setRosterSearch('');
    setView('detail');
  };

  const handleBannerFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 640, 0.72);
      setBannerUrl(compressed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process tournament photo.');
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const addRankPrizeRow = () => {
    setRankPrizes((prev) => [
      ...prev,
      { id: `rp_${Date.now()}_${prev.length}`, rank: String(prev.length + 1), prize: '0' },
    ]);
  };

  const computedRankPrizeSum = rankPrizes.reduce(
    (sum, r) => sum + (Number(r.prize) > 0 ? Number(r.prize) : 0),
    0
  );

  const saveTournament = async (createAnother: boolean) => {
    if (!title.trim()) {
      onError('Please enter a tournament title.');
      return;
    }
    setSaving(true);
    try {
      const chosenGame = games.find((g) => g.id === selectedGameId);
      const cleanEntry = Math.max(0, Number(entryFee) || 0);
      const cleanPrizePool =
        computedRankPrizeSum > 0
          ? Math.max(Number(prizePool) || 0, computedRankPrizeSum)
          : Math.max(0, Number(prizePool) || 0);
      const inferredMode: GameMode =
        chosenGame && /clash|cs\b/i.test(chosenGame.name) ? 'clash_squad' : gameMode;

      await adminCreateOrUpdateTournament(editingId, {
        title: title.trim(),
        feeType: cleanEntry === 0 ? 'free' : 'paid',
        teamMode,
        gameMode: inferredMode,
        entryFee: cleanEntry,
        prizePool: cleanPrizePool,
        perKillReward: Math.max(0, Number(perKillReward) || 0),
        maxPlayers: Math.max(2, Number(maxPlayers) || 48),
        mapName: mapName.trim() || 'Bermuda',
        scheduledAt: new Date(scheduledAt).toISOString(),
        rulesSummary: combineRulesAndPrizes(rulesText, rankPrizes),
        bannerUrl,
        gameId: chosenGame?.id || '',
        gameName: chosenGame?.name || '',
      });
      onNotice(editingId ? 'Tournament updated.' : 'Created tournament.');
      if (createAnother) {
        resetForm();
      } else {
        resetForm();
        setView('list');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save tournament.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitTournament = async (e: FormEvent) => {
    e.preventDefault();
    await saveTournament(false);
  };

  const openRoomModal = async (t: Tournament) => {
    setRoomTarget(t);
    setRoomPublished(true);
    const secret = await fetchRoomSecret(t.id);
    setRoomId(secret.roomId);
    setRoomPassword(secret.roomPassword);
  };

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomTarget || !roomId.trim()) {
      onError('Room ID is required.');
      return;
    }
    try {
      const joinedUserIds = registrations
        .filter((r) => r.tournamentId === roomTarget.id && r.status === 'joined')
        .map((r) => r.userId);
      await adminUpdateRoomCredentials({
        tournament: roomTarget,
        roomId: roomId.trim(),
        roomPassword: roomPassword.trim(),
        roomPublished,
        joinedUserIds,
      });
      onNotice(`Room published for ${roomTarget.title}.`);
      setRoomTarget(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update room.');
    }
  };

  const filteredTournaments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.gameName || '').toLowerCase().includes(q) ||
        t.mapName.toLowerCase().includes(q)
      );
    });
  }, [tournaments, searchQuery, statusFilter]);

  if (section === 'results') {
    const selectedTournament =
      tournaments.find((t) => t.id === resultTournamentId) || tournaments[0];
    const joinedPlayers = selectedTournament
      ? registrations.filter(
          (r) => r.tournamentId === selectedTournament.id && r.status === 'joined'
        )
      : [];

    const handlePublishResults = async (e: FormEvent) => {
      e.preventDefault();
      if (!selectedTournament) return;
      const entries = joinedPlayers.map((reg, idx) => ({
        userId: reg.userId,
        rank: Number(rankMap[reg.userId] || idx + 1),
        kills: Number(killMap[reg.userId] || 0),
      }));
      if (entries.length === 0) {
        onError('No joined players found in this tournament to score.');
        return;
      }
      try {
        await adminPublishResults({
          tournament: selectedTournament,
          entries,
          users,
          creditPrizes,
          existingResults: results,
          currency,
        });
        onNotice(`Published results for ${selectedTournament.title}.`);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Failed to publish results.');
      }
    };

    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-[#0D1321] border border-blue-500/20 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Award className="w-5 h-5 text-blue-400" />
                Winner Selection, Ranks &amp; Kill Points
              </h2>
              <p className="text-xs text-slate-400">
                Assign placements and kills for joined players, preview payouts, and credit winning wallets.
              </p>
            </div>
            <select
              aria-label="Select tournament for results"
              value={selectedTournament?.id || ''}
              onChange={(e) => setResultTournamentId(e.target.value)}
              className="rounded-xl bg-[#070B14] border border-white/15 px-3.5 py-2 text-sm text-white"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.status.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          {selectedTournament && (
            <form onSubmit={handlePublishResults} className="space-y-4">
              {joinedPlayers.length === 0 ? (
                <p className="py-6 text-sm text-slate-400">
                  No joined players in {selectedTournament.title} yet.
                </p>
              ) : (
                <div className="overflow-x-auto border border-white/10 rounded-xl">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#070B14] text-xs text-slate-400 border-b border-white/10">
                      <tr>
                        <th className="py-2.5 px-3">Slot</th>
                        <th className="py-2.5 px-3">Player IGN</th>
                        <th className="py-2.5 px-3">Rank</th>
                        <th className="py-2.5 px-3">Kills</th>
                        <th className="py-2.5 px-3 text-right">Points</th>
                        <th className="py-2.5 px-3 text-right">Calculated Prize</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {joinedPlayers.map((reg, idx) => {
                        const rank = Number(rankMap[reg.userId] || idx + 1);
                        const kills = Number(killMap[reg.userId] || 0);
                        const calc = calculateMatchPayout(rank, kills, selectedTournament);
                        return (
                          <tr key={reg.id}>
                            <td className="py-2.5 px-3 font-mono text-slate-400">
                              #{reg.slotNumber}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-white">{reg.ffName}</div>
                              <div className="text-xs font-mono text-slate-500">{reg.ffUid}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={1}
                                aria-label={`Rank for ${reg.ffName}`}
                                value={rankMap[reg.userId] ?? String(idx + 1)}
                                onChange={(e) =>
                                  setRankMap((p) => ({ ...p, [reg.userId]: e.target.value }))
                                }
                                className="w-20 rounded-lg bg-[#070B14] border border-white/15 px-2.5 py-1 text-sm font-mono text-white"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={0}
                                aria-label={`Kills for ${reg.ffName}`}
                                value={killMap[reg.userId] ?? '0'}
                                onChange={(e) =>
                                  setKillMap((p) => ({ ...p, [reg.userId]: e.target.value }))
                                }
                                className="w-20 rounded-lg bg-[#070B14] border border-white/15 px-2.5 py-1 text-sm font-mono text-white"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                              {calc.killPoints}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-400">
                              {formatMoney(calc.totalPrize, currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={creditPrizes}
                    onChange={(e) => setCreditPrizes(e.target.checked)}
                    className="rounded border-white/20 bg-[#070B14]"
                  />
                  Automatically credit calculated prizes to winner wallets &amp; leaderboard
                </label>
                <button
                  type="submit"
                  disabled={joinedPlayers.length === 0}
                  className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm disabled:opacity-50 cursor-pointer"
                >
                  Publish Match Results
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ===== SHARED MODALS (Room Publish & Start Match Confirm) =====
  const renderModals = () => (
    <>
      {roomTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveRoom}
            className="w-full max-w-md rounded-2xl bg-[#0D1321] border border-blue-500/25 p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-extrabold text-white">Publish room</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Only players who joined can see the room.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoomTarget(null)}
                aria-label="Close"
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label htmlFor="adm-room-id" className="block text-xs font-bold text-slate-200 mb-1">
                Room ID <span className="text-rose-400">*</span>
              </label>
              <input
                id="adm-room-id"
                type="text"
                required
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                placeholder="88420194"
                className="w-full rounded-xl bg-[#070B14] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label htmlFor="adm-room-pass" className="block text-xs font-bold text-slate-200 mb-1">
                Room password
              </label>
              <input
                id="adm-room-pass"
                type="text"
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="CS2026"
                className="w-full rounded-xl bg-[#070B14] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={roomPublished}
                onChange={(e) => setRoomPublished(e.target.checked)}
              />
              Notify all joined players immediately
            </label>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold cursor-pointer"
              >
                Submit
              </button>
              <button
                type="button"
                onClick={() => setRoomTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {startConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0D1321] border border-amber-400/30 p-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center mx-auto">
              <Play className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-white">Start match</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Joining closes. After the match, open Results to save kills, ranks and refunds, then publish.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = startConfirmTarget;
                  setStartConfirmTarget(null);
                  adminUpdateTournamentState(target, 'live', registrations, users)
                    .then(() => onNotice('Match is live.'))
                    .catch((e) => onError(e instanceof Error ? e.message : 'Unable to start match.'));
                }}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setStartConfirmTarget(null)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {dqTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const target = dqTarget;
              const player = users.find((u) => u.id === target.userId) || null;
              const tTitle =
                tournaments.find((x) => x.id === target.tournamentId)?.title || 'Tournament';
              setDqTarget(null);
              adminDisqualifyPlayer(target, player, tTitle, dqReason)
                .then(() =>
                  onNotice(`Disqualified ${target.ffName} (no refund) & sent notification.`)
                )
                .catch((err) => onError(err instanceof Error ? err.message : String(err)));
            }}
            className="w-full max-w-sm rounded-2xl bg-[#0C1520] border border-rose-500/35 p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ban className="w-5 h-5 text-rose-400 shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold text-white">Disqualify Player</h3>
                  <p className="text-[11px] text-rose-200/80">
                    {dqTarget.ffName} · No refund · Excluded from prizes
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDqTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['Emulator detected', 'Teaming / Hacking', 'Rule violation', 'No show'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDqReason(preset)}
                  className="px-2.5 py-1 rounded-lg bg-[#060B11] border border-white/10 text-[11px] font-semibold text-slate-300 hover:border-rose-400/50 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="dq-reason-input" className="block text-xs font-bold text-slate-200 mb-1">
                Reason (shown to player)
              </label>
              <input
                id="dq-reason-input"
                type="text"
                required
                maxLength={140}
                value={dqReason}
                onChange={(e) => setDqReason(e.target.value)}
                className="w-full rounded-xl bg-[#060B11] border border-white/15 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
              >
                Confirm Disqualify
              </button>
              <button
                type="button"
                onClick={() => setDqTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );

  // ===== INLINE RESULTS VIEW INSIDE TOURNAMENT =====
  if (view === 'results' && activeTournament) {
    const t = activeTournament;
    const eligiblePlayers = registrations.filter(
      (r) => r.tournamentId === t.id && r.status === 'joined'
    );
    const dqPlayers = registrations.filter(
      (r) => r.tournamentId === t.id && r.status === 'disqualified'
    );

    const handlePublishInlineResults = async (e: FormEvent) => {
      e.preventDefault();
      const entries = eligiblePlayers.map((reg, idx) => ({
        userId: reg.userId,
        rank: Number(rankMap[reg.userId] || idx + 1),
        kills: Number(killMap[reg.userId] || 0),
      }));
      if (entries.length === 0) {
        onError('No eligible (non-disqualified) joined players to score.');
        return;
      }
      try {
        await adminPublishResults({
          tournament: t,
          entries,
          users,
          creditPrizes,
          existingResults: results,
          currency,
        });
        onNotice(`Published results for ${t.title}.`);
        setView('detail');
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Failed to publish results.');
      }
    };

    return (
      <div className="space-y-5 max-w-3xl">
        <button
          type="button"
          onClick={() => setView('detail')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {t.title}
        </button>

        <div className="rounded-2xl bg-[#0C1520] border border-cyan-500/25 p-5 space-y-4">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-cyan-400" />
              Results &amp; Winners · {t.title}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Enter Rank &amp; Kills for eligible players. Disqualified players ({dqPlayers.length}) are excluded from prizes automatically.
            </p>
          </div>

          <form onSubmit={handlePublishInlineResults} className="space-y-4">
            {eligiblePlayers.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400 rounded-xl bg-[#060B11] border border-white/10">
                No eligible joined players in this tournament yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-white/10 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#060B11] text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-2.5 px-3">Slot</th>
                      <th className="py-2.5 px-3">Player</th>
                      <th className="py-2.5 px-3">Rank</th>
                      <th className="py-2.5 px-3">Kills</th>
                      <th className="py-2.5 px-3 text-right">Prize</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {eligiblePlayers.map((reg, idx) => {
                      const rank = Number(rankMap[reg.userId] || idx + 1);
                      const kills = Number(killMap[reg.userId] || 0);
                      const calc = calculateMatchPayout(rank, kills, t);
                      return (
                        <tr key={reg.id}>
                          <td className="py-2.5 px-3 font-mono text-slate-400">#{reg.slotNumber}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-white">{reg.ffName}</div>
                            <div className="text-[10px] font-mono text-slate-500">{reg.ffUid}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={1}
                              value={rankMap[reg.userId] ?? String(idx + 1)}
                              onChange={(e) =>
                                setRankMap((p) => ({ ...p, [reg.userId]: e.target.value }))
                              }
                              className="w-16 rounded-lg bg-[#060B11] border border-white/15 px-2 py-1 font-mono text-white"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={0}
                              value={killMap[reg.userId] ?? '0'}
                              onChange={(e) =>
                                setKillMap((p) => ({ ...p, [reg.userId]: e.target.value }))
                              }
                              className="w-16 rounded-lg bg-[#060B11] border border-white/15 px-2 py-1 font-mono text-white"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                            {formatMoney(calc.totalPrize, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setDqReason('Rule violation');
                                setDqTarget(reg);
                              }}
                              className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold cursor-pointer whitespace-nowrap"
                            >
                              DQ
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={creditPrizes}
                  onChange={(e) => setCreditPrizes(e.target.checked)}
                />
                Auto-credit winning wallets &amp; update leaderboard
              </label>
              <button
                type="submit"
                disabled={eligiblePlayers.length === 0}
                className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#060B11] font-extrabold text-sm disabled:opacity-50 cursor-pointer"
              >
                Publish Results
              </button>
            </div>
          </form>
        </div>

        {renderModals()}
      </div>
    );
  }

  // ===== VIEW TOURNAMENT SCREEN (matching Video 3) =====
  if (view === 'detail' && activeTournament) {
    const t = activeTournament;
    const tRegistrations = registrations.filter((r) => r.tournamentId === t.id);
    const tResults = results.filter((res) => res.tournamentId === t.id);
    const q = rosterSearch.trim().toLowerCase();
    const visibleRegs = tRegistrations.filter(
      (r) =>
        !q ||
        r.ffName.toLowerCase().includes(q) ||
        r.ffUid.toLowerCase().includes(q) ||
        (r.teamName || '').toLowerCase().includes(q)
    );
    const parsed = parseRulesAndPrizes(t.rulesSummary || '');

    return (
      <div className="space-y-5 max-w-3xl">
        <button
          type="button"
          onClick={() => setView('list')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-400 hover:text-blue-300 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Tournaments
        </button>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold text-white">View Tournament</h2>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                t.status === 'live'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : t.status === 'upcoming'
                    ? 'bg-blue-500/20 text-blue-300'
                    : 'bg-slate-800 text-slate-300'
              }`}
            >
              {t.status}
            </span>
          </div>

          {/* Action pills matching Video 3 */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => startEdit(t)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => openRoomModal(t)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {t.roomPublished ? 'Change room' : 'Publish room'}
            </button>
            <button
              type="button"
              onClick={() => setView('results')}
              className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#060B11] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              Results
            </button>
            {t.status === 'upcoming' && (
              <button
                type="button"
                onClick={() => setStartConfirmTarget(t)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Start match
              </button>
            )}
            {t.status === 'live' && (
              <button
                type="button"
                onClick={() =>
                  adminUpdateTournamentState(t, 'completed', registrations, users)
                    .then(() => onNotice(`${t.title} marked completed.`))
                    .catch((e) => onError(e instanceof Error ? e.message : String(e)))
                }
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Complete match
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                adminDeleteTournament(t, registrations, users)
                  .then(() => {
                    onNotice(`Cancelled & deleted ${t.title}.`);
                    setView('list');
                  })
                  .catch((e) => onError(e instanceof Error ? e.message : String(e)))
              }
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Cancel match
            </button>
          </div>
        </div>

        {/* Clean read-only summary card matching Video 3 */}
        <div className="rounded-2xl bg-[#0D1321] border border-blue-500/20 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Game</div>
              <div className="font-bold text-white">
                {t.gameName || (t.gameMode === 'clash_squad' ? 'Clash Squad' : 'Battle Royale')}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Title</div>
              <div className="font-bold text-white">{t.title}</div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Mode</div>
              <span className="inline-block px-2.5 py-1 rounded-lg bg-[#2563EB]/20 border border-blue-500/35 text-blue-300 text-xs font-bold uppercase">
                {t.teamMode}
              </span>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Map</div>
              <div className="font-semibold text-white">{t.mapName}</div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">
                Starts at (Nepal time)
              </div>
              <div className="font-mono text-xs text-slate-200">{formatDateTime(t.scheduledAt)}</div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Total players</div>
              <div className="font-mono text-white">
                {tRegistrations.filter((r) => r.status === 'joined').length} / {t.maxPlayers}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Entry fee</div>
              <div className="font-mono text-white">
                {t.entryFee === 0 ? 'FREE' : formatMoney(t.entryFee, currency)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">
                Reward per kill / Prize Pool
              </div>
              <div className="font-mono text-emerald-300">
                {formatMoney(t.perKillReward, currency)} / {formatMoney(t.prizePool, currency)}
              </div>
            </div>
          </div>

          {parsed.rankPrizes.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Prizes by rank</div>
              <div className="flex flex-wrap gap-2">
                {parsed.rankPrizes.map((rp) => (
                  <span
                    key={rp.id}
                    className="px-2.5 py-1 rounded-lg bg-[#070B14] border border-white/10 text-xs font-mono text-amber-300"
                  >
                    #{rp.rank}: {formatMoney(Number(rp.prize), currency)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {parsed.rules && (
            <div className="pt-2 border-t border-white/10">
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Rules</div>
              <p className="text-xs text-slate-300 whitespace-pre-wrap">{parsed.rules}</p>
            </div>
          )}
        </div>

        {/* Players & results table matching Video 3 */}
        <div className="rounded-2xl bg-[#0D1321] border border-blue-500/20 overflow-hidden">
          <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-extrabold text-white">
              Players &amp; results ({tRegistrations.length})
            </h3>
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search"
                className="w-full rounded-xl bg-[#070B14] border border-white/10 pl-9 pr-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          {visibleRegs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No tournament entries
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#070B14] text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2.5 px-3">Slot</th>
                    <th className="py-2.5 px-3">Player</th>
                    <th className="py-2.5 px-3">In-game name</th>
                    <th className="py-2.5 px-3 text-right">Kills</th>
                    <th className="py-2.5 px-3 text-right">Rank</th>
                    <th className="py-2.5 px-3 text-right">Status / Action</th>
                    <th className="py-2.5 px-3 text-right">Prize</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {visibleRegs.map((r) => {
                    const player = users.find((u) => u.id === r.userId);
                    const res = tResults.find((x) => x.userId === r.userId);
                    return (
                      <tr key={r.id} className={r.status === 'disqualified' ? 'bg-rose-500/5' : ''}>
                        <td className="py-2.5 px-3 font-mono text-slate-400">#{r.slotNumber}</td>
                        <td className="py-2.5 px-3 text-slate-200">
                          {player?.name || r.teamName || 'Player'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-white">
                          <div className="flex items-center gap-1.5">
                            <span>{r.ffName}</span>
                            {r.status === 'disqualified' && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-extrabold uppercase">
                                DQ
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">{r.ffUid}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-200">
                          {res ? res.kills : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-200">
                          {res ? `#${res.rank}` : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {r.status === 'joined' ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setDqReason('Rule violation');
                                  setDqTarget(r);
                                }}
                                className="px-2 py-1 rounded bg-rose-600/25 hover:bg-rose-600/40 text-rose-300 font-bold whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                              >
                                <Ban className="w-3 h-3" />
                                Disqualify
                              </button>
                              {player && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    adminIssueRefund(r, player, 'Removed by admin')
                                      .then(() =>
                                        onNotice(
                                          `Removed ${r.ffName} and refunded ${formatMoney(r.paidAmount, currency)}.`
                                        )
                                      )
                                      .catch((e) =>
                                        onError(e instanceof Error ? e.message : String(e))
                                      )
                                  }
                                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold whitespace-nowrap cursor-pointer"
                                >
                                  Refund
                                </button>
                              )}
                            </div>
                          ) : (
                            <span
                              className={`font-bold capitalize ${
                                r.status === 'disqualified' ? 'text-rose-400' : 'text-slate-500'
                              }`}
                            >
                              {r.status}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-400">
                          {res ? formatMoney(res.prizeWon, currency) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {renderModals()}
      </div>
    );
  }

  // ===== CREATE / EDIT TOURNAMENT FORM (matching Videos 2 & 3) =====
  if (view === 'form') {
    return (
      <div className="space-y-5 max-w-2xl">
        <form
          onSubmit={handleSubmitTournament}
          className="rounded-2xl bg-[#0D1321] border border-blue-500/20 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-white">
              {editingId ? 'Edit Tournament' : 'Create Tournament'}
            </h2>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setView('list');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Back
            </button>
          </div>

          {/* Game* pill buttons matching Video 2/3 */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-200">
              Game <span className="text-rose-400">*</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {tournamentGames.length > 0 ? (
                tournamentGames.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGameId(g.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      selectedGameId === g.id
                        ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                        : 'bg-[#070B14] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {g.name}
                  </button>
                ))
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGameId('');
                      setGameMode('br');
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      gameMode === 'br'
                        ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                        : 'bg-[#070B14] border-white/10 text-slate-300'
                    }`}
                  >
                    Battle Royale (BR)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGameId('');
                      setGameMode('clash_squad');
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      gameMode === 'clash_squad'
                        ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                        : 'bg-[#070B14] border-white/10 text-slate-300'
                    }`}
                  >
                    Clash Squad
                  </button>
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Only tournament games are listed (Games page: Game type).
            </p>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-200">
              Title <span className="text-rose-400">*</span>
            </span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bermuda Pro Cup #43"
              className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white"
            />
          </label>

          {/* Mode* pill buttons matching Video 2/3 */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-slate-200">
              Mode <span className="text-rose-400">*</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {(['solo', 'duo', 'squad'] as TeamMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTeamMode(m)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border capitalize transition-colors cursor-pointer ${
                    teamMode === m
                      ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                      : 'bg-[#070B14] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-200">Map</span>
            <input
              type="text"
              required
              value={mapName}
              onChange={(e) => setMapName(e.target.value)}
              placeholder="Bermuda"
              className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-200">
              Starts at (Nepal time) <span className="text-rose-400">*</span>
            </span>
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-200">
              Total players <span className="text-rose-400">*</span>
            </span>
            <input
              type="number"
              min={2}
              max={100}
              required
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(e.target.value)}
              className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-white"
            />
          </label>

          <div className="space-y-1">
            <label htmlFor="adm-t-entry" className="block text-xs font-bold text-slate-200">
              Entry fee <span className="text-rose-400">*</span>
            </label>
            <div className="flex items-center rounded-xl bg-[#070B14] border border-white/10 focus-within:border-[#3B82F6] overflow-hidden">
              <span className="px-3 text-xs font-bold text-slate-400 border-r border-white/10">
                {currency}
              </span>
              <input
                id="adm-t-entry"
                type="number"
                min={0}
                disabled={editingJoinedCount > 0}
                value={entryFee}
                onChange={(e) => setEntryFee(e.target.value)}
                className="flex-1 bg-transparent px-3 py-2.5 text-sm font-mono text-white focus:outline-none disabled:opacity-50"
              />
            </div>
            <p className="text-[11px] text-slate-400">Cannot be changed after players join.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="adm-t-kill" className="block text-xs font-bold text-slate-200">
                Reward per kill
              </label>
              <div className="flex items-center rounded-xl bg-[#070B14] border border-white/10 focus-within:border-[#3B82F6] overflow-hidden">
                <span className="px-3 text-xs font-bold text-slate-400 border-r border-white/10">
                  {currency}
                </span>
                <input
                  id="adm-t-kill"
                  type="number"
                  min={0}
                  value={perKillReward}
                  onChange={(e) => setPerKillReward(e.target.value)}
                  className="flex-1 bg-transparent px-3 py-2.5 text-sm font-mono text-white focus:outline-none"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="adm-t-prize" className="block text-xs font-bold text-slate-200">
                Total prize pool
              </label>
              <div className="flex items-center rounded-xl bg-[#070B14] border border-white/10 focus-within:border-[#3B82F6] overflow-hidden">
                <span className="px-3 text-xs font-bold text-slate-400 border-r border-white/10">
                  {currency}
                </span>
                <input
                  id="adm-t-prize"
                  type="number"
                  min={0}
                  value={prizePool}
                  onChange={(e) => setPrizePool(e.target.value)}
                  className="flex-1 bg-transparent px-3 py-2.5 text-sm font-mono text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Prizes by rank section matching Video 2/3 */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Prizes by rank</span>
              {computedRankPrizeSum > 0 && (
                <span className="text-[11px] font-mono text-emerald-400">
                  Sum: {formatMoney(computedRankPrizeSum, currency)}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {rankPrizes.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl bg-[#070B14] border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400">Rank #{row.rank}</span>
                    <button
                      type="button"
                      onClick={() => setRankPrizes((p) => p.filter((x) => x.id !== row.id))}
                      aria-label="Remove rank prize"
                      className="text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      placeholder="Rank"
                      value={row.rank}
                      onChange={(e) =>
                        setRankPrizes((p) =>
                          p.map((x) => (x.id === row.id ? { ...x, rank: e.target.value } : x))
                        )
                      }
                      className="rounded-lg bg-[#0D1321] border border-white/10 px-3 py-2 text-sm font-mono text-white"
                    />
                    <div className="flex items-center rounded-lg bg-[#0D1321] border border-white/10 overflow-hidden">
                      <span className="px-2.5 text-xs text-slate-400 border-r border-white/10">
                        {currency}
                      </span>
                      <input
                        type="number"
                        min={0}
                        placeholder="Prize"
                        value={row.prize}
                        onChange={(e) =>
                          setRankPrizes((p) =>
                            p.map((x) => (x.id === row.id ? { ...x, prize: e.target.value } : x))
                          )
                        }
                        className="flex-1 bg-transparent px-2.5 py-2 text-sm font-mono text-white focus:outline-none w-full"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addRankPrizeRow}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to prizes by rank
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-200">Rules</span>
            <textarea
              rows={3}
              value={rulesText}
              onChange={(e) => setRulesText(e.target.value)}
              placeholder="No emulators, mobile players only..."
              className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white"
            />
          </label>

          {/* Optional Banner Photo Upload */}
          <div className="rounded-xl bg-[#070B14] border border-blue-500/20 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-blue-400" />
                  Tournament Photo (Optional)
                </div>
                <div className="text-[11px] text-slate-400">
                  Shown on Home &amp; Tournaments card.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-bold cursor-pointer">
                  {uploadingBanner ? 'Compressing...' : bannerUrl ? 'Change Photo' : '+ Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingBanner}
                    onChange={handleBannerFileChange}
                    className="sr-only"
                  />
                </label>
                {bannerUrl && (
                  <button
                    type="button"
                    onClick={() => setBannerUrl('')}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-300 cursor-pointer"
                    aria-label="Remove tournament photo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
            {bannerUrl && (
              <div className="w-full max-w-xs aspect-video rounded-lg overflow-hidden border border-white/10 bg-black">
                <img src={bannerUrl} alt="Tournament preview" className="w-full h-full object-cover" />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={uploadingBanner || saving}
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white font-extrabold text-sm cursor-pointer"
            >
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Create'}
            </button>
            {!editingId && (
              <button
                type="button"
                disabled={uploadingBanner || saving}
                onClick={() => void saveTournament(true)}
                className="min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
              >
                Create &amp; create another
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                resetForm();
                setView('list');
              }}
              className="min-h-[42px] px-4 py-2.5 rounded-xl bg-transparent hover:bg-white/5 border border-white/10 text-slate-300 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ===== TOURNAMENTS LIST VIEW (matching Video 2) =====
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white">Tournaments</h2>
          <p className="text-xs text-slate-400">
            Tap any tournament row to Publish Room, Start Match, or view Players &amp; results.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New tournament
        </button>
      </div>

      <div className="rounded-2xl bg-[#0D1321] border border-blue-500/20 overflow-hidden">
        <div className="p-3.5 border-b border-white/10 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search tournaments"
              className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'upcoming', 'live', 'completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#070B14] border border-white/10 text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredTournaments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No tournaments found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#070B14] text-xs text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-3 px-4">Starts</th>
                  <th className="py-3 px-4">Title</th>
                  <th className="py-3 px-4">Game</th>
                  <th className="py-3 px-4 text-right">Entry / Prize</th>
                  <th className="py-3 px-4 text-right">Players</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredTournaments.map((t) => {
                  const count = registrations.filter(
                    (r) => r.tournamentId === t.id && r.status === 'joined'
                  ).length;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => openDetail(t)}
                      className="hover:bg-white/[0.03] cursor-pointer"
                    >
                      <td className="py-3 px-4 text-xs font-mono text-slate-300 whitespace-nowrap">
                        {formatDateTime(t.scheduledAt)}
                      </td>
                      <td className="py-3 px-4 font-bold text-white whitespace-nowrap">
                        {t.title}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {t.gameName || (t.gameMode === 'br' ? 'BR' : 'Clash Squad')} ·{' '}
                        {t.teamMode.toUpperCase()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs whitespace-nowrap">
                        <span className="text-blue-300">
                          {t.entryFee === 0 ? 'FREE' : formatMoney(t.entryFee, currency)}
                        </span>
                        <span className="text-slate-500"> / </span>
                        <span className="text-amber-300">{formatMoney(t.prizePool, currency)}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-200 whitespace-nowrap">
                        {count || t.joinedCount || 0}/{t.maxPlayers}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-bold uppercase ${
                            t.status === 'live'
                              ? 'text-emerald-400'
                              : t.status === 'upcoming'
                                ? 'text-blue-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {t.status}
                        </span>
                        {t.roomPublished && (
                          <div className="text-[10px] text-emerald-300 font-semibold">Room Live</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {renderModals()}
    </div>
  );
}
