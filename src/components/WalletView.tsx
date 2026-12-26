import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Gem,
  QrCode,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import {
  createSupportTicket,
  submitDepositRequest,
  submitWithdrawalRequest,
} from '../lib/firestoreService';
import { compressImageFileToDataUrl } from '../lib/imageUtils';
import { ESEWA_QR_IMAGE } from '../lib/seedData';
import { getTotalUserBalance } from '../shared/rules';
import type {
  AppSettings,
  DepositRequest,
  Transaction,
  User,
  WithdrawalRequest,
} from '../shared/types';

interface WalletViewProps {
  initialTab?: 'history' | 'add' | 'withdraw' | 'refund';
  user: User | null;
  settings: AppSettings;
  transactions: Transaction[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  onRefresh: () => Promise<void>;
  onOpenAuth: () => void;
  onNavigate?: (tab: string) => void;
}

export function WalletView({
  initialTab = 'history',
  user,
  settings,
  transactions,
  deposits,
  withdrawals,
  onRefresh,
  onOpenAuth,
  onNavigate,
}: WalletViewProps) {
  const [tab, setTab] = useState<'history' | 'add' | 'withdraw' | 'refund'>(initialTab);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'loaded' | 'spent' | 'earnings' | 'payouts' | 'deposits'>('all');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);

  // Add Balance state
  const [depAmount, setDepAmount] = useState('100');
  const [depMethod, setDepMethod] = useState('eSewa');
  const [utrNumber, setUtrNumber] = useState('');
  const [depProofUrl, setDepProofUrl] = useState('');

  // Withdraw to QR state (matching video 00:08-00:13)
  const [wdMobile, setWdMobile] = useState(user?.phone || '');
  const [wdAmount, setWdAmount] = useState('100');
  const [wdMethod, setWdMethod] = useState('eSewa');
  const [qrImageUrl, setQrImageUrl] = useState('');

  // Refund request state
  const [refSubject, setRefSubject] = useState('');
  const [refTxId, setRefTxId] = useState('');
  const [refAmount, setRefAmount] = useState('');
  const [refReason, setRefReason] = useState('');

  const cur = settings.currencySymbol;
  const officialQr = settings.depositQrUrl || ESEWA_QR_IMAGE;

  if (!user) {
    return (
      <div className="rounded-2xl bg-[#15121A] border border-white/10 p-10 text-center space-y-4">
        <Wallet className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="text-xl font-extrabold text-white">Sign In to Manage Your Wallet</h2>
        <p className="text-sm text-zinc-400 max-w-md mx-auto">
          Add balance via eSewa QR, Khalti, IME Pay, or FonePay and withdraw winnings directly to your QR code.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm"
        >
          Sign In / Register UID
        </button>
      </div>
    );
  }

  const totalBalance = getTotalUserBalance(user);

  const handleDeposit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await submitDepositRequest({
        user,
        amount: Number(depAmount),
        method: depMethod,
        utrNumber,
        proofImageUrl: depProofUrl || undefined,
        settings,
      });
      setUtrNumber('');
      setDepProofUrl('');
      setNotice('Deposit submitted! Pending admin verification against your payment screenshot/reference.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deposit submission failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDepositProofChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFileToDataUrl(file, 360, 0.7);
      setDepProofUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process payment proof image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleQrFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFileToDataUrl(file, 260, 0.72);
      setQrImageUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load QR image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleWithdraw = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await submitWithdrawalRequest({
        user,
        amount: Number(wdAmount),
        method: wdMethod,
        accountDetails: wdMobile.trim(),
        qrImageUrl: qrImageUrl || undefined,
        settings,
      });
      setQrImageUrl('');
      setNotice('Withdrawal request submitted! Amount is held from Win Money until payout completes.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal submission failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRefundRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await createSupportTicket({
        user,
        category: 'Refund Request',
        subject: refSubject.trim() || `Refund Request (${refTxId || 'Wallet'})`,
        message: `Transaction / Ref ID: ${refTxId || 'N/A'}\nRequested Amount: ${cur}${refAmount || '0'}\nReason: ${refReason}`,
      });
      setRefSubject('');
      setRefTxId('');
      setRefAmount('');
      setRefReason('');
      setNotice('Refund request submitted! Admin will review it in Payment Management.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit refund request.');
    } finally {
      setLoading(false);
    }
  };

  const totalLoaded = transactions
    .filter(
      (tx) =>
        (tx.type === 'deposit' || tx.type === 'promo_bonus' || tx.type === 'referral_bonus' || tx.type === 'admin_adjustment') &&
        tx.direction === 'credit' &&
        (tx.status === 'approved' || tx.status === 'completed')
    )
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalSpent = transactions
    .filter((tx) => tx.direction === 'debit' && tx.type !== 'withdrawal' && tx.status !== 'rejected' && tx.status !== 'refunded')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalWon = transactions
    .filter((tx) => tx.type === 'prize_won' && tx.direction === 'credit')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const visibleTransactions = transactions.filter((tx) => {
    if (historyFilter === 'loaded') {
      return tx.direction === 'credit' && ['deposit', 'promo_bonus', 'referral_bonus', 'admin_adjustment'].includes(tx.type);
    }
    if (historyFilter === 'spent') {
      return tx.direction === 'debit' && tx.type !== 'withdrawal';
    }
    if (historyFilter === 'earnings') return tx.direction === 'credit' && tx.type === 'prize_won';
    if (historyFilter === 'payouts') return tx.type === 'withdrawal';
    if (historyFilter === 'deposits') return tx.type === 'deposit';
    return true;
  });

  const statusTextClass = (s: string) =>
    s === 'approved' || s === 'completed'
      ? 'text-emerald-400'
      : s === 'pending'
        ? 'text-amber-400'
        : s === 'refunded'
          ? 'text-sky-400'
          : 'text-rose-400';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">My Wallet &amp; Game Points</h1>
          <p className="text-sm text-slate-400">
            Load Game Points via eSewa &amp; Khalti QR, withdraw winnings, and track every transaction.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-[#15121A] border border-white/10 px-3.5 py-2 self-start">
          <span className="text-xs text-zinc-400">Invite Code:</span>
          <span className="text-sm font-mono font-bold text-amber-400">{user.referralCode}</span>
          <button
            type="button"
            aria-label="Copy referral code"
            onClick={() => {
              navigator.clipboard?.writeText(user.referralCode);
              setCopiedRef(true);
              setTimeout(() => setCopiedRef(false), 1500);
            }}
            className="p-1 text-zinc-300 hover:text-white"
          >
            {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* TOTAL BALANCE Card (Video 00:06-00:07 layout) */}
      <section className="rounded-2xl bg-gradient-to-br from-[#1C1422] via-[#15121A] to-[#23121B] border border-rose-500/30 p-5 sm:p-6 space-y-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
              TOTAL GAME POINTS (1 PT = {cur}1)
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums mt-1">
              {formatMoney(totalBalance, cur)}{' '}
              <span className="text-base font-bold text-amber-400">({totalBalance} pts)</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:w-auto w-full">
            <button
              type="button"
              onClick={() => {
                setTab('add');
                setError('');
                setNotice('');
              }}
              className="px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm uppercase tracking-wider transition-colors bg-[#2563EB] hover:bg-[#3B82F6] text-white whitespace-nowrap"
            >
              Load Pts
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('store')}
              className="px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm uppercase tracking-wider border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 inline-flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Gem className="w-3.5 h-3.5" />
              Topup
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('withdraw');
                setError('');
                setNotice('');
              }}
              className={`px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm uppercase tracking-wider border transition-colors whitespace-nowrap ${
                tab === 'withdraw'
                  ? 'bg-white text-[#0B090F] border-white'
                  : 'bg-[#1F1A26] hover:bg-[#2A2333] text-white border-white/15'
              }`}
            >
              Withdraw
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-white/10">
          <div className="rounded-xl bg-[#0B090F]/80 border border-white/10 px-3.5 py-2.5">
            <div className="text-[11px] text-zinc-400">Win Points</div>
            <div className="text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">
              {formatMoney(user.winningBalance, cur)}
            </div>
            <div className="text-[10px] text-zinc-500">Min {formatMoney(settings.minWithdrawal, cur)}</div>
          </div>
          <div className="rounded-xl bg-[#0B090F]/80 border border-white/10 px-3.5 py-2.5">
            <div className="text-[11px] text-zinc-400">Join Points</div>
            <div className="text-lg font-extrabold text-zinc-100 tabular-nums mt-0.5">
              {formatMoney(user.depositBalance, cur)}
            </div>
            <div className="text-[10px] text-zinc-500">Matches &amp; Topup</div>
          </div>
          <div className="rounded-xl bg-[#0B090F]/80 border border-white/10 px-3.5 py-2.5">
            <div className="text-[11px] text-zinc-400">Total Loaded</div>
            <div className="text-lg font-extrabold text-sky-400 tabular-nums mt-0.5">
              +{formatMoney(totalLoaded, cur)}
            </div>
            <div className="text-[10px] text-zinc-500">Approved points in</div>
          </div>
          <div className="rounded-xl bg-[#0B090F]/80 border border-white/10 px-3.5 py-2.5">
            <div className="text-[11px] text-zinc-400">Total Spent</div>
            <div className="text-lg font-extrabold text-rose-400 tabular-nums mt-0.5">
              -{formatMoney(totalSpent, cur)}
            </div>
            <div className="text-[10px] text-zinc-500">Entry &amp; topup used</div>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#0B090F]/80 border border-white/10 px-3.5 py-2.5">
            <div className="text-[11px] text-zinc-400">Total Won</div>
            <div className="text-lg font-extrabold text-amber-400 tabular-nums mt-0.5">
              +{formatMoney(totalWon, cur)}
            </div>
            <div className="text-[10px] text-zinc-500">Match prizes won</div>
          </div>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#15121A] rounded-2xl border border-white/10">
        {[
          { id: 'history', label: 'Load & Spend History' },
          { id: 'add', label: 'Load Points (eSewa QR)' },
          { id: 'withdraw', label: 'Withdraw to QR' },
          { id: 'refund', label: 'Refund Request' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id as typeof tab);
              setError('');
              setNotice('');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-[#2563EB] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-300">
          {notice}
        </div>
      )}

      {/* ADD BALANCE WITH OFFICIAL ESEWA QR PHOTO */}
      {tab === 'add' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Official QR Card */}
          <div className="lg:col-span-5 rounded-2xl bg-[#15121A] border border-white/10 p-5 space-y-4 text-center">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                <QrCode className="w-4 h-4" />
                Scan &amp; Pay via eSewa / FonePay
              </span>
              <h2 className="text-lg font-extrabold text-white mt-1">Official Deposit QR</h2>
            </div>

            <div className="bg-white rounded-2xl p-3 inline-block mx-auto shadow-lg max-w-[260px]">
              <img
                src={officialQr}
                alt="Official eSewa Payment QR Code"
                className="w-full h-auto rounded-lg object-contain"
              />
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Scan this QR with <strong className="text-white">eSewa, Khalti, IME Pay, or Mobile Banking</strong>, pay your desired amount, then enter your Transaction Reference ID on the right.
            </p>

            <a
              href={officialQr}
              download="tornadonp_esewa_qr.jpg"
              className="w-full py-2.5 px-4 rounded-xl bg-[#1F1A26] hover:bg-[#2A2333] text-white text-xs font-bold border border-white/15 inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download Payment QR</span>
            </a>
          </div>

          <form
            onSubmit={handleDeposit}
            className="lg:col-span-7 rounded-2xl bg-[#15121A] border border-white/10 p-6 space-y-4"
          >
            <h2 className="text-lg font-extrabold text-white">Verify Deposit Payment</h2>
            <div className="flex flex-wrap gap-2">
              {['50', '100', '250', '500', '1000'].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDepAmount(amt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border ${
                    depAmount === amt
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#0B090F] text-zinc-300 border-white/10 hover:border-rose-400/50'
                  }`}
                >
                  {cur}
                  {amt}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="dep-amount" className="block text-xs font-medium text-zinc-300 mb-1">
                  Amount ({cur})
                </label>
                <input
                  id="dep-amount"
                  type="number"
                  min={settings.minDeposit}
                  required
                  value={depAmount}
                  onChange={(e) => setDepAmount(e.target.value)}
                  className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label htmlFor="dep-method" className="block text-xs font-medium text-zinc-300 mb-1">
                  Payment Method
                </label>
                <select
                  id="dep-method"
                  value={depMethod}
                  onChange={(e) => setDepMethod(e.target.value)}
                  className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="eSewa">eSewa Wallet / QR</option>
                  <option value="Khalti">Khalti Wallet</option>
                  <option value="IME Pay">IME Pay</option>
                  <option value="FonePay QR">FonePay / Bank QR</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="dep-utr" className="block text-xs font-medium text-zinc-300 mb-1">
                Transaction / Reference Code
              </label>
              <input
                id="dep-utr"
                type="text"
                required
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="e.g. ESW88492011"
                className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Deposit Payment Proof Screenshot Upload */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-300">
                Payment Screenshot Proof (Recommended for faster approval)
              </div>
              {depProofUrl ? (
                <div className="flex items-center gap-3 rounded-xl bg-[#0B090F] border border-emerald-500/40 p-3">
                  <img
                    src={depProofUrl}
                    alt="Deposit payment proof"
                    className="w-16 h-16 rounded-lg object-cover border border-white/15 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-emerald-400">Payment Screenshot Attached</div>
                    <div className="text-[11px] text-zinc-400">Compressed safely for admin verification.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDepProofUrl('')}
                    className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/15"
                    aria-label="Remove deposit screenshot"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#0B090F] hover:border-rose-400/60 px-4 py-3.5 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-rose-400" />
                  <span className="text-xs font-bold text-zinc-200">
                    Upload Deposit Screenshot Photo (eSewa / Khalti / Bank)
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleDepositProofChange}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm uppercase tracking-wide transition-colors disabled:opacity-50"
            >
              {loading ? 'Submitting...' : 'Submit Deposit Request'}
            </button>
          </form>
        </div>
      )}

      {/* WITHDRAW TO QR (Exact layout from video 00:08–00:13) */}
      {tab === 'withdraw' && (
        <form
          onSubmit={handleWithdraw}
          className="rounded-2xl bg-[#15121A] border border-white/10 p-6 max-w-xl space-y-5"
        >
          <div>
            <h2 className="text-xl font-extrabold text-white">Withdraw to QR</h2>
            <p className="text-xs text-rose-400 font-semibold mt-1">
              You can only withdraw win money. Available Win Money:{' '}
              <span className="font-mono text-emerald-400">{formatMoney(user.winningBalance, cur)}</span>
            </p>
          </div>

          <div>
            <label htmlFor="wd-mobile" className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              Mobile Number
            </label>
            <input
              id="wd-mobile"
              type="text"
              required
              value={wdMobile}
              onChange={(e) => setWdMobile(e.target.value)}
              placeholder="e.g. 9841000000"
              className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="wd-amount" className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Amount ({cur})
              </label>
              {user.winningBalance >= settings.minWithdrawal && (
                <button
                  type="button"
                  onClick={() => setWdAmount(String(Math.floor(user.winningBalance)))}
                  className="text-xs font-bold text-rose-400 hover:text-rose-300"
                >
                  Max Win ({formatMoney(user.winningBalance, cur)})
                </button>
              )}
            </div>
            <input
              id="wd-amount"
              type="number"
              min={settings.minWithdrawal}
              max={user.winningBalance}
              required
              value={wdAmount}
              onChange={(e) => setWdAmount(e.target.value)}
              className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-300 mb-2">
              Withdraw to
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {['eSewa', 'Khalti', 'IME Pay', 'FonePay QR'].map((gw) => (
                <button
                  key={gw}
                  type="button"
                  onClick={() => setWdMethod(gw)}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition-colors ${
                    wdMethod === gw
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#0B090F] text-zinc-300 border-white/10 hover:border-rose-400/50'
                  }`}
                >
                  {gw}
                </button>
              ))}
            </div>
          </div>

          {/* Receiving Payment QR -> Upload Your QR */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Receiving Payment QR
            </div>
            {qrImageUrl ? (
              <div className="rounded-xl bg-[#0B090F] border border-emerald-500/35 p-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <img
                    src={qrImageUrl}
                    alt="Uploaded Receiving Payment QR"
                    className="w-16 h-16 rounded-lg object-cover bg-white p-1"
                  />
                  <div>
                    <div className="text-xs font-bold text-emerald-400">QR Uploaded Ready</div>
                    <div className="text-[11px] text-zinc-400">Admin will scan to send payout</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQrImageUrl('')}
                  className="p-2 rounded-lg text-rose-400 hover:bg-white/5"
                  aria-label="Remove uploaded QR"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="cursor-pointer rounded-xl bg-[#0B090F] hover:bg-[#1A1522] border-2 border-dashed border-white/20 hover:border-rose-500/60 p-6 flex flex-col items-center justify-center gap-2 text-center transition-colors">
                <Upload className="w-6 h-6 text-rose-400" />
                <span className="text-sm font-bold text-white">Upload Your QR</span>
                <span className="text-xs text-zinc-400">
                  Attach your eSewa / Khalti / FonePay receiving QR screenshot
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleQrFileChange}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm uppercase tracking-wider transition-colors disabled:opacity-50"
          >
            {loading ? 'Submitting...' : 'WITHDRAW MONEY'}
          </button>
        </form>
      )}

      {tab === 'refund' && (
        <form
          onSubmit={handleRefundRequest}
          className="rounded-2xl bg-[#15121A] border border-white/10 p-6 max-w-xl space-y-4"
        >
          <h2 className="text-lg font-extrabold text-white">Submit Refund Request</h2>
          <p className="text-xs text-zinc-400">
            Request a review for a cancelled match, duplicate payment, or failed diamond order.
          </p>
          <div>
            <label htmlFor="ref-subject" className="block text-xs text-zinc-300 mb-1">
              Request Title
            </label>
            <input
              id="ref-subject"
              type="text"
              required
              value={refSubject}
              onChange={(e) => setRefSubject(e.target.value)}
              placeholder="e.g. Duplicate eSewa deposit refund"
              className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ref-txid" className="block text-xs text-zinc-300 mb-1">
                Transaction / Reference ID
              </label>
              <input
                id="ref-txid"
                type="text"
                required
                value={refTxId}
                onChange={(e) => setRefTxId(e.target.value)}
                placeholder="ESW88492011 or Match ID"
                className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label htmlFor="ref-amount" className="block text-xs text-zinc-300 mb-1">
                Amount ({cur})
              </label>
              <input
                id="ref-amount"
                type="number"
                min={1}
                required
                value={refAmount}
                onChange={(e) => setRefAmount(e.target.value)}
                placeholder="100"
                className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
          </div>
          <div>
            <label htmlFor="ref-reason" className="block text-xs text-zinc-300 mb-1">
              Reason / Details
            </label>
            <textarea
              id="ref-reason"
              rows={3}
              required
              value={refReason}
              onChange={(e) => setRefReason(e.target.value)}
              placeholder="Explain the issue briefly so admin can verify and refund your wallet..."
              className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm disabled:opacity-50"
          >
            {loading ? 'Submitting...' : 'Submit Refund Request'}
          </button>
        </form>
      )}

      {/* WALLET HISTORY (Earnings | PAYOUTS | Deposits | All) */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold uppercase tracking-wider text-white">
              WALLET HISTORY
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: `All (${transactions.length})` },
                { id: 'loaded', label: 'Points Loaded' },
                { id: 'spent', label: 'Spent' },
                { id: 'earnings', label: 'Winnings' },
                { id: 'payouts', label: `Payouts (${withdrawals.length})` },
                { id: 'deposits', label: `Requests (${deposits.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id as typeof historyFilter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    historyFilter === f.id
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#15121A] text-zinc-400 border-white/10 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {historyFilter === 'payouts' ? (
            <div className="rounded-2xl bg-[#15121A] border border-white/10 overflow-hidden">
              {withdrawals.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-400">No withdrawal payouts yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0B090F] text-xs text-zinc-400 border-b border-white/10">
                      <tr>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Method &amp; Number</th>
                        <th className="py-3 px-4">QR</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {withdrawals.map((wd) => (
                        <tr key={wd.id}>
                          <td className="py-3 px-4 text-xs text-zinc-400">{formatDateTime(wd.createdAt)}</td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-white">{wd.method}</div>
                            <div className="text-xs font-mono text-zinc-400">{wd.accountDetails}</div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {wd.qrImageUrl ? (
                              <span className="text-emerald-400 font-semibold">QR Attached</span>
                            ) : (
                              <span className="text-zinc-500">—</span>
                            )}
                          </td>
                          <td className={`py-3 px-4 text-xs font-bold uppercase ${statusTextClass(wd.status)}`}>
                            {wd.status}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-white tabular-nums">
                            {formatMoney(wd.amount, cur)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : historyFilter === 'deposits' ? (
            <div className="rounded-2xl bg-[#15121A] border border-white/10 overflow-hidden">
              {deposits.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-400">No deposit requests yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0B090F] text-xs text-zinc-400 border-b border-white/10">
                      <tr>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Method</th>
                        <th className="py-3 px-4">Reference ID</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {deposits.map((dep) => (
                        <tr key={dep.id}>
                          <td className="py-3 px-4 text-xs text-zinc-400">{formatDateTime(dep.createdAt)}</td>
                          <td className="py-3 px-4 text-white">{dep.method}</td>
                          <td className="py-3 px-4 font-mono text-xs text-zinc-300">
                            <div>{dep.utrNumber}</div>
                            {dep.proofImageUrl && (
                              <span className="inline-block text-[10px] font-bold text-emerald-400 mt-0.5">
                                Photo proof attached
                              </span>
                            )}
                          </td>
                          <td className={`py-3 px-4 text-xs font-bold uppercase ${statusTextClass(dep.status)}`}>
                            {dep.status}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-white tabular-nums">
                            {formatMoney(dep.amount, cur)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#15121A] border border-white/10 divide-y divide-white/10 overflow-hidden">
              {visibleTransactions.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-400">No wallet history entries yet.</div>
              ) : (
                visibleTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                            tx.direction === 'credit'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {tx.direction}
                        </span>
                        <span className={`text-[11px] font-bold uppercase ${statusTextClass(tx.status)}`}>
                          {tx.status}
                        </span>
                        <span className="text-[11px] text-zinc-500">{formatDateTime(tx.createdAt)}</span>
                      </div>
                      <div className="text-sm font-semibold text-white truncate">{tx.description}</div>
                    </div>

                    <div
                      className={`text-sm font-mono font-extrabold tabular-nums whitespace-nowrap inline-flex items-center gap-1 ${
                        tx.direction === 'credit' ? 'text-emerald-400' : 'text-zinc-200'
                      }`}
                    >
                      {tx.direction === 'credit' ? (
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      )}
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatMoney(tx.amount, cur)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
