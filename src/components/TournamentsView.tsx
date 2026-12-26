import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Calendar,
  Check,
  Copy,
  KeyRound,
  Plus,
  Search,
  Share2,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import { db } from '../lib/firebase';
import {
  createRoomShareCode,
  fetchChallengeRoomSecret,
  fetchRoomShareByCode,
} from '../lib/firestoreService';
import { filterTournaments } from '../shared/rules';
import type {
  Challenge,
  ChallengeMode,
  FeeType,
  GameItem,
  GameMode,
  Registration,
  TeamMode,
  Tournament,
  TournamentStatus,
  User,
} from '../shared/types';
import type { TournamentNavPreset } from './HomeDashboard';
import { TournamentCard } from './TournamentCard';

interface PublicRosterRow {
  tournamentId: string;
  slotNumber: number;
  ffName: string;
  ffUid: string;
  teamName: string;
  partnerUids?: string[];
  status: string;
}

interface SharedRoomResult {
  shareCode: string;
  matchType: 'tournament' | 'challenge';
  matchId: string;
  matchTitle: string;
  roomId: string;
  roomPassword: string;
}

interface TournamentsViewProps {
  mode: 'all' | 'my-matches';
  user: User | null;
  currency: string;
  tournaments: Tournament[];
  games?: GameItem[];
  challenges?: Challenge[];
  publicRosters?: PublicRosterRow[];
  slotCounts: Record<string, number>;
  userRegistrations: Registration[];
  initialPreset?: TournamentNavPreset | null;
  onSelectTournament: (t: Tournament) => void;
  onNavigate?: (tab: string, preset?: TournamentNavPreset) => void;
  onRefresh?: () => Promise<void>;
  onOpenAuth: () => void;
}

export function TournamentsView({
  mode,
  user,
  currency,
  tournaments,
  games = [],
  challenges = [],
  publicRosters = [],
  slotCounts,
  userRegistrations,
  initialPreset,
  onSelectTournament,
  onNavigate,
  onOpenAuth,
}: TournamentsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | TournamentStatus>(
    initialPreset?.status || 'all'
  );
  const [feeFilter, setFeeFilter] = useState<'all' | FeeType>(initialPreset?.feeType || 'all');
  const [teamFilter, setTeamFilter] = useState<'all' | TeamMode>(initialPreset?.teamMode || 'all');
  const [gameFilter, setGameFilter] = useState<'all' | GameMode>(initialPreset?.gameMode || 'all');
  const [gameIdFilter, setGameIdFilter] = useState<string>(initialPreset?.gameId || '');
  const [onlyPerKill, setOnlyPerKill] = useState(Boolean(initialPreset?.onlyPerKill));
  const [search, setSearch] = useState('');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'schedule'>('grid');

  const tournamentGames = useMemo(
    () =>
      games
        .filter((g) => g.active && (g.gameType === 'tournament' || g.gameType === 'both'))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [games]
  );

  const [myTab, setMyTab] = useState<'all' | 'tournaments' | 'challenges'>('all');
  const [myChallengeMode, setMyChallengeMode] = useState<'all' | ChallengeMode>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [roomSecrets, setRoomSecrets] = useState<
    Record<string, { roomId: string; roomPassword: string }>
  >({});
  const [challengeRoomSecrets, setChallengeRoomSecrets] = useState<
    Record<string, { roomId: string; roomPassword: string }>
  >({});
  const [shareCodes, setShareCodes] = useState<Record<string, string>>({});
  const [sharingKey, setSharingKey] = useState<string | null>(null);
  const [shareError, setShareError] = useState('');

  const [lookupCode, setLookupCode] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupResult, setLookupResult] = useState<SharedRoomResult | null>(null);

  useEffect(() => {
    if (!initialPreset) return;
    setStatusFilter(initialPreset.status || 'all');
    setFeeFilter(initialPreset.feeType || 'all');
    setTeamFilter(initialPreset.teamMode || 'all');
    setGameFilter(initialPreset.gameMode || 'all');
    setGameIdFilter(initialPreset.gameId || '');
    setOnlyPerKill(Boolean(initialPreset.onlyPerKill));
  }, [initialPreset]);

  const activeRegs = useMemo(
    () => userRegistrations.filter((r) => r.status === 'joined'),
    [userRegistrations]
  );
  const joinedIds = useMemo(() => new Set(activeRegs.map((r) => r.tournamentId)), [activeRegs]);
  const regByTournament = useMemo(
    () => new Map(activeRegs.map((r) => [r.tournamentId, r])),
    [activeRegs]
  );

  const teammateRosterByTournament = useMemo(() => {
    const map = new Map<string, PublicRosterRow>();
    const uid = user?.ffUid?.trim();
    if (!uid) return map;
    for (const r of publicRosters) {
      if (r.status !== 'joined' || joinedIds.has(r.tournamentId)) continue;
      if (Array.isArray(r.partnerUids) && r.partnerUids.includes(uid)) {
        map.set(r.tournamentId, r);
      }
    }
    return map;
  }, [publicRosters, user?.ffUid, joinedIds]);

  const allMyChallenges = useMemo(() => {
    if (!user) return [];
    const uid = user.ffUid?.trim();
    return challenges
      .filter((ch) => {
        if (ch.creatorId === user.id || ch.opponentId === user.id) return true;
        if (!uid) return false;
        const cPartners = ch.creatorPartnerUids || [];
        const oPartners = ch.opponentPartnerUids || [];
        return cPartners.includes(uid) || oPartners.includes(uid);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [challenges, user]);

  const myChallenges = useMemo(() => {
    if (myChallengeMode === 'all') return allMyChallenges;
    return allMyChallenges.filter((ch) => ch.mode === myChallengeMode);
  }, [allMyChallenges, myChallengeMode]);

  useEffect(() => {
    if (mode !== 'my-matches' || !user) return;
    const targets = tournaments.filter((t) => joinedIds.has(t.id) && t.status !== 'cancelled');
    if (targets.length === 0) return;
    const unsubs = targets.map((t) =>
      onSnapshot(
        doc(db, 'tournaments', t.id, 'private', 'room'),
        (snap) => {
          if (!snap.exists()) {
            setRoomSecrets((prev) => {
              if (!prev[t.id]) return prev;
              const next = { ...prev };
              delete next[t.id];
              return next;
            });
            return;
          }
          const data = snap.data();
          const roomId = String(data.roomId || '').trim();
          const roomPassword = String(data.roomPassword || '').trim();
          setRoomSecrets((prev) => ({
            ...prev,
            [t.id]: { roomId, roomPassword },
          }));
        },
        () => {
          // ignore transient errors
        }
      )
    );
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [mode, user?.id, tournaments, joinedIds]);

  useEffect(() => {
    if (mode !== 'my-matches' || !user) return;
    let active = true;
    const targets = myChallenges.filter(
      (ch) =>
        ch.roomPublished && (ch.creatorId === user.id || ch.opponentId === user.id)
    );
    if (targets.length === 0) return;
    Promise.all(
      targets.map(async (ch) => {
        const secret = await fetchChallengeRoomSecret(ch.id);
        return [ch.id, secret] as const;
      })
    ).then((entries) => {
      if (!active) return;
      const map: Record<string, { roomId: string; roomPassword: string }> = {};
      for (const [id, secret] of entries) {
        map[id] = secret;
      }
      setChallengeRoomSecrets(map);
    });
    return () => {
      active = false;
    };
  }, [mode, user?.id, myChallenges]);

  const copyValue = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleLookupRoomCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    setLookupResult(null);
    const cleaned = lookupCode.trim().toUpperCase();
    if (cleaned.length < 8) {
      setLookupError('Enter the 8-character Teammate Room Code shared by your captain.');
      return;
    }
    setLookupLoading(true);
    try {
      const res = await fetchRoomShareByCode(cleaned);
      if (!res) {
        setLookupError('No room found for this code. Double-check with your teammate.');
      } else {
        setLookupResult(res);
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Could not load shared room.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleGenerateShareCode = async (params: {
    key: string;
    matchType: 'tournament' | 'challenge';
    matchId: string;
    matchTitle: string;
    roomId: string;
    roomPassword: string;
  }) => {
    if (!user) return;
    setShareError('');
    setSharingKey(params.key);
    try {
      const code = await createRoomShareCode({
        matchType: params.matchType,
        matchId: params.matchId,
        matchTitle: params.matchTitle,
        ownerId: user.id,
        roomId: params.roomId,
        roomPassword: params.roomPassword,
      });
      setShareCodes((prev) => ({ ...prev, [params.key]: code }));
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Failed to generate teammate code.');
    } finally {
      setSharingKey(null);
    }
  };

  if (mode === 'my-matches') {
    const joinedTournaments = tournaments.filter(
      (t) => joinedIds.has(t.id) || teammateRosterByTournament.has(t.id)
    );

    const teammateLookupCard = (
      <div className="rounded-2xl bg-[#181030] border border-violet-300/20 p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              Teammate Room Code Access
            </h2>
            <p className="text-xs text-violet-300/80">
              Arko jana le pani herna milne — enter your captain&apos;s 8-character code to unlock Room ID &amp; Password.
            </p>
          </div>
        </div>

        <form onSubmit={handleLookupRoomCode} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
            placeholder="e.g. X7K9P2MN"
            maxLength={16}
            aria-label="Teammate Room Code"
            className="flex-1 rounded-xl bg-[#110B24] border border-violet-300/20 px-4 py-2.5 text-sm font-mono tracking-wider uppercase text-white placeholder-violet-300/40 focus:outline-none focus:border-emerald-400"
          />
          <button
            type="submit"
            disabled={lookupLoading}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs uppercase tracking-wide whitespace-nowrap"
          >
            {lookupLoading ? 'Checking...' : 'View Room'}
          </button>
        </form>

        {lookupError && <p className="text-xs text-blue-400 font-semibold">{lookupError}</p>}

        {lookupResult && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase text-emerald-300">
                {lookupResult.matchType === 'challenge' ? 'Challenge Room' : 'Tournament Room'} · Code {lookupResult.shareCode}
              </div>
              <div className="text-sm font-extrabold text-white">{lookupResult.matchTitle}</div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-violet-100">
                <span>
                  Room ID: <strong className="font-mono text-white">{lookupResult.roomId || 'Pending'}</strong>
                </span>
                <span>
                  Password: <strong className="font-mono text-white">{lookupResult.roomPassword || 'Pending'}</strong>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                copyValue(
                  `lookup_${lookupResult.shareCode}`,
                  `ID: ${lookupResult.roomId} | Pass: ${lookupResult.roomPassword}`
                )
              }
              className="px-3.5 py-2 rounded-xl bg-black/40 hover:bg-black/60 border border-emerald-400/30 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-center"
            >
              {copiedId === `lookup_${lookupResult.shareCode}` ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy ID &amp; Pass
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );

    if (!user) {
      return (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-white">My Match</h1>
            <p className="text-sm text-slate-400">
              View joined tournaments, custom challenges, Room ID / Password, and teammate room shares.
            </p>
          </div>

          {teammateLookupCard}

          <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-10 text-center space-y-4">
            <h2 className="text-xl font-extrabold text-white">Sign In to View Your Matches</h2>
            <p className="text-sm text-violet-300/80 max-w-md mx-auto">
              Log in with Google to see your joined tournament slots, active challenges, and Room ID &amp; Password.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm"
            >
              Sign In / Register UID
            </button>
          </div>
        </div>
      );
    }

    const showTournaments = myTab === 'all' || myTab === 'tournaments';
    const showChallenges = myTab === 'all' || myTab === 'challenges';

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-white">My Match</h1>
            <p className="text-sm text-slate-400">
              Joined tournaments, active challenges, Room ID &amp; Password, and teammate access.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('challenges')}
              className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-xs inline-flex items-center gap-1.5 self-start whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Create Match
            </button>
          )}
        </div>

        {teammateLookupCard}

        {shareError && (
          <div className="rounded-xl bg-blue-500/15 border border-blue-500/40 px-4 py-2.5 text-xs text-sky-200 font-semibold">
            {shareError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              id: 'all' as const,
              label: `All (${joinedTournaments.length + allMyChallenges.length})`,
            },
            { id: 'tournaments' as const, label: `Tournaments (${joinedTournaments.length})` },
            { id: 'challenges' as const, label: `Challenges (${allMyChallenges.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMyTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                myTab === tab.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-[#181030] text-violet-200 border-violet-300/15 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {showTournaments && (
          <section className="space-y-3">
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              Joined &amp; Teammate Tournaments ({joinedTournaments.length})
            </h2>

            {joinedTournaments.length === 0 ? (
              <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-8 text-center text-violet-300/80 text-sm">
                No joined tournaments yet. Browse Survival BR or Clash Squad lobbies to reserve Slot #1, #2...
              </div>
            ) : (
              <div className="space-y-3.5">
                {joinedTournaments.map((t) => {
                  const reg = regByTournament.get(t.id);
                  const teammateRow = teammateRosterByTournament.get(t.id);
                  const secret = roomSecrets[t.id];
                  const shareKey = `t_${t.id}`;
                  const generatedCode = shareCodes[shareKey];
                  const isCaptain = Boolean(reg);
                  const slotNum = reg?.slotNumber ?? teammateRow?.slotNumber ?? 1;
                  const teamLabel = reg?.teamName || teammateRow?.teamName || user.ffName;

                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl bg-[#181030] border border-violet-300/15 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="text-xs font-medium text-violet-300/80">
                          {t.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} ·{' '}
                          {t.teamMode.toUpperCase()} · {t.mapName} ·{' '}
                          <span className="text-amber-400 font-bold">{t.status.toUpperCase()}</span>
                          {!isCaptain && (
                            <span className="ml-2 text-emerald-400 font-bold">· Teammate Slot</span>
                          )}
                        </div>
                        <h3 className="text-lg font-extrabold text-white truncate">{t.title}</h3>
                        <div className="text-xs text-violet-200 tabular-nums">
                          Slot #{slotNum} · Team {teamLabel} · Scheduled {formatDateTime(t.scheduledAt)}
                        </div>
                      </div>

                      <div className="flex flex-col sm:items-end gap-2.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          {isCaptain && secret?.roomId ? (
                            <>
                              <div className="flex items-center gap-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2">
                                <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
                                <div className="text-xs">
                                  <div className="text-violet-100">
                                    Room ID:{' '}
                                    <span className="font-mono font-bold text-white">{secret.roomId}</span>
                                  </div>
                                  <div className="text-violet-100">
                                    Password:{' '}
                                    <span className="font-mono font-bold text-white">
                                      {secret.roomPassword}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyValue(
                                      shareKey,
                                      `ID: ${secret.roomId} | Pass: ${secret.roomPassword}`
                                    )
                                  }
                                  className="p-1.5 rounded-lg bg-black/40 text-emerald-300 hover:text-white"
                                  aria-label={`Copy room details for ${t.title}`}
                                >
                                  {copiedId === shareKey ? (
                                    <Check className="w-4 h-4" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={sharingKey === shareKey}
                                onClick={() =>
                                  handleGenerateShareCode({
                                    key: shareKey,
                                    matchType: 'tournament',
                                    matchId: t.id,
                                    matchTitle: t.title,
                                    roomId: secret.roomId,
                                    roomPassword: secret.roomPassword,
                                  })
                                }
                                className="px-3.5 py-2.5 rounded-xl bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-emerald-300 border border-emerald-400/30 inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                {sharingKey === shareKey ? 'Creating...' : 'Share to Teammate'}
                              </button>
                            </>
                          ) : !isCaptain && t.roomPublished ? (
                            <div className="text-xs text-emerald-200 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                              Room is live — enter your captain&apos;s Teammate Room Code above.
                            </div>
                          ) : (
                            <div className="text-xs text-violet-300/80 px-3 py-2 rounded-xl bg-[#110B24] border border-violet-300/15">
                              {t.roomPublished ? 'Loading room details...' : 'Room ID drops 10 mins prior'}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => onSelectTournament(t)}
                            className="px-4 py-2.5 rounded-xl bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-white border border-violet-300/15 whitespace-nowrap"
                          >
                            Lobby Details
                          </button>
                        </div>

                        {generatedCode && (
                          <div className="flex items-center gap-2 rounded-xl bg-[#110B24] border border-emerald-400/40 px-3 py-1.5 text-xs">
                            <span className="text-violet-300">Teammate Code:</span>
                            <span className="font-mono font-extrabold text-emerald-300 tracking-wider">
                              {generatedCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyValue(`code_${shareKey}`, generatedCode)}
                              className="text-emerald-200 hover:text-white inline-flex items-center gap-1 font-bold"
                            >
                              {copiedId === `code_${shareKey}` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {showChallenges && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <Swords className="w-4 h-4 text-blue-400" />
                My &amp; Teammate Challenges ({myChallenges.length})
              </h2>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      'challenges',
                      myChallengeMode === 'all' ? undefined : { challengeMode: myChallengeMode }
                    )
                  }
                  className="text-xs font-bold text-blue-400 hover:text-sky-300"
                >
                  Open{' '}
                  {myChallengeMode === 'lonewolf'
                    ? 'Lone Wolf'
                    : myChallengeMode === 'clash_squad'
                      ? 'Clash Squad'
                      : 'Challenges'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all' as const, label: `All (${allMyChallenges.length})` },
                {
                  id: 'lonewolf' as const,
                  label: `Lone Wolf (${allMyChallenges.filter((c) => c.mode === 'lonewolf').length})`,
                },
                {
                  id: 'clash_squad' as const,
                  label: `Clash Squad (${allMyChallenges.filter((c) => c.mode === 'clash_squad').length})`,
                },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMyChallengeMode(m.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition-colors ${
                    myChallengeMode === m.id
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#181030] text-violet-200 border-violet-300/15 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {myChallenges.length === 0 ? (
              <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-8 text-center text-violet-300/80 text-sm space-y-3">
                <p>
                  {myChallengeMode === 'lonewolf'
                    ? 'No Lone Wolf challenges linked to your UID yet.'
                    : myChallengeMode === 'clash_squad'
                      ? 'No Clash Squad challenges linked to your UID yet.'
                      : 'No active or past challenges linked to your UID yet.'}
                </p>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        'challenges',
                        myChallengeMode === 'all' ? undefined : { challengeMode: myChallengeMode }
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-bold"
                  >
                    Create or Accept a Challenge
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                {myChallenges.map((ch) => {
                  const isParticipant = ch.creatorId === user.id || ch.opponentId === user.id;
                  const roleLabel =
                    ch.creatorId === user.id
                      ? 'Creator'
                      : ch.opponentId === user.id
                        ? 'Opponent'
                        : 'Teammate';
                  const secret = challengeRoomSecrets[ch.id];
                  const shareKey = `c_${ch.id}`;
                  const generatedCode = shareCodes[shareKey];

                  return (
                    <div
                      key={ch.id}
                      className="rounded-2xl bg-[#181030] border border-violet-300/15 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="text-xs font-medium text-violet-300/80">
                          <span className="text-blue-400 font-bold uppercase">
                            {ch.mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'} · {ch.teamLabel}
                          </span>{' '}
                          · {ch.rounds} Rounds ·{' '}
                          <span className="text-amber-400 font-bold">{ch.status.toUpperCase()}</span>{' '}
                          · <span className="text-emerald-300 font-bold">{roleLabel}</span>
                        </div>
                        <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                          {ch.creatorName} vs {ch.opponentName || 'Waiting for Opponent'}
                        </h3>
                        <div className="text-xs text-violet-200 tabular-nums">
                          Entry {ch.entryCoins} Pts · Win {ch.winningCoins} Pts
                          {ch.resultReporterOutcome && (
                            <span className="ml-2 text-amber-300 font-semibold">
                              · Report: {ch.resultReporterOutcome.toUpperCase()} (Under Review)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:items-end gap-2.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          {isParticipant && ch.roomPublished && secret?.roomId ? (
                            <>
                              <div className="flex items-center gap-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2">
                                <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
                                <div className="text-xs">
                                  <div className="text-violet-100">
                                    Room ID:{' '}
                                    <span className="font-mono font-bold text-white">{secret.roomId}</span>
                                  </div>
                                  <div className="text-violet-100">
                                    Password:{' '}
                                    <span className="font-mono font-bold text-white">
                                      {secret.roomPassword}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyValue(
                                      shareKey,
                                      `ID: ${secret.roomId} | Pass: ${secret.roomPassword}`
                                    )
                                  }
                                  className="p-1.5 rounded-lg bg-black/40 text-emerald-300 hover:text-white"
                                  aria-label={`Copy room details for challenge ${ch.id}`}
                                >
                                  {copiedId === shareKey ? (
                                    <Check className="w-4 h-4" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={sharingKey === shareKey}
                                onClick={() =>
                                  handleGenerateShareCode({
                                    key: shareKey,
                                    matchType: 'challenge',
                                    matchId: ch.id,
                                    matchTitle: `${ch.mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'} ${ch.teamLabel} (${ch.creatorName})`,
                                    roomId: secret.roomId,
                                    roomPassword: secret.roomPassword,
                                  })
                                }
                                className="px-3.5 py-2.5 rounded-xl bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-emerald-300 border border-emerald-400/30 inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                {sharingKey === shareKey ? 'Creating...' : 'Share to Teammate'}
                              </button>
                            </>
                          ) : !isParticipant && ch.roomPublished ? (
                            <div className="text-xs text-emerald-200 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                              Room is live — use captain&apos;s Teammate Room Code above.
                            </div>
                          ) : (
                            <div className="text-xs text-violet-300/80 px-3 py-2 rounded-xl bg-[#110B24] border border-violet-300/15">
                              {ch.roomPublished ? 'Loading room details...' : 'Waiting for Room ID / Password'}
                            </div>
                          )}

                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('challenges', { challengeMode: ch.mode })}
                              className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                                isParticipant && ch.status === 'matched'
                                  ? 'bg-[#2563EB] hover:bg-[#3B82F6] text-white'
                                  : 'bg-[#221846] hover:bg-[#2C2058] text-white border border-violet-300/15'
                              }`}
                            >
                              {isParticipant && ch.status === 'matched'
                                ? 'Report Win / Lose'
                                : 'Open Challenge'}
                            </button>
                          )}
                        </div>

                        {generatedCode && (
                          <div className="flex items-center gap-2 rounded-xl bg-[#110B24] border border-emerald-400/40 px-3 py-1.5 text-xs">
                            <span className="text-violet-300">Teammate Code:</span>
                            <span className="font-mono font-extrabold text-emerald-300 tracking-wider">
                              {generatedCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyValue(`code_${shareKey}`, generatedCode)}
                              className="text-emerald-200 hover:text-white inline-flex items-center gap-1 font-bold"
                            >
                              {copiedId === `code_${shareKey}` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  const baseFiltered = filterTournaments(tournaments, {
    status: statusFilter,
    feeType: feeFilter,
    teamMode: teamFilter,
    gameMode: gameFilter,
    search,
  });

  const filteredByKill = onlyPerKill
    ? baseFiltered.filter((t) => t.perKillReward >= 20)
    : baseFiltered;
  const filtered = gameIdFilter
    ? filteredByKill.filter((t) => t.gameId === gameIdFilter)
    : filteredByKill;

  const sortedSchedule = [...filtered].sort(
    (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Tournaments &amp; Match Schedule</h1>
          <p className="text-sm text-slate-400">
            Browse Survival BR, Free Match, Per Kill &amp; Clash Squad custom lobbies.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#0B1220] rounded-xl border border-blue-500/25 self-start">
          <button
            type="button"
            onClick={() => setLayoutMode('grid')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              layoutMode === 'grid' ? 'bg-[#2563EB] text-white' : 'text-violet-300 hover:text-white'
            }`}
          >
            Lobby Cards
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('schedule')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              layoutMode === 'schedule' ? 'bg-[#2563EB] text-white' : 'text-violet-300 hover:text-white'
            }`}
          >
            Match Schedule
          </button>
        </div>
      </div>

      {/* Quick Category Segmented Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          {
            label: 'All Lobbies',
            active:
              statusFilter === 'all' &&
              feeFilter === 'all' &&
              gameFilter === 'all' &&
              !gameIdFilter &&
              !onlyPerKill,
            apply: () => {
              setStatusFilter('all');
              setFeeFilter('all');
              setGameFilter('all');
              setGameIdFilter('');
              setOnlyPerKill(false);
            },
          },
          {
            label: 'Ongoing',
            active: statusFilter === 'live' && !gameIdFilter,
            apply: () => {
              setStatusFilter('live');
              setGameIdFilter('');
              setOnlyPerKill(false);
            },
          },
          {
            label: 'Upcoming',
            active: statusFilter === 'upcoming' && !gameIdFilter,
            apply: () => {
              setStatusFilter('upcoming');
              setGameIdFilter('');
              setOnlyPerKill(false);
            },
          },
          {
            label: 'Survival BR',
            active: gameFilter === 'br' && !onlyPerKill && feeFilter === 'all' && !gameIdFilter,
            apply: () => {
              setGameFilter('br');
              setFeeFilter('all');
              setGameIdFilter('');
              setOnlyPerKill(false);
            },
          },
          {
            label: 'Free Match',
            active: feeFilter === 'free' && !gameIdFilter,
            apply: () => {
              setFeeFilter('free');
              setGameFilter('all');
              setGameIdFilter('');
              setOnlyPerKill(false);
            },
          },
          {
            label: 'Per Kill',
            active: onlyPerKill && !gameIdFilter,
            apply: () => {
              setOnlyPerKill(true);
              setFeeFilter('all');
              setGameFilter('all');
              setGameIdFilter('');
            },
          },
          {
            label: 'Clash Squad',
            active: gameFilter === 'clash_squad' && !gameIdFilter,
            apply: () => {
              setGameFilter('clash_squad');
              setFeeFilter('all');
              setGameIdFilter('');
              setOnlyPerKill(false);
            },
          },
          ...tournamentGames.map((g) => ({
            label: g.name,
            active: gameIdFilter === g.id,
            apply: () => {
              setGameIdFilter(g.id);
              setStatusFilter('all');
              setFeeFilter('all');
              setGameFilter('all');
              setOnlyPerKill(false);
            },
          })),
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={chip.apply}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap border ${
              chip.active
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : 'bg-[#181030] text-violet-200 border-violet-300/15 hover:border-blue-400/40 hover:text-white'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-violet-300/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search tournaments"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search match title or map (Bermuda, Purgatory, Nexterra)..."
              className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 pl-10 pr-4 py-2 text-sm text-white placeholder-violet-300/45 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TournamentStatus)}
              className="rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-semibold text-violet-100"
            >
              <option value="all">All Statuses</option>
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
            <select
              aria-label="Filter by fee type"
              value={feeFilter}
              onChange={(e) => setFeeFilter(e.target.value as 'all' | FeeType)}
              className="rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-semibold text-violet-100"
            >
              <option value="all">Free &amp; Paid</option>
              <option value="free">Free Tournaments</option>
              <option value="paid">Paid Tournaments</option>
            </select>
            <select
              aria-label="Filter by team mode"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value as 'all' | TeamMode)}
              className="rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-semibold text-violet-100"
            >
              <option value="all">Solo / Duo / Squad</option>
              <option value="solo">Solo Matches</option>
              <option value="duo">Duo Matches</option>
              <option value="squad">Squad Matches</option>
            </select>
            <select
              aria-label="Filter by game mode"
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value as 'all' | GameMode)}
              className="rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-semibold text-violet-100"
            >
              <option value="all">BR &amp; Clash Squad</option>
              <option value="br">Survival BR Matches</option>
              <option value="clash_squad">Clash Squad Matches</option>
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-10 text-center space-y-3">
          <p className="text-sm text-violet-300/80">No tournaments match the selected filters.</p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setFeeFilter('all');
              setTeamFilter('all');
              setGameFilter('all');
              setOnlyPerKill(false);
              setSearch('');
            }}
            className="px-4 py-2 rounded-xl bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-white border border-violet-300/15"
          >
            Reset Filters
          </button>
        </div>
      ) : layoutMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((t) => (
            <TournamentCard
              key={t.id}
              tournament={t}
              currency={currency}
              slotCount={Math.max(slotCounts[t.id] || 0, t.joinedCount || 0)}
              isJoined={joinedIds.has(t.id)}
              onSelect={onSelectTournament}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#181030] border border-violet-300/15 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#110B24] text-xs text-violet-300/80 border-b border-violet-300/15">
                <tr>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Tournament</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4 text-right">Entry</th>
                  <th className="py-3 px-4 text-right">Prize Pool</th>
                  <th className="py-3 px-4 text-right">Slots</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-300/10">
                {sortedSchedule.map((t) => {
                  const count = Math.max(slotCounts[t.id] || 0, t.joinedCount || 0);
                  return (
                    <tr key={t.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 text-xs text-violet-200 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-blue-400" />
                          {formatDateTime(t.scheduledAt)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{t.title}</div>
                        <div className="text-xs text-violet-300/75">
                          {t.mapName} · {t.status.toUpperCase()}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-violet-200 whitespace-nowrap">
                        {t.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} · {t.teamMode.toUpperCase()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-400 font-bold">
                        {t.entryFee === 0 ? 'Free' : formatMoney(t.entryFee, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-amber-400">
                        {formatMoney(t.prizePool, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-violet-200">
                        {count}/{t.maxPlayers}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectTournament(t)}
                          className="px-3 py-1.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-bold text-white whitespace-nowrap"
                        >
                          {joinedIds.has(t.id) ? 'Joined' : 'Open'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
