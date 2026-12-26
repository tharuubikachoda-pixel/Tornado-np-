import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeaderboard,
  calculateChallengeWinning,
  calculateDiamondsPrice,
  calculateEntryDiscount,
  calculateEscrowPayout,
  calculateMatchPayout,
  canAcceptChallenge,
  canBuyMarketListing,
  canJoinTournament,
  canPurchaseTopup,
  computeAnalyticsSummary,
  deductBalanceSplit,
  filterTournaments,
  getChallengeTeamSizes,
  parseDiamondRateList,
  parsePartnerUids,
  validateChallengeReport,
  validateWalletAction,
} from './rules';
import type { Challenge, MarketListing, PromoCode, Registration, TopupPackage, Tournament, User } from './types';

const sampleUser: User = {
  id: 'u1',
  name: 'Arjun Mehta',
  email: 'arjun@booyah.gg',
  phone: '9876543210',
  ffUid: '2489104421',
  ffName: 'IND_ViperX',
  avatarUrl: '/avatar.jpg',
  bio: 'Rusher',
  depositBalance: 100,
  winningBalance: 200,
  verified: true,
  blocked: false,
  referralCode: 'VIPER100',
  referredBy: null,
  matchesPlayed: 12,
  matchesWon: 3,
  totalKills: 45,
  totalEarnings: 1450,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const sampleTournament: Tournament = {
  id: 't1',
  title: 'Bermuda Solo Rush',
  status: 'upcoming',
  feeType: 'paid',
  teamMode: 'solo',
  gameMode: 'br',
  entryFee: 50,
  prizePool: 1000,
  perKillReward: 15,
  maxPlayers: 48,
  mapName: 'Bermuda',
  scheduledAt: '2026-12-01T18:00:00.000Z',
  roomId: '',
  roomPassword: '',
  roomPublished: false,
  rulesSummary: 'Standard BR rules',
  bannerUrl: '/banner.jpg',
  resultsPublished: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

test('filterTournaments filters across status, feeType, teamMode, gameMode, and search', () => {
  const list: Tournament[] = [
    sampleTournament,
    {
      ...sampleTournament,
      id: 't2',
      title: 'Clash Squad Free Cup',
      status: 'live',
      feeType: 'free',
      entryFee: 0,
      teamMode: 'squad',
      gameMode: 'clash_squad',
      mapName: 'Bermuda Remastered',
    },
  ];

  assert.equal(
    filterTournaments(list, {
      status: 'live',
      feeType: 'free',
      teamMode: 'squad',
      gameMode: 'clash_squad',
      search: 'clash',
    }).length,
    1
  );

  assert.equal(
    filterTournaments(list, {
      status: 'upcoming',
      feeType: 'free',
      teamMode: 'all',
      gameMode: 'all',
      search: '',
    }).length,
    0
  );
});

test('calculateEntryDiscount validates active entry_discount promo codes', () => {
  const promo: PromoCode = {
    id: 'p1',
    code: 'FIRST10',
    discountType: 'entry_discount',
    value: 15,
    maxUses: 100,
    usedCount: 5,
    active: true,
    expiresAt: '2027-01-01T00:00:00.000Z',
  };
  const res = calculateEntryDiscount(50, promo, '2026-11-24T00:00:00.000Z');
  assert.equal(res.valid, true);
  assert.equal(res.discount, 15);
  assert.equal(res.finalFee, 35);

  const expired = calculateEntryDiscount(50, { ...promo, expiresAt: '2025-01-01T00:00:00.000Z' }, '2026-11-24T00:00:00.000Z');
  assert.equal(expired.valid, false);
});

test('canJoinTournament enforces status, duplicates, capacity, and balance', () => {
  const ok = canJoinTournament({
    tournament: sampleTournament,
    user: sampleUser,
    registrations: [],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.nextSlot, 1);

  const duplicateReg: Registration = {
    id: 'r1',
    tournamentId: 't1',
    userId: 'u1',
    slotNumber: 1,
    ffUid: '2489104421',
    ffName: 'IND_ViperX',
    teamName: 'IND_ViperX',
    partnerNames: [],
    paidAmount: 50,
    promoCodeUsed: null,
    status: 'joined',
    joinedAt: '2026-01-01T00:00:00.000Z',
  };

  const dup = canJoinTournament({
    tournament: sampleTournament,
    user: sampleUser,
    registrations: [duplicateReg],
  });
  assert.equal(dup.ok, false);

  const lowBal = canJoinTournament({
    tournament: sampleTournament,
    user: { ...sampleUser, depositBalance: 10, winningBalance: 10 },
    registrations: [],
  });
  assert.equal(lowBal.ok, false);
});

test('deductBalanceSplit spends depositBalance first then winningBalance', () => {
  const split = deductBalanceSplit({ depositBalance: 30, winningBalance: 100 }, 50);
  assert.equal(split.depositBalance, 0);
  assert.equal(split.winningBalance, 80);
});

test('calculateMatchPayout computes placement share and kill bonus', () => {
  const p1 = calculateMatchPayout(1, 6, { prizePool: 1000, perKillReward: 15 });
  assert.equal(p1.placementPrize, 500);
  assert.equal(p1.totalPrize, 590);
  assert.equal(p1.killPoints, 24);
});

test('validateWalletAction checks min deposit, min withdrawal, and winning balance only rule', () => {
  const settings = { minDeposit: 20, minWithdrawal: 50, currencySymbol: 'Rs. ' };
  assert.equal(validateWalletAction('deposit', 10, 100, 100, settings).ok, false);
  assert.equal(validateWalletAction('deposit', 100, 100, 100, settings).ok, true);
  assert.equal(validateWalletAction('withdrawal', 30, 100, 100, settings).ok, false);
  assert.equal(validateWalletAction('withdrawal', 150, 100, 200, settings).ok, false);
  assert.equal(validateWalletAction('withdrawal', 80, 100, 100, settings).ok, true);
});

test('calculateChallengeWinning and canAcceptChallenge enforce valid 1v1 challenge flow', () => {
  assert.equal(calculateChallengeWinning(30), 54);
  const openChallenge: Challenge = {
    id: 'ch_1',
    mode: 'lonewolf',
    teamLabel: '1v1',
    creatorId: 'other_user',
    creatorName: 'bid_10760',
    creatorUid: '1940228715',
    opponentId: null,
    opponentName: null,
    opponentUid: null,
    entryCoins: 30,
    winningCoins: 54,
    rounds: 9,
    throwableLimit: 'Yes',
    characterSkill: 'Yes',
    headshotMode: 'No',
    gunAttribute: 'No',
    status: 'open',
    roomPublished: false,
    winnerId: null,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(canAcceptChallenge({ challenge: openChallenge, user: sampleUser }).ok, true);
  assert.equal(canAcceptChallenge({ challenge: { ...openChallenge, creatorId: 'u1' }, user: sampleUser }).ok, false);
  assert.equal(
    canAcceptChallenge({
      challenge: openChallenge,
      user: { ...sampleUser, depositBalance: 5, winningBalance: 5 },
    }).ok,
    false
  );
});

test('buildLeaderboard and computeAnalyticsSummary produce accurate aggregates', () => {
  const lb = buildLeaderboard([sampleUser], []);
  assert.equal(lb.length, 1);
  assert.equal(lb[0].userId, 'u1');

  const analytics = computeAnalyticsSummary({
    users: [sampleUser],
    tournaments: [sampleTournament],
    registrations: [],
    results: [],
    deposits: [],
    withdrawals: [],
    tickets: [],
  });
  assert.equal(analytics.totalUsers, 1);
  assert.equal(analytics.upcomingTournaments, 1);
  assert.equal(analytics.totalTopupRevenue, 0);
});

test('canPurchaseTopup and canBuyMarketListing enforce balance, status, UID, and self-buy rules', () => {
  const pkg: TopupPackage = {
    id: 'pkg_115',
    title: '115 Diamonds',
    diamonds: 115,
    bonusLabel: '+15 Bonus',
    price: 150,
    badge: 'Popular',
    active: true,
    order: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(canPurchaseTopup({ pkg, user: sampleUser, ffUid: '2489104421' }).ok, true);
  assert.equal(canPurchaseTopup({ pkg, user: sampleUser, ffUid: '123' }).ok, false);
  assert.equal(canPurchaseTopup({ pkg: { ...pkg, price: 999 }, user: sampleUser, ffUid: '2489104421' }).ok, false);

  const listing: MarketListing = {
    id: 'ml_1',
    title: 'Lvl 72 Cobra MP40 ID',
    ffLevel: 72,
    rankTier: 'Heroic',
    evoGuns: 'Cobra MP40 Max, Draco AK',
    uidMasked: '1940****15',
    price: 250,
    sellerId: 'other_seller',
    sellerName: 'NP_KiranX',
    status: 'available',
    imageUrl: '/hero.jpg',
    description: 'Verified full access',
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(canBuyMarketListing({ listing, user: sampleUser, buyerContact: '9800000000' }).ok, true);
  assert.equal(canBuyMarketListing({ listing: { ...listing, sellerId: 'u1' }, user: sampleUser, buyerContact: '9800000000' }).ok, false);
  assert.equal(canBuyMarketListing({ listing, user: sampleUser, buyerContact: '12' }).ok, false);
});

test('getChallengeTeamSizes, validateChallengeReport, and parsePartnerUids enforce challenge rules', () => {
  assert.deepEqual(getChallengeTeamSizes('lonewolf'), ['1v1', '2v2']);
  assert.deepEqual(getChallengeTeamSizes('clash_squad'), ['1v1', '2v2', '3v3', '4v4']);

  assert.equal(validateChallengeReport({ outcome: 'loss' }).ok, true);
  assert.equal(validateChallengeReport({ outcome: 'win' }).ok, false);
  assert.equal(
    validateChallengeReport({
      outcome: 'win',
      victoryProofUrl: 'data:image/jpeg;base64,abc',
    }).ok,
    true
  );
  assert.equal(
    validateChallengeReport({
      outcome: 'win',
      historyProofUrl: 'data:image/jpeg;base64,def',
    }).ok,
    true
  );
  assert.equal(
    validateChallengeReport({
      outcome: 'win',
      victoryProofUrl: 'data:image/jpeg;base64,abc',
      historyProofUrl: 'data:image/jpeg;base64,def',
    }).ok,
    true
  );

  assert.deepEqual(parsePartnerUids('123456, 987654321 12 44556677 88990011'), [
    '123456',
    '987654321',
    '44556677',
  ]);
});

test('calculateDiamondsPrice and calculateEscrowPayout apply custom rate and flat Rs. 50 commission', () => {
  assert.equal(calculateDiamondsPrice(100, 125), 125);
  assert.equal(calculateDiamondsPrice(200, 130), 260);
  assert.equal(calculateDiamondsPrice(50, 120), 60);

  const deal = calculateEscrowPayout(2400, 50);
  assert.equal(deal.commission, 50);
  assert.equal(deal.sellerPayout, 2350);

  const smallDeal = calculateEscrowPayout(40, 50);
  assert.equal(smallDeal.commission, 40);
  assert.equal(smallDeal.sellerPayout, 0);
});

test('parseDiamondRateList parses bulk packs, memberships, Nepali lines, and matches existing packages', () => {
  const existing: TopupPackage[] = [
    {
      id: 'pkg_25',
      title: '25 Diamonds',
      diamonds: 25,
      bonusLabel: 'Fast UID Topup',
      price: 35,
      badge: 'Topup',
      active: true,
      order: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'pkg_weekly',
      title: 'Weekly Membership',
      diamonds: 450,
      bonusLabel: 'Daily + Instant',
      price: 270,
      badge: 'Membership',
      active: true,
      order: 2,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const input = [
    '# Example rate list',
    '25 Diamond = Rs 30',
    '115 Diamonds - 135 (+15 Bonus)',
    'Weekly 280',
    'Monthly 1140',
    '500 diamond ko Rs 600 banhaideu',
  ].join('\n');

  const parsed = parseDiamondRateList(input, existing);
  assert.equal(parsed.length, 5);

  assert.equal(parsed[0].action, 'update');
  assert.equal(parsed[0].matchedPackageId, 'pkg_25');
  assert.equal(parsed[0].previousPrice, 35);
  assert.equal(parsed[0].price, 30);

  assert.equal(parsed[1].action, 'create');
  assert.equal(parsed[1].diamonds, 115);
  assert.equal(parsed[1].price, 135);
  assert.equal(parsed[1].bonusLabel, '+15 Bonus');

  assert.equal(parsed[2].action, 'update');
  assert.equal(parsed[2].matchedPackageId, 'pkg_weekly');
  assert.equal(parsed[2].price, 280);

  assert.equal(parsed[3].action, 'create');
  assert.equal(parsed[3].title, 'Monthly Membership');
  assert.equal(parsed[3].price, 1140);

  assert.equal(parsed[4].action, 'create');
  assert.equal(parsed[4].diamonds, 500);
  assert.equal(parsed[4].price, 600);
});
