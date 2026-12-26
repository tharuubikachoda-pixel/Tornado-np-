import { useState, type FormEvent } from 'react';
import { LifeBuoy, MessageSquare, Send } from 'lucide-react';
import { formatDateTime } from '../lib/api';
import { createSupportTicket, replyToTicket } from '../lib/firestoreService';
import type { AppSettings, SupportTicket, User } from '../shared/types';

interface SupportAndInfoViewProps {
  initialSection?: 'tickets' | 'rules' | 'about' | 'privacy' | 'terms';
  user: User | null;
  settings: AppSettings;
  tickets: SupportTicket[];
  onRefresh: () => Promise<void>;
  onOpenAuth: () => void;
}

export function SupportAndInfoView({
  initialSection = 'tickets',
  user,
  settings,
  tickets,
  onRefresh,
  onOpenAuth,
}: SupportAndInfoViewProps) {
  const [section, setSection] = useState<'tickets' | 'rules' | 'about' | 'privacy' | 'terms'>(
    initialSection
  );
  const [category, setCategory] = useState('Tournament & Room');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await createSupportTicket({ user, category, subject, message });
      setSubject('');
      setMessage('');
      setNotice('Support ticket created. An administrator will reply shortly.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit ticket.');
    } finally {
      setLoading(false);
    }
  };

  const handleReply = async (ticket: SupportTicket) => {
    if (!user) return;
    const msg = (replyText[ticket.id] || '').trim();
    if (!msg) return;
    try {
      await replyToTicket(ticket, 'user', user.name, msg);
      setReplyText((prev) => ({ ...prev, [ticket.id]: '' }));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reply.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Customer Support &amp; Platform Policies</h1>
        <p className="text-sm text-slate-400">
          Open support tickets (10 AM – 10 PM daily response) or review official room rules, privacy policy, and terms.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#181030] rounded-2xl border border-violet-300/15">
        {[
          { id: 'tickets', label: 'Support Tickets' },
          { id: 'rules', label: 'Rules & Guidelines' },
          { id: 'about', label: 'About Us' },
          { id: 'privacy', label: 'Privacy Policy' },
          { id: 'terms', label: 'Terms & Conditions' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id as typeof section)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
              section === tab.id ? 'bg-[#2563EB] text-white' : 'text-violet-300 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'tickets' && settings.aiSupportEnabled !== false && (
        <div className="rounded-2xl bg-[#181030] border border-sky-500/25 p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-white text-sm">
              {settings.aiSupportBotName || `${settings.platformName} Support Desk`}
            </div>
            <span className="text-[11px] font-semibold text-sky-300">
              {settings.aiSupportHours || '10:00 AM – 10:00 PM NPT'}
            </span>
          </div>
          <p className="text-xs text-violet-200/90 leading-relaxed">
            {settings.aiSupportGreeting || 'Check quick answers below or open a ticket for our team.'}
          </p>
          {settings.aiSupportFaq && (
            <div className="rounded-xl bg-[#110B24] border border-violet-300/15 p-3 text-xs text-violet-100/85 whitespace-pre-line leading-relaxed">
              {settings.aiSupportFaq}
            </div>
          )}
        </div>
      )}

      {section === 'tickets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateTicket}
            className="lg:col-span-5 rounded-2xl bg-[#181030] border border-violet-300/15 p-6 space-y-4 self-start"
          >
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-5 h-5 text-blue-400" />
              <h2 className="text-lg font-extrabold text-white">Create Support Ticket</h2>
            </div>
            <p className="text-xs text-violet-300/80">
              Helpdesk Email: <span className="text-white font-semibold">{settings.supportEmail}</span>
            </p>

            {error && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                {notice}
              </div>
            )}

            <div>
              <label htmlFor="tkt-cat" className="block text-xs font-medium text-violet-200 mb-1">
                Issue Category
              </label>
              <select
                id="tkt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white"
              >
                <option value="Tournament & Room">Tournament &amp; Room</option>
                <option value="Wallet & Deposit">eSewa / Khalti / IME Deposit</option>
                <option value="Withdrawal Payout">Withdrawal Payout</option>
                <option value="Refund Request">Refund Request</option>
                <option value="Custom Diamond Package">Custom Diamond Package</option>
                <option value="Cheater / Dispute Report">Cheater / Dispute Report</option>
                <option value="Account & UID">Account &amp; UID</option>
              </select>
            </div>
            <div>
              <label htmlFor="tkt-subject" className="block text-xs font-medium text-violet-200 mb-1">
                Subject
              </label>
              <input
                id="tkt-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your issue"
                className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label htmlFor="tkt-msg" className="block text-xs font-medium text-violet-200 mb-1">
                Message
              </label>
              <textarea
                id="tkt-msg"
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Include match name, eSewa/Khalti ref ID, or UID details..."
                className="w-full rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm"
            >
              {user ? (loading ? 'Submitting...' : 'Submit Ticket') : 'Sign In to Submit Ticket'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-amber-400" />
              My Support Tickets
            </h2>
            {!user ? (
              <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-8 text-center text-sm text-violet-300/75">
                Sign in to view and reply to your support tickets.
              </div>
            ) : tickets.length === 0 ? (
              <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-8 text-center text-sm text-violet-300/75">
                You have no support tickets yet.
              </div>
            ) : (
              tickets.map((tkt) => (
                <div
                  key={tkt.id}
                  className="rounded-2xl bg-[#181030] border border-violet-300/15 p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-violet-300/75">
                        {tkt.category} · Updated {formatDateTime(tkt.updatedAt)}
                      </div>
                      <h3 className="text-base font-bold text-white">{tkt.subject}</h3>
                    </div>
                    <span
                      className={`text-xs font-bold uppercase ${
                        tkt.status === 'resolved'
                          ? 'text-emerald-400'
                          : tkt.status === 'in_progress'
                            ? 'text-sky-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {tkt.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="space-y-2 border-t border-violet-300/15 pt-3">
                    {tkt.replies.map((rep) => (
                      <div
                        key={rep.id}
                        className={`p-3 rounded-xl text-xs ${
                          rep.senderRole === 'admin'
                            ? 'bg-blue-500/10 border border-blue-500/25 text-white'
                            : 'bg-[#110B24] border border-violet-300/15 text-violet-200'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold mb-1">
                          <span>
                            {rep.senderName} ({rep.senderRole === 'admin' ? 'Admin' : 'You'})
                          </span>
                          <span className="text-violet-300/60 font-normal">
                            {formatDateTime(rep.createdAt)}
                          </span>
                        </div>
                        <p>{rep.message}</p>
                      </div>
                    ))}
                  </div>

                  {tkt.status !== 'resolved' && (
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        aria-label={`Reply to ${tkt.subject}`}
                        value={replyText[tkt.id] || ''}
                        onChange={(e) =>
                          setReplyText((prev) => ({ ...prev, [tkt.id]: e.target.value }))
                        }
                        placeholder="Write a follow-up reply..."
                        className="flex-1 rounded-xl bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleReply(tkt)}
                        className="px-3.5 py-2 rounded-xl bg-[#221846] hover:bg-[#2C2058] text-xs font-bold text-white border border-violet-300/15 inline-flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section !== 'tickets' && (
        <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-6 max-w-3xl space-y-3">
          <h2 className="text-xl font-extrabold text-white">
            {section === 'rules'
              ? 'Rules & Guidelines'
              : section === 'about'
                ? `About ${settings.platformName}`
                : section === 'privacy'
                  ? 'Privacy Policy'
                  : 'Terms & Conditions'}
          </h2>
          <p className="text-sm text-violet-100/85 leading-relaxed whitespace-pre-line">
            {section === 'rules'
              ? settings.rulesText
              : section === 'about'
                ? settings.aboutText
                : section === 'privacy'
                  ? settings.privacyText
                  : settings.termsText}
          </p>
        </div>
      )}
    </div>
  );
}
