import type {
  AnalyticsSummary,
  AppSettings,
  Challenge,
  DepositRequest,
  LeaderboardEntry,
  MatchResult,
  MarketListing,
  MarketOrder,
  PromoCode,
  Registration,
  SupportTicket,
  TopupOrder,
  TopupPackage,
  Tournament,
  TournamentFilterState,
  User,
  WithdrawalRequest,
} from './types';

export function filterTournaments(
  tournaments: Tournament[],
  filters: TournamentFilterState
): Tournament[] {
  const query = filters.search.trim().toLowerCase();
  return tournaments.filter((t) => {
    if (filters.status !== 'all' && t.status !== filters.status) return false;
    if (filters.feeType !== 'all' && t.feeType !== filters.feeType) return false;
    if (filters.teamMode !== 'all' && t.teamMode !== filters.teamMode) return false;
    if (filters.gameMode !== 'all' && t.gameMode !== filters.gameMode) return false;
    if (query) {
      const hay = `${t.title} ${t.mapName} ${t.teamMode} ${t.gameMode}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function getTotalUserBalance(user: Pick<User, 'depositBalance' | 'winningBalance'>): number {
  return Math.max(0, Math.round((user.depositBalance + user.winningBalance) * 100) / 100);
}

export function calculateEntryDiscount(
  entryFee: number,
  promo: PromoCode | null | undefined,
  nowIso = new Date().toISOString()
): { finalFee: number; discount: number; valid: boolean; reason?: string } {
  if (entryFee <= 0) {
    return { finalFee: 0, discount: 0, valid: true };
  }
  if (!promo) {
    return { finalFee: entryFee, discount: 0, valid: true };
  }
  if (!promo.active) {
    return { finalFee: entryFee, discount: 0, valid: false, reason: 'Promo code is inactive.' };
  }
  if (promo.usedCount >= promo.maxUses) {
    return { finalFee: entryFee, discount: 0, valid: false, reason: 'Promo code usage limit reached.' };
  }
  if (promo.expiresAt && promo.expiresAt < nowIso) {
    return { finalFee: entryFee, discount: 0, valid: false, reason: 'Promo code has expired.' };
  }
  if (promo.discountType !== 'entry_discount') {
    return {
      finalFee: entryFee,
      discount: 0,
      valid: false,
      reason: 'This promo code is for wallet deposit bonuses, not match entry.',
    };
  }
  const discount = Math.min(entryFee, Math.max(0, promo.value));
  return {
    finalFee: Math.max(0, entryFee - discount),
    discount,
    valid: true,
  };
}

export function canJoinTournament(params: {
  tournament: Tournament;
  user: User;
  registrations: Registration[];
  promo?: PromoCode | null;
  nowIso?: string;
}): { ok: boolean; error?: string; finalFee: number; nextSlot: number } {
  const { tournament, user, registrations, promo, nowIso } = params;
  if (user.blocked) {
    return { ok: false, error: 'Your account is currently suspended.', finalFee: tournament.entryFee, nextSlot: 0 };
  }
  if (tournament.status !== 'upcoming') {
    return { ok: false, error: 'Registration is only open for upcoming tournaments.', finalFee: tournament.entryFee, nextSlot: 0 };
  }

  const activeRegs = registrations.filter(
    (r) => r.tournamentId === tournament.id && r.status === 'joined'
  );

  if (activeRegs.some((r) => r.userId === user.id)) {
    return { ok: false, error: 'You have already joined this tournament.', finalFee: tournament.entryFee, nextSlot: 0 };
  }

  if (activeRegs.length >= tournament.maxPlayers) {
    return { ok: false, error: 'Tournament lobby is full.', finalFee: tournament.entryFee, nextSlot: 0 };
  }

  const discountResult = calculateEntryDiscount(tournament.entryFee, promo, nowIso);
  if (!discountResult.valid) {
    return { ok: false, error: discountResult.reason || 'Invalid promo code.', finalFee: tournament.entryFee, nextSlot: 0 };
  }

  const totalBalance = getTotalUserBalance(user);
  if (discountResult.finalFee > totalBalance) {
    return {
      ok: false,
      error: `Insufficient wallet balance. Need ${discountResult.finalFee}, available ${totalBalance}.`,
      finalFee: discountResult.finalFee,
      nextSlot: 0,
    };
  }

  const takenSlots = new Set(activeRegs.map((r) => r.slotNumber));
  let nextSlot = 1;
  while (takenSlots.has(nextSlot)) nextSlot += 1;

  return { ok: true, finalFee: discountResult.finalFee, nextSlot };
}

export function calculateChallengeWinning(entryCoins: number, commissionPct = 10): number {
  const safe = Math.max(0, Number(entryCoins) || 0);
  const feePct = Math.min(50, Math.max(0, Number(commissionPct) || 0));
  return Math.round(safe * 2 * (1 - feePct / 100));
}

export function getChallengeTeamSizes(mode: Challenge['mode']): string[] {
  return mode === 'lonewolf' ? ['1v1', '2v2'] : ['1v1', '2v2', '3v3', '4v4'];
}

export function validateChallengeReport(params: {
  outcome: 'win' | 'loss';
  victoryProofUrl?: string | null;
  historyProofUrl?: string | null;
}): { ok: boolean; error?: string } {
  const { outcome, victoryProofUrl, historyProofUrl } = params;
  if (outcome === 'win') {
    const hasVictory = Boolean(victoryProofUrl && victoryProofUrl.startsWith('data:image/'));
    const hasHistory = Boolean(historyProofUrl && historyProofUrl.startsWith('data:image/'));
    if (!hasVictory && !hasHistory) {
      return {
        ok: false,
        error: 'Upload at least 1 photo (Victory Screenshot or Match History Screenshot) when reporting a Win.',
      };
    }
    if ((victoryProofUrl && victoryProofUrl.length > 65000) || (historyProofUrl && historyProofUrl.length > 65000)) {
      return { ok: false, error: 'Each screenshot must be under 65 KB after compression.' };
    }
  }
  return { ok: true };
}

export function parsePartnerUids(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^[0-9]{6,16}$/.test(s))
    .slice(0, 3);
}

export function canAcceptChallenge(params: {
  challenge: Challenge;
  user: User;
}): { ok: boolean; error?: string } {
  const { challenge, user } = params;
  if (user.blocked) {
    return { ok: false, error: 'Your account is currently suspended.' };
  }
  if (challenge.status !== 'open' || challenge.opponentId) {
    return { ok: false, error: 'This challenge has already been accepted or closed.' };
  }
  if (challenge.creatorId === user.id) {
    return { ok: false, error: 'You cannot accept your own challenge.' };
  }
  const balance = getTotalUserBalance(user);
  if (balance < challenge.entryCoins) {
    return {
      ok: false,
      error: `Insufficient wallet balance. Need ${challenge.entryCoins}, available ${balance}.`,
    };
  }
  return { ok: true };
}

export function canPurchaseTopup(params: {
  pkg: TopupPackage;
  user: User;
  ffUid: string;
}): { ok: boolean; error?: string } {
  const { pkg, user, ffUid } = params;
  if (user.blocked) {
    return { ok: false, error: 'Your account is currently suspended.' };
  }
  if (!pkg.active) {
    return { ok: false, error: 'This diamond topup package is currently unavailable.' };
  }
  if (!/^[0-9]{6,16}$/.test(ffUid.trim())) {
    return { ok: false, error: 'Enter a valid Free Fire UID (6–16 digits).' };
  }
  const bal = getTotalUserBalance(user);
  if (bal < pkg.price) {
    return { ok: false, error: `Insufficient wallet balance. Need ${pkg.price}, available ${bal}.` };
  }
  return { ok: true };
}

export function calculateDiamondsPrice(diamonds: number, ratePer100 = 125): number {
  const safeDiamonds = Math.max(0, Math.floor(Number(diamonds) || 0));
  const safeRate = Math.max(0, Number(ratePer100) || 0);
  return Math.max(1, Math.round((safeDiamonds * safeRate) / 100));
}

export interface ParsedRateListItem {
  title: string;
  diamonds: number;
  price: number;
  bonusLabel: string;
  badge: string;
  action: 'create' | 'update';
  matchedPackageId?: string;
  previousPrice?: number;
  order: number;
}

const SPECIAL_PACK_PATTERNS: Array<{
  regex: RegExp;
  title: string;
  diamonds: number;
  bonusLabel: string;
  badge: string;
}> = [
  {
    regex: /\bweekly\s*(lite|mini)\b/i,
    title: 'Weekly Lite Membership',
    diamonds: 100,
    bonusLabel: 'Membership',
    badge: 'Pass',
  },
  {
    regex: /\bweekly\b/i,
    title: 'Weekly Membership',
    diamonds: 450,
    bonusLabel: 'Daily + Instant',
    badge: 'Membership',
  },
  {
    regex: /\bmonthly\b/i,
    title: 'Monthly Membership',
    diamonds: 2600,
    bonusLabel: 'Best Value',
    badge: 'Membership',
  },
  {
    regex: /\blevel\s*up\s*(pass)?\b/i,
    title: 'Level Up Pass',
    diamonds: 800,
    bonusLabel: 'Milestone Pass',
    badge: 'Pass',
  },
  {
    regex: /\bevo\s*access\b|\bbooyah\s*pass\b/i,
    title: 'Booyah Pass',
    diamonds: 500,
    bonusLabel: 'Season Pass',
    badge: 'Pass',
  },
];

function extractPriceFromLine(line: string): number | null {
  // Prefer explicit currency / separator values like "= Rs 30", "ko Rs 30", "- 135", ": NPR 280"
  const currencyMatch = line.match(/(?:rs\.?|npr|रू)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
  if (currencyMatch) {
    const val = Math.round(Number(currencyMatch[1].replace(/,/g, '')));
    if (Number.isFinite(val) && val > 0) return val;
  }
  const sepMatch = line.match(/[=:–—\-]\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:rs\.?|npr|\/-)?\s*$/i);
  if (sepMatch) {
    const val = Math.round(Number(sepMatch[1].replace(/,/g, '')));
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

export function parseDiamondRateList(
  raw: string,
  existingPackages: TopupPackage[] = []
): ParsedRateListItem[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedRateListItem[] = [];
  const seenKeys = new Set<string>();
  let nextOrder =
    existingPackages.length > 0
      ? Math.max(...existingPackages.map((p) => p.order || 0)) + 1
      : 1;

  for (const rawLine of lines) {
    // Strip bullet/numbering prefixes (e.g. "- ", "1. ", "2) ") and wrapping quotes, preserving bare diamond counts
    const rawClean = rawLine
      .replace(/^(?:[-*•]+|\d+[.)])\s+/, '')
      .replace(/^["'“”]+|["'“”]+$/g, '')
      .trim();
    if (!rawClean) continue;
    if (/^(#|\/\/|example|yaha|note:|ex:)/i.test(rawClean)) continue;

    // Extract optional parenthesized bonus label before price parsing so "(+15 Bonus)" doesn't hijack price
    const bonusParenMatch = rawClean.match(/\(([^)]{2,30})\)/);
    const extractedBonus = bonusParenMatch ? bonusParenMatch[1].trim() : '';
    const line = rawClean.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line) continue;

    // 1. Check special passes / memberships first
    const special = SPECIAL_PACK_PATTERNS.find((sp) => sp.regex.test(line));
    if (special) {
      let price = extractPriceFromLine(line);
      if (price === null) {
        const trailingNums = line.match(/([0-9][0-9,]*)/g);
        if (trailingNums && trailingNums.length > 0) {
          const last = Math.round(Number(trailingNums[trailingNums.length - 1].replace(/,/g, '')));
          if (Number.isFinite(last) && last > 0) price = last;
        }
      }
      if (!price || price <= 0) continue;

      const key = `special:${special.title.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const matched = existingPackages.find(
        (p) => p.title.trim().toLowerCase() === special.title.toLowerCase()
      );
      items.push({
        title: matched ? matched.title : special.title,
        diamonds: matched ? matched.diamonds : special.diamonds,
        price,
        bonusLabel: extractedBonus || (matched ? matched.bonusLabel : special.bonusLabel),
        badge: matched ? matched.badge : special.badge,
        action: matched ? 'update' : 'create',
        matchedPackageId: matched?.id,
        previousPrice: matched?.price,
        order: matched ? matched.order : nextOrder++,
      });
      continue;
    }

    // 2. Parse numeric diamond packs (e.g., "25 Diamond = Rs 30", "115 Diamonds 135", "500 diamond ko Rs 600")
    const dmExplicitMatch = line.match(/([0-9][0-9,]*)\s*(?:diamonds?|dm|dia|d|st)\b/i);
    let diamonds: number | null = null;
    let price = extractPriceFromLine(line);

    if (dmExplicitMatch) {
      diamonds = Math.round(Number(dmExplicitMatch[1].replace(/,/g, '')));
      if (price === null) {
        const rest = line.slice((dmExplicitMatch.index ?? 0) + dmExplicitMatch[0].length);
        const numsAfter = rest.match(/([0-9][0-9,]*)/g);
        if (numsAfter && numsAfter.length > 0) {
          const candidate = Math.round(Number(numsAfter[numsAfter.length - 1].replace(/,/g, '')));
          if (Number.isFinite(candidate) && candidate > 0) price = candidate;
        }
      }
    } else {
      // Fallback: "<diamonds> <price>" e.g. "115 135"
      const pairMatch = line.match(/^([0-9][0-9,]*)\s*[=:–—\-\s]+\s*(?:rs\.?|npr)?\s*([0-9][0-9,]*)/i);
      if (pairMatch) {
        diamonds = Math.round(Number(pairMatch[1].replace(/,/g, '')));
        price = Math.round(Number(pairMatch[2].replace(/,/g, '')));
      }
    }

    if (!diamonds || diamonds <= 0 || !price || price <= 0) continue;

    const key = `dm:${diamonds}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const defaultTitle = `${diamonds} Diamonds`;
    const matched = existingPackages.find(
      (p) =>
        p.title.trim().toLowerCase() === defaultTitle.toLowerCase() ||
        (!/weekly|monthly|pass/i.test(p.title) && p.diamonds === diamonds)
    );

    items.push({
      title: matched ? matched.title : defaultTitle,
      diamonds,
      price,
      bonusLabel: extractedBonus || (matched ? matched.bonusLabel : 'Fast UID Topup'),
      badge: matched ? matched.badge : diamonds >= 1000 ? 'Best Value' : diamonds >= 310 ? 'Popular' : 'Topup',
      action: matched ? 'update' : 'create',
      matchedPackageId: matched?.id,
      previousPrice: matched?.price,
      order: matched ? matched.order : nextOrder++,
    });
  }

  return items;
}

export function calculateEscrowPayout(
  amount: number,
  commissionFlat = 50
): { commission: number; sellerPayout: number } {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const safeFee = Math.max(0, Number(commissionFlat) || 0);
  const commission = Math.min(safeAmount, safeFee);
  const sellerPayout = Math.max(0, Math.round((safeAmount - commission) * 100) / 100);
  return { commission, sellerPayout };
}

export function canBuyMarketListing(params: {
  listing: MarketListing;
  user: User;
  buyerContact: string;
}): { ok: boolean; error?: string } {
  const { listing, user, buyerContact } = params;
  if (user.blocked) {
    return { ok: false, error: 'Your account is currently suspended.' };
  }
  if (listing.status !== 'available') {
    return { ok: false, error: 'This Free Fire ID listing is no longer available.' };
  }
  if (listing.sellerId === user.id) {
    return { ok: false, error: 'You cannot buy your own listing.' };
  }
  if (buyerContact.trim().length < 4) {
    return { ok: false, error: 'Enter your WhatsApp / phone / email for credential delivery.' };
  }
  const bal = getTotalUserBalance(user);
  if (bal < listing.price) {
    return { ok: false, error: `Insufficient wallet balance. Need ${listing.price}, available ${bal}.` };
  }
  return { ok: true };
}

export function deductBalanceSplit(
  user: Pick<User, 'depositBalance' | 'winningBalance'>,
  amount: number
): { depositBalance: number; winningBalance: number } {
  const cleanAmount = Math.max(0, amount);
  if (user.depositBalance >= cleanAmount) {
    return {
      depositBalance: Math.round((user.depositBalance - cleanAmount) * 100) / 100,
      winningBalance: user.winningBalance,
    };
  }
  const remainder = cleanAmount - user.depositBalance;
  return {
    depositBalance: 0,
    winningBalance: Math.max(0, Math.round((user.winningBalance - remainder) * 100) / 100),
  };
}

export function calculateMatchPayout(
  rank: number,
  kills: number,
  tournament: Pick<Tournament, 'prizePool' | 'perKillReward'>
): { killPoints: number; placementPrize: number; totalPrize: number } {
  const safeKills = Math.max(0, Math.floor(kills));
  const killPoints = safeKills * 2 + (rank === 1 ? 12 : rank === 2 ? 9 : rank === 3 ? 7 : rank <= 5 ? 4 : 1);
  const killPayout = safeKills * Math.max(0, tournament.perKillReward);

  let share = 0;
  if (rank === 1) share = 0.5;
  else if (rank === 2) share = 0.3;
  else if (rank === 3) share = 0.2;

  const placementPrize = Math.round(tournament.prizePool * share);
  return {
    killPoints,
    placementPrize,
    totalPrize: placementPrize + killPayout,
  };
}

export function validateWalletAction(
  type: 'deposit' | 'withdrawal',
  amount: number,
  winningBalance: number,
  totalBalance: number,
  settings: Pick<AppSettings, 'minDeposit' | 'minWithdrawal' | 'currencySymbol'>
): { ok: boolean; error?: string } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Please enter a valid positive amount.' };
  }
  if (type === 'deposit') {
    if (amount < settings.minDeposit) {
      return {
        ok: false,
        error: `Minimum deposit is ${settings.currencySymbol}${settings.minDeposit}.`,
      };
    }
    if (amount > 100000) {
      return { ok: false, error: `Maximum single deposit is ${settings.currencySymbol}100,000.` };
    }
    return { ok: true };
  }

  if (amount < settings.minWithdrawal) {
    return {
      ok: false,
      error: `Minimum withdrawal is ${settings.currencySymbol}${settings.minWithdrawal}.`,
    };
  }
  if (amount > winningBalance) {
    return {
      ok: false,
      error: `You can only withdraw win money. Win balance available: ${settings.currencySymbol}${winningBalance}.`,
    };
  }
  if (amount > totalBalance) {
    return { ok: false, error: 'Insufficient wallet balance.' };
  }
  return { ok: true };
}

export function buildLeaderboard(users: User[], results: MatchResult[]): LeaderboardEntry[] {
  const pointsByUser = new Map<string, number>();
  for (const r of results) {
    pointsByUser.set(r.userId, (pointsByUser.get(r.userId) || 0) + r.killPoints);
  }

  return users
    .filter((u) => !u.blocked)
    .map((u) => ({
      userId: u.id,
      name: u.name,
      ffUid: u.ffUid,
      ffName: u.ffName,
      avatarUrl: u.avatarUrl,
      verified: u.verified,
      matchesPlayed: u.matchesPlayed,
      matchesWon: u.matchesWon,
      totalKills: u.totalKills,
      totalEarnings: u.totalEarnings,
      points: pointsByUser.get(u.id) ?? u.totalKills * 2 + u.matchesWon * 12,
    }))
    .sort((a, b) => b.totalEarnings - a.totalEarnings || b.points - a.points || b.totalKills - a.totalKills);
}

export function computeAnalyticsSummary(params: {
  users: User[];
  tournaments: Tournament[];
  registrations: Registration[];
  results: MatchResult[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  tickets: SupportTicket[];
  challenges?: Challenge[];
  topupOrders?: TopupOrder[];
  marketOrders?: MarketOrder[];
}): AnalyticsSummary {
  const {
    users,
    tournaments,
    registrations,
    results,
    deposits,
    withdrawals,
    tickets,
    challenges = [],
    topupOrders = [],
    marketOrders = [],
  } = params;
  const totalEntryCollected = registrations
    .filter((r) => r.status === 'joined')
    .reduce((acc, r) => acc + r.paidAmount, 0);
  const totalPrizesDistributed = results
    .filter((r) => r.payoutCredited)
    .reduce((acc, r) => acc + r.prizeWon, 0);
  const totalDepositsApproved = deposits
    .filter((d) => d.status === 'approved')
    .reduce((acc, d) => acc + d.amount, 0);
  const totalWithdrawalsApproved = withdrawals
    .filter((w) => w.status === 'approved')
    .reduce((acc, w) => acc + w.amount, 0);
  const totalTopupRevenue = topupOrders
    .filter((o) => o.status === 'delivered')
    .reduce((acc, o) => acc + o.amount, 0);
  const challengeCommissionRevenue = challenges
    .filter((c) => c.status === 'completed')
    .reduce((acc, c) => acc + Math.max(0, c.entryCoins * 2 - c.winningCoins), 0);

  return {
    totalUsers: users.length,
    activeUsers: users.filter((u) => !u.blocked).length,
    verifiedUsers: users.filter((u) => u.verified).length,
    totalTournaments: tournaments.length,
    liveTournaments: tournaments.filter((t) => t.status === 'live').length,
    upcomingTournaments: tournaments.filter((t) => t.status === 'upcoming').length,
    completedTournaments: tournaments.filter((t) => t.status === 'completed').length,
    totalEntryCollected,
    totalPrizesDistributed,
    totalDepositsApproved,
    totalWithdrawalsApproved,
    pendingDepositsCount: deposits.filter((d) => d.status === 'pending').length,
    pendingWithdrawalsCount: withdrawals.filter((w) => w.status === 'pending').length,
    openTicketsCount: tickets.filter((t) => t.status !== 'resolved').length,
    netPlatformRevenue: totalEntryCollected - totalPrizesDistributed,
    totalTopupRevenue,
    totalTopupOrdersCount: topupOrders.length,
    completedTopupOrdersCount: topupOrders.filter((o) => o.status === 'delivered').length,
    pendingTopupOrdersCount: topupOrders.filter((o) => o.status === 'pending' || o.status === 'processing').length,
    pendingMarketOrdersCount: marketOrders.filter((o) => o.status === 'escrow').length,
    challengeCommissionRevenue,
  };
}
