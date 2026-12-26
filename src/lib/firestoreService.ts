import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isAuthorizedAdmin,
  OperationType,
  timestampToIso,
} from './firebase';
import {
  AVATAR_PRESETS,
  DEFAULT_BANNERS,
  DEFAULT_CHALLENGES,
  DEFAULT_MARKET_LISTINGS,
  DEFAULT_PROMOS,
  DEFAULT_RESULTS,
  DEFAULT_SETTINGS,
  DEFAULT_TOPUP_PACKAGES,
  DEFAULT_TOURNAMENTS,
} from './seedData';
import {
  calculateChallengeWinning,
  calculateEntryDiscount,
  calculateEscrowPayout,
  calculateMatchPayout,
  canAcceptChallenge,
  canBuyMarketListing,
  canJoinTournament,
  canPurchaseTopup,
  deductBalanceSplit,
  getTotalUserBalance,
  validateWalletAction,
} from '../shared/rules';
import type {
  ActivityLog,
  AppSettings,
  Banner,
  Challenge,
  ChallengeMode,
  ChallengeStatus,
  DepositRequest,
  GameItem,
  GameMode,
  GameType,
  LeaderboardEntry,
  MarketListing,
  MarketListingPhoto,
  MarketOrder,
  MatchResult,
  NotificationItem,
  PromoCode,
  Registration,
  SupportTicket,
  TeamMode,
  TopupOrder,
  TopupPackage,
  Tournament,
  TournamentStatus,
  Transaction,
  User,
  WithdrawalRequest,
} from '../shared/types';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

export function mapTournamentDoc(id: string, d: Record<string, unknown>): Tournament {
  return {
    id,
    title: String(d.title || ''),
    status: (d.status as TournamentStatus) || 'upcoming',
    feeType: (d.feeType as 'free' | 'paid') || 'free',
    teamMode: (d.teamMode as TeamMode) || 'solo',
    gameMode: (d.gameMode as GameMode) || 'br',
    entryFee: Number(d.entryFee || 0),
    prizePool: Number(d.prizePool || 0),
    perKillReward: Number(d.perKillReward || 0),
    maxPlayers: Number(d.maxPlayers || 48),
    joinedCount: Number(d.joinedCount || 0),
    mapName: String(d.mapName || 'Bermuda'),
    scheduledAt: String(d.scheduledAt || ''),
    roomId: '',
    roomPassword: '',
    roomPublished: Boolean(d.roomPublished),
    rulesSummary: String(d.rulesSummary || ''),
    bannerUrl: String(d.bannerUrl || ''),
    gameId: typeof d.gameId === 'string' && d.gameId ? d.gameId : undefined,
    gameName: typeof d.gameName === 'string' && d.gameName ? d.gameName : undefined,
    resultsPublished: Boolean(d.resultsPublished),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function mapGameDoc(id: string, d: Record<string, unknown>): GameItem {
  const rawType = String(d.gameType || 'tournament');
  const gameType: GameType =
    rawType === 'challenge' || rawType === 'both' ? rawType : 'tournament';
  const rawSettings = Array.isArray(d.challengeSettings) ? d.challengeSettings : [];
  const challengeSettings = rawSettings
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const label = String(obj.label || '').trim().slice(0, 50);
      const options = Array.isArray(obj.options)
        ? obj.options
            .map((o) => String(o || '').trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 5)
        : [];
      if (!label || options.length < 2) return null;
      return {
        id: String(obj.id || `cs_${idx}`).slice(0, 40),
        label,
        options,
      };
    })
    .filter((x): x is { id: string; label: string; options: string[] } => x !== null)
    .slice(0, 12);
  return {
    id,
    name: String(d.name || ''),
    joinFieldLabel: String(d.joinFieldLabel || 'In-game name'),
    imageUrl: String(d.imageUrl || ''),
    sortOrder: Number(d.sortOrder || 0),
    active: d.active !== false,
    gameType,
    challengeSettings: challengeSettings.length > 0 ? challengeSettings : undefined,
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function mapUserDoc(id: string, d: Record<string, unknown>, publicStats?: Record<string, unknown>): User {
  return {
    id,
    name: String(d.name || ''),
    email: String(d.email || ''),
    phone: String(d.phone || ''),
    ffUid: String(d.ffUid || ''),
    ffName: String(d.ffName || ''),
    avatarUrl: String(d.avatarUrl || AVATAR_PRESETS[0]),
    bio: String(d.bio || ''),
    depositBalance: Number(d.depositBalance || 0),
    winningBalance: Number(d.winningBalance || 0),
    verified: Boolean(d.verified),
    blocked: Boolean(d.blocked),
    referralCode: String(d.referralCode || ''),
    referredBy: typeof d.referredBy === 'string' && d.referredBy ? d.referredBy : null,
    matchesPlayed: Number(publicStats?.matchesPlayed || 0),
    matchesWon: Number(publicStats?.matchesWon || 0),
    totalKills: Number(publicStats?.totalKills || 0),
    totalEarnings: Number(publicStats?.totalEarnings || 0),
    warningCount: Number(d.warningCount || 0),
    lastWarning: typeof d.lastWarning === 'string' ? d.lastWarning : '',
    lastCreditChallengeId: typeof d.lastCreditChallengeId === 'string' ? d.lastCreditChallengeId : undefined,
    createdAt: timestampToIso(d.createdAt),
  };
}

export function mapChallengeDoc(id: string, d: Record<string, unknown>): Challenge {
  return {
    id,
    mode: (d.mode as ChallengeMode) || 'lonewolf',
    teamLabel: String(d.teamLabel || '1v1'),
    gameId: typeof d.gameId === 'string' && d.gameId ? d.gameId : undefined,
    gameName: typeof d.gameName === 'string' && d.gameName ? d.gameName : undefined,
    creatorId: String(d.creatorId || ''),
    creatorName: String(d.creatorName || ''),
    creatorUid: String(d.creatorUid || ''),
    opponentId: typeof d.opponentId === 'string' && d.opponentId ? d.opponentId : null,
    opponentName: typeof d.opponentName === 'string' && d.opponentName ? d.opponentName : null,
    opponentUid: typeof d.opponentUid === 'string' && d.opponentUid ? d.opponentUid : null,
    creatorPartnerUids: Array.isArray(d.creatorPartnerUids) ? d.creatorPartnerUids.map(String) : [],
    opponentPartnerUids: Array.isArray(d.opponentPartnerUids) ? d.opponentPartnerUids.map(String) : [],
    entryCoins: Number(d.entryCoins || 0),
    winningCoins: Number(d.winningCoins || 0),
    rounds: Number(d.rounds || 9),
    throwableLimit: (d.throwableLimit as 'Yes' | 'No') || 'Yes',
    characterSkill: (d.characterSkill as 'Yes' | 'No') || 'No',
    headshotMode: (d.headshotMode as 'Yes' | 'No') || 'No',
    gunAttribute: (d.gunAttribute as 'Yes' | 'No') || 'No',
    csCoins: d.csCoins === '9980' ? '9980' : d.csCoins === 'Default' ? 'Default' : undefined,
    revival: d.revival === 'No' ? 'No' : d.revival === 'Yes' ? 'Yes' : undefined,
    loadout: d.loadout === 'No' ? 'No' : d.loadout === 'Yes' ? 'Yes' : undefined,
    compulsoryWeapon: typeof d.compulsoryWeapon === 'string' ? d.compulsoryWeapon : undefined,
    compulsoryArmour: typeof d.compulsoryArmour === 'string' ? d.compulsoryArmour : undefined,
    status: (d.status as ChallengeStatus) || 'open',
    roomPublished: Boolean(d.roomPublished),
    matchedAt: typeof d.matchedAt === 'string' && d.matchedAt ? d.matchedAt : null,
    roomDeadlineAt: typeof d.roomDeadlineAt === 'string' && d.roomDeadlineAt ? d.roomDeadlineAt : null,
    winnerId: typeof d.winnerId === 'string' && d.winnerId ? d.winnerId : null,
    resultProofUrl: typeof d.resultProofUrl === 'string' && d.resultProofUrl ? d.resultProofUrl : null,
    resultHistoryProofUrl:
      typeof d.resultHistoryProofUrl === 'string' && d.resultHistoryProofUrl
        ? d.resultHistoryProofUrl
        : null,
    resultReporterId:
      typeof d.resultReporterId === 'string' && d.resultReporterId ? d.resultReporterId : null,
    resultReporterOutcome:
      d.resultReporterOutcome === 'win' || d.resultReporterOutcome === 'loss'
        ? d.resultReporterOutcome
        : null,
    resultReportedAt:
      typeof d.resultReportedAt === 'string' && d.resultReportedAt ? d.resultReportedAt : null,
    resultNote: typeof d.resultNote === 'string' && d.resultNote ? d.resultNote : null,
    creatorOutcome:
      d.creatorOutcome === 'win' || d.creatorOutcome === 'loss' ? d.creatorOutcome : null,
    creatorVictoryPhoto:
      typeof d.creatorVictoryPhoto === 'string' && d.creatorVictoryPhoto ? d.creatorVictoryPhoto : null,
    creatorHistoryPhoto:
      typeof d.creatorHistoryPhoto === 'string' && d.creatorHistoryPhoto ? d.creatorHistoryPhoto : null,
    creatorReportedAt:
      typeof d.creatorReportedAt === 'string' && d.creatorReportedAt ? d.creatorReportedAt : null,
    creatorNote: typeof d.creatorNote === 'string' && d.creatorNote ? d.creatorNote : null,
    opponentOutcome:
      d.opponentOutcome === 'win' || d.opponentOutcome === 'loss' ? d.opponentOutcome : null,
    opponentVictoryPhoto:
      typeof d.opponentVictoryPhoto === 'string' && d.opponentVictoryPhoto ? d.opponentVictoryPhoto : null,
    opponentHistoryPhoto:
      typeof d.opponentHistoryPhoto === 'string' && d.opponentHistoryPhoto ? d.opponentHistoryPhoto : null,
    opponentReportedAt:
      typeof d.opponentReportedAt === 'string' && d.opponentReportedAt ? d.opponentReportedAt : null,
    opponentNote: typeof d.opponentNote === 'string' && d.opponentNote ? d.opponentNote : null,
    refundStatus:
      d.refundStatus === 'auto_expired' || d.refundStatus === 'refunded' ? d.refundStatus : 'none',
    autoRefundClaimedBy: Array.isArray(d.autoRefundClaimedBy)
      ? d.autoRefundClaimedBy.map(String)
      : [],
    payoutStatus:
      d.payoutStatus === 'auto_loser_conceded' ||
      d.payoutStatus === 'admin_settled' ||
      d.payoutStatus === 'refunded'
        ? d.payoutStatus
        : 'none',
    payoutClaimed: Boolean(d.payoutClaimed),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function mapTopupPackageDoc(id: string, d: Record<string, unknown>): TopupPackage {
  return {
    id,
    title: String(d.title || ''),
    diamonds: Number(d.diamonds || 0),
    bonusLabel: String(d.bonusLabel || ''),
    price: Number(d.price || 0),
    badge: String(d.badge || ''),
    active: Boolean(d.active),
    order: Number(d.order || 1),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function mapTopupOrderDoc(id: string, d: Record<string, unknown>): TopupOrder {
  return {
    id,
    userId: String(d.userId || ''),
    packageId: String(d.packageId || ''),
    packageTitle: String(d.packageTitle || ''),
    diamonds: Number(d.diamonds || 0),
    ffUid: String(d.ffUid || ''),
    ffName: String(d.ffName || ''),
    amount: Number(d.amount || 0),
    status: (d.status as TopupOrder['status']) || 'pending',
    uidVerified: Boolean(d.uidVerified),
    adminNote: String(d.adminNote || ''),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function mapMarketListingDoc(id: string, d: Record<string, unknown>): MarketListing {
  return {
    id,
    title: String(d.title || ''),
    ffLevel: Number(d.ffLevel || 1),
    rankTier: String(d.rankTier || 'Heroic'),
    evoGuns: String(d.evoGuns || ''),
    uidMasked: String(d.uidMasked || ''),
    price: Number(d.price || 0),
    sellerId: String(d.sellerId || ''),
    sellerName: String(d.sellerName || ''),
    buyerId: typeof d.buyerId === 'string' && d.buyerId ? d.buyerId : null,
    buyerName: typeof d.buyerName === 'string' && d.buyerName ? d.buyerName : null,
    status: (d.status as MarketListing['status']) || 'available',
    imageUrl: String(d.imageUrl || ''),
    photoCount: typeof d.photoCount === 'number' ? d.photoCount : 0,
    description: String(d.description || ''),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function mapMarketOrderDoc(id: string, d: Record<string, unknown>): MarketOrder {
  return {
    id,
    listingId: String(d.listingId || ''),
    listingTitle: String(d.listingTitle || ''),
    sellerId: String(d.sellerId || ''),
    buyerId: String(d.buyerId || ''),
    buyerName: String(d.buyerName || ''),
    buyerContact: String(d.buyerContact || ''),
    amount: Number(d.amount || 0),
    status: (d.status as MarketOrder['status']) || 'escrow',
    adminNote: String(d.adminNote || ''),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function fetchRoomSecret(tournamentId: string): Promise<{ roomId: string; roomPassword: string }> {
  try {
    const snap = await getDoc(doc(db, 'tournaments', tournamentId, 'private', 'room'));
    if (!snap.exists()) return { roomId: '', roomPassword: '' };
    const data = snap.data();
    return {
      roomId: String(data.roomId || ''),
      roomPassword: String(data.roomPassword || ''),
    };
  } catch {
    return { roomId: '', roomPassword: '' };
  }
}

export async function fetchChallengeRoomSecret(challengeId: string): Promise<{ roomId: string; roomPassword: string }> {
  try {
    const snap = await getDoc(doc(db, 'challenges', challengeId, 'private', 'room'));
    if (!snap.exists()) return { roomId: '', roomPassword: '' };
    const data = snap.data();
    return {
      roomId: String(data.roomId || ''),
      roomPassword: String(data.roomPassword || ''),
    };
  } catch {
    return { roomId: '', roomPassword: '' };
  }
}

export async function createPlayerProfile(params: {
  uid: string;
  email: string;
  name: string;
  phone: string;
  ffUid: string;
  ffName: string;
  referralCode?: string;
}): Promise<void> {
  const { uid, email, name, phone, ffUid, ffName, referralCode } = params;
  const cleanUid = ffUid.trim();
  if (!/^\d{6,16}$/.test(cleanUid)) {
    throw new Error('Free Fire UID must be 6-16 digits.');
  }
  if (!ffName.trim()) {
    throw new Error('Free Fire In-Game Name (IGN) is required.');
  }

  const ownRefCode = `${ffName.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase() || 'PLAY'}${Math.floor(100 + Math.random() * 899)}`;
  const batch = writeBatch(db);

  batch.set(doc(db, 'users', uid), {
    userId: uid,
    name: name.trim().slice(0, 80),
    email: email.trim().slice(0, 120),
    phone: phone.trim().slice(0, 20),
    ffUid: cleanUid,
    ffName: ffName.trim().slice(0, 40),
    avatarUrl: AVATAR_PRESETS[0],
    bio: 'Competitive Free Fire contender.',
    depositBalance: 0,
    winningBalance: 0,
    verified: false,
    blocked: false,
    referralCode: ownRefCode,
    referredBy: referralCode?.trim() ? referralCode.trim().toUpperCase().slice(0, 24) : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicPlayers', uid), {
    userId: uid,
    ffUid: cleanUid,
    ffName: ffName.trim().slice(0, 40),
    avatarUrl: AVATAR_PRESETS[0],
    verified: false,
    blocked: false,
    matchesPlayed: 0,
    matchesWon: 0,
    totalKills: 0,
    totalEarnings: 0,
    points: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updatePlayerProfile(
  uid: string,
  updates: {
    name: string;
    phone: string;
    ffUid: string;
    ffName: string;
    bio: string;
    avatarUrl: string;
  }
): Promise<void> {
  if (!/^\d{6,16}$/.test(updates.ffUid.trim())) {
    throw new Error('Free Fire UID must be 6-16 digits.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    name: updates.name.trim().slice(0, 80),
    phone: updates.phone.trim().slice(0, 20),
    ffUid: updates.ffUid.trim(),
    ffName: updates.ffName.trim().slice(0, 40),
    bio: updates.bio.trim().slice(0, 200),
    avatarUrl: updates.avatarUrl.slice(0, 65000),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicPlayers', uid), {
    ffUid: updates.ffUid.trim(),
    ffName: updates.ffName.trim().slice(0, 40),
    avatarUrl: updates.avatarUrl.slice(0, 65000),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function deleteOwnAccount(uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid));
  batch.delete(doc(db, 'publicPlayers', uid));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

export async function validatePromoCodeForUser(
  code: string,
  entryFee?: number
): Promise<{ promo: PromoCode; discount?: number; finalFee?: number }> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) throw new Error('Enter a promo code.');
  try {
    const q = query(collection(db, 'promoCodes'), where('code', '==', cleanCode), where('active', '==', true));
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error('Promo code is invalid or inactive.');
    }
    const d = snap.docs[0];
    const data = d.data();
    const promo: PromoCode = {
      id: d.id,
      code: String(data.code),
      discountType: data.discountType as 'flat_bonus' | 'entry_discount',
      value: Number(data.value || 0),
      maxUses: Number(data.maxUses || 1),
      usedCount: Number(data.usedCount || 0),
      active: Boolean(data.active),
      expiresAt: String(data.expiresAt || ''),
    };
    if (promo.usedCount >= promo.maxUses) {
      throw new Error('Promo code usage limit reached.');
    }
    if (promo.expiresAt < new Date().toISOString()) {
      throw new Error('Promo code has expired.');
    }
    if (typeof entryFee === 'number' && entryFee > 0) {
      const calc = calculateEntryDiscount(entryFee, promo);
      if (!calc.valid) {
        throw new Error(calc.reason || 'Promo code cannot be used for match entry.');
      }
      return { promo, discount: calc.discount, finalFee: calc.finalFee };
    }
    return { promo };
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) throw error;
    handleFirestoreError(error, OperationType.LIST, 'promoCodes');
  }
}

export async function joinTournamentInFirestore(params: {
  tournament: Tournament;
  user: User;
  existingRegistrations: Registration[];
  existingRosterCount: number;
  existingRosterSlots?: number[];
  teamName: string;
  partnerNames: string[];
  partnerUids?: string[];
  promo?: PromoCode | null;
}): Promise<{ slotNumber: number }> {
  const {
    tournament,
    user,
    existingRegistrations,
    existingRosterCount,
    existingRosterSlots = [],
    teamName,
    partnerNames,
    partnerUids = [],
    promo,
  } = params;
  const check = canJoinTournament({
    tournament,
    user,
    registrations: existingRegistrations,
    promo,
  });
  if (!check.ok) {
    throw new Error(check.error || 'Cannot join tournament.');
  }

  // Strictly assign next sequential slot (Slot 1, Slot 2, Slot 3...)
  const takenSlots = new Set<number>(existingRosterSlots);
  for (const r of existingRegistrations) {
    if (r.tournamentId === tournament.id && r.status === 'joined') {
      takenSlots.add(r.slotNumber);
    }
  }
  let slotNumber = 1;
  while (takenSlots.has(slotNumber)) slotNumber += 1;
  if (slotNumber < existingRosterCount + 1 && takenSlots.size < existingRosterCount) {
    slotNumber = existingRosterCount + 1;
  }
  if (slotNumber > tournament.maxPlayers) {
    throw new Error('Tournament lobby is full.');
  }

  const regId = `${tournament.id}_${user.id}`;
  const cleanTeamName = (teamName.trim() || user.ffName).slice(0, 50);
  const cleanPartners = partnerNames.map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 3);
  const cleanPartnerUids = partnerUids
    .map((s) => s.trim())
    .filter((s) => /^\d{6,16}$/.test(s))
    .slice(0, 3);
  const batch = writeBatch(db);

  batch.set(doc(db, 'registrations', regId), {
    tournamentId: tournament.id,
    userId: user.id,
    slotNumber,
    ffUid: user.ffUid,
    ffName: user.ffName,
    teamName: cleanTeamName,
    partnerNames: cleanPartners,
    partnerUids: cleanPartnerUids,
    paidAmount: check.finalFee,
    promoCodeUsed: promo ? promo.code : null,
    status: 'joined',
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicRosters', regId), {
    tournamentId: tournament.id,
    userId: user.id,
    slotNumber,
    ffUid: user.ffUid,
    ffName: user.ffName,
    teamName: cleanTeamName,
    partnerUids: cleanPartnerUids,
    status: 'joined',
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'tournaments', tournament.id), {
    joinedCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'publicPlayers', user.id), {
    matchesPlayed: increment(1),
    updatedAt: serverTimestamp(),
  });

  if (check.finalFee > 0) {
    const split = deductBalanceSplit(user, check.finalFee);
    batch.update(doc(db, 'users', user.id), {
      depositBalance: split.depositBalance,
      winningBalance: split.winningBalance,
      updatedAt: serverTimestamp(),
    });
    const txId = makeId('tx');
    batch.set(doc(db, 'transactions', txId), {
      userId: user.id,
      type: 'entry_fee',
      amount: check.finalFee,
      direction: 'debit',
      status: 'completed',
      referenceId: tournament.id,
      description: `Joined ${tournament.title} (Slot #${slotNumber})`,
      createdAt: serverTimestamp(),
    });
  }

  if (promo && check.finalFee < tournament.entryFee) {
    batch.update(doc(db, 'promoCodes', promo.id), {
      usedCount: increment(1),
    });
  }

  try {
    await batch.commit();
    return { slotNumber };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `registrations/${regId}`);
  }
}

export async function submitDepositRequest(params: {
  user: User;
  amount: number;
  method: string;
  utrNumber: string;
  promoCode?: string;
  proofImageUrl?: string;
  settings: AppSettings;
}): Promise<void> {
  const { user, amount, method, utrNumber, promoCode, proofImageUrl, settings } = params;
  const check = validateWalletAction(
    'deposit',
    amount,
    user.winningBalance,
    getTotalUserBalance(user),
    settings
  );
  if (!check.ok) throw new Error(check.error);
  if (!method.trim() || !utrNumber.trim()) {
    throw new Error('Payment method and UTR reference are required.');
  }
  if (proofImageUrl && proofImageUrl.length > 65000) {
    throw new Error('Payment screenshot exceeds size limit.');
  }

  let validatedPromo: string | null = null;
  if (promoCode && promoCode.trim()) {
    const res = await validatePromoCodeForUser(promoCode);
    if (res.promo.discountType !== 'flat_bonus') {
      throw new Error('Use entry_discount codes inside Join Tournament.');
    }
    validatedPromo = res.promo.code;
  }

  const depId = makeId('dep');
  const txId = makeId('tx');
  const batch = writeBatch(db);

  batch.set(doc(db, 'deposits', depId), {
    userId: user.id,
    amount,
    method: method.trim().slice(0, 40),
    utrNumber: utrNumber.trim().slice(0, 60),
    promoCode: validatedPromo,
    proofImageUrl: proofImageUrl ? proofImageUrl.slice(0, 65000) : null,
    status: 'pending',
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    userId: user.id,
    type: 'deposit',
    amount,
    direction: 'credit',
    status: 'pending',
    referenceId: utrNumber.trim().slice(0, 120),
    description: `Deposit request via ${method.trim()} (Pending verification)`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `deposits/${depId}`);
  }
}

export async function submitWithdrawalRequest(params: {
  user: User;
  amount: number;
  method: string;
  accountDetails: string;
  qrImageUrl?: string;
  settings: AppSettings;
}): Promise<void> {
  const { user, amount, method, accountDetails, qrImageUrl, settings } = params;
  const totalBal = getTotalUserBalance(user);
  const check = validateWalletAction('withdrawal', amount, user.winningBalance, totalBal, settings);
  if (!check.ok) throw new Error(check.error);
  if (!method.trim() || !accountDetails.trim()) {
    throw new Error('Mobile number and withdrawal gateway are required.');
  }
  if (qrImageUrl && qrImageUrl.length > 65000) {
    throw new Error('Uploaded QR image exceeds size limit.');
  }

  const newWinning = Math.max(0, Math.round((user.winningBalance - amount) * 100) / 100);

  const wdId = makeId('wd');
  const txId = makeId('tx');
  const batch = writeBatch(db);

  batch.set(doc(db, 'withdrawals', wdId), {
    userId: user.id,
    amount,
    method: method.trim().slice(0, 40),
    accountDetails: accountDetails.trim().slice(0, 120),
    qrImageUrl: qrImageUrl ? qrImageUrl.slice(0, 65000) : null,
    status: 'pending',
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', user.id), {
    depositBalance: user.depositBalance,
    winningBalance: newWinning,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    userId: user.id,
    type: 'withdrawal',
    amount,
    direction: 'debit',
    status: 'pending',
    referenceId: wdId,
    description: `Withdraw to QR (${method.trim()}): ${accountDetails.trim()}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `withdrawals/${wdId}`);
  }
}

export async function createChallengeInFirestore(params: {
  user: User;
  mode: ChallengeMode;
  teamLabel: string;
  gameId?: string;
  gameName?: string;
  entryCoins: number;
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
  creatorPartnerUids?: string[];
  commissionPct?: number;
  minEntry?: number;
}): Promise<void> {
  const {
    user,
    mode,
    teamLabel,
    gameId,
    gameName,
    entryCoins,
    rounds,
    throwableLimit,
    characterSkill,
    headshotMode,
    gunAttribute,
    csCoins,
    revival,
    loadout,
    compulsoryWeapon,
    compulsoryArmour,
    creatorPartnerUids = [],
    commissionPct = 10,
    minEntry = 10,
  } = params;
  if (user.blocked) throw new Error('Account is restricted from creating challenges.');
  const safeMin = Math.max(1, Number(minEntry) || 10);
  if (!Number.isFinite(entryCoins) || entryCoins < safeMin) {
    throw new Error(`Minimum challenge stake is ${safeMin} Points (Rs. ${safeMin}).`);
  }
  if (getTotalUserBalance(user) < entryCoins) {
    throw new Error('Insufficient Game Points. Please load points first.');
  }

  const winningCoins = calculateChallengeWinning(entryCoins, commissionPct);
  const split = deductBalanceSplit(user, entryCoins);
  const cleanPartnerUids = creatorPartnerUids
    .map((s) => s.trim())
    .filter((s) => /^\d{6,16}$/.test(s))
    .slice(0, 3);
  const chId = makeId('ch');
  const txId = makeId('tx');
  const batch = writeBatch(db);

  const csFields: Record<string, string> = {};
  if (mode === 'clash_squad') {
    if (csCoins === 'Default' || csCoins === '9980') csFields.csCoins = csCoins;
    if (revival === 'Yes' || revival === 'No') csFields.revival = revival;
    if (loadout === 'Yes' || loadout === 'No') csFields.loadout = loadout;
    if (compulsoryWeapon) csFields.compulsoryWeapon = compulsoryWeapon.trim().slice(0, 160);
    if (compulsoryArmour) csFields.compulsoryArmour = compulsoryArmour.trim().slice(0, 160);
  }

  batch.set(doc(db, 'challenges', chId), {
    mode,
    teamLabel: teamLabel.trim().slice(0, 20) || (mode === 'lonewolf' ? '1v1' : '4v4'),
    ...(gameId?.trim() ? { gameId: gameId.trim().slice(0, 128) } : {}),
    ...(gameName?.trim() ? { gameName: gameName.trim().slice(0, 60) } : {}),
    creatorId: user.id,
    creatorName: user.ffName.slice(0, 40),
    creatorUid: user.ffUid.slice(0, 16),
    opponentId: null,
    opponentName: null,
    opponentUid: null,
    creatorPartnerUids: cleanPartnerUids,
    opponentPartnerUids: [],
    entryCoins,
    winningCoins,
    rounds: Math.max(1, Math.min(15, Math.floor(rounds))),
    throwableLimit,
    characterSkill,
    headshotMode,
    gunAttribute,
    ...csFields,
    status: 'open',
    roomPublished: false,
    matchedAt: null,
    roomDeadlineAt: null,
    roomDeadlineTs: null,
    winnerId: null,
    resultProofUrl: null,
    resultHistoryProofUrl: null,
    resultReporterId: null,
    resultReporterOutcome: null,
    resultReportedAt: null,
    resultNote: '',
    creatorOutcome: null,
    creatorVictoryPhoto: null,
    creatorHistoryPhoto: null,
    creatorReportedAt: null,
    creatorNote: '',
    opponentOutcome: null,
    opponentVictoryPhoto: null,
    opponentHistoryPhoto: null,
    opponentReportedAt: null,
    opponentNote: '',
    refundStatus: 'none',
    autoRefundClaimedBy: [],
    payoutStatus: 'none',
    payoutClaimed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', user.id), {
    depositBalance: split.depositBalance,
    winningBalance: split.winningBalance,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    userId: user.id,
    type: 'entry_fee',
    amount: entryCoins,
    direction: 'debit',
    status: 'completed',
    referenceId: chId,
    description: `Created ${teamLabel} ${mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad'} Challenge (${entryCoins} Coins)`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `challenges/${chId}`);
  }
}

export async function acceptChallengeInFirestore(params: {
  challenge: Challenge;
  user: User;
  opponentPartnerUids?: string[];
  roomTimeoutMins?: number;
}): Promise<void> {
  const { challenge, user, opponentPartnerUids = [], roomTimeoutMins = 5 } = params;
  const authUid = auth.currentUser?.uid;
  if (!authUid) {
    throw new Error('Please sign in with Google before accepting a challenge.');
  }
  if (authUid !== user.id) {
    throw new Error('Account mismatch detected. Please refresh and sign in again.');
  }

  const cleanPartnerUids = opponentPartnerUids
    .map((s) => s.trim())
    .filter((s) => /^\d{6,16}$/.test(s))
    .slice(0, 3);
  const nowMs = Date.now();
  const safeMins = Math.max(1, Math.min(60, Math.round(Number(roomTimeoutMins) || 5)));
  const deadlineMs = nowMs + safeMins * 60 * 1000;
  const challengeRef = doc(db, 'challenges', challenge.id);
  const userRef = doc(db, 'users', authUid);
  const txRef = doc(db, 'transactions', makeId('tx'));

  try {
    await runTransaction(db, async (tx) => {
      const [chSnap, userSnap] = await Promise.all([tx.get(challengeRef), tx.get(userRef)]);

      if (!chSnap.exists()) {
        throw new Error('CHALLENGE_NOT_FOUND: This challenge is no longer available. List refreshed.');
      }
      if (!userSnap.exists()) {
        throw new Error('PROFILE_MISSING: Player profile not found. Please save your Free Fire UID first.');
      }

      const chData = chSnap.data() as Record<string, unknown>;
      const userData = userSnap.data() as Record<string, unknown>;

      if (userData.blocked === true) {
        throw new Error('Your account is currently suspended.');
      }

      const liveStatus = String(chData.status || 'open');
      const liveOpponentId =
        typeof chData.opponentId === 'string' && chData.opponentId ? chData.opponentId : null;
      if (liveStatus !== 'open' || liveOpponentId) {
        throw new Error('CHALLENGE_CLOSED: This challenge has already been accepted or closed.');
      }

      const liveCreatorId = String(chData.creatorId || '');
      if (liveCreatorId === authUid) {
        throw new Error('You cannot accept your own challenge.');
      }

      const liveEntryCoins = Math.max(0, Number(chData.entryCoins || 0));
      if (!Number.isFinite(liveEntryCoins) || liveEntryCoins <= 0) {
        throw new Error('Invalid challenge entry amount.');
      }

      const liveDeposit = Math.max(0, Number(userData.depositBalance || 0));
      const liveWinning = Math.max(0, Number(userData.winningBalance || 0));
      const liveTotal = liveDeposit + liveWinning;
      if (liveTotal < liveEntryCoins) {
        throw new Error(
          `Insufficient wallet balance. Need ${liveEntryCoins}, available ${Math.floor(liveTotal)}.`
        );
      }

      const liveFfUid = String(userData.ffUid || user.ffUid || '').trim();
      if (!/^\d{6,16}$/.test(liveFfUid)) {
        throw new Error('Please save a valid 6–16 digit Free Fire UID in your profile first.');
      }
      const liveFfName = String(userData.ffName || user.ffName || userData.name || 'Player')
        .trim()
        .slice(0, 40) || 'Player';
      const liveCreatorName = String(chData.creatorName || challenge.creatorName || 'Player').slice(
        0,
        60
      );

      const split = deductBalanceSplit(
        { depositBalance: liveDeposit, winningBalance: liveWinning },
        liveEntryCoins
      );
      // Clamp strictly <= live balances to prevent floating-point rule rejections
      const nextDeposit = Math.max(0, Math.min(liveDeposit, split.depositBalance));
      const nextWinning = Math.max(0, Math.min(liveWinning, split.winningBalance));

      tx.update(challengeRef, {
        status: 'matched',
        opponentId: authUid,
        opponentName: liveFfName,
        opponentUid: liveFfUid.slice(0, 16),
        opponentPartnerUids: cleanPartnerUids,
        matchedAt: new Date(nowMs).toISOString(),
        roomDeadlineAt: new Date(deadlineMs).toISOString(),
        roomDeadlineTs: Timestamp.fromMillis(deadlineMs),
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        depositBalance: nextDeposit,
        winningBalance: nextWinning,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        userId: authUid,
        type: 'entry_fee',
        amount: liveEntryCoins,
        direction: 'debit',
        status: 'completed',
        referenceId: challenge.id,
        description: `Accepted challenge vs ${liveCreatorName} (${liveEntryCoins} Coins)`.slice(
          0,
          200
        ),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('CHALLENGE_') ||
        error.message.startsWith('PROFILE_') ||
        error.message.startsWith('Insufficient wallet balance') ||
        error.message.startsWith('You cannot accept') ||
        error.message.startsWith('Your account is currently') ||
        error.message.startsWith('Please save a valid') ||
        error.message.startsWith('Invalid challenge'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

export async function creatorPublishChallengeRoom(params: {
  challenge: Challenge;
  roomId: string;
  roomPassword: string;
}): Promise<void> {
  const { challenge, roomId, roomPassword } = params;
  const cleanId = roomId.trim();
  const cleanPass = roomPassword.trim();
  if (!cleanId) throw new Error('Enter a valid Custom Room ID.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'challenges', challenge.id, 'private', 'room'), {
    challengeId: challenge.id,
    roomId: cleanId.slice(0, 30),
    roomPassword: cleanPass.slice(0, 30),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'challenges', challenge.id), {
    roomPublished: true,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `challenges/${challenge.id}/private/room`);
  }
}

export async function triggerChallengeRoomTimeoutCancel(challengeId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'challenges', challengeId), {
      status: 'cancelled',
      refundStatus: 'auto_expired',
      payoutStatus: 'refunded',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challengeId}`);
  }
}

export async function claimChallengeAutoRefund(params: {
  challenge: Challenge;
  user: User;
}): Promise<void> {
  const { challenge, user } = params;
  if (challenge.status !== 'cancelled' || challenge.refundStatus !== 'auto_expired') {
    return;
  }
  const already = challenge.autoRefundClaimedBy || [];
  if (already.includes(user.id)) return;

  const batch = writeBatch(db);
  batch.update(doc(db, 'challenges', challenge.id), {
    autoRefundClaimedBy: [...already, user.id],
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', user.id), {
    depositBalance: Math.round((user.depositBalance + challenge.entryCoins) * 100) / 100,
    lastCreditChallengeId: challenge.id,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', makeId('tx')), {
    userId: user.id,
    type: 'refund',
    amount: challenge.entryCoins,
    direction: 'credit',
    status: 'completed',
    referenceId: challenge.id,
    description: `Auto-refund: Room ID not shared within deadline (${challenge.teamLabel})`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

export async function claimChallengeConcededWin(params: {
  challenge: Challenge;
  user: User;
}): Promise<void> {
  const { challenge, user } = params;
  if (
    challenge.status !== 'completed' ||
    challenge.payoutStatus !== 'auto_loser_conceded' ||
    challenge.winnerId !== user.id ||
    challenge.payoutClaimed
  ) {
    return;
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'challenges', challenge.id), {
    payoutClaimed: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', user.id), {
    winningBalance: Math.round((user.winningBalance + challenge.winningCoins) * 100) / 100,
    lastCreditChallengeId: challenge.id,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', makeId('tx')), {
    userId: user.id,
    type: 'prize_won',
    amount: challenge.winningCoins,
    direction: 'credit',
    status: 'completed',
    referenceId: challenge.id,
    description: `Challenge Won (opponent conceded Lose) — ${challenge.teamLabel}`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

export async function cancelOpenChallengeInFirestore(challenge: Challenge): Promise<void> {
  if (challenge.status !== 'open') {
    throw new Error('Only open unaccepted challenges can be cancelled.');
  }
  try {
    await updateDoc(doc(db, 'challenges', challenge.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

export async function submitChallengeResultProof(challengeId: string, proofDataUrl: string): Promise<void> {
  if (!proofDataUrl || proofDataUrl.length > 65000) {
    throw new Error('Please upload a valid scoreboard image under size limits.');
  }
  try {
    await updateDoc(doc(db, 'challenges', challengeId), {
      resultProofUrl: proofDataUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challengeId}`);
  }
}

export async function submitChallengeWinLoseReport(params: {
  challenge: Challenge;
  reporterId: string;
  outcome: 'win' | 'loss';
  victoryProofUrl?: string | null;
  historyProofUrl?: string | null;
  note?: string;
}): Promise<void> {
  const { challenge, reporterId, outcome, victoryProofUrl, historyProofUrl, note } = params;
  const isCreator = reporterId === challenge.creatorId;
  const isOpponent = Boolean(challenge.opponentId && reporterId === challenge.opponentId);
  if (!isCreator && !isOpponent) {
    throw new Error('Only match participants can submit a result.');
  }
  const hasVictory = Boolean(victoryProofUrl && victoryProofUrl.startsWith('data:image/'));
  const hasHistory = Boolean(historyProofUrl && historyProofUrl.startsWith('data:image/'));
  if (outcome === 'win') {
    if (!hasVictory && !hasHistory) {
      throw new Error('Upload at least 1 photo (Victory photo OR Match History photo) for a Win report.');
    }
    if ((victoryProofUrl && victoryProofUrl.length > 65000) || (historyProofUrl && historyProofUrl.length > 65000)) {
      throw new Error('Each screenshot must be under 65 KB after compression.');
    }
  }
  const nowIso = new Date().toISOString();
  const cleanNote = (note || '').trim().slice(0, 200);
  const payload: Record<string, unknown> = {
    resultReporterId: reporterId,
    resultReporterOutcome: outcome,
    resultReportedAt: nowIso,
    resultNote: cleanNote,
    updatedAt: serverTimestamp(),
  };

  if (outcome === 'win') {
    payload.resultProofUrl = victoryProofUrl || null;
    payload.resultHistoryProofUrl = historyProofUrl || null;
    if (isCreator) {
      payload.creatorOutcome = 'win';
      payload.creatorVictoryPhoto = victoryProofUrl || null;
      payload.creatorHistoryPhoto = historyProofUrl || null;
      payload.creatorReportedAt = nowIso;
      payload.creatorNote = cleanNote;
    } else {
      payload.opponentOutcome = 'win';
      payload.opponentVictoryPhoto = victoryProofUrl || null;
      payload.opponentHistoryPhoto = historyProofUrl || null;
      payload.opponentReportedAt = nowIso;
      payload.opponentNote = cleanNote;
    }
  } else {
    // Losing player concedes -> NO photo required, opponent immediately wins!
    const otherId = isCreator ? challenge.opponentId : challenge.creatorId;
    if (!otherId) throw new Error('Opponent not found for this challenge.');
    payload.status = 'completed';
    payload.winnerId = otherId;
    payload.payoutStatus = 'auto_loser_conceded';
    payload.payoutClaimed = false;
    if (isCreator) {
      payload.creatorOutcome = 'loss';
      payload.creatorReportedAt = nowIso;
      payload.creatorNote = cleanNote;
    } else {
      payload.opponentOutcome = 'loss';
      payload.opponentReportedAt = nowIso;
      payload.opponentNote = cleanNote;
    }
  }

  try {
    await updateDoc(doc(db, 'challenges', challenge.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

function makeRoomShareCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createRoomShareCode(params: {
  matchType: 'tournament' | 'challenge';
  matchId: string;
  matchTitle: string;
  ownerId: string;
  roomId: string;
  roomPassword: string;
}): Promise<string> {
  const shareCode = makeRoomShareCode();
  try {
    await setDoc(doc(db, 'roomShares', shareCode), {
      shareCode,
      matchType: params.matchType,
      matchId: params.matchId,
      matchTitle: params.matchTitle.trim().slice(0, 100),
      ownerId: params.ownerId,
      roomId: params.roomId.trim().slice(0, 30),
      roomPassword: params.roomPassword.trim().slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return shareCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `roomShares/${shareCode}`);
  }
}

export async function fetchRoomShareByCode(rawCode: string): Promise<{
  shareCode: string;
  matchType: 'tournament' | 'challenge';
  matchId: string;
  matchTitle: string;
  roomId: string;
  roomPassword: string;
} | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 8) {
    throw new Error('Enter the 8-character Teammate Room Code.');
  }
  try {
    const snap = await getDoc(doc(db, 'roomShares', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      shareCode: String(d.shareCode || code),
      matchType: d.matchType === 'challenge' ? 'challenge' : 'tournament',
      matchId: String(d.matchId || ''),
      matchTitle: String(d.matchTitle || 'Shared Match Room'),
      roomId: String(d.roomId || ''),
      roomPassword: String(d.roomPassword || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `roomShares/${code}`);
  }
}

export async function markNotificationsRead(uid: string, notifIds: string[]): Promise<void> {
  if (notifIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of notifIds) {
    batch.update(doc(db, 'notifications', id), {
      readBy: arrayUnion(uid),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function createSupportTicket(params: {
  user: User;
  category: string;
  subject: string;
  message: string;
}): Promise<void> {
  const { user, category, subject, message } = params;
  const tktId = makeId('tkt');
  try {
    await setDoc(doc(db, 'tickets', tktId), {
      userId: user.id,
      category: category.trim().slice(0, 50),
      subject: subject.trim().slice(0, 120),
      status: 'open',
      replies: [
        {
          id: makeId('rep'),
          senderRole: 'user',
          senderName: user.name,
          message: message.trim().slice(0, 1500),
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tickets/${tktId}`);
  }
}

export async function replyToTicket(
  ticket: SupportTicket,
  senderRole: 'user' | 'admin',
  senderName: string,
  message: string,
  nextStatus?: 'open' | 'in_progress' | 'resolved'
): Promise<void> {
  const newReply = {
    id: makeId('rep'),
    senderRole,
    senderName,
    message: message.trim().slice(0, 1500),
    createdAt: new Date().toISOString(),
  };
  const payload: Record<string, unknown> = {
    replies: [...ticket.replies, newReply],
    updatedAt: serverTimestamp(),
  };
  if (senderRole === 'admin' && nextStatus) {
    payload.status = nextStatus;
  }
  try {
    await updateDoc(doc(db, 'tickets', ticket.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticket.id}`);
  }
}

// ==========================================
// EXCLUSIVE ADMIN OPERATIONS (rc0470638@gmail.com ONLY)
// ==========================================

function assertAdminSession() {
  const current = auth.currentUser;
  if (!current || !isAuthorizedAdmin(current.email, current.emailVerified)) {
    throw new Error('Access denied: Admin privileges are restricted exclusively to rc0470638@gmail.com.');
  }
  return current;
}

export async function adminLogActivity(action: string, details: string): Promise<void> {
  const admin = assertAdminSession();
  const logId = makeId('log');
  await setDoc(doc(db, 'activityLogs', logId), {
    actor: admin.email || 'Admin',
    role: 'admin',
    action: action.slice(0, 80),
    details: details.slice(0, 400),
    createdAt: serverTimestamp(),
  });
}

export async function adminSeedDatabase(): Promise<void> {
  assertAdminSession();
  const batch = writeBatch(db);

  batch.set(doc(db, 'settings', 'global'), {
    ...DEFAULT_SETTINGS,
    updatedAt: serverTimestamp(),
  });

  for (const b of DEFAULT_BANNERS) {
    batch.set(doc(db, 'banners', b.id), {
      title: b.title,
      subtitle: b.subtitle,
      imageUrl: b.imageUrl,
      ctaLabel: b.ctaLabel,
      targetTab: b.targetTab,
      active: b.active,
      order: b.order,
      createdAt: serverTimestamp(),
    });
  }

  for (const t of DEFAULT_TOURNAMENTS) {
    batch.set(doc(db, 'tournaments', t.id), {
      title: t.title,
      status: t.status,
      feeType: t.feeType,
      teamMode: t.teamMode,
      gameMode: t.gameMode,
      entryFee: t.entryFee,
      prizePool: t.prizePool,
      perKillReward: t.perKillReward,
      maxPlayers: t.maxPlayers,
      joinedCount: t.joinedCount || 0,
      mapName: t.mapName,
      scheduledAt: t.scheduledAt,
      roomPublished: t.roomPublished,
      rulesSummary: t.rulesSummary,
      bannerUrl: t.bannerUrl,
      resultsPublished: t.resultsPublished,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (t.roomPublished) {
      batch.set(doc(db, 'tournaments', t.id, 'private', 'room'), {
        tournamentId: t.id,
        roomId: t.id === 't_cs_showdown_live' ? '88420194' : '77102938',
        roomPassword: t.id === 't_cs_showdown_live' ? 'CS2026' : 'MASTER41',
        updatedAt: serverTimestamp(),
      });
    }
  }

  for (const p of DEFAULT_PROMOS) {
    batch.set(doc(db, 'promoCodes', p.id), {
      code: p.code,
      discountType: p.discountType,
      value: p.value,
      maxUses: p.maxUses,
      usedCount: p.usedCount,
      active: p.active,
      expiresAt: p.expiresAt,
      createdAt: serverTimestamp(),
    });
  }

  for (const r of DEFAULT_RESULTS) {
    batch.set(doc(db, 'results', r.id), {
      tournamentId: r.tournamentId,
      userId: r.userId,
      ffUid: r.ffUid,
      ffName: r.ffName,
      rank: r.rank,
      kills: r.kills,
      killPoints: r.killPoints,
      prizeWon: r.prizeWon,
      payoutCredited: r.payoutCredited,
      createdAt: serverTimestamp(),
    });
  }

  for (const ch of DEFAULT_CHALLENGES) {
    batch.set(doc(db, 'challenges', ch.id), {
      mode: ch.mode,
      teamLabel: ch.teamLabel,
      creatorId: ch.creatorId,
      creatorName: ch.creatorName,
      creatorUid: ch.creatorUid,
      opponentId: ch.opponentId || null,
      opponentName: ch.opponentName || null,
      opponentUid: ch.opponentUid || null,
      entryCoins: ch.entryCoins,
      winningCoins: ch.winningCoins,
      rounds: ch.rounds,
      throwableLimit: ch.throwableLimit,
      characterSkill: ch.characterSkill,
      headshotMode: ch.headshotMode,
      gunAttribute: ch.gunAttribute,
      status: ch.status,
      roomPublished: ch.roomPublished,
      winnerId: ch.winnerId || null,
      resultProofUrl: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const pkg of DEFAULT_TOPUP_PACKAGES) {
    batch.set(doc(db, 'topupPackages', pkg.id), {
      title: pkg.title,
      diamonds: pkg.diamonds,
      bonusLabel: pkg.bonusLabel,
      price: pkg.price,
      badge: pkg.badge,
      active: pkg.active,
      order: pkg.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const ml of DEFAULT_MARKET_LISTINGS) {
    batch.set(doc(db, 'marketListings', ml.id), {
      title: ml.title,
      ffLevel: ml.ffLevel,
      rankTier: ml.rankTier,
      evoGuns: ml.evoGuns,
      uidMasked: ml.uidMasked,
      price: ml.price,
      sellerId: ml.sellerId,
      sellerName: ml.sellerName,
      buyerId: null,
      buyerName: null,
      status: ml.status,
      imageUrl: ml.imageUrl,
      description: ml.description,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'notifications', 'notif_welcome_seed'), {
    userId: 'all',
    title: 'Tornado Np Season Live',
    message: 'Browse Free Fire Solo/Duo/Squad tournaments, Lone Wolf & CS challenges, Diamond Top Up & ID Shop.',
    category: 'system',
    readBy: [],
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await adminLogActivity('DB_SEEDED', 'Seeded tournaments, challenges, banners, promos, results, and settings.');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admin/seed');
  }
}

export async function adminCreateOrUpdateTournament(
  existingId: string | null,
  data: {
    title: string;
    feeType: 'free' | 'paid';
    teamMode: TeamMode;
    gameMode: GameMode;
    entryFee: number;
    prizePool: number;
    perKillReward: number;
    maxPlayers: number;
    mapName: string;
    scheduledAt: string;
    rulesSummary: string;
    bannerUrl?: string;
    gameId?: string;
    gameName?: string;
  }
): Promise<void> {
  assertAdminSession();
  const cleanEntry = data.feeType === 'free' ? 0 : Math.max(0, data.entryFee);
  const bannerUrl = (data.bannerUrl || '').trim().slice(0, 65000);
  const cleanGameId = (data.gameId || '').trim().slice(0, 128);
  const cleanGameName = (data.gameName || '').trim().slice(0, 60);

  try {
    if (existingId) {
      await updateDoc(doc(db, 'tournaments', existingId), {
        title: data.title.trim().slice(0, 100),
        feeType: cleanEntry === 0 ? 'free' : 'paid',
        teamMode: data.teamMode,
        gameMode: data.gameMode,
        entryFee: cleanEntry,
        prizePool: Math.max(0, data.prizePool),
        perKillReward: Math.max(0, data.perKillReward),
        maxPlayers: Math.max(2, Math.min(100, Math.floor(data.maxPlayers))),
        mapName: data.mapName.trim().slice(0, 40),
        scheduledAt: data.scheduledAt,
        rulesSummary: data.rulesSummary.trim().slice(0, 500),
        bannerUrl,
        ...(cleanGameId ? { gameId: cleanGameId } : { gameId: '' }),
        ...(cleanGameName ? { gameName: cleanGameName } : { gameName: '' }),
        updatedAt: serverTimestamp(),
      });
      await adminLogActivity('TOURNAMENT_UPDATED', data.title);
    } else {
      const id = makeId('t');
      await setDoc(doc(db, 'tournaments', id), {
        title: data.title.trim().slice(0, 100),
        status: 'upcoming',
        feeType: cleanEntry === 0 ? 'free' : 'paid',
        teamMode: data.teamMode,
        gameMode: data.gameMode,
        entryFee: cleanEntry,
        prizePool: Math.max(0, data.prizePool),
        perKillReward: Math.max(0, data.perKillReward),
        maxPlayers: Math.max(2, Math.min(100, Math.floor(data.maxPlayers))),
        joinedCount: 0,
        mapName: data.mapName.trim().slice(0, 40),
        scheduledAt: data.scheduledAt,
        roomPublished: false,
        rulesSummary: data.rulesSummary.trim().slice(0, 500),
        bannerUrl,
        ...(cleanGameId ? { gameId: cleanGameId } : {}),
        ...(cleanGameName ? { gameName: cleanGameName } : {}),
        resultsPublished: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await adminLogActivity('TOURNAMENT_CREATED', data.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'tournaments');
  }
}

export async function adminDeleteTournament(
  tournament: Tournament,
  registrations: Registration[],
  users: User[]
): Promise<void> {
  assertAdminSession();
  const batch = writeBatch(db);
  for (const reg of registrations) {
    if (reg.tournamentId === tournament.id && reg.status === 'joined' && reg.paidAmount > 0) {
      const u = users.find((usr) => usr.id === reg.userId);
      if (u) {
        batch.update(doc(db, 'users', u.id), {
          depositBalance: Math.round((u.depositBalance + reg.paidAmount) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'transactions', makeId('tx')), {
          userId: u.id,
          type: 'refund',
          amount: reg.paidAmount,
          direction: 'credit',
          status: 'refunded',
          referenceId: tournament.id,
          description: `Refund for deleted tournament: ${tournament.title}`,
          createdAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'registrations', reg.id), { status: 'refunded' });
    }
  }
  batch.delete(doc(db, 'tournaments', tournament.id));
  try {
    await batch.commit();
    await adminLogActivity('TOURNAMENT_DELETED', tournament.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tournaments/${tournament.id}`);
  }
}

export async function adminUpdateRoomCredentials(params: {
  tournament: Tournament;
  roomId: string;
  roomPassword: string;
  roomPublished: boolean;
  joinedUserIds: string[];
}): Promise<void> {
  assertAdminSession();
  const { tournament, roomId, roomPassword, roomPublished, joinedUserIds } = params;
  const batch = writeBatch(db);
  batch.set(doc(db, 'tournaments', tournament.id, 'private', 'room'), {
    tournamentId: tournament.id,
    roomId: roomId.trim().slice(0, 30),
    roomPassword: roomPassword.trim().slice(0, 30),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'tournaments', tournament.id), {
    roomPublished,
    updatedAt: serverTimestamp(),
  });
  if (roomPublished && roomId.trim()) {
    const passText = roomPassword.trim() ? ` | Pass: ${roomPassword.trim()}` : '';
    for (const uid of joinedUserIds) {
      batch.set(doc(db, 'notifications', makeId('notif')), {
        userId: uid,
        title: `Room Live: ${tournament.title}`,
        message: `ID: ${roomId.trim()}${passText} — Open Tornado Np to join now!`,
        category: 'match',
        readBy: [],
        createdAt: serverTimestamp(),
      });
    }
  }
  try {
    await batch.commit();
    await adminLogActivity('ROOM_UPDATED', `${tournament.title} (Published: ${roomPublished})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tournaments/${tournament.id}/private/room`);
  }
}

export async function adminUpdateTournamentState(
  tournament: Tournament,
  status: TournamentStatus,
  registrations: Registration[],
  users: User[]
): Promise<void> {
  assertAdminSession();
  const batch = writeBatch(db);
  batch.update(doc(db, 'tournaments', tournament.id), {
    status,
    updatedAt: serverTimestamp(),
  });
  if (status === 'cancelled') {
    for (const reg of registrations) {
      if (reg.tournamentId === tournament.id && reg.status === 'joined' && reg.paidAmount > 0) {
        const u = users.find((usr) => usr.id === reg.userId);
        if (u) {
          batch.update(doc(db, 'users', u.id), {
            depositBalance: Math.round((u.depositBalance + reg.paidAmount) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'transactions', makeId('tx')), {
            userId: u.id,
            type: 'refund',
            amount: reg.paidAmount,
            direction: 'credit',
            status: 'refunded',
            referenceId: tournament.id,
            description: `Auto-refund: ${tournament.title} cancelled`,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'registrations', reg.id), { status: 'refunded' });
      }
    }
  }
  try {
    await batch.commit();
    await adminLogActivity('TOURNAMENT_STATE', `${tournament.title} -> ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournament.id}`);
  }
}

export async function adminPublishResults(params: {
  tournament: Tournament;
  entries: Array<{ userId: string; rank: number; kills: number; customPrize?: number }>;
  users: User[];
  creditPrizes: boolean;
  existingResults: MatchResult[];
  currency: string;
}): Promise<void> {
  assertAdminSession();
  const { tournament, entries, users, creditPrizes, existingResults, currency } = params;
  const batch = writeBatch(db);

  for (const old of existingResults.filter((r) => r.tournamentId === tournament.id)) {
    batch.delete(doc(db, 'results', old.id));
  }

  for (const item of entries) {
    const user = users.find((u) => u.id === item.userId);
    if (!user) continue;
    const rank = Math.max(1, Math.floor(item.rank));
    const kills = Math.max(0, Math.floor(item.kills));
    const calc = calculateMatchPayout(rank, kills, tournament);
    const prizeWon =
      typeof item.customPrize === 'number' && item.customPrize >= 0
        ? item.customPrize
        : calc.totalPrize;

    const resId = makeId('res');
    batch.set(doc(db, 'results', resId), {
      tournamentId: tournament.id,
      userId: user.id,
      ffUid: user.ffUid,
      ffName: user.ffName,
      rank,
      kills,
      killPoints: calc.killPoints,
      prizeWon,
      payoutCredited: creditPrizes,
      createdAt: serverTimestamp(),
    });

    if (creditPrizes) {
      batch.update(doc(db, 'users', user.id), {
        winningBalance: Math.round((user.winningBalance + prizeWon) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'publicPlayers', user.id), {
        totalKills: increment(kills),
        matchesWon: increment(rank === 1 ? 1 : 0),
        totalEarnings: increment(prizeWon),
        points: increment(calc.killPoints),
        updatedAt: serverTimestamp(),
      });
      if (prizeWon > 0) {
        batch.set(doc(db, 'transactions', makeId('tx')), {
          userId: user.id,
          type: 'prize_won',
          amount: prizeWon,
          direction: 'credit',
          status: 'completed',
          referenceId: tournament.id,
          description: `Rank #${rank} (${kills} Kills) in ${tournament.title}`,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, 'notifications', makeId('notif')), {
          userId: user.id,
          title: `Match Results: ${tournament.title}`,
          message: `Placed #${rank} with ${kills} kills. ${currency}${prizeWon} credited to Winning Balance.`,
          category: 'wallet',
          readBy: [],
          createdAt: serverTimestamp(),
        });
      }
    }
  }

  batch.update(doc(db, 'tournaments', tournament.id), {
    status: 'completed',
    resultsPublished: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await adminLogActivity('RESULTS_PUBLISHED', `${tournament.title} (${entries.length} placements)`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'results');
  }
}

export async function adminUpdateUser(params: {
  user: User;
  blocked?: boolean;
  verified?: boolean;
  walletAdjustment?: number;
  adjustmentReason?: string;
  warningMessage?: string;
}): Promise<void> {
  assertAdminSession();
  const { user, blocked, verified, walletAdjustment, adjustmentReason, warningMessage } = params;
  const batch = writeBatch(db);
  const userUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const pubUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (typeof blocked === 'boolean') {
    userUpdates.blocked = blocked;
    pubUpdates.blocked = blocked;
  }
  if (typeof verified === 'boolean') {
    userUpdates.verified = verified;
    pubUpdates.verified = verified;
  }
  if (warningMessage && warningMessage.trim()) {
    const cleanWarning = warningMessage.trim().slice(0, 200);
    userUpdates.warningCount = (user.warningCount || 0) + 1;
    userUpdates.lastWarning = cleanWarning;
    batch.set(doc(db, 'notifications', makeId('notif')), {
      userId: user.id,
      title: 'Account Warning from Admin',
      message: cleanWarning,
      category: 'system',
      readBy: [],
      createdAt: serverTimestamp(),
    });
  }
  if (typeof walletAdjustment === 'number' && walletAdjustment !== 0) {
    if (walletAdjustment > 0) {
      userUpdates.depositBalance = Math.round((user.depositBalance + walletAdjustment) * 100) / 100;
    } else {
      const split = deductBalanceSplit(user, Math.abs(walletAdjustment));
      userUpdates.depositBalance = split.depositBalance;
      userUpdates.winningBalance = split.winningBalance;
    }
    batch.set(doc(db, 'transactions', makeId('tx')), {
      userId: user.id,
      type: 'admin_adjustment',
      amount: Math.abs(walletAdjustment),
      direction: walletAdjustment > 0 ? 'credit' : 'debit',
      status: 'completed',
      referenceId: 'ADMIN',
      description: (adjustmentReason || 'Manual Admin Wallet Adjustment').slice(0, 200),
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', user.id), userUpdates);
  batch.update(doc(db, 'publicPlayers', user.id), pubUpdates);

  try {
    await batch.commit();
    await adminLogActivity(
      warningMessage && warningMessage.trim() ? 'USER_WARNED' : 'USER_UPDATED',
      warningMessage && warningMessage.trim()
        ? `Warned ${user.ffName}: ${warningMessage.trim().slice(0, 100)}`
        : `Updated ${user.ffName}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.id}`);
  }
}

export async function adminReviewDeposit(params: {
  deposit: DepositRequest;
  user: User | undefined;
  status: 'approved' | 'rejected';
  adminNote: string;
  currency: string;
}): Promise<void> {
  assertAdminSession();
  const { deposit, user, status, adminNote, currency } = params;
  const batch = writeBatch(db);

  batch.update(doc(db, 'deposits', deposit.id), {
    status,
    adminNote: adminNote.trim().slice(0, 200),
    updatedAt: serverTimestamp(),
  });

  if (user) {
    if (status === 'approved') {
      batch.update(doc(db, 'users', user.id), {
        depositBalance: Math.round((user.depositBalance + deposit.amount) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', makeId('tx')), {
        userId: user.id,
        type: 'deposit',
        amount: deposit.amount,
        direction: 'credit',
        status: 'approved',
        referenceId: deposit.utrNumber,
        description: `Deposit approved (${deposit.utrNumber})`,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'notifications', makeId('notif')), {
      userId: user.id,
      title: `Deposit ${status === 'approved' ? 'Approved' : 'Rejected'}`,
      message:
        status === 'approved'
          ? `${currency}${deposit.amount} (${deposit.utrNumber}) added to your wallet.`
          : `Deposit ${deposit.utrNumber} was rejected. ${adminNote}`,
      category: 'wallet',
      readBy: [],
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await adminLogActivity(`DEPOSIT_${status.toUpperCase()}`, `${currency}${deposit.amount} (${deposit.utrNumber})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${deposit.id}`);
  }
}

export async function adminReviewWithdrawal(params: {
  withdrawal: WithdrawalRequest;
  user: User | undefined;
  status: 'approved' | 'rejected';
  adminNote: string;
  currency: string;
}): Promise<void> {
  assertAdminSession();
  const { withdrawal, user, status, adminNote, currency } = params;
  const batch = writeBatch(db);

  batch.update(doc(db, 'withdrawals', withdrawal.id), {
    status,
    adminNote: adminNote.trim().slice(0, 200),
    updatedAt: serverTimestamp(),
  });

  if (user) {
    if (status === 'rejected') {
      batch.update(doc(db, 'users', user.id), {
        winningBalance: Math.round((user.winningBalance + withdrawal.amount) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', makeId('tx')), {
        userId: user.id,
        type: 'refund',
        amount: withdrawal.amount,
        direction: 'credit',
        status: 'refunded',
        referenceId: withdrawal.id,
        description: `Withdrawal rejected & refunded`,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'notifications', makeId('notif')), {
      userId: user.id,
      title: `Withdrawal ${status === 'approved' ? 'Approved' : 'Rejected'}`,
      message:
        status === 'approved'
          ? `${currency}${withdrawal.amount} sent to ${withdrawal.accountDetails}.`
          : `${currency}${withdrawal.amount} withdrawal rejected and refunded.`,
      category: 'wallet',
      readBy: [],
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await adminLogActivity(`WITHDRAWAL_${status.toUpperCase()}`, `${currency}${withdrawal.amount}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawal.id}`);
  }
}

export async function adminIssueRefund(
  reg: Registration,
  user: User,
  reason: string
): Promise<void> {
  assertAdminSession();
  const batch = writeBatch(db);
  batch.update(doc(db, 'registrations', reg.id), { status: 'refunded' });
  batch.update(doc(db, 'publicRosters', reg.id), { status: 'refunded' });
  if (reg.paidAmount > 0) {
    batch.update(doc(db, 'users', user.id), {
      depositBalance: Math.round((user.depositBalance + reg.paidAmount) * 100) / 100,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'transactions', makeId('tx')), {
      userId: user.id,
      type: 'refund',
      amount: reg.paidAmount,
      direction: 'credit',
      status: 'refunded',
      referenceId: reg.tournamentId,
      description: `Refund: ${reason.trim() || 'Admin entry refund'}`.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    await adminLogActivity('REFUND_ISSUED', `Refunded ${reg.ffName}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${reg.id}`);
  }
}

export async function adminDisqualifyPlayer(
  reg: Registration,
  user: User | null | undefined,
  tournamentTitle: string,
  reason: string
): Promise<void> {
  assertAdminSession();
  const cleanReason = (reason.trim() || 'Rule violation').slice(0, 140);
  const warningMsg = `DQ (${tournamentTitle.slice(0, 40)}): ${cleanReason}`.slice(0, 200);
  const batch = writeBatch(db);
  batch.update(doc(db, 'registrations', reg.id), { status: 'disqualified' });
  batch.update(doc(db, 'publicRosters', reg.id), { status: 'disqualified' });
  if (user && user.id) {
    batch.update(doc(db, 'users', user.id), {
      warningCount: (user.warningCount || 0) + 1,
      lastWarning: warningMsg,
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'notifications', makeId('ntf')), {
    userId: reg.userId,
    title: `Disqualified from ${tournamentTitle.slice(0, 50)}`.slice(0, 100),
    message: `You were disqualified (no refund) for: ${cleanReason}. Please follow all tournament rules.`.slice(0, 400),
    category: 'match',
    readBy: [],
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    await adminLogActivity('PLAYER_DISQUALIFIED', `${reg.ffName}: ${cleanReason}`.slice(0, 400));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${reg.id}`);
  }
}

export async function adminSavePromo(promo: {
  code: string;
  discountType: 'flat_bonus' | 'entry_discount';
  value: number;
  maxUses: number;
}): Promise<void> {
  assertAdminSession();
  const id = makeId('promo');
  try {
    await setDoc(doc(db, 'promoCodes', id), {
      code: promo.code.trim().toUpperCase().slice(0, 30),
      discountType: promo.discountType,
      value: Math.max(1, promo.value),
      maxUses: Math.max(1, Math.floor(promo.maxUses)),
      usedCount: 0,
      active: true,
      expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      createdAt: serverTimestamp(),
    });
    await adminLogActivity('PROMO_CREATED', promo.code);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `promoCodes/${id}`);
  }
}

export async function adminTogglePromo(promo: PromoCode): Promise<void> {
  assertAdminSession();
  try {
    await updateDoc(doc(db, 'promoCodes', promo.id), { active: !promo.active });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `promoCodes/${promo.id}`);
  }
}

export async function adminDeletePromo(id: string): Promise<void> {
  assertAdminSession();
  try {
    await deleteDoc(doc(db, 'promoCodes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `promoCodes/${id}`);
  }
}

export async function adminSaveBanner(banner: {
  title?: string;
  subtitle?: string;
  imageUrl: string;
  ctaLabel?: string;
  targetTab?: string;
  linkUrl?: string;
  active?: boolean;
  order: number;
}): Promise<void> {
  assertAdminSession();
  const id = makeId('ban');
  const cleanTitle = (banner.title || '').trim().slice(0, 100);
  const cleanSubtitle = (banner.subtitle || '').trim().slice(0, 160);
  const cleanLink = (banner.linkUrl || '').trim().slice(0, 300);
  const cleanTarget = (banner.targetTab || '').trim().slice(0, 60);
  try {
    await setDoc(doc(db, 'banners', id), {
      title: cleanTitle,
      subtitle: cleanSubtitle,
      imageUrl: banner.imageUrl.slice(0, 65000),
      ctaLabel: (banner.ctaLabel || '').trim().slice(0, 40),
      targetTab: cleanTarget,
      linkUrl: cleanLink,
      active: banner.active !== false,
      order: Math.max(0, Math.floor(Number(banner.order) || 0)),
      createdAt: serverTimestamp(),
    });
    await adminLogActivity('BANNER_CREATED', cleanTitle || 'Slider Photo');
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `banners/${id}`);
  }
}

export async function adminUpdateBanner(
  id: string,
  banner: {
    title?: string;
    subtitle?: string;
    imageUrl: string;
    ctaLabel?: string;
    targetTab?: string;
    linkUrl?: string;
    active: boolean;
    order: number;
  }
): Promise<void> {
  assertAdminSession();
  const cleanTitle = (banner.title || '').trim().slice(0, 100);
  try {
    await updateDoc(doc(db, 'banners', id), {
      title: cleanTitle,
      subtitle: (banner.subtitle || '').trim().slice(0, 160),
      imageUrl: banner.imageUrl.slice(0, 65000),
      ctaLabel: (banner.ctaLabel || '').trim().slice(0, 40),
      targetTab: (banner.targetTab || '').trim().slice(0, 60),
      linkUrl: (banner.linkUrl || '').trim().slice(0, 300),
      active: banner.active,
      order: Math.max(0, Math.floor(Number(banner.order) || 0)),
    });
    await adminLogActivity('BANNER_UPDATED', cleanTitle || 'Slider Photo');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `banners/${id}`);
  }
}

export async function adminToggleBanner(banner: Banner): Promise<void> {
  assertAdminSession();
  try {
    await updateDoc(doc(db, 'banners', banner.id), { active: !banner.active });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `banners/${banner.id}`);
  }
}

export async function adminDeleteBanner(id: string): Promise<void> {
  assertAdminSession();
  try {
    await deleteDoc(doc(db, 'banners', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `banners/${id}`);
  }
}

export async function adminSaveGame(
  existingId: string | null,
  data: {
    name: string;
    joinFieldLabel: string;
    imageUrl: string;
    sortOrder: number;
    active: boolean;
    gameType: GameType;
    challengeSettings?: Array<{ id: string; label: string; options: string[] }>;
  }
): Promise<void> {
  assertAdminSession();
  const cleanSettings = Array.isArray(data.challengeSettings)
    ? data.challengeSettings
        .map((s, idx) => ({
          id: (s.id || `cs_${idx}`).slice(0, 40),
          label: s.label.trim().slice(0, 50),
          options: s.options.map((o) => o.trim().slice(0, 40)).filter(Boolean).slice(0, 5),
        }))
        .filter((s) => s.label && s.options.length >= 2)
        .slice(0, 12)
    : [];
  const payload: Record<string, unknown> = {
    name: data.name.trim().slice(0, 60),
    joinFieldLabel: (data.joinFieldLabel.trim() || 'In-game name').slice(0, 60),
    imageUrl: (data.imageUrl || '').slice(0, 65000),
    sortOrder: Math.max(0, Math.floor(Number(data.sortOrder) || 0)),
    active: Boolean(data.active),
    gameType: data.gameType,
  };
  if (cleanSettings.length > 0 && (data.gameType === 'challenge' || data.gameType === 'both')) {
    payload.challengeSettings = cleanSettings;
  } else {
    payload.challengeSettings = [];
  }
  if (!String(payload.name)) throw new Error('Game name is required.');
  try {
    if (existingId) {
      await updateDoc(doc(db, 'games', existingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      await adminLogActivity('GAME_UPDATED', String(payload.name));
    } else {
      const id = makeId('game');
      await setDoc(doc(db, 'games', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await adminLogActivity('GAME_CREATED', String(payload.name));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, existingId ? `games/${existingId}` : 'games');
  }
}

export async function adminToggleGameActive(game: GameItem): Promise<void> {
  assertAdminSession();
  try {
    await updateDoc(doc(db, 'games', game.id), {
      active: !game.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${game.id}`);
  }
}

export async function adminDeleteGame(id: string): Promise<void> {
  assertAdminSession();
  try {
    await deleteDoc(doc(db, 'games', id));
    await adminLogActivity('GAME_DELETED', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `games/${id}`);
  }
}

export async function adminSetModeBanner(params: {
  modeKey: string;
  title: string;
  imageUrl: string;
  existingBanners: Banner[];
}): Promise<void> {
  assertAdminSession();
  const { modeKey, title, imageUrl, existingBanners } = params;
  const matching = existingBanners.filter((b) => b.targetTab === modeKey);
  const keepId = matching[0]?.id || `mode_${modeKey.replace(/[^a-z0-9_]/gi, '_')}`;
  try {
    await setDoc(doc(db, 'banners', keepId), {
      title: title.trim().slice(0, 100),
      subtitle: 'Game Mode Card Banner',
      imageUrl: imageUrl.slice(0, 65000),
      ctaLabel: 'Play',
      targetTab: modeKey.slice(0, 40),
      active: true,
      order: 90,
      createdAt: serverTimestamp(),
    });
    for (let i = 1; i < matching.length; i++) {
      await deleteDoc(doc(db, 'banners', matching[i].id));
    }
    await adminLogActivity('MODE_BANNER_UPDATED', `${title} (${modeKey})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `banners/${keepId}`);
  }
}

export async function adminSendNotification(params: {
  userId: string;
  title: string;
  message: string;
  category: 'match' | 'wallet' | 'system' | 'promo';
}): Promise<void> {
  assertAdminSession();
  const id = makeId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      userId: params.userId || 'all',
      title: params.title.trim().slice(0, 100),
      message: params.message.trim().slice(0, 400),
      category: params.category,
      readBy: [],
      createdAt: serverTimestamp(),
    });
    await adminLogActivity('NOTIFICATION_SENT', params.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function adminDeleteNotification(id: string): Promise<void> {
  assertAdminSession();
  try {
    await deleteDoc(doc(db, 'notifications', id));
    await adminLogActivity('NOTIFICATION_DELETED', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `notifications/${id}`);
  }
}

export async function adminSaveSettings(settings: AppSettings): Promise<void> {
  assertAdminSession();
  try {
    await setDoc(doc(db, 'settings', 'global'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
    await adminLogActivity('SETTINGS_UPDATED', 'Updated platform settings.');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/global');
  }
}

export async function adminUpdateTicketStatus(
  ticketId: string,
  status: 'open' | 'in_progress' | 'resolved'
): Promise<void> {
  assertAdminSession();
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticketId}`);
  }
}

export async function adminUpdateChallengeRoom(params: {
  challenge: Challenge;
  roomId: string;
  roomPassword: string;
  roomPublished: boolean;
}): Promise<void> {
  assertAdminSession();
  const { challenge, roomId, roomPassword, roomPublished } = params;
  const batch = writeBatch(db);
  batch.set(doc(db, 'challenges', challenge.id, 'private', 'room'), {
    challengeId: challenge.id,
    roomId: roomId.trim().slice(0, 30),
    roomPassword: roomPassword.trim().slice(0, 30),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'challenges', challenge.id), {
    roomPublished,
    updatedAt: serverTimestamp(),
  });
  const notifyIds = [challenge.creatorId, challenge.opponentId].filter((v): v is string => Boolean(v));
  if (roomPublished && roomId.trim()) {
    for (const uid of notifyIds) {
      batch.set(doc(db, 'notifications', makeId('notif')), {
        userId: uid,
        title: `Challenge Room Ready (${challenge.teamLabel})`,
        message: `Room ID ${roomId.trim()} is live inside Challenges -> My Contest.`,
        category: 'match',
        readBy: [],
        createdAt: serverTimestamp(),
      });
    }
  }
  try {
    await batch.commit();
    await adminLogActivity('CHALLENGE_ROOM_UPDATED', `${challenge.id} (${challenge.teamLabel})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `challenges/${challenge.id}/private/room`);
  }
}

export async function adminSettleChallengeWinner(params: {
  challenge: Challenge;
  winnerId: string;
  users: User[];
  currency: string;
}): Promise<void> {
  assertAdminSession();
  const { challenge, winnerId, users, currency } = params;
  const fallbackWinner = users.find((u) => u.id === winnerId);

  try {
    let winnerName = fallbackWinner?.ffName || 'Winner';
    await runTransaction(db, async (tx) => {
      const chRef = doc(db, 'challenges', challenge.id);
      const userRef = doc(db, 'users', winnerId);
      const pubRef = doc(db, 'publicPlayers', winnerId);
      const [chSnap, userSnap, pubSnap] = await Promise.all([
        tx.get(chRef),
        tx.get(userRef),
        tx.get(pubRef),
      ]);

      if (!chSnap.exists()) {
        throw new Error('Challenge not found.');
      }
      if (!userSnap.exists()) {
        throw new Error('Winner account not found.');
      }

      const liveCh = chSnap.data() as Record<string, unknown>;
      const liveStatus = String(liveCh.status || '');
      const livePayoutStatus = String(liveCh.payoutStatus || 'none');
      const liveClaimed = Boolean(liveCh.payoutClaimed);
      if (liveStatus === 'cancelled') {
        throw new Error('Challenge is cancelled.');
      }
      if (liveClaimed || (liveStatus === 'completed' && livePayoutStatus !== 'auto_loser_conceded')) {
        throw new Error('Challenge prize is already settled or claimed.');
      }

      const liveUser = userSnap.data() as Record<string, unknown>;
      const currentWinning = Math.max(0, Number(liveUser.winningBalance || 0));
      const prizeCoins = Math.max(0, Number(liveCh.winningCoins || challenge.winningCoins || 0));
      winnerName = String(liveUser.ffName || liveUser.name || winnerName);
      const modeLabel = String(liveCh.mode || challenge.mode || '');
      const teamLabel = String(liveCh.teamLabel || challenge.teamLabel || '');

      tx.update(chRef, {
        status: 'completed',
        winnerId,
        payoutStatus: 'admin_settled',
        payoutClaimed: true,
        updatedAt: serverTimestamp(),
      });
      tx.update(userRef, {
        winningBalance: Math.round((currentWinning + prizeCoins) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
      if (pubSnap.exists()) {
        tx.update(pubRef, {
          matchesWon: increment(1),
          totalEarnings: increment(prizeCoins),
          points: increment(15),
          updatedAt: serverTimestamp(),
        });
      }
      tx.set(doc(db, 'transactions', makeId('tx')), {
        userId: winnerId,
        type: 'prize_won',
        amount: prizeCoins,
        direction: 'credit',
        status: 'completed',
        referenceId: challenge.id,
        description: `Challenge Won (${teamLabel} ${modeLabel})`.slice(0, 200),
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'notifications', makeId('notif')), {
        userId: winnerId,
        title: `Challenge Victory! +${currency}${prizeCoins}`.slice(0, 100),
        message: `Won ${teamLabel} custom challenge. ${currency}${prizeCoins} credited to Winning Balance.`.slice(0, 400),
        category: 'wallet',
        readBy: [],
        createdAt: serverTimestamp(),
      });
    });
    await adminLogActivity('CHALLENGE_SETTLED', `${challenge.id} winner: ${winnerName}`);
  } catch (error) {
    if (
      error instanceof Error &&
      /not found|is cancelled|already settled/i.test(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

export async function adminRefundChallenge(params: {
  challenge: Challenge;
  users: User[];
  currency: string;
  reason?: string;
}): Promise<void> {
  assertAdminSession();
  const { challenge, currency, reason } = params;
  const cleanReason = (reason || '').trim().slice(0, 140);

  try {
    await runTransaction(db, async (tx) => {
      const chRef = doc(db, 'challenges', challenge.id);
      const chSnap = await tx.get(chRef);
      if (!chSnap.exists()) {
        throw new Error('Challenge not found.');
      }
      const liveCh = chSnap.data() as Record<string, unknown>;
      const liveStatus = String(liveCh.status || '');
      if (liveStatus === 'cancelled') {
        throw new Error('This challenge is already cancelled & refunded.');
      }
      if (liveStatus === 'completed') {
        throw new Error('Completed challenges cannot be refunded.');
      }

      const creatorId = typeof liveCh.creatorId === 'string' && liveCh.creatorId ? liveCh.creatorId : '';
      const opponentId = typeof liveCh.opponentId === 'string' && liveCh.opponentId ? liveCh.opponentId : '';
      const participants = [creatorId, opponentId].filter(Boolean);
      const entryCoins = Number(liveCh.entryCoins || challenge.entryCoins || 0);
      const rawClaimed = Array.isArray(liveCh.autoRefundClaimedBy) ? liveCh.autoRefundClaimedBy : [];
      const alreadyClaimed = new Set(rawClaimed.map((v) => String(v)));

      // Read all live participant user docs before writing
      const liveUsers = new Map<string, number>();
      for (const uid of participants) {
        if (alreadyClaimed.has(uid)) continue;
        const uSnap = await tx.get(doc(db, 'users', uid));
        if (uSnap.exists()) {
          liveUsers.set(uid, Number((uSnap.data() as Record<string, unknown>).depositBalance || 0));
        }
      }

      tx.update(chRef, {
        status: 'cancelled',
        refundStatus: 'refunded',
        payoutStatus: 'refunded',
        autoRefundClaimedBy: participants,
        updatedAt: serverTimestamp(),
      });

      for (const [uid, currentDeposit] of liveUsers.entries()) {
        if (entryCoins > 0) {
          tx.update(doc(db, 'users', uid), {
            depositBalance: Math.round((currentDeposit + entryCoins) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'transactions', makeId('tx')), {
            userId: uid,
            type: 'refund',
            amount: entryCoins,
            direction: 'credit',
            status: 'refunded',
            referenceId: challenge.id,
            description: cleanReason
              ? `Challenge cancelled: ${cleanReason}`.slice(0, 200)
              : `Challenge cancelled refund (${currency}${entryCoins})`.slice(0, 200),
            createdAt: serverTimestamp(),
          });
        }
        tx.set(doc(db, 'notifications', makeId('notif')), {
          userId: uid,
          title: `Challenge Refunded (${currency}${entryCoins})`.slice(0, 100),
          message: (
            cleanReason
              ? `Challenge cancelled & refunded. Reason: ${cleanReason}`
              : `Challenge cancelled. ${currency}${entryCoins} returned to your Deposit Balance.`
          ).slice(0, 400),
          category: 'wallet',
          readBy: [],
          createdAt: serverTimestamp(),
        });
      }
    });
    await adminLogActivity(
      'CHALLENGE_REFUNDED',
      cleanReason ? `Refunded ${challenge.id} (${cleanReason})` : `Refunded ${challenge.id}`
    );
  } catch (error) {
    if (error instanceof Error && /already cancelled|not found|cannot be refunded/i.test(error.message)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `challenges/${challenge.id}`);
  }
}

// ==========================================
// DIAMOND TOPUP STORE & ORDERS
// ==========================================

export interface FreeFireUidLookupResult {
  validFormat: boolean;
  foundPlayer: boolean;
  ffName: string | null;
  verifiedBadge: boolean;
  liveSource?: 'api' | 'registry' | 'format';
  region?: string;
  level?: number;
  likes?: number;
  matchesPlayed?: number;
  matchesWon?: number;
  totalKills?: number;
  points?: number;
  avatarUrl?: string;
}

export async function verifyFreeFireUid(
  uid: string,
  _region = 'BD'
): Promise<FreeFireUidLookupResult> {
  const clean = uid.trim();
  if (!/^[0-9]{6,16}$/.test(clean)) {
    return { validFormat: false, foundPlayer: false, ffName: null, verifiedBadge: false, liveSource: 'format' };
  }

  // Check registered Tornado Np players directly in Firestore
  try {
    const q = query(collection(db, 'publicPlayers'), where('ffUid', '==', clean), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const data = snap.docs[0].data() as Record<string, unknown>;
      return {
        validFormat: true,
        foundPlayer: true,
        ffName: String(data.ffName || ''),
        verifiedBadge: Boolean(data.verified),
        liveSource: 'registry',
        matchesPlayed: Number(data.matchesPlayed || 0),
        matchesWon: Number(data.matchesWon || 0),
        totalKills: Number(data.totalKills || 0),
        points: Number(data.points || 0),
        avatarUrl: String(data.avatarUrl || ''),
      };
    }
  } catch {
    // Fallback to format check when offline or quota limited
  }
  return { validFormat: true, foundPlayer: false, ffName: null, verifiedBadge: false, liveSource: 'format' };
}

export async function purchaseTopupOrder(params: {
  pkg: TopupPackage;
  user: User;
  ffUid: string;
  ffName: string;
  uidVerified?: boolean;
}): Promise<void> {
  const { pkg, user, ffUid, ffName, uidVerified = false } = params;
  const check = canPurchaseTopup({ pkg, user, ffUid });
  if (!check.ok) {
    throw new Error(check.error || 'Unable to place diamond topup order.');
  }

  const split = deductBalanceSplit(user, pkg.price);
  const orderId = makeId('top');
  const txId = makeId('tx');
  const batch = writeBatch(db);

  batch.set(doc(db, 'topupOrders', orderId), {
    userId: user.id,
    packageId: pkg.id,
    packageTitle: pkg.title.slice(0, 80),
    diamonds: pkg.diamonds,
    ffUid: ffUid.trim().slice(0, 16),
    ffName: (ffName.trim() || user.ffName).slice(0, 40),
    amount: pkg.price,
    status: 'pending',
    uidVerified: Boolean(uidVerified),
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', user.id), {
    depositBalance: split.depositBalance,
    winningBalance: split.winningBalance,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    userId: user.id,
    type: 'topup',
    amount: pkg.price,
    direction: 'debit',
    status: 'completed',
    referenceId: orderId,
    description: `Diamond Topup (${pkg.title}) for UID ${ffUid.trim()}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `topupOrders/${orderId}`);
  }
}

export async function adminSaveTopupPackage(data: {
  id?: string | null;
  title: string;
  diamonds: number;
  bonusLabel: string;
  price: number;
  badge: string;
  order: number;
  active?: boolean;
}): Promise<void> {
  assertAdminSession();
  const id = data.id || makeId('pkg');
  try {
    if (data.id) {
      const payload: Record<string, unknown> = {
        title: data.title.trim().slice(0, 80),
        diamonds: Math.max(1, Math.floor(data.diamonds)),
        bonusLabel: data.bonusLabel.trim().slice(0, 40),
        price: Math.max(1, Number(data.price)),
        badge: data.badge.trim().slice(0, 30),
        order: Math.max(1, Number(data.order) || 1),
        updatedAt: serverTimestamp(),
      };
      if (typeof data.active === 'boolean') {
        payload.active = data.active;
      }
      await updateDoc(doc(db, 'topupPackages', data.id), payload);
      await adminLogActivity('TOPUP_PACKAGE_UPDATED', data.title);
    } else {
      await setDoc(doc(db, 'topupPackages', id), {
        title: data.title.trim().slice(0, 80),
        diamonds: Math.max(1, Math.floor(data.diamonds)),
        bonusLabel: data.bonusLabel.trim().slice(0, 40),
        price: Math.max(1, Number(data.price)),
        badge: data.badge.trim().slice(0, 30),
        active: typeof data.active === 'boolean' ? data.active : true,
        order: Math.max(1, Number(data.order) || 1),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await adminLogActivity('TOPUP_PACKAGE_CREATED', data.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `topupPackages/${id}`);
  }
}

export async function adminBatchUpsertTopupPackages(
  items: Array<{
    title: string;
    diamonds: number;
    price: number;
    bonusLabel: string;
    badge: string;
    order: number;
    matchedPackageId?: string;
  }>
): Promise<{ created: number; updated: number }> {
  assertAdminSession();
  if (items.length === 0) return { created: 0, updated: 0 };
  const batch = writeBatch(db);
  let created = 0;
  let updated = 0;
  for (const item of items) {
    if (item.matchedPackageId) {
      batch.update(doc(db, 'topupPackages', item.matchedPackageId), {
        title: item.title.trim().slice(0, 80),
        diamonds: Math.max(1, Math.floor(item.diamonds)),
        bonusLabel: item.bonusLabel.trim().slice(0, 40),
        price: Math.max(1, Number(item.price)),
        badge: item.badge.trim().slice(0, 30),
        active: true,
        order: Math.max(1, Number(item.order) || 1),
        updatedAt: serverTimestamp(),
      });
      updated += 1;
    } else {
      const id = makeId('pkg');
      batch.set(doc(db, 'topupPackages', id), {
        title: item.title.trim().slice(0, 80),
        diamonds: Math.max(1, Math.floor(item.diamonds)),
        bonusLabel: item.bonusLabel.trim().slice(0, 40),
        price: Math.max(1, Number(item.price)),
        badge: item.badge.trim().slice(0, 30),
        active: true,
        order: Math.max(1, Number(item.order) || 1),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created += 1;
    }
  }
  try {
    await batch.commit();
    await adminLogActivity(
      'TOPUP_RATE_LIST_APPLIED',
      `Created ${created}, updated ${updated} diamond packages`
    );
    return { created, updated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'topupPackages/batch');
  }
}

export async function adminToggleTopupPackage(pkg: TopupPackage): Promise<void> {
  assertAdminSession();
  try {
    await updateDoc(doc(db, 'topupPackages', pkg.id), {
      active: !pkg.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `topupPackages/${pkg.id}`);
  }
}

export async function adminDeleteTopupPackage(id: string): Promise<void> {
  assertAdminSession();
  try {
    await deleteDoc(doc(db, 'topupPackages', id));
    await adminLogActivity('TOPUP_PACKAGE_DELETED', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `topupPackages/${id}`);
  }
}

export async function adminProcessTopupOrder(params: {
  order: TopupOrder;
  action: 'processing' | 'delivered' | 'rejected' | 'refunded';
  uidVerified?: boolean;
  users: User[];
  adminNote: string;
  currency: string;
}): Promise<void> {
  assertAdminSession();
  const { order, action, uidVerified, users, adminNote, currency } = params;
  if (order.status !== 'pending' && order.status !== 'processing') {
    throw new Error('This topup order has already been finalized.');
  }

  const batch = writeBatch(db);
  const updates: Record<string, unknown> = {
    status: action,
    adminNote: (
      adminNote.trim() ||
      (action === 'delivered'
        ? 'Diamonds credited to UID'
        : action === 'processing'
          ? 'UID verified, topup in progress'
          : action === 'rejected'
            ? 'Order rejected & refunded'
            : 'Order refunded')
    ).slice(0, 200),
    updatedAt: serverTimestamp(),
  };
  if (typeof uidVerified === 'boolean') {
    updates.uidVerified = uidVerified;
  } else if (action === 'processing' || action === 'delivered') {
    updates.uidVerified = true;
  }

  batch.update(doc(db, 'topupOrders', order.id), updates);

  if (action === 'refunded' || action === 'rejected') {
    const u = users.find((usr) => usr.id === order.userId);
    if (u) {
      batch.update(doc(db, 'users', u.id), {
        depositBalance: Math.round((u.depositBalance + order.amount) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'transactions', makeId('tx')), {
      userId: order.userId,
      type: 'refund',
      amount: order.amount,
      direction: 'credit',
      status: 'refunded',
      referenceId: order.id,
      description: `Topup order ${action} (${order.packageTitle})`,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'notifications', makeId('notif')), {
    userId: order.userId,
    title:
      action === 'delivered'
        ? `Diamonds Delivered: ${order.packageTitle}`
        : action === 'processing'
          ? `Order Processing: ${order.packageTitle}`
          : `Topup ${action === 'rejected' ? 'Rejected' : 'Refunded'}: ${currency}${order.amount}`,
    message:
      action === 'delivered'
        ? `${order.diamonds} Diamonds sent to Free Fire UID ${order.ffUid}.`
        : action === 'processing'
          ? `Your Free Fire UID ${order.ffUid} has been verified and delivery is in progress.`
          : `Your ${order.packageTitle} order was ${action} and refunded (${adminNote || 'see Store history'}).`,
    category: 'wallet',
    readBy: [],
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await adminLogActivity(`TOPUP_${action.toUpperCase()}`, `${order.packageTitle} · UID ${order.ffUid}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `topupOrders/${order.id}`);
  }
}

// ==========================================
// FREE FIRE ID BUY & SELL MARKETPLACE
// ==========================================

export async function saveMarketListingPhotos(
  listingId: string,
  sellerId: string,
  photos: string[]
): Promise<void> {
  const cleanPhotos = photos
    .filter((p) => typeof p === 'string' && p.length > 0 && p.length <= 65000)
    .slice(0, 20);
  if (cleanPhotos.length === 0) return;

  // Commit in chunks of 10 so batches stay light
  for (let start = 0; start < cleanPhotos.length; start += 10) {
    const batch = writeBatch(db);
    const slice = cleanPhotos.slice(start, start + 10);
    slice.forEach((imageUrl, idx) => {
      const order = start + idx;
      const photoId = `p_${String(order).padStart(2, '0')}_${makeId('img').slice(-6)}`;
      batch.set(doc(db, 'marketListings', listingId, 'photos', photoId), {
        listingId,
        sellerId,
        imageUrl,
        order,
        createdAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
}

export async function fetchMarketListingPhotos(listingId: string): Promise<MarketListingPhoto[]> {
  try {
    const q = query(
      collection(db, 'marketListings', listingId, 'photos'),
      orderBy('order', 'asc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        listingId: String(data.listingId || listingId),
        sellerId: String(data.sellerId || ''),
        imageUrl: String(data.imageUrl || ''),
        order: Number(data.order || 0),
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch {
    return [];
  }
}

export async function submitSellListing(params: {
  user: User;
  title: string;
  ffLevel: number;
  rankTier: string;
  evoGuns: string;
  uidMasked: string;
  price: number;
  description: string;
  photos?: string[];
}): Promise<void> {
  const { user, title, ffLevel, rankTier, evoGuns, uidMasked, price, description, photos = [] } = params;
  if (user.blocked) throw new Error('Account suspended.');
  if (title.trim().length < 3 || price <= 0) {
    throw new Error('Enter a valid listing title and positive price.');
  }
  const cleanPhotos = photos.filter((p) => p && p.length <= 65000).slice(0, 20);
  const coverImage = cleanPhotos[0] || '/src/assets/images/hero_arena_banner_1795578355620.jpg';
  const id = makeId('ml');
  try {
    await setDoc(doc(db, 'marketListings', id), {
      title: title.trim().slice(0, 100),
      ffLevel: Math.max(1, Math.min(100, Math.floor(ffLevel))),
      rankTier: rankTier.trim().slice(0, 40) || 'Heroic',
      evoGuns: evoGuns.trim().slice(0, 160),
      uidMasked: uidMasked.trim().slice(0, 20) || '****',
      price: Math.max(1, Number(price)),
      sellerId: user.id,
      sellerName: user.ffName.slice(0, 40),
      buyerId: null,
      buyerName: null,
      status: 'pending_approval',
      imageUrl: coverImage,
      photoCount: cleanPhotos.length,
      description: description.trim().slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (cleanPhotos.length > 0) {
      await saveMarketListingPhotos(id, user.id, cleanPhotos);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `marketListings/${id}`);
  }
}

export async function buyMarketListing(params: {
  listing: MarketListing;
  user: User;
  buyerContact: string;
}): Promise<void> {
  const { listing, user, buyerContact } = params;
  const check = canBuyMarketListing({ listing, user, buyerContact });
  if (!check.ok) {
    throw new Error(check.error || 'Unable to buy this ID listing.');
  }

  const split = deductBalanceSplit(user, listing.price);
  const orderId = makeId('mo');
  const txId = makeId('tx');
  const batch = writeBatch(db);

  batch.update(doc(db, 'marketListings', listing.id), {
    status: 'escrow',
    buyerId: user.id,
    buyerName: user.ffName.slice(0, 40),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'marketOrders', orderId), {
    listingId: listing.id,
    listingTitle: listing.title.slice(0, 100),
    sellerId: listing.sellerId,
    buyerId: user.id,
    buyerName: user.ffName.slice(0, 40),
    buyerContact: buyerContact.trim().slice(0, 120),
    amount: listing.price,
    status: 'escrow',
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', user.id), {
    depositBalance: split.depositBalance,
    winningBalance: split.winningBalance,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    userId: user.id,
    type: 'marketplace',
    amount: listing.price,
    direction: 'debit',
    status: 'completed',
    referenceId: orderId,
    description: `ID Buy&Sell Escrow (${listing.title})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `marketOrders/${orderId}`);
  }
}

export async function adminSaveMarketListing(data: {
  id?: string | null;
  title: string;
  ffLevel: number;
  rankTier: string;
  evoGuns: string;
  uidMasked: string;
  price: number;
  status?: MarketListing['status'];
  description: string;
  photos?: string[];
}): Promise<void> {
  assertAdminSession();
  const uid = auth.currentUser?.uid || 'admin';
  const id = data.id || makeId('ml');
  const cleanPhotos = (data.photos || []).filter((p) => p && p.length <= 65000).slice(0, 20);
  try {
    if (data.id) {
      const updates: Record<string, unknown> = {
        title: data.title.trim().slice(0, 100),
        ffLevel: Math.max(1, Math.min(100, Math.floor(data.ffLevel))),
        rankTier: data.rankTier.trim().slice(0, 40),
        evoGuns: data.evoGuns.trim().slice(0, 160),
        uidMasked: data.uidMasked.trim().slice(0, 20),
        price: Math.max(1, Number(data.price)),
        status: data.status || 'available',
        description: data.description.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      };
      if (cleanPhotos.length > 0) {
        updates.imageUrl = cleanPhotos[0];
        updates.photoCount = cleanPhotos.length;
      }
      await updateDoc(doc(db, 'marketListings', data.id), updates);
      if (cleanPhotos.length > 0) {
        await saveMarketListingPhotos(data.id, uid, cleanPhotos);
      }
      await adminLogActivity('MARKET_LISTING_UPDATED', data.title);
    } else {
      await setDoc(doc(db, 'marketListings', id), {
        title: data.title.trim().slice(0, 100),
        ffLevel: Math.max(1, Math.min(100, Math.floor(data.ffLevel))),
        rankTier: data.rankTier.trim().slice(0, 40),
        evoGuns: data.evoGuns.trim().slice(0, 160),
        uidMasked: data.uidMasked.trim().slice(0, 20),
        price: Math.max(1, Number(data.price)),
        sellerId: uid,
        sellerName: 'Tornado Np Verified',
        buyerId: null,
        buyerName: null,
        status: data.status || 'available',
        imageUrl: cleanPhotos[0] || '/src/assets/images/hero_arena_banner_1795578355620.jpg',
        photoCount: cleanPhotos.length,
        description: data.description.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (cleanPhotos.length > 0) {
        await saveMarketListingPhotos(id, uid, cleanPhotos);
      }
      await adminLogActivity('MARKET_LISTING_CREATED', data.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `marketListings/${id}`);
  }
}

export async function adminSettleMarketOrder(params: {
  order: MarketOrder;
  action: 'completed' | 'refunded';
  users: User[];
  adminNote: string;
  currency: string;
  commissionFlat?: number;
}): Promise<void> {
  assertAdminSession();
  const { order, action, users, adminNote, currency, commissionFlat = 50 } = params;
  if (order.status !== 'escrow') {
    throw new Error('This escrow order is already closed.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'marketOrders', order.id), {
    status: action,
    adminNote: (adminNote.trim() || (action === 'completed' ? 'Credentials transferred via admin' : 'Escrow refunded')).slice(0, 200),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'marketListings', order.listingId), {
    status: action === 'completed' ? 'sold' : 'available',
    buyerId: action === 'completed' ? order.buyerId : null,
    buyerName: action === 'completed' ? order.buyerName : null,
    updatedAt: serverTimestamp(),
  });

  if (action === 'refunded') {
    const buyer = users.find((u) => u.id === order.buyerId);
    if (buyer) {
      batch.update(doc(db, 'users', buyer.id), {
        depositBalance: Math.round((buyer.depositBalance + order.amount) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'transactions', makeId('tx')), {
      userId: order.buyerId,
      type: 'refund',
      amount: order.amount,
      direction: 'credit',
      status: 'refunded',
      referenceId: order.id,
      description: `ID Buy&Sell Escrow Refunded (${order.listingTitle})`,
      createdAt: serverTimestamp(),
    });
  } else {
    const seller = users.find((u) => u.id === order.sellerId);
    if (seller) {
      const { commission, sellerPayout } = calculateEscrowPayout(order.amount, commissionFlat);
      batch.update(doc(db, 'users', seller.id), {
        winningBalance: Math.round((seller.winningBalance + sellerPayout) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', makeId('tx')), {
        userId: seller.id,
        type: 'prize_won',
        amount: sellerPayout,
        direction: 'credit',
        status: 'completed',
        referenceId: order.id,
        description: `ID Sold Payout (${order.listingTitle}, net after ${currency}${commission} fee)`,
        createdAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(db, 'notifications', makeId('notif')), {
    userId: order.buyerId,
    title:
      action === 'completed'
        ? `ID Deal Completed: ${order.listingTitle}`
        : `ID Escrow Refunded: ${currency}${order.amount}`,
    message:
      action === 'completed'
        ? `Handover finalized (${adminNote || 'Check your contact / tickets'}).`
        : `Your escrow balance was refunded (${adminNote || 'Cancelled by admin'}).`,
    category: 'wallet',
    readBy: [],
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await adminLogActivity(`MARKET_ORDER_${action.toUpperCase()}`, order.listingTitle);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `marketOrders/${order.id}`);
  }
}

export async function adminDeleteMarketListing(id: string): Promise<void> {
  assertAdminSession();
  try {
    await deleteDoc(doc(db, 'marketListings', id));
    await adminLogActivity('MARKET_LISTING_DELETED', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `marketListings/${id}`);
  }
}

