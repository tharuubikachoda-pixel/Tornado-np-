import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Swords,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../../lib/api';
import {
  BOT_IDS,
  BOT_PROFILES,
  adjustBotBalance,
  botAcceptChallenge,
  botCancelOwnChallenge,
  botCleanupAllTestData,
  botCreateChallenge,
  botFetchRoomSecret,
  botJoinTournamentPair,
  botPublishChallengeRoom,
  botSubmitSingleReport,
  botSubmitTestOutcome,
  ensureBotAccounts,
  refillBotBalances,
} from '../../lib/adminBotService';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import { getTotalUserBalance } from '../../shared/rules';
import type {
  AppSettings,
  Challenge,
  ChallengeMode,
  Registration,
  Tournament,
  User,
} from '../../shared/types';

interface AdminBotTabProps {
  currency: string;
  settings: AppSettings;
  users: User[];
  challenges: Challenge[];
  tournaments: Tournament[];
  registrations: Registration[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenChallengesTab: () => void;
}

export function AdminBotTab({
  currency,
  settings,
  users,
  challenges,
  tournaments,
  registrations,
  onNotice,
  onError,
  onOpenChallengesTab,
}: AdminBotTabProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [startBalance, setStartBalance] = useState('500');
  const [activeBotId, setActiveBotId] = useState<string>(BOT_IDS.alpha);
  const [walletDrafts, setWalletDrafts] = useState<Record<string, string>>({
    [BOT_IDS.alpha]: '500',
    [BOT_IDS.bravo]: '500',
  });

  const [mode, setMode] = useState<ChallengeMode>('clash_squad');
  const [teamLabel, setTeamLabel] = useState('4v4');
  const [entryCoins, setEntryCoins] = useState('50');
  const [rounds, setRounds] = useState('7');
  const [csCoins, setCsCoins] = useState<'Default' | '9980'>('Default');
  const [csWeapon, setCsWeapon] = useState('MP40');

  // Custom Room ID & Password inputs per challenge
  const [roomDrafts, setRoomDrafts] = useState<Record<string, { id: string; pass: string }>>({});
  const [roomSecrets, setRoomSecrets] = useState<
    Record<string, { roomId: string; roomPassword: string }>
  >({});
  // Optional uploaded proof photos per challenge+bot key
  const [uploadedProofs, setUploadedProofs] = useState<Record<string, string>>({});

  const [selectedTournamentId, setSelectedTournamentId] = useState(
    tournaments.find((t) => t.status === 'upcoming')?.id || ''
  );
  const [stepLog, setStepLog] = useState<string[]>([]);

  const bot1 = useMemo(() => users.find((u) => u.id === BOT_IDS.alpha) || null, [users]);
  const bot2 = useMemo(() => users.find((u) => u.id === BOT_IDS.bravo) || null, [users]);
  const botsReady = Boolean(bot1 && bot2);
  const activeBot = activeBotId === BOT_IDS.alpha ? bot1 : bot2;

  const isBotId = (id?: string | null) => id === BOT_IDS.alpha || id === BOT_IDS.bravo;

  const activeChallenges = useMemo(
    () =>
      challenges.filter(
        (c) =>
          c.status === 'open' ||
          (c.status === 'matched' && (isBotId(c.creatorId) || isBotId(c.opponentId)))
      ),
    [challenges]
  );

  const recentBotCompleted = useMemo(
    () =>
      challenges
        .filter(
          (c) =>
            (c.status === 'completed' || c.status === 'cancelled') &&
            (isBotId(c.creatorId) || isBotId(c.opponentId))
        )
        .slice(0, 4),
    [challenges]
  );

  const upcomingTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'upcoming'),
    [tournaments]
  );

  // Load saved room credentials for matched bot challenges so admin can see them directly
  useEffect(() => {
    const matchedWithRoom = activeChallenges.filter(
      (c) => c.status === 'matched' && c.roomPublished && !roomSecrets[c.id]
    );
    for (const ch of matchedWithRoom) {
      botFetchRoomSecret(ch.id).then((sec) => {
        if (sec && sec.roomId) {
          setRoomSecrets((prev) => ({ ...prev, [ch.id]: sec }));
        }
      });
    }
  }, [activeChallenges, roomSecrets]);

  const appendLog = (msg: string) => {
    setStepLog((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 15));
  };

  const handleCreateBots = async () => {
    onError('');
    setBusy('init');
    try {
      const res = await ensureBotAccounts(Number(startBalance) || 500);
      appendLog(
        res.createdCount > 0
          ? `Opened ${res.createdCount} test bot ID(s) with ${startBalance} Pts balance.`
          : 'Both test bot IDs are already active.'
      );
      onNotice(
        res.createdCount > 0
          ? '2 Test Bot IDs created & ready!'
          : 'Both Test Bot IDs already exist.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create test bot accounts.');
    } finally {
      setBusy(null);
    }
  };

  const handleAdjustBotMoney = async (bot: User, adjustMode: 'add' | 'set') => {
    const amt = Number(walletDrafts[bot.id]);
    if (!Number.isFinite(amt) || amt < 0 || (adjustMode === 'add' && amt <= 0)) {
      onError('Enter a valid amount.');
      return;
    }
    onError('');
    setBusy(`bal_${bot.id}_${adjustMode}`);
    try {
      const next = await adjustBotBalance({ bot, amount: amt, mode: adjustMode });
      appendLog(
        `${bot.ffName}: ${adjustMode === 'set' ? 'set balance to' : `added +${amt}, now`} ${formatMoney(next, currency)} deposit.`
      );
      onNotice(
        `${bot.ffName} deposit balance updated to ${formatMoney(next, currency)}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update bot balance.');
    } finally {
      setBusy(null);
    }
  };

  const handleRefillBoth = async () => {
    onError('');
    setBusy('refill');
    try {
      await refillBotBalances(500);
      appendLog('Added +500 Pts to both Bot IDs.');
      onNotice('Refilled +500 Pts to both BOT_Alpha_NP and BOT_Bravo_NP.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to refill bot balances.');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateAsActiveBot = async () => {
    if (!activeBot) {
      onError('Open the 2 Test Bot IDs first.');
      return;
    }
    onError('');
    setBusy('create');
    try {
      const effTeam = mode === 'lonewolf' ? (teamLabel === '2v2' ? '2v2' : '1v1') : teamLabel;
      const effRounds = mode === 'lonewolf' ? (rounds === '13' ? 13 : 9) : rounds === '13' ? 13 : 7;
      const chId = await botCreateChallenge({
        bot1: activeBot,
        mode,
        teamLabel: effTeam,
        entryCoins: Number(entryCoins) || 50,
        rounds: effRounds,
        commissionPct: settings.challengeCommissionPct ?? 10,
        csCoins,
        loadout: 'Yes',
        compulsoryWeapon: csWeapon,
        compulsoryArmour: 'None',
      });
      appendLog(`${activeBot.ffName} created OPEN ${mode} ${effTeam} (${chId.slice(-6)}).`);
      onNotice(`${activeBot.ffName} created match! Now accept it as the other Bot ID or a real player.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create bot challenge.');
    } finally {
      setBusy(null);
    }
  };

  const handleAcceptAsBot = async (ch: Challenge, bot: User) => {
    onError('');
    setBusy(`accept_${ch.id}_${bot.id}`);
    try {
      await botAcceptChallenge({
        challenge: ch,
        bot2: bot,
        roomTimeoutMins: settings.challengeRoomTimeoutMins ?? 5,
      });
      appendLog(`${bot.ffName} accepted ${ch.id.slice(-6)} → MATCHED.`);
      onNotice(`${bot.ffName} joined! Now enter Room ID & Password below.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to accept challenge as bot.');
    } finally {
      setBusy(null);
    }
  };

  const handleCancelOwnAsBot = async (ch: Challenge, bot: User) => {
    onError('');
    setBusy(`cancel_${ch.id}`);
    try {
      await botCancelOwnChallenge({ challenge: ch, bot });
      appendLog(`${bot.ffName} cancelled OPEN match ${ch.id.slice(-6)} (refunded).`);
      onNotice(`Cancelled & refunded ${ch.entryCoins} Pts to ${bot.ffName}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to cancel bot match.');
    } finally {
      setBusy(null);
    }
  };

  const handlePublishCustomRoom = async (ch: Challenge) => {
    const draft = roomDrafts[ch.id] || { id: '', pass: '' };
    onError('');
    setBusy(`room_${ch.id}`);
    try {
      const creds = await botPublishChallengeRoom({
        challenge: ch,
        roomId: draft.id.trim() || undefined,
        roomPassword: draft.pass.trim() || undefined,
      });
      setRoomSecrets((prev) => ({ ...prev, [ch.id]: creds }));
      setRoomDrafts((prev) => ({ ...prev, [ch.id]: { id: creds.roomId, pass: creds.roomPassword } }));
      appendLog(`Room sent for ${ch.id.slice(-6)} — ID: ${creds.roomId} | Pass: ${creds.roomPassword}.`);
      onNotice(`Room ID "${creds.roomId}" / Pass "${creds.roomPassword}" published!`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to publish room details.');
    } finally {
      setBusy(null);
    }
  };

  const handleProofFileUpload = async (key: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 480, 0.7);
      setUploadedProofs((prev) => ({ ...prev, [key]: dataUrl }));
      onNotice('Proof photo attached! Now click "WIN" for that bot.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to compress proof image.');
    }
  };

  const handleSingleReport = async (ch: Challenge, bot: User, outcome: 'win' | 'loss') => {
    const opponentId = ch.creatorId === bot.id ? ch.opponentId : ch.creatorId;
    const opponentUser = opponentId ? users.find((u) => u.id === opponentId) || null : null;
    const proofKey = `${ch.id}_${bot.id}`;
    const customPhoto = uploadedProofs[proofKey] || null;
    onError('');
    setBusy(`rep_${ch.id}_${bot.id}_${outcome}`);
    try {
      await botSubmitSingleReport({
        challenge: ch,
        bot,
        opponentUser,
        outcome,
        victoryPhotoUrl: customPhoto,
      });
      appendLog(`${bot.ffName} reported ${outcome.toUpperCase()} on ${ch.id.slice(-6)}.`);
      onNotice(
        outcome === 'loss'
          ? `${bot.ffName} reported LOSE — prize sent automatically to opponent!`
          : `${bot.ffName} submitted WIN report with photo! Review in Admin → Challenges.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to submit bot report.');
    } finally {
      setBusy(null);
    }
  };

  const handleOutcome = async (
    ch: Challenge,
    scenario: 'bot1_win_concede' | 'both_claim_win' | 'timeout_expired'
  ) => {
    if (!bot1 || !bot2) return;
    onError('');
    setBusy(`outcome_${ch.id}_${scenario}`);
    try {
      await botSubmitTestOutcome({ challenge: ch, bot1, bot2, scenario });
      const msg =
        scenario === 'bot1_win_concede'
          ? 'Bot 1 won with proof, Bot 2 conceded → prize settled!'
          : scenario === 'both_claim_win'
            ? 'Both bots submitted WIN photos → check Admin → Challenges!'
            : 'Room deadline expired — test auto-refund now!';
      appendLog(msg);
      onNotice(msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to run outcome.');
    } finally {
      setBusy(null);
    }
  };

  const handleFullAutoTest = async (scenario: 'bot1_win_concede' | 'both_claim_win') => {
    if (!bot1 || !bot2) {
      onError('Click "Open 2 Test Bot IDs" first.');
      return;
    }
    onError('');
    setBusy(`auto_${scenario}`);
    try {
      const stake = Math.max(10, Number(entryCoins) || 50);
      const effTeam = mode === 'lonewolf' ? (teamLabel === '2v2' ? '2v2' : '1v1') : teamLabel;
      const effRounds = mode === 'lonewolf' ? (rounds === '13' ? 13 : 9) : rounds === '13' ? 13 : 7;
      const chId = await botCreateChallenge({
        bot1,
        mode,
        teamLabel: effTeam,
        entryCoins: stake,
        rounds: effRounds,
        commissionPct: settings.challengeCommissionPct ?? 10,
        csCoins,
        loadout: 'Yes',
        compulsoryWeapon: csWeapon,
      });
      const fakeChallenge: Challenge = {
        id: chId,
        mode,
        teamLabel: effTeam,
        creatorId: bot1.id,
        creatorName: bot1.ffName,
        creatorUid: bot1.ffUid,
        opponentId: null,
        opponentName: null,
        opponentUid: null,
        entryCoins: stake,
        winningCoins: Math.round(stake * 2 * (1 - (settings.challengeCommissionPct ?? 10) / 100)),
        rounds: effRounds,
        throwableLimit: 'Yes',
        characterSkill: 'No',
        headshotMode: 'No',
        gunAttribute: 'No',
        status: 'open',
        roomPublished: false,
        winnerId: null,
        createdAt: new Date().toISOString(),
      };
      await botAcceptChallenge({
        challenge: fakeChallenge,
        bot2,
        roomTimeoutMins: settings.challengeRoomTimeoutMins ?? 5,
      });
      const room = await botPublishChallengeRoom({ challenge: fakeChallenge });
      setRoomSecrets((prev) => ({ ...prev, [chId]: room }));
      await botSubmitTestOutcome({
        challenge: {
          ...fakeChallenge,
          status: 'matched',
          opponentId: bot2.id,
          opponentName: bot2.ffName,
          opponentUid: bot2.ffUid,
        },
        bot1,
        bot2,
        scenario,
      });
      appendLog(
        scenario === 'both_claim_win'
          ? `Auto-Dispute created (${chId.slice(-6)}) with 2 WIN photos.`
          : `Auto-Win completed (${chId.slice(-6)}).`
      );
      onNotice(
        scenario === 'both_claim_win'
          ? 'Full Dispute Test done! Open Admin → Challenges to review both photos.'
          : 'Full Auto-Match Test completed!'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Auto-test failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleJoinTournamentBots = async () => {
    if (!bot1 || !bot2) {
      onError('Open the 2 Test Bot IDs first.');
      return;
    }
    const target = upcomingTournaments.find((t) => t.id === selectedTournamentId);
    if (!target) {
      onError('Select an upcoming tournament first.');
      return;
    }
    onError('');
    setBusy('tourney');
    try {
      const existingCount = registrations.filter(
        (r) => r.tournamentId === target.id && r.status === 'joined'
      ).length;
      const res = await botJoinTournamentPair({
        tournament: target,
        bot1,
        bot2,
        existingSlotCount: existingCount,
      });
      appendLog(`Registered bots into "${target.title}" (Slots #${res.slot1}, #${res.slot2}).`);
      onNotice(`Both bots joined "${target.title}"!`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to register bots into tournament.');
    } finally {
      setBusy(null);
    }
  };

  const handleCleanup = async (removeAccounts: boolean) => {
    onError('');
    setBusy(removeAccounts ? 'clean_all' : 'clean_data');
    try {
      const res = await botCleanupAllTestData(removeAccounts);
      const summary = `Cleaned ${res.challengesRemoved} matches, ${res.registrationsRemoved} slots, ${res.transactionsRemoved} tx${
        removeAccounts ? `, ${res.accountsRemoved} bot IDs` : ''
      }.`;
      appendLog(summary);
      onNotice(summary);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cleanup failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1220] border border-blue-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-[#3B82F6]" />
            2 Bot IDs — Full Manual Control Panel
          </h2>
          <p className="text-xs text-slate-300">
            Duitai Bot ID (<code className="text-sky-300">BOT_Alpha_NP</code> &amp;{' '}
            <code className="text-sky-300">BOT_Bravo_NP</code>) lai paisa dinus, match create &amp;
            accept garnus, aafnai <strong>Room ID / Password</strong> pathaunus, ani Win/Lose aafai
            chalau nus.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {!botsReady ? (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={startBalance}
                onChange={(e) => setStartBalance(e.target.value)}
                aria-label="Starting test balance"
                className="w-24 rounded-xl bg-[#070B14] border border-blue-500/30 px-3 py-2 text-xs font-mono text-white"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleCreateBots}
                className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                {busy === 'init' ? 'Creating...' : 'Open 2 Test Bot IDs'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleRefillBoth}
              className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Wallet className="w-3.5 h-3.5" />
              {busy === 'refill' ? 'Refilling...' : 'Both +500 Pts'}
            </button>
          )}
        </div>
      </div>

      {/* 2 Bot ID Cards with INDIVIDUAL Money Controls & Active Selector */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {BOT_PROFILES.map((profile, idx) => {
          const live = idx === 0 ? bot1 : bot2;
          const isSelected = activeBotId === profile.id;
          const draftVal = walletDrafts[profile.id] ?? '500';
          return (
            <div
              key={profile.id}
              className={`rounded-2xl p-4 border space-y-3 transition ${
                isSelected
                  ? 'bg-[#0B1220] border-[#3B82F6] ring-1 ring-[#3B82F6]/40'
                  : live
                    ? 'bg-[#0B1220] border-white/15'
                    : 'bg-[#15151A] border-dashed border-white/15'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center text-white font-extrabold text-sm shrink-0 ${
                      idx === 0
                        ? 'bg-gradient-to-br from-[#2563EB] to-[#0EA5E9]'
                        : 'bg-gradient-to-br from-emerald-600 to-teal-500'
                    }`}
                  >
                    B{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-white truncate">
                      {profile.ffName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">UID: {profile.ffUid}</div>
                  </div>
                </div>
                {live && (
                  <button
                    type="button"
                    onClick={() => setActiveBotId(profile.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase border transition ${
                      isSelected
                        ? 'bg-[#2563EB] text-white border-blue-400'
                        : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    {isSelected ? 'Controlling' : 'Switch to B' + (idx + 1)}
                  </button>
                )}
              </div>

              {live ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 p-2">
                      <div className="text-slate-400">Deposit</div>
                      <div className="font-mono font-extrabold text-sky-300 mt-0.5 tabular-nums">
                        {formatMoney(live.depositBalance, currency)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 p-2">
                      <div className="text-slate-400">Winning</div>
                      <div className="font-mono font-extrabold text-emerald-400 mt-0.5 tabular-nums">
                        {formatMoney(live.winningBalance, currency)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 p-2">
                      <div className="text-slate-400">Total</div>
                      <div className="font-mono font-extrabold text-white mt-0.5 tabular-nums">
                        {formatMoney(getTotalUserBalance(live), currency)}
                      </div>
                    </div>
                  </div>

                  {/* Individual Money Add / Set Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                    <input
                      type="number"
                      min={0}
                      value={draftVal}
                      onChange={(e) =>
                        setWalletDrafts((prev) => ({ ...prev, [profile.id]: e.target.value }))
                      }
                      aria-label={`${profile.ffName} amount`}
                      className="w-24 rounded-lg bg-[#070B14] border border-blue-500/30 px-2.5 py-1.5 text-xs font-mono text-white"
                      placeholder="Amount"
                    />
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleAdjustBotMoney(live, 'add')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                    >
                      + Add Paisa
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleAdjustBotMoney(live, 'set')}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-xs font-bold disabled:opacity-50"
                    >
                      Set Balance
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-zinc-400">
                  Click <strong>Open 2 Test Bot IDs</strong> above to activate this account.
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Create Match as Selected Bot */}
      <div className="rounded-2xl bg-[#0E131D] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Swords className="w-4 h-4 text-[#3B82F6]" />
            Create Match as{' '}
            <span className="text-sky-300">
              {activeBot ? activeBot.ffName : 'Bot'}
            </span>
          </h3>
          <button
            type="button"
            onClick={onOpenChallengesTab}
            className="text-xs font-bold text-sky-400 hover:text-sky-300"
          >
            Open Admin Challenges →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Mode</label>
            <select
              value={mode}
              onChange={(e) => {
                const next = e.target.value as ChallengeMode;
                setMode(next);
                setTeamLabel(next === 'lonewolf' ? '1v1' : '4v4');
                setRounds(next === 'lonewolf' ? '9' : '7');
              }}
              className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-2.5 py-2 text-white"
            >
              <option value="clash_squad">Clash Squad</option>
              <option value="lonewolf">Lone Wolf</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Team</label>
            <select
              value={teamLabel}
              onChange={(e) => setTeamLabel(e.target.value)}
              className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-2.5 py-2 text-white"
            >
              {(mode === 'lonewolf' ? ['1v1', '2v2'] : ['1v1', '2v2', '3v3', '4v4']).map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Entry Coins</label>
            <input
              type="number"
              min={10}
              value={entryCoins}
              onChange={(e) => setEntryCoins(e.target.value)}
              className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-2.5 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Rounds</label>
            <select
              value={rounds}
              onChange={(e) => setRounds(e.target.value)}
              className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-2.5 py-2 text-white"
            >
              {(mode === 'lonewolf' ? ['9', '13'] : ['7', '13']).map((r) => (
                <option key={r} value={r}>
                  {r} Rounds
                </option>
              ))}
            </select>
          </div>
          {mode === 'clash_squad' && (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">CS Coins / Gun</label>
              <div className="grid grid-cols-2 gap-1">
                <select
                  value={csCoins}
                  onChange={(e) => setCsCoins(e.target.value as 'Default' | '9980')}
                  className="rounded-lg bg-[#070B14] border border-blue-500/25 px-1.5 py-2 text-[11px] text-white"
                >
                  <option value="Default">Def</option>
                  <option value="9980">9980</option>
                </select>
                <select
                  value={csWeapon}
                  onChange={(e) => setCsWeapon(e.target.value)}
                  className="rounded-lg bg-[#070B14] border border-blue-500/25 px-1.5 py-2 text-[11px] text-white"
                >
                  {['None', 'MP40', 'M1887', 'UMP', 'AWM', 'D-EAGLE'].map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={!botsReady || busy !== null}
            onClick={handleCreateAsActiveBot}
            className="px-3.5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {busy === 'create'
              ? 'Creating...'
              : `Create as ${activeBot?.ffName || 'Bot'}`}
          </button>
          <button
            type="button"
            disabled={!botsReady || busy !== null}
            onClick={() => handleFullAutoTest('bot1_win_concede')}
            className="px-3.5 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {busy === 'auto_bot1_win_concede' ? 'Running...' : 'Quick Auto-Win'}
          </button>
          <button
            type="button"
            disabled={!botsReady || busy !== null}
            onClick={() => handleFullAutoTest('both_claim_win')}
            className="px-3.5 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <ShieldAlert className="w-4 h-4" />
            {busy === 'auto_both_claim_win' ? 'Running...' : 'Quick Auto-Dispute'}
          </button>
        </div>
      </div>

      {/* LIVE MANUAL MATCH CONSOLE: Open Matches (incl. Real Players!) + Matched Bot Matches */}
      <div className="rounded-2xl bg-[#0E131D] border border-white/10 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-white">
            Live Matches — Accept, Send Room Pass &amp; Report Win/Lose ({activeChallenges.length})
          </h3>
        </div>

        {activeChallenges.length === 0 ? (
          <div className="rounded-xl bg-[#070B14] border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
            Koi open/matched challenge chaina. Mathi bata <strong>Create as Bot</strong> click garnus!
          </div>
        ) : (
          <div className="space-y-3">
            {activeChallenges.map((ch) => {
              const draft = roomDrafts[ch.id] || { id: '', pass: '' };
              const secret = roomSecrets[ch.id];
              const creatorBot =
                ch.creatorId === BOT_IDS.alpha ? bot1 : ch.creatorId === BOT_IDS.bravo ? bot2 : null;
              const oppBot =
                ch.opponentId === BOT_IDS.alpha
                  ? bot1
                  : ch.opponentId === BOT_IDS.bravo
                    ? bot2
                    : null;

              return (
                <div
                  key={ch.id}
                  className="rounded-xl bg-[#070B14] border border-blue-500/25 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono text-sky-300 uppercase">
                        {ch.mode === 'clash_squad' ? 'Clash Squad' : 'Lone Wolf'} · {ch.teamLabel} ·{' '}
                        {ch.rounds}R · Entry {ch.entryCoins} → Win {ch.winningCoins}
                      </div>
                      <div className="text-sm font-extrabold text-white mt-0.5">
                        {ch.creatorName} vs {ch.opponentName || 'Waiting...'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {ch.id.slice(-8)} · {formatDateTime(ch.createdAt)}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        ch.status === 'open'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                      }`}
                    >
                      {ch.status}
                    </span>
                  </div>

                  {/* OPEN CHALLENGE: Accept as Bot 1 / Bot 2 or Cancel */}
                  {ch.status === 'open' && botsReady && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                      {bot1 && ch.creatorId !== bot1.id && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleAcceptAsBot(ch, bot1)}
                          className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-50"
                        >
                          Accept as BOT_Alpha_NP
                        </button>
                      )}
                      {bot2 && ch.creatorId !== bot2.id && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleAcceptAsBot(ch, bot2)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                        >
                          Accept as BOT_Bravo_NP
                        </button>
                      )}
                      {creatorBot && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleCancelOwnAsBot(ch, creatorBot)}
                          className="px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel ({creatorBot.ffName})
                        </button>
                      )}
                    </div>
                  )}

                  {/* MATCHED CHALLENGE: Custom Room ID & Password + Individual Win/Lose Report */}
                  {ch.status === 'matched' && (
                    <div className="space-y-3 pt-2 border-t border-white/10">
                      {/* Room ID & Password Sender */}
                      <div className="rounded-lg bg-[#0E131D] border border-white/10 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-white flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                            Custom Room ID &amp; Password
                          </span>
                          {secret && (
                            <span className="font-mono text-emerald-300 text-[11px]">
                              Live: ID <strong>{secret.roomId}</strong> | Pass{' '}
                              <strong>{secret.roomPassword}</strong>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Room ID (blank=auto)"
                            value={draft.id}
                            onChange={(e) =>
                              setRoomDrafts((p) => ({
                                ...p,
                                [ch.id]: { ...draft, id: e.target.value },
                              }))
                            }
                            className="w-40 rounded-lg bg-[#070B14] border border-white/15 px-2.5 py-1.5 text-xs font-mono text-white"
                          />
                          <input
                            type="text"
                            placeholder="Password (blank=auto)"
                            value={draft.pass}
                            onChange={(e) =>
                              setRoomDrafts((p) => ({
                                ...p,
                                [ch.id]: { ...draft, pass: e.target.value },
                              }))
                            }
                            className="w-36 rounded-lg bg-[#070B14] border border-white/15 px-2.5 py-1.5 text-xs font-mono text-white"
                          />
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => handlePublishCustomRoom(ch)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <KeyRound className="w-3 h-3" />
                            {ch.roomPublished ? 'Update Room Pass' : 'Send Room Pass'}
                          </button>
                          {!ch.roomPublished && (
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => handleOutcome(ch, 'timeout_expired')}
                              className="px-2.5 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/35 text-orange-200 text-[11px] font-bold disabled:opacity-50"
                            >
                              Expire 5m Timer
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Separate Controls for Creator Bot & Opponent Bot */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          { label: 'Creator', bot: creatorBot, outcome: ch.creatorOutcome },
                          { label: 'Opponent', bot: oppBot, outcome: ch.opponentOutcome },
                        ].map(({ label, bot, outcome }) =>
                          bot ? (
                            <div
                              key={`${ch.id}_${label}`}
                              className="rounded-lg bg-[#0E131D] border border-white/10 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-white truncate">
                                  {label}: {bot.ffName}
                                </span>
                                {outcome && (
                                  <span
                                    className={`text-[10px] font-extrabold uppercase ${
                                      outcome === 'win' ? 'text-emerald-400' : 'text-red-400'
                                    }`}
                                  >
                                    {outcome}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <label className="cursor-pointer px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-slate-200 font-semibold inline-flex items-center gap-1">
                                  <Upload className="w-3 h-3" />
                                  {uploadedProofs[`${ch.id}_${bot.id}`] ? 'Photo OK' : 'Photo'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => handleProofFileUpload(`${ch.id}_${bot.id}`, e)}
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={busy !== null}
                                  onClick={() => handleSingleReport(ch, bot, 'win')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Report WIN
                                </button>
                                <button
                                  type="button"
                                  disabled={busy !== null}
                                  onClick={() => handleSingleReport(ch, bot, 'loss')}
                                  className="px-2.5 py-1 rounded-lg bg-red-600/80 hover:bg-red-500 text-white text-[11px] font-bold disabled:opacity-50"
                                >
                                  Report LOSE
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              key={`${ch.id}_${label}`}
                              className="rounded-lg bg-[#0E131D] border border-dashed border-white/10 p-3 text-[11px] text-zinc-400 flex items-center"
                            >
                              {label} is a real player account — operate from player app.
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {recentBotCompleted.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="text-[11px] font-bold uppercase text-zinc-400">
              Recent Finished Bot Matches
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {recentBotCompleted.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-lg bg-[#070B14] border border-white/10 px-3 py-2 flex items-center justify-between text-[11px]"
                >
                  <span className="text-slate-200 truncate">
                    {ch.creatorName} vs {ch.opponentName || '—'}
                  </span>
                  <span className="font-bold uppercase text-emerald-400 shrink-0 ml-2">
                    {ch.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tournament Slot Test */}
      <div className="rounded-2xl bg-[#0E131D] border border-white/10 p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          Tournament Slot Test (Register Both Bots)
        </h3>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <select
            value={selectedTournamentId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            aria-label="Select upcoming tournament"
            className="flex-1 rounded-xl bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs text-white"
          >
            <option value="">Choose an upcoming tournament...</option>
            {upcomingTournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.teamMode.toUpperCase()} · {t.joinedCount || 0}/{t.maxPlayers} slots)
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!botsReady || !selectedTournamentId || busy !== null}
            onClick={handleJoinTournamentBots}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <Users className="w-4 h-4" />
            {busy === 'tourney' ? 'Joining...' : 'Join Both Bots'}
          </button>
        </div>
      </div>

      {/* Cleanup + Live Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#0E131D] border border-white/10 p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-red-400" />
            Cleanup Test Data
          </h3>
          <p className="text-xs text-zinc-400">
            Real player account nachoi bot ko test matches, slots, ra transactions delete garnus.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleCleanup(false)}
              className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {busy === 'clean_data' ? 'Cleaning...' : 'Delete Test Matches Only'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleCleanup(true)}
              className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {busy === 'clean_all' ? 'Removing...' : 'Delete All + 2 Bot IDs'}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#070B14] border border-blue-500/20 p-4 space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
            Bot Activity Log
          </div>
          {stepLog.length === 0 ? (
            <p className="text-xs text-slate-500">No bot actions run yet in this session.</p>
          ) : (
            <div className="space-y-1 max-h-36 overflow-y-auto font-mono text-[11px] text-slate-200">
              {stepLog.map((line, i) => (
                <div key={i} className="truncate">
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
