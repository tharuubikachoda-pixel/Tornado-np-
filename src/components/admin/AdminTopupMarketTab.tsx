import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Gem,
  ListChecks,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../../lib/api';
import {
  adminBatchUpsertTopupPackages,
  adminDeleteMarketListing,
  adminDeleteTopupPackage,
  adminProcessTopupOrder,
  adminSaveMarketListing,
  adminSaveSettings,
  adminSaveTopupPackage,
  adminSettleMarketOrder,
  adminToggleTopupPackage,
  fetchMarketListingPhotos,
} from '../../lib/firestoreService';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import {
  calculateDiamondsPrice,
  calculateEscrowPayout,
  parseDiamondRateList,
  type ParsedRateListItem,
} from '../../shared/rules';
import type {
  AppSettings,
  MarketListing,
  MarketOrder,
  TopupOrder,
  TopupPackage,
  User,
} from '../../shared/types';

interface AdminTopupMarketTabProps {
  section: 'topup' | 'buysell';
  currency: string;
  settings: AppSettings;
  users: User[];
  packages: TopupPackage[];
  topupOrders: TopupOrder[];
  listings: MarketListing[];
  marketOrders: MarketOrder[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const MAX_LISTING_PHOTOS = 20;

export function AdminTopupMarketTab({
  section,
  currency,
  settings,
  users,
  packages,
  topupOrders,
  listings,
  marketOrders,
  onNotice,
  onError,
}: AdminTopupMarketTabProps) {
  const commissionFlat = settings.marketCommissionFlat ?? 50;
  const [ratePer100Input, setRatePer100Input] = useState(String(settings.diamondRatePer100 ?? 125));
  const [savingRate, setSavingRate] = useState(false);

  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [pkgTitle, setPkgTitle] = useState('');
  const [pkgDiamonds, setPkgDiamonds] = useState('115');
  const [pkgBonus, setPkgBonus] = useState('Fast UID Topup');
  const [pkgPrice, setPkgPrice] = useState('135');
  const [pkgBadge, setPkgBadge] = useState('Popular');
  const [pkgOrder, setPkgOrder] = useState<number>(packages.length + 1);
  const [pkgActive, setPkgActive] = useState(true);

  // Add form state kept separate from Edit modal
  const [addTitle, setAddTitle] = useState('');
  const [addDiamonds, setAddDiamonds] = useState('115');
  const [addBonus, setAddBonus] = useState('Fast UID Topup');
  const [addPrice, setAddPrice] = useState('135');
  const [addBadge, setAddBadge] = useState('Popular');

  // Bulk Rate List Auto-Updater state
  const [rateListText, setRateListText] = useState('');
  const [ratePreview, setRatePreview] = useState<ParsedRateListItem[] | null>(null);
  const [applyingRateList, setApplyingRateList] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');

  const [listTitle, setListTitle] = useState('');
  const [listLevel, setListLevel] = useState('70');
  const [listRank, setListRank] = useState('Heroic');
  const [listEvos, setListEvos] = useState('');
  const [listUidMasked, setListUidMasked] = useState('');
  const [listPrice, setListPrice] = useState('2500');
  const [listDesc, setListDesc] = useState('');
  const [listPhotos, setListPhotos] = useState<string[]>([]);
  const [compressingPhotos, setCompressingPhotos] = useState(false);

  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Admin ID Sell seller inspection & gallery state
  const [listingFilter, setListingFilter] = useState<'all' | 'pending_approval' | 'available' | 'sold' | 'rejected'>('all');
  const [listingSearch, setListingSearch] = useState('');
  const [galleryListing, setGalleryListing] = useState<MarketListing | null>(null);
  const [galleryPhotos, setGalleryPhotos] = useState<string[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const userMap = new Map(users.map((u) => [u.id, u]));

  const openListingGallery = async (ml: MarketListing) => {
    setGalleryListing(ml);
    setGalleryIndex(0);
    setGalleryPhotos(ml.imageUrl ? [ml.imageUrl] : []);
    setGalleryLoading(true);
    try {
      const rows = await fetchMarketListingPhotos(ml.id);
      if (rows.length > 0) {
        setGalleryPhotos(rows.map((r) => r.imageUrl));
      } else if (ml.imageUrl) {
        setGalleryPhotos([ml.imageUrl]);
      }
    } catch {
      // Keep cover thumbnail fallback if subcollection read fails
    } finally {
      setGalleryLoading(false);
    }
  };

  const resetEditModal = () => {
    setEditModalOpen(false);
    setEditingPkgId(null);
    setPkgTitle('');
    setPkgDiamonds('100');
    setPkgBonus('Fast UID Topup');
    setPkgPrice(String(calculateDiamondsPrice(100, Number(ratePer100Input) || 125)));
    setPkgBadge('Popular');
    setPkgOrder(packages.length + 1);
    setPkgActive(true);
  };

  const startEditPkg = (pkg: TopupPackage) => {
    setEditingPkgId(pkg.id);
    setPkgTitle(pkg.title);
    setPkgDiamonds(String(pkg.diamonds));
    setPkgBonus(pkg.bonusLabel);
    setPkgPrice(String(pkg.price));
    setPkgBadge(pkg.badge);
    setPkgOrder(pkg.order);
    setPkgActive(pkg.active);
    setEditModalOpen(true);
  };

  const handleSaveDiamondRate = async (applyAllPacks: boolean) => {
    const rate = Math.max(1, Number(ratePer100Input) || 0);
    setSavingRate(true);
    try {
      await adminSaveSettings({
        ...settings,
        diamondRatePer100: rate,
      });
      if (applyAllPacks) {
        for (const pkg of packages) {
          const newPrice = calculateDiamondsPrice(pkg.diamonds, rate);
          await adminSaveTopupPackage({
            id: pkg.id,
            title: pkg.title,
            diamonds: pkg.diamonds,
            bonusLabel: pkg.bonusLabel,
            price: newPrice,
            badge: pkg.badge,
            order: pkg.order,
            active: pkg.active,
          });
        }
        onNotice(`Custom Diamond Rate (${currency}${rate}/100) saved and applied to all ${packages.length} packages.`);
      } else {
        onNotice(`Custom Diamond Rate updated to ${currency}${rate} per 100 diamonds.`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update diamond rate.');
    } finally {
      setSavingRate(false);
    }
  };

  const handleAddPkg = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveTopupPackage({
        id: null,
        title: addTitle,
        diamonds: Number(addDiamonds),
        bonusLabel: addBonus,
        price: Number(addPrice),
        badge: addBadge,
        order: packages.length + 1,
        active: true,
      });
      onNotice('Diamond Topup package added.');
      setAddTitle('');
      setAddDiamonds('100');
      setAddBonus('Fast UID Topup');
      setAddPrice(String(calculateDiamondsPrice(100, Number(ratePer100Input) || 125)));
      setAddBadge('Popular');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save package.');
    }
  };

  const handleSaveEditModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPkgId) return;
    setBusyId(editingPkgId);
    try {
      await adminSaveTopupPackage({
        id: editingPkgId,
        title: pkgTitle,
        diamonds: Number(pkgDiamonds),
        bonusLabel: pkgBonus,
        price: Number(pkgPrice),
        badge: pkgBadge,
        order: Math.max(1, Number(pkgOrder) || 1),
        active: pkgActive,
      });
      onNotice(`Updated "${pkgTitle}" successfully.`);
      resetEditModal();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update package.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePreviewRateList = () => {
    const parsed = parseDiamondRateList(rateListText, packages);
    if (parsed.length === 0) {
      setRatePreview(null);
      onError('Could not detect any package lines. Try format: "25 Diamond = Rs 30" or "Weekly 280".');
      return;
    }
    setRatePreview(parsed);
  };

  const handleApplyRateList = async (overrideItems?: ParsedRateListItem[]) => {
    const items = overrideItems ?? parseDiamondRateList(rateListText, packages);
    if (items.length === 0) {
      onError('No valid packages found in rate list. Try format: "25 Diamond = Rs 30".');
      return;
    }
    setApplyingRateList(true);
    try {
      const res = await adminBatchUpsertTopupPackages(items);
      setRatePreview(null);
      setRateListText('');
      onNotice(`Store updated! ${res.updated} updated, ${res.created} new package(s) added.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to apply rate list.');
    } finally {
      setApplyingRateList(false);
    }
  };

  const handleProcessTopup = async (
    order: TopupOrder,
    action: 'processing' | 'delivered' | 'rejected' | 'refunded',
    uidVerified?: boolean
  ) => {
    setBusyId(order.id);
    try {
      await adminProcessTopupOrder({
        order,
        action,
        uidVerified,
        users,
        adminNote: noteMap[order.id] || '',
        currency,
      });
      onNotice(`Topup order ${order.packageTitle} marked ${action}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process topup order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleListingPhotosChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const remaining = MAX_LISTING_PHOTOS - listPhotos.length;
    if (remaining <= 0) {
      onError(`Maximum ${MAX_LISTING_PHOTOS} photos allowed per listing.`);
      e.target.value = '';
      return;
    }
    setCompressingPhotos(true);
    try {
      const next: string[] = [];
      for (const file of files.slice(0, remaining)) {
        next.push(await compressImageFileToDataUrl(file, 320, 0.58));
      }
      setListPhotos((prev) => [...prev, ...next].slice(0, MAX_LISTING_PHOTOS));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to compress image.');
    } finally {
      setCompressingPhotos(false);
      e.target.value = '';
    }
  };

  const handleCreateListing = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveMarketListing({
        title: listTitle,
        ffLevel: Number(listLevel),
        rankTier: listRank,
        evoGuns: listEvos,
        uidMasked: listUidMasked,
        price: Number(listPrice),
        status: 'available',
        description: listDesc,
        photos: listPhotos,
      });
      setListTitle('');
      setListEvos('');
      setListUidMasked('');
      setListDesc('');
      setListPhotos([]);
      onNotice(`Verified ID listing published with ${listPhotos.length} photo(s).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save listing.');
    }
  };

  const handleSettleMarket = async (order: MarketOrder, action: 'completed' | 'refunded') => {
    setBusyId(order.id);
    try {
      await adminSettleMarketOrder({
        order,
        action,
        users,
        adminNote: noteMap[order.id] || '',
        currency,
        commissionFlat,
      });
      onNotice(
        action === 'completed'
          ? `Deal completed! Flat ${currency}${commissionFlat} app commission kept.`
          : `ID Buy&Sell order refunded to buyer.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to settle escrow order.');
    } finally {
      setBusyId(null);
    }
  };

  if (section === 'topup') {
    const sortedPackages = [...packages].sort((a, b) => a.order - b.order);
    const cq = catalogSearch.trim().toLowerCase();
    const visiblePackages = cq
      ? sortedPackages.filter(
          (p) =>
            p.title.toLowerCase().includes(cq) ||
            String(p.diamonds).includes(cq) ||
            p.badge.toLowerCase().includes(cq) ||
            p.bonusLabel.toLowerCase().includes(cq)
        )
      : sortedPackages;

    const FREE_FIRE_SAMPLE = [
      '25 Diamond = Rs 30',
      '50 Diamond = Rs 60',
      '115 Diamond = Rs 135',
      '240 Diamond = Rs 275',
      '610 Diamond = Rs 690',
      'Weekly = Rs 280',
      'Monthly = Rs 1140',
    ].join('\n');

    const MEMBERSHIP_SAMPLE = [
      'Weekly Lite = Rs 120',
      'Weekly = Rs 280',
      'Monthly = Rs 1140',
      'Level Up Pass = Rs 210',
    ].join('\n');

    return (
      <div className="space-y-6">
        {/* Bulk Rate List — Store Auto-Updater */}
        <div className="rounded-2xl bg-[#0B1220] border border-blue-500/30 p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-400" />
              Rate List — Store Auto-Updater
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Paste your Free Fire diamond rate list below (e.g. <span className="font-mono text-blue-300">25 Diamond = Rs 30</span>, <span className="font-mono text-blue-300">Weekly 280</span>, or Nepali text) to preview and update the live store in one click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRateListText(FREE_FIRE_SAMPLE);
                setRatePreview(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#111B2E] hover:bg-blue-600/20 border border-blue-500/25 text-blue-300 text-[11px] font-bold"
            >
              Free Fire Sample
            </button>
            <button
              type="button"
              onClick={() => {
                setRateListText(MEMBERSHIP_SAMPLE);
                setRatePreview(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#111B2E] hover:bg-blue-600/20 border border-blue-500/25 text-blue-300 text-[11px] font-bold"
            >
              Memberships Sample
            </button>
            {(rateListText || ratePreview) && (
              <button
                type="button"
                onClick={() => {
                  setRateListText('');
                  setRatePreview(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold"
              >
                Clear
              </button>
            )}
          </div>

          <textarea
            rows={5}
            value={rateListText}
            onChange={(e) => {
              setRateListText(e.target.value);
              setRatePreview(null);
            }}
            placeholder={
              'Yaha afno Rate List paste garnuhos:\n25 Diamond = Rs 30\n115 Diamond = 135 (+15 Bonus)\nWeekly 280\nMonthly 1140\nor: "500 diamond ko Rs 600 banhaideu"'
            }
            className="w-full rounded-xl bg-[#070B14] border border-blue-500/20 focus:border-blue-500/60 focus:outline-none px-3.5 py-3 text-xs font-mono text-white placeholder:text-slate-500"
          />

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={applyingRateList || !rateListText.trim()}
              onClick={() => handleApplyRateList()}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2"
            >
              <ListChecks className="w-4 h-4" />
              {applyingRateList ? 'Updating Store...' : 'Parse & Update Store'}
            </button>
            <button
              type="button"
              disabled={applyingRateList || !rateListText.trim()}
              onClick={handlePreviewRateList}
              className="sm:w-44 px-4 py-2.5 rounded-xl bg-[#111B2E] hover:bg-[#192640] border border-blue-500/30 disabled:opacity-50 text-blue-200 text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              Preview First
            </button>
          </div>

          {ratePreview && ratePreview.length > 0 && (
            <div className="rounded-xl bg-[#070B14] border border-blue-500/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-white">
                  Preview: {ratePreview.length} package(s) detected
                </div>
                <span className="text-[11px] text-slate-400">
                  {ratePreview.filter((i) => i.action === 'update').length} update ·{' '}
                  {ratePreview.filter((i) => i.action === 'create').length} new
                </span>
              </div>
              <div className="divide-y divide-white/5 max-h-64 overflow-y-auto">
                {ratePreview.map((item) => (
                  <div
                    key={`${item.title}_${item.diamonds}`}
                    className="py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span className="truncate">{item.title}</span>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                            item.action === 'update'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {item.action === 'update' ? 'Update' : 'New'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.diamonds} 💎 · {item.bonusLabel} · {item.badge}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      {item.action === 'update' && item.previousPrice !== undefined && (
                        <span className="text-[11px] text-slate-500 line-through mr-1.5">
                          {currency}
                          {item.previousPrice}
                        </span>
                      )}
                      <span className="text-sm font-extrabold text-blue-300">
                        {currency}
                        {item.price}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                disabled={applyingRateList}
                onClick={() => handleApplyRateList(ratePreview)}
                className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                {applyingRateList ? 'Saving...' : `Apply ${ratePreview.length} Previewed Changes`}
              </button>
            </div>
          )}
        </div>

        {/* Custom Diamond Rate Card */}
        <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Gem className="w-4 h-4 text-blue-400" />
              Custom Diamond Rate Control
            </h2>
            <p className="text-xs text-slate-400">
              Set your base rate per 100 diamonds or auto-recalculate all existing packages.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label htmlFor="admin-dm-rate" className="block text-[11px] text-slate-300 mb-1">
                Rate per 100 💎 ({currency})
              </label>
              <input
                id="admin-dm-rate"
                type="number"
                min={1}
                value={ratePer100Input}
                onChange={(e) => setRatePer100Input(e.target.value)}
                className="w-32 rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <button
              type="button"
              disabled={savingRate}
              onClick={() => handleSaveDiamondRate(false)}
              className="px-3.5 py-2 rounded-lg bg-[#111B2E] hover:bg-[#1A2945] border border-blue-500/30 disabled:opacity-50 text-blue-200 text-xs font-bold"
            >
              {savingRate ? 'Saving...' : 'Save Rate'}
            </button>
            <button
              type="button"
              disabled={savingRate}
              onClick={() => handleSaveDiamondRate(true)}
              className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-xs font-bold"
            >
              Apply Rate to All Packs
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddPkg}
            className="lg:col-span-5 rounded-2xl bg-[#0B1220] border border-blue-500/20 p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-400" />
              Add Diamond Topup Package
            </h2>
            <input
              type="text"
              required
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
              placeholder="Package Title (e.g., 310 Diamonds Bundle)"
              className="w-full rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min={1}
                required
                value={addDiamonds}
                onChange={(e) => setAddDiamonds(e.target.value)}
                placeholder="Diamonds"
                className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2 text-xs font-mono text-white"
              />
              <input
                type="number"
                min={1}
                required
                value={addPrice}
                onChange={(e) => setAddPrice(e.target.value)}
                placeholder={`Price (${currency})`}
                className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2 text-xs font-mono text-white"
              />
              <input
                type="text"
                value={addBonus}
                onChange={(e) => setAddBonus(e.target.value)}
                placeholder="Bonus Label (+30 Bonus)"
                className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={addBadge}
                onChange={(e) => setAddBadge(e.target.value)}
                placeholder="Badge (Popular / Hot)"
                className="rounded-lg bg-[#070B14] border border-blue-500/20 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Publish Diamond Package
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl bg-[#0B1220] border border-blue-500/20 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                Active Diamond Catalog ({sortedPackages.length})
              </h2>
              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search packages..."
                  className="w-full rounded-lg bg-[#070B14] border border-blue-500/20 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
              </div>
            </div>
            {visiblePackages.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No packages match your search.
              </div>
            ) : (
              <div className="divide-y divide-white/5 max-h-[420px] overflow-y-auto pr-1">
                {visiblePackages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span className="truncate">{pkg.title}</span>
                        <span className="text-[10px] font-mono text-blue-300">
                          {pkg.diamonds} 💎
                        </span>
                        {pkg.badge && (
                          <span className="text-[10px] uppercase font-bold text-slate-400">
                            {pkg.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-400 mt-0.5">
                        <span className="font-mono font-bold text-white">
                          {formatMoney(pkg.price, currency)}
                        </span>{' '}
                        · {pkg.bonusLabel || 'Standard'} · #{pkg.order}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditPkg(pkg)}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/30 text-blue-300 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => adminToggleTopupPackage(pkg)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                          pkg.active
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {pkg.active ? 'Active' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => adminDeleteTopupPackage(pkg.id)}
                        aria-label={`Delete ${pkg.title}`}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 hover:text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-500/20 flex items-center justify-between">
            <h2 className="text-base font-bold text-white">
              Player Diamond Topup Queue ({topupOrders.length})
            </h2>
            <span className="text-xs font-mono text-amber-400">
              {topupOrders.filter((o) => o.status === 'pending' || o.status === 'processing').length} active
            </span>
          </div>
          {topupOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No diamond topup orders placed by players yet.
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {topupOrders.map((o) => (
                <div key={o.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-white">{o.packageTitle}</span>
                      <span className="font-mono text-blue-400">UID {o.ffUid}</span>
                      <span className="text-slate-400">({o.ffName})</span>
                      {o.uidVerified && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          UID Verified
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Amount: {formatMoney(o.amount, currency)} · {formatDateTime(o.createdAt)} · Status:{' '}
                      <span className="uppercase font-bold text-white">{o.status}</span>
                    </div>
                  </div>
                  {o.status === 'pending' || o.status === 'processing' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={noteMap[o.id] || ''}
                        onChange={(e) => setNoteMap((p) => ({ ...p, [o.id]: e.target.value }))}
                        placeholder="Txn / Delivery Note"
                        className="rounded-lg bg-[#070B14] border border-blue-500/20 px-2.5 py-1.5 text-xs text-white"
                      />
                      {o.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => handleProcessTopup(o, 'processing', true)}
                          className="px-3 py-1.5 rounded-lg bg-blue-500/20 text-blue-300 hover:bg-blue-500/30 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verify &amp; Approve
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => handleProcessTopup(o, 'delivered', true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Delivered
                      </button>
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => handleProcessTopup(o, 'rejected', false)}
                        className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject &amp; Refund
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">{o.adminNote}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dedicated Edit Diamond Package Modal */}
        {editModalOpen && editingPkgId && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Diamond Package"
          >
            <form
              onSubmit={handleSaveEditModal}
              className="w-full max-w-md rounded-2xl bg-[#0B1220] border border-blue-500/35 p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-blue-400" />
                  Edit Diamond Package
                </h3>
                <button
                  type="button"
                  onClick={resetEditModal}
                  aria-label="Close edit modal"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="edit-pkg-title" className="block text-[11px] text-slate-300 mb-1">
                    Package Title
                  </label>
                  <input
                    id="edit-pkg-title"
                    type="text"
                    required
                    value={pkgTitle}
                    onChange={(e) => setPkgTitle(e.target.value)}
                    className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="edit-pkg-diamonds" className="block text-[11px] text-slate-300 mb-1">
                      Diamonds
                    </label>
                    <input
                      id="edit-pkg-diamonds"
                      type="number"
                      min={1}
                      required
                      value={pkgDiamonds}
                      onChange={(e) => setPkgDiamonds(e.target.value)}
                      className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-pkg-price" className="block text-[11px] text-slate-300 mb-1">
                      Price ({currency})
                    </label>
                    <input
                      id="edit-pkg-price"
                      type="number"
                      min={1}
                      required
                      value={pkgPrice}
                      onChange={(e) => setPkgPrice(e.target.value)}
                      className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-pkg-bonus" className="block text-[11px] text-slate-300 mb-1">
                      Bonus Label
                    </label>
                    <input
                      id="edit-pkg-bonus"
                      type="text"
                      value={pkgBonus}
                      onChange={(e) => setPkgBonus(e.target.value)}
                      className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-pkg-badge" className="block text-[11px] text-slate-300 mb-1">
                      Badge
                    </label>
                    <input
                      id="edit-pkg-badge"
                      type="text"
                      value={pkgBadge}
                      onChange={(e) => setPkgBadge(e.target.value)}
                      className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div>
                    <label htmlFor="edit-pkg-order" className="block text-[11px] text-slate-300 mb-1">
                      Sort Order
                    </label>
                    <input
                      id="edit-pkg-order"
                      type="number"
                      min={1}
                      value={pkgOrder}
                      onChange={(e) => setPkgOrder(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#070B14] border border-blue-500/25 px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-5 cursor-pointer text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={pkgActive}
                      onChange={(e) => setPkgActive(e.target.checked)}
                      className="accent-[#2563EB]"
                    />
                    <span>Show in Store (Active)</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={resetEditModal}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingPkgId}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {busyId === editingPkgId ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateListing}
          className="lg:col-span-5 rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3"
        >
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-rose-400" />
            Add Verified Free Fire ID Listing
          </h2>
          <p className="text-[11px] text-amber-300">
            Flat {formatMoney(commissionFlat, currency)} app commission applies automatically on completed deals.
          </p>
          <input
            type="text"
            required
            value={listTitle}
            onChange={(e) => setListTitle(e.target.value)}
            placeholder="Listing Title (e.g., Lvl 75 Grandmaster Cobra ID)"
            className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min={1}
              max={100}
              required
              value={listLevel}
              onChange={(e) => setListLevel(e.target.value)}
              placeholder="Level"
              className="rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-mono text-white"
            />
            <input
              type="text"
              required
              value={listRank}
              onChange={(e) => setListRank(e.target.value)}
              placeholder="Rank Tier"
              className="rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              required
              value={listUidMasked}
              onChange={(e) => setListUidMasked(e.target.value)}
              placeholder="Masked UID (e.g., 1940****15)"
              className="rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-mono text-white"
            />
            <input
              type="number"
              min={100}
              required
              value={listPrice}
              onChange={(e) => setListPrice(e.target.value)}
              placeholder={`Price (${currency})`}
              className="rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <input
            type="text"
            value={listEvos}
            onChange={(e) => setListEvos(e.target.value)}
            placeholder="Evo Guns / Rare Bundles"
            className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
          />
          <textarea
            rows={2}
            value={listDesc}
            onChange={(e) => setListDesc(e.target.value)}
            placeholder="Bind details & handover notes..."
            className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
          />

          {/* Up to 20 photos upload */}
          <div className="rounded-lg bg-[#110B24] border border-violet-300/15 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                Photos ({listPhotos.length} / {MAX_LISTING_PHOTOS})
              </span>
              <label className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer">
                {compressingPhotos ? 'Loading...' : '+ Upload'}
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  disabled={compressingPhotos || listPhotos.length >= MAX_LISTING_PHOTOS}
                  onChange={handleListingPhotosChange}
                  className="sr-only"
                />
              </label>
            </div>
            {listPhotos.length > 0 && (
              <div className="grid grid-cols-5 gap-1.5">
                {listPhotos.map((src, idx) => (
                  <div key={`${idx}_${src.slice(-6)}`} className="relative aspect-square rounded overflow-hidden border border-white/10">
                    <img src={src} alt={`Listing ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setListPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white text-[10px] flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={compressingPhotos}
            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Publish ID Listing ({listPhotos.length} photos)
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl bg-[#1C1C1C] border border-white/10 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                Who Is Selling IDs ({listings.length})
              </h2>
              <p className="text-[11px] text-zinc-400">
                Inspect seller name, email, phone, UID, and all uploaded screenshots before approving.
              </p>
            </div>
            <span className="text-xs font-mono text-amber-400">
              {listings.filter((l) => l.status === 'pending_approval').length} pending review
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={listingSearch}
                onChange={(e) => setListingSearch(e.target.value)}
                placeholder="Search seller name, email, phone, UID, or title..."
                className="w-full rounded-lg bg-[#121212] border border-white/10 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${listings.length})` },
                { id: 'pending_approval', label: `Pending (${listings.filter((l) => l.status === 'pending_approval').length})` },
                { id: 'available', label: `Live (${listings.filter((l) => l.status === 'available').length})` },
                { id: 'sold', label: `Sold/Escrow (${listings.filter((l) => l.status === 'sold' || l.status === 'escrow').length})` },
                { id: 'rejected', label: `Rejected (${listings.filter((l) => l.status === 'rejected').length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setListingFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  listingFilter === f.id
                    ? 'bg-[#10B981] text-slate-950'
                    : 'bg-[#121212] text-zinc-400 hover:text-white border border-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {(() => {
            const q = listingSearch.trim().toLowerCase();
            const filteredListings = listings.filter((ml) => {
              if (listingFilter === 'sold') {
                if (ml.status !== 'sold' && ml.status !== 'escrow') return false;
              } else if (listingFilter !== 'all' && ml.status !== listingFilter) {
                return false;
              }
              if (!q) return true;
              const seller = userMap.get(ml.sellerId);
              return (
                ml.title.toLowerCase().includes(q) ||
                ml.sellerName.toLowerCase().includes(q) ||
                ml.uidMasked.toLowerCase().includes(q) ||
                (seller?.email || '').toLowerCase().includes(q) ||
                (seller?.phone || '').toLowerCase().includes(q) ||
                (seller?.ffUid || '').toLowerCase().includes(q) ||
                (seller?.ffName || '').toLowerCase().includes(q)
              );
            });

            if (filteredListings.length === 0) {
              return (
                <div className="p-6 text-center text-xs text-zinc-400 rounded-lg bg-[#121212] border border-white/5">
                  No ID listings match this filter yet.
                </div>
              );
            }

            return (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {filteredListings.map((ml) => {
                  const seller = userMap.get(ml.sellerId);
                  const payout = calculateEscrowPayout(ml.price, commissionFlat);
                  return (
                    <div
                      key={ml.id}
                      className="rounded-xl bg-[#121212] border border-white/10 p-3.5 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => openListingGallery(ml)}
                          className="w-16 h-16 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 shrink-0 relative group"
                          title="Inspect all uploaded photos"
                        >
                          {ml.imageUrl ? (
                            <img src={ml.imageUrl} alt={ml.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-500">
                              <Camera className="w-5 h-5" />
                            </div>
                          )}
                          {(ml.photoCount || 0) > 0 && (
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/80 text-[10px] font-bold text-white">
                              {ml.photoCount}
                            </span>
                          )}
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold text-white truncate">{ml.title}</div>
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded ${
                                ml.status === 'available'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : ml.status === 'pending_approval'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : ml.status === 'rejected'
                                      ? 'bg-red-500/20 text-red-300'
                                      : 'bg-sky-500/20 text-sky-300'
                              }`}
                            >
                              {ml.status.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Price: <span className="text-white font-bold">{formatMoney(ml.price, currency)}</span>{' '}
                            · Fee: <span className="text-amber-300">{formatMoney(payout.commission, currency)}</span>{' '}
                            · Seller gets: <span className="text-emerald-300">{formatMoney(payout.sellerPayout, currency)}</span>
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Lvl {ml.ffLevel} · {ml.rankTier} · Masked UID <span className="font-mono text-zinc-200">{ml.uidMasked}</span>
                            {ml.evoGuns ? ` · ${ml.evoGuns}` : ''}
                          </div>
                        </div>
                      </div>

                      {/* Seller Identity Card */}
                      <div className="rounded-lg bg-[#1A1A1A] border border-white/5 px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                          <UserIcon className="w-3 h-3" />
                          Seller: {ml.sellerName}
                          {seller?.ffName ? ` (${seller.ffName})` : ''}
                        </span>
                        {seller?.ffUid && (
                          <span className="font-mono text-zinc-300">FF UID: {seller.ffUid}</span>
                        )}
                        {seller?.email && (
                          <span className="inline-flex items-center gap-1 text-zinc-300">
                            <Mail className="w-3 h-3 text-zinc-500" />
                            {seller.email}
                          </span>
                        )}
                        {seller?.phone && (
                          <span className="inline-flex items-center gap-1 text-zinc-300">
                            <Phone className="w-3 h-3 text-zinc-500" />
                            {seller.phone}
                          </span>
                        )}
                        {!seller && ml.sellerId && (
                          <span className="font-mono text-zinc-500">ID: {ml.sellerId.slice(0, 12)}</span>
                        )}
                      </div>

                      {ml.description && (
                        <p className="text-[11px] text-zinc-400 leading-relaxed">{ml.description}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] text-zinc-500">{formatDateTime(ml.createdAt)}</span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openListingGallery(ml)}
                            className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Camera className="w-3 h-3" />
                            View Photos ({ml.photoCount || (ml.imageUrl ? 1 : 0)})
                          </button>
                          {ml.status === 'pending_approval' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  adminSaveMarketListing({
                                    id: ml.id,
                                    title: ml.title,
                                    ffLevel: ml.ffLevel,
                                    rankTier: ml.rankTier,
                                    evoGuns: ml.evoGuns,
                                    uidMasked: ml.uidMasked,
                                    price: ml.price,
                                    status: 'available',
                                    description: ml.description,
                                  }).then(() => onNotice(`Approved "${ml.title}" for Buy & Sell.`))
                                }
                                className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-bold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  adminSaveMarketListing({
                                    id: ml.id,
                                    title: ml.title,
                                    ffLevel: ml.ffLevel,
                                    rankTier: ml.rankTier,
                                    evoGuns: ml.evoGuns,
                                    uidMasked: ml.uidMasked,
                                    price: ml.price,
                                    status: 'rejected',
                                    description: ml.description,
                                  }).then(() => onNotice(`Rejected "${ml.title}".`))
                                }
                                className="px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 font-bold"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => adminDeleteMarketListing(ml.id)}
                            aria-label={`Delete listing ${ml.title}`}
                            className="p-1 text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>

      <div className="rounded-xl bg-[#1C1C1C] border border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            Escrow Buy&amp;Sell Handover Orders ({marketOrders.length})
          </h2>
          <span className="text-xs font-mono text-amber-400">
            {marketOrders.filter((o) => o.status === 'escrow').length} active · {formatMoney(commissionFlat, currency)} fee
          </span>
        </div>
        {marketOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-400">
            No ID escrow orders placed yet.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {marketOrders.map((mo) => {
              const payout = calculateEscrowPayout(mo.amount, commissionFlat);
              const seller = userMap.get(mo.sellerId);
              const buyer = userMap.get(mo.buyerId);
              return (
                <div key={mo.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-white">
                      {mo.listingTitle} · {formatMoney(mo.amount, currency)}
                    </div>
                    <div className="text-zinc-300">
                      Seller: <span className="text-emerald-300 font-semibold">{seller?.ffName || seller?.name || mo.sellerId}</span>
                      {seller?.email ? ` (${seller.email})` : ''}
                      {seller?.phone ? ` · ${seller.phone}` : ''}
                    </div>
                    <div className="text-zinc-400">
                      Buyer: <span className="text-sky-300 font-semibold">{mo.buyerName}</span>
                      {buyer?.email ? ` (${buyer.email})` : ''} · Contact:{' '}
                      <span className="font-mono text-emerald-300">{mo.buyerContact}</span> · Fee:{' '}
                      <span className="text-amber-300">{formatMoney(payout.commission, currency)}</span> · Status:{' '}
                      <span className="uppercase font-bold text-white">{mo.status}</span>
                    </div>
                  </div>
                  {mo.status === 'escrow' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={noteMap[mo.id] || ''}
                        onChange={(e) => setNoteMap((p) => ({ ...p, [mo.id]: e.target.value }))}
                        placeholder="Handover reference note"
                        className="rounded-lg bg-[#121212] border border-white/10 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={busyId === mo.id}
                        onClick={() => handleSettleMarket(mo, 'completed')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold"
                      >
                        Complete Deal &amp; Pay Seller (net {formatMoney(payout.sellerPayout, currency)})
                      </button>
                      <button
                        type="button"
                        disabled={busyId === mo.id}
                        onClick={() => handleSettleMarket(mo, 'refunded')}
                        className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-bold"
                      >
                        Refund Buyer
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-zinc-400">{mo.adminNote}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Photo Lightbox Gallery Modal */}
      {galleryListing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Listing Photo Gallery"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-[#1C1C1C] border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">{galleryListing.title}</h3>
                <p className="text-[11px] text-zinc-400">
                  Seller: {galleryListing.sellerName} · {galleryPhotos.length} photo(s)
                </p>
              </div>
              <button
                type="button"
                aria-label="Close gallery"
                onClick={() => setGalleryListing(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {galleryLoading ? (
                <div className="aspect-video rounded-xl bg-black/50 flex items-center justify-center text-xs text-zinc-400">
                  Loading uploaded screenshots...
                </div>
              ) : galleryPhotos.length === 0 ? (
                <div className="aspect-video rounded-xl bg-black/50 flex items-center justify-center text-xs text-zinc-400">
                  No screenshots uploaded for this listing.
                </div>
              ) : (
                <>
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-black flex items-center justify-center">
                    <img
                      src={galleryPhotos[galleryIndex]}
                      alt={`${galleryListing.title} screenshot ${galleryIndex + 1}`}
                      className="max-h-full max-w-full object-contain"
                    />
                    {galleryPhotos.length > 1 && (
                      <>
                        <button
                          type="button"
                          aria-label="Previous photo"
                          onClick={() =>
                            setGalleryIndex((i) => (i - 1 + galleryPhotos.length) % galleryPhotos.length)
                          }
                          className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Next photo"
                          onClick={() => setGalleryIndex((i) => (i + 1) % galleryPhotos.length)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[11px] font-mono text-white">
                      {galleryIndex + 1} / {galleryPhotos.length}
                    </span>
                  </div>
                  {galleryPhotos.length > 1 && (
                    <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5 max-h-24 overflow-y-auto">
                      {galleryPhotos.map((src, i) => (
                        <button
                          key={`${i}_${src.slice(-6)}`}
                          type="button"
                          onClick={() => setGalleryIndex(i)}
                          className={`aspect-square rounded overflow-hidden border-2 ${
                            i === galleryIndex ? 'border-[#10B981]' : 'border-transparent opacity-60 hover:opacity-100'
                          }`}
                        >
                          <img src={src} alt={`Thumb ${i + 1}`} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
