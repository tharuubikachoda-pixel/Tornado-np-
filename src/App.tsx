import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
  type Query,
} from 'firebase/firestore';
import {
  Bell,
  Home,
  ShieldCheck,
  Trophy,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { formatMoney } from './lib/api';
import {
  auth,
  db,
  FIRESTORE_UPGRADE_URL,
  handleListenerError,
  isAuthorizedAdmin,
  isQuotaBlocked,
  OperationType,
  subscribeQuotaExceeded,
  testConnection,
  timestampToIso,
} from './lib/firebase';
import {
  mapChallengeDoc,
  mapGameDoc,
  mapMarketListingDoc,
  mapMarketOrderDoc,
  mapTopupOrderDoc,
  mapTopupPackageDoc,
  mapTournamentDoc,
  mapUserDoc,
} from './lib/firestoreService';
import {
  dismissPushPrompt,
  getNotificationPermission,
  hasSeenNotificationId,
  isPushPromptDismissed,
  markNotificationIdsSeen,
  requestNotificationPermission,
  showDeviceNotification,
  type DeviceNotifPermission,
} from './lib/pushNotifications';
import {
  AVATAR_PRESETS,
  DEFAULT_SETTINGS,
  DEFAULT_TOPUP_PACKAGES,
} from './lib/seedData';
import { applyThemeToDocument, parseCustomThemeJson } from './lib/themeEngine';
import { buildLeaderboard, getTotalUserBalance } from './shared/rules';
import type {
  AppSettings,
  Banner,
  Challenge,
  DepositRequest,
  GameItem,
  MarketListing,
  MarketOrder,
  MatchResult,
  NotificationItem,
  Registration,
  SupportTicket,
  TopupOrder,
  TopupPackage,
  Tournament,
  Transaction,
  User,
  WithdrawalRequest,
} from './shared/types';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeDashboard, type TournamentNavPreset } from './components/HomeDashboard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);
const ChallengesView = lazy(() =>
  import('./components/ChallengesView').then((m) => ({ default: m.ChallengesView }))
);
const EarnView = lazy(() =>
  import('./components/EarnView').then((m) => ({ default: m.EarnView }))
);
const LeaderboardView = lazy(() =>
  import('./components/LeaderboardView').then((m) => ({ default: m.LeaderboardView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const SupportAndInfoView = lazy(() =>
  import('./components/SupportAndInfoView').then((m) => ({ default: m.SupportAndInfoView }))
);
const TournamentDetailModal = lazy(() =>
  import('./components/TournamentDetailModal').then((m) => ({ default: m.TournamentDetailModal }))
);
const TournamentsView = lazy(() =>
  import('./components/TournamentsView').then((m) => ({ default: m.TournamentsView }))
);
const WalletView = lazy(() =>
  import('./components/WalletView').then((m) => ({ default: m.WalletView }))
);

function TabLoader() {
  return (
    <div className="py-16 flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-blue-500/30 border-t-[#3B82F6] animate-spin" />
    </div>
  );
}

type AppTab =
  | 'home'
  | 'tournaments'
  | 'challenges'
  | 'store'
  | 'earn'
  | 'my-matches'
  | 'leaderboard'
  | 'wallet'
  | 'profile'
  | 'support'
  | 'rules'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'admin';

const PUBLIC_CACHE_KEY = 'tornadonp_public_cache_v3';
const PUBLIC_CACHE_TTL_MS = 3 * 60 * 1000;

interface PublicCachePayload {
  ts: number;
  settings?: AppSettings;
  banners?: Banner[];
  games?: GameItem[];
  tournaments?: Tournament[];
  challenges?: Challenge[];
  results?: MatchResult[];
  publicPlayers?: User[];
  publicRosters?: Array<{
    tournamentId: string;
    slotNumber: number;
    ffName: string;
    ffUid: string;
    teamName: string;
    partnerUids?: string[];
    status: string;
  }>;
  broadcastNotifs?: NotificationItem[];
  topupPackages?: TopupPackage[];
  marketListings?: MarketListing[];
}

function readPublicCache(): PublicCachePayload | null {
  try {
    const raw = sessionStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicCachePayload;
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > PUBLIC_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePublicCache(payload: PublicCachePayload): void {
  try {
    sessionStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function detectAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = (window.location.hash || '').toLowerCase();
  const path = (window.location.pathname || '').toLowerCase();
  const params = new URLSearchParams(window.location.search || '');
  return (
    hash === '#/admin' ||
    hash.startsWith('#/admin/') ||
    path === '/admin' ||
    path.startsWith('/admin/') ||
    params.get('admin') === '1'
  );
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => detectAdminRoute());
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [walletInitialTab, setWalletInitialTab] = useState<'history' | 'add' | 'withdraw' | 'refund'>('history');
  const [tournamentPreset, setTournamentPreset] = useState<TournamentNavPreset | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(detectAdminRoute());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(() => isQuotaBlocked());

  const [userProfile, setUserProfile] = useState<User | null>(null);
  const [profileMissing, setProfileMissing] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [games, setGames] = useState<GameItem[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [topupPackages, setTopupPackages] = useState<TopupPackage[]>(DEFAULT_TOPUP_PACKAGES);
  const [marketListings, setMarketListings] = useState<MarketListing[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [publicPlayers, setPublicPlayers] = useState<User[]>([]);
  const [publicRosters, setPublicRosters] = useState<
    Array<{
      tournamentId: string;
      slotNumber: number;
      ffName: string;
      ffUid: string;
      teamName: string;
      partnerUids?: string[];
      status: string;
    }>
  >([]);
  const [broadcastNotifs, setBroadcastNotifs] = useState<NotificationItem[]>([]);

  const [userRegistrations, setUserRegistrations] = useState<Registration[]>([]);
  const [userTransactions, setUserTransactions] = useState<Transaction[]>([]);
  const [userDeposits, setUserDeposits] = useState<DepositRequest[]>([]);
  const [userWithdrawals, setUserWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [userTickets, setUserTickets] = useState<SupportTicket[]>([]);
  const [userTopupOrders, setUserTopupOrders] = useState<TopupOrder[]>([]);
  const [userMarketOrders, setUserMarketOrders] = useState<MarketOrder[]>([]);
  const [personalNotifs, setPersonalNotifs] = useState<NotificationItem[]>([]);

  const loadPublicData = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = readPublicCache();
      if (cached) {
        if (cached.settings) setSettings(cached.settings);
        if (Array.isArray(cached.banners)) setBanners(cached.banners);
        if (Array.isArray(cached.games)) setGames(cached.games);
        if (Array.isArray(cached.tournaments)) setTournaments(cached.tournaments);
        if (Array.isArray(cached.challenges)) setChallenges(cached.challenges);
        if (Array.isArray(cached.results)) setResults(cached.results);
        if (Array.isArray(cached.publicPlayers)) setPublicPlayers(cached.publicPlayers);
        if (Array.isArray(cached.publicRosters)) setPublicRosters(cached.publicRosters);
        if (Array.isArray(cached.broadcastNotifs)) setBroadcastNotifs(cached.broadcastNotifs);
        if (cached.topupPackages && cached.topupPackages.length > 0) {
          setTopupPackages(cached.topupPackages);
        }
        if (Array.isArray(cached.marketListings)) setMarketListings(cached.marketListings);
        return;
      }
    }

    if (isQuotaBlocked()) return;

    const nextCache: PublicCachePayload = { ts: Date.now() };

    const safeGet = async <T,>(
      path: string,
      op: OperationType,
      fn: () => Promise<T>
    ): Promise<T | null> => {
      if (isQuotaBlocked()) return null;
      try {
        return await fn();
      } catch (err) {
        handleListenerError(err, op, path);
        return null;
      }
    };

    const settingsSnap = await safeGet('settings/global', OperationType.GET, () =>
      getDoc(doc(db, 'settings', 'global'))
    );
    if (settingsSnap && settingsSnap.exists()) {
      const d = settingsSnap.data();
      const rawName = String(d.platformName || DEFAULT_SETTINGS.platformName);
      const rawCur = String(d.currencySymbol || DEFAULT_SETTINGS.currencySymbol);
      const parsedSettings: AppSettings = {
        platformName:
          rawName === 'BooyahArena' || rawName === 'NepaliAdda'
            ? DEFAULT_SETTINGS.platformName
            : rawName,
        currencySymbol: rawCur === '₹' ? DEFAULT_SETTINGS.currencySymbol : rawCur,
        minDeposit: Number(d.minDeposit ?? DEFAULT_SETTINGS.minDeposit),
        minWithdrawal: Number(d.minWithdrawal ?? DEFAULT_SETTINGS.minWithdrawal),
        referralBonus: Number(d.referralBonus ?? DEFAULT_SETTINGS.referralBonus),
        supportEmail: String(d.supportEmail || DEFAULT_SETTINGS.supportEmail),
        maintenanceMode: Boolean(d.maintenanceMode),
        announcementText: String(d.announcementText || DEFAULT_SETTINGS.announcementText || ''),
        alertSeverity:
          d.alertSeverity === 'warning' || d.alertSeverity === 'urgent' ? d.alertSeverity : 'info',
        depositQrUrl: String(d.depositQrUrl || DEFAULT_SETTINGS.depositQrUrl || ''),
        enableTopup: d.enableTopup === undefined ? true : Boolean(d.enableTopup),
        enableMarketplace: d.enableMarketplace === undefined ? true : Boolean(d.enableMarketplace),
        challengeCommissionPct: Number(
          d.challengeCommissionPct ?? DEFAULT_SETTINGS.challengeCommissionPct ?? 10
        ),
        challengeRoomTimeoutMins: Number(
          d.challengeRoomTimeoutMins ?? DEFAULT_SETTINGS.challengeRoomTimeoutMins ?? 5
        ),
        challengeAllowedModes: String(
          d.challengeAllowedModes || DEFAULT_SETTINGS.challengeAllowedModes || 'lonewolf,clash_squad'
        ),
        challengeDefaultRounds: Number(
          d.challengeDefaultRounds ?? DEFAULT_SETTINGS.challengeDefaultRounds ?? 9
        ),
        challengeMinEntry: Number(
          d.challengeMinEntry ?? DEFAULT_SETTINGS.challengeMinEntry ?? 10
        ),
        challengeDefaultThrowable:
          d.challengeDefaultThrowable === 'No' ? 'No' : 'Yes',
        challengeDefaultSkill:
          d.challengeDefaultSkill === 'Yes' ? 'Yes' : 'No',
        challengeDefaultHeadshot:
          d.challengeDefaultHeadshot === 'No' ? 'No' : 'Yes',
        challengeDefaultGunAttr:
          d.challengeDefaultGunAttr === 'Yes' ? 'Yes' : 'No',
        challengeRulesText: String(
          d.challengeRulesText || DEFAULT_SETTINGS.challengeRulesText || ''
        ),
        challengeCsRulesText: String(
          d.challengeCsRulesText || DEFAULT_SETTINGS.challengeCsRulesText || ''
        ),
        challengeLwRulesText: String(
          d.challengeLwRulesText || DEFAULT_SETTINGS.challengeLwRulesText || ''
        ),
        marketCommissionFlat: Number(
          d.marketCommissionFlat ?? DEFAULT_SETTINGS.marketCommissionFlat ?? 50
        ),
        diamondRatePer100: Number(
          d.diamondRatePer100 ?? DEFAULT_SETTINGS.diamondRatePer100 ?? 125
        ),
        logoUrl: String(d.logoUrl || DEFAULT_SETTINGS.logoUrl || ''),
        aiSupportEnabled:
          d.aiSupportEnabled === undefined
            ? DEFAULT_SETTINGS.aiSupportEnabled
            : Boolean(d.aiSupportEnabled),
        aiSupportBotName: String(d.aiSupportBotName || DEFAULT_SETTINGS.aiSupportBotName || ''),
        aiSupportGreeting: String(d.aiSupportGreeting || DEFAULT_SETTINGS.aiSupportGreeting || ''),
        aiSupportHours: String(d.aiSupportHours || DEFAULT_SETTINGS.aiSupportHours || ''),
        aiSupportFaq: String(d.aiSupportFaq || DEFAULT_SETTINGS.aiSupportFaq || ''),
        staffRoles: String(d.staffRoles || DEFAULT_SETTINGS.staffRoles || ''),
        apkDownloadUrl: String(d.apkDownloadUrl || ''),
        customThemeJson: String(d.customThemeJson || ''),
        rulesText: String(d.rulesText || DEFAULT_SETTINGS.rulesText),
        aboutText: String(d.aboutText || DEFAULT_SETTINGS.aboutText),
        privacyText: String(d.privacyText || DEFAULT_SETTINGS.privacyText),
        termsText: String(d.termsText || DEFAULT_SETTINGS.termsText),
      };
      setSettings(parsedSettings);
      nextCache.settings = parsedSettings;
    }

    if (isQuotaBlocked()) return;

    const [
      bannersSnap,
      gamesSnap,
      tournamentsSnap,
      challengesSnap,
      resultsSnap,
      publicPlayersSnap,
      publicRostersSnap,
      broadcastSnap,
      topupSnap,
      marketSnap,
    ] = await Promise.all([
      safeGet('banners', OperationType.LIST, () =>
        getDocs(query(collection(db, 'banners'), limit(30)))
      ),
      safeGet('games', OperationType.LIST, () =>
        getDocs(query(collection(db, 'games'), limit(40)))
      ),
      safeGet('tournaments', OperationType.LIST, () =>
        getDocs(query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'), limit(40)))
      ),
      safeGet('challenges', OperationType.LIST, () =>
        getDocs(query(collection(db, 'challenges'), orderBy('createdAt', 'desc'), limit(40)))
      ),
      safeGet('results', OperationType.LIST, () =>
        getDocs(query(collection(db, 'results'), limit(60)))
      ),
      safeGet('publicPlayers', OperationType.LIST, () =>
        getDocs(query(collection(db, 'publicPlayers'), limit(50)))
      ),
      safeGet('publicRosters', OperationType.LIST, () =>
        getDocs(query(collection(db, 'publicRosters'), limit(100)))
      ),
      safeGet('notifications', OperationType.LIST, () =>
        getDocs(query(collection(db, 'notifications'), where('userId', '==', 'all'), limit(30)))
      ),
      safeGet('topupPackages', OperationType.LIST, () =>
        getDocs(query(collection(db, 'topupPackages'), limit(20)))
      ),
      safeGet('marketListings', OperationType.LIST, () =>
        getDocs(query(collection(db, 'marketListings'), orderBy('createdAt', 'desc'), limit(30)))
      ),
    ]);

    if (bannersSnap) {
      const list = bannersSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || ''),
            subtitle: String(data.subtitle || ''),
            imageUrl: String(data.imageUrl || ''),
            ctaLabel: String(data.ctaLabel || ''),
            targetTab: String(data.targetTab || ''),
            linkUrl: typeof data.linkUrl === 'string' && data.linkUrl ? data.linkUrl : undefined,
            active: Boolean(data.active),
            order: Number(data.order || 0),
          };
        })
        .filter((b) => b.active)
        .sort((a, b) => a.order - b.order);
      setBanners(list);
      nextCache.banners = list;
    }

    if (gamesSnap) {
      const list = gamesSnap.docs
        .map((d) => mapGameDoc(d.id, d.data()))
        .filter((g) => g.active)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      setGames(list);
      nextCache.games = list;
    }

    if (tournamentsSnap) {
      const list = tournamentsSnap.docs.map((d) => mapTournamentDoc(d.id, d.data()));
      setTournaments(list);
      nextCache.tournaments = list;
    }

    if (challengesSnap) {
      const list = challengesSnap.docs.map((d) => mapChallengeDoc(d.id, d.data()));
      setChallenges(list);
      nextCache.challenges = list;
    }

    if (resultsSnap) {
      const list = resultsSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          tournamentId: String(data.tournamentId || ''),
          userId: String(data.userId || ''),
          ffUid: String(data.ffUid || ''),
          ffName: String(data.ffName || ''),
          rank: Number(data.rank || 1),
          kills: Number(data.kills || 0),
          killPoints: Number(data.killPoints || 0),
          prizeWon: Number(data.prizeWon || 0),
          payoutCredited: Boolean(data.payoutCredited),
          recordedAt: timestampToIso(data.createdAt),
        };
      });
      setResults(list);
      nextCache.results = list;
    }

    if (publicPlayersSnap) {
      const list = publicPlayersSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.ffName || ''),
          email: '',
          phone: '',
          ffUid: String(data.ffUid || ''),
          ffName: String(data.ffName || ''),
          avatarUrl: String(data.avatarUrl || AVATAR_PRESETS[0]),
          bio: '',
          depositBalance: 0,
          winningBalance: 0,
          verified: Boolean(data.verified),
          blocked: Boolean(data.blocked),
          referralCode: '',
          referredBy: null,
          matchesPlayed: Number(data.matchesPlayed || 0),
          matchesWon: Number(data.matchesWon || 0),
          totalKills: Number(data.totalKills || 0),
          totalEarnings: Number(data.totalEarnings || 0),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      setPublicPlayers(list);
      nextCache.publicPlayers = list;
    }

    if (publicRostersSnap) {
      const list = publicRostersSnap.docs.map((d) => {
        const data = d.data();
        return {
          tournamentId: String(data.tournamentId || ''),
          slotNumber: Number(data.slotNumber || 1),
          ffName: String(data.ffName || ''),
          ffUid: String(data.ffUid || ''),
          teamName: String(data.teamName || ''),
          partnerUids: Array.isArray(data.partnerUids) ? data.partnerUids.map(String) : [],
          status: String(data.status || 'joined'),
        };
      });
      setPublicRosters(list);
      nextCache.publicRosters = list;
    }

    if (broadcastSnap) {
      const list = broadcastSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: 'all',
          title: String(data.title || ''),
          message: String(data.message || ''),
          category: (data.category as NotificationItem['category']) || 'system',
          readBy: Array.isArray(data.readBy) ? data.readBy.map(String) : [],
          createdAt: timestampToIso(data.createdAt),
        };
      });
      setBroadcastNotifs(list);
      nextCache.broadcastNotifs = list;
    }

    if (topupSnap && !topupSnap.empty) {
      const list = topupSnap.docs.map((d) => mapTopupPackageDoc(d.id, d.data()));
      setTopupPackages(list);
      nextCache.topupPackages = list;
    }

    if (marketSnap) {
      const list = marketSnap.docs.map((d) => mapMarketListingDoc(d.id, d.data()));
      setMarketListings(list);
      nextCache.marketListings = list;
    }

    if (!isQuotaBlocked()) {
      writePublicCache(nextCache);
    }
  }, []);

  const loadUserCollections = useCallback(async (uid: string) => {
    if (isQuotaBlocked()) return;

    const safeList = async (path: string, q: Query<DocumentData>) => {
      if (isQuotaBlocked()) return null;
      try {
        return await getDocs(q);
      } catch (err) {
        handleListenerError(err, OperationType.LIST, path);
        return null;
      }
    };

    const [
      regSnap,
      txSnap,
      depSnap,
      wdSnap,
      tktSnap,
      notifSnap,
      topupOrderSnap,
      marketOrderSnap,
    ] = await Promise.all([
      safeList('registrations', query(collection(db, 'registrations'), where('userId', '==', uid), limit(50))),
      safeList('transactions', query(collection(db, 'transactions'), where('userId', '==', uid), limit(50))),
      safeList('deposits', query(collection(db, 'deposits'), where('userId', '==', uid), limit(30))),
      safeList('withdrawals', query(collection(db, 'withdrawals'), where('userId', '==', uid), limit(30))),
      safeList('tickets', query(collection(db, 'tickets'), where('userId', '==', uid), limit(30))),
      safeList('notifications', query(collection(db, 'notifications'), where('userId', '==', uid), limit(30))),
      safeList('topupOrders', query(collection(db, 'topupOrders'), where('userId', '==', uid), limit(30))),
      safeList('marketOrders', query(collection(db, 'marketOrders'), where('buyerId', '==', uid), limit(30))),
    ]);

    if (regSnap) {
      setUserRegistrations(
        regSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tournamentId: String(data.tournamentId || ''),
            userId: String(data.userId || ''),
            slotNumber: Number(data.slotNumber || 1),
            ffUid: String(data.ffUid || ''),
            ffName: String(data.ffName || ''),
            teamName: String(data.teamName || ''),
            partnerNames: Array.isArray(data.partnerNames) ? data.partnerNames.map(String) : [],
            partnerUids: Array.isArray(data.partnerUids) ? data.partnerUids.map(String) : [],
            paidAmount: Number(data.paidAmount || 0),
            promoCodeUsed: data.promoCodeUsed ? String(data.promoCodeUsed) : null,
            status: (data.status as 'joined' | 'refunded') || 'joined',
            joinedAt: timestampToIso(data.createdAt),
          };
        })
      );
    }

    if (txSnap) {
      const list = txSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          type: data.type as Transaction['type'],
          amount: Number(data.amount || 0),
          direction: (data.direction as 'credit' | 'debit') || 'credit',
          status: data.status as Transaction['status'],
          referenceId: String(data.referenceId || ''),
          description: String(data.description || ''),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setUserTransactions(list);
    }

    if (depSnap) {
      const list = depSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          amount: Number(data.amount || 0),
          method: String(data.method || ''),
          utrNumber: String(data.utrNumber || ''),
          promoCode: data.promoCode ? String(data.promoCode) : null,
          proofImageUrl: data.proofImageUrl ? String(data.proofImageUrl) : null,
          status: (data.status as DepositRequest['status']) || 'pending',
          adminNote: String(data.adminNote || ''),
          createdAt: timestampToIso(data.createdAt),
          reviewedAt: data.updatedAt ? timestampToIso(data.updatedAt) : null,
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setUserDeposits(list);
    }

    if (wdSnap) {
      const list = wdSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          amount: Number(data.amount || 0),
          method: String(data.method || ''),
          accountDetails: String(data.accountDetails || ''),
          qrImageUrl: typeof data.qrImageUrl === 'string' && data.qrImageUrl ? data.qrImageUrl : undefined,
          status: (data.status as WithdrawalRequest['status']) || 'pending',
          adminNote: String(data.adminNote || ''),
          createdAt: timestampToIso(data.createdAt),
          reviewedAt: data.updatedAt ? timestampToIso(data.updatedAt) : null,
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setUserWithdrawals(list);
    }

    if (tktSnap) {
      const list = tktSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          category: String(data.category || ''),
          subject: String(data.subject || ''),
          status: (data.status as SupportTicket['status']) || 'open',
          replies: Array.isArray(data.replies) ? data.replies : [],
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setUserTickets(list);
    }

    if (notifSnap) {
      setPersonalNotifs(
        notifSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: uid,
            title: String(data.title || ''),
            message: String(data.message || ''),
            category: (data.category as NotificationItem['category']) || 'system',
            readBy: Array.isArray(data.readBy) ? data.readBy.map(String) : [],
            createdAt: timestampToIso(data.createdAt),
          };
        })
      );
    }

    if (topupOrderSnap) {
      const list = topupOrderSnap.docs.map((d) => mapTopupOrderDoc(d.id, d.data()));
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setUserTopupOrders(list);
    }

    if (marketOrderSnap) {
      const list = marketOrderSnap.docs.map((d) => mapMarketOrderDoc(d.id, d.data()));
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setUserMarketOrders(list);
    }
  }, []);

  useEffect(() => {
    const unsubQuota = subscribeQuotaExceeded((blocked) => {
      setQuotaExceeded(blocked);
    });
    void testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
      if (!u) {
        setUserProfile(null);
        setProfileMissing(false);
        setUserRegistrations([]);
        setUserTransactions([]);
        setUserDeposits([]);
        setUserWithdrawals([]);
        setUserTickets([]);
        setUserTopupOrders([]);
        setUserMarketOrders([]);
        setPersonalNotifs([]);
      }
    });
    return () => {
      unsubQuota();
      unsub();
    };
  }, []);

  const [notifPerm, setNotifPerm] = useState<DeviceNotifPermission>(() =>
    getNotificationPermission()
  );
  const [pushBannerHidden, setPushBannerHidden] = useState<boolean>(() =>
    isPushPromptDismissed()
  );
  const initialBroadcastLoadedRef = useRef(false);
  const initialPersonalLoadedRef = useRef(false);

  const handleEnablePushAlerts = useCallback(async () => {
    const res = await requestNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      await showDeviceNotification({
        title: 'Tornado Np Alerts Enabled',
        body: 'You will now receive instant Room IDs, match updates & announcements.',
        tag: 'tornado-welcome-push',
        url: '/',
      });
    }
  }, []);

  useEffect(() => {
    void loadPublicData(false);
  }, [loadPublicData]);

  // Real-time sync for banners, games, tournaments, and broadcast notifications
  // so Admin changes (new banner, new game, room published, push alerts) appear instantly.
  useEffect(() => {
    if (isQuotaBlocked()) return;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'global'),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          setSettings((prev) => ({
            ...prev,
            platformName: String(d.platformName || prev.platformName),
            currencySymbol: String(d.currencySymbol || prev.currencySymbol),
            announcementText: String(d.announcementText || ''),
            logoUrl: String(d.logoUrl || prev.logoUrl || ''),
            apkDownloadUrl: String(d.apkDownloadUrl || ''),
            customThemeJson: String(d.customThemeJson || ''),
            maintenanceMode: Boolean(d.maintenanceMode),
          }));
        },
        () => {
          // ignore transient settings errors
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'banners'), limit(30)),
        (snap) => {
          const list = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                title: String(data.title || ''),
                subtitle: String(data.subtitle || ''),
                imageUrl: String(data.imageUrl || ''),
                ctaLabel: String(data.ctaLabel || ''),
                targetTab: String(data.targetTab || ''),
                linkUrl:
                  typeof data.linkUrl === 'string' && data.linkUrl
                    ? data.linkUrl
                    : undefined,
                active: Boolean(data.active),
                order: Number(data.order || 0),
              };
            })
            .filter((b) => b.active)
            .sort((a, b) => a.order - b.order);
          setBanners(list);
        },
        (err) => handleListenerError(err, OperationType.LIST, 'banners')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'games'), limit(40)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapGameDoc(d.id, d.data()))
            .filter((g) => g.active)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          setGames(list);
        },
        (err) => handleListenerError(err, OperationType.LIST, 'games')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => mapTournamentDoc(d.id, d.data()));
          setTournaments(list);
        },
        (err) => handleListenerError(err, OperationType.LIST, 'tournaments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'notifications'),
          where('userId', '==', 'all'),
          limit(30)
        ),
        (snap) => {
          const list: NotificationItem[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                userId: String(data.userId || 'all'),
                title: String(data.title || ''),
                message: String(data.message || ''),
                category: (data.category as NotificationItem['category']) || 'system',
                readBy: Array.isArray(data.readBy) ? (data.readBy as string[]) : [],
                createdAt: timestampToIso(data.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          if (!initialBroadcastLoadedRef.current) {
            initialBroadcastLoadedRef.current = true;
            markNotificationIdsSeen(list.map((n) => n.id));
          } else {
            const fresh = list.filter((n) => !hasSeenNotificationId(n.id));
            if (fresh.length > 0) {
              markNotificationIdsSeen(fresh.map((n) => n.id));
              for (const n of fresh.slice(0, 3)) {
                void showDeviceNotification({
                  title: n.title || 'Tornado Np',
                  body: n.message,
                  tag: n.id,
                  url: '/',
                });
              }
            }
          }
          setBroadcastNotifs(list);
        },
        (err) => handleListenerError(err, OperationType.LIST, 'notifications')
      )
    );

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (isQuotaBlocked()) return;
    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    let privateData: Record<string, unknown> | null = null;
    let publicStats: Record<string, unknown> | undefined = undefined;

    const syncUser = () => {
      if (privateData) {
        setUserProfile(mapUserDoc(uid, privateData, publicStats));
        setProfileMissing(false);
      }
    };

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            privateData = snap.data();
            syncUser();
          } else {
            privateData = null;
            setUserProfile(null);
            setProfileMissing(true);
            if (!isAuthorizedAdmin(firebaseUser.email, firebaseUser.emailVerified)) {
              setAuthModalOpen(true);
            }
          }
        },
        (err) => handleListenerError(err, OperationType.GET, `users/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'publicPlayers', uid),
        (snap) => {
          if (snap.exists()) {
            publicStats = snap.data();
            syncUser();
          }
        },
        (err) => handleListenerError(err, OperationType.GET, `publicPlayers/${uid}`)
      )
    );

    initialPersonalLoadedRef.current = false;
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'notifications'),
          where('userId', '==', uid),
          limit(30)
        ),
        (snap) => {
          const list: NotificationItem[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                userId: String(data.userId || uid),
                title: String(data.title || ''),
                message: String(data.message || ''),
                category: (data.category as NotificationItem['category']) || 'system',
                readBy: Array.isArray(data.readBy) ? (data.readBy as string[]) : [],
                createdAt: timestampToIso(data.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          if (!initialPersonalLoadedRef.current) {
            initialPersonalLoadedRef.current = true;
            markNotificationIdsSeen(list.map((n) => n.id));
          } else {
            const fresh = list.filter((n) => !hasSeenNotificationId(n.id));
            if (fresh.length > 0) {
              markNotificationIdsSeen(fresh.map((n) => n.id));
              for (const n of fresh.slice(0, 3)) {
                void showDeviceNotification({
                  title: n.title || 'Tornado Np',
                  body: n.message,
                  tag: n.id,
                  url: '/',
                });
              }
            }
          }
          setPersonalNotifs(list);
        },
        (err) => handleListenerError(err, OperationType.LIST, 'notifications')
      )
    );

    void loadUserCollections(uid);

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, firebaseUser, loadUserCollections]);

  const notifications = useMemo(() => {
    const merged = [...personalNotifs, ...broadcastNotifs];
    merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return merged;
  }, [personalNotifs, broadcastNotifs]);

  const unreadNotifCount = useMemo(() => {
    if (!userProfile) return 0;
    return notifications.filter((n) => !n.readBy.includes(userProfile.id)).length;
  }, [notifications, userProfile]);

  const slotCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of publicRosters) {
      if (r.status === 'joined') {
        counts[r.tournamentId] = (counts[r.tournamentId] || 0) + 1;
      }
    }
    return counts;
  }, [publicRosters]);

  const rosterByTournament = useMemo(() => {
    const grouped: Record<
      string,
      Array<{ slotNumber: number; ffName: string; ffUid: string; teamName: string }>
    > = {};
    for (const r of publicRosters) {
      if (r.status === 'joined') {
        if (!grouped[r.tournamentId]) grouped[r.tournamentId] = [];
        grouped[r.tournamentId].push({
          slotNumber: r.slotNumber,
          ffName: r.ffName,
          ffUid: r.ffUid,
          teamName: r.teamName,
        });
      }
    }
    return grouped;
  }, [publicRosters]);

  const leaderboard = useMemo(() => {
    return buildLeaderboard(publicPlayers, results);
  }, [publicPlayers, results]);

  const selectedTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedTournamentId) || null,
    [tournaments, selectedTournamentId]
  );

  const handleRefreshNoop = useCallback(async () => {
    if (isQuotaBlocked()) return;
    await loadPublicData(true);
    if (firebaseUser?.uid) {
      await loadUserCollections(firebaseUser.uid);
    }
  }, [firebaseUser, loadPublicData, loadUserCollections]);

  const openAuthOrProfile = () => {
    setAuthModalOpen(true);
  };

  const navigateTab = (tab: string, preset?: TournamentNavPreset) => {
    setTournamentPreset(preset || null);
    if (
      tab === 'buysell' ||
      tab === 'id-buy' ||
      tab === 'id-sell' ||
      tab === 'store' ||
      tab === 'topup'
    ) {
      setActiveTab('home');
    } else if (tab === 'wallet-add' || tab === 'wallet-deposit') {
      setWalletInitialTab('add');
      setActiveTab('wallet');
    } else if (tab === 'wallet-withdraw') {
      setWalletInitialTab('withdraw');
      setActiveTab('wallet');
    } else if (tab === 'wallet') {
      setWalletInitialTab('history');
      setActiveTab('wallet');
    } else {
      setActiveTab(tab as AppTab);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isAdminUser = isAuthorizedAdmin(firebaseUser?.email, firebaseUser?.emailVerified);

  // Apply active AI-generated photo theme live across the entire app
  useEffect(() => {
    const parsedTheme = parseCustomThemeJson(settings.customThemeJson);
    applyThemeToDocument(parsedTheme);
  }, [settings.customThemeJson]);

  const openAdminPortal = () => {
    try {
      window.location.hash = '#/admin';
    } catch {
      // Ignore hash restrictions
    }
    setIsAdminRoute(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitAdminPortal = () => {
    if (isAdminUser) return;
    try {
      const cleanUrl = `${window.location.origin}/`;
      window.history.replaceState(null, '', cleanUrl);
    } catch {
      window.location.hash = '';
    }
    setIsAdminRoute(false);
    setActiveTab('home');
  };

  // Exclusive Admin Panel for rc0470638@gmail.com (no User Panel shown)
  if (isAdminRoute || isAdminUser) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#070B14] text-zinc-100">
          <Suspense fallback={<TabLoader />}>
            <AdminPortal
              firebaseUser={firebaseUser}
              settings={settings}
              onExitAdmin={exitAdminPortal}
              exclusiveAdminMode={isAdminUser}
            />
          </Suspense>
          <AuthModal
            open={authModalOpen}
            firebaseUser={firebaseUser}
            needsProfileSetup={profileMissing}
            onClose={() => setAuthModalOpen(false)}
            onRegistered={() => {
              if (!profileMissing) setAuthModalOpen(false);
            }}
          />
        </div>
      </ErrorBoundary>
    );
  }

  const navLinks: Array<{ id: AppTab; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'tournaments', label: 'Tournaments' },
    { id: 'challenges', label: 'Challenges' },
    { id: 'my-matches', label: 'My Match' },
    { id: 'leaderboard', label: 'Leaderboard' },
    { id: 'wallet', label: 'Wallet' },
  ];

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#060B11] text-slate-100 flex flex-col">
        {/* Tornado Np Storm Cyan Esports Header */}
        <header className="sticky top-0 z-40 h-14 md:h-16 bg-[#060B11] border-b border-cyan-500/20">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 h-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigateTab('home')}
              className="flex items-center gap-2 text-left shrink-0 min-w-0 cursor-pointer"
            >
              <img
                src={settings.logoUrl || '/pwa-192x192.png'}
                alt={settings.platformName}
                className="w-8 h-8 rounded-lg object-cover border border-cyan-400/40 shrink-0"
              />
              <span className="font-display text-base sm:text-xl font-extrabold tracking-tight text-white truncate">
                {settings.platformName}
              </span>
            </button>

            <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-1">
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigateTab(link.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === link.id
                      ? 'text-[#060B11] bg-cyan-400'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <PWAInstallButton variant="compact" apkUrl={settings.apkDownloadUrl} />
              {isAdminUser && (
                <button
                  type="button"
                  onClick={openAdminPortal}
                  aria-label="Open Admin Panel"
                  className="inline-flex h-9 items-center gap-1 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Admin</span>
                </button>
              )}
              {userProfile ? (
                <button
                  type="button"
                  onClick={() => navigateTab('wallet')}
                  aria-label="Wallet Balance"
                  className="inline-flex h-9 items-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-[#0C1520] hover:bg-[#132234] border border-cyan-500/40 text-white text-xs sm:text-sm font-extrabold whitespace-nowrap tabular-nums max-w-[130px] sm:max-w-[180px] overflow-hidden cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">{formatMoney(getTotalUserBalance(userProfile), settings.currencySymbol)}</span>
                </button>
              ) : firebaseUser && profileMissing ? (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="h-9 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#060B11] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                >
                  Complete UID
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openAuthOrProfile}
                  className="inline-flex h-9 items-center gap-1.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-[#060B11] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign In</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateTab(userProfile ? 'profile' : 'support')}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
                {unreadNotifCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-cyan-400" />
                )}
              </button>
            </div>
          </div>
        </header>

        {!isAdminUser && notifPerm === 'default' && !pushBannerHidden && (
          <div className="bg-[#0C1520] border-b border-cyan-500/20 px-4 py-2">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="text-xs text-slate-200 truncate">
                  Get instant Room ID &amp; match alerts on your phone.
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleEnablePushAlerts()}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#060B11] text-[11px] font-extrabold cursor-pointer"
                >
                  Allow
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissPushPrompt();
                    setPushBannerHidden(true);
                  }}
                  className="px-2 py-1 rounded-lg text-slate-400 hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        )}

        {quotaExceeded && (
          <div className="bg-amber-500/15 border-b border-amber-400/40 px-4 py-2.5 text-center text-xs text-amber-100">
            Daily free-tier Firestore read limit has been reached (resets at midnight Pacific). Showing saved data safely.{' '}
            <a
              href={FIRESTORE_UPGRADE_URL}
              target="_blank"
              rel="noreferrer"
              className="underline font-bold text-amber-300 hover:text-amber-200"
            >
              Manage database quota
            </a>
          </div>
        )}

        {settings.maintenanceMode && activeTab !== 'admin' && (
          <div className="bg-amber-500/15 border-b border-amber-400/35 px-4 py-2.5 text-center text-xs font-semibold text-amber-200">
            Scheduled server maintenance is active. Live custom room updates may be delayed.
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-20 md:py-8">
          {activeTab === 'home' && (
            <HomeDashboard
              user={userProfile}
              settings={settings}
              banners={banners}
              games={games}
              tournaments={tournaments}
              challenges={challenges}
              topupPackages={topupPackages}
              topupOrders={userTopupOrders}
              marketOrders={userMarketOrders}
              slotCounts={slotCounts}
              userRegistrations={userRegistrations}
              results={results}
              leaderboard={leaderboard}
              onNavigate={navigateTab}
              onSelectTournament={(t) => setSelectedTournamentId(t.id)}
              onOpenAuth={openAuthOrProfile}
            />
          )}

          <Suspense fallback={<TabLoader />}>
            {(activeTab === 'tournaments' || activeTab === 'my-matches') && (
              <TournamentsView
                mode={activeTab === 'my-matches' ? 'my-matches' : 'all'}
                user={userProfile}
                currency={settings.currencySymbol}
                tournaments={tournaments}
                games={games}
                challenges={challenges}
                publicRosters={publicRosters}
                slotCounts={slotCounts}
                userRegistrations={userRegistrations}
                initialPreset={tournamentPreset}
                onSelectTournament={(t) => setSelectedTournamentId(t.id)}
                onNavigate={navigateTab}
                onRefresh={handleRefreshNoop}
                onOpenAuth={openAuthOrProfile}
              />
            )}

            {activeTab === 'challenges' && (
              <ChallengesView
                user={userProfile}
                settings={settings}
                currency={settings.currencySymbol}
                challenges={challenges}
                games={games}
                initialModeFilter={tournamentPreset?.challengeMode || 'all'}
                initialGameId={tournamentPreset?.gameId || ''}
                onRefresh={handleRefreshNoop}
                onOpenAuth={openAuthOrProfile}
              />
            )}

            {activeTab === 'earn' && (
              <EarnView
                user={userProfile}
                settings={settings}
                onOpenAuth={openAuthOrProfile}
                onNavigate={navigateTab}
              />
            )}

            {activeTab === 'leaderboard' && (
              <LeaderboardView
                currency={settings.currencySymbol}
                leaderboard={leaderboard}
                tournaments={tournaments}
                results={results}
                onSelectTournament={(t) => setSelectedTournamentId(t.id)}
              />
            )}

            {activeTab === 'wallet' && (
              <WalletView
                key={walletInitialTab}
                initialTab={walletInitialTab}
                user={userProfile}
                settings={settings}
                transactions={userTransactions}
                deposits={userDeposits}
                withdrawals={userWithdrawals}
                onRefresh={handleRefreshNoop}
                onNavigate={navigateTab}
                onOpenAuth={openAuthOrProfile}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                user={userProfile}
                firebaseUser={firebaseUser}
                isAdmin={isAdminUser}
                onOpenAdmin={openAdminPortal}
                currency={settings.currencySymbol}
                avatarPresets={AVATAR_PRESETS}
                notifications={notifications}
                onRefresh={handleRefreshNoop}
                onLoggedOut={() => navigateTab('home')}
                onOpenAuth={openAuthOrProfile}
                onNavigate={navigateTab}
                apkUrl={settings.apkDownloadUrl}
              />
            )}

            {(activeTab === 'support' ||
              activeTab === 'rules' ||
              activeTab === 'about' ||
              activeTab === 'privacy' ||
              activeTab === 'terms') && (
              <SupportAndInfoView
                key={activeTab}
                initialSection={activeTab === 'support' ? 'tickets' : activeTab}
                user={userProfile}
                settings={settings}
                tickets={userTickets}
                onRefresh={handleRefreshNoop}
                onOpenAuth={openAuthOrProfile}
              />
            )}
          </Suspense>

          {activeTab === 'admin' && (
            <div className="rounded-2xl bg-[#0B1220] border border-blue-500/20 p-8 text-center text-sm text-slate-300">
              Admin Console is hosted separately. Please use your private admin link.
            </div>
          )}
        </main>

        <OfflineIndicator />

        {/* Tornado Np Storm Cyan Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#060B11] border-t border-cyan-500/20 grid grid-cols-4 px-2"
        >
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'wallet', label: 'Wallet', icon: Wallet },
            { id: 'leaderboard', label: 'Ranks', icon: Trophy },
            { id: 'profile', label: 'Me', icon: UserIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer"
              >
                <span
                  className={`px-4 py-1 rounded-xl transition-colors ${
                    active ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className={active ? 'text-white' : 'text-slate-400'}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <footer className="border-t border-cyan-500/15 bg-[#060B11] py-5 mb-16 lg:mb-0">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div>
              © {new Date().getFullYear()} {settings.platformName} · Nepal Free Fire Esports
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => navigateTab('rules')} className="hover:text-white cursor-pointer">
                Rules
              </button>
              <button type="button" onClick={() => navigateTab('about')} className="hover:text-white cursor-pointer">
                About
              </button>
              <button type="button" onClick={() => navigateTab('privacy')} className="hover:text-white cursor-pointer">
                Privacy
              </button>
              <button type="button" onClick={() => navigateTab('terms')} className="hover:text-white cursor-pointer">
                Terms
              </button>
              <button type="button" onClick={() => navigateTab('support')} className="hover:text-white cursor-pointer">
                Support
              </button>
            </div>
          </div>
        </footer>

        <AuthModal
          open={authModalOpen}
          firebaseUser={firebaseUser}
          needsProfileSetup={profileMissing}
          onClose={() => setAuthModalOpen(false)}
          onRegistered={() => {
            if (!profileMissing) setAuthModalOpen(false);
          }}
        />

        {selectedTournament && (
          <Suspense fallback={null}>
            <TournamentDetailModal
              tournament={selectedTournament}
              user={userProfile}
              currency={settings.currencySymbol}
              slotCount={Math.max(
                slotCounts[selectedTournament.id] || 0,
                selectedTournament.joinedCount || 0
              )}
              roster={rosterByTournament[selectedTournament.id] || []}
              userRegistrations={userRegistrations}
              matchResults={results.filter((r) => r.tournamentId === selectedTournament.id)}
              onClose={() => setSelectedTournamentId(null)}
              onRequireAuth={() => {
                setSelectedTournamentId(null);
                setAuthModalOpen(true);
              }}
              onJoined={handleRefreshNoop}
            />
          </Suspense>
        )}
      </div>
    </ErrorBoundary>
  );
}
