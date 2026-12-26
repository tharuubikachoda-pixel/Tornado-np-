import { useState, type FormEvent } from 'react';
import { Bell, CheckCircle2, Send, Smartphone, Sparkles, Trash2 } from 'lucide-react';
import { formatDateTime } from '../../lib/api';
import { adminDeleteNotification, adminSendNotification } from '../../lib/firestoreService';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showDeviceNotification,
} from '../../lib/pushNotifications';
import type { NotificationItem, User } from '../../shared/types';

interface AdminPushNotificationsTabProps {
  users: User[];
  notifications: NotificationItem[];
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onRefresh: () => Promise<void>;
}

const QUICK_TEMPLATES: Array<{
  label: string;
  category: NotificationItem['category'];
  title: string;
  message: string;
}> = [
  {
    label: 'Winnings Paid',
    category: 'wallet',
    title: 'Winnings Paid! Next Match Open',
    message:
      'Match winners prize wallet ma credit bhaisakeko cha. Next match ko lagi fast slot join garnuhos!',
  },
  {
    label: 'Room ID Live',
    category: 'match',
    title: 'Custom Room ID & Pass Live!',
    message:
      'Tournament start hunu lagyo! Tornado Np kholera My Matches ma Room ID & Password hernuhos.',
  },
  {
    label: 'New Tournament',
    category: 'promo',
    title: 'New Tournament Registration Open!',
    message:
      'Naya Survival / Clash Squad match live bhayo. Slots chado fill hunxa — ahile join garnuhos!',
  },
  {
    label: 'Fair Play Alert',
    category: 'system',
    title: 'Important Rule Reminder',
    message:
      'Emulator, hacking, wa teaming gareko bhetiyema bina refund disqualify garinecha. Fair play garnuhos.',
  },
];

export function AdminPushNotificationsTab({
  users,
  notifications,
  onNotify,
  onError,
  onRefresh,
}: AdminPushNotificationsTabProps) {
  const [target, setTarget] = useState('all');
  const [category, setCategory] = useState<NotificationItem['category']>('match');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const handleApplyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setCategory(tpl.category);
    setTitle(tpl.title);
    setMessage(tpl.message);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      onError('Enter both notification title and message.');
      return;
    }
    setSending(true);
    try {
      await adminSendNotification({
        userId: target,
        title: title.trim(),
        message: message.trim(),
        category,
      });
      setTitle('');
      setMessage('');
      onNotify(
        target === 'all'
          ? 'Push notification sent to all players!'
          : 'Push notification sent to selected player!'
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to send notification.');
    } finally {
      setSending(false);
    }
  };

  const handleTestOnDevice = async () => {
    setTesting(true);
    try {
      let perm = getNotificationPermission();
      if (perm === 'default') {
        perm = await requestNotificationPermission();
      }
      if (perm !== 'granted') {
        onError('Allow browser/app notification permission first to test on this phone.');
        return;
      }
      const ok = await showDeviceNotification({
        title: title.trim() || 'Tornado Np · Test Alert',
        body:
          message.trim() ||
          'Push notifications are working! Players will see alerts like this in their Notification Center.',
        tag: `admin-test-${Date.now()}`,
        url: '/',
      });
      if (ok) {
        onNotify('Test alert sent to this device Notification Center!');
      } else {
        onError('Your browser blocked displaying the notification.');
      }
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await adminDeleteNotification(id);
      onNotify('Notification removed.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete notification.');
    } finally {
      setDeletingId(null);
    }
  };

  const getUserLabel = (uid: string) => {
    if (uid === 'all') return 'All Players';
    const found = users.find((u) => u.id === uid);
    return found ? `${found.ffName} (${found.ffUid})` : uid.slice(0, 12);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="lg:col-span-7 rounded-2xl bg-[#0C1520] border border-cyan-500/20 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Bell className="w-5 h-5 text-cyan-400" />
                Send Push Notification
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Instant alerts appear inside player apps &amp; mobile Notification Center.
              </p>
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestOnDevice()}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/25 text-cyan-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Smartphone className="w-3.5 h-3.5" />
              {testing ? 'Testing...' : 'Test on Phone'}
            </button>
          </div>

          {/* Quick templates */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-400 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-cyan-400" />
              Quick Templates
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className="px-2.5 py-1 rounded-lg bg-[#060B11] hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-300">Send To</span>
              <select
                aria-label="Notification recipient"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3 py-2.5 text-sm text-white"
              >
                <option value="all">All Players (Broadcast)</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.ffName} ({u.ffUid})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-300">Category</span>
              <select
                aria-label="Notification category"
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationItem['category'])}
                className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3 py-2.5 text-sm text-white"
              >
                <option value="match">Match / Room Update</option>
                <option value="wallet">Winnings / Wallet</option>
                <option value="promo">Promo / New Match</option>
                <option value="system">System / Rule Alert</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-300">
              Title <span className="text-rose-400">*</span>
            </span>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 3:00 PM Survival Winnings Paid! Next match open"
              className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-300">
              Message <span className="text-rose-400">*</span>
            </span>
            <textarea
              rows={3}
              required
              maxLength={400}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the message players will see in their phone notification shade..."
              className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
            <span className="text-[11px] text-slate-500 block text-right">
              {message.length}/400
            </span>
          </label>

          <button
            type="submit"
            disabled={sending}
            className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 hover:from-cyan-400 hover:to-sky-300 text-[#060B11] font-extrabold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Sending...' : 'Send Push Notification'}
          </button>
        </form>

        {/* Live Mobile Notification Center Preview */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0C1520] border border-cyan-500/20 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-400">
              Phone Notification Preview
            </div>
            <div className="rounded-2xl bg-[#060B11] border border-white/10 p-4 space-y-3">
              <div className="text-[11px] text-slate-500 flex items-center justify-between">
                <span>Notification Center</span>
                <span>now</span>
              </div>
              <div className="rounded-xl bg-[#111C2A] border border-white/10 p-3.5 flex items-start gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Tornado Np"
                  className="w-9 h-9 rounded-lg object-cover shrink-0 border border-cyan-400/25"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-cyan-400 truncate">
                      Tornado Np · now
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white leading-snug break-words">
                    {title.trim() || '3:00 PM Survival Winnings Paid!'}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed break-words">
                    {message.trim() ||
                      'Winners prize wallet ma credit bhaisakeko cha. Next match join garnuhos!'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/20 p-3 text-[11px] text-cyan-100/90 leading-relaxed flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>
              Delivered live to players who tapped <strong>Allow</strong> notifications (installed
              app or open tab). Waking completely force-closed phones needs FCM/VAPID server push.
            </span>
          </div>
        </div>
      </div>

      {/* Sent History */}
      <div className="rounded-2xl bg-[#0C1520] border border-cyan-500/20 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white">
            Sent Notifications ({notifications.length})
          </h3>
        </div>
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No notifications sent yet.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {notifications.slice(0, 30).map((n) => (
              <div
                key={n.id}
                className="px-5 py-3.5 flex items-start justify-between gap-3 hover:bg-white/[0.02]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">{n.title}</span>
                    <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/25 text-cyan-300 text-[10px] font-bold uppercase">
                      {n.category}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      To: {getUserLabel(n.userId)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                  <div className="text-[11px] text-slate-500">{formatDateTime(n.createdAt)}</div>
                </div>
                <button
                  type="button"
                  disabled={deletingId === n.id}
                  onClick={() => void handleDelete(n.id)}
                  aria-label={`Delete notification ${n.title}`}
                  className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
