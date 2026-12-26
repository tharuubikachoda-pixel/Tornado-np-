import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  type DocumentData,
  type Query,
} from 'firebase/firestore';
import {
  Activity,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  Bot,
  CheckCircle2,
  Database,
  Download,
  Gem,
  Globe,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  PlayCircle,
  Plus,
  Puzzle,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Swords,
  Tag,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  UserCog,
  UserX,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '../lib/api';
import {
  ADMIN_EMAIL,
  auth,
  db,
  formatAuthError,
  googleProvider,
  handleListenerError,
  isAuthorizedAdmin,
  isQuotaBlocked,
  OperationType,
  timestampToIso,
} from '../lib/firebase';
import {
  adminDeleteBanner,
  adminSaveBanner,
  adminSaveSettings,
  adminSendNotification,
  adminSetModeBanner,
  adminToggleBanner,
  adminUpdateBanner,
  adminUpdateTicketStatus,
  adminUpdateUser,
  mapChallengeDoc,
  mapGameDoc,
  mapMarketListingDoc,
  mapMarketOrderDoc,
  mapTopupOrderDoc,
  mapTopupPackageDoc,
  mapTournamentDoc,
  mapUserDoc,
  replyToTicket,
} from '../lib/firestoreService';
import { compressImageFileToDataUrl } from '../lib/imageUtils';
import {
  CLASH_BANNER,
  DEFAULT_SETTINGS,
  HERO_BANNER,
  MODE_FREE_POSTER,
  MODE_PER_KILL_POSTER,
  MODE_SURVIVAL_POSTER,
  SUPPORT_ESPORTS_BANNER,
} from '../lib/seedData';
import { computeAnalyticsSummary, getTotalUserBalance } from '../shared/rules';
import type {
  ActivityLog,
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
} from '../shared/types';
import { AvatarImg, BannerImg } from './AvatarImg';
import { AdminAIDesignerTab } from './admin/AdminAIDesignerTab';
import { AdminBotTab } from './admin/AdminBotTab';
import { AdminChallengesTab } from './admin/AdminChallengesTab';
import { AdminFinanceTab } from './admin/AdminFinanceTab';
import { AdminGamesTab } from './admin/AdminGamesTab';
import { AdminPushNotificationsTab } from './admin/AdminPushNotificationsTab';
import { AdminSystemTab } from './admin/AdminSystemTab';
import { AdminTopupMarketTab } from './admin/AdminTopupMarketTab';
import { AdminTournamentsTab } from './admin/AdminTournamentsTab';

interface AdminPortalProps {
  firebaseUser: FirebaseUser | null;
  settings: AppSettings;
  onExitAdmin: () => void;
  exclusiveAdminMode?: boolean;
}

type AdminTab =
  | 'dashboard'
  | 'create'
  | 'earning'
  | 'users'
  | 'tournaments'
  | 'challenges'
  | 'test_bot'
  | 'challenge_settings'
  | 'games'
  | 'results'
  | 'finance'
  | 'deposits'
  | 'withdrawals'
  | 'topup'
  | 'buysell'
  | 'slider'
  | 'announcements'
  | 'guides'
  | 'growth'
  | 'alert'
  | 'tickets'
  | 'settings'
  | 'ai_designer'
  | 'buildapp'
  | 'logs'
  | 'analytics'
  | 'database';

export function AdminPortal({
  firebaseUser,
  settings,
  onExitAdmin,
  exclusiveAdminMode = false,
}: AdminPortalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Admin live Firestore collections
  const [users, setUsers] = useState<User[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [games, setGames] = useState<GameItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [topupPackages, setTopupPackages] = useState<TopupPackage[]>([]);
  const [topupOrders, setTopupOrders] = useState<TopupOrder[]>([]);
  const [marketListings, setMarketListings] = useState<MarketListing[]>([]);
  const [marketOrders, setMarketOrders] = useState<MarketOrder[]>([]);

  // Users sub-state
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [blockTarget, setBlockTarget] = useState<User | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [walletAdjAmount, setWalletAdjAmount] = useState('50');
  const [walletAdjReason, setWalletAdjReason] = useState('Tournament bonus credit');
  const [warningInput, setWarningInput] = useState('');
  const [staffRolesInput, setStaffRolesInput] = useState(settings.staffRoles || '');

  // Build App form state (preview metadata matching screenshot)
  const [packageName, setPackageName] = useState('com.tornadonp.app');
  const [iconBgColor, setIconBgColor] = useState('#060B11');
  const [apkUrlInput, setApkUrlInput] = useState(settings.apkDownloadUrl || '');
  const [savingApkUrl, setSavingApkUrl] = useState(false);

  useEffect(() => {
    setApkUrlInput(settings.apkDownloadUrl || '');
  }, [settings.apkDownloadUrl]);

  // Growth & Content forms
  const [referralBonusInput, setReferralBonusInput] = useState(String(settings.referralBonus));

  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerLinkUrl, setBannerLinkUrl] = useState('');
  const [bannerOrder, setBannerOrder] = useState('0');
  const [bannerActive, setBannerActive] = useState(true);
  const [bannerEditingId, setBannerEditingId] = useState<string | null>(null);
  const [bannerImgChoice, setBannerImgChoice] = useState(HERO_BANNER);
  const [bannerUploadedPhoto, setBannerUploadedPhoto] = useState('');
  const [bannerCta, setBannerCta] = useState('');
  const [bannerTarget, setBannerTarget] = useState('tournaments');
  const [bannerSaving, setBannerSaving] = useState(false);

  // Challenge settings form state
  const [chAllowLonewolf, setChAllowLonewolf] = useState(
    (settings.challengeAllowedModes || 'lonewolf,clash_squad').includes('lonewolf')
  );
  const [chAllowClash, setChAllowClash] = useState(
    (settings.challengeAllowedModes || 'lonewolf,clash_squad').includes('clash_squad')
  );
  const [chDefaultRounds, setChDefaultRounds] = useState(String(settings.challengeDefaultRounds ?? 9));
  const [chMinEntry, setChMinEntry] = useState(String(settings.challengeMinEntry ?? 10));
  const [chCommissionPct, setChCommissionPct] = useState(String(settings.challengeCommissionPct ?? 10));
  const [chRoomTimeoutMins, setChRoomTimeoutMins] = useState(String(settings.challengeRoomTimeoutMins ?? 5));
  const [chDefaultThrowable, setChDefaultThrowable] = useState<'Yes' | 'No'>(settings.challengeDefaultThrowable || 'Yes');
  const [chDefaultSkill, setChDefaultSkill] = useState<'Yes' | 'No'>(settings.challengeDefaultSkill || 'No');
  const [chDefaultHeadshot, setChDefaultHeadshot] = useState<'Yes' | 'No'>(settings.challengeDefaultHeadshot || 'Yes');
  const [chDefaultGunAttr, setChDefaultGunAttr] = useState<'Yes' | 'No'>(settings.challengeDefaultGunAttr || 'No');
  const [chRulesText, setChRulesText] = useState(settings.challengeRulesText || DEFAULT_SETTINGS.challengeRulesText || '');
  const [chCsRulesText, setChCsRulesText] = useState(
    settings.challengeCsRulesText || DEFAULT_SETTINGS.challengeCsRulesText || ''
  );
  const [chLwRulesText, setChLwRulesText] = useState(
    settings.challengeLwRulesText || DEFAULT_SETTINGS.challengeLwRulesText || ''
  );
  const [uploadingModeKey, setUploadingModeKey] = useState<string | null>(null);

  const [notifTarget, setNotifTarget] = useState('all');
  const [notifCategory, setNotifCategory] = useState<'match' | 'wallet' | 'system' | 'promo'>('system');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');

  // Support ticket reply inputs
  const [ticketReplyMap, setTicketReplyMap] = useState<Record<string, string>>({});

  const [refreshing, setRefreshing] = useState(false);

  const authorized = isAuthorizedAdmin(firebaseUser?.email, firebaseUser?.emailVerified);

  useEffect(() => {
    setReferralBonusInput(String(settings.referralBonus));
    setStaffRolesInput(settings.staffRoles || '');
    const modes = settings.challengeAllowedModes || 'lonewolf,clash_squad';
    setChAllowLonewolf(modes.includes('lonewolf'));
    setChAllowClash(modes.includes('clash_squad'));
    setChDefaultRounds(String(settings.challengeDefaultRounds ?? 9));
    setChMinEntry(String(settings.challengeMinEntry ?? 10));
    setChCommissionPct(String(settings.challengeCommissionPct ?? 10));
    setChRoomTimeoutMins(String(settings.challengeRoomTimeoutMins ?? 5));
    setChDefaultThrowable(settings.challengeDefaultThrowable || 'Yes');
    setChDefaultSkill(settings.challengeDefaultSkill || 'No');
    setChDefaultHeadshot(settings.challengeDefaultHeadshot || 'Yes');
    setChDefaultGunAttr(settings.challengeDefaultGunAttr || 'No');
    setChRulesText(settings.challengeRulesText || DEFAULT_SETTINGS.challengeRulesText || '');
    setChCsRulesText(settings.challengeCsRulesText || DEFAULT_SETTINGS.challengeCsRulesText || '');
    setChLwRulesText(settings.challengeLwRulesText || DEFAULT_SETTINGS.challengeLwRulesText || '');
  }, [
    settings.referralBonus,
    settings.staffRoles,
    settings.challengeAllowedModes,
    settings.challengeDefaultRounds,
    settings.challengeMinEntry,
    settings.challengeCommissionPct,
    settings.challengeRoomTimeoutMins,
    settings.challengeDefaultThrowable,
    settings.challengeDefaultSkill,
    settings.challengeDefaultHeadshot,
    settings.challengeDefaultGunAttr,
    settings.challengeRulesText,
    settings.challengeCsRulesText,
    settings.challengeLwRulesText,
  ]);

  const loadAdminData = useCallback(async () => {
    if (!authorized || isQuotaBlocked()) return;
    setRefreshing(true);

    const safeList = async (path: string, q: Query<DocumentData>) => {
      if (isQuotaBlocked()) return null;
      try {
        return await getDocs(q);
      } catch (err) {
        handleListenerError(err, OperationType.LIST, path);
        return null;
      }
    };

    try {
      const [
        usersSnap,
        publicPlayersSnap,
        tournamentsSnap,
        challengesSnap,
        regSnap,
        resultsSnap,
        txSnap,
        depSnap,
        wdSnap,
        bannersSnap,
        notifSnap,
        ticketSnap,
        logsSnap,
        topupPkgSnap,
        topupOrdSnap,
        marketListSnap,
        marketOrdSnap,
        gamesSnap,
      ] = await Promise.all([
        safeList('users', query(collection(db, 'users'), limit(100))),
        safeList('publicPlayers', query(collection(db, 'publicPlayers'), limit(100))),
        safeList('tournaments', query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('challenges', query(collection(db, 'challenges'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('registrations', query(collection(db, 'registrations'), limit(100))),
        safeList('results', query(collection(db, 'results'), orderBy('createdAt', 'desc'), limit(100))),
        safeList('transactions', query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(100))),
        safeList('deposits', query(collection(db, 'deposits'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('withdrawals', query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('banners', query(collection(db, 'banners'), limit(30))),
        safeList('notifications', query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('tickets', query(collection(db, 'tickets'), orderBy('updatedAt', 'desc'), limit(50))),
        safeList('activityLogs', query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('topupPackages', query(collection(db, 'topupPackages'), limit(30))),
        safeList('topupOrders', query(collection(db, 'topupOrders'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('marketListings', query(collection(db, 'marketListings'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('marketOrders', query(collection(db, 'marketOrders'), orderBy('createdAt', 'desc'), limit(50))),
        safeList('games', query(collection(db, 'games'), limit(50))),
      ]);

      const publicPlayersMap = new Map<string, Record<string, unknown>>();
      if (publicPlayersSnap) {
        for (const d of publicPlayersSnap.docs) publicPlayersMap.set(d.id, d.data());
      }
      if (usersSnap) {
        setUsers(
          usersSnap.docs.map((d) => mapUserDoc(d.id, d.data(), publicPlayersMap.get(d.id)))
        );
      }
      if (tournamentsSnap) {
        setTournaments(tournamentsSnap.docs.map((d) => mapTournamentDoc(d.id, d.data())));
      }
      if (challengesSnap) {
        setChallenges(challengesSnap.docs.map((d) => mapChallengeDoc(d.id, d.data())));
      }
      if (regSnap) {
        setRegistrations(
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
              paidAmount: Number(data.paidAmount || 0),
              promoCodeUsed: data.promoCodeUsed ? String(data.promoCodeUsed) : null,
              status: (data.status as 'joined' | 'refunded') || 'joined',
              joinedAt: timestampToIso(data.createdAt),
            };
          })
        );
      }
      if (resultsSnap) {
        setResults(
          resultsSnap.docs.map((d) => {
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
          })
        );
      }
      if (txSnap) {
        setTransactions(
          txSnap.docs.map((d) => {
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
          })
        );
      }
      if (depSnap) {
        setDeposits(
          depSnap.docs.map((d) => {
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
          })
        );
      }
      if (wdSnap) {
        setWithdrawals(
          wdSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId || ''),
              amount: Number(data.amount || 0),
              method: String(data.method || ''),
              accountDetails: String(data.accountDetails || ''),
              qrImageUrl:
                typeof data.qrImageUrl === 'string' && data.qrImageUrl ? data.qrImageUrl : undefined,
              status: (data.status as WithdrawalRequest['status']) || 'pending',
              adminNote: String(data.adminNote || ''),
              createdAt: timestampToIso(data.createdAt),
              reviewedAt: data.updatedAt ? timestampToIso(data.updatedAt) : null,
            };
          })
        );
      }
      if (bannersSnap) {
        setBanners(
          bannersSnap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                title: String(data.title || ''),
                subtitle: String(data.subtitle || ''),
                imageUrl: String(data.imageUrl || HERO_BANNER),
                ctaLabel: String(data.ctaLabel || ''),
                targetTab: String(data.targetTab || ''),
                linkUrl: typeof data.linkUrl === 'string' && data.linkUrl ? data.linkUrl : undefined,
                active: Boolean(data.active),
                order: Number(data.order || 0),
              };
            })
            .sort((a, b) => a.order - b.order)
        );
      }
      if (notifSnap) {
        setNotifications(
          notifSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId || 'all'),
              title: String(data.title || ''),
              message: String(data.message || ''),
              category: (data.category as NotificationItem['category']) || 'system',
              readBy: Array.isArray(data.readBy) ? data.readBy.map(String) : [],
              createdAt: timestampToIso(data.createdAt),
            };
          })
        );
      }
      if (ticketSnap) {
        setTickets(
          ticketSnap.docs.map((d) => {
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
          })
        );
      }
      if (logsSnap) {
        setActivityLogs(
          logsSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              actor: String(data.actor || 'Admin'),
              role: (data.role as ActivityLog['role']) || 'admin',
              action: String(data.action || ''),
              details: String(data.details || ''),
              createdAt: timestampToIso(data.createdAt),
            };
          })
        );
      }
      if (topupPkgSnap) {
        setTopupPackages(
          topupPkgSnap.docs
            .map((d) => mapTopupPackageDoc(d.id, d.data()))
            .sort((a, b) => a.order - b.order)
        );
      }
      if (topupOrdSnap) {
        setTopupOrders(topupOrdSnap.docs.map((d) => mapTopupOrderDoc(d.id, d.data())));
      }
      if (marketListSnap) {
        setMarketListings(marketListSnap.docs.map((d) => mapMarketListingDoc(d.id, d.data())));
      }
      if (marketOrdSnap) {
        setMarketOrders(marketOrdSnap.docs.map((d) => mapMarketOrderDoc(d.id, d.data())));
      }
      if (gamesSnap) {
        setGames(
          gamesSnap.docs
            .map((d) => mapGameDoc(d.id, d.data()))
            .sort((a, b) => a.sortOrder - b.sortOrder)
        );
      }
    } finally {
      setRefreshing(false);
    }
  }, [authorized]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleNoticeAndRefresh = useCallback(
    (msg: string) => {
      setNotice(msg);
      void loadAdminData();
    },
    [loadAdminData]
  );

  const analytics = useMemo(
    () =>
      computeAnalyticsSummary({
        users,
        tournaments,
        registrations,
        results,
        deposits,
        withdrawals,
        tickets,
        challenges,
        topupOrders,
        marketOrders,
      }),
    [users, tournaments, registrations, results, deposits, withdrawals, tickets, challenges, topupOrders, marketOrders]
  );

  const cur = settings.currencySymbol || DEFAULT_SETTINGS.currencySymbol;

  const handleGoogleAdminLogin = async () => {
    setError('');
    setAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!isAuthorizedAdmin(cred.user.email, cred.user.emailVerified)) {
        setError(
          `Access denied for ${cred.user.email || 'this account'}. Admin Panel is strictly locked to ${ADMIN_EMAIL}.`
        );
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#0F0F0F] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#161616] border border-white/10 p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981]">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Restricted Admin Console</h1>
              <p className="text-xs text-zinc-400">
                Exclusive access granted solely to verified Google account{' '}
                <span className="font-mono text-[#10B981]">{ADMIN_EMAIL}</span>
              </p>
            </div>
          </div>

          {firebaseUser && !authorized && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-300 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                Currently signed in as <span className="font-mono font-bold">{firebaseUser.email}</span>.
                This account does not have administrator privileges. Sign in with{' '}
                <span className="font-mono text-white">{ADMIN_EMAIL}</span> to unlock the Admin Panel.
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleGoogleAdminLogin}
              disabled={authLoading}
              className="flex-1 py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-sm transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {authLoading ? 'Verifying Google Session...' : 'Sign In as Admin (Google)'}
            </button>
            <button
              type="button"
              onClick={onExitAdmin}
              className="py-2.5 px-4 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-slate-200 text-sm font-semibold border border-violet-300/15 whitespace-nowrap"
            >
              Return to Player App
            </button>
          </div>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.ffName.toLowerCase().includes(q) ||
      u.ffUid.includes(q)
    );
  });

  const handleWalletAdjust = async (u: User, sign: 1 | -1) => {
    const amt = Number(walletAdjAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid positive adjustment amount.');
      return;
    }
    try {
      await adminUpdateUser({
        user: u,
        walletAdjustment: sign * amt,
        adjustmentReason: walletAdjReason,
      });
      handleNoticeAndRefresh(`${sign > 0 ? 'Credited' : 'Debited'} ${formatMoney(amt, cur)} for ${u.ffName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wallet adjustment failed.');
    }
  };

  const handleWarnUser = async (u: User) => {
    const msg = warningInput.trim();
    if (!msg) {
      setError('Enter a warning message before sending.');
      return;
    }
    try {
      await adminUpdateUser({ user: u, warningMessage: msg });
      setWarningInput('');
      handleNoticeAndRefresh(`Warning issued to ${u.ffName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send warning.');
    }
  };

  const handleSaveStaffRoles = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveSettings({ ...settings, staffRoles: staffRolesInput.trim() });
      handleNoticeAndRefresh('Staff roles directory updated (Super Admin permissions remain locked).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save staff roles.');
    }
  };

  const handleSaveChallengeSettings = async (e: FormEvent) => {
    e.preventDefault();
    const modes: string[] = [];
    if (chAllowLonewolf) modes.push('lonewolf');
    if (chAllowClash) modes.push('clash_squad');
    if (modes.length === 0) {
      setError('Enable at least one Challenge mode (Lone Wolf or Clash Squad).');
      return;
    }
    const timeoutVal = Math.max(1, Math.min(60, Math.round(Number(chRoomTimeoutMins) || 5)));
    const roundsVal = Math.max(1, Math.min(15, Math.round(Number(chDefaultRounds) || 9)));
    const minEntryVal = Math.max(1, Number(chMinEntry) || 10);
    const commVal = Math.max(0, Math.min(50, Number(chCommissionPct) || 0));
    try {
      await adminSaveSettings({
        ...settings,
        challengeAllowedModes: modes.join(','),
        challengeDefaultRounds: roundsVal,
        challengeMinEntry: minEntryVal,
        challengeCommissionPct: commVal,
        challengeRoomTimeoutMins: timeoutVal,
        challengeDefaultThrowable: chDefaultThrowable,
        challengeDefaultSkill: chDefaultSkill,
        challengeDefaultHeadshot: chDefaultHeadshot,
        challengeDefaultGunAttr: chDefaultGunAttr,
        challengeRulesText: chRulesText.trim().slice(0, 3000),
        challengeCsRulesText: chCsRulesText.trim().slice(0, 3000),
        challengeLwRulesText: chLwRulesText.trim().slice(0, 3000),
      });
      handleNoticeAndRefresh('Challenge settings & CS/Lone Wolf game rules saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save challenge settings.');
    }
  };

  const handleSaveReferralBonus = async (e: FormEvent) => {
    e.preventDefault();
    const val = Number(referralBonusInput);
    if (!Number.isFinite(val) || val < 0) return;
    try {
      await adminSaveSettings({ ...settings, referralBonus: val });
      handleNoticeAndRefresh(`Referral bonus updated to ${formatMoney(val, cur)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save referral bonus.');
    }
  };

  const handleBannerPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFileToDataUrl(file, 720, 0.72);
      setBannerUploadedPhoto(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress banner photo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleModeBannerUpload = async (
    modeKey: string,
    title: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingModeKey(modeKey);
    try {
      const compressed = await compressImageFileToDataUrl(file, 520, 0.68);
      await adminSetModeBanner({
        modeKey,
        title,
        imageUrl: compressed,
        existingBanners: banners,
      });
      handleNoticeAndRefresh(`${title} banner updated!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to update ${title} banner.`);
    } finally {
      setUploadingModeKey(null);
      e.target.value = '';
    }
  };

  const handleModeBannerReset = async (modeKey: string, title: string) => {
    setError('');
    setUploadingModeKey(modeKey);
    try {
      const matching = banners.filter((b) => b.targetTab === modeKey);
      for (const b of matching) {
        await adminDeleteBanner(b.id);
      }
      handleNoticeAndRefresh(`${title} banner reset to default.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to reset ${title} banner.`);
    } finally {
      setUploadingModeKey(null);
    }
  };

  const resetBannerForm = () => {
    setBannerEditingId(null);
    setBannerTitle('');
    setBannerSubtitle('');
    setBannerLinkUrl('');
    setBannerOrder('0');
    setBannerActive(true);
    setBannerUploadedPhoto('');
    setBannerCta('');
    setBannerTarget('tournaments');
  };

  const saveSliderBanner = async (createAnother: boolean) => {
    const imgUrl = bannerUploadedPhoto || bannerImgChoice;
    if (!imgUrl) {
      setError('Please upload a slider image.');
      return;
    }
    setBannerSaving(true);
    setError('');
    try {
      const payload = {
        title: bannerTitle.trim(),
        subtitle: bannerSubtitle.trim(),
        imageUrl: imgUrl,
        ctaLabel: bannerCta.trim(),
        targetTab: bannerTarget,
        linkUrl: bannerLinkUrl.trim(),
        active: bannerActive,
        order: Math.max(0, Number(bannerOrder) || 0),
      };
      if (bannerEditingId) {
        await adminUpdateBanner(bannerEditingId, payload);
        handleNoticeAndRefresh('Slider updated.');
        resetBannerForm();
      } else {
        await adminSaveBanner(payload);
        handleNoticeAndRefresh('Slider slide created.');
        if (createAnother) {
          setBannerTitle('');
          setBannerSubtitle('');
          setBannerLinkUrl('');
          setBannerUploadedPhoto('');
          setBannerOrder(String((Number(bannerOrder) || 0) + 1));
          setBannerActive(true);
        } else {
          resetBannerForm();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save slider.');
    } finally {
      setBannerSaving(false);
    }
  };

  const handleCreateBanner = async (e: FormEvent) => {
    e.preventDefault();
    await saveSliderBanner(false);
  };

  const handleSendNotification = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSendNotification({
        userId: notifTarget,
        title: notifTitle,
        message: notifMessage,
        category: notifCategory,
      });
      setNotifTitle('');
      setNotifMessage('');
      handleNoticeAndRefresh('Notification dispatched.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send notification.');
    }
  };

  const handleAdminReplyTicket = async (tkt: SupportTicket, nextStatus: 'in_progress' | 'resolved') => {
    const msg = (ticketReplyMap[tkt.id] || '').trim();
    if (!msg) {
      try {
        await adminUpdateTicketStatus(tkt.id, nextStatus);
        handleNoticeAndRefresh(`Ticket ${tkt.id} marked ${nextStatus}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update ticket.');
      }
      return;
    }
    try {
      await replyToTicket(tkt, 'admin', `Admin (${ADMIN_EMAIL})`, msg, nextStatus);
      setTicketReplyMap((p) => ({ ...p, [tkt.id]: '' }));
      handleNoticeAndRefresh(`Replied to ticket ${tkt.subject}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket.');
    }
  };

  const openSubTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setDrawerOpen(false);
    setNotice('');
    setError('');
  };

  const handleToggleStoreOption = async (
    key: 'enableTopup' | 'enableMarketplace' | 'maintenanceMode'
  ) => {
    const nextValue = !settings[key];
    try {
      await adminSaveSettings({ ...settings, [key]: nextValue });
      handleNoticeAndRefresh(
        `${
          key === 'enableTopup'
            ? 'Diamond Topup Store'
            : key === 'enableMarketplace'
              ? 'ID Buy & Sell Escrow'
              : 'Maintenance Mode'
        } ${nextValue ? 'enabled' : 'disabled'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update setting.');
    }
  };

  const commonTasks: Array<{
    id: string;
    tab: AdminTab;
    label: string;
    subtitle: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'create', tab: 'create', label: 'Create', subtitle: 'Quick add item', icon: Plus },
    { id: 'earning', tab: 'earning', label: 'Earning', subtitle: 'Revenue & fees', icon: Wallet },
    { id: 'tournament', tab: 'tournaments', label: 'Tournament', subtitle: `${tournaments.length} rooms`, icon: Swords, count: analytics.liveTournaments },
    { id: 'verification', tab: 'users', label: 'Verification', subtitle: `${analytics.verifiedUsers} verified`, icon: ShieldCheck, count: users.filter((u) => !u.verified).length },
    { id: 'transaction', tab: 'finance', label: 'Transaction', subtitle: 'Deposits & payouts', icon: Wallet, count: analytics.pendingDepositsCount + analytics.pendingWithdrawalsCount },
    { id: 'topup', tab: 'topup', label: 'Topup', subtitle: `${topupPackages.length} packs`, icon: Gem, count: analytics.pendingTopupOrdersCount },
    { id: 'result', tab: 'results', label: 'Result', subtitle: 'Scores & credit', icon: Award },
    { id: 'notification', tab: 'growth', label: 'Notification', subtitle: 'Broadcast push', icon: Bell },
    { id: 'alert', tab: 'alert', label: 'Alert', subtitle: 'Banner & status', icon: Megaphone },
    { id: 'analytics', tab: 'analytics', label: 'Analytics', subtitle: 'Funnel KPIs', icon: BarChart3 },
    { id: 'buysell', tab: 'buysell', label: 'Buy&Sell', subtitle: `${marketListings.length} IDs`, icon: ShoppingBag, count: analytics.pendingMarketOrdersCount },
    { id: 'profile', tab: 'settings', label: 'Profile', subtitle: 'App & admin config', icon: UserCog },
  ];

  const pendingIdListingsCount = marketListings.filter((l) => l.status === 'pending_approval').length;

  const sidebarPrimary: Array<{
    id: AdminTab;
    label: string;
    icon: typeof Home;
    badge?: number;
    activeMatch?: AdminTab[];
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'users', label: 'Players', icon: Users, badge: users.filter((u) => !u.verified).length },
    { id: 'tournaments', label: 'Tournaments', icon: Trophy },
    { id: 'challenges', label: 'Challenges', icon: Zap },
    { id: 'test_bot', label: 'Test Bot (2 IDs)', icon: Bot },
    {
      id: 'deposits',
      label: 'Deposits',
      icon: Download,
      badge: analytics.pendingDepositsCount,
    },
    {
      id: 'withdrawals',
      label: 'Withdrawals',
      icon: Upload,
      badge: analytics.pendingWithdrawalsCount,
    },
    {
      id: 'games',
      label: 'Games',
      icon: Puzzle,
      activeMatch: ['games'],
    },
    {
      id: 'results',
      label: 'Results',
      icon: Award,
      activeMatch: ['results', 'create'],
    },
    { id: 'slider', label: 'Slider', icon: ImageIcon },
    {
      id: 'announcements',
      label: 'Announcements',
      icon: Megaphone,
      activeMatch: ['announcements', 'growth', 'alert'],
    },
    {
      id: 'guides',
      label: 'Guides',
      icon: PlayCircle,
      badge: analytics.openTicketsCount,
      activeMatch: ['guides', 'tickets'],
    },
  ];

  const sidebarMore: Array<{
    id: AdminTab;
    label: string;
    icon: typeof Home;
  }> = [
    { id: 'ai_designer', label: 'Theme Designer', icon: Sparkles },
    { id: 'earning', label: 'Wallet settings', icon: Wallet },
    { id: 'settings', label: 'App & website', icon: Globe },
    { id: 'buildapp', label: 'Build app', icon: Smartphone },
    { id: 'challenge_settings', label: 'Challenge settings', icon: SlidersHorizontal },
    { id: 'tickets', label: 'Contact links', icon: MessageSquare },
    { id: 'announcements', label: 'Push notifications', icon: Bell },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'logs', label: 'Logs', icon: Activity },
    { id: 'database', label: 'Database', icon: Database },
  ];

  const activeTitleMap: Record<AdminTab, string> = {
    dashboard: 'Dashboard',
    create: 'Create New Item',
    earning: 'Wallet settings & Earnings',
    users: 'Players',
    tournaments: 'Tournaments',
    challenges: 'Challenges',
    test_bot: 'Match Test Bot',
    challenge_settings: 'Challenge settings',
    games: 'Games',
    results: 'Match Results',
    finance: 'Transactions',
    deposits: 'Deposits',
    withdrawals: 'Withdrawals',
    topup: 'Diamond Top Up',
    buysell: 'ID Buy & Sell',
    slider: 'Slider',
    announcements: 'Announcements',
    guides: 'Guides',
    growth: 'Notifications & Referrals',
    alert: 'Alerts & Maintenance',
    tickets: 'Support & Contact',
    settings: 'App & website',
    ai_designer: 'Photo Theme Designer',
    buildapp: 'Build app',
    logs: 'Activity Logs',
    analytics: 'Analytics',
    database: 'Database & Seed',
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#161616] text-zinc-200 select-none">
      <div className="px-5 pt-6 pb-5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xl font-extrabold tracking-tight text-white truncate">
            {settings.platformName || 'Tornado Np'}
          </div>
          <div className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
            {firebaseUser?.email}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close admin menu"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Admin Navigation" className="flex-1 overflow-y-auto px-3 pb-4 space-y-1">
        {sidebarPrimary.map((item) => {
          const Icon = item.icon;
          const isActive = item.activeMatch
            ? item.activeMatch.includes(activeTab)
            : activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openSubTab(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-[15px] font-medium transition-colors ${
                isActive
                  ? 'bg-[#252525] text-[#10B981] font-semibold'
                  : 'text-zinc-200 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3.5 min-w-0">
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    isActive ? 'text-[#10B981]' : 'text-zinc-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 tabular-nums shrink-0">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
          <div className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            System &amp; Reports
          </div>
          {sidebarMore.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openSubTab(item.id)}
                className={`w-full flex items-center gap-3.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#252525] text-[#10B981] font-semibold'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#10B981]' : 'text-zinc-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1.5">
        {!exclusiveAdminMode && (
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Player Arena View
          </button>
        )}
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="w-full px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-bold inline-flex items-center justify-center gap-2"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#0F0F0F] text-zinc-100">
      {/* Desktop Fixed Left Dark Charcoal Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-white/10 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer matching attached screenshot */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl border-r border-white/10 relative z-10">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Dismiss navigation drawer"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-black/75"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#141414] border-b border-white/10 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#222222] hover:bg-[#2C2C2C] text-white border border-white/10 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-white truncate">
                {activeTitleMap[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAdminData()}
              disabled={refreshing}
              className="px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#2C2C2C] text-xs font-semibold text-white border border-white/10 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            {!exclusiveAdminMode && (
              <button
                type="button"
                onClick={onExitAdmin}
                className="hidden sm:inline-flex px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#2C2C2C] text-xs font-semibold text-zinc-200 border border-white/10 whitespace-nowrap"
              >
                Player View
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-6 space-y-6 max-w-6xl w-full mx-auto">
          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-300">
              {notice}
            </div>
          )}

      {/* DASHBOARD: 4 VIBRANT SOLID KPI CARDS MATCHING VIDEO 1 + STORE COUNTERS */}
      {activeTab === 'dashboard' && (() => {
        const pendingDepositSum = deposits
          .filter((d) => d.status === 'pending')
          .reduce((s, d) => s + d.amount, 0);
        const pendingWithdrawalSum = withdrawals
          .filter((w) => w.status === 'pending')
          .reduce((s, w) => s + w.amount, 0);
        const finishedMatchesCount = tournaments.filter((t) => t.status === 'completed').length;
        const activeMatchesCount = tournaments.filter(
          (t) => t.status === 'upcoming' || t.status === 'live'
        ).length;
        return (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-white">Overview</h2>
              <p className="text-xs text-zinc-400">Live stats for {settings.platformName}</p>
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-[#1C1C1C] border border-white/10 text-xs font-semibold text-zinc-300">
              Live Sync
            </span>
          </div>

          {/* 4 Vibrant Solid Color KPI Cards matching Video 1 (Purple, Blue, Coral, Emerald) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => openSubTab('users')}
              className="text-left rounded-2xl p-5 bg-gradient-to-br from-[#6366F1] to-[#4338CA] text-white shadow-lg hover:brightness-105 transition"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-100">
                TOTAL PLAYERS
              </div>
              <div className="text-4xl font-extrabold tabular-nums mt-1.5">
                {analytics.totalUsers}
              </div>
              <div className="text-xs text-indigo-100/90 mt-2">
                {analytics.activeUsers} active · {analytics.verifiedUsers} verified UID
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSubTab('deposits')}
              className="text-left rounded-2xl p-5 bg-gradient-to-br from-[#0EA5E9] to-[#2563EB] text-white shadow-lg hover:brightness-105 transition"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-sky-100">
                PENDING DEPOSITS
              </div>
              <div className="text-4xl font-extrabold tabular-nums mt-1.5">
                {analytics.pendingDepositsCount}
              </div>
              <div className="text-xs text-sky-100/90 mt-2">
                {formatMoney(pendingDepositSum, cur)} waiting approval
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSubTab('withdrawals')}
              className="text-left rounded-2xl p-5 bg-gradient-to-br from-[#F97316] to-[#DC2626] text-white shadow-lg hover:brightness-105 transition"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-orange-100">
                PENDING WITHDRAWALS
              </div>
              <div className="text-4xl font-extrabold tabular-nums mt-1.5">
                {analytics.pendingWithdrawalsCount}
              </div>
              <div className="text-xs text-orange-100/90 mt-2">
                {formatMoney(pendingWithdrawalSum, cur)} to pay
              </div>
            </button>

            <button
              type="button"
              onClick={() => openSubTab('tournaments')}
              className="text-left rounded-2xl p-5 bg-gradient-to-br from-[#10B981] to-[#059669] text-white shadow-lg hover:brightness-105 transition"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-100">
                MATCHES
              </div>
              <div className="text-4xl font-extrabold tabular-nums mt-1.5">
                {tournaments.length}
              </div>
              <div className="text-xs text-emerald-100/90 mt-2">
                {activeMatchesCount} upcoming or live · {finishedMatchesCount} finished
              </div>
            </button>
          </div>

          {/* Diamond Top Up & ID Buy/Sell Quick Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => openSubTab('topup')}
              className="text-left rounded-2xl bg-[#1C1C1C] hover:bg-[#232323] border border-white/10 p-4 flex items-center justify-between gap-3 transition"
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-sky-400">
                  Diamond Top Up
                </div>
                <div className="text-2xl font-extrabold text-white tabular-nums mt-0.5">
                  {analytics.pendingTopupOrdersCount} pending
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  Rate: {formatMoney(settings.diamondRatePer100 ?? 125, cur)} / 100 diamonds · {topupPackages.length} packs
                </div>
              </div>
              <Gem className="w-8 h-8 text-sky-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openSubTab('buysell')}
              className="text-left rounded-2xl bg-[#1C1C1C] hover:bg-[#232323] border border-white/10 p-4 flex items-center justify-between gap-3 transition"
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#10B981]">
                  ID Buy &amp; Sell (Who Is Selling)
                </div>
                <div className="text-2xl font-extrabold text-white tabular-nums mt-0.5">
                  {pendingIdListingsCount} review · {marketListings.length} total
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  Flat {formatMoney(settings.marketCommissionFlat ?? 50, cur)} app commission · {analytics.pendingMarketOrdersCount} escrow
                </div>
              </div>
              <ShoppingBag className="w-8 h-8 text-[#10B981] shrink-0" />
            </button>
          </div>

          {/* Payment Reports Strip */}
          <div className="rounded-xl bg-[#1C1C1C] border border-white/10 p-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#121212] border border-white/5">
              <div className="text-zinc-400">eSewa Deposits Approved</div>
              <div className="text-base font-extrabold text-emerald-400 font-mono tabular-nums mt-0.5">
                {formatMoney(
                  deposits
                    .filter((d) => d.status === 'approved' && d.method.toLowerCase().includes('esewa'))
                    .reduce((s, d) => s + d.amount, 0),
                  cur
                )}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#121212] border border-white/5">
              <div className="text-zinc-400">Khalti Deposits Approved</div>
              <div className="text-base font-extrabold text-sky-400 font-mono tabular-nums mt-0.5">
                {formatMoney(
                  deposits
                    .filter((d) => d.status === 'approved' && d.method.toLowerCase().includes('khalti'))
                    .reduce((s, d) => s + d.amount, 0),
                  cur
                )}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#121212] border border-white/5">
              <div className="text-zinc-400">Total Deposits Approved</div>
              <div className="text-base font-extrabold text-white font-mono tabular-nums mt-0.5">
                {formatMoney(analytics.totalDepositsApproved, cur)}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#121212] border border-white/5">
              <div className="text-zinc-400">Total Withdrawals Paid</div>
              <div className="text-base font-extrabold text-rose-400 font-mono tabular-nums mt-0.5">
                {formatMoney(analytics.totalWithdrawalsApproved, cur)}
              </div>
            </div>
          </div>

          {/* Common Tasks Quick Grid */}
          <div className="rounded-2xl bg-[#1C1C1C] border border-white/10 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Quick Actions</h2>
                <p className="text-xs text-zinc-400">
                  Launch every daily operation directly from one grid
                </p>
              </div>
              <span className="text-xs font-mono text-[#10B981]">
                {commonTasks.length} modules ready
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {commonTasks.map((tile) => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => openSubTab(tile.tab)}
                    className="group relative rounded-xl bg-[#110B24] hover:bg-[#221846] border border-violet-300/15 hover:border-rose-500/50 p-4 flex flex-col items-center justify-center text-center gap-2.5 transition-all"
                  >
                    {typeof tile.count === 'number' && tile.count > 0 && (
                      <span className="absolute top-2 right-2 text-[10px] font-mono font-bold text-amber-400 tabular-nums">
                        {tile.count}
                      </span>
                    )}
                    <div className="w-12 h-12 rounded-2xl bg-[#181030] border border-violet-300/20 group-hover:border-rose-400/50 flex items-center justify-center text-white group-hover:text-rose-400 transition-colors">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{tile.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{tile.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Secondary Companion Operations */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => openSubTab('challenges')}
                className="p-3 rounded-lg bg-[#110B24] border border-violet-300/15 text-left hover:border-rose-500/40"
              >
                <div className="text-xs font-bold text-white">1v1 / 4v4 Challenges</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {challenges.length} rooms managed
                </div>
              </button>
              <button
                type="button"
                onClick={() => openSubTab('tickets')}
                className="p-3 rounded-lg bg-[#110B24] border border-violet-300/15 text-left hover:border-rose-500/40"
              >
                <div className="text-xs font-bold text-white">Support Tickets</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {analytics.openTicketsCount} open player requests
                </div>
              </button>
              <button
                type="button"
                onClick={() => openSubTab('logs')}
                className="p-3 rounded-lg bg-[#110B24] border border-violet-300/15 text-left hover:border-rose-500/40"
              >
                <div className="text-xs font-bold text-white">Activity &amp; Audit Logs</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {activityLogs.length} events recorded
                </div>
              </button>
              <button
                type="button"
                onClick={() => openSubTab('database')}
                className="p-3 rounded-lg bg-[#110B24] border border-violet-300/15 text-left hover:border-rose-500/40"
              >
                <div className="text-xs font-bold text-white">Database &amp; Seed</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  JSON backup or demo seed
                </div>
              </button>
            </div>
          </div>

          {/* Live Feature Toggles + Recommended Expansion Options */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white">Quick Feature Controls</h2>
                <button
                  type="button"
                  onClick={() => openSubTab('alert')}
                  className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                >
                  Edit Alerts
                </button>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg bg-[#110B24] border border-violet-300/15">
                  <div>
                    <div className="text-xs font-bold text-white">Diamond Topup Store</div>
                    <div className="text-[11px] text-slate-400">Visible in player Store tab</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableTopup ?? true}
                    onClick={() => handleToggleStoreOption('enableTopup')}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                      (settings.enableTopup ?? true) ? 'bg-[#2563EB]' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        (settings.enableTopup ?? true) ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg bg-[#110B24] border border-violet-300/15">
                  <div>
                    <div className="text-xs font-bold text-white">ID Buy &amp; Sell Escrow</div>
                    <div className="text-[11px] text-slate-400">
                      Protected {formatMoney(settings.marketCommissionFlat ?? 50, cur)} flat fee escrow
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableMarketplace ?? true}
                    onClick={() => handleToggleStoreOption('enableMarketplace')}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                      (settings.enableMarketplace ?? true) ? 'bg-[#2563EB]' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        (settings.enableMarketplace ?? true) ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg bg-[#110B24] border border-violet-300/15">
                  <div>
                    <div className="text-xs font-bold text-white">Maintenance Mode Alert</div>
                    <div className="text-[11px] text-slate-400">Show global notice banner</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.maintenanceMode}
                    onClick={() => handleToggleStoreOption('maintenanceMode')}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                      settings.maintenanceMode ? 'bg-amber-500' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        settings.maintenanceMode ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Recommended Admin Options to Add Next
                </h2>
                <span className="text-[11px] font-mono text-slate-400">Roadmap Ideas</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[#110B24] border border-violet-300/15 space-y-1">
                  <div className="text-xs font-bold text-white">1. Guild &amp; Squad Wars Season</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Create clan brackets with collective guild kill points, captain verification, and weekly guild prize pools.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#110B24] border border-violet-300/15 space-y-1">
                  <div className="text-xs font-bold text-white">2. Daily Check-In &amp; Spin Reward</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Reward loyal daily players with streak bonus coins or tournament entry discount vouchers.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#110B24] border border-violet-300/15 space-y-1">
                  <div className="text-xs font-bold text-white">3. Scheduled Auto-Room Release</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Set a 10-minute pre-match timer that notifies joined players automatically when Room ID goes live.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#110B24] border border-violet-300/15 space-y-1">
                  <div className="text-xs font-bold text-white">4. VIP Streamer &amp; Host Pass</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Allow trusted local Free Fire hosts to manage custom lobbies while platform collects automatic commission.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Recent Activity Logs</h2>
              <button
                type="button"
                onClick={() => openSubTab('logs')}
                className="text-xs font-semibold text-rose-400 hover:text-rose-300"
              >
                View All ({activityLogs.length})
              </button>
            </div>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-slate-400">No admin actions logged yet.</p>
            ) : (
              <div className="divide-y divide-white/5">
                {activityLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="truncate">
                      <span className="font-mono text-rose-400 mr-2">{log.action}</span>
                      <span className="text-slate-300">{log.details}</span>
                    </div>
                    <span className="text-slate-500 shrink-0">{formatDateTime(log.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* CREATE HUB QUICK LAUNCH */}
      {activeTab === 'create' && (
        <div className="rounded-2xl bg-[#181030] border border-violet-300/15 p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-white">Create New Item</h2>
            <p className="text-xs text-slate-400">
              Jump directly to publishing a tournament, diamond pack, ID listing, slider banner, or notification.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => openSubTab('tournaments')}
              className="rounded-xl bg-[#110B24] hover:bg-[#221846] border border-violet-300/15 hover:border-rose-500/45 p-5 text-left space-y-2 transition-colors"
            >
              <Trophy className="w-6 h-6 text-rose-400" />
              <div className="text-sm font-bold text-white">Create Tournament Room</div>
              <div className="text-xs text-slate-400">
                Publish a new Survival, Free Match, Per Kill, or Clash Squad tournament.
              </div>
            </button>
            <button
              type="button"
              onClick={() => openSubTab('topup')}
              className="rounded-xl bg-[#110B24] hover:bg-[#221846] border border-violet-300/15 hover:border-rose-500/45 p-5 text-left space-y-2 transition-colors"
            >
              <Gem className="w-6 h-6 text-amber-400" />
              <div className="text-sm font-bold text-white">Create Diamond Topup Pack</div>
              <div className="text-xs text-slate-400">
                Add new Free Fire Diamond bundles or Weekly/Monthly memberships with pricing.
              </div>
            </button>
            <button
              type="button"
              onClick={() => openSubTab('buysell')}
              className="rounded-xl bg-[#110B24] hover:bg-[#221846] border border-violet-300/15 hover:border-rose-500/45 p-5 text-left space-y-2 transition-colors"
            >
              <ShoppingBag className="w-6 h-6 text-emerald-400" />
              <div className="text-sm font-bold text-white">List Verified ID for Sale</div>
              <div className="text-xs text-slate-400">
                Publish a vetted Free Fire account to the Buy &amp; Sell Escrow Marketplace.
              </div>
            </button>
            <button
              type="button"
              onClick={() => openSubTab('slider')}
              className="rounded-xl bg-[#110B24] hover:bg-[#221846] border border-violet-300/15 hover:border-rose-500/45 p-5 text-left space-y-2 transition-colors"
            >
              <ImageIcon className="w-6 h-6 text-sky-400" />
              <div className="text-sm font-bold text-white">Upload Slider Banner</div>
              <div className="text-xs text-slate-400">
                Upload a custom photo banner for the top of the player Home screen.
              </div>
            </button>
            <button
              type="button"
              onClick={() => openSubTab('alert')}
              className="rounded-xl bg-[#110B24] hover:bg-[#221846] border border-violet-300/15 hover:border-rose-500/45 p-5 text-left space-y-2 transition-colors"
            >
              <Megaphone className="w-6 h-6 text-rose-400" />
              <div className="text-sm font-bold text-white">Post Announcement Alert</div>
              <div className="text-xs text-slate-400">
                Update the global announcement strip or enable scheduled maintenance warnings.
              </div>
            </button>
          </div>
        </div>
      )}

      {/* USERS & VERIFICATION */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">Users, Verification & Wallet Control</h2>
              <p className="text-xs text-slate-400">
                Total {analytics.totalUsers} · Active {analytics.activeUsers} · Verified{' '}
                {analytics.verifiedUsers}
              </p>
            </div>
            <input
              type="search"
              aria-label="Search registered players"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, email, IGN, or Free Fire UID..."
              className="w-full sm:w-72 rounded-lg bg-[#181030] border border-violet-300/15 px-3.5 py-2 text-xs text-white"
            />
          </div>

          <div className="rounded-xl bg-[#1C1C1C] border border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-[#121212] text-xs text-zinc-400 border-b border-white/10">
                  <tr>
                    <th className="py-3 px-4">Player</th>
                    <th className="py-3 px-4">Free Fire UID</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4 text-right">Deposit Bal.</th>
                    <th className="py-3 px-4 text-right">Winning Bal.</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <AvatarImg src={u.avatarUrl} alt={u.ffName} sizeClass="w-8 h-8" />
                          <div>
                            <div className="font-semibold text-white">{u.ffName}</div>
                            <div className="text-xs text-zinc-400">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-300">{u.ffUid}</td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-400">{u.phone || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-zinc-200">
                        {formatMoney(u.depositBalance, cur)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-[#10B981]">
                        {formatMoney(u.winningBalance, cur)}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className={u.verified ? 'text-emerald-400' : 'text-zinc-400'}>
                          {u.verified ? 'Verified UID' : 'Unverified'}
                        </div>
                        <div className={u.blocked ? 'text-red-400 font-semibold' : 'text-zinc-500'}>
                          {u.blocked ? 'Blocked' : 'Active'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              adminUpdateUser({ user: u, verified: !u.verified })
                                .then(() => handleNoticeAndRefresh(`${u.ffName} verification updated.`))
                                .catch((e) => setError(String(e)))
                            }
                            aria-label={`${u.verified ? 'Unverify' : 'Verify'} ${u.ffName}`}
                            title={u.verified ? 'Remove Verification' : 'Verify Player UID'}
                            className="p-1.5 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (u.blocked) {
                                adminUpdateUser({ user: u, blocked: false })
                                  .then(() => handleNoticeAndRefresh(`${u.ffName} unblocked.`))
                                  .catch((e) => setError(String(e)));
                              } else {
                                setBlockTarget(u);
                                setBlockReason('');
                              }
                            }}
                            aria-label={`${u.blocked ? 'Unblock' : 'Block'} ${u.ffName}`}
                            title={u.blocked ? 'Unblock User' : 'Block User with reason'}
                            className="px-2.5 py-1 rounded bg-red-500/15 text-red-300 hover:bg-red-500/25 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>{u.blocked ? 'Unblock' : 'Block'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedUser(u)}
                            className="px-2.5 py-1 rounded bg-[#252525] hover:bg-[#2F2F2F] text-xs font-semibold text-white border border-white/10"
                          >
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Block Player Reason Modal matching Video 1 (0:13) */}
          {blockTarget && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Block Player"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = blockReason.trim();
                  if (!reason) return;
                  adminUpdateUser({
                    user: blockTarget,
                    blocked: true,
                    warningMessage: reason,
                  })
                    .then(() => {
                      handleNoticeAndRefresh(`${blockTarget.ffName} blocked.`);
                      setBlockTarget(null);
                      setBlockReason('');
                    })
                    .catch((err) => setError(String(err)));
                }}
                className="w-full max-w-md rounded-2xl bg-[#1C1C1C] border border-white/15 p-5 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-white">Block {blockTarget.ffName}</h3>
                  <button
                    type="button"
                    onClick={() => setBlockTarget(null)}
                    className="p-1 text-zinc-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div>
                  <label htmlFor="block-reason-input" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Reason (the player sees this)*
                  </label>
                  <input
                    id="block-reason-input"
                    type="text"
                    required
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g., Suspicious match result / abusive chat"
                    className="w-full rounded-lg bg-[#121212] border border-[#10B981]/50 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#10B981]"
                  />
                </div>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setBlockTarget(null)}
                    className="px-4 py-2 rounded-lg bg-[#2A2A2A] text-xs font-bold text-zinc-200 hover:bg-[#333]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-bold text-white"
                  >
                    Submit
                  </button>
                </div>
              </form>
            </div>
          )}

          {selectedUser && (
            <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  User Details & Manual Wallet Control · {selectedUser.ffName}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded bg-[#110B24] border border-violet-300/15">
                  <div className="text-slate-400">Full Name</div>
                  <div className="text-white font-semibold mt-0.5">{selectedUser.name}</div>
                </div>
                <div className="p-3 rounded bg-[#110B24] border border-violet-300/15">
                  <div className="text-slate-400">Phone</div>
                  <div className="text-white font-mono mt-0.5">{selectedUser.phone || '—'}</div>
                </div>
                <div className="p-3 rounded bg-[#110B24] border border-violet-300/15">
                  <div className="text-slate-400">Deposit / Winning</div>
                  <div className="text-white font-mono mt-0.5">
                    {formatMoney(selectedUser.depositBalance, cur)} /{' '}
                    {formatMoney(selectedUser.winningBalance, cur)}
                  </div>
                </div>
                <div className="p-3 rounded bg-[#110B24] border border-violet-300/15">
                  <div className="text-slate-400">Referral Code</div>
                  <div className="text-rose-400 font-mono mt-0.5">{selectedUser.referralCode}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-violet-300/15">
                <div>
                  <label htmlFor="adj-amt" className="block text-xs text-slate-300 mb-1">
                    Wallet Adjustment ({cur})
                  </label>
                  <input
                    id="adj-amt"
                    type="number"
                    min={1}
                    value={walletAdjAmount}
                    onChange={(e) => setWalletAdjAmount(e.target.value)}
                    className="w-32 rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-1.5 text-sm font-mono text-white"
                  />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label htmlFor="adj-reason" className="block text-xs text-slate-300 mb-1">
                    Adjustment Reason
                  </label>
                  <input
                    id="adj-reason"
                    type="text"
                    value={walletAdjReason}
                    onChange={(e) => setWalletAdjReason(e.target.value)}
                    className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-1.5 text-sm text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleWalletAdjust(selectedUser, 1)}
                  className="px-3.5 py-2 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold"
                >
                  Credit Wallet
                </button>
                <button
                  type="button"
                  onClick={() => handleWalletAdjust(selectedUser, -1)}
                  className="px-3.5 py-2 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-bold"
                >
                  Debit Wallet
                </button>
              </div>

              <div className="flex flex-wrap items-end gap-3 pt-3 border-t border-violet-300/15">
                <div className="flex-1 min-w-[220px]">
                  <label htmlFor="warn-msg" className="block text-xs text-amber-300 mb-1">
                    Send User Warning (current: {selectedUser.warningCount || 0})
                  </label>
                  <input
                    id="warn-msg"
                    type="text"
                    value={warningInput}
                    onChange={(e) => setWarningInput(e.target.value)}
                    placeholder="e.g. Fake screenshot submitted — next offense leads to ban"
                    className="w-full rounded-lg bg-[#110B24] border border-amber-500/30 px-3 py-1.5 text-sm text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleWarnUser(selectedUser)}
                  className="px-3.5 py-2 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 text-xs font-bold"
                >
                  Issue Warning
                </button>
              </div>

              <div className="pt-3 border-t border-violet-300/15 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  User Transaction History ({transactions.filter((tx) => tx.userId === selectedUser.id).length})
                </h4>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-white/10 divide-y divide-white/5 bg-[#110B24]">
                  {transactions.filter((tx) => tx.userId === selectedUser.id).length === 0 ? (
                    <div className="p-3 text-xs text-slate-400">No transactions recorded for this user.</div>
                  ) : (
                    transactions
                      .filter((tx) => tx.userId === selectedUser.id)
                      .map((tx) => (
                        <div key={tx.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="text-white truncate">{tx.description}</div>
                            <div className="text-[11px] text-slate-500">
                              {formatDateTime(tx.createdAt)} · {tx.status}
                            </div>
                          </div>
                          <span
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              tx.direction === 'credit' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {tx.direction === 'credit' ? '+' : '-'}
                            {formatMoney(tx.amount, cur)}
                          </span>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          )}

          <form
            onSubmit={handleSaveStaffRoles}
            className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <UserCog className="w-4 h-4 text-rose-400" />
              Manage Staff Roles Directory
            </h3>
            <p className="text-xs text-slate-400">
              Super Admin database write permissions are strictly locked to{' '}
              <span className="font-mono text-rose-400">{ADMIN_EMAIL}</span> in Firestore Security Rules.
              Track tournament moderators and support staff assignments below:
            </p>
            <textarea
              rows={3}
              value={staffRolesInput}
              onChange={(e) => setStaffRolesInput(e.target.value)}
              placeholder="Super Admin: rc0470638@gmail.com&#10;Tournament Mod: Name (UID / Shift)"
              className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-white text-xs font-bold border border-violet-300/15"
            >
              Save Staff Roles Notes
            </button>
          </form>
        </div>
      )}

      {/* DYNAMIC GAMES MANAGER */}
      {activeTab === 'games' && (
        <AdminGamesTab
          games={games}
          tournaments={tournaments}
          challenges={challenges}
          onNotify={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

      {/* TOURNAMENTS & RESULTS */}
      {(activeTab === 'tournaments' || activeTab === 'results') && (
        <AdminTournamentsTab
          section={activeTab}
          currency={cur}
          tournaments={tournaments}
          games={games}
          registrations={registrations}
          users={users}
          results={results}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

      {/* CHALLENGES MANAGEMENT */}
      {activeTab === 'challenges' && (
        <AdminChallengesTab
          currency={cur}
          challenges={challenges}
          users={users}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

      {/* MATCH TEST BOT (2 DUMMY IDS) */}
      {activeTab === 'test_bot' && (
        <AdminBotTab
          currency={cur}
          settings={settings}
          users={users}
          challenges={challenges}
          tournaments={tournaments}
          registrations={registrations}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
          onOpenChallengesTab={() => openSubTab('challenges')}
        />
      )}

      {/* FINANCE: DEPOSITS, WITHDRAWALS & REFUNDS */}
      {(activeTab === 'finance' || activeTab === 'deposits' || activeTab === 'withdrawals') && (
        <AdminFinanceTab
          key={activeTab}
          initialSubTab={activeTab === 'withdrawals' ? 'withdrawals' : 'deposits'}
          currency={cur}
          users={users}
          deposits={deposits}
          withdrawals={withdrawals}
          transactions={transactions}
          registrations={registrations}
          tickets={tickets}
          settings={settings}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

      {/* DIAMOND TOPUP & ID BUY/SELL */}
      {(activeTab === 'topup' || activeTab === 'buysell') && (
        <AdminTopupMarketTab
          section={activeTab}
          currency={cur}
          settings={settings}
          users={users}
          packages={topupPackages}
          topupOrders={topupOrders}
          listings={marketListings}
          marketOrders={marketOrders}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

      {/* CHALLENGE SETTINGS */}
      {activeTab === 'challenge_settings' && (
        <form
          onSubmit={handleSaveChallengeSettings}
          className="rounded-2xl bg-[#1C1C1C] border border-white/10 p-5 space-y-5 max-w-3xl"
        >
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#10B981]" />
              Challenge Settings &amp; Game Rules
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Control which Challenge modes players can play, default room rules, 5-minute Room ID auto-refund timeout, commission %, and the rules shown inside Challenges.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-zinc-200">Allowed Challenge Modes</div>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#121212] border border-white/10 text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={chAllowLonewolf}
                  onChange={(e) => setChAllowLonewolf(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Lone Wolf (1v1, 2v2)</span>
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#121212] border border-white/10 text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={chAllowClash}
                  onChange={(e) => setChAllowClash(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Clash Squad (1v1 – 4v4)</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="ch-def-rounds" className="block text-[11px] font-medium text-zinc-300 mb-1">
                Default Rounds
              </label>
              <select
                id="ch-def-rounds"
                value={chDefaultRounds}
                onChange={(e) => setChDefaultRounds(e.target.value)}
                className="w-full rounded-lg bg-[#121212] border border-white/10 px-2.5 py-2 text-xs text-white"
              >
                {[7, 9, 11, 13].map((r) => (
                  <option key={r} value={String(r)}>
                    {r} Rounds
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ch-min-entry" className="block text-[11px] font-medium text-zinc-300 mb-1">
                Min Entry ({cur})
              </label>
              <input
                id="ch-min-entry"
                type="number"
                min={1}
                value={chMinEntry}
                onChange={(e) => setChMinEntry(e.target.value)}
                className="w-full rounded-lg bg-[#121212] border border-white/10 px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label htmlFor="ch-comm-pct" className="block text-[11px] font-medium text-zinc-300 mb-1">
                Commission (%)
              </label>
              <input
                id="ch-comm-pct"
                type="number"
                min={0}
                max={50}
                value={chCommissionPct}
                onChange={(e) => setChCommissionPct(e.target.value)}
                className="w-full rounded-lg bg-[#121212] border border-white/10 px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label htmlFor="ch-timeout-mins" className="block text-[11px] font-medium text-zinc-300 mb-1">
                Room ID Timeout (Min)
              </label>
              <input
                id="ch-timeout-mins"
                type="number"
                min={1}
                max={60}
                value={chRoomTimeoutMins}
                onChange={(e) => setChRoomTimeoutMins(e.target.value)}
                className="w-full rounded-lg bg-[#121212] border border-white/10 px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-zinc-200">Default Room Rule Toggles</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Throwable Limit', value: chDefaultThrowable, set: setChDefaultThrowable },
                { label: 'Character Skill', value: chDefaultSkill, set: setChDefaultSkill },
                { label: 'Headshot Mode', value: chDefaultHeadshot, set: setChDefaultHeadshot },
                { label: 'Gun Attribute', value: chDefaultGunAttr, set: setChDefaultGunAttr },
              ].map((t) => (
                <div key={t.label}>
                  <label className="block text-[11px] text-zinc-400 mb-1">{t.label}</label>
                  <select
                    value={t.value}
                    onChange={(e) => t.set(e.target.value as 'Yes' | 'No')}
                    className="w-full rounded-lg bg-[#121212] border border-white/10 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="ch-cs-rules-text" className="block text-xs font-bold text-sky-300">
                  Clash Squad Game Rules (Shown on Clash Squad)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setChCsRulesText((prev) =>
                      prev.toLowerCase().includes('healing battle')
                        ? prev
                        : `${prev ? `${prev.trim()}\n` : ''}• No healing battle allowed (Healing battle garna paudaina).`
                    )
                  }
                  className="px-2.5 py-1 rounded-md bg-blue-500/20 hover:bg-blue-500/30 text-sky-300 text-[11px] font-bold border border-blue-400/30"
                >
                  + No Healing Battle Rule
                </button>
              </div>
              <textarea
                id="ch-cs-rules-text"
                rows={4}
                value={chCsRulesText}
                onChange={(e) => setChCsRulesText(e.target.value)}
                placeholder="Write Clash Squad rules (e.g. No healing battle allowed, gun restrictions, 5-min Room ID rule)..."
                className="w-full rounded-lg bg-[#121212] border border-blue-500/25 px-3 py-2 text-xs text-white leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="ch-lw-rules-text" className="block text-xs font-bold text-sky-300">
                  Lone Wolf Game Rules (Shown on Lone Wolf)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setChLwRulesText((prev) =>
                      prev.toLowerCase().includes('healing battle')
                        ? prev
                        : `${prev ? `${prev.trim()}\n` : ''}• No healing battle allowed (Healing battle garna paudaina).`
                    )
                  }
                  className="px-2.5 py-1 rounded-md bg-blue-500/20 hover:bg-blue-500/30 text-sky-300 text-[11px] font-bold border border-blue-400/30"
                >
                  + No Healing Battle Rule
                </button>
              </div>
              <textarea
                id="ch-lw-rules-text"
                rows={4}
                value={chLwRulesText}
                onChange={(e) => setChLwRulesText(e.target.value)}
                placeholder="Write Lone Wolf rules (e.g. No healing battle allowed, rounds 9/13, throwable limit yes)..."
                className="w-full rounded-lg bg-[#121212] border border-blue-500/25 px-3 py-2 text-xs text-white leading-relaxed"
              />
            </div>

            <div>
              <label htmlFor="ch-rules-text" className="block text-xs font-bold text-zinc-300 mb-1">
                General Fallback Rules (Optional)
              </label>
              <textarea
                id="ch-rules-text"
                rows={3}
                value={chRulesText}
                onChange={(e) => setChRulesText(e.target.value)}
                placeholder="General challenge rules if a mode-specific box is left blank..."
                className="w-full rounded-lg bg-[#121212] border border-white/10 px-3 py-2 text-xs text-white leading-relaxed"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-xs"
          >
            Save Challenge Settings &amp; Rules
          </button>
        </form>
      )}

      {/* SLIDER (HERO BANNERS + GAME MODE CARD BANNERS) */}
      {activeTab === 'slider' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[#1C1C1C] border border-white/10 p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#3B82F6]" />
                Game Mode Card Banners (PerKill, Survival, Free, Squad, CS, Lone Wolf)
              </h2>
              <p className="text-xs text-zinc-400">
                Upload custom posters for the game mode cards displayed on the Home screen.
              </p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {[
                { key: 'mode:perkill', title: 'PerKill', fallback: MODE_PER_KILL_POSTER },
                { key: 'mode:survival', title: 'Survival', fallback: MODE_SURVIVAL_POSTER },
                { key: 'mode:free', title: 'Free Match', fallback: MODE_FREE_POSTER },
                { key: 'mode:squad', title: 'Squad', fallback: CLASH_BANNER },
                { key: 'mode:clash_squad', title: 'ClashSquad', fallback: CLASH_BANNER },
                { key: 'mode:lonewolf', title: 'Lone Wolf', fallback: MODE_PER_KILL_POSTER },
              ].map((mode) => {
                const custom = banners.find((b) => b.active && b.targetTab === mode.key);
                const imgSrc = custom?.imageUrl || mode.fallback;
                const isBusy = uploadingModeKey === mode.key;
                return (
                  <div
                    key={mode.key}
                    className="rounded-xl bg-[#121212] border border-white/10 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-square bg-slate-900 overflow-hidden relative">
                      <BannerImg src={imgSrc} alt={mode.title} className="w-full h-full object-cover" />
                      {custom && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#2563EB] text-white text-[10px] font-bold">
                          Custom
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 space-y-2">
                      <div className="text-xs font-bold text-white truncate">{mode.title}</div>
                      <div className="flex items-center gap-1.5">
                        <label
                          className={`flex-1 py-1.5 px-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white text-[11px] font-bold text-center cursor-pointer ${
                            isBusy ? 'opacity-50 pointer-events-none' : ''
                          }`}
                        >
                          {isBusy ? 'Saving...' : 'Upload'}
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => handleModeBannerUpload(mode.key, mode.title, e)}
                          />
                        </label>
                        {custom && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleModeBannerReset(mode.key, mode.title)}
                            className="py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold disabled:opacity-50"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        <div className="rounded-2xl bg-[#0D1321] border border-blue-500/20 p-5 sm:p-6 space-y-5 max-w-4xl">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-[#3B82F6]" />
                {bannerEditingId ? 'Edit Slider Photo' : 'Create Slider'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Upload wide photos for the Home slider carousel. Title and link are optional.
              </p>
            </div>
            {bannerEditingId && (
              <button
                type="button"
                onClick={resetBannerForm}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleCreateBanner} className="space-y-4">
            {/* Image* Drag & Drop Box matching screenshot */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-200 block">
                Image <span className="text-rose-400">*</span>
              </span>
              <div className="rounded-xl bg-[#070B14] border border-dashed border-white/20 p-6 text-center space-y-3">
                {bannerUploadedPhoto ? (
                  <div className="relative inline-block max-w-md w-full">
                    <img
                      src={bannerUploadedPhoto}
                      alt="Uploaded slider preview"
                      className="w-full h-36 sm:h-44 object-cover rounded-xl border border-white/10"
                    />
                    <button
                      type="button"
                      onClick={() => setBannerUploadedPhoto('')}
                      aria-label="Remove uploaded slider photo"
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-rose-600 text-white hover:bg-rose-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="block cursor-pointer py-3">
                    <span className="text-sm text-slate-300">
                      Drag &amp; Drop your files or{' '}
                      <span className="text-[#3B82F6] font-extrabold underline">Browse</span>
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBannerPhotoChange}
                      className="sr-only"
                    />
                  </label>
                )}
                {bannerUploadedPhoto && (
                  <div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#3B82F6]" />
                      Replace Photo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBannerPhotoChange}
                        className="sr-only"
                      />
                    </label>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Wide image, about 1200 × 500 pixels. JPG or PNG, up to 2 MB (auto-compressed).
              </p>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-200">Title (optional)</span>
              <input
                type="text"
                maxLength={100}
                aria-label="Slider title"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Leave blank for clean full-photo slide"
                className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-200">Link when tapped (optional)</span>
              <input
                type="text"
                maxLength={300}
                aria-label="Link when tapped"
                value={bannerLinkUrl}
                onChange={(e) => setBannerLinkUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-slate-200">Order</span>
                <input
                  type="number"
                  min={0}
                  value={bannerOrder}
                  onChange={(e) => setBannerOrder(e.target.value)}
                  className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white font-mono"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-slate-200">
                  Fallback tab (if no URL link)
                </span>
                <select
                  aria-label="Target section"
                  value={bannerTarget}
                  onChange={(e) => setBannerTarget(e.target.value)}
                  className="w-full rounded-xl bg-[#070B14] border border-white/10 focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="tournaments">Tournaments</option>
                  <option value="challenges">Challenges</option>
                  <option value="wallet">Wallet</option>
                  <option value="leaderboard">Leaderboard</option>
                  <option value="">None (photo only)</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={bannerActive}
                onClick={() => setBannerActive((v) => !v)}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  bannerActive ? 'bg-[#2563EB]' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    bannerActive ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
              <span className="text-sm font-bold text-white">Shown in the app</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="submit"
                disabled={bannerSaving}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white font-extrabold text-sm disabled:opacity-50"
              >
                {bannerSaving ? 'Saving...' : bannerEditingId ? 'Save Changes' : 'Create'}
              </button>
              {!bannerEditingId && (
                <button
                  type="button"
                  disabled={bannerSaving}
                  onClick={() => void saveSliderBanner(true)}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-sm disabled:opacity-50"
                >
                  Create &amp; create another
                </button>
              )}
              <button
                type="button"
                onClick={resetBannerForm}
                className="min-h-[42px] px-4 py-2.5 rounded-xl bg-transparent hover:bg-white/5 border border-white/10 text-slate-300 font-semibold text-sm"
              >
                Cancel
              </button>
            </div>
          </form>

          <div className="space-y-2.5 pt-4 border-t border-white/10">
            <h3 className="text-sm font-extrabold text-white">
              Active Slider Photos ({banners.filter((b) => !b.targetTab?.startsWith('mode:')).length})
            </h3>
            {banners.filter((b) => !b.targetTab?.startsWith('mode:')).length === 0 ? (
              <p className="text-xs text-slate-400">No slider photos uploaded yet.</p>
            ) : (
              banners
                .filter((b) => !b.targetTab?.startsWith('mode:'))
                .map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#070B14] border border-white/10"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-20 h-11 rounded-lg overflow-hidden shrink-0 border border-white/10">
                        <BannerImg src={b.imageUrl} alt={b.title || 'Slider photo'} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {b.title || 'Photo Slide'}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          Order {b.order}
                          {b.linkUrl ? ` · ${b.linkUrl}` : b.targetTab ? ` · Tab: ${b.targetTab}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setBannerEditingId(b.id);
                          setBannerTitle(b.title);
                          setBannerSubtitle(b.subtitle);
                          setBannerLinkUrl(b.linkUrl || '');
                          setBannerOrder(String(b.order));
                          setBannerActive(b.active);
                          setBannerTarget(b.targetTab || 'tournaments');
                          setBannerCta(b.ctaLabel || '');
                          setBannerUploadedPhoto(b.imageUrl);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          adminToggleBanner(b)
                            .then(() =>
                              handleNoticeAndRefresh(`Slide ${b.active ? 'hidden' : 'shown'}.`)
                            )
                            .catch((e) => setError(e instanceof Error ? e.message : String(e)))
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold ${
                          b.active
                            ? 'bg-blue-500/20 text-[#60A5FA]'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {b.active ? 'Shown' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          adminDeleteBanner(b.id)
                            .then(() => handleNoticeAndRefresh('Slider deleted.'))
                            .catch((e) => setError(e instanceof Error ? e.message : String(e)))
                        }
                        aria-label={`Delete banner ${b.title || b.id}`}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
        </div>
      )}

      {/* DEDICATED PUSH NOTIFICATIONS */}
      {activeTab === 'announcements' && (
        <AdminPushNotificationsTab
          users={users}
          notifications={notifications}
          onNotify={(msg) => setNotice(msg)}
          onError={(msg) => setError(msg)}
          onRefresh={() => loadAdminData()}
        />
      )}

      {/* REFERRALS & GROWTH */}
      {activeTab === 'growth' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <form
              onSubmit={handleSaveReferralBonus}
              className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3"
            >
              <h2 className="text-base font-bold text-white">Referral Management</h2>
              <p className="text-xs text-slate-400">
                Players registered with referrals: {users.filter((u) => u.referredBy).length}
              </p>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  aria-label="Referral bonus amount"
                  value={referralBonusInput}
                  onChange={(e) => setReferralBonusInput(e.target.value)}
                  className="w-36 rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-sm font-mono text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#221846] hover:bg-[#2C2058] text-xs font-semibold text-white border border-violet-300/15"
                >
                  Update Referral Bonus ({cur})
                </button>
              </div>
            </form>
            <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-2">
              <h3 className="text-sm font-bold text-white">Home Screen Slider Banners</h3>
              <p className="text-xs text-slate-400">
                Upload custom banner photos or manage slides inside the dedicated Slider section.
              </p>
              <button
                type="button"
                onClick={() => openSubTab('slider')}
                className="px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Open Slider Manager
              </button>
            </div>
          </div>

          <div className="space-y-6">

            <form
              onSubmit={handleSendNotification}
              className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3"
            >
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-rose-400" />
                Notification Management ({notifications.length})
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Notification recipient"
                  value={notifTarget}
                  onChange={(e) => setNotifTarget(e.target.value)}
                  className="rounded-lg bg-[#110B24] border border-violet-300/15 px-2.5 py-2 text-xs text-white"
                >
                  <option value="all">Broadcast to All Players</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.ffName} ({u.ffUid})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Notification category"
                  value={notifCategory}
                  onChange={(e) =>
                    setNotifCategory(e.target.value as 'match' | 'wallet' | 'system' | 'promo')
                  }
                  className="rounded-lg bg-[#110B24] border border-violet-300/15 px-2.5 py-2 text-xs text-white"
                >
                  <option value="system">System Alert</option>
                  <option value="match">Match Update</option>
                  <option value="promo">Promo Offer</option>
                  <option value="wallet">Wallet Update</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Notification title"
                className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
              />
              <textarea
                rows={2}
                required
                value={notifMessage}
                onChange={(e) => setNotifMessage(e.target.value)}
                placeholder="Message to players..."
                className="w-full rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-bold text-xs inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Send Notification
              </button>
            </form>
          </div>
        </div>
      )}

      {/* GUIDES & SUPPORT TICKETS */}
      {(activeTab === 'tickets' || activeTab === 'guides') && (
        <div className="space-y-4">
          {activeTab === 'guides' && (
            <div className="rounded-xl bg-[#1C1C1C] border border-white/10 p-5 space-y-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <PlayCircle className="w-4 h-4 text-[#10B981]" />
                Admin Quick Guides &amp; Operations
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-[#121212] border border-white/5 space-y-1">
                  <div className="font-bold text-emerald-300">1. Diamond Top Up</div>
                  <p className="text-zinc-400">Set custom Rs. rate per 100 diamonds, apply to all packs in 1 click, and verify Free Fire UID before marking delivered.</p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#121212] border border-white/5 space-y-1">
                  <div className="font-bold text-emerald-300">2. ID Buy &amp; Sell</div>
                  <p className="text-zinc-400">Check who submitted each ID (name, email, phone, UID), inspect up to 20 uploaded photos, then approve/reject. Flat Rs. {settings.marketCommissionFlat ?? 50} fee is kept automatically.</p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#121212] border border-white/5 space-y-1">
                  <div className="font-bold text-emerald-300">3. Deposits &amp; Payouts</div>
                  <p className="text-zinc-400">Open Deposit Proof photos in Deposits tab before approving eSewa/Khalti credits. Keep QR codes updated under Deposits → QR.</p>
                </div>
              </div>
            </div>
          )}
          <h2 className="text-lg font-bold text-white">Support Ticket Management</h2>
          {tickets.length === 0 ? (
            <div className="rounded-xl bg-[#181030] border border-violet-300/15 p-8 text-center text-sm text-slate-400">
              No player support tickets submitted yet.
            </div>
          ) : (
            tickets.map((tkt) => {
              const owner = users.find((u) => u.id === tkt.userId);
              return (
                <div
                  key={tkt.id}
                  className="rounded-xl bg-[#181030] border border-violet-300/15 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-400">
                        {owner?.ffName || tkt.userId} · {tkt.category} ·{' '}
                        {formatDateTime(tkt.updatedAt)}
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
                      <div key={rep.id} className="p-2.5 rounded bg-[#110B24] text-xs text-slate-300">
                        <span className="font-semibold text-white mr-2">{rep.senderName}:</span>
                        {rep.message}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      type="text"
                      aria-label={`Admin reply to ${tkt.subject}`}
                      value={ticketReplyMap[tkt.id] || ''}
                      onChange={(e) =>
                        setTicketReplyMap((p) => ({ ...p, [tkt.id]: e.target.value }))
                      }
                      placeholder="Write admin response..."
                      className="flex-1 min-w-[200px] rounded-lg bg-[#110B24] border border-violet-300/15 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleAdminReplyTicket(tkt, 'in_progress')}
                      className="px-3 py-2 rounded-lg bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 text-xs font-semibold"
                    >
                      Reply (In Progress)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdminReplyTicket(tkt, 'resolved')}
                      className="px-3 py-2 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Resolve
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* AI PHOTO THEME DESIGNER */}
      {activeTab === 'ai_designer' && (
        <AdminAIDesignerTab
          settings={settings}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

      {/* BUILD APP & DIRECT APK DOWNLOAD */}
      {activeTab === 'buildapp' && (
        <div className="space-y-5 max-w-3xl">
          <div className="rounded-2xl bg-[#0C1520] border border-cyan-500/20 p-5 flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-2xl border border-cyan-400/30 flex items-center justify-center overflow-hidden shrink-0"
              style={{ backgroundColor: iconBgColor }}
            >
              <img
                src={settings.logoUrl || '/pwa-192x192.png'}
                alt={settings.platformName}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">{settings.platformName} Android APK</h2>
              <p className="text-xs text-slate-400">
                Ready for PWABuilder APK packaging (manifest, icons &amp; notification service worker active).
              </p>
            </div>
          </div>

          {/* Direct APK Download Link Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = apkUrlInput.trim();
              if (clean && !/^https?:\/\//i.test(clean)) {
                setError('Enter a valid https:// download link for your APK file.');
                return;
              }
              setSavingApkUrl(true);
              setError('');
              try {
                await adminSaveSettings({
                  ...settings,
                  apkDownloadUrl: clean.slice(0, 500),
                });
                setNotice(
                  clean
                    ? 'APK Download Link saved! Every Download button in the app now downloads your APK.'
                    : 'APK link cleared. Buttons now use 1-tap browser install.'
                );
                await loadAdminData();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to save APK link.');
              } finally {
                setSavingApkUrl(false);
              }
            }}
            className="rounded-2xl bg-[#0C1520] border border-cyan-500/25 p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-cyan-400" />
                Direct APK Download Link
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Once you paste your hosted <code className="text-cyan-300">.apk</code> link below, clicking <strong>Download</strong> anywhere in Tornado Np downloads your APK directly.
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor="apk-url-input" className="block text-xs font-bold text-slate-200">
                APK URL (Google Drive, GitHub Release, Dropbox, MediaFire, or your server)
              </label>
              <input
                id="apk-url-input"
                type="url"
                maxLength={500}
                value={apkUrlInput}
                onChange={(e) => setApkUrlInput(e.target.value)}
                placeholder="https://github.com/yourname/tornadonp/releases/download/v1/TornadoNp.apk"
                className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={savingApkUrl}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 hover:from-cyan-400 hover:to-sky-300 text-[#060B11] font-extrabold text-sm cursor-pointer disabled:opacity-50"
              >
                {savingApkUrl ? 'Saving...' : 'Save APK Link'}
              </button>
              {apkUrlInput.trim() && /^https?:\/\//i.test(apkUrlInput.trim()) && (
                <a
                  href={apkUrlInput.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-cyan-300 font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Test APK Link
                </a>
              )}
              {apkUrlInput.trim() && (
                <button
                  type="button"
                  onClick={() => setApkUrlInput('')}
                  className="min-h-[42px] px-3 py-2 rounded-xl text-rose-300 hover:bg-rose-500/10 text-xs font-bold cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </form>

          {/* Honest 3-Step Free Signed APK Builder Guide */}
          <div className="rounded-2xl bg-[#0C1520] border border-cyan-500/20 p-5 space-y-4">
            <h3 className="text-base font-extrabold text-white">
              How to create your real signed .APK (Free · 2 Minutes)
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              This workspace cannot compile Android <code className="text-slate-200">.apk</code> binaries directly because Android SDK/Gradle is not installed here, so use PWABuilder (official free tool) with your live app URL:
            </p>
            <div className="space-y-2.5 text-xs text-slate-200">
              <div className="rounded-xl bg-[#060B11] border border-white/10 p-3.5 space-y-2">
                <div className="font-bold text-cyan-300">Step 1: Copy your live App URL</div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-0 truncate rounded-lg bg-[#0C1520] border border-white/10 px-2.5 py-1.5 font-mono text-[11px] text-slate-200">
                    https://ais-pre-k6trt4ikl4lopqp63ssufr-813331205310.asia-southeast1.run.app
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        'https://ais-pre-k6trt4ikl4lopqp63ssufr-813331205310.asia-southeast1.run.app'
                      );
                      setNotice('Live App URL copied! Paste it into pwabuilder.com.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 text-[#060B11] font-extrabold text-xs cursor-pointer"
                  >
                    Copy URL
                  </button>
                </div>
              </div>
              <div className="rounded-xl bg-[#060B11] border border-white/10 p-3.5 leading-relaxed">
                <div className="font-bold text-cyan-300 mb-1">Step 2: Generate APK on PWABuilder</div>
                Open <strong>pwabuilder.com</strong>, paste the URL, click <strong>Start</strong> → <strong>Package for stores</strong> → <strong>Android</strong> → set Package ID <code className="font-mono text-white">{packageName}</code> → click <strong>Generate Package</strong> to download your real signed <strong>.apk</strong>.
              </div>
              <div className="rounded-xl bg-[#060B11] border border-white/10 p-3.5 leading-relaxed">
                <div className="font-bold text-cyan-300 mb-1">Step 3: Upload &amp; Paste link above</div>
                Upload that <strong>.apk</strong> to GitHub Releases / MediaFire / Dropbox / your hosting, paste the direct download link into the box above, and click <strong>Save APK Link</strong>.
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0C1520] border border-white/10 p-5 space-y-4">
            <h3 className="text-base font-bold text-white">App package details</h3>
            <div>
              <label htmlFor="pkg-name-input" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Package name*
              </label>
              <input
                id="pkg-name-input"
                type="text"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                className="w-full rounded-xl bg-[#060B11] border border-cyan-500/40 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Lowercase letters, numbers, and dots (e.g., com.tornadonp.app).
              </p>
            </div>
            <div>
              <label htmlFor="icon-bg-input" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Icon background colour*
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="icon-bg-input"
                  type="text"
                  value={iconBgColor}
                  onChange={(e) => setIconBgColor(e.target.value)}
                  className="flex-1 rounded-xl bg-[#060B11] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white"
                />
                <input
                  type="color"
                  aria-label="Pick icon background color"
                  value={/^#[0-9a-fA-F]{6}$/.test(iconBgColor) ? iconBgColor : '#060B11'}
                  onChange={(e) => setIconBgColor(e.target.value)}
                  className="w-10 h-10 rounded-lg border border-white/20 bg-transparent cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS, EARNING, ALERT, LOGS, ANALYTICS, DATABASE */}
      {(activeTab === 'settings' ||
        activeTab === 'earning' ||
        activeTab === 'alert' ||
        activeTab === 'logs' ||
        activeTab === 'analytics' ||
        activeTab === 'database') && (
        <AdminSystemTab
          section={activeTab}
          settings={settings}
          analytics={analytics}
          users={users}
          tournaments={tournaments}
          challenges={challenges}
          registrations={registrations}
          deposits={deposits}
          withdrawals={withdrawals}
          promoCodes={[]}
          banners={banners}
          tickets={tickets}
          activityLogs={activityLogs}
          topupPackages={topupPackages}
          topupOrders={topupOrders}
          marketListings={marketListings}
          marketOrders={marketOrders}
          onNotice={handleNoticeAndRefresh}
          onError={setError}
        />
      )}

          {/* Exclusive Admin Footer Reminder */}
          <div className="flex items-center gap-2 text-xs text-zinc-500 pt-2">
            <ShieldCheck className="w-4 h-4 text-[#10B981]" />
            <span>
              Protected by Firestore Security Rules — Administrator actions permitted exclusively for verified account{' '}
              <span className="font-mono text-zinc-300">{ADMIN_EMAIL}</span>.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
