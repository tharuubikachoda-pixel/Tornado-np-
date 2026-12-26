import { useState } from 'react';
import { Check, Copy, Gift, Share2, Users } from 'lucide-react';
import { formatMoney } from '../lib/api';
import { SUPPORT_ESPORTS_BANNER } from '../lib/seedData';
import type { AppSettings, User } from '../shared/types';

interface EarnViewProps {
  user: User | null;
  settings: AppSettings;
  onOpenAuth: () => void;
  onNavigate: (tab: string) => void;
}

export function EarnView({ user, settings, onOpenAuth, onNavigate }: EarnViewProps) {
  const [copied, setCopied] = useState(false);
  const referralCode = user?.referralCode || 'NEPAL25';
  const cur = settings.currencySymbol;
  const shareMessage = `Join ${settings.platformName} Free Fire Tournaments & 1v1 Challenges! Use my invite code ${referralCode} to earn ${formatMoney(settings.referralBonus, cur)} bonus!`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(referralCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Refer &amp; Earn</h1>
        <p className="text-sm text-slate-400">
          Invite Free Fire squadmates and earn {formatMoney(settings.referralBonus, cur)} bonus rewards.
        </p>
      </div>

      {/* Promo Hero Banner (matches video 00:25 Earn screen) */}
      <div className="relative rounded-2xl overflow-hidden border border-blue-500/35 bg-[#15121A] min-h-[210px] flex items-end">
        <img
          src={SUPPORT_ESPORTS_BANNER}
          alt="Refer and Earn Tornado Np Rewards"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B090F] via-[#0B090F]/75 to-transparent" />
        <div className="relative z-10 p-6 space-y-2 max-w-xl">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-400">
            <Gift className="w-4 h-4" />
            Player Referral Program
          </span>
          <h2 className="text-2xl font-extrabold text-white">
            Earn {formatMoney(settings.referralBonus, cur)} Per Active Teammate
          </h2>
          <p className="text-xs sm:text-sm text-zinc-200">
            Share your personal invite code. When teammates link their Free Fire UID and enter matches, your reward credits directly.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-[#15121A] border border-white/10 p-6 space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Your Invite Code
          </div>
          <div className="rounded-xl bg-[#0B090F] border border-white/10 p-4 flex items-center justify-between gap-3">
            <span className="text-2xl font-mono font-extrabold tracking-widest text-amber-400">
              {user ? user.referralCode : 'SIGN IN'}
            </span>
            {user ? (
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy Code'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold"
              >
                Get Code
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareMessage)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Share on WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="flex-1 py-3 px-4 rounded-xl bg-[#1F1A26] hover:bg-[#2A2333] text-white text-xs font-bold border border-white/10 whitespace-nowrap"
            >
              Open Wallet
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#15121A] border border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-extrabold text-white">
            <Users className="w-5 h-5 text-blue-400" />
            <span>How Referral Rewards Work</span>
          </div>
          <ol className="space-y-3 text-xs sm:text-sm text-zinc-300 list-decimal list-inside">
            <li>Copy your invite code above and send it to your Free Fire squadmates.</li>
            <li>Teammate creates an account and enters your code during Free Fire UID registration.</li>
            <li>Track referral bonuses directly inside your Wallet History ledger.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
