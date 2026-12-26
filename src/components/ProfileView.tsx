import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BookOpen,
  Camera,
  CheckCheck,
  ChevronRight,
  FileText,
  Gamepad2,
  Gift,
  Headphones,
  Info,
  KeyRound,
  LogOut,
  Megaphone,
  Pencil,
  Share2,
  ShieldCheck,
  Swords,
  Trash2,
  Trophy,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import { auth } from '../lib/firebase';
import {
  deleteOwnAccount,
  markNotificationsRead,
  updatePlayerProfile,
} from '../lib/firestoreService';
import { compressImageFileToDataUrl } from '../lib/imageUtils';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showDeviceNotification,
} from '../lib/pushNotifications';
import { getTotalUserBalance } from '../shared/rules';
import type { NotificationItem, User } from '../shared/types';
import { AvatarImg } from './AvatarImg';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  user: User | null;
  firebaseUser?: FirebaseUser | null;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  currency: string;
  avatarPresets: string[];
  notifications: NotificationItem[];
  onRefresh: () => Promise<void>;
  onLoggedOut: () => void;
  onOpenAuth: () => void;
  onNavigate?: (tab: string) => void;
  apkUrl?: string;
}

interface MenuItemDef {
  label: string;
  subtitle?: string;
  icon: typeof UserIcon;
  iconBg: string;
  iconColor: string;
  action: () => void;
  badge?: string;
}

export function ProfileView({
  user,
  firebaseUser,
  isAdmin = false,
  onOpenAdmin,
  currency,
  avatarPresets,
  notifications,
  onRefresh,
  onLoggedOut,
  onOpenAuth,
  onNavigate,
  apkUrl,
}: ProfileViewProps) {
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [ffUid, setFfUid] = useState(user?.ffUid || '');
  const [ffName, setFfName] = useState(user?.ffName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || avatarPresets[0] || '');
  const [pushEnabled, setPushEnabled] = useState(
    () => getNotificationPermission() === 'granted'
  );
  const [showEditProfile, setShowEditProfile] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [showDeleteBox, setShowDeleteBox] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPhone(user.phone);
      setFfUid(user.ffUid);
      setFfName(user.ffName);
      setBio(user.bio);
      setAvatarUrl(user.avatarUrl || avatarPresets[0] || '');
    }
  }, [user, avatarPresets]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto space-y-4">
        <div className="rounded-3xl bg-[#0C1520] border border-cyan-500/20 p-8 sm:p-10 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-400 flex items-center justify-center mx-auto">
            <UserIcon className="w-8 h-8" />
          </div>
          <h2 className="font-display text-xl font-extrabold text-white">Sign In to Your Account</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Check your wallet balance, joined matches, challenges, and Free Fire UID settings.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Open Admin Panel
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 hover:from-cyan-400 hover:to-sky-300 text-slate-950 font-extrabold text-sm cursor-pointer"
            >
              Continue with Google
            </button>
          </div>
        </div>
        <PWAInstallButton variant="menu-row" apkUrl={apkUrl} />
      </div>
    );
  }

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>, autoSave = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please pick a JPG, PNG, or WebP photo.');
      return;
    }
    setError('');
    setNotice('');
    setUploadingAvatar(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 256, 0.72);
      setAvatarUrl(compressed);
      if (autoSave) {
        await updatePlayerProfile(user.id, {
          name: user.name,
          phone: user.phone,
          ffUid: user.ffUid,
          ffName: user.ffName,
          bio: user.bio,
          avatarUrl: compressed,
        });
        setNotice('Profile photo updated!');
        await onRefresh();
      } else {
        setNotice('Photo selected! Tap Save Changes to update.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await updatePlayerProfile(user.id, { name, phone, ffUid, ffName, bio, avatarUrl });
      setNotice('Player profile saved.');
      setShowEditProfile(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const unreadIds = notifications.filter((n) => !n.readBy.includes(user.id)).map((n) => n.id);

  const handleMarkAllRead = async () => {
    await markNotificationsRead(user.id, unreadIds);
    await onRefresh();
  };

  const handleShareApp = () => {
    const shareText = `Join Tornado Np Free Fire Esports! Use my invite code ${user.referralCode}.`;
    if (navigator.share) {
      navigator.share({ title: 'Tornado Np', text: shareText }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(shareText);
      setNotice('Invite link text copied to clipboard!');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    onLoggedOut();
  };

  const handleDeleteAccount = async () => {
    if (confirmDeleteText.trim().toUpperCase() !== 'DELETE') {
      setError('Type DELETE in the confirmation box to permanently remove your account.');
      return;
    }
    try {
      await deleteOwnAccount(user.id);
      await signOut(auth);
      onLoggedOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  const moneyRows: MenuItemDef[] = [
    {
      label: 'Wallet',
      subtitle: `${formatMoney(getTotalUserBalance(user), currency)} total balance`,
      icon: Wallet,
      iconBg: 'bg-[#FBEFE6]',
      iconColor: 'text-[#D97706]',
      action: () => onNavigate?.('wallet'),
    },
    {
      label: 'Add money',
      subtitle: 'Deposit via eSewa, Khalti or QR proof',
      icon: ArrowDownLeft,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-600',
      action: () => onNavigate?.('wallet'),
    },
    {
      label: 'Withdraw',
      subtitle: 'Transfer winnings to your wallet',
      icon: ArrowUpRight,
      iconBg: 'bg-blue-50',
      iconColor: 'text-[#1D6FEB]',
      action: () => onNavigate?.('wallet'),
    },
  ];

  const gameRows: MenuItemDef[] = [
    {
      label: 'My matches',
      subtitle: 'Joined lobbies, Room IDs & schedules',
      icon: Gamepad2,
      iconBg: 'bg-indigo-50',
      iconColor: 'text-indigo-600',
      action: () => onNavigate?.('my-matches'),
    },
    {
      label: 'My challenges',
      subtitle: 'Lone Wolf & Clash Squad 1v1–4v4',
      icon: Swords,
      iconBg: 'bg-orange-50',
      iconColor: 'text-orange-600',
      action: () => onNavigate?.('challenges'),
    },
    {
      label: 'Leaderboard',
      subtitle: 'Top players & season winners',
      icon: Trophy,
      iconBg: 'bg-amber-50',
      iconColor: 'text-amber-600',
      action: () => onNavigate?.('leaderboard'),
    },
    {
      label: 'Refer & Earn',
      subtitle: `Invite Code: ${user.referralCode}`,
      icon: Gift,
      iconBg: 'bg-rose-50',
      iconColor: 'text-rose-600',
      action: () => onNavigate?.('earn'),
    },
  ];

  const accountRows: MenuItemDef[] = [
    ...(isAdmin && onOpenAdmin
      ? [
          {
            label: 'Admin Panel',
            subtitle: 'Manage tournaments, rates, deposits & ID sellers',
            icon: ShieldCheck,
            iconBg: 'bg-emerald-100',
            iconColor: 'text-emerald-700',
            badge: 'Admin',
            action: onOpenAdmin,
          },
        ]
      : []),
    {
      label: 'Notifications',
      subtitle: unreadIds.length > 0 ? `${unreadIds.length} unread alerts` : 'Room updates & announcements',
      icon: Bell,
      iconBg: 'bg-amber-50',
      iconColor: 'text-amber-600',
      action: () => {
        const el = document.getElementById('me-notifications-section');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      label: 'Announcements & Rules',
      subtitle: 'Match proof policy & fair play guide',
      icon: Megaphone,
      iconBg: 'bg-orange-50',
      iconColor: 'text-orange-600',
      action: () => onNavigate?.('rules'),
    },
    {
      label: 'Contact us',
      subtitle: 'Customer support & help desk',
      icon: Headphones,
      iconBg: 'bg-blue-50',
      iconColor: 'text-[#1D6FEB]',
      action: () => onNavigate?.('support'),
    },
    {
      label: 'About us',
      icon: Info,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-600',
      action: () => onNavigate?.('about'),
    },
    {
      label: 'Terms & rules',
      icon: FileText,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-600',
      action: () => onNavigate?.('terms'),
    },
    {
      label: 'App Tutorial',
      icon: BookOpen,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-600',
      action: () => onNavigate?.('rules'),
    },
    {
      label: 'Share App',
      icon: Share2,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-600',
      action: handleShareApp,
    },
  ];

  const renderGroupCard = (title: string, items: MenuItemDef[], extraBottom?: React.ReactNode) => (
    <div className="space-y-2">
      <div className="px-1 text-xs font-extrabold uppercase tracking-wider text-slate-400">
        {title}
      </div>
      <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 divide-y divide-blue-500/10 overflow-hidden">
        {items.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.label}
              type="button"
              onClick={row.action}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/25 text-blue-400 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white truncate">{row.label}</span>
                    {row.badge && (
                      <span className="text-[10px] font-extrabold text-emerald-400 uppercase">
                        {row.badge}
                      </span>
                    )}
                  </div>
                  {row.subtitle && (
                    <div className="text-xs text-slate-400 truncate mt-0.5">{row.subtitle}</div>
                  )}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          );
        })}
        {extraBottom}
      </div>
    </div>
  );

  return (
    <div className="space-y-5 pb-6">
      {/* Top Profile Card */}
      <div className="rounded-3xl bg-[#0C1520] border border-cyan-500/25 p-5 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <AvatarImg src={user.avatarUrl} alt={user.ffName} sizeClass="w-16 h-16 shrink-0 border-cyan-500/35" />
              <label
                aria-label="Upload profile photo"
                title="Change your profile photo"
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-cyan-500 hover:bg-cyan-400 text-[#060B11] border-2 border-[#0C1520] flex items-center justify-center cursor-pointer shadow"
              >
                <Camera className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingAvatar}
                  onChange={(e) => void handleAvatarUpload(e, true)}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-extrabold text-white truncate">{user.ffName}</h1>
                {user.verified && (
                  <span className="inline-flex items-center gap-1 text-emerald-400 text-[11px] font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified
                  </span>
                )}
              </div>
              <div className="text-xs font-medium text-slate-300 mt-0.5 truncate">
                {user.name} · <span className="font-mono text-slate-400">UID {user.ffUid}</span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5 truncate">{user.email}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowEditProfile((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-[#101C33] hover:bg-[#17284A] border border-blue-500/25 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-4 border-t border-blue-500/15 text-center">
          <div className="rounded-2xl bg-[#070B14] border border-blue-500/15 py-3 px-2">
            <div className="text-lg sm:text-xl font-extrabold text-white tabular-nums">
              {user.matchesPlayed}
            </div>
            <div className="text-[11px] font-medium text-slate-400 mt-0.5">Matches</div>
          </div>
          <div className="rounded-2xl bg-[#070B14] border border-blue-500/15 py-3 px-2">
            <div className="text-lg sm:text-xl font-extrabold text-blue-400 tabular-nums">
              {user.totalKills}
            </div>
            <div className="text-[11px] font-medium text-slate-400 mt-0.5">Total Kills</div>
          </div>
          <div className="rounded-2xl bg-[#070B14] border border-blue-500/15 py-3 px-2">
            <div className="text-lg sm:text-xl font-extrabold text-emerald-400 tabular-nums">
              {formatMoney(user.totalEarnings, currency)}
            </div>
            <div className="text-[11px] font-medium text-slate-400 mt-0.5">Total Won</div>
          </div>
        </div>
      </div>

      <PWAInstallButton variant="menu-row" apkUrl={apkUrl} />

      {(user.warningCount || 0) > 0 && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 px-4 py-3.5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-0.5">
            <div className="font-extrabold text-amber-200">
              Admin Account Warning ({user.warningCount} {user.warningCount === 1 ? 'warning' : 'warnings'})
            </div>
            {user.lastWarning && <div className="text-amber-100/90">{user.lastWarning}</div>}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {showEditProfile && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-[#0B1220] border border-blue-500/30 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-white">Edit Profile &amp; Free Fire ID</h3>
            <button
              type="button"
              onClick={() => setShowEditProfile(false)}
              className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-300 mb-2">
              Profile Photo
            </span>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <AvatarImg src={avatarUrl} alt="Selected avatar" sizeClass="w-14 h-14 border-cyan-400/50" />
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#060B11] text-xs font-extrabold cursor-pointer">
                <Camera className="w-4 h-4" />
                {uploadingAvatar ? 'Uploading...' : 'Upload Own Photo'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingAvatar}
                  onChange={(e) => void handleAvatarUpload(e, false)}
                  className="sr-only"
                />
              </label>
            </div>
            <span className="block text-[11px] text-slate-400 mb-1.5">Or pick a preset avatar:</span>
            <div className="flex flex-wrap items-center gap-2.5">
              {avatarPresets.map((preset, idx) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAvatarUrl(preset)}
                  className={`rounded-xl p-0.5 border-2 transition-colors cursor-pointer ${
                    avatarUrl === preset
                      ? 'border-cyan-400'
                      : 'border-transparent hover:border-cyan-500/40'
                  }`}
                  aria-label={`Select avatar ${idx + 1}`}
                >
                  <AvatarImg src={preset} alt={`Avatar preset ${idx + 1}`} sizeClass="w-11 h-11" />
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-300 mb-1">
                Display Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-300 mb-1">
                Phone Number
              </label>
              <input
                id="prof-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="prof-uid" className="block text-xs font-semibold text-slate-300 mb-1">
                Free Fire UID
              </label>
              <input
                id="prof-uid"
                type="text"
                required
                value={ffUid}
                onChange={(e) => setFfUid(e.target.value)}
                className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3.5 py-2 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label htmlFor="prof-ign" className="block text-xs font-semibold text-slate-300 mb-1">
                Free Fire Name (IGN)
              </label>
              <input
                id="prof-ign"
                type="text"
                required
                value={ffName}
                onChange={(e) => setFfName(e.target.value)}
                className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-bio" className="block text-xs font-semibold text-slate-300 mb-1">
              Player Role &amp; Bio
            </label>
            <textarea
              id="prof-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          {renderGroupCard('Money', moneyRows)}
          {renderGroupCard('Games', gameRows)}
          {renderGroupCard(
            'Account',
            accountRows,
            <>
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/25 text-cyan-400 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-white block">Push Notification</span>
                    <span className="text-[11px] text-slate-400">
                      {getNotificationPermission() === 'denied'
                        ? 'Blocked in browser settings'
                        : pushEnabled
                          ? 'Active on this device'
                          : 'Tap to allow Room ID & match alerts'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={pushEnabled}
                  onClick={async () => {
                    if (pushEnabled) {
                      setPushEnabled(false);
                      return;
                    }
                    const res = await requestNotificationPermission();
                    const granted = res === 'granted';
                    setPushEnabled(granted);
                    if (granted) {
                      void showDeviceNotification({
                        title: 'Tornado Np Alerts Enabled',
                        body: 'Room IDs, match updates & announcements will appear here.',
                        tag: 'tornado-profile-push-on',
                        url: '/',
                      });
                    } else if (res === 'denied') {
                      setError('Notifications are blocked. Enable them in your phone/browser site settings.');
                    }
                  }}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                    pushEnabled ? 'bg-cyan-500' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      pushEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/25 text-red-400 flex items-center justify-center shrink-0">
                  <LogOut className="w-4 h-4" />
                </div>
                <span className="text-sm font-extrabold text-red-400">Log out</span>
              </button>
            </>
          )}
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div
            id="me-notifications-section"
            className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-blue-400" />
                Notifications {unreadIds.length > 0 && `(${unreadIds.length})`}
              </h3>
              {unreadIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs font-bold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
            </div>

            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400">No notifications yet.</p>
              ) : (
                notifications.map((n) => {
                  const isUnread = !n.readBy.includes(user.id);
                  return (
                    <div
                      key={n.id}
                      className={`p-3 rounded-xl border ${
                        isUnread
                          ? 'bg-blue-600/15 border-blue-500/40'
                          : 'bg-[#070B14] border-blue-500/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{n.title}</span>
                        <span className="text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1">{n.message}</p>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-400" />
                Account Security
              </h3>
              <span className="text-[11px] font-bold uppercase text-emerald-400">
                {firebaseUser?.emailVerified || firebaseUser?.phoneNumber ? 'Verified' : 'Standard'}
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-[#070B14] border border-blue-500/15 px-3 py-2.5">
                <span className="text-slate-400">Sign-In Method</span>
                <span className="font-bold text-white">Google Account</span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-[#070B14] border border-blue-500/15 px-3 py-2.5">
                <span className="text-slate-400">Email Verification</span>
                <span className={firebaseUser?.emailVerified ? 'font-bold text-emerald-400' : 'font-bold text-amber-300'}>
                  {firebaseUser?.emailVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-[#070B14] border border-blue-500/15 px-3 py-2.5">
                <span className="text-slate-400">Phone Linked</span>
                <span className="font-mono font-bold text-slate-200">
                  {firebaseUser?.phoneNumber || user.phone || 'Not linked'}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0B1220] border border-red-500/30 p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-extrabold text-red-400">Delete Account</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Permanently remove your profile, UID registration, and session access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteBox((v) => !v)}
                className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-bold border border-red-500/35 whitespace-nowrap cursor-pointer"
              >
                Delete
              </button>
            </div>

            {showDeleteBox && (
              <div className="pt-3 border-t border-red-500/20 space-y-2.5">
                <label htmlFor="delete-confirm" className="block text-xs text-slate-300">
                  Type <span className="font-mono font-bold text-red-400">DELETE</span> to confirm:
                </label>
                <div className="flex gap-2">
                  <input
                    id="delete-confirm"
                    type="text"
                    value={confirmDeleteText}
                    onChange={(e) => setConfirmDeleteText(e.target.value)}
                    placeholder="DELETE"
                    className="flex-1 rounded-xl bg-[#070B14] border border-red-500/30 px-3 py-2 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Confirm
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
