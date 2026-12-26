import { useEffect, useState, type FormEvent } from 'react';
import { signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { ShieldCheck, X } from 'lucide-react';
import { auth, googleProvider, formatAuthError } from '../lib/firebase';
import { createPlayerProfile } from '../lib/firestoreService';

interface AuthModalProps {
  open: boolean;
  firebaseUser: FirebaseUser | null;
  needsProfileSetup: boolean;
  onClose: () => void;
  onRegistered: () => void;
}

export function AuthModal({
  open,
  firebaseUser,
  needsProfileSetup,
  onClose,
  onRegistered,
}: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Complete Free Fire Profile state
  const [name, setName] = useState(firebaseUser?.displayName || '');
  const [phone, setPhone] = useState(firebaseUser?.phoneNumber || '');
  const [ffUid, setFfUid] = useState('');
  const [ffName, setFfName] = useState('');
  const [referralCode, setReferralCode] = useState('');

  useEffect(() => {
    if (firebaseUser) {
      if (firebaseUser.displayName && !name) setName(firebaseUser.displayName);
      if (firebaseUser.phoneNumber && !phone) setPhone(firebaseUser.phoneNumber);
    }
  }, [firebaseUser, name, phone]);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatAuthError(err, 'Google sign-in failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError('');

    const cleanUid = ffUid.trim();
    if (!/^[0-9]{6,16}$/.test(cleanUid)) {
      setError('Enter a valid Free Fire UID (6–16 digits).');
      return;
    }
    const cleanIgn = ffName.trim();
    if (!cleanIgn) {
      setError('Enter your Free Fire In-Game Name (IGN).');
      return;
    }

    setLoading(true);
    try {
      await createPlayerProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        name: name.trim() || firebaseUser.displayName || 'Player',
        phone: phone.trim(),
        ffUid: cleanUid,
        ffName: cleanIgn,
        referralCode: referralCode.trim(),
      });
      onRegistered();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save player profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    await signOut(auth);
    setError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-extrabold text-slate-900">
              {needsProfileSetup ? 'Complete Free Fire Profile' : 'Sign In to Tornado Np'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {needsProfileSetup
                ? 'Link your Free Fire UID & IGN to join tournaments and challenges.'
                : 'Continue securely with your Google account.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {!needsProfileSetup ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#FBF1E8] border border-orange-200/70 p-4 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-sm">
                  <ShieldCheck className="w-5 h-5 text-orange-600" />
                </div>
                <div className="text-xs text-slate-700 leading-relaxed">
                  <div className="font-bold text-slate-900 mb-0.5">Google Sign-In Only</div>
                  Fast, verified, one-tap login protects your wallet balance, diamond orders, and tournament slots.
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full py-3.5 px-4 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-3 transition"
              >
                <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                </span>
                <span>{loading ? 'Connecting to Google...' : 'Continue with Google'}</span>
              </button>

              <p className="text-[11px] text-center text-slate-500">
                By continuing, you agree to Tornado Np fair-play custom room rules and wallet policy.
              </p>
            </div>
          ) : (
            <form onSubmit={handleCompleteProfile} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                <div className="truncate text-slate-600">
                  Signed in as <span className="font-bold text-slate-900">{firebaseUser?.email}</span>
                </div>
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="text-blue-600 font-bold whitespace-nowrap hover:underline"
                >
                  Switch
                </button>
              </div>

              <div>
                <label htmlFor="setup-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="setup-uid" className="block text-xs font-semibold text-slate-700 mb-1">
                    Free Fire UID
                  </label>
                  <input
                    id="setup-uid"
                    type="text"
                    required
                    value={ffUid}
                    onChange={(e) => setFfUid(e.target.value.replace(/\D/g, '').slice(0, 16))}
                    placeholder="1940228715"
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="setup-ign" className="block text-xs font-semibold text-slate-700 mb-1">
                    Free Fire IGN
                  </label>
                  <input
                    id="setup-ign"
                    type="text"
                    required
                    value={ffName}
                    onChange={(e) => setFfName(e.target.value)}
                    placeholder="NP_Striker"
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="setup-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    id="setup-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="setup-ref" className="block text-xs font-semibold text-slate-700 mb-1">
                    Referral Code (Optional)
                  </label>
                  <input
                    id="setup-ref"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="ADDA25"
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm transition"
              >
                {loading ? 'Saving Profile...' : 'Save & Enter Arena'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
