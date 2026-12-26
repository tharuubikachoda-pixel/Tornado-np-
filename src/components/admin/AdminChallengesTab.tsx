import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Eye,
  KeyRound,
  RotateCcw,
  Search,
  Settings,
  Trophy,
  X,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../../lib/api';
import {
  adminRefundChallenge,
  adminSettleChallengeWinner,
  adminUpdateChallengeRoom,
} from '../../lib/firestoreService';
import type { Challenge, User } from '../../shared/types';

interface AdminChallengesTabProps {
  currency: string;
  challenges: Challenge[];
  users: User[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type ShowFilter = 'pending' | 'all' | 'open' | 'matched' | 'completed' | 'cancelled';

const SHOW_FILTER_LABELS: Record<ShowFilter, string> = {
  pending: 'Pending',
  all: 'All',
  open: 'Open',
  matched: 'Accepted',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function getGameLabel(mode: Challenge['mode']) {
  return mode === 'clash_squad' ? 'ClashSquad' : 'LoneWolf';
}

function getStatusLabel(status: Challenge['status']) {
  if (status === 'matched') return 'accepted';
  return status;
}

function getStatusClasses(status: Challenge['status']) {
  switch (status) {
    case 'matched':
      return 'bg-amber-500/20 text-amber-300 border border-amber-500/40';
    case 'open':
      return 'bg-sky-500/20 text-sky-300 border border-sky-500/40';
    case 'completed':
      return 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
    case 'cancelled':
      return 'bg-red-500/20 text-red-300 border border-red-500/40';
  }
}

function shortChallengeNumber(id: string, fallbackIndex: number) {
  const digits = id.replace(/\D/g, '');
  if (digits.length >= 2 && digits.length <= 6) return digits;
  if (digits.length > 6) return digits.slice(-4);
  return String(fallbackIndex);
}

export function AdminChallengesTab({
  currency,
  challenges,
  users,
  onNotice,
  onError,
}: AdminChallengesTabProps) {
  const [draftShowFilter, setDraftShowFilter] = useState<ShowFilter>('pending');
  const [showFilter, setShowFilter] = useState<ShowFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState(10);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [roomInputs, setRoomInputs] = useState<Record<string, { id: string; pass: string }>>({});
  const [proofPreview, setProofPreview] = useState<{ title: string; url: string } | null>(null);

  const [declareModalOpen, setDeclareModalOpen] = useState(false);
  const [declareWinnerId, setDeclareWinnerId] = useState<string>('');
  const [declareError, setDeclareError] = useState('');
  const [declareBusy, setDeclareBusy] = useState(false);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const selectedChallenge = useMemo(
    () => (selectedId ? challenges.find((c) => c.id === selectedId) || null : null),
    [challenges, selectedId]
  );

  const filteredChallenges = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return challenges.filter((ch) => {
      if (showFilter === 'pending') {
        const isPending =
          ch.status === 'open' ||
          ch.status === 'matched' ||
          (ch.status === 'completed' &&
            ch.payoutStatus === 'auto_loser_conceded' &&
            !ch.payoutClaimed);
        if (!isPending) return false;
      } else if (showFilter !== 'all' && ch.status !== showFilter) {
        return false;
      }

      if (!q) return true;
      return (
        ch.id.toLowerCase().includes(q) ||
        getGameLabel(ch.mode).toLowerCase().includes(q) ||
        ch.creatorName.toLowerCase().includes(q) ||
        ch.creatorUid.toLowerCase().includes(q) ||
        (ch.opponentName || '').toLowerCase().includes(q) ||
        (ch.opponentUid || '').toLowerCase().includes(q)
      );
    });
  }, [challenges, showFilter, searchQuery]);

  const visibleRows = filteredChallenges.slice(0, pageSize);

  const handleApplyFilters = () => {
    setShowFilter(draftShowFilter);
  };

  const handleResetFilters = () => {
    setDraftShowFilter('all');
    setShowFilter('all');
    setSearchQuery('');
  };

  const handlePublishRoom = async (ch: Challenge) => {
    const inp = roomInputs[ch.id];
    if (!inp?.id?.trim() || !inp?.pass?.trim()) {
      onError('Enter both Room ID and Room Password.');
      return;
    }
    try {
      await adminUpdateChallengeRoom({
        challenge: ch,
        roomId: inp.id,
        roomPassword: inp.pass,
        roomPublished: true,
      });
      onNotice(`Published Room ID for challenge ${ch.id}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to publish challenge room.');
    }
  };

  const openDeclareModal = () => {
    setDeclareWinnerId('');
    setDeclareError('');
    setDeclareModalOpen(true);
  };

  const handleSubmitDeclareWinner = async () => {
    if (!selectedChallenge) return;
    if (!declareWinnerId) {
      setDeclareError('Please choose one of these options.');
      return;
    }
    setDeclareBusy(true);
    setDeclareError('');
    try {
      await adminSettleChallengeWinner({
        challenge: selectedChallenge,
        winnerId: declareWinnerId,
        users,
        currency,
      });
      setDeclareModalOpen(false);
      setDeclareWinnerId('');
      onNotice('Winner paid.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to settle challenge.');
    } finally {
      setDeclareBusy(false);
    }
  };

  const openCancelModal = () => {
    setCancelReason('');
    setCancelModalOpen(true);
  };

  const handleSubmitCancelRefund = async () => {
    if (!selectedChallenge) return;
    setCancelBusy(true);
    try {
      await adminRefundChallenge({
        challenge: selectedChallenge,
        users,
        currency,
        reason: cancelReason,
      });
      setCancelModalOpen(false);
      setCancelReason('');
      onNotice(`Cancelled & refunded challenge #${shortChallengeNumber(selectedChallenge.id, 1)}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to refund challenge.');
    } finally {
      setCancelBusy(false);
    }
  };

  // ==========================================
  // MANAGE DETAIL VIEW (matches Video 1)
  // ==========================================
  if (selectedChallenge) {
    const ch = selectedChallenge;
    const chIdx = Math.max(1, challenges.findIndex((c) => c.id === ch.id) + 1);
    const chShort = shortChallengeNumber(ch.id, chIdx);
    const commission = Math.max(0, Math.round((ch.entryCoins * 2 - ch.winningCoins) * 100) / 100);
    const inp = roomInputs[ch.id] || { id: '', pass: '' };

    const winnerName =
      ch.winnerId === ch.creatorId
        ? ch.creatorName
        : ch.winnerId === ch.opponentId
          ? ch.opponentName || 'Opponent'
          : null;

    const canAdminDecide =
      ch.status === 'open' ||
      ch.status === 'matched' ||
      (ch.status === 'completed' &&
        ch.payoutStatus === 'auto_loser_conceded' &&
        !ch.payoutClaimed);

    const canRefundUnclaimed =
      ch.status === 'cancelled' &&
      ch.refundStatus === 'auto_expired' &&
      (ch.autoRefundClaimedBy || []).length < (ch.opponentId ? 2 : 1);

    const deadlineExpired =
      ch.status === 'matched' &&
      !ch.roomPublished &&
      Boolean(ch.roomDeadlineAt && Date.now() >= new Date(ch.roomDeadlineAt).getTime());

    const creatorVictory =
      ch.creatorVictoryPhoto || (ch.resultReporterId === ch.creatorId ? ch.resultProofUrl : null);
    const creatorHistory =
      ch.creatorHistoryPhoto ||
      (ch.resultReporterId === ch.creatorId ? ch.resultHistoryProofUrl : null);
    const creatorOutcome =
      ch.creatorOutcome ||
      (ch.resultReporterId === ch.creatorId ? ch.resultReporterOutcome : null);
    const creatorNote =
      ch.creatorNote || (ch.resultReporterId === ch.creatorId ? ch.resultNote : null);
    const creatorReportedAt =
      ch.creatorReportedAt || (ch.resultReporterId === ch.creatorId ? ch.resultReportedAt : null);

    const opponentVictory =
      ch.opponentVictoryPhoto ||
      (ch.opponentId && ch.resultReporterId === ch.opponentId ? ch.resultProofUrl : null);
    const opponentHistory =
      ch.opponentHistoryPhoto ||
      (ch.opponentId && ch.resultReporterId === ch.opponentId ? ch.resultHistoryProofUrl : null);
    const opponentOutcome =
      ch.opponentOutcome ||
      (ch.opponentId && ch.resultReporterId === ch.opponentId ? ch.resultReporterOutcome : null);
    const opponentNote =
      ch.opponentNote ||
      (ch.opponentId && ch.resultReporterId === ch.opponentId ? ch.resultNote : null);
    const opponentReportedAt =
      ch.opponentReportedAt ||
      (ch.opponentId && ch.resultReporterId === ch.opponentId ? ch.resultReportedAt : null);

    const renderPlayerCard = (params: {
      heading: string;
      name: string;
      outcome?: 'win' | 'loss' | null;
      victoryPhoto?: string | null;
      historyPhoto?: string | null;
      note?: string | null;
      reportedAt?: string | null;
    }) => {
      const { heading, name, outcome, victoryPhoto, historyPhoto, note, reportedAt } = params;
      return (
        <div className="rounded-xl bg-[#0E131D] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 text-sm font-bold text-white">
            {heading}
          </div>
          <div className="p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-zinc-400">Result</span>
              {outcome ? (
                <span
                  className={`font-bold ${
                    outcome === 'win' ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {outcome === 'win' ? 'Won' : 'Lost'}
                </span>
              ) : (
                <span className="font-bold text-white">Not sent yet</span>
              )}
            </div>

            {(victoryPhoto || historyPhoto) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {victoryPhoto && (
                  <button
                    type="button"
                    onClick={() =>
                      setProofPreview({
                        title: `${name} — Victory Photo`,
                        url: victoryPhoto,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Victory Photo
                  </button>
                )}
                {historyPhoto && (
                  <button
                    type="button"
                    onClick={() =>
                      setProofPreview({
                        title: `${name} — Match History Photo`,
                        url: historyPhoto,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Match History Photo
                  </button>
                )}
              </div>
            )}

            {outcome === 'loss' && !victoryPhoto && !historyPhoto && (
              <div className="text-xs text-zinc-400 italic">No photo required for Lose report.</div>
            )}

            {note && (
              <div className="text-xs text-zinc-300 bg-white/[0.04] rounded-lg px-3 py-2">
                <span className="text-zinc-500 mr-1">Note:</span>
                {note}
              </div>
            )}

            {reportedAt && (
              <div className="text-[11px] text-zinc-500">{formatDateTime(reportedAt)}</div>
            )}
          </div>
        </div>
      );
    };

    const matchRows: Array<{ label: string; value: string; accent?: string }> = [
      { label: 'Game', value: getGameLabel(ch.mode) },
      {
        label: 'Status',
        value:
          ch.status === 'matched'
            ? 'Accepted'
            : ch.status.charAt(0).toUpperCase() + ch.status.slice(1),
      },
      { label: 'Entry (each player)', value: formatMoney(ch.entryCoins, currency) },
      { label: 'Winner gets', value: formatMoney(ch.winningCoins, currency) },
      { label: 'Commission', value: formatMoney(commission, currency) },
      { label: 'Created', value: formatDateTime(ch.createdAt) },
      ...(ch.matchedAt ? [{ label: 'Accepted', value: formatDateTime(ch.matchedAt) }] : []),
      ...(winnerName
        ? [{ label: 'Winner', value: winnerName, accent: 'text-emerald-400' }]
        : []),
      ...(ch.status === 'completed' || ch.status === 'cancelled'
        ? [
            {
              label: 'Finished',
              value: formatDateTime(
                ch.creatorReportedAt || ch.opponentReportedAt || ch.resultReportedAt || ch.createdAt
              ),
            },
          ]
        : []),
    ];

    const settingRows: Array<{ label: string; value: string }> = [
      { label: 'Team Size', value: ch.teamLabel },
      { label: 'Throwable Limit', value: ch.throwableLimit },
      { label: 'Headshot Mode', value: ch.headshotMode },
      { label: 'Gun Attribute', value: ch.gunAttribute },
      { label: 'Character Skill', value: ch.characterSkill },
      { label: 'Rounds', value: String(ch.rounds) },
      ...(ch.mode === 'clash_squad' && ch.csCoins
        ? [{ label: 'Room Coins', value: ch.csCoins }]
        : []),
      ...(ch.mode === 'clash_squad' && ch.revival
        ? [{ label: 'Revival', value: ch.revival }]
        : []),
      ...(ch.mode === 'clash_squad' && ch.loadout
        ? [{ label: 'Loadout', value: ch.loadout }]
        : []),
      ...(ch.mode === 'clash_squad' && ch.compulsoryWeapon
        ? [{ label: 'Compulsory Weapon', value: ch.compulsoryWeapon }]
        : []),
      ...(ch.mode === 'clash_squad' && ch.compulsoryArmour
        ? [{ label: 'Compulsory Armour', value: ch.compulsoryArmour }]
        : []),
    ];

    return (
      <div className="space-y-4">
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Challenges
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-2xl font-extrabold text-white tracking-tight">
                Challenge #{chShort}
              </h2>
              <div className="text-[11px] font-mono text-zinc-500">{ch.id}</div>
            </div>
            <span className={`px-2.5 py-1 rounded text-xs font-bold ${getStatusClasses(ch.status)}`}>
              {getStatusLabel(ch.status)}
            </span>
          </div>

          {(canAdminDecide || canRefundUnclaimed) && (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {canAdminDecide && (
                <button
                  type="button"
                  onClick={openDeclareModal}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Trophy className="w-4 h-4" />
                  Declare winner
                </button>
              )}
              {(canAdminDecide || canRefundUnclaimed) && (
                <button
                  type="button"
                  onClick={openCancelModal}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  Cancel &amp; refund
                </button>
              )}
            </div>
          )}
        </div>

        {/* Match Summary Card */}
        <div className="rounded-xl bg-[#0E131D] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 text-sm font-bold text-white">
            Match
          </div>
          <div className="divide-y divide-white/5 px-4">
            {matchRows.map((row) => (
              <div key={row.label} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                <span className="text-zinc-400">{row.label}</span>
                <span className={`font-bold text-right tabular-nums ${row.accent || 'text-white'}`}>
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Match Settings Card */}
        <div className="rounded-xl bg-[#0E131D] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 text-sm font-bold text-white">
            Match settings
          </div>
          <div className="divide-y divide-white/5 px-4">
            {settingRows.map((row) => (
              <div key={row.label} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                <span className="text-zinc-400">{row.label}</span>
                <span className="font-bold text-white text-right">{row.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Room Details Card */}
        <div className="rounded-xl bg-[#0E131D] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 text-sm font-bold text-white flex items-center justify-between gap-2">
            <span>Room details</span>
            {ch.roomDeadlineAt && ch.status === 'matched' && !ch.roomPublished && (
              <span
                className={`text-[11px] font-mono inline-flex items-center gap-1 ${
                  deadlineExpired ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                <Clock className="w-3 h-3" />
                {deadlineExpired ? 'Deadline expired' : `Due ${formatDateTime(ch.roomDeadlineAt)}`}
              </span>
            )}
          </div>
          <div className="p-4 space-y-3">
            <p className="text-sm text-zinc-400">
              {ch.roomPublished
                ? 'Room ID & Password have been published to both players.'
                : 'The creator has not shared the room yet.'}
            </p>
            {ch.status === 'matched' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Room ID"
                  value={inp.id}
                  onChange={(e) =>
                    setRoomInputs((p) => ({ ...p, [ch.id]: { ...inp, id: e.target.value } }))
                  }
                  className="w-36 rounded-lg bg-[#070B14] border border-white/15 px-3 py-2 text-xs font-mono text-white"
                />
                <input
                  type="text"
                  placeholder="Password"
                  value={inp.pass}
                  onChange={(e) =>
                    setRoomInputs((p) => ({ ...p, [ch.id]: { ...inp, pass: e.target.value } }))
                  }
                  className="w-32 rounded-lg bg-[#070B14] border border-white/15 px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() => handlePublishRoom(ch)}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {ch.roomPublished ? 'Update Room' : 'Publish Room'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Player Result Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {renderPlayerCard({
            heading: `Creator: ${ch.creatorName} (in game: ${ch.creatorUid})`,
            name: ch.creatorName,
            outcome: creatorOutcome,
            victoryPhoto: creatorVictory,
            historyPhoto: creatorHistory,
            note: creatorNote,
            reportedAt: creatorReportedAt,
          })}
          {ch.opponentId ? (
            renderPlayerCard({
              heading: `Joined: ${ch.opponentName || 'Opponent'} (in game: ${ch.opponentUid || '-'})`,
              name: ch.opponentName || 'Opponent',
              outcome: opponentOutcome,
              victoryPhoto: opponentVictory,
              historyPhoto: opponentHistory,
              note: opponentNote,
              reportedAt: opponentReportedAt,
            })
          ) : (
            <div className="rounded-xl bg-[#0E131D] border border-dashed border-white/10 p-4 text-sm text-zinc-500 flex items-center justify-center">
              Waiting for opponent to join.
            </div>
          )}
        </div>

        {/* Declare Winner Modal */}
        {declareModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-md w-full rounded-2xl bg-[#0E131D] border border-white/15 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-extrabold text-white">Declare winner</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    The winner gets {formatMoney(ch.winningCoins, currency)} in the winning balance.
                    This cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeclareModalOpen(false)}
                  aria-label="Close"
                  className="p-1 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-white">
                  Winner<span className="text-red-400">*</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeclareWinnerId(ch.creatorId);
                      setDeclareError('');
                    }}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition ${
                      declareWinnerId === ch.creatorId
                        ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                        : 'bg-[#070B14] border-white/15 text-zinc-200 hover:border-white/30'
                    }`}
                  >
                    {ch.creatorName} (creator)
                  </button>
                  {ch.opponentId && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeclareWinnerId(ch.opponentId!);
                        setDeclareError('');
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition ${
                        declareWinnerId === ch.opponentId
                          ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                          : 'bg-[#070B14] border-white/15 text-zinc-200 hover:border-white/30'
                      }`}
                    >
                      {ch.opponentName || 'Opponent'} (joined)
                    </button>
                  )}
                </div>
                {declareError && (
                  <div className="text-xs font-semibold text-amber-400">{declareError}</div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={declareBusy}
                  onClick={handleSubmitDeclareWinner}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold"
                >
                  {declareBusy ? 'Paying…' : 'Submit'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeclareModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#070B14] hover:bg-white/10 border border-white/15 text-white text-sm font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Cancel & Refund Modal */}
        {cancelModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-md w-full rounded-2xl bg-[#0E131D] border border-white/15 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-extrabold text-white">Cancel &amp; refund</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Both players get their entry back in the deposit balance.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  aria-label="Close"
                  className="p-1 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-white" htmlFor="cancel-reason-input">
                  Reason (players see this)
                </label>
                <input
                  id="cancel-reason-input"
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Room ID not shared on time"
                  className="w-full rounded-lg bg-[#070B14] border border-white/15 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={cancelBusy}
                  onClick={handleSubmitCancelRefund}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-bold"
                >
                  {cancelBusy ? 'Refunding…' : 'Submit'}
                </button>
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#070B14] hover:bg-white/10 border border-white/15 text-white text-sm font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Photo Preview Modal */}
        {proofPreview && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-lg w-full rounded-2xl bg-[#0E131D] border border-white/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">{proofPreview.title}</h3>
                <button
                  type="button"
                  onClick={() => setProofPreview(null)}
                  aria-label="Close photo preview"
                  className="p-1 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <img src={proofPreview.url} alt={proofPreview.title} className="w-full rounded-xl" />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // TABLE & FILTERS VIEW (matches Video 1)
  // ==========================================
  return (
    <div className="space-y-4">
      {/* Filters Card */}
      <div className="rounded-xl bg-[#0E131D] border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Filters</h3>
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="challenge-show-filter" className="text-xs font-semibold text-zinc-300">
            Show
          </label>
          <select
            id="challenge-show-filter"
            value={draftShowFilter}
            onChange={(e) => setDraftShowFilter(e.target.value as ShowFilter)}
            className="w-full rounded-lg bg-[#070B14] border border-white/15 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="pending">Pending</option>
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="matched">Accepted</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleApplyFilters}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
        >
          Apply filters
        </button>

        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search player, UID, game, or ID"
              className="w-full rounded-lg bg-[#070B14] border border-white/15 pl-9 pr-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          {showFilter !== 'all' && (
            <button
              type="button"
              onClick={() => {
                setShowFilter('all');
                setDraftShowFilter('all');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5"
            >
              Show: {SHOW_FILTER_LABELS[showFilter]}
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Data Table */}
      <div className="rounded-xl bg-[#0E131D] border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-zinc-400 bg-[#0A0F18]">
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">Created</th>
                <th className="py-3 px-3">Game</th>
                <th className="py-3 px-3">Creator</th>
                <th className="py-3 px-3">Opponent</th>
                <th className="py-3 px-3">Each pays</th>
                <th className="py-3 px-3">Winner gets</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Winner</th>
                <th className="py-3 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-zinc-400">
                    No challenges match this filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map((ch, idx) => {
                  const winnerName =
                    ch.winnerId === ch.creatorId
                      ? ch.creatorName
                      : ch.winnerId === ch.opponentId
                        ? ch.opponentName || 'Opponent'
                        : '—';
                  return (
                    <tr key={ch.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-3 font-mono text-zinc-300">
                        {shortChallengeNumber(ch.id, idx + 1)}
                      </td>
                      <td className="py-3 px-3 text-zinc-300 whitespace-nowrap">
                        {formatDateTime(ch.createdAt)}
                      </td>
                      <td className="py-3 px-3 font-semibold text-white whitespace-nowrap">
                        {getGameLabel(ch.mode)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-white">{ch.creatorName}</div>
                        <div className="text-[11px] text-zinc-500">In-game: {ch.creatorUid}</div>
                      </td>
                      <td className="py-3 px-3">
                        {ch.opponentId ? (
                          <>
                            <div className="font-semibold text-white">
                              {ch.opponentName || 'Opponent'}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              In-game: {ch.opponentUid || '-'}
                            </div>
                          </>
                        ) : (
                          <span className="text-zinc-500">Waiting…</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-semibold text-white tabular-nums whitespace-nowrap">
                        {formatMoney(ch.entryCoins, currency)}
                      </td>
                      <td className="py-3 px-3 font-semibold text-white tabular-nums whitespace-nowrap">
                        {formatMoney(ch.winningCoins, currency)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold lowercase whitespace-nowrap ${getStatusClasses(
                            ch.status
                          )}`}
                        >
                          {getStatusLabel(ch.status)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-emerald-300 font-semibold whitespace-nowrap">
                        {winnerName}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedId(ch.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination Row */}
        <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between gap-2 text-xs text-zinc-400">
          <span>
            Showing {visibleRows.length} of {filteredChallenges.length}
          </span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="rounded-lg bg-[#070B14] border border-white/15 px-2.5 py-1 text-xs text-white"
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </div>
      </div>
    </div>
  );
}
