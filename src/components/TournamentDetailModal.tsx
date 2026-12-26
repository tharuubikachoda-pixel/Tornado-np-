import { useEffect, useState, type FormEvent } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Check, CheckCircle2, Copy, KeyRound, ShieldCheck, Trophy, Users, X } from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import { db } from '../lib/firebase';
import {
  joinTournamentInFirestore,
  updatePlayerProfile,
  verifyFreeFireUid,
} from '../lib/firestoreService';
import { getTotalUserBalance, parsePartnerUids } from '../shared/rules';
import type { MatchResult, Registration, Tournament, User } from '../shared/types';
import { BannerImg } from './AvatarImg';

interface TournamentDetailModalProps {
  tournament: Tournament | null;
  user: User | null;
  currency: string;
  slotCount: number;
  roster: Array<{ slotNumber: number; ffName: string; ffUid: string; teamName: string }>;
  userRegistrations: Registration[];
  matchResults: MatchResult[];
  onClose: () => void;
  onRequireAuth: () => void;
  onJoined: () => Promise<void>;
}

export function TournamentDetailModal({
  tournament,
  user,
  currency,
  slotCount,
  roster,
  userRegistrations,
  matchResults,
  onClose,
  onRequireAuth,
  onJoined,
}: TournamentDetailModalProps) {
  const [tab, setTab] = useState<'overview' | 'roster' | 'results'>('overview');
  const [teamName, setTeamName] = useState(user?.ffName || '');
  const [ffUid, setFfUid] = useState(user?.ffUid || '');
  const [ffName, setFfName] = useState(user?.ffName || '');
  const [uidCheckState, setUidCheckState] = useState<'idle' | 'checking' | 'verified' | 'error'>('idle');
  const [uidFeedback, setUidFeedback] = useState('');
  const [savingUid, setSavingUid] = useState(false);
  const [partnersText, setPartnersText] = useState('');
  const [partnerUidsText, setPartnerUidsText] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [roomSecret, setRoomSecret] = useState<{ roomId: string; roomPassword: string }>({
    roomId: '',
    roomPassword: '',
  });

  const userRegistration = tournament
    ? userRegistrations.find((r) => r.tournamentId === tournament.id && r.status === 'joined')
    : undefined;
  const isJoined = Boolean(userRegistration);

  useEffect(() => {
    setTeamName(user?.ffName || '');
    setFfUid(user?.ffUid || '');
    setFfName(user?.ffName || '');
    setUidCheckState('idle');
    setUidFeedback('');
  }, [user?.ffUid, user?.ffName]);

  useEffect(() => {
    if (!tournament || !isJoined) {
      setRoomSecret({ roomId: '', roomPassword: '' });
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'tournaments', tournament.id, 'private', 'room'),
      (snap) => {
        if (!snap.exists()) {
          setRoomSecret({ roomId: '', roomPassword: '' });
          return;
        }
        const data = snap.data();
        setRoomSecret({
          roomId: String(data.roomId || '').trim(),
          roomPassword: String(data.roomPassword || '').trim(),
        });
      },
      () => {
        // Permission check or offline — keep current state silently
      }
    );
    return () => unsub();
  }, [tournament?.id, isJoined]);

  if (!tournament) return null;

  const isFull = slotCount >= tournament.maxPlayers;
  const finalFee = tournament.entryFee;

  const handleCopy = (label: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const handleVerifyUid = async () => {
    const cleanUid = ffUid.trim();
    setUidFeedback('');
    if (!/^[0-9]{6,16}$/.test(cleanUid)) {
      setUidCheckState('error');
      setUidFeedback('Enter a valid Free Fire UID (6–16 digits).');
      return;
    }
    setUidCheckState('checking');
    try {
      const res = await verifyFreeFireUid(cleanUid);
      if (!res.validFormat) {
        setUidCheckState('error');
        setUidFeedback('Invalid UID format (digits only, 6–16 chars).');
        return;
      }
      setUidCheckState('verified');
      if (res.foundPlayer && res.ffName) {
        setFfName(res.ffName);
        if (!teamName.trim()) setTeamName(res.ffName);
        setUidFeedback(`UID verified · Found IGN: ${res.ffName}`);
      } else {
        setUidFeedback('UID format verified! You can save and join with your Free Fire IGN.');
      }
    } catch {
      setUidCheckState('error');
      setUidFeedback('Unable to check UID right now. Try again.');
    }
  };

  const handleSaveUid = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const cleanUid = ffUid.trim();
    const cleanName = ffName.trim() || user.ffName;
    if (!/^[0-9]{6,16}$/.test(cleanUid)) {
      setUidCheckState('error');
      setUidFeedback('Enter a valid 6–16 digit Free Fire UID before saving.');
      return;
    }
    if (!cleanName) {
      setUidCheckState('error');
      setUidFeedback('Enter your Free Fire IGN before saving.');
      return;
    }
    setSavingUid(true);
    setError('');
    try {
      await updatePlayerProfile(user.id, {
        name: user.name,
        phone: user.phone,
        ffUid: cleanUid,
        ffName: cleanName,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
      });
      setUidCheckState('verified');
      setUidFeedback(`Saved UID ${cleanUid} (${cleanName}) to your profile.`);
      await onJoined();
    } catch (err) {
      setUidCheckState('error');
      setUidFeedback(err instanceof Error ? err.message : 'Could not save Free Fire UID.');
    } finally {
      setSavingUid(false);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const cleanUid = ffUid.trim();
    const cleanName = ffName.trim() || user.ffName;
    if (!/^[0-9]{6,16}$/.test(cleanUid)) {
      setError('Please enter and verify a valid 6–16 digit Free Fire UID before joining.');
      return;
    }
    if (!cleanName) {
      setError('Please enter your Free Fire IGN before joining.');
      return;
    }
    setError('');
    setJoining(true);
    try {
      let joinUser: User = user;
      if (cleanUid !== user.ffUid || cleanName !== user.ffName) {
        await updatePlayerProfile(user.id, {
          name: user.name,
          phone: user.phone,
          ffUid: cleanUid,
          ffName: cleanName,
          bio: user.bio,
          avatarUrl: user.avatarUrl,
        });
        joinUser = { ...user, ffUid: cleanUid, ffName: cleanName };
      }
      const partnerNames = partnersText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const partnerUids = parsePartnerUids(partnerUidsText);
      const existingRosterSlots = roster.map((r) => r.slotNumber);
      await joinTournamentInFirestore({
        tournament,
        user: joinUser,
        existingRegistrations: userRegistrations,
        existingRosterCount: slotCount,
        existingRosterSlots,
        teamName: teamName.trim() || cleanName,
        partnerNames,
        partnerUids,
      });
      setPartnerUidsText('');
      await onJoined();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join tournament.');
    } finally {
      setJoining(false);
    }
  };

  const sortedResults = [...matchResults].sort((a, b) => a.rank - b.rank);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#0B1220] border border-blue-500/20 overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        {tournament.bannerUrl && !tournament.bannerUrl.startsWith('/src/assets/images/') ? (
          <div className="relative h-36 shrink-0 overflow-hidden">
            <BannerImg src={tournament.bannerUrl} alt={tournament.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/60 to-transparent" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close tournament details"
              className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 text-blue-100 hover:text-white border border-white/15"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="absolute bottom-4 left-6 right-6">
              <div className="text-xs font-semibold text-blue-200 mb-1">
                {tournament.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} ·{' '}
                {tournament.teamMode.toUpperCase()} · {tournament.mapName} ·{' '}
                <span className="text-amber-400">{tournament.status.toUpperCase()}</span>
              </div>
              <h2 id="tournament-modal-title" className="text-2xl font-extrabold text-white">
                {tournament.title}
              </h2>
            </div>
          </div>
        ) : (
          <div className="relative px-6 py-5 shrink-0 bg-gradient-to-r from-[#070B14] via-[#0B1220] to-[#132240] border-b border-blue-500/20">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close tournament details"
              className="absolute top-4 right-4 p-2 rounded-xl bg-black/40 text-blue-100 hover:text-white border border-white/10"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="text-xs font-semibold text-blue-300 mb-1 pr-10">
              {tournament.gameMode === 'br' ? 'Survival BR' : 'Clash Squad'} ·{' '}
              {tournament.teamMode.toUpperCase()} · {tournament.mapName} ·{' '}
              <span className="text-amber-400">{tournament.status.toUpperCase()}</span>
            </div>
            <h2 id="tournament-modal-title" className="text-xl sm:text-2xl font-extrabold text-white pr-10">
              {tournament.title}
            </h2>
          </div>
        )}

        <div className="px-6 pt-3 border-b border-violet-300/15 flex items-center gap-6 shrink-0">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'overview'
                ? 'border-[#2563EB] text-white'
                : 'border-transparent text-violet-300/70 hover:text-white'
            }`}
          >
            Overview &amp; Join
          </button>
          <button
            type="button"
            onClick={() => setTab('roster')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'roster'
                ? 'border-[#2563EB] text-white'
                : 'border-transparent text-violet-300/70 hover:text-white'
            }`}
          >
            Joined Players ({slotCount}/{tournament.maxPlayers})
          </button>
          <button
            type="button"
            onClick={() => setTab('results')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'results'
                ? 'border-[#2563EB] text-white'
                : 'border-transparent text-violet-300/70 hover:text-white'
            }`}
          >
            Match Results ({sortedResults.length})
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#110B24] border border-violet-300/15">
                  <div className="text-xs text-violet-300/75">Prize Pool</div>
                  <div className="text-lg font-extrabold text-amber-400 tabular-nums mt-0.5">
                    {formatMoney(tournament.prizePool, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#110B24] border border-violet-300/15">
                  <div className="text-xs text-violet-300/75">Per Kill</div>
                  <div className="text-lg font-bold text-white tabular-nums mt-0.5">
                    {formatMoney(tournament.perKillReward, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#110B24] border border-violet-300/15">
                  <div className="text-xs text-violet-300/75">Entry Fee</div>
                  <div className="text-lg font-extrabold text-blue-400 tabular-nums mt-0.5">
                    {tournament.entryFee === 0 ? 'FREE' : formatMoney(tournament.entryFee, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#110B24] border border-violet-300/15">
                  <div className="text-xs text-violet-300/75">Schedule</div>
                  <div className="text-xs font-semibold text-violet-100 mt-1.5">
                    {formatDateTime(tournament.scheduledAt)}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#110B24] border border-violet-300/15">
                <div className="text-xs font-bold text-white mb-1">Match Rules</div>
                <p className="text-sm text-violet-200/80 leading-relaxed">{tournament.rulesSummary}</p>
              </div>

              {isJoined && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                      <KeyRound className="w-4 h-4" />
                      <span>
                        Slot #{userRegistration?.slotNumber} Confirmed · Team {userRegistration?.teamName}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-emerald-300">
                      UID {userRegistration?.ffUid}
                    </span>
                  </div>

                  {roomSecret.roomId ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="flex items-center justify-between bg-[#0C1520] border border-cyan-500/25 rounded-xl px-3 py-2">
                        <div>
                          <div className="text-xs text-violet-300/75">Room ID</div>
                          <div className="text-sm font-mono font-bold text-white">
                            {roomSecret.roomId}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('id', roomSecret.roomId)}
                          className="p-1.5 text-violet-200 hover:text-white rounded hover:bg-white/10"
                          aria-label="Copy Room ID"
                        >
                          {copiedField === 'id' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                      <div className="flex items-center justify-between bg-[#110B24] border border-violet-300/15 rounded-xl px-3 py-2">
                        <div>
                          <div className="text-xs text-violet-300/75">Room Password</div>
                          <div className="text-sm font-mono font-bold text-white">
                            {roomSecret.roomPassword}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('pass', roomSecret.roomPassword)}
                          className="p-1.5 text-violet-200 hover:text-white rounded hover:bg-white/10"
                          aria-label="Copy Room Password"
                        >
                          {copiedField === 'pass' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-200/85">
                      Room ID &amp; Password will appear here and inside My Matches 10 minutes before match time.
                    </p>
                  )}
                </div>
              )}

              {!isJoined && tournament.status === 'upcoming' && (
                <form onSubmit={handleJoin} className="space-y-4 pt-2 border-t border-violet-300/15">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-white">
                      Reserve Slot #{Math.min(tournament.maxPlayers, (() => {
                        const taken = new Set(roster.map((r) => r.slotNumber));
                        let next = 1;
                        while (taken.has(next)) next += 1;
                        return Math.max(next, slotCount + 1);
                      })())}
                    </h3>
                    {user && (
                      <span className="text-xs text-violet-300/80 tabular-nums">
                        Points Available: {formatMoney(getTotalUserBalance(user), currency)}
                      </span>
                    )}
                  </div>

                  {error && (
                    <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-sm text-red-300">
                      {error}
                    </div>
                  )}

                  {/* Free Fire UID Verify, Save & Change */}
                  <div className="rounded-xl bg-[#110B24] border border-violet-300/15 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <span>Free Fire UID &amp; IGN Verification</span>
                      </span>
                      {user && (
                        <span className="text-[11px] font-mono text-violet-300/80">
                          Saved: {user.ffUid || 'None'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="join-ff-uid" className="block text-[11px] font-medium text-violet-200 mb-1">
                          Free Fire UID (6–16 digits)
                        </label>
                        <div className="flex gap-2">
                          <input
                            id="join-ff-uid"
                            type="text"
                            inputMode="numeric"
                            required
                            value={ffUid}
                            onChange={(e) => {
                              setFfUid(e.target.value.replace(/\D/g, '').slice(0, 16));
                              setUidCheckState('idle');
                              setUidFeedback('');
                            }}
                            placeholder="e.g. 2489104421"
                            className="flex-1 min-w-0 rounded-xl bg-[#181030] border border-violet-300/20 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                          />
                          <button
                            type="button"
                            onClick={handleVerifyUid}
                            disabled={uidCheckState === 'checking'}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white whitespace-nowrap disabled:opacity-50"
                          >
                            {uidCheckState === 'checking' ? 'Checking...' : 'Verify'}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="join-ff-name" className="block text-[11px] font-medium text-violet-200 mb-1">
                          Free Fire In-Game Name (IGN)
                        </label>
                        <div className="flex gap-2">
                          <input
                            id="join-ff-name"
                            type="text"
                            required
                            value={ffName}
                            onChange={(e) => setFfName(e.target.value)}
                            placeholder="Your FF IGN"
                            className="flex-1 min-w-0 rounded-xl bg-[#181030] border border-violet-300/20 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400"
                          />
                          {user && (
                            <button
                              type="button"
                              onClick={handleSaveUid}
                              disabled={savingUid}
                              className="px-3 py-2 rounded-xl bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-white border border-violet-300/20 whitespace-nowrap disabled:opacity-50"
                            >
                              {savingUid ? 'Saving...' : ffUid === user.ffUid && ffName === user.ffName ? 'Saved' : 'Save UID'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {uidFeedback && (
                      <div
                        className={`flex items-center gap-1.5 text-xs ${
                          uidCheckState === 'error' ? 'text-sky-300' : 'text-emerald-300'
                        }`}
                      >
                        {uidCheckState === 'verified' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                        <span>{uidFeedback}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="join-team-name" className="block text-xs font-medium text-violet-200 mb-1">
                        {tournament.teamMode === 'solo' ? 'Player Display / Team Tag' : 'Team / Squad Name'}
                      </label>
                      <input
                        id="join-team-name"
                        type="text"
                        required
                        value={teamName}
                        onChange={(e) => setTeamName(e.target.value)}
                        placeholder={ffName || user?.ffName || 'Your IGN or Squad Name'}
                        className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    {tournament.teamMode !== 'solo' && (
                      <>
                        <div>
                          <label htmlFor="join-partners" className="block text-xs font-medium text-violet-200 mb-1">
                            Teammate IGNs (comma separated)
                          </label>
                          <input
                            id="join-partners"
                            type="text"
                            value={partnersText}
                            onChange={(e) => setPartnersText(e.target.value)}
                            placeholder={tournament.teamMode === 'duo' ? 'Partner1' : 'Partner1, Partner2, Partner3'}
                            className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="join-partner-uids" className="block text-xs font-medium text-violet-200 mb-1">
                            Teammate Free Fire UIDs (Optional — teammates can also view Room Pass in My Match)
                          </label>
                          <input
                            id="join-partner-uids"
                            type="text"
                            value={partnerUidsText}
                            onChange={(e) => setPartnerUidsText(e.target.value)}
                            placeholder="e.g. 2489105511, 1940228715"
                            className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={joining || isFull}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm transition-colors disabled:opacity-50"
                  >
                    {isFull
                      ? 'Lobby Full'
                      : joining
                        ? 'Joining...'
                        : user
                          ? finalFee === 0
                            ? 'Confirm Free Entry'
                            : `Pay ${formatMoney(finalFee, currency)} & Join Match`
                          : 'Sign In to Join Match'}
                  </button>
                </form>
              )}
            </>
          )}

          {tab === 'roster' && (
            <div>
              {roster.length === 0 ? (
                <div className="py-10 text-center text-violet-300/75 text-sm">
                  <Users className="w-8 h-8 mx-auto mb-2 text-violet-400" />
                  No players have joined this lobby yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-violet-300/15 rounded-xl">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#110B24] text-xs text-violet-300/80 border-b border-violet-300/15">
                      <tr>
                        <th className="py-2.5 px-3">Slot</th>
                        <th className="py-2.5 px-3">Free Fire IGN</th>
                        <th className="py-2.5 px-3">Free Fire UID</th>
                        <th className="py-2.5 px-3">Team</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-300/10">
                      {[...roster]
                        .sort((a, b) => a.slotNumber - b.slotNumber)
                        .map((entry) => (
                          <tr key={entry.slotNumber} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 px-3 font-mono text-amber-400 tabular-nums">
                              #{entry.slotNumber}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-white">{entry.ffName}</td>
                            <td className="py-2.5 px-3 font-mono text-violet-300/80">{entry.ffUid}</td>
                            <td className="py-2.5 px-3 text-violet-200">{entry.teamName}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'results' && (
            <div>
              {sortedResults.length === 0 ? (
                <div className="py-10 text-center text-violet-300/75 text-sm">
                  <Trophy className="w-8 h-8 mx-auto mb-2 text-violet-400" />
                  Final match results have not been published yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-violet-300/15 rounded-xl">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#110B24] text-xs text-violet-300/80 border-b border-violet-300/15">
                      <tr>
                        <th className="py-2.5 px-3">Rank</th>
                        <th className="py-2.5 px-3">Player IGN</th>
                        <th className="py-2.5 px-3 text-right">Kills</th>
                        <th className="py-2.5 px-3 text-right">Points</th>
                        <th className="py-2.5 px-3 text-right">Prize Won</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-300/10">
                      {sortedResults.map((res) => (
                        <tr key={res.id} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 px-3 font-extrabold text-amber-400 tabular-nums">
                            #{res.rank}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-white">{res.ffName}</div>
                            <div className="text-xs font-mono text-violet-300/65">{res.ffUid}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-violet-100">
                            {res.kills}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-violet-100">
                            {res.killPoints}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-400">
                            {formatMoney(res.prizeWon, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
