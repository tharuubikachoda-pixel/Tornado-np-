import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Plus,
  ScrollText,
  Share2,
  ShieldAlert,
  Swords,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import {
  acceptChallengeInFirestore,
  cancelOpenChallengeInFirestore,
  claimChallengeAutoRefund,
  claimChallengeConcededWin,
  createChallengeInFirestore,
  createRoomShareCode,
  creatorPublishChallengeRoom,
  fetchChallengeRoomSecret,
  submitChallengeWinLoseReport,
  triggerChallengeRoomTimeoutCancel,
} from '../lib/firestoreService';
import { compressImageFileToDataUrl } from '../lib/imageUtils';
import {
  calculateChallengeWinning,
  getChallengeTeamSizes,
  getTotalUserBalance,
  parsePartnerUids,
  validateChallengeReport,
} from '../shared/rules';
import type { AppSettings, Challenge, ChallengeMode, GameItem, User } from '../shared/types';

interface ChallengesViewProps {
  user: User | null;
  settings: AppSettings;
  currency: string;
  challenges: Challenge[];
  games?: GameItem[];
  initialModeFilter?: 'all' | ChallengeMode;
  initialGameId?: string;
  onRefresh: () => Promise<void>;
  onOpenAuth: () => void;
}

const CS_COMPULSORY_WEAPONS = [
  'None',
  'MP40',
  'UMP',
  'MP5',
  'BIZON',
  'VECTOR',
  'M1014',
  'M1887',
  'MAG7',
  'M590',
  'AWM',
  'XM8',
  'D-EAGLE',
  'WOODPECKER',
] as const;

const CS_COMPULSORY_ARMOURS = [
  'None',
  'Vest Lvl2',
  'Vest Lvl3',
  'Vest Lvl4',
  'Helmet Lvl2',
  'Helmet Lvl3',
] as const;

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ChallengesView({
  user,
  settings,
  currency,
  challenges,
  games = [],
  initialModeFilter = 'all',
  initialGameId = '',
  onRefresh,
  onOpenAuth,
}: ChallengesViewProps) {
  const challengeGames = useMemo(
    () =>
      games
        .filter((g) => g.active && (g.gameType === 'challenge' || g.gameType === 'both'))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [games]
  );
  const allowedModesList = useMemo<ChallengeMode[]>(() => {
    const parsed = (settings.challengeAllowedModes || 'lonewolf,clash_squad')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is ChallengeMode => s === 'lonewolf' || s === 'clash_squad');
    return parsed.length > 0 ? parsed : ['lonewolf', 'clash_squad'];
  }, [settings.challengeAllowedModes]);

  const minEntry = Math.max(1, Number(settings.challengeMinEntry) || 10);
  const commissionPct = Math.max(0, Math.min(50, Number(settings.challengeCommissionPct ?? 10)));
  const roomTimeoutMins = Math.max(1, Math.min(60, Number(settings.challengeRoomTimeoutMins ?? 5)));
  const defaultRounds = String(settings.challengeDefaultRounds || 9);
  const defaultThrowable = settings.challengeDefaultThrowable || 'Yes';
  const defaultSkill = settings.challengeDefaultSkill || 'No';
  const defaultHeadshot = settings.challengeDefaultHeadshot || 'Yes';
  const defaultGunAttr = settings.challengeDefaultGunAttr || 'No';
  const fallbackRulesText = (settings.challengeRulesText || '').trim();
  const csRulesText = (settings.challengeCsRulesText || fallbackRulesText).trim();
  const lwRulesText = (settings.challengeLwRulesText || fallbackRulesText).trim();

  const [modeFilter, setModeFilter] = useState<'all' | ChallengeMode>(initialModeFilter);
  const [gameFilterId, setGameFilterId] = useState<string>(initialGameId);
  const [selectedGameId, setSelectedGameId] = useState<string>(initialGameId);
  const [subTab, setSubTab] = useState<'ongoing' | 'my_contest' | 'results'>('ongoing');
  const [showCreate, setShowCreate] = useState(false);
  const [createdConfirmMode, setCreatedConfirmMode] = useState<ChallengeMode | null>(null);

  const [newMode, setNewMode] = useState<ChallengeMode>(
    initialModeFilter !== 'all' ? initialModeFilter : allowedModesList[0] || 'lonewolf'
  );
  const [teamLabel, setTeamLabel] = useState('1v1');
  const [entryCoins, setEntryCoins] = useState(String(Math.max(10, minEntry)));
  const [rounds, setRounds] = useState(
    initialModeFilter === 'lonewolf'
      ? defaultRounds === '13'
        ? '13'
        : '9'
      : initialModeFilter === 'clash_squad'
        ? defaultRounds === '13'
          ? '13'
          : '7'
        : defaultRounds
  );
  const [throwableLimit, setThrowableLimit] = useState<'Yes' | 'No'>(
    initialModeFilter === 'lonewolf' ? 'Yes' : defaultThrowable
  );
  const [characterSkill, setCharacterSkill] = useState<'Yes' | 'No'>(defaultSkill);
  const [headshotMode, setHeadshotMode] = useState<'Yes' | 'No'>(defaultHeadshot);
  const [gunAttribute, setGunAttribute] = useState<'Yes' | 'No'>(defaultGunAttr);
  // CS-only spec fields (from Clash Squad video)
  const [csCoins, setCsCoins] = useState<'Default' | '9980'>('Default');
  const [csLoadout, setCsLoadout] = useState<'Yes' | 'No'>('Yes');
  const [csCompulsoryWeapon, setCsCompulsoryWeapon] = useState<string>('None');
  const [csCompulsoryArmour, setCsCompulsoryArmour] = useState<string>('None');
  const [creatorPartnerUidsInput, setCreatorPartnerUidsInput] = useState('');

  // Accept modal (lets teammate UIDs be added on 2v2/3v3/4v4 accept)
  const [acceptTarget, setAcceptTarget] = useState<Challenge | null>(null);
  const [acceptPartnerUidsInput, setAcceptPartnerUidsInput] = useState('');

  // Win / Lose Report Modal (Win: Victory OR Match History photo; Lose: NO photo, auto-prize to opponent)
  const [reportTarget, setReportTarget] = useState<Challenge | null>(null);
  const [reportOutcome, setReportOutcome] = useState<'win' | 'loss'>('win');
  const [victoryPhotoUrl, setVictoryPhotoUrl] = useState('');
  const [historyPhotoUrl, setHistoryPhotoUrl] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Creator inline Room ID / Password drafts
  const [roomDrafts, setRoomDrafts] = useState<Record<string, { roomId: string; roomPassword: string }>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const timeoutTriggeredRef = useRef<Set<string>>(new Set());
  const refundClaimedRef = useRef<Set<string>>(new Set());
  const winClaimedRef = useRef<Set<string>>(new Set());

  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [roomSecrets, setRoomSecrets] = useState<Record<string, { roomId: string; roomPassword: string }>>({});
  const [shareCodes, setShareCodes] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setModeFilter(initialModeFilter);
  }, [initialModeFilter]);

  // Always pull fresh challenge availability when entering the Challenges tab
  // so stale cached "open" cards do not stay clickable after being accepted/closed.
  useEffect(() => {
    void onRefresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-close the Accept modal if the targeted challenge disappears or is no longer open.
  useEffect(() => {
    if (!acceptTarget) return;
    const live = challenges.find((c) => c.id === acceptTarget.id);
    if (!live || live.status !== 'open') {
      setAcceptTarget(null);
      setAcceptPartnerUidsInput('');
      setError('This challenge has already been accepted or closed. List refreshed.');
    }
  }, [acceptTarget, challenges]);

  useEffect(() => {
    if (!allowedModesList.includes(newMode)) {
      setNewMode(allowedModesList[0]);
    }
  }, [allowedModesList, newMode]);

  // Keep mode rules aligned with video specs:
  // Lone Wolf: Throwable Limit = Yes (locked), Rounds = 9 or 13
  // Clash Squad: Rounds = 7 or 13
  useEffect(() => {
    if (newMode === 'lonewolf') {
      if (throwableLimit !== 'Yes') setThrowableLimit('Yes');
      if (rounds !== '9' && rounds !== '13') setRounds('9');
    } else if (newMode === 'clash_squad') {
      if (rounds !== '7' && rounds !== '13') setRounds('7');
    }
  }, [newMode, throwableLimit, rounds]);

  // Keep teamLabel valid for selected mode: Lone Wolf (1v1, 2v2) | Clash Squad (1v1, 2v2, 3v3, 4v4)
  const allowedTeamSizes = getChallengeTeamSizes(newMode);
  useEffect(() => {
    if (!allowedTeamSizes.includes(teamLabel)) {
      setTeamLabel(newMode === 'lonewolf' ? '1v1' : '4v4');
    }
  }, [newMode, teamLabel, allowedTeamSizes]);

  // 1-second live countdown tick only when a matched challenge awaits Room ID
  const hasPendingRoomDeadline = useMemo(
    () =>
      challenges.some(
        (c) => c.status === 'matched' && !c.roomPublished && Boolean(c.roomDeadlineAt)
      ),
    [challenges]
  );

  useEffect(() => {
    if (!hasPendingRoomDeadline) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasPendingRoomDeadline]);

  // Auto-cancel expired matched challenges where creator missed the Room ID deadline
  useEffect(() => {
    if (!user) return;
    for (const ch of challenges) {
      if (ch.status !== 'matched' || ch.roomPublished || !ch.roomDeadlineAt) continue;
      const isCaptain = ch.creatorId === user.id || ch.opponentId === user.id;
      if (!isCaptain) continue;
      const deadlineMs = Date.parse(ch.roomDeadlineAt);
      if (!Number.isFinite(deadlineMs) || nowMs < deadlineMs) continue;
      if (timeoutTriggeredRef.current.has(ch.id)) continue;
      timeoutTriggeredRef.current.add(ch.id);
      void triggerChallengeRoomTimeoutCancel(ch.id)
        .then(async () => {
          setNotice(
            `Room ID was not posted within ${roomTimeoutMins} mins. Challenge auto-cancelled and refunds triggered.`
          );
          await onRefresh();
        })
        .catch(() => {
          timeoutTriggeredRef.current.delete(ch.id);
        });
    }
  }, [challenges, nowMs, user, roomTimeoutMins, onRefresh]);

  // Auto-claim refund into Deposit Balance when a challenge is auto_expired
  useEffect(() => {
    if (!user) return;
    for (const ch of challenges) {
      if (ch.status !== 'cancelled' || ch.refundStatus !== 'auto_expired') continue;
      const isCaptain = ch.creatorId === user.id || ch.opponentId === user.id;
      if (!isCaptain) continue;
      if (ch.autoRefundClaimedBy?.includes(user.id)) continue;
      if (refundClaimedRef.current.has(ch.id)) continue;
      refundClaimedRef.current.add(ch.id);
      void claimChallengeAutoRefund({ challenge: ch, user })
        .then(async () => {
          setNotice(`Auto-refund of ${ch.entryCoins} Pts credited back to your Deposit Balance.`);
          await onRefresh();
        })
        .catch(() => {
          refundClaimedRef.current.delete(ch.id);
        });
    }
  }, [challenges, user, onRefresh]);

  // Auto-claim prize into Winning Balance when opponent conceded Lose
  useEffect(() => {
    if (!user) return;
    for (const ch of challenges) {
      if (
        ch.status !== 'completed' ||
        ch.payoutStatus !== 'auto_loser_conceded' ||
        ch.winnerId !== user.id ||
        ch.payoutClaimed
      ) {
        continue;
      }
      if (winClaimedRef.current.has(ch.id)) continue;
      winClaimedRef.current.add(ch.id);
      void claimChallengeConcededWin({ challenge: ch, user })
        .then(async () => {
          setNotice(
            `Opponent submitted Lose! ${ch.winningCoins} Pts credited to your Winning Balance.`
          );
          await onRefresh();
        })
        .catch(() => {
          winClaimedRef.current.delete(ch.id);
        });
    }
  }, [challenges, user, onRefresh]);

  const openCreateModal = () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    const targetMode: ChallengeMode =
      modeFilter !== 'all' && allowedModesList.includes(modeFilter)
        ? modeFilter
        : allowedModesList[0] || 'lonewolf';
    setNewMode(targetMode);
    setSelectedGameId(gameFilterId || '');
    setTeamLabel('1v1');
    setEntryCoins(String(Math.max(10, minEntry)));
    setRounds(
      targetMode === 'lonewolf'
        ? defaultRounds === '13'
          ? '13'
          : '9'
        : defaultRounds === '13'
          ? '13'
          : '7'
    );
    setThrowableLimit(targetMode === 'lonewolf' ? 'Yes' : defaultThrowable);
    setCharacterSkill(defaultSkill);
    setHeadshotMode(defaultHeadshot);
    setGunAttribute(defaultGunAttr);
    setCsCoins('Default');
    setCsLoadout('Yes');
    setCsCompulsoryWeapon('None');
    setCsCompulsoryArmour('None');
    setCreatorPartnerUidsInput('');
    setError('');
    setShowCreate(true);
  };

  const isUserInChallenge = (c: Challenge, u: User | null) => {
    if (!u) return false;
    if (c.creatorId === u.id || c.opponentId === u.id) return true;
    const myFfUid = u.ffUid?.trim();
    if (!myFfUid) return false;
    return Boolean(
      c.creatorPartnerUids?.includes(myFfUid) || c.opponentPartnerUids?.includes(myFfUid)
    );
  };

  const filtered = useMemo(() => {
    return challenges.filter((c) => {
      if (gameFilterId) {
        if (c.gameId !== gameFilterId) return false;
      } else if (modeFilter !== 'all' && c.mode !== modeFilter) {
        return false;
      }
      if (subTab === 'ongoing') {
        return c.status === 'open' || c.status === 'matched';
      }
      if (subTab === 'my_contest') {
        return isUserInChallenge(c, user);
      }
      return c.status === 'completed' || c.status === 'cancelled';
    });
  }, [challenges, modeFilter, gameFilterId, subTab, user]);

  useEffect(() => {
    if (!user) return;
    const relevant = challenges.filter(
      (c) =>
        c.roomPublished &&
        (c.creatorId === user.id || c.opponentId === user.id) &&
        !roomSecrets[c.id]
    );
    for (const ch of relevant) {
      fetchChallengeRoomSecret(ch.id).then((sec) => {
        if (sec.roomId) {
          setRoomSecrets((prev) => ({ ...prev, [ch.id]: sec }));
        }
      });
    }
  }, [challenges, user, roomSecrets]);

  const handleCopy = (key: string, val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setNotice('');
    setCreating(true);
    try {
      const effectiveThrowable: 'Yes' | 'No' = newMode === 'lonewolf' ? 'Yes' : throwableLimit;
      const effectiveRounds =
        newMode === 'lonewolf'
          ? rounds === '13'
            ? 13
            : 9
          : rounds === '13'
            ? 13
            : 7;
      const chosenGame = challengeGames.find((g) => g.id === selectedGameId);
      await createChallengeInFirestore({
        user,
        mode: newMode,
        teamLabel,
        ...(chosenGame ? { gameId: chosenGame.id, gameName: chosenGame.name } : {}),
        entryCoins: Number(entryCoins),
        rounds: effectiveRounds,
        throwableLimit: effectiveThrowable,
        characterSkill,
        headshotMode,
        gunAttribute,
        ...(newMode === 'clash_squad'
          ? {
              csCoins,
              revival: 'Yes' as const,
              loadout: csLoadout,
              compulsoryWeapon: csCompulsoryWeapon,
              compulsoryArmour: csCompulsoryArmour,
            }
          : {}),
        creatorPartnerUids: teamLabel === '1v1' ? [] : parsePartnerUids(creatorPartnerUidsInput),
        commissionPct,
        minEntry,
      });
      setShowCreate(false);
      setCreatorPartnerUidsInput('');
      setModeFilter(newMode);
      setSubTab('my_contest');
      setCreatedConfirmMode(newMode);
      setNotice(
        `Match created! Once accepted, you have ${roomTimeoutMins} mins to publish Room ID & Password or stakes auto-refund.`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create match.');
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptConfirmed = async (challenge: Challenge, partnerUidsRaw = '') => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setNotice('');
    setBusyId(challenge.id);
    try {
      await acceptChallengeInFirestore({
        challenge,
        user,
        opponentPartnerUids:
          challenge.teamLabel === '1v1' ? [] : parsePartnerUids(partnerUidsRaw),
        roomTimeoutMins,
      });
      setAcceptTarget(null);
      setAcceptPartnerUidsInput('');
      setSubTab('my_contest');
      setNotice(
        `Challenge accepted vs ${challenge.creatorName}! Creator has ${roomTimeoutMins} mins to share Room ID & Password or money auto-refunds.`
      );
      await onRefresh();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to accept challenge.';
      const clean = raw
        .replace(/^CHALLENGE_NOT_FOUND:\s*/, '')
        .replace(/^CHALLENGE_CLOSED:\s*/, '')
        .replace(/^PROFILE_MISSING:\s*/, '');
      let displayMsg = clean;
      if (raw.startsWith('{') && raw.includes('"error"')) {
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          const em = (parsed.error || '').toLowerCase();
          if (em.includes('permission') || em.includes('insufficient')) {
            displayMsg =
              'Could not join this challenge (it may already be accepted, or check your Google account & Free Fire UID in Profile). Refreshing list...';
          } else if (em.includes('no document') || em.includes('not-found')) {
            displayMsg = 'This challenge is no longer available. Refreshing list...';
          } else if (em.includes('quota') || em.includes('resource-exhausted')) {
            displayMsg = 'Server busy / daily quota reached. Please try again shortly.';
          } else if (parsed.error) {
            displayMsg = parsed.error;
          }
        } catch {
          displayMsg = 'Unable to accept challenge. Please refresh and try again.';
        }
      }
      setError(displayMsg);
      if (
        raw.includes('CHALLENGE_NOT_FOUND') ||
        raw.includes('CHALLENGE_CLOSED') ||
        raw.toLowerCase().includes('already been accepted') ||
        raw.toLowerCase().includes('no longer available') ||
        raw.toLowerCase().includes('no document') ||
        raw.toLowerCase().includes('permission')
      ) {
        setAcceptTarget(null);
        setAcceptPartnerUidsInput('');
        void onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishRoomByCreator = async (ch: Challenge) => {
    const draft = roomDrafts[ch.id] || { roomId: '', roomPassword: '' };
    if (!draft.roomId.trim()) {
      setError('Enter a valid Custom Room ID before publishing.');
      return;
    }
    setError('');
    setNotice('');
    setBusyId(ch.id);
    try {
      await creatorPublishChallengeRoom({
        challenge: ch,
        roomId: draft.roomId,
        roomPassword: draft.roomPassword,
      });
      setRoomSecrets((prev) => ({
        ...prev,
        [ch.id]: { roomId: draft.roomId.trim(), roomPassword: draft.roomPassword.trim() },
      }));
      setNotice('Room ID & Password published! Your opponent can now join the match.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish room details.');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualClaimAutoRefund = async (ch: Challenge) => {
    if (!user) return;
    setError('');
    setBusyId(ch.id);
    try {
      await claimChallengeAutoRefund({ challenge: ch, user });
      setNotice(`Auto-refund of ${ch.entryCoins} Pts credited to your Deposit Balance.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim refund.');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualClaimConcededWin = async (ch: Challenge) => {
    if (!user) return;
    setError('');
    setBusyId(ch.id);
    try {
      await claimChallengeConcededWin({ challenge: ch, user });
      setNotice(`Prize of ${ch.winningCoins} Pts credited to your Winning Balance.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim prize.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (challenge: Challenge) => {
    setError('');
    setNotice('');
    setBusyId(challenge.id);
    try {
      await cancelOpenChallengeInFirestore(challenge);
      setNotice('Match cancelled. Admin will process your points refund shortly.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel challenge.');
    } finally {
      setBusyId(null);
    }
  };

  const handleShareRoom = async (ch: Challenge) => {
    const secret = roomSecrets[ch.id];
    if (!user || !secret?.roomId) return;
    setError('');
    setBusyId(ch.id);
    try {
      const code = await createRoomShareCode({
        matchType: 'challenge',
        matchId: ch.id,
        matchTitle: `${ch.mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'} ${ch.teamLabel}: ${ch.creatorName} vs ${ch.opponentName || 'Opponent'}`,
        ownerId: user.id,
        roomId: secret.roomId,
        roomPassword: secret.roomPassword,
      });
      setShareCodes((p) => ({ ...p, [ch.id]: code }));
      const shareMsg = `Tornado Np Room (${ch.teamLabel}) | Room ID: ${secret.roomId} | Pass: ${secret.roomPassword} | Teammate Code: ${code}`;
      navigator.clipboard?.writeText(shareMsg);
      setCopiedId(`share_${ch.id}`);
      setTimeout(() => setCopiedId(null), 2000);
      setNotice(`Teammate Code ${code} created & copied! Your teammate can enter it in My Match to view Room ID & Password.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create teammate share code.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePickReportPhoto = async (
    slot: 'victory' | 'history',
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 340, 0.65);
      if (slot === 'victory') setVictoryPhotoUrl(dataUrl);
      else setHistoryPhotoUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process screenshot.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmitWinLoseReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!reportTarget || !user) return;
    setError('');
    const check = validateChallengeReport({
      outcome: reportOutcome,
      victoryProofUrl: victoryPhotoUrl || null,
      historyProofUrl: historyPhotoUrl || null,
    });
    if (!check.ok) {
      setError(check.error || 'Please attach required photo.');
      return;
    }
    setSubmittingReport(true);
    try {
      await submitChallengeWinLoseReport({
        challenge: reportTarget,
        reporterId: user.id,
        outcome: reportOutcome,
        victoryProofUrl: victoryPhotoUrl || null,
        historyProofUrl: historyPhotoUrl || null,
        note: reportNote,
      });
      setReportTarget(null);
      setVictoryPhotoUrl('');
      setHistoryPhotoUrl('');
      setReportNote('');
      setNotice(
        reportOutcome === 'win'
          ? 'Win report submitted! Admin will review both players’ photos and award the prize.'
          : 'Lose report submitted. Prize automatically goes to your opponent!'
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit Win/Lose report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const previewStake = Math.max(minEntry, Number(entryCoins) || 0);
  const previewWinning = calculateChallengeWinning(previewStake, commissionPct);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2 uppercase tracking-wide">
            <Swords className="w-6 h-6 text-[#3B82F6]" />
            <span>
              {gameFilterId
                ? challengeGames.find((g) => g.id === gameFilterId)?.name || 'Challenges Arena'
                : modeFilter === 'lonewolf'
                  ? 'LONEWOLF'
                  : modeFilter === 'clash_squad'
                    ? 'CLASH SQUAD'
                    : 'Challenges Arena'}
            </span>
          </h1>
          <p className="text-sm text-slate-400">
            {modeFilter === 'lonewolf'
              ? `Lone Wolf Only (1v1, 2v2 · Rounds 9/13) · ${commissionPct}% fee · ${roomTimeoutMins}-min Room ID rule`
              : modeFilter === 'clash_squad'
                ? `Clash Squad Only (1v1–4v4 · Coins / Loadout / Weapon / Armour) · ${commissionPct}% fee · ${roomTimeoutMins}-min Room ID rule`
                : `Lone Wolf (1v1, 2v2) & Clash Squad (1v1–4v4) · ${commissionPct}% fee · ${roomTimeoutMins}-min Room ID rule`}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm inline-flex items-center gap-2 self-start shadow-lg shadow-blue-950/35 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>
            {modeFilter === 'lonewolf'
              ? 'Create Lone Wolf'
              : modeFilter === 'clash_squad'
                ? 'Create CS Match'
                : 'Create Contest'}
          </span>
        </button>
      </div>

      {/* Mode Switch + Sub-Tabs (ONGOING / MY CONTEST / RESULTS) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            ...(allowedModesList.length > 1 ? [{ id: 'all', label: 'All' }] : []),
            ...(allowedModesList.includes('lonewolf')
              ? [{ id: 'lonewolf', label: 'Lone Wolf' }]
              : []),
            ...(allowedModesList.includes('clash_squad')
              ? [{ id: 'clash_squad', label: 'Clash Squad' }]
              : []),
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setGameFilterId('');
                setModeFilter(m.id as 'all' | ChallengeMode);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold tracking-wide transition-colors whitespace-nowrap border ${
                !gameFilterId && modeFilter === m.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-[#0B1220] text-slate-300 border-blue-500/20 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
          {challengeGames.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setGameFilterId(g.id);
                setModeFilter('all');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold tracking-wide transition-colors whitespace-nowrap border ${
                gameFilterId === g.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-[#0B1220] text-slate-300 border-blue-500/20 hover:text-white'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>

        <div
          role="tablist"
          aria-label="Challenge views"
          className="grid grid-cols-3 p-1 rounded-xl bg-[#0B1220] border border-blue-500/20 w-full md:w-auto md:min-w-[330px]"
        >
          {[
            { id: 'ongoing', label: 'ONGOING' },
            { id: 'my_contest', label: 'MY CONTEST' },
            { id: 'results', label: 'RESULTS' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-2 rounded-lg text-xs font-extrabold tracking-wide transition-colors ${
                subTab === t.id ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Win / Lose Proof & 5-Min Room ID Rule Banner */}
      <div className="rounded-xl bg-[#0B1220] border border-blue-500/35 px-4 py-3 flex items-start gap-3 text-xs text-slate-200">
        <ShieldAlert className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p>
            <strong className="text-white">Room ID Rule:</strong> Match accept bhayepachi creator le{' '}
            <strong className="text-sky-300">{roomTimeoutMins} mins</strong> bhitra Room ID &amp; Password dinu parxa — natra{' '}
            <strong className="text-emerald-300">paisa aafai refund hunxa</strong>.
          </p>
          <p>
            <strong className="text-white">Result Rule:</strong> Win ma{' '}
            <strong className="text-sky-300">Victory Photo OR Match History Photo</strong> (kamti ma 1 photo) halnu parxa.{' '}
            Lose ma <strong className="text-emerald-300">photo chahidaina</strong> — prize aafai opponent lai janxa.
          </p>
        </div>
      </div>

      {/* Admin-Configured Mode-Specific Rules (CS & Lone Wolf separately) */}
      {(modeFilter === 'clash_squad' || (modeFilter === 'all' && csRulesText)) && csRulesText && (
        <div className="rounded-xl bg-[#070B14] border border-blue-500/30 px-4 py-3.5 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-300">
            <ScrollText className="w-4 h-4 text-[#3B82F6]" />
            <span>Clash Squad Game Rules</span>
          </div>
          <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
            {csRulesText}
          </p>
        </div>
      )}
      {(modeFilter === 'lonewolf' || (modeFilter === 'all' && lwRulesText)) && lwRulesText && (
        <div className="rounded-xl bg-[#070B14] border border-blue-500/30 px-4 py-3.5 shadow-sm space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-300">
            <ScrollText className="w-4 h-4 text-[#3B82F6]" />
            <span>Lone Wolf Game Rules</span>
          </div>
          <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
            {lwRulesText}
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-blue-950/80 border border-blue-400/50 px-4 py-3 text-sm text-sky-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-300">
          {notice}
        </div>
      )}

      {/* CREATE CHALLENGE MODAL (Black + Electric Blue, matching CS Video 1 & Lone Wolf Video) */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-challenge-title"
        >
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-2xl bg-[#0B1220] border border-blue-500/30 p-5 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between border-b border-blue-500/20 pb-3">
              <h2 id="create-challenge-title" className="text-base sm:text-lg font-extrabold text-white">
                {newMode === 'lonewolf' ? 'Create Lone Wolf Challenge' : 'New Game'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close create match"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* In-game Name + Mode Selector */}
            <div className="space-y-3">
              {user && (
                <div className="rounded-xl bg-[#070B14] border border-blue-500/20 px-3.5 py-2.5 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {newMode === 'clash_squad' ? 'Clash Squad Game Name' : 'In-game Name'}
                    </span>
                    <span className="font-mono text-sky-300">
                      {getTotalUserBalance(user)} Coins
                    </span>
                  </div>
                  <div className="text-sm font-extrabold text-white flex items-center justify-between gap-2">
                    <span className="truncate">{user.ffName || user.name}</span>
                    {user.ffUid && (
                      <span className="text-[11px] font-mono text-slate-400">UID {user.ffUid}</span>
                    )}
                  </div>
                </div>
              )}

              {challengeGames.length > 0 && (
                <div>
                  <label
                    htmlFor="ch-custom-game"
                    className="block text-xs font-bold text-slate-200 mb-1"
                  >
                    Game
                  </label>
                  <select
                    id="ch-custom-game"
                    value={selectedGameId}
                    onChange={(e) => setSelectedGameId(e.target.value)}
                    className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="">Default Mode</option>
                    {challengeGames.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {allowedModesList.length > 1 && modeFilter === 'all' && (
                <div>
                  <div className="text-xs font-bold text-slate-200 mb-1.5">Mode</div>
                  <div className="grid grid-cols-2 gap-2">
                    {allowedModesList.includes('lonewolf') && (
                      <button
                        type="button"
                        onClick={() => setNewMode('lonewolf')}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                          newMode === 'lonewolf'
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                        }`}
                      >
                        Lone Wolf
                      </button>
                    )}
                    {allowedModesList.includes('clash_squad') && (
                      <button
                        type="button"
                        onClick={() => setNewMode('clash_squad')}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                          newMode === 'clash_squad'
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                        }`}
                      >
                        Clash Squad
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="ch-coins" className="block text-xs font-bold text-slate-200 mb-1">
                  {newMode === 'clash_squad'
                    ? `Amount (Min ${minEntry} Coins)`
                    : `Enter Coins (Min ${minEntry})`}
                </label>
                <input
                  id="ch-coins"
                  type="number"
                  min={minEntry}
                  required
                  value={entryCoins}
                  onChange={(e) => setEntryCoins(e.target.value)}
                  placeholder={`${minEntry}`}
                  className="w-full rounded-xl bg-[#070B14] border border-blue-500/45 px-3.5 py-2.5 text-sm font-mono font-bold text-sky-300 focus:outline-none focus:border-[#3B82F6]"
                />
                <div className="flex items-center justify-between mt-1.5 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    {['10', '30', '50', '100'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setEntryCoins(String(Math.max(minEntry, Number(preset))))}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                          entryCoins === preset
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <span className="font-bold text-emerald-400">
                    Win {previewWinning} Coins
                  </span>
                </div>
              </div>
            </div>

            {/* Team Mode Pills */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-200">Team Mode</div>
              <div className={`grid gap-2 ${allowedTeamSizes.length === 2 ? 'grid-cols-2' : 'grid-cols-4'}`}>
                {allowedTeamSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setTeamLabel(sz)}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
                      teamLabel === sz
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-[#070B14] text-slate-300 border-blue-500/20 hover:text-white'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {teamLabel !== '1v1' && (
              <div>
                <label htmlFor="ch-partner-uids" className="block text-xs font-medium text-slate-200 mb-1">
                  Teammate Free Fire UIDs (Optional)
                </label>
                <input
                  id="ch-partner-uids"
                  type="text"
                  value={creatorPartnerUidsInput}
                  onChange={(e) => setCreatorPartnerUidsInput(e.target.value)}
                  placeholder="e.g. 2489105511, 1940228715"
                  className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            )}

            {/* Throwable Limit (Locked Yes on Lone Wolf, Yes/No on CS) */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-200">Throwable Limit</div>
              {newMode === 'lonewolf' ? (
                <div className="w-full py-2.5 rounded-xl text-xs font-extrabold text-center bg-[#2563EB] text-white border border-[#2563EB]">
                  Yes
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {(['Yes', 'No'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setThrowableLimit(opt)}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
                        throwableLimit === opt
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Character Skill / Gun Attribute / Headshot Only */}
            {[
              { label: 'Character Skill', value: characterSkill, set: setCharacterSkill, order: ['Yes', 'No'] as const },
              { label: 'Gun Attribute', value: gunAttribute, set: setGunAttribute, order: ['Yes', 'No'] as const },
              { label: 'Headshot Only', value: headshotMode, set: setHeadshotMode, order: ['No', 'Yes'] as const },
            ].map((spec) => (
              <div key={spec.label} className="space-y-1.5">
                <div className="text-xs font-bold text-slate-200">{spec.label}</div>
                <div className="grid grid-cols-2 gap-2">
                  {spec.order.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => spec.set(opt)}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
                        spec.value === opt
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {/* Rounds: Lone Wolf = 9 | 13, Clash Squad = 7 | 13 */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-200">Rounds</div>
              <div className="grid grid-cols-2 gap-2">
                {(newMode === 'lonewolf' ? ['9', '13'] : ['7', '13']).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRounds(r)}
                    className={`py-2.5 rounded-xl text-xs font-mono font-extrabold border transition-colors ${
                      rounds === r
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* CLASH SQUAD EXTRA SPECS (Exact match to CS Video 1) */}
            {newMode === 'clash_squad' && (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-200">Coins</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Default', '9980'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setCsCoins(opt)}
                        className={`py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
                          csCoins === opt
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-200">Revival</div>
                  <div className="w-full py-2.5 rounded-xl text-xs font-extrabold text-center bg-[#2563EB] text-white border border-[#2563EB]">
                    Yes
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-200">Loadout</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Yes', 'No'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setCsLoadout(opt)}
                        className={`py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
                          csLoadout === opt
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-200">Compulsory Weapon</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CS_COMPULSORY_WEAPONS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setCsCompulsoryWeapon(w)}
                        className={`py-2 px-1.5 rounded-lg text-[11px] font-extrabold border transition-colors truncate ${
                          csCompulsoryWeapon === w
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20 hover:text-white'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-200">Compulsory Armour</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CS_COMPULSORY_ARMOURS.map((arm) => (
                      <button
                        key={arm}
                        type="button"
                        onClick={() => setCsCompulsoryArmour(arm)}
                        className={`py-2 px-2 rounded-lg text-[11px] font-extrabold border transition-colors truncate ${
                          csCompulsoryArmour === arm
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-[#070B14] text-slate-300 border-blue-500/20 hover:text-white'
                        }`}
                      >
                        {arm}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <p className="text-center text-xs text-slate-300 font-medium pt-1">
              Make sure you have entered correct information.
            </p>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-3 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm tracking-wide uppercase transition-colors disabled:opacity-50"
            >
              {creating ? 'Creating Contest...' : 'CREATE CONTEST'}
            </button>
          </form>
        </div>
      )}

      {/* Post-Create Success Popup */}
      {createdConfirmMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0B1220] border border-blue-500/30 p-6 text-center space-y-4 shadow-2xl">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-white">Contest created successfully!</h3>
              <p className="text-xs text-sky-300 uppercase font-bold">
                {createdConfirmMode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'}
              </p>
            </div>
            <ol className="text-left text-xs text-slate-200 space-y-2 list-decimal list-inside bg-[#070B14] border border-blue-500/20 rounded-xl p-3.5">
              <li>You can see your contest in the <strong>MY CONTEST</strong> section.</li>
              <li>
                When an opponent accepts, share Room ID &amp; Password within{' '}
                <strong>{roomTimeoutMins} mins</strong> (or coins auto-refund).
              </li>
              <li>After winning, upload Victory or Match History screenshot to claim prize.</li>
            </ol>
            <button
              type="button"
              onClick={() => setCreatedConfirmMode(null)}
              className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Accept Team Challenge Modal (for 2v2 / 3v3 / 4v4) */}
      {acceptTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0B1220] border border-blue-500/30 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">
                Accept {acceptTarget.teamLabel} Challenge
              </h3>
              <button
                type="button"
                onClick={() => setAcceptTarget(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              vs <strong className="text-white">{acceptTarget.creatorName}</strong> · Entry:{' '}
              <strong className="text-sky-300">{acceptTarget.entryCoins} Pts</strong> · Win:{' '}
              <strong className="text-emerald-400">{acceptTarget.winningCoins} Pts</strong>
            </p>
            <div>
              <label htmlFor="acc-partner-uids" className="block text-xs font-medium text-slate-300 mb-1">
                Teammate Free Fire UIDs (Optional, comma separated)
              </label>
              <input
                id="acc-partner-uids"
                type="text"
                value={acceptPartnerUidsInput}
                onChange={(e) => setAcceptPartnerUidsInput(e.target.value)}
                placeholder="e.g. 2489105511, 1940228715"
                className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3 py-2 text-sm font-mono text-white"
              />
            </div>
            {error && (
              <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}
            <button
              type="button"
              disabled={busyId === acceptTarget.id}
              onClick={() => handleAcceptConfirmed(acceptTarget, acceptPartnerUidsInput)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm disabled:opacity-50 cursor-pointer"
            >
              {busyId === acceptTarget.id ? 'Joining...' : `Pay ${acceptTarget.entryCoins} Pts & Accept`}
            </button>
          </div>
        </div>
      )}

      {/* Win / Lose Report Modal (Win: 1+ photo; Lose: NO photo, auto-prize to opponent) */}
      {reportTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="win-lose-report-title"
        >
          <form
            onSubmit={handleSubmitWinLoseReport}
            className="w-full max-w-lg rounded-2xl bg-[#0B1220] border border-blue-500/30 p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="win-lose-report-title" className="text-lg font-extrabold text-white">
                Win / Lose Report
              </h2>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                aria-label="Close report modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-400">
              {reportTarget.mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'} {reportTarget.teamLabel} ·{' '}
              <span className="text-white font-semibold">
                {reportTarget.creatorName} vs {reportTarget.opponentName}
              </span>
            </div>

            {/* Outcome Picker */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setReportOutcome('win')}
                className={`py-3 px-4 rounded-xl text-sm font-extrabold border transition-colors ${
                  reportOutcome === 'win'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400'
                    : 'bg-[#070B14] text-slate-400 border-blue-500/20'
                }`}
              >
                I WON (Victory)
              </button>
              <button
                type="button"
                onClick={() => setReportOutcome('loss')}
                className={`py-3 px-4 rounded-xl text-sm font-extrabold border transition-colors ${
                  reportOutcome === 'loss'
                    ? 'bg-blue-500/25 text-sky-200 border-blue-400'
                    : 'bg-[#070B14] text-slate-400 border-blue-500/20'
                }`}
              >
                I LOST (Defeat)
              </button>
            </div>

            {reportOutcome === 'win' ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 px-3.5 py-2 text-xs text-sky-200">
                  Upload <strong>at least 1 photo</strong> — <strong>Victory Screenshot OR Match History Screenshot</strong> (2nd photo optional). Admin reviews both players&apos; photos before awarding prize.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Photo 1: Victory Screenshot */}
                  <div className="rounded-xl bg-[#070B14] border border-blue-500/20 p-3 space-y-2 text-center relative">
                    {victoryPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setVictoryPhotoUrl('')}
                        aria-label="Remove victory photo"
                        className="absolute top-2 right-2 p-1 rounded-full bg-black/75 text-white hover:bg-[#2563EB]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <div className="text-xs font-extrabold text-white">
                      1. Victory Photo
                    </div>
                    <div className="text-[11px] text-slate-400">BOOYAH / VICTORY screen</div>
                    {victoryPhotoUrl ? (
                      <img
                        src={victoryPhotoUrl}
                        alt="Victory Screenshot Preview"
                        className="w-full h-28 object-cover rounded-lg border border-emerald-500/40"
                      />
                    ) : (
                      <div className="h-28 rounded-lg border border-dashed border-blue-500/30 flex items-center justify-center text-xs text-slate-500">
                        Not selected
                      </div>
                    )}
                    <label className="cursor-pointer w-full py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{victoryPhotoUrl ? 'Change Photo' : 'Upload Victory'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handlePickReportPhoto('victory', e)}
                      />
                    </label>
                  </div>

                  {/* Photo 2: Match History Screenshot */}
                  <div className="rounded-xl bg-[#070B14] border border-blue-500/20 p-3 space-y-2 text-center relative">
                    {historyPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setHistoryPhotoUrl('')}
                        aria-label="Remove match history photo"
                        className="absolute top-2 right-2 p-1 rounded-full bg-black/75 text-white hover:bg-[#2563EB]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <div className="text-xs font-extrabold text-white">
                      2. Match History Photo
                    </div>
                    <div className="text-[11px] text-slate-400">Free Fire History scoreboard</div>
                    {historyPhotoUrl ? (
                      <img
                        src={historyPhotoUrl}
                        alt="Match History Screenshot Preview"
                        className="w-full h-28 object-cover rounded-lg border border-emerald-500/40"
                      />
                    ) : (
                      <div className="h-28 rounded-lg border border-dashed border-blue-500/30 flex items-center justify-center text-xs text-slate-500">
                        Not selected
                      </div>
                    )}
                    <label className="cursor-pointer w-full py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{historyPhotoUrl ? 'Change Photo' : 'Upload History'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handlePickReportPhoto('history', e)}
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-blue-500/10 border border-blue-500/35 px-3.5 py-3 text-xs text-sky-200">
                <strong>No photo needed.</strong> Submitting Lose immediately ends the match and sends{' '}
                <strong className="text-white">{reportTarget.winningCoins} Pts</strong> automatically to your opponent!
              </div>
            )}

            <div>
              <label htmlFor="report-note" className="block text-xs font-medium text-slate-300 mb-1">
                Match Note (Optional — e.g. final score 7-4)
              </label>
              <input
                id="report-note"
                type="text"
                maxLength={200}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Final score 7-4, all fair play rules followed"
                className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReport}
              className="w-full py-3 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm disabled:opacity-50"
            >
              {submittingReport
                ? 'Submitting Report...'
                : reportOutcome === 'win'
                  ? 'Submit Win Report for Admin Review'
                  : `Confirm Lose (Prize → Opponent)`}
            </button>
          </form>
        </div>
      )}

      {/* Challenge Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-10 text-center space-y-2">
          <Trophy className="w-9 h-9 text-slate-500 mx-auto" />
          <p className="text-sm text-slate-400">
            {subTab === 'my_contest' && !user
              ? 'Sign in to view matches you created or joined.'
              : modeFilter === 'lonewolf'
                ? 'No Lone Wolf matches found here yet. Tap Create Lone Wolf to start!'
                : modeFilter === 'clash_squad'
                  ? 'No Clash Squad matches found here yet. Tap Create CS Match to start!'
                  : 'No matches in this view yet. Click Create Contest to start a custom room!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((ch) => {
            const isCreator = user?.id === ch.creatorId;
            const isCaptain = Boolean(user && (ch.creatorId === user.id || ch.opponentId === user.id));
            const isParticipant = isUserInChallenge(ch, user);
            const secret = roomSecrets[ch.id];
            const shareCode = shareCodes[ch.id];
            const shortCode = `${ch.mode === 'lonewolf' ? 'lw' : 'cs'}_${ch.id.slice(-5)}`;
            const creatorInitial = (ch.creatorName || 'P').slice(0, 1).toUpperCase();
            const oppInitial = (ch.opponentName || '?').slice(0, 1).toUpperCase();

            return (
              <div
                key={ch.id}
                className="rounded-2xl bg-[#0B1220] border border-blue-500/25 border-t-2 border-t-[#2563EB] p-5 space-y-4 shadow-lg"
              >
                {/* Header: Match Code (lw_xxxx / cs_xxxx) + Status Pill */}
                <div className="flex items-center justify-between gap-3 border-b border-blue-500/15 pb-3">
                  <div className="min-w-0">
                    <div className="text-base font-mono font-extrabold text-white truncate">
                      {shortCode}
                    </div>
                    <div className="text-[11px] text-slate-400">{formatDateTime(ch.createdAt)}</div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-lg text-[11px] font-extrabold capitalize border shrink-0 ${
                      ch.status === 'matched'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                        : ch.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : ch.status === 'cancelled'
                            ? 'bg-slate-900 text-slate-300 border-white/20'
                            : 'bg-blue-500/20 text-sky-200 border-blue-400/40'
                    }`}
                  >
                    {ch.status}
                  </span>
                </div>

                {/* Versus Avatar Row */}
                <div className="grid grid-cols-3 items-center gap-2 text-center">
                  <div className="flex flex-col items-center gap-1.5 min-w-0">
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] flex items-center justify-center text-white font-extrabold text-lg border-2 border-white/20">
                      {creatorInitial}
                    </div>
                    <div className="text-xs font-extrabold text-white truncate max-w-full">
                      {ch.creatorName}
                    </div>
                  </div>
                  <div className="text-sm font-black text-sky-300 tracking-widest">VS</div>
                  <div className="flex flex-col items-center gap-1.5 min-w-0">
                    <div className="w-12 h-12 rounded-full bg-[#070B14] flex items-center justify-center text-slate-300 font-extrabold text-lg border-2 border-blue-500/30">
                      {ch.opponentName ? oppInitial : 'TN'}
                    </div>
                    <div className="text-xs font-extrabold text-slate-300 truncate max-w-full">
                      {ch.opponentName || 'Waiting...'}
                    </div>
                  </div>
                </div>

                {/* Entry & Winning Prize Row */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="text-[11px] text-slate-400">Entry</div>
                    <div className="text-sm font-extrabold text-white tabular-nums">
                      {ch.entryCoins} Coins
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Winning Prize</div>
                    <div className="text-sm font-extrabold text-emerald-400 tabular-nums">
                      Winning {ch.winningCoins} Coins
                    </div>
                  </div>
                </div>

                {/* Mode Heading + Spec Grid */}
                <div className="space-y-2.5">
                  <div className="text-sm font-extrabold text-white">
                    {ch.mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2.5">
                      <div className="text-[11px] text-slate-400">Team</div>
                      <div className="font-bold text-white mt-0.5">{ch.teamLabel}</div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2.5">
                      <div className="text-[11px] text-slate-400">Throwable Limit</div>
                      <div className="font-bold text-white mt-0.5">{ch.throwableLimit}</div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2.5">
                      <div className="text-[11px] text-slate-400">Character Skill</div>
                      <div className="font-bold text-white mt-0.5">{ch.characterSkill}</div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2.5">
                      <div className="text-[11px] text-slate-400">Headshot Mode</div>
                      <div className="font-bold text-white mt-0.5">{ch.headshotMode}</div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2.5">
                      <div className="text-[11px] text-slate-400">Gun Attribute</div>
                      <div className="font-bold text-white mt-0.5">{ch.gunAttribute}</div>
                    </div>
                    <div className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2.5">
                      <div className="text-[11px] text-slate-400">Rounds</div>
                      <div className="font-bold text-white font-mono mt-0.5">{ch.rounds}</div>
                    </div>
                  </div>

                  {/* CS-Only Spec Chips */}
                  {ch.mode === 'clash_squad' &&
                    (ch.csCoins || ch.revival || ch.loadout || ch.compulsoryWeapon || ch.compulsoryArmour) && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-center text-[11px]">
                        {ch.csCoins && (
                          <div className="rounded-lg bg-[#070B14] border border-blue-500/25 px-2 py-1.5">
                            <div className="text-[10px] text-slate-400">Coins</div>
                            <div className="font-bold text-sky-300">{ch.csCoins}</div>
                          </div>
                        )}
                        {ch.revival && (
                          <div className="rounded-lg bg-[#070B14] border border-blue-500/25 px-2 py-1.5">
                            <div className="text-[10px] text-slate-400">Revival</div>
                            <div className="font-bold text-sky-300">{ch.revival}</div>
                          </div>
                        )}
                        {ch.loadout && (
                          <div className="rounded-lg bg-[#070B14] border border-blue-500/25 px-2 py-1.5">
                            <div className="text-[10px] text-slate-400">Loadout</div>
                            <div className="font-bold text-sky-300">{ch.loadout}</div>
                          </div>
                        )}
                        {ch.compulsoryWeapon && (
                          <div className="rounded-lg bg-[#070B14] border border-blue-500/25 px-2 py-1.5">
                            <div className="text-[10px] text-slate-400">Weapon</div>
                            <div className="font-bold text-white truncate">{ch.compulsoryWeapon}</div>
                          </div>
                        )}
                        {ch.compulsoryArmour && (
                          <div className="rounded-lg bg-[#070B14] border border-blue-500/25 px-2 py-1.5">
                            <div className="text-[10px] text-slate-400">Armour</div>
                            <div className="font-bold text-white truncate">{ch.compulsoryArmour}</div>
                          </div>
                        )}
                      </div>
                    )}
                </div>

                {/* Primary Open Challenge Action Button */}
                {ch.status === 'open' && !isCreator && (
                  <button
                    type="button"
                    disabled={busyId === ch.id}
                    onClick={() => {
                      if (!user) {
                        onOpenAuth();
                        return;
                      }
                      if (ch.teamLabel === '1v1') {
                        void handleAcceptConfirmed(ch);
                      } else {
                        setError('');
                        setAcceptTarget(ch);
                        setAcceptPartnerUidsInput('');
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-xs uppercase tracking-wider disabled:opacity-50"
                  >
                    {busyId === ch.id ? 'Joining...' : `Accept (${ch.entryCoins} Coins)`}
                  </button>
                )}

                {ch.status === 'open' && isCreator && (
                  <button
                    type="button"
                    disabled={busyId === ch.id}
                    onClick={() => handleCancel(ch)}
                    className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-xs uppercase tracking-wider disabled:opacity-50"
                  >
                    {busyId === ch.id ? 'Cancelling...' : 'Cancel'}
                  </button>
                )}

                {/* Room Credentials, 5-min Countdown, Creator Publish, Share Code & Win/Lose Report */}
                {isParticipant && ch.status === 'matched' && (() => {
                  const deadlineMs = ch.roomDeadlineAt ? Date.parse(ch.roomDeadlineAt) : NaN;
                  const remainingMs = Number.isFinite(deadlineMs) ? Math.max(0, deadlineMs - nowMs) : null;
                  const draft = roomDrafts[ch.id] || { roomId: '', roomPassword: '' };
                  const myOutcome = isCreator ? ch.creatorOutcome : ch.opponentOutcome;
                  const myVictory = isCreator ? ch.creatorVictoryPhoto : ch.opponentVictoryPhoto;
                  const myHistory = isCreator ? ch.creatorHistoryPhoto : ch.opponentHistoryPhoto;
                  const myNote = isCreator ? ch.creatorNote : ch.opponentNote;

                  return (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-emerald-300">
                        <span className="inline-flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5" />
                          Room ID &amp; Password
                        </span>
                        {ch.roomPublished ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 text-[10px]">
                            LIVE
                          </span>
                        ) : remainingMs !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono ${
                              remainingMs === 0
                                ? 'bg-blue-500/25 text-sky-200'
                                : 'bg-sky-500/20 text-sky-200'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {remainingMs === 0 ? 'EXPIRED' : formatCountdown(remainingMs)}
                          </span>
                        ) : (
                          <span>Waiting for Room ID</span>
                        )}
                      </div>

                      {ch.roomPublished && secret?.roomId ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="flex items-center justify-between bg-[#070B14] rounded-lg px-2.5 py-1.5 border border-blue-500/20">
                              <span className="font-mono font-bold text-white">ID: {secret.roomId}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(`${ch.id}_id`, secret.roomId)}
                                className="text-slate-300 hover:text-white"
                                aria-label="Copy Room ID"
                              >
                                {copiedId === `${ch.id}_id` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="flex items-center justify-between bg-[#070B14] rounded-lg px-2.5 py-1.5 border border-blue-500/20">
                              <span className="font-mono font-bold text-white">Pass: {secret.roomPassword}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(`${ch.id}_pw`, secret.roomPassword)}
                                className="text-slate-300 hover:text-white"
                                aria-label="Copy Room Password"
                              >
                                {copiedId === `${ch.id}_pw` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                          {isCaptain && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                disabled={busyId === ch.id}
                                onClick={() => handleShareRoom(ch)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#2563EB] text-sky-100 font-bold inline-flex items-center gap-1.5 border border-blue-400/25"
                              >
                                <Share2 className="w-3.5 h-3.5 text-sky-300" />
                                {copiedId === `share_${ch.id}`
                                  ? 'Copied Teammate Code!'
                                  : shareCode
                                    ? `Code: ${shareCode}`
                                    : 'Share Room to Teammate'}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : isCreator ? (
                        <div className="space-y-2">
                          <p className="text-[11px] text-sky-200">
                            Share Custom Room ID &amp; Password before the timer hits 00:00 — otherwise stakes auto-refund!
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={draft.roomId}
                              onChange={(e) =>
                                setRoomDrafts((p) => ({
                                  ...p,
                                  [ch.id]: { ...draft, roomId: e.target.value },
                                }))
                              }
                              placeholder="Custom Room ID"
                              className="rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-1.5 text-xs font-mono text-white"
                            />
                            <input
                              type="text"
                              value={draft.roomPassword}
                              onChange={(e) =>
                                setRoomDrafts((p) => ({
                                  ...p,
                                  [ch.id]: { ...draft, roomPassword: e.target.value },
                                }))
                              }
                              placeholder="Room Password"
                              className="rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-1.5 text-xs font-mono text-white"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busyId === ch.id || remainingMs === 0}
                            onClick={() => handlePublishRoomByCreator(ch)}
                            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold disabled:opacity-50"
                          >
                            {busyId === ch.id ? 'Publishing...' : 'Publish Room ID & Password'}
                          </button>
                        </div>
                      ) : isCaptain ? (
                        <p className="text-xs text-emerald-200/80">
                          Waiting for creator ({ch.creatorName}) to share Room ID &amp; Password. If not posted before deadline, your entry auto-refunds.
                        </p>
                      ) : (
                        <p className="text-xs text-sky-200 inline-flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5" />
                          Ask your team captain for the 8-char Teammate Code and enter it in My Match.
                        </p>
                      )}

                      {/* Both Players' Submitted Report Status */}
                      {(ch.creatorOutcome || ch.opponentOutcome) && (
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-500/20 text-[11px]">
                          <div className="rounded-lg bg-[#070B14] px-2.5 py-1.5 border border-blue-500/20">
                            <div className="text-slate-400 truncate">{ch.creatorName}</div>
                            <div className="font-bold text-white uppercase">
                              {ch.creatorOutcome ? `${ch.creatorOutcome}` : 'Pending'}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[#070B14] px-2.5 py-1.5 border border-blue-500/20">
                            <div className="text-slate-400 truncate">{ch.opponentName || 'Opponent'}</div>
                            <div className="font-bold text-white uppercase">
                              {ch.opponentOutcome ? `${ch.opponentOutcome}` : 'Pending'}
                            </div>
                          </div>
                        </div>
                      )}

                      {isCaptain && (
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-500/20">
                          <span className="text-xs text-slate-200">
                            {myOutcome
                              ? `You reported ${myOutcome.toUpperCase()}`
                              : 'After match: submit Win/Lose report'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setReportTarget(ch);
                              setReportOutcome(myOutcome || 'win');
                              setVictoryPhotoUrl(myVictory || '');
                              setHistoryPhotoUrl(myHistory || '');
                              setReportNote(myNote || '');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{myOutcome ? 'Update Report' : 'Report Win / Lose'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Cancelled / Auto-Expired Refund Status & Manual Claim Fallback */}
                {ch.status === 'cancelled' && ch.refundStatus === 'auto_expired' && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-amber-200 font-semibold">
                      Auto-cancelled: Room ID not posted in {roomTimeoutMins} mins.
                    </span>
                    {isCaptain && user && (
                      ch.autoRefundClaimedBy?.includes(user.id) ? (
                        <span className="text-emerald-300 font-bold">
                          Refunded to Deposit Balance (+{ch.entryCoins} Pts)
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === ch.id}
                          onClick={() => handleManualClaimAutoRefund(ch)}
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px]"
                        >
                          {busyId === ch.id ? 'Claiming...' : `Claim Auto-Refund (${ch.entryCoins} Pts)`}
                        </button>
                      )
                    )}
                  </div>
                )}

                {ch.status === 'completed' && ch.winnerId && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs font-bold text-emerald-300 space-y-2">
                    <div className="flex items-center justify-between">
                      <span>
                        Winner:{' '}
                        {ch.winnerId === ch.creatorId
                          ? ch.creatorName
                          : ch.opponentName || 'Confirmed Player'}
                        {ch.payoutStatus === 'auto_loser_conceded' ? ' (Opponent conceded)' : ''}
                      </span>
                      <span className="font-mono">+{ch.winningCoins} Pts</span>
                    </div>
                    {ch.payoutStatus === 'auto_loser_conceded' && user && ch.winnerId === user.id && (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-emerald-500/20">
                        {ch.payoutClaimed ? (
                          <span className="text-[11px] text-emerald-200">
                            Credited to Winning Balance
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === ch.id}
                            onClick={() => handleManualClaimConcededWin(ch)}
                            className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[11px]"
                          >
                            {busyId === ch.id ? 'Claiming...' : `Claim Win Prize (${ch.winningCoins} Pts)`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
