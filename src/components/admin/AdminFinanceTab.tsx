import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, CheckCircle2, QrCode, Upload, X } from 'lucide-react';
import { formatDateTime, formatMoney } from '../../lib/api';
import {
  adminIssueRefund,
  adminReviewDeposit,
  adminReviewWithdrawal,
  adminSaveSettings,
  adminUpdateTicketStatus,
} from '../../lib/firestoreService';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import { ESEWA_QR_IMAGE } from '../../lib/seedData';
import type {
  AppSettings,
  DepositRequest,
  Registration,
  SupportTicket,
  Transaction,
  User,
  WithdrawalRequest,
} from '../../shared/types';

interface AdminFinanceTabProps {
  initialSubTab?: 'deposits' | 'withdrawals' | 'transactions' | 'refunds' | 'qr';
  currency: string;
  users: User[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  transactions: Transaction[];
  registrations: Registration[];
  tickets: SupportTicket[];
  settings: AppSettings;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminFinanceTab({
  initialSubTab = 'deposits',
  currency,
  users,
  deposits,
  withdrawals,
  transactions,
  registrations,
  tickets,
  settings,
  onNotice,
  onError,
}: AdminFinanceTabProps) {
  const [subTab, setSubTab] = useState<'deposits' | 'withdrawals' | 'transactions' | 'refunds' | 'qr'>(initialSubTab);
  const [methodFilter, setMethodFilter] = useState<'all' | 'esewa' | 'khalti' | 'ime'>('all');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [qrZoomUrl, setQrZoomUrl] = useState<string | null>(null);
  const [qrInput, setQrInput] = useState(settings.depositQrUrl || ESEWA_QR_IMAGE);

  const userMap = new Map(users.map((u) => [u.id, u]));

  const handleDepositReview = async (dep: DepositRequest, status: 'approved' | 'rejected') => {
    try {
      await adminReviewDeposit({
        deposit: dep,
        user: userMap.get(dep.userId),
        status,
        adminNote: notes[dep.id] || '',
        currency,
      });
      onNotice(`Deposit ${dep.utrNumber} ${status}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update deposit.');
    }
  };

  const handleWithdrawalReview = async (wd: WithdrawalRequest, status: 'approved' | 'rejected') => {
    try {
      await adminReviewWithdrawal({
        withdrawal: wd,
        user: userMap.get(wd.userId),
        status,
        adminNote: notes[wd.id] || '',
        currency,
      });
      onNotice(`Withdrawal ${status}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update withdrawal.');
    }
  };

  const handleRefund = async (reg: Registration) => {
    const user = userMap.get(reg.userId);
    if (!user) return;
    try {
      await adminIssueRefund(reg, user, 'Admin manual refund');
      onNotice(`Refunded ${formatMoney(reg.paidAmount, currency)} to ${user.ffName}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to issue refund.');
    }
  };

  const handleSaveOfficialQr = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveSettings({ ...settings, depositQrUrl: qrInput.trim() || ESEWA_QR_IMAGE });
      onNotice('Official Deposit QR updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save QR code.');
    }
  };

  const handleUploadQrFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 360, 0.78);
      setQrInput(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process QR image.');
    } finally {
      e.target.value = '';
    }
  };

  const matchesMethod = (method: string) => {
    if (methodFilter === 'all') return true;
    const m = method.toLowerCase();
    if (methodFilter === 'esewa') return m.includes('esewa');
    if (methodFilter === 'khalti') return m.includes('khalti');
    return m.includes('ime') || m.includes('fone');
  };

  const filteredDeposits = deposits.filter((d) => matchesMethod(d.method));
  const filteredWithdrawals = withdrawals.filter((w) => matchesMethod(w.method));
  const refundTickets = tickets.filter((t) => t.category.toLowerCase().includes('refund'));

  const esewaDepTotal = deposits
    .filter((d) => d.status === 'approved' && d.method.toLowerCase().includes('esewa'))
    .reduce((s, d) => s + d.amount, 0);
  const khaltiDepTotal = deposits
    .filter((d) => d.status === 'approved' && d.method.toLowerCase().includes('khalti'))
    .reduce((s, d) => s + d.amount, 0);
  const totalApprovedDep = deposits
    .filter((d) => d.status === 'approved')
    .reduce((s, d) => s + d.amount, 0);
  const totalApprovedWd = withdrawals
    .filter((w) => w.status === 'approved')
    .reduce((s, w) => s + w.amount, 0);

  return (
    <div className="space-y-5">
      {/* Payment Reports Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-3.5">
          <div className="text-slate-400">eSewa Verified</div>
          <div className="text-lg font-extrabold text-emerald-400 font-mono tabular-nums mt-0.5">
            {formatMoney(esewaDepTotal, currency)}
          </div>
        </div>
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-3.5">
          <div className="text-slate-400">Khalti Verified</div>
          <div className="text-lg font-extrabold text-sky-400 font-mono tabular-nums mt-0.5">
            {formatMoney(khaltiDepTotal, currency)}
          </div>
        </div>
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-3.5">
          <div className="text-slate-400">Total Deposits Paid</div>
          <div className="text-lg font-extrabold text-white font-mono tabular-nums mt-0.5">
            {formatMoney(totalApprovedDep, currency)}
          </div>
        </div>
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-3.5">
          <div className="text-slate-400">Total Withdrawals Paid</div>
          <div className="text-lg font-extrabold text-rose-400 font-mono tabular-nums mt-0.5">
            {formatMoney(totalApprovedWd, currency)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 p-1 bg-[#181030] rounded-lg border border-violet-300/15">
        {[
          { id: 'deposits', label: `Deposits (${deposits.filter((d) => d.status === 'pending').length} pending)` },
          { id: 'withdrawals', label: `Withdrawals (${withdrawals.filter((w) => w.status === 'pending').length} pending)` },
          { id: 'refunds', label: `Refund Requests (${refundTickets.filter((t) => t.status !== 'resolved').length})` },
          { id: 'qr', label: 'QR Code Management' },
          { id: 'transactions', label: `Payment History (${transactions.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === t.id ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {(subTab === 'deposits' || subTab === 'withdrawals') && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400 font-semibold">Method Filter:</span>
          {[
            { id: 'all', label: 'All Gateways' },
            { id: 'esewa', label: 'eSewa Verification' },
            { id: 'khalti', label: 'Khalti Verification' },
            { id: 'ime', label: 'IME / FonePay' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setMethodFilter(f.id as typeof methodFilter)}
              className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                methodFilter === f.id
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-[#181030] text-slate-400 border-violet-300/15 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {subTab === 'deposits' && (
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#110B24] text-xs text-slate-400 border-b border-violet-300/15">
                <tr>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Method & UTR</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Verification Note / Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredDeposits.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      No matching deposit requests found.
                    </td>
                  </tr>
                ) : (
                  filteredDeposits.map((dep) => {
                    const usr = userMap.get(dep.userId);
                    return (
                      <tr key={dep.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{usr?.ffName || dep.userId}</div>
                          <div className="text-xs text-slate-400">{formatDateTime(dep.createdAt)}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-200">{dep.method}</div>
                          <div className="text-xs font-mono text-slate-400">{dep.utrNumber}</div>
                          {dep.proofImageUrl && (
                            <button
                              type="button"
                              onClick={() => setQrZoomUrl(dep.proofImageUrl || null)}
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-[11px] font-bold"
                            >
                              <QrCode className="w-3 h-3" />
                              View Proof
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-white tabular-nums">
                          {formatMoney(dep.amount, currency)}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold uppercase">
                          <span
                            className={
                              dep.status === 'approved'
                                ? 'text-emerald-400'
                                : dep.status === 'pending'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }
                          >
                            {dep.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {dep.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                aria-label={`Admin note for deposit ${dep.utrNumber}`}
                                value={notes[dep.id] || ''}
                                onChange={(e) => setNotes((p) => ({ ...p, [dep.id]: e.target.value }))}
                                placeholder="Note..."
                                className="w-36 rounded bg-[#110B24] border border-violet-300/15 px-2.5 py-1 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleDepositReview(dep, 'approved')}
                                className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDepositReview(dep, 'rejected')}
                                className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">{dep.adminNote || 'Reviewed'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'withdrawals' && (
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#110B24] text-xs text-slate-400 border-b border-violet-300/15">
                <tr>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Method & Account</th>
                  <th className="py-3 px-4">Receiving QR</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredWithdrawals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                      No matching withdrawal requests found.
                    </td>
                  </tr>
                ) : (
                  filteredWithdrawals.map((wd) => {
                    const usr = userMap.get(wd.userId);
                    return (
                      <tr key={wd.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{usr?.ffName || wd.userId}</div>
                          <div className="text-xs text-slate-400">{formatDateTime(wd.createdAt)}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-200">{wd.method}</div>
                          <div className="text-xs font-mono text-slate-400">{wd.accountDetails}</div>
                        </td>
                        <td className="py-3 px-4">
                          {wd.qrImageUrl ? (
                            <button
                              type="button"
                              onClick={() => setQrZoomUrl(wd.qrImageUrl || null)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-xs text-emerald-300 font-semibold"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              View QR
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-white tabular-nums">
                          {formatMoney(wd.amount, currency)}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold uppercase">
                          <span
                            className={
                              wd.status === 'approved'
                                ? 'text-emerald-400'
                                : wd.status === 'pending'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }
                          >
                            {wd.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {wd.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                aria-label={`Admin note for withdrawal ${wd.id}`}
                                value={notes[wd.id] || ''}
                                onChange={(e) => setNotes((p) => ({ ...p, [wd.id]: e.target.value }))}
                                placeholder="Payout ref..."
                                className="w-36 rounded bg-[#110B24] border border-violet-300/15 px-2.5 py-1 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleWithdrawalReview(wd, 'approved')}
                                className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleWithdrawalReview(wd, 'rejected')}
                                className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-semibold"
                              >
                                Reject & Refund
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">{wd.adminNote || 'Reviewed'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'transactions' && (
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#110B24] text-xs text-slate-400 border-b border-violet-300/15">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 text-xs text-slate-400">{formatDateTime(tx.createdAt)}</td>
                    <td className="py-2.5 px-4 text-xs text-white font-semibold">
                      {userMap.get(tx.userId)?.ffName || tx.userId}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-300">{tx.description}</td>
                    <td className="py-2.5 px-4 text-xs uppercase text-slate-300">{tx.status}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-bold tabular-nums ${
                        tx.direction === 'credit' ? 'text-emerald-400' : 'text-slate-200'
                      }`}
                    >
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatMoney(tx.amount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'refunds' && (
        <div className="space-y-5">
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Player Refund Request Tickets ({refundTickets.length})
            </h3>
            {refundTickets.length === 0 ? (
              <p className="text-xs text-slate-400">No player-submitted refund tickets yet.</p>
            ) : (
              <div className="divide-y divide-white/5">
                {refundTickets.map((tkt) => {
                  const usr = userMap.get(tkt.userId);
                  return (
                    <div key={tkt.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                      <div className="space-y-1 max-w-xl">
                        <div className="font-bold text-white">
                          {tkt.subject} · {usr?.ffName || tkt.userId}
                        </div>
                        <div className="text-slate-300 whitespace-pre-line">
                          {tkt.replies[0]?.message || 'See Support Tickets for details.'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(tkt.updatedAt)} · Status:{' '}
                          <span className="uppercase font-bold text-amber-400">{tkt.status}</span>
                        </div>
                      </div>
                      {tkt.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() =>
                            adminUpdateTicketStatus(tkt.id, 'resolved')
                              .then(() => onNotice(`Marked refund ticket "${tkt.subject}" resolved.`))
                              .catch((e) => onError(e instanceof Error ? e.message : 'Unable to update ticket.'))
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#181030] border border-violet-300/15 overflow-hidden">
            <div className="px-4 py-3 border-b border-violet-300/15 text-xs font-bold text-white">
              Tournament Entry Refunds
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#110B24] text-xs text-slate-400 border-b border-violet-300/15">
                  <tr>
                    <th className="py-3 px-4">Player</th>
                    <th className="py-3 px-4">Tournament ID</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {registrations
                    .filter((r) => r.paidAmount > 0)
                    .map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-4 font-semibold text-white">{r.ffName}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{r.tournamentId}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-white">
                          {formatMoney(r.paidAmount, currency)}
                        </td>
                        <td className="py-2.5 px-4 text-xs uppercase text-slate-300">{r.status}</td>
                        <td className="py-2.5 px-4 text-right">
                          {r.status === 'joined' ? (
                            <button
                              type="button"
                              onClick={() => handleRefund(r)}
                              className="px-3 py-1 rounded bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 text-xs font-semibold"
                            >
                              Issue Refund
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">Refunded</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'qr' && (
        <form
          onSubmit={handleSaveOfficialQr}
          className="rounded-xl bg-[#181030] border border-violet-300/15 p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start"
        >
          <div className="md:col-span-4 text-center space-y-2">
            <div className="bg-white rounded-2xl p-3 inline-block max-w-[220px]">
              <img
                src={qrInput || ESEWA_QR_IMAGE}
                alt="Official Deposit QR Preview"
                className="w-full h-auto rounded-lg object-contain"
              />
            </div>
            <div className="text-[11px] text-slate-400">Live Player Deposit QR Preview</div>
          </div>
          <div className="md:col-span-8 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-400" />
              Official eSewa / FonePay QR Code Management
            </h3>
            <div>
              <label htmlFor="fin-qr-url" className="block text-xs text-slate-300 mb-1">
                QR Image URL or Asset Path
              </label>
              <input
                id="fin-qr-url"
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-white border border-violet-300/15">
              <Upload className="w-4 h-4 text-rose-400" />
              Upload New QR Image
              <input type="file" accept="image/*" onChange={handleUploadQrFile} className="sr-only" />
            </label>
            <div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-xs"
              >
                Save Official Deposit QR
              </button>
            </div>
          </div>
        </form>
      )}

      {qrZoomUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-sm w-full rounded-2xl bg-[#181030] border border-white/15 p-5 space-y-3 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Player Receiving QR</h3>
              <button
                type="button"
                onClick={() => setQrZoomUrl(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-white rounded-xl p-3">
              <img src={qrZoomUrl} alt="Player Receiving Payment QR" className="w-full h-auto" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
