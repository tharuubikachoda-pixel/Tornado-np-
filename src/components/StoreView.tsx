import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Award,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Gem,
  Heart,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Trophy,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import {
  buyMarketListing,
  createSupportTicket,
  fetchMarketListingPhotos,
  purchaseTopupOrder,
  submitSellListing,
  verifyFreeFireUid,
  type FreeFireUidLookupResult,
} from '../lib/firestoreService';
import { compressImageFileToDataUrl } from '../lib/imageUtils';
import { calculateDiamondsPrice, calculateEscrowPayout, getTotalUserBalance } from '../shared/rules';
import type {
  AppSettings,
  MarketListing,
  MarketOrder,
  TopupOrder,
  TopupPackage,
  User,
} from '../shared/types';
import { BannerImg } from './AvatarImg';

interface StoreViewProps {
  user: User | null;
  settings: AppSettings;
  packages: TopupPackage[];
  topupOrders: TopupOrder[];
  listings: MarketListing[];
  marketOrders: MarketOrder[];
  initialSubTab?: 'topup' | 'buysell';
  onRefresh?: () => Promise<void>;
  onOpenAuth: () => void;
}

const MAX_SELL_PHOTOS = 20;
const RECENT_UIDS_STORAGE_KEY = 'tornado_np_recent_uids';

function readRecentUids(userUid?: string): string[] {
  const list: string[] = [];
  if (userUid && /^[0-9]{6,16}$/.test(userUid)) list.push(userUid);
  try {
    const raw = window.localStorage.getItem(RECENT_UIDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const clean = String(item || '').trim();
          if (/^[0-9]{6,16}$/.test(clean) && !list.includes(clean)) {
            list.push(clean);
          }
        }
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return list.slice(0, 5);
}

function saveRecentUid(uid: string): string[] {
  const clean = uid.trim();
  if (!/^[0-9]{6,16}$/.test(clean)) return readRecentUids();
  const next = [clean, ...readRecentUids().filter((u) => u !== clean)].slice(0, 5);
  try {
    window.localStorage.setItem(RECENT_UIDS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write failures
  }
  return next;
}

export function StoreView({
  user,
  settings,
  packages,
  topupOrders,
  listings,
  marketOrders,
  initialSubTab = 'topup',
  onRefresh,
  onOpenAuth,
}: StoreViewProps) {
  const [subTab, setSubTab] = useState<'topup' | 'buysell'>(initialSubTab);
  const [selectedPkg, setSelectedPkg] = useState<TopupPackage | null>(null);
  const [topupUid, setTopupUid] = useState(user?.ffUid || '');
  const [topupName, setTopupName] = useState(user?.ffName || '');
  const [ignConfirmed, setIgnConfirmed] = useState(false);
  const [recentUids, setRecentUids] = useState<string[]>(() => readRecentUids(user?.ffUid));

  // Explicit UID Verification state
  const [verifyingUid, setVerifyingUid] = useState(false);
  const [uidVerifyState, setUidVerifyState] = useState<
    | (FreeFireUidLookupResult & {
        checkedUid: string;
        valid: boolean;
        message: string;
      })
    | null
  >(null);

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customDiamonds, setCustomDiamonds] = useState('500');
  const [customUid, setCustomUid] = useState(user?.ffUid || '');
  const [customIgn, setCustomIgn] = useState(user?.ffName || '');
  const [customNote, setCustomNote] = useState('');

  const [selectedListing, setSelectedListing] = useState<MarketListing | null>(null);
  const [buyerContact, setBuyerContact] = useState(user?.phone || user?.email || '');

  // ID Sell 20-photo uploader state
  const [showSellForm, setShowSellForm] = useState(false);
  const [sellTitle, setSellTitle] = useState('');
  const [sellLevel, setSellLevel] = useState('65');
  const [sellRank, setSellRank] = useState('Heroic');
  const [sellEvos, setSellEvos] = useState('');
  const [sellUidMasked, setSellUidMasked] = useState('');
  const [sellPrice, setSellPrice] = useState('1500');
  const [sellDesc, setSellDesc] = useState('');
  const [sellPhotos, setSellPhotos] = useState<string[]>([]);
  const [compressingPhotos, setCompressingPhotos] = useState(false);

  // Photo Gallery Modal state
  const [galleryListing, setGalleryListing] = useState<MarketListing | null>(null);
  const [galleryPhotos, setGalleryPhotos] = useState<string[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const cur = settings.currencySymbol || 'Rs. ';
  const commissionFlat = settings.marketCommissionFlat ?? 50;
  const ratePer100 = settings.diamondRatePer100 ?? 125;
  const activePackages = packages.filter((p) => p.active).sort((a, b) => a.order - b.order);
  const availableListings = listings.filter((l) => l.status === 'available');
  const myListings = user ? listings.filter((l) => l.sellerId === user.id) : [];

  const sellEstimate = calculateEscrowPayout(Number(sellPrice) || 0, commissionFlat);
  const customQuote = calculateDiamondsPrice(Number(customDiamonds) || 0, ratePer100);

  const handleVerifyUid = async (overrideUid?: string) => {
    const cleanUid = (overrideUid ?? topupUid ?? '').trim();
    if (overrideUid) setTopupUid(cleanUid);
    setError('');
    setVerifyingUid(true);
    try {
      const res = await verifyFreeFireUid(cleanUid);
      if (!res.validFormat) {
        setUidVerifyState({
          ...res,
          checkedUid: cleanUid,
          valid: false,
          message: 'Enter a valid Free Fire UID (6–16 digits only).',
        });
        return;
      }
      setRecentUids(saveRecentUid(cleanUid));
      if (res.foundPlayer && res.ffName) {
        setTopupName(res.ffName);
        setIgnConfirmed(true);
        setUidVerifyState({
          ...res,
          checkedUid: cleanUid,
          valid: true,
          message: `Verified Player Match: ${res.ffName}`,
        });
      } else {
        setUidVerifyState({
          ...res,
          checkedUid: cleanUid,
          valid: true,
          message: 'UID format valid. Confirm your exact IGN for manual delivery.',
        });
      }
    } finally {
      setVerifyingUid(false);
    }
  };

  const handlePlaceTopup = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!selectedPkg) return;
    if (!/^[0-9]{6,16}$/.test(topupUid.trim())) {
      setError('Enter a valid Free Fire UID (6–16 digits only).');
      return;
    }
    if (!topupName.trim()) {
      setError('Enter your Free Fire In-Game Name (IGN) before ordering.');
      return;
    }
    if (!ignConfirmed) {
      setError('Please verify your UID and confirm your IGN before placing the order.');
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const cleanUid = (topupUid || user.ffUid).trim();
      const verifiedMatch = Boolean(
        uidVerifyState && uidVerifyState.checkedUid === cleanUid && uidVerifyState.valid
      );
      await purchaseTopupOrder({
        pkg: selectedPkg,
        user,
        ffUid: cleanUid,
        ffName: topupName.trim() || user.ffName,
        uidVerified: verifiedMatch,
      });
      setRecentUids(saveRecentUid(cleanUid));
      setNotice(
        `Topup order placed for ${selectedPkg.diamonds} Diamonds to UID ${cleanUid}.`
      );
      setSelectedPkg(null);
      setIgnConfirmed(false);
      setUidVerifyState(null);
      await onRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place topup order.');
    } finally {
      setBusy(false);
    }
  };

  const handleCustomRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await createSupportTicket({
        user,
        category: 'Custom Diamond Package',
        subject: `Custom ${customDiamonds} Diamonds Request (UID ${customUid || user.ffUid})`,
        message: `Requested Diamonds: ${customDiamonds}\nEstimated at ${cur}${ratePer100}/100: ${cur}${customQuote}\nFree Fire UID: ${customUid || user.ffUid}\nIGN: ${customIgn || user.ffName}\nNotes: ${customNote || 'Please confirm quote and delivery time.'}`,
      });
      setNotice('Custom diamond package request sent to Admin! Track updates under Support Tickets.');
      setShowCustomForm(false);
      setCustomNote('');
      await onRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit custom request.');
    } finally {
      setBusy(false);
    }
  };

  const handleSellPhotosChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const remaining = MAX_SELL_PHOTOS - sellPhotos.length;
    if (remaining <= 0) {
      setError(`Maximum ${MAX_SELL_PHOTOS} photos allowed per ID listing.`);
      e.target.value = '';
      return;
    }
    const batchFiles = files.slice(0, remaining);
    setError('');
    setCompressingPhotos(true);
    try {
      const next: string[] = [];
      for (const file of batchFiles) {
        const compressed = await compressImageFileToDataUrl(file, 320, 0.58);
        next.push(compressed);
      }
      setSellPhotos((prev) => [...prev, ...next].slice(0, MAX_SELL_PHOTOS));
      if (files.length > remaining) {
        setNotice(`Added ${next.length} photos (limit is ${MAX_SELL_PHOTOS} photos max).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process one or more photos.');
    } finally {
      setCompressingPhotos(false);
      e.target.value = '';
    }
  };

  const openPhotoGallery = async (listing: MarketListing) => {
    setGalleryListing(listing);
    setGalleryIndex(0);
    setGalleryPhotos(listing.imageUrl ? [listing.imageUrl] : []);
    setGalleryLoading(true);
    try {
      const loaded = await fetchMarketListingPhotos(listing.id);
      if (loaded.length > 0) {
        setGalleryPhotos(loaded.map((p) => p.imageUrl));
      }
    } finally {
      setGalleryLoading(false);
    }
  };

  const handleBuyListing = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!selectedListing) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await buyMarketListing({
        listing: selectedListing,
        user,
        buyerContact,
      });
      setNotice(
        `Escrow order created for "${selectedListing.title}". Admin will contact ${buyerContact} to finalize handover.`
      );
      setSelectedListing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to purchase ID.');
    } finally {
      setBusy(false);
    }
  };

  const handleSellSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await submitSellListing({
        user,
        title: sellTitle,
        ffLevel: Number(sellLevel),
        rankTier: sellRank,
        evoGuns: sellEvos,
        uidMasked: sellUidMasked,
        price: Number(sellPrice),
        description: sellDesc,
        photos: sellPhotos,
      });
      setNotice(
        `Listing submitted with ${sellPhotos.length} photo(s) for admin verification before going live.`
      );
      setShowSellForm(false);
      setSellTitle('');
      setSellEvos('');
      setSellUidMasked('');
      setSellDesc('');
      setSellPhotos([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit listing.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Gem className="w-6 h-6 text-blue-400" />
            Diamond Topup &amp; ID Buy/Sell
          </h1>
          <p className="text-sm text-slate-400">
            Verify Free Fire UID for topup · Flat {formatMoney(commissionFlat, cur)} app commission on ID trades.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#0B1220] border border-blue-500/25 self-start">
          <button
            type="button"
            onClick={() => {
              setSubTab('topup');
              setError('');
              setNotice('');
            }}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'topup' ? 'bg-[#2563EB] text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Gem className="w-3.5 h-3.5" />
            Diamond Topup
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('buysell');
              setError('');
              setNotice('');
            }}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'buysell' ? 'bg-[#2563EB] text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            ID Buy &amp; Sell
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-sm text-red-200 font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-sm text-emerald-200 font-medium">
          {notice}
        </div>
      )}

      {subTab === 'topup' && (
        <div className="space-y-6">
          {settings.enableTopup === false ? (
            <div className="rounded-2xl bg-[#15121A] border border-white/10 p-8 text-center text-sm text-zinc-400">
              Diamond Topup Store is currently paused by administrators.
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-[#FBF1E8] border border-orange-200/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800">
                <span className="font-bold">
                  Current Rate: <span className="font-mono text-[#EA580C]">{formatMoney(ratePer100, cur)} / 100 Diamonds</span>
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <ShieldCheck className="w-4 h-4" />
                  UID Verification Enabled
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {activePackages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="rounded-2xl bg-[#15121A] border border-white/10 hover:border-blue-500/50 p-5 flex flex-col justify-between gap-4 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                          {pkg.badge || 'Topup'}
                        </span>
                        <Gem className="w-4 h-4 text-sky-400" />
                      </div>
                      <h2 className="text-lg font-extrabold text-white">{pkg.title}</h2>
                      <div className="text-xs text-emerald-400 font-semibold">
                        {pkg.diamonds} Diamonds · {pkg.bonusLabel || 'Direct UID'}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                      <div className="text-lg font-extrabold text-white font-mono tabular-nums">
                        {formatMoney(pkg.price, cur)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            onOpenAuth();
                            return;
                          }
                          setError('');
                          setTopupUid(user.ffUid);
                          setTopupName(user.ffName);
                          setRecentUids(readRecentUids(user.ffUid));
                          setIgnConfirmed(false);
                          setUidVerifyState(null);
                          setSelectedPkg(pkg);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-extrabold whitespace-nowrap"
                      >
                        Buy Topup
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-[#15121A] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-white">Need a Custom Diamond Package?</h3>
                  <p className="text-xs text-zinc-400">
                    Estimated rate: {formatMoney(ratePer100, cur)} per 100 Diamonds. Request custom packs directly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      onOpenAuth();
                      return;
                    }
                    setCustomUid(user.ffUid);
                    setCustomIgn(user.ffName);
                    setShowCustomForm((v) => !v);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#1F1A26] hover:bg-[#2A2333] text-white text-xs font-bold border border-white/15 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-sky-400" />
                  {showCustomForm ? 'Close Custom Form' : 'Request Custom Pack'}
                </button>
              </div>

              {showCustomForm && user && (
                <form
                  onSubmit={handleCustomRequest}
                  className="rounded-2xl bg-[#15121A] border border-sky-500/30 p-6 space-y-4 max-w-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-white">Custom Diamond Package Request</h3>
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      Est. {formatMoney(customQuote, cur)} ({cur}{ratePer100}/100)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="custom-dm" className="block text-xs text-zinc-300 mb-1">
                        Diamonds Needed
                      </label>
                      <input
                        id="custom-dm"
                        type="number"
                        min={25}
                        required
                        value={customDiamonds}
                        onChange={(e) => setCustomDiamonds(e.target.value)}
                        className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-uid" className="block text-xs text-zinc-300 mb-1">
                        Free Fire UID
                      </label>
                      <input
                        id="custom-uid"
                        type="text"
                        required
                        value={customUid}
                        onChange={(e) => setCustomUid(e.target.value.replace(/\D/g, '').slice(0, 16))}
                        className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-ign" className="block text-xs text-zinc-300 mb-1">
                        IGN Name
                      </label>
                      <input
                        id="custom-ign"
                        type="text"
                        required
                        value={customIgn}
                        onChange={(e) => setCustomIgn(e.target.value)}
                        className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    placeholder="Payment preference (eSewa/Khalti/Wallet), server region, or notes..."
                    className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 text-white font-extrabold text-xs disabled:opacity-50"
                  >
                    {busy ? 'Sending...' : 'Submit Custom Package Request'}
                  </button>
                </form>
              )}

              {selectedPkg && user && (() => {
                const walletAvailable = getTotalUserBalance(user);
                const insufficient = walletAvailable < selectedPkg.price;
                return (
                  <div
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Checkout ${selectedPkg.title}`}
                  >
                    <form
                      onSubmit={handlePlaceTopup}
                      className="w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#070B14] border border-blue-500/30 shadow-2xl overflow-hidden"
                    >
                      {/* Header */}
                      <div className="px-5 py-4 bg-[#0B1220] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-500/30 to-sky-400/20 border border-blue-400/40 flex items-center justify-center shrink-0">
                            <Gem className="w-6 h-6 text-sky-400" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-base font-extrabold text-white truncate">
                              Free Fire • {selectedPkg.title}
                            </h3>
                            <p className="text-xs font-semibold text-blue-300 font-mono tabular-nums">
                              {formatMoney(selectedPkg.price, cur)} • {selectedPkg.diamonds} Diamonds
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPkg(null)}
                          aria-label="Close checkout"
                          className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white shrink-0"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      {/* Scrollable body */}
                      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                        {/* Delivery & Game Tags */}
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200 font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              <Zap className="w-3.5 h-3.5 text-amber-400" />
                              Fast Delivery
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                              Manual Verification
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                            <span className="px-2.5 py-1 rounded-lg bg-[#0B1220] border border-blue-500/20 text-slate-300">
                              Game: <span className="text-white">Free Fire</span>
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-[#0B1220] border border-blue-500/20 text-blue-300">
                              {selectedPkg.diamonds} Diamonds
                            </span>
                            {selectedPkg.bonusLabel && (
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                                {selectedPkg.bonusLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        {error && (
                          <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 font-medium">
                            {error}
                          </div>
                        )}

                        {/* Step 1: Player Details & UID Verify */}
                        <div className="space-y-3">
                          <h4 className="text-sm font-extrabold text-blue-400">1. Player Details</h4>

                          <div className="space-y-1.5">
                            <label htmlFor="topup-uid" className="block text-xs font-semibold text-slate-200">
                              Free Fire Player UID (Numeric only)
                            </label>
                            <div className="flex gap-2">
                              <input
                                id="topup-uid"
                                type="text"
                                inputMode="numeric"
                                required
                                value={topupUid}
                                onChange={(e) => {
                                  setTopupUid(e.target.value.replace(/\D/g, '').slice(0, 16));
                                  setUidVerifyState(null);
                                }}
                                placeholder="e.g. 6951209815"
                                className="flex-1 min-w-0 rounded-xl bg-[#0B1220] border border-blue-500/25 focus:border-blue-500 focus:outline-none px-3.5 py-2.5 text-sm font-mono font-semibold text-white placeholder:text-slate-500"
                              />
                              <button
                                type="button"
                                onClick={() => handleVerifyUid()}
                                disabled={verifyingUid || !topupUid.trim()}
                                className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
                              >
                                <Search className="w-3.5 h-3.5" />
                                {verifyingUid ? 'Checking...' : 'Verify'}
                              </button>
                            </div>
                          </div>

                          {/* Recent UIDs */}
                          {recentUids.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-slate-400 mr-1">Recent UIDs:</span>
                              {recentUids.map((uidItem) => (
                                <button
                                  key={uidItem}
                                  type="button"
                                  onClick={() => handleVerifyUid(uidItem)}
                                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-semibold border transition-colors ${
                                    topupUid === uidItem
                                      ? 'bg-blue-600/25 border-blue-500/60 text-blue-200'
                                      : 'bg-[#0B1220] border-white/10 text-slate-300 hover:border-blue-500/40 hover:text-white'
                                  }`}
                                >
                                  {uidItem}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Verified Player Card */}
                          {uidVerifyState && !uidVerifyState.valid && (
                            <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-3 text-xs font-semibold text-red-200">
                              {uidVerifyState.message}
                            </div>
                          )}

                          {uidVerifyState && uidVerifyState.valid && uidVerifyState.foundPlayer && (
                            <div className="rounded-2xl bg-emerald-950/45 border border-emerald-500/40 p-4 space-y-3">
                              <div className="flex items-start gap-3">
                                <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
                                  <Check className="w-5 h-5 text-emerald-400" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                                      Verified Player
                                    </span>
                                    <span className="text-[11px] font-bold text-emerald-300">
                                      {uidVerifyState.liveSource === 'api' && uidVerifyState.region
                                        ? `Server: ${uidVerifyState.region}`
                                        : uidVerifyState.verifiedBadge
                                          ? 'Tornado Np ✓'
                                          : 'Registered'}
                                    </span>
                                  </div>
                                  <div className="text-base font-extrabold text-white truncate mt-0.5">
                                    {uidVerifyState.ffName}
                                  </div>
                                </div>
                              </div>

                              {uidVerifyState.liveSource === 'api' ? (
                                <div className="grid grid-cols-2 gap-2 text-[11px]">
                                  <div className="rounded-xl bg-[#070B14]/80 border border-white/10 px-3 py-2 flex items-center gap-1.5 text-slate-300">
                                    <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span>Level:</span>
                                    <span className="font-mono font-bold text-white">
                                      {uidVerifyState.level ? `Lv. ${uidVerifyState.level}` : '—'}
                                    </span>
                                  </div>
                                  <div className="rounded-xl bg-[#070B14]/80 border border-white/10 px-3 py-2 flex items-center gap-1.5 text-slate-300">
                                    <Heart className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                    <span className="font-mono font-bold text-white">
                                      {uidVerifyState.likes !== undefined
                                        ? uidVerifyState.likes.toLocaleString()
                                        : '—'}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="grid grid-cols-2 gap-2 text-[11px]">
                                  <div className="rounded-xl bg-[#070B14]/80 border border-white/10 px-3 py-2 flex items-center gap-1.5 text-slate-300">
                                    <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span>Wins:</span>
                                    <span className="font-mono font-bold text-white">
                                      {uidVerifyState.matchesWon ?? 0}
                                    </span>
                                  </div>
                                  <div className="rounded-xl bg-[#070B14]/80 border border-white/10 px-3 py-2 flex items-center gap-1.5 text-slate-300">
                                    <Crosshair className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                    <span>Kills:</span>
                                    <span className="font-mono font-bold text-white">
                                      {uidVerifyState.totalKills ?? 0}
                                    </span>
                                  </div>
                                </div>
                              )}

                              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-emerald-500/20">
                                <span className="font-mono text-slate-300">
                                  UID: <span className="text-white font-bold">{uidVerifyState.checkedUid}</span>
                                </span>
                                <span className="text-emerald-300 font-semibold">
                                  {uidVerifyState.liveSource === 'api' ? 'Live Free Fire' : 'Auto-matched'}
                                </span>
                              </div>
                            </div>
                          )}

                          {uidVerifyState && uidVerifyState.valid && !uidVerifyState.foundPlayer && (
                            <div className="rounded-2xl bg-[#0B1220] border border-blue-500/35 p-4 space-y-2.5">
                              <div className="flex items-start gap-3">
                                <div className="w-9 h-9 rounded-full bg-blue-500/20 border border-blue-400/40 flex items-center justify-center shrink-0">
                                  <ShieldCheck className="w-4 h-4 text-blue-400" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-300">
                                      UID Format Valid
                                    </span>
                                    <span className="text-[11px] text-slate-400 font-semibold">Manual Check</span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                    Not registered in Tornado Np yet. Confirm your exact Free Fire IGN below so admin delivers to the right account.
                                  </p>
                                </div>
                              </div>
                              <div>
                                <label htmlFor="topup-ign-inline" className="block text-[11px] text-slate-300 mb-1">
                                  Confirm In-Game Name (IGN)
                                </label>
                                <input
                                  id="topup-ign-inline"
                                  type="text"
                                  required
                                  value={topupName}
                                  onChange={(e) => setTopupName(e.target.value)}
                                  placeholder="Your exact Free Fire IGN"
                                  className="w-full rounded-xl bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs text-white"
                                />
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                UID: <span className="text-white font-bold">{uidVerifyState.checkedUid}</span>
                              </div>
                            </div>
                          )}

                          {!uidVerifyState && (
                            <div>
                              <label htmlFor="topup-ign" className="block text-xs font-semibold text-slate-300 mb-1">
                                In-Game Name (IGN)
                              </label>
                              <input
                                id="topup-ign"
                                type="text"
                                required
                                value={topupName}
                                onChange={(e) => setTopupName(e.target.value)}
                                placeholder="Enter Free Fire IGN or tap Verify"
                                className="w-full rounded-xl bg-[#0B1220] border border-blue-500/20 px-3.5 py-2.5 text-sm text-white"
                              />
                            </div>
                          )}
                        </div>

                        {/* Step 2: Payment Method */}
                        <div className="space-y-2.5">
                          <h4 className="text-sm font-extrabold text-blue-400">2. Payment Method</h4>
                          <div className="rounded-2xl bg-[#0B1220] border-2 border-blue-500/60 p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/35 flex items-center justify-center shrink-0">
                                <Wallet className="w-4 h-4 text-blue-400" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-white">Tornado Np Wallet</div>
                                <div className="text-[11px] text-slate-400 font-mono">
                                  Available: <span className="text-white font-bold">{formatMoney(walletAvailable, cur)}</span>
                                </div>
                              </div>
                            </div>
                            <span className="w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5 text-white" />
                            </span>
                          </div>
                          {insufficient && (
                            <p className="text-[11px] text-amber-300 font-semibold">
                              Insufficient balance. Please deposit {formatMoney(selectedPkg.price - walletAvailable, cur)} more in Wallet first.
                            </p>
                          )}
                        </div>

                        {/* Confirmation Checkbox */}
                        <label className="flex items-start gap-2.5 rounded-xl bg-[#0B1220] border border-white/10 p-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ignConfirmed}
                            onChange={(e) => setIgnConfirmed(e.target.checked)}
                            className="mt-0.5 accent-[#2563EB]"
                          />
                          <span className="text-[11px] text-slate-300 leading-relaxed">
                            I confirm UID{' '}
                            <span className="font-mono font-bold text-blue-300">{topupUid || user.ffUid}</span>{' '}
                            matches IGN <span className="font-bold text-white">{topupName || user.ffName}</span>.
                          </span>
                        </label>
                      </div>

                      {/* Sticky Bottom Bar */}
                      <div className="px-5 py-3.5 bg-[#0B1220] border-t border-white/10 flex items-center justify-between gap-4 shrink-0">
                        <div>
                          <div className="text-[11px] text-slate-400">Total Payable</div>
                          <div className="text-lg font-extrabold text-white font-mono tabular-nums">
                            {formatMoney(selectedPkg.price, cur)}
                          </div>
                        </div>
                        <button
                          type="submit"
                          disabled={busy || !ignConfirmed || insufficient}
                          className="flex-1 max-w-[220px] px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          {busy ? 'Placing...' : 'Confirm Order'}
                        </button>
                      </div>
                    </form>
                  </div>
                );
              })()}

              {user && (
                <div className="rounded-2xl bg-[#15121A] border border-white/10 overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-white">Order Tracking &amp; Top Up History</h3>
                    <span className="text-xs text-zinc-400 font-mono">{topupOrders.length} orders</span>
                  </div>
                  {topupOrders.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-400">
                      No diamond topup orders placed yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/5">
                      {topupOrders.map((o) => {
                        const isFailed = o.status === 'rejected' || o.status === 'refunded';
                        const stepIdx =
                          o.status === 'delivered' ? 3 : o.status === 'processing' ? 2 : 1;
                        return (
                          <div key={o.id} className="px-5 py-4 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="font-bold text-white flex items-center gap-2">
                                  <span>{o.packageTitle} · UID {o.ffUid}</span>
                                  {o.uidVerified && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      UID Verified
                                    </span>
                                  )}
                                </div>
                                <div className="text-zinc-400 mt-0.5">
                                  IGN: {o.ffName} · {formatDateTime(o.createdAt)}
                                  {o.adminNote ? ` · ${o.adminNote}` : ''}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-mono font-bold text-white">
                                  {formatMoney(o.amount, cur)}
                                </div>
                                <div
                                  className={`font-bold uppercase text-[11px] ${
                                    o.status === 'delivered'
                                      ? 'text-emerald-400'
                                      : o.status === 'processing'
                                        ? 'text-sky-400'
                                        : isFailed
                                          ? 'text-rose-400'
                                          : 'text-amber-400'
                                  }`}
                                >
                                  {o.status}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              {isFailed ? (
                                <span className="text-rose-400 font-semibold">
                                  Order {o.status} — amount refunded to wallet if debited.
                                </span>
                              ) : (
                                ['Placed', 'Processing', 'Delivered'].map((label, idx) => {
                                  const active = stepIdx >= idx + 1;
                                  return (
                                    <div key={label} className="flex items-center gap-2 flex-1">
                                      <div
                                        className={`h-1.5 flex-1 rounded-full ${
                                          active ? 'bg-emerald-500' : 'bg-white/10'
                                        }`}
                                      />
                                      <span className={active ? 'text-emerald-400 font-bold' : 'text-zinc-500'}>
                                        {label}
                                      </span>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {subTab === 'buysell' && (
        <div className="space-y-6">
          {settings.enableMarketplace === false ? (
            <div className="rounded-2xl bg-[#15121A] border border-white/10 p-8 text-center text-sm text-zinc-400">
              Free Fire ID Buy &amp; Sell Marketplace is currently paused by administrators.
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-[#15121A] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-zinc-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Escrow protected ID Buy &amp; Sell — flat{' '}
                    <strong className="text-amber-300">{formatMoney(commissionFlat, cur)} app commission</strong>{' '}
                    per completed sale. Upload up to 20 screenshots per listing!
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      onOpenAuth();
                      return;
                    }
                    setShowSellForm((v) => !v);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showSellForm ? 'Close Form' : 'Sell Your ID'}
                </button>
              </div>

              {showSellForm && user && (
                <form
                  onSubmit={handleSellSubmit}
                  className="rounded-2xl bg-[#15121A] border border-white/10 p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-white">Submit Free Fire ID for Sale</h3>
                    <span className="text-xs font-mono font-bold text-amber-300">
                      Commission: {formatMoney(sellEstimate.commission, cur)} · You receive:{' '}
                      <span className="text-emerald-400">{formatMoney(sellEstimate.sellerPayout, cur)}</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={sellTitle}
                      onChange={(e) => setSellTitle(e.target.value)}
                      placeholder="Title (e.g., Lvl 70 Evo Cobra ID)"
                      className="rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={sellLevel}
                      onChange={(e) => setSellLevel(e.target.value)}
                      placeholder="Account Level"
                      className="rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      required
                      value={sellRank}
                      onChange={(e) => setSellRank(e.target.value)}
                      placeholder="Rank Tier (e.g., Heroic)"
                      className="rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={sellEvos}
                      onChange={(e) => setSellEvos(e.target.value)}
                      placeholder="Evo Guns / Rare Bundles"
                      className="rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      required
                      value={sellUidMasked}
                      onChange={(e) => setSellUidMasked(e.target.value)}
                      placeholder="Masked UID (e.g., 1940****15)"
                      className="rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs font-mono text-white"
                    />
                    <input
                      type="number"
                      min={100}
                      required
                      value={sellPrice}
                      onChange={(e) => setSellPrice(e.target.value)}
                      placeholder={`Asking Price (${cur})`}
                      className="rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={sellDesc}
                    onChange={(e) => setSellDesc(e.target.value)}
                    placeholder="Bind type (Google/FB), gun skins, notes..."
                    className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-xs text-white"
                  />

                  {/* Multi-Photo Uploader (Up to 20 Photos) */}
                  <div className="space-y-3 rounded-xl bg-[#0B090F] border border-white/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Camera className="w-4 h-4 text-sky-400" />
                          Account Screenshots ({sellPhotos.length} / {MAX_SELL_PHOTOS} photos)
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Upload vault, gun skins, lobby profile &amp; rank screenshots (up to 20). First photo is cover.
                        </div>
                      </div>
                      <label className="px-3.5 py-2 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap">
                        {compressingPhotos ? 'Compressing...' : '+ Add Photos'}
                        <input
                          type="file"
                          multiple
                          accept="image/*"
                          disabled={compressingPhotos || sellPhotos.length >= MAX_SELL_PHOTOS}
                          onChange={handleSellPhotosChange}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {sellPhotos.length > 0 && (
                      <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                        {sellPhotos.map((src, idx) => (
                          <div
                            key={`${idx}_${src.slice(-8)}`}
                            className="relative aspect-square rounded-lg overflow-hidden border border-white/15 group"
                          >
                            <img src={src} alt={`ID screenshot ${idx + 1}`} className="w-full h-full object-cover" />
                            {idx === 0 && (
                              <span className="absolute bottom-0 inset-x-0 bg-blue-600/90 text-[9px] font-bold text-white text-center py-0.5">
                                COVER
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove photo ${idx + 1}`}
                              onClick={() => setSellPhotos((prev) => prev.filter((_, i) => i !== idx))}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-rose-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy || compressingPhotos}
                    className="px-5 py-2.5 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 text-white font-extrabold text-xs disabled:opacity-50"
                  >
                    {busy ? 'Submitting...' : `Submit ID (${sellPhotos.length} photos) for Admin Approval`}
                  </button>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {availableListings.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#15121A] border border-white/10 overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-40 relative">
                        <BannerImg src={item.imageUrl} alt={item.title} />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#15121A] via-transparent to-black/30" />
                        {(item.photoCount || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => openPhotoGallery(item)}
                            className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/70 hover:bg-black/90 text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Camera className="w-3 h-3" />
                            {item.photoCount} photos
                          </button>
                        )}
                        <div className="absolute bottom-2.5 left-4 right-4 flex items-center justify-between text-xs font-bold">
                          <span className="text-amber-400">Lvl {item.ffLevel} · {item.rankTier}</span>
                          <span className="font-mono text-zinc-200">{item.uidMasked}</span>
                        </div>
                      </div>
                      <div className="p-4 space-y-2">
                        <h3 className="text-base font-extrabold text-white">{item.title}</h3>
                        {item.evoGuns && (
                          <div className="text-xs text-rose-300 font-semibold flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.evoGuns}</span>
                          </div>
                        )}
                        <p className="text-xs text-zinc-400">{item.description}</p>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                          <span>Seller: {item.sellerName}</span>
                          <button
                            type="button"
                            onClick={() => openPhotoGallery(item)}
                            className="text-sky-400 hover:text-sky-300 font-bold"
                          >
                            View Photos
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 py-3.5 border-t border-white/10 flex items-center justify-between gap-3">
                      <div className="text-lg font-extrabold text-white font-mono tabular-nums">
                        {formatMoney(item.price, cur)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            onOpenAuth();
                            return;
                          }
                          setBuyerContact(user.phone || user.email || '');
                          setSelectedListing(item);
                        }}
                        className="px-4 py-2 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 text-white text-xs font-extrabold whitespace-nowrap"
                      >
                        Buy via Escrow
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {selectedListing && user && (
                <form
                  onSubmit={handleBuyListing}
                  className="rounded-2xl bg-[#15121A] border border-blue-500/40 p-6 space-y-4 max-w-xl"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-extrabold text-white">
                      Escrow Checkout: {selectedListing.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSelectedListing(null)}
                      className="text-xs text-zinc-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Price: <span className="font-mono font-bold text-white">{formatMoney(selectedListing.price, cur)}</span>{' '}
                    · Includes <strong className="text-amber-300">{formatMoney(commissionFlat, cur)}</strong> app escrow fee paid from seller payout after safe ID handover.
                  </p>
                  <div>
                    <label htmlFor="buyer-contact" className="block text-xs text-zinc-300 mb-1">
                      WhatsApp / Phone Number for Account Handover
                    </label>
                    <input
                      id="buyer-contact"
                      type="text"
                      required
                      value={buyerContact}
                      onChange={(e) => setBuyerContact(e.target.value)}
                      placeholder="98XXXXXXXX or email"
                      className="w-full rounded-xl bg-[#0B090F] border border-white/10 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 rounded-xl bg-[#1D6FEB] hover:bg-blue-700 text-white font-extrabold text-sm disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {busy ? 'Locking Escrow...' : `Pay ${formatMoney(selectedListing.price, cur)} to Escrow`}
                  </button>
                </form>
              )}

              {user && (marketOrders.length > 0 || myListings.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-[#15121A] border border-white/10 p-5 space-y-3">
                    <h3 className="text-sm font-extrabold text-white">My ID Escrow Orders</h3>
                    {marketOrders.length === 0 ? (
                      <p className="text-xs text-zinc-400">No active escrow purchases.</p>
                    ) : (
                      <div className="divide-y divide-white/5">
                        {marketOrders.map((mo) => (
                          <div key={mo.id} className="py-2.5 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-bold text-white">{mo.listingTitle}</div>
                              <div className="text-zinc-400">{mo.adminNote || 'Pending admin handover'}</div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono font-bold text-white">{formatMoney(mo.amount, cur)}</div>
                              <div className="uppercase font-bold text-amber-400 text-[11px]">{mo.status}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-[#15121A] border border-white/10 p-5 space-y-3">
                    <h3 className="text-sm font-extrabold text-white">My Submitted Sale Listings</h3>
                    {myListings.length === 0 ? (
                      <p className="text-xs text-zinc-400">You have not listed any IDs for sale.</p>
                    ) : (
                      <div className="divide-y divide-white/5">
                        {myListings.map((ml) => (
                          <div key={ml.id} className="py-2.5 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-bold text-white">{ml.title}</div>
                              <div className="text-zinc-400">
                                {ml.uidMasked}
                                {(ml.photoCount || 0) > 0 ? ` · ${ml.photoCount} photos` : ''}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono font-bold text-white">{formatMoney(ml.price, cur)}</div>
                              <div className="uppercase font-bold text-emerald-400 text-[11px]">
                                {ml.status.replace('_', ' ')}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Photo Gallery Modal */}
      {galleryListing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ID Listing Photos"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-[#15121A] border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-white truncate">{galleryListing.title}</h3>
                <div className="text-[11px] text-zinc-400">
                  {galleryLoading
                    ? 'Loading photos...'
                    : `Photo ${galleryIndex + 1} of ${Math.max(1, galleryPhotos.length)}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGalleryListing(null)}
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                aria-label="Close photo gallery"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative bg-black flex items-center justify-center min-h-[260px] max-h-[60vh]">
              {galleryPhotos.length > 0 ? (
                <img
                  src={galleryPhotos[galleryIndex % galleryPhotos.length]}
                  alt={`Screenshot ${galleryIndex + 1}`}
                  className="max-h-[60vh] w-auto object-contain"
                />
              ) : (
                <div className="text-xs text-zinc-400 py-12">No screenshots attached.</div>
              )}
              {galleryPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() =>
                      setGalleryIndex((p) => (p - 1 + galleryPhotos.length) % galleryPhotos.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setGalleryIndex((p) => (p + 1) % galleryPhotos.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            {galleryPhotos.length > 1 && (
              <div className="p-3 bg-[#0B090F] flex gap-2 overflow-x-auto">
                {galleryPhotos.map((src, idx) => (
                  <button
                    key={`${idx}_${src.slice(-6)}`}
                    type="button"
                    onClick={() => setGalleryIndex(idx)}
                    className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                      idx === galleryIndex ? 'border-blue-500' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={src} alt={`Thumb ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
