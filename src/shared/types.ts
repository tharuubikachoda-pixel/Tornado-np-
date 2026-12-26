export type TournamentStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';
export type TeamMode = 'solo' | 'duo' | 'squad';
export type GameMode = 'br' | 'clash_squad';
export type FeeType = 'free' | 'paid';

export type ChallengeMode = 'lonewolf' | 'clash_squad';
export type ChallengeStatus = 'open' | 'matched' | 'completed' | 'cancelled';
export type GameType = 'tournament' | 'challenge' | 'both';

export interface ChallengeRoomSetting {
  id: string;
  label: string;
  options: string[];
}

export interface GameItem {
  id: string;
  name: string;
  joinFieldLabel: string;
  imageUrl: string;
  sortOrder: number;
  active: boolean;
  gameType: GameType;
  challengeSettings?: ChallengeRoomSetting[];
  createdAt: string;
  updatedAt?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  ffUid: string;
  ffName: string;
  avatarUrl: string;
  bio: string;
  depositBalance: number;
  winningBalance: number;
  verified: boolean;
  blocked: boolean;
  referralCode: string;
  referredBy: string | null;
  matchesPlayed: number;
  matchesWon: number;
  totalKills: number;
  totalEarnings: number;
  warningCount?: number;
  lastWarning?: string;
  lastCreditChallengeId?: string;
  createdAt: string;
}

export interface Tournament {
  id: string;
  title: string;
  status: TournamentStatus;
  feeType: FeeType;
  teamMode: TeamMode;
  gameMode: GameMode;
  entryFee: number;
  prizePool: number;
  perKillReward: number;
  maxPlayers: number;
  joinedCount?: number;
  mapName: string;
  scheduledAt: string;
  roomId: string;
  roomPassword: string;
  roomPublished: boolean;
  rulesSummary: string;
  bannerUrl: string;
  gameId?: string;
  gameName?: string;
  resultsPublished: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Challenge {
  id: string;
  mode: ChallengeMode;
  teamLabel: string;
  gameId?: string;
  gameName?: string;
  creatorId: string;
  creatorName: string;
  creatorUid: string;
  opponentId: string | null;
  opponentName: string | null;
  opponentUid: string | null;
  creatorPartnerUids?: string[];
  opponentPartnerUids?: string[];
  entryCoins: number;
  winningCoins: number;
  rounds: number;
  throwableLimit: 'Yes' | 'No';
  characterSkill: 'Yes' | 'No';
  headshotMode: 'Yes' | 'No';
  gunAttribute: 'Yes' | 'No';
  csCoins?: 'Default' | '9980';
  revival?: 'Yes' | 'No';
  loadout?: 'Yes' | 'No';
  compulsoryWeapon?: string;
  compulsoryArmour?: string;
  status: ChallengeStatus;
  roomPublished: boolean;
  matchedAt?: string | null;
  roomDeadlineAt?: string | null;
  winnerId: string | null;
  resultProofUrl?: string | null;
  resultHistoryProofUrl?: string | null;
  resultReporterId?: string | null;
  resultReporterOutcome?: 'win' | 'loss' | null;
  resultReportedAt?: string | null;
  resultNote?: string | null;
  creatorOutcome?: 'win' | 'loss' | null;
  creatorVictoryPhoto?: string | null;
  creatorHistoryPhoto?: string | null;
  creatorReportedAt?: string | null;
  creatorNote?: string | null;
  opponentOutcome?: 'win' | 'loss' | null;
  opponentVictoryPhoto?: string | null;
  opponentHistoryPhoto?: string | null;
  opponentReportedAt?: string | null;
  opponentNote?: string | null;
  refundStatus?: 'none' | 'auto_expired' | 'refunded';
  autoRefundClaimedBy?: string[];
  payoutStatus?: 'none' | 'auto_loser_conceded' | 'admin_settled' | 'refunded';
  payoutClaimed?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface RoomShare {
  shareCode: string;
  matchType: 'tournament' | 'challenge';
  matchId: string;
  matchTitle: string;
  ownerId: string;
  roomId: string;
  roomPassword: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Registration {
  id: string;
  tournamentId: string;
  userId: string;
  slotNumber: number;
  ffUid: string;
  ffName: string;
  teamName: string;
  partnerNames: string[];
  partnerUids?: string[];
  paidAmount: number;
  promoCodeUsed: string | null;
  status: 'joined' | 'refunded' | 'disqualified';
  joinedAt: string;
}

export interface MatchResult {
  id: string;
  tournamentId: string;
  userId: string;
  ffUid: string;
  ffName: string;
  rank: number;
  kills: number;
  killPoints: number;
  prizeWon: number;
  payoutCredited: boolean;
  recordedAt: string;
}

export type TransactionType =
  | 'deposit'
  | 'withdrawal'
  | 'entry_fee'
  | 'prize_won'
  | 'refund'
  | 'promo_bonus'
  | 'referral_bonus'
  | 'admin_adjustment'
  | 'topup'
  | 'marketplace';

export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'completed' | 'refunded';

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  direction: 'credit' | 'debit';
  status: PaymentStatus;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface DepositRequest {
  id: string;
  userId: string;
  amount: number;
  method: string;
  utrNumber: string;
  promoCode: string | null;
  proofImageUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  amount: number;
  method: string;
  accountDetails: string;
  qrImageUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface PromoCode {
  id: string;
  code: string;
  discountType: 'flat_bonus' | 'entry_discount';
  value: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  targetTab: string;
  linkUrl?: string;
  active: boolean;
  order: number;
}

export interface NotificationItem {
  id: string;
  userId: string | 'all';
  title: string;
  message: string;
  category: 'match' | 'wallet' | 'system' | 'promo';
  readBy: string[];
  createdAt: string;
}

export interface TicketReply {
  id: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  category: string;
  subject: string;
  status: 'open' | 'in_progress' | 'resolved';
  replies: TicketReply[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  platformName: string;
  currencySymbol: string;
  minDeposit: number;
  minWithdrawal: number;
  referralBonus: number;
  supportEmail: string;
  maintenanceMode: boolean;
  announcementText?: string;
  alertSeverity?: 'info' | 'warning' | 'urgent';
  depositQrUrl?: string;
  enableTopup?: boolean;
  enableMarketplace?: boolean;
  challengeCommissionPct?: number;
  challengeRoomTimeoutMins?: number;
  challengeAllowedModes?: string;
  challengeDefaultRounds?: number;
  challengeMinEntry?: number;
  challengeDefaultThrowable?: 'Yes' | 'No';
  challengeDefaultSkill?: 'Yes' | 'No';
  challengeDefaultHeadshot?: 'Yes' | 'No';
  challengeDefaultGunAttr?: 'Yes' | 'No';
  challengeRulesText?: string;
  challengeCsRulesText?: string;
  challengeLwRulesText?: string;
  marketCommissionFlat?: number;
  diamondRatePer100?: number;
  logoUrl?: string;
  aiSupportEnabled?: boolean;
  aiSupportBotName?: string;
  aiSupportGreeting?: string;
  aiSupportHours?: string;
  aiSupportFaq?: string;
  staffRoles?: string;
  apkDownloadUrl?: string;
  customThemeJson?: string;
  rulesText: string;
  aboutText: string;
  privacyText: string;
  termsText: string;
}

export type ThemeFontDisplay =
  | 'Outfit'
  | 'Space Grotesk'
  | 'Rajdhani'
  | 'Orbitron'
  | 'Plus Jakarta Sans';

export type ThemeRadius = 'sharp' | 'rounded' | 'pill';

export interface CustomThemeConfig {
  themeName: string;
  summary: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  primary: string;
  primaryHover: string;
  onPrimary: string;
  text: string;
  muted: string;
  border: string;
  radius: ThemeRadius;
  fontDisplay: ThemeFontDisplay;
  accentGlow: boolean;
  announcementBarBg?: string;
  tagline?: string;
}

export interface TopupPackage {
  id: string;
  title: string;
  diamonds: number;
  bonusLabel: string;
  price: number;
  badge: string;
  active: boolean;
  order: number;
  createdAt: string;
  updatedAt?: string;
}

export interface TopupOrder {
  id: string;
  userId: string;
  packageId: string;
  packageTitle: string;
  diamonds: number;
  ffUid: string;
  ffName: string;
  amount: number;
  status: 'pending' | 'processing' | 'delivered' | 'rejected' | 'refunded';
  uidVerified?: boolean;
  adminNote: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MarketListing {
  id: string;
  title: string;
  ffLevel: number;
  rankTier: string;
  evoGuns: string;
  uidMasked: string;
  price: number;
  sellerId: string;
  sellerName: string;
  buyerId?: string | null;
  buyerName?: string | null;
  status: 'pending_approval' | 'available' | 'escrow' | 'sold' | 'rejected';
  imageUrl: string;
  photoCount?: number;
  description: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MarketListingPhoto {
  id: string;
  listingId: string;
  sellerId: string;
  imageUrl: string;
  order: number;
  createdAt: string;
}

export interface MarketOrder {
  id: string;
  listingId: string;
  listingTitle: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  buyerContact: string;
  amount: number;
  status: 'escrow' | 'completed' | 'refunded';
  adminNote: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivityLog {
  id: string;
  actor: string;
  role: 'admin' | 'user' | 'system';
  action: string;
  details: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  ffUid: string;
  ffName: string;
  avatarUrl: string;
  verified: boolean;
  matchesPlayed: number;
  matchesWon: number;
  totalKills: number;
  totalEarnings: number;
  points: number;
}

export interface TournamentFilterState {
  status: 'all' | TournamentStatus;
  feeType: 'all' | FeeType;
  teamMode: 'all' | TeamMode;
  gameMode: 'all' | GameMode;
  search: string;
}

export interface AnalyticsSummary {
  totalUsers: number;
  activeUsers: number;
  verifiedUsers: number;
  totalTournaments: number;
  liveTournaments: number;
  upcomingTournaments: number;
  completedTournaments: number;
  totalEntryCollected: number;
  totalPrizesDistributed: number;
  totalDepositsApproved: number;
  totalWithdrawalsApproved: number;
  pendingDepositsCount: number;
  pendingWithdrawalsCount: number;
  openTicketsCount: number;
  netPlatformRevenue: number;
  totalTopupRevenue: number;
  totalTopupOrdersCount: number;
  completedTopupOrdersCount: number;
  pendingTopupOrdersCount: number;
  pendingMarketOrdersCount: number;
  challengeCommissionRevenue: number;
}
