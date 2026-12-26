import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Bell, Database, Download, Megaphone, RefreshCw, ShieldAlert, TrendingUp, Upload } from 'lucide-react';
import { formatDateTime, formatMoney } from '../../lib/api';
import { ADMIN_EMAIL } from '../../lib/firebase';
import { adminSaveSettings, adminSeedDatabase } from '../../lib/firestoreService';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import type {
  ActivityLog,
  AnalyticsSummary,
  AppSettings,
  Banner,
  Challenge,
  DepositRequest,
  MarketListing,
  MarketOrder,
  PromoCode,
  Registration,
  SupportTicket,
  TopupOrder,
  TopupPackage,
  Tournament,
  User,
  WithdrawalRequest,
} from '../../shared/types';

interface AdminSystemTabProps {
  section: 'settings' | 'logs' | 'analytics' | 'database' | 'earning' | 'alert';
  settings: AppSettings;
  analytics: AnalyticsSummary;
  users: User[];
  tournaments: Tournament[];
  challenges: Challenge[];
  registrations: Registration[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  promoCodes: PromoCode[];
  banners: Banner[];
  tickets: SupportTicket[];
  activityLogs: ActivityLog[];
  topupPackages: TopupPackage[];
  topupOrders: TopupOrder[];
  marketListings: MarketListing[];
  marketOrders: MarketOrder[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminSystemTab({
  section,
  settings,
  analytics,
  users,
  tournaments,
  challenges,
  registrations,
  deposits,
  withdrawals,
  promoCodes,
  banners,
  tickets,
  activityLogs,
  topupPackages,
  topupOrders,
  marketListings,
  marketOrders,
  onNotice,
  onError,
}: AdminSystemTabProps) {
  const [formSettings, setFormSettings] = useState<AppSettings>(settings);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveSettings(formSettings);
      onNotice('App settings saved to Firestore.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const handleUploadLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 200, 0.8);
      setFormSettings((s) => ({ ...s, logoUrl: dataUrl }));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process logo image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      users,
      tournaments,
      registrations,
      deposits,
      withdrawals,
      promoCodes,
      banners,
      tickets,
      activityLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tornadonp-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice('Database JSON snapshot exported.');
  };

  const handleExportCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Total Users', String(analytics.totalUsers)],
      ['Active Users', String(analytics.activeUsers)],
      ['Verified Users', String(analytics.verifiedUsers)],
      ['Total Tournaments', String(analytics.totalTournaments)],
      ['Entry Fees Collected', String(analytics.totalEntryCollected)],
      ['Prizes Distributed', String(analytics.totalPrizesDistributed)],
      ['Approved Deposits', String(analytics.totalDepositsApproved)],
      ['Approved Withdrawals', String(analytics.totalWithdrawalsApproved)],
      ['Net Platform Revenue', String(analytics.netPlatformRevenue)],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tornadonp-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice('Analytics CSV report downloaded.');
  };

  if (section === 'logs') {
    return (
      <div className="rounded-xl bg-[#181030] border border-violet-300/15 overflow-hidden">
        <div className="p-4 border-b border-violet-300/15">
          <h2 className="text-lg font-bold text-white">Admin & System Activity Logs</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#110B24] text-xs text-slate-400 border-b border-violet-300/15">
              <tr>
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {activityLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-semibold text-white">{log.actor}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-rose-400">{log.action}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-300">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'analytics') {
    const cur = settings.currencySymbol;
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Reports & Analytics</h2>
            <p className="text-xs text-slate-400">
              Platform revenue, prize payouts, deposit volume, and user engagement metrics.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-xs font-semibold text-white border border-violet-300/15 inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            Export CSV Report
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Entry Fees Collected</div>
            <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
              {formatMoney(analytics.totalEntryCollected, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Prizes Distributed</div>
            <div className="text-2xl font-extrabold text-rose-400 tabular-nums mt-1">
              {formatMoney(analytics.totalPrizesDistributed, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Approved Deposits</div>
            <div className="text-2xl font-extrabold text-emerald-400 tabular-nums mt-1">
              {formatMoney(analytics.totalDepositsApproved, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Net Tournament Margin</div>
            <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
              {formatMoney(analytics.netPlatformRevenue, cur)}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'earning') {
    const cur = settings.currencySymbol;
    const marketCompleted = marketOrders.filter((o) => o.status === 'completed');
    const marketFeeFlat = settings.marketCommissionFlat ?? 50;
    const marketFeeRevenue = marketCompleted.reduce((acc, o) => acc + Math.min(o.amount, marketFeeFlat), 0);
    const totalGrossProfit =
      analytics.netPlatformRevenue +
      analytics.challengeCommissionRevenue +
      analytics.totalTopupRevenue +
      marketFeeRevenue;

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-400" />
            Platform Earnings &amp; Commission Summary
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track tournament margin, 1v1 challenge rake, Diamond Topup sales, and flat {formatMoney(marketFeeFlat, cur)} ID escrow commission.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Net Tournament Margin</div>
            <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
              {formatMoney(analytics.netPlatformRevenue, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Challenge Commission Rake</div>
            <div className="text-2xl font-extrabold text-amber-400 tabular-nums mt-1">
              {formatMoney(analytics.challengeCommissionRevenue, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Diamond Topup Sales</div>
            <div className="text-2xl font-extrabold text-sky-400 tabular-nums mt-1">
              {formatMoney(analytics.totalTopupRevenue, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-4">
            <div className="text-xs text-slate-400">Combined Gross Earning</div>
            <div className="text-2xl font-extrabold text-emerald-400 tabular-nums mt-1">
              {formatMoney(totalGrossProfit, cur)}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-lg bg-[#110B24] border border-white/5">
            <div className="text-slate-400">Approved Player Deposits</div>
            <div className="text-lg font-bold text-white tabular-nums mt-1">
              {formatMoney(analytics.totalDepositsApproved, cur)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#110B24] border border-white/5">
            <div className="text-slate-400">Approved Player Withdrawals</div>
            <div className="text-lg font-bold text-rose-400 tabular-nums mt-1">
              {formatMoney(analytics.totalWithdrawalsApproved, cur)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#110B24] border border-white/5">
            <div className="text-slate-400">Buy&amp;Sell Escrow Fee ({formatMoney(marketFeeFlat, cur)} flat)</div>
            <div className="text-lg font-bold text-emerald-400 tabular-nums mt-1">
              {formatMoney(marketFeeRevenue, cur)}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'alert') {
    return (
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl bg-[#181030] border border-violet-300/15 p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-rose-400" />
              Home Alert Banner &amp; Maintenance Broadcast
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Update the announcement strip on the Home screen and toggle player-facing maintenance notices.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="alert-text" className="block text-xs text-slate-300 mb-1">
              Announcement Bar Message
            </label>
            <textarea
              id="alert-text"
              rows={3}
              value={formSettings.announcementText || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, announcementText: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="alert-sev" className="block text-xs text-slate-300 mb-1">
              Alert Severity
            </label>
            <select
              id="alert-sev"
              value={formSettings.alertSeverity || 'info'}
              onChange={(e) =>
                setFormSettings((s) => ({
                  ...s,
                  alertSeverity: e.target.value as 'info' | 'warning' | 'urgent',
                }))
              }
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            >
              <option value="info">Standard Announcement</option>
              <option value="warning">Schedule Warning</option>
              <option value="urgent">Urgent Alert</option>
            </select>

            <label className="mt-4 flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={formSettings.maintenanceMode}
                onChange={(e) => setFormSettings((s) => ({ ...s, maintenanceMode: e.target.checked }))}
              />
              <ShieldAlert className="w-3.5 h-3.5" />
              Enable Maintenance Banner
            </label>
          </div>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-xs inline-flex items-center gap-2"
        >
          <Bell className="w-3.5 h-3.5" />
          Publish Live Alert Banner
        </button>
      </form>
    );
  }

  if (section === 'database') {
    const collections = [
      { name: 'users', count: users.length },
      { name: 'tournaments', count: tournaments.length },
      { name: 'challenges', count: challenges.length },
      { name: 'registrations', count: registrations.length },
      { name: 'deposits', count: deposits.length },
      { name: 'withdrawals', count: withdrawals.length },
      { name: 'topupPackages', count: topupPackages.length },
      { name: 'topupOrders', count: topupOrders.length },
      { name: 'marketListings', count: marketListings.length },
      { name: 'marketOrders', count: marketOrders.length },
      { name: 'promoCodes', count: promoCodes.length },
      { name: 'banners', count: banners.length },
      { name: 'tickets', count: tickets.length },
      { name: 'activityLogs', count: activityLogs.length },
    ];

    return (
      <div className="space-y-6">
        <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Database className="w-5 h-5 text-rose-400" />
                Firestore Database Management
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect live Firestore collection counts, export full JSON backups, or seed initial demo tournaments, packages &amp; listings.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="px-4 py-2 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-xs font-semibold text-white border border-violet-300/15 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON Backup
              </button>
              <button
                type="button"
                onClick={() =>
                  adminSeedDatabase()
                    .then(() => onNotice('Seeded tournaments, challenges, diamond packages, ID listings, banners, promos & settings.'))
                    .catch((e) => onError(e instanceof Error ? e.message : 'Seed failed.'))
                }
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Seed / Restore Demo Data
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
            {collections.map((c) => (
              <div key={c.name} className="rounded-lg bg-[#110B24] border border-violet-300/15 p-3.5">
                <div className="text-xs font-mono text-slate-400">{c.name}</div>
                <div className="text-xl font-bold text-white tabular-nums mt-1">{c.count}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-5">
        <h2 className="text-base font-bold text-white">Admin Profile & Security Scope</h2>
        <div className="mt-2 text-xs text-slate-300 space-y-1">
          <div>
            Authorized Admin Email: <span className="font-mono text-rose-400">{ADMIN_EMAIL}</span>
          </div>
          <div className="text-slate-400">
            Firestore security rules enforce exclusive admin privileges strictly for this verified Google account.
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl bg-[#181030] border border-violet-300/15 p-6 space-y-4"
      >
        <h2 className="text-lg font-bold text-white">App Settings & Policy Documents</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs text-slate-300 mb-1">
              Platform Name
            </label>
            <input
              id="set-name"
              type="text"
              value={formSettings.platformName}
              onChange={(e) => setFormSettings((s) => ({ ...s, platformName: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-cur" className="block text-xs text-slate-300 mb-1">
              Currency Symbol
            </label>
            <input
              id="set-cur"
              type="text"
              value={formSettings.currencySymbol}
              onChange={(e) => setFormSettings((s) => ({ ...s, currencySymbol: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-email" className="block text-xs text-slate-300 mb-1">
              Support Email
            </label>
            <input
              id="set-email"
              type="email"
              value={formSettings.supportEmail}
              onChange={(e) => setFormSettings((s) => ({ ...s, supportEmail: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-mindep" className="block text-xs text-slate-300 mb-1">
              Min Deposit
            </label>
            <input
              id="set-mindep"
              type="number"
              value={formSettings.minDeposit}
              onChange={(e) => setFormSettings((s) => ({ ...s, minDeposit: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
          <div>
            <label htmlFor="set-minwd" className="block text-xs text-slate-300 mb-1">
              Min Withdrawal
            </label>
            <input
              id="set-minwd"
              type="number"
              value={formSettings.minWithdrawal}
              onChange={(e) => setFormSettings((s) => ({ ...s, minWithdrawal: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
          <div>
            <label htmlFor="set-ref" className="block text-xs text-slate-300 mb-1">
              Referral Bonus
            </label>
            <input
              id="set-ref"
              type="number"
              value={formSettings.referralBonus}
              onChange={(e) => setFormSettings((s) => ({ ...s, referralBonus: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
          <div>
            <label htmlFor="set-dmrate" className="block text-xs text-slate-300 mb-1">
              Diamond Rate (per 100 💎)
            </label>
            <input
              id="set-dmrate"
              type="number"
              min={1}
              value={formSettings.diamondRatePer100 ?? 125}
              onChange={(e) => setFormSettings((s) => ({ ...s, diamondRatePer100: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
          <div>
            <label htmlFor="set-mktfee" className="block text-xs text-slate-300 mb-1">
              ID Escrow App Commission ({formSettings.currencySymbol} flat)
            </label>
            <input
              id="set-mktfee"
              type="number"
              min={0}
              value={formSettings.marketCommissionFlat ?? 50}
              onChange={(e) => setFormSettings((s) => ({ ...s, marketCommissionFlat: Number(e.target.value) }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={formSettings.maintenanceMode}
              onChange={(e) => setFormSettings((s) => ({ ...s, maintenanceMode: e.target.checked }))}
            />
            Maintenance Mode Banner
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={formSettings.enableTopup !== false}
              onChange={(e) => setFormSettings((s) => ({ ...s, enableTopup: e.target.checked }))}
            />
            Enable Diamond Topup Store
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={formSettings.enableMarketplace !== false}
              onChange={(e) => setFormSettings((s) => ({ ...s, enableMarketplace: e.target.checked }))}
            />
            Enable ID Buy &amp; Sell Marketplace
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-announcement" className="block text-xs text-slate-300 mb-1">
              Home Announcement Banner
            </label>
            <textarea
              id="set-announcement"
              rows={2}
              value={formSettings.announcementText || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, announcementText: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="set-qrurl" className="block text-xs text-slate-300 mb-1">
              Official Deposit eSewa QR Path / URL
            </label>
            <input
              id="set-qrurl"
              type="text"
              value={formSettings.depositQrUrl || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, depositQrUrl: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label htmlFor="set-rules" className="block text-xs text-slate-300 mb-1">
              Rules & Guidelines
            </label>
            <textarea
              id="set-rules"
              rows={3}
              value={formSettings.rulesText}
              onChange={(e) => setFormSettings((s) => ({ ...s, rulesText: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="set-about" className="block text-xs text-slate-300 mb-1">
              About Us
            </label>
            <textarea
              id="set-about"
              rows={3}
              value={formSettings.aboutText}
              onChange={(e) => setFormSettings((s) => ({ ...s, aboutText: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-violet-300/15 space-y-4">
          <h3 className="text-base font-bold text-white">App Logo &amp; Branding</h3>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {formSettings.logoUrl ? (
              <img
                src={formSettings.logoUrl}
                alt="App Logo Preview"
                className="w-14 h-14 rounded-xl object-cover border border-white/15 bg-[#110B24]"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl border border-dashed border-white/20 bg-[#110B24] flex items-center justify-center text-[10px] text-slate-400">
                No Logo
              </div>
            )}
            <div className="flex-1 space-y-2">
              <input
                type="text"
                value={formSettings.logoUrl || ''}
                onChange={(e) => setFormSettings((s) => ({ ...s, logoUrl: e.target.value }))}
                placeholder="Logo URL or upload image below"
                className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-mono text-white"
              />
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-white border border-violet-300/15">
                <Upload className="w-3.5 h-3.5 text-rose-400" />
                Upload App Logo
                <input type="file" accept="image/*" onChange={handleUploadLogo} className="sr-only" />
              </label>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-violet-300/15 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-white">AI Support &amp; Auto-FAQ Settings</h3>
              <p className="text-xs text-slate-400">
                Configure greeting message, support hours, and instant FAQ responses displayed in Customer Support.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={formSettings.aiSupportEnabled !== false}
                onChange={(e) => setFormSettings((s) => ({ ...s, aiSupportEnabled: e.target.checked }))}
              />
              Enable Help Desk FAQ Panel
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-aibot" className="block text-xs text-slate-300 mb-1">
                Support Desk Name
              </label>
              <input
                id="set-aibot"
                type="text"
                value={formSettings.aiSupportBotName || ''}
                onChange={(e) => setFormSettings((s) => ({ ...s, aiSupportBotName: e.target.value }))}
                className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label htmlFor="set-aihours" className="block text-xs text-slate-300 mb-1">
                Support Hours
              </label>
              <input
                id="set-aihours"
                type="text"
                value={formSettings.aiSupportHours || ''}
                onChange={(e) => setFormSettings((s) => ({ ...s, aiSupportHours: e.target.value }))}
                className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div>
            <label htmlFor="set-aigreet" className="block text-xs text-slate-300 mb-1">
              Welcome Greeting
            </label>
            <input
              id="set-aigreet"
              type="text"
              value={formSettings.aiSupportGreeting || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, aiSupportGreeting: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="set-aifaq" className="block text-xs text-slate-300 mb-1">
              Quick FAQ Answers (one per line)
            </label>
            <textarea
              id="set-aifaq"
              rows={4}
              value={formSettings.aiSupportFaq || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, aiSupportFaq: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="set-staff" className="block text-xs text-slate-300 mb-1">
              Staff Roles Notes
            </label>
            <textarea
              id="set-staff"
              rows={2}
              value={formSettings.staffRoles || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, staffRoles: e.target.value }))}
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm"
        >
          Save Settings
        </button>
      </form>
    </div>
  );
}
