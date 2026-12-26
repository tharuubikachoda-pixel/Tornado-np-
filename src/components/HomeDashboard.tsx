import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  ChevronRight,
  CreditCard,
  Gamepad2,
  Megaphone,
  Plus,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { formatMoney } from '../lib/api';
import type {
  AppSettings,
  Banner,
  Challenge,
  ChallengeMode,
  GameItem,
  LeaderboardEntry,
  MarketOrder,
  MatchResult,
  Registration,
  TopupOrder,
  TopupPackage,
  Tournament,
  TournamentStatus,
  User,
} from '../shared/types';
import { BannerImg } from './AvatarImg';
import { PWAInstallButton } from './PWAInstallButton';

const isLegacySeedAsset = (url?: string) =>
  Boolean(
    url &&
      (url.startsWith('/src/assets/images/mode_survival_poster') ||
        url.startsWith('/src/assets/images/mode_free_match_poster') ||
        url.startsWith('/src/assets/images/mode_per_kill_poster') ||
        url.startsWith('/src/assets/images/hero_arena_banner') ||
        url.startsWith('/src/assets/images/banner_clash_squad'))
  );

const ARTWORK = {
  survival: '/src/assets/images/mode_survival_blue_1798019052960.jpg',
  freeMatch: '/src/assets/images/mode_free_match_blue_1798019051481.jpg',
  squad: '/src/assets/images/mode_squad_blue_1798019054187.jpg',
  perKill: '/src/assets/images/mode_per_kill_blue_1798019052924.jpg',
  clashWolf: '/src/assets/images/mode_clash_wolf_blue_1798019053653.jpg',
};

export interface TournamentNavPreset {
  status?: 'all' | TournamentStatus;
  feeType?: 'all' | 'free' | 'paid';
  gameMode?: 'all' | 'br' | 'clash_squad';
  teamMode?: 'all' | 'solo' | 'duo' | 'squad';
  onlyPerKill?: boolean;
  gameId?: string;
  challengeMode?: 'all' | ChallengeMode;
  label?: string;
}

interface HomeDashboardProps {
  user: User | null;
  settings: AppSettings;
  banners: Banner[];
  games?: GameItem[];
  tournaments: Tournament[];
  challenges: Challenge[];
  topupPackages: TopupPackage[];
  topupOrders: TopupOrder[];
  marketOrders: MarketOrder[];
  slotCounts: Record<string, number>;
  userRegistrations: Registration[];
  results: MatchResult[];
  leaderboard: LeaderboardEntry[];
  onNavigate: (tab: string, preset?: TournamentNavPreset) => void;
  onSelectTournament: (t: Tournament) => void;
  onOpenAuth: () => void;
}

const DEFAULT_TOURNAMENT_MODES = [
  {
    id: 'survival',
    label: 'Survival',
    image: ARTWORK.survival,
    preset: { gameMode: 'br' as const, feeType: 'paid' as const, label: 'Survival' },
  },
  {
    id: 'free-match',
    label: 'Free Match',
    image: ARTWORK.freeMatch,
    preset: { feeType: 'free' as const, label: 'Free Match' },
  },
  {
    id: 'squad',
    label: 'Squad',
    image: ARTWORK.squad,
    preset: { teamMode: 'squad' as const, label: 'Squad' },
  },
  {
    id: 'per-kill',
    label: 'Per Kill',
    image: ARTWORK.perKill,
    preset: { gameMode: 'br' as const, onlyPerKill: true, label: 'PerKill' },
  },
];

const DEFAULT_CHALLENGE_MODES = [
  {
    id: 'clash-squad',
    label: 'Clash Squad',
    image: ARTWORK.clashWolf,
    preset: { challengeMode: 'clash_squad' as const, label: 'ClashSquad' },
  },
  {
    id: 'lone-wolf',
    label: 'Lone Wolf',
    image: ARTWORK.survival,
    preset: { challengeMode: 'lonewolf' as const, label: 'Lone Wolf' },
  },
];

export const HomeDashboard = memo(function HomeDashboard({
  user,
  settings,
  banners,
  games = [],
  tournaments,
  challenges,
  slotCounts,
  onNavigate,
  onSelectTournament,
  onOpenAuth,
}: HomeDashboardProps) {
  const activeBanners = useMemo(() => {
    const filtered = banners
      .filter(
        (b) =>
          b.active &&
          !b.targetTab?.startsWith('mode:') &&
          !isLegacySeedAsset(b.imageUrl) &&
          !/robox|roblox/i.test(`${b.title} ${b.subtitle} ${b.imageUrl}`)
      )
      .sort((a, b) => a.order - b.order);
    if (filtered.length > 0) return filtered;
    return [
      {
        id: 'default_arena',
        title: `${settings.platformName} Esports`,
        subtitle: '',
        imageUrl: ARTWORK.freeMatch,
        ctaLabel: '',
        targetTab: 'tournaments',
        active: true,
        order: 0,
      },
    ];
  }, [banners, settings.platformName]);

  const [bannerIndex, setBannerIndex] = useState(0);
  const [segment, setSegment] = useState<'tournaments' | 'challenges'>('tournaments');
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (bannerIndex >= activeBanners.length) {
      setBannerIndex(0);
    }
  }, [activeBanners.length, bannerIndex]);

  useEffect(() => {
    if (activeBanners.length <= 1) return;
    const timer = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % activeBanners.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [activeBanners.length]);

  const handleBannerTap = (b: Banner) => {
    const rawLink = (b.linkUrl || '').trim();
    if (rawLink && /^https?:\/\//i.test(rawLink)) {
      window.open(rawLink, '_blank', 'noopener,noreferrer');
      return;
    }
    if (rawLink && rawLink.startsWith('/')) {
      const cleaned = rawLink.replace(/^\/+/, '');
      if (cleaned) onNavigate(cleaned);
      return;
    }
    if (b.targetTab) {
      onNavigate(b.targetTab);
    }
  };

  const liveTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'upcoming' || t.status === 'live').slice(0, 6),
    [tournaments]
  );

  const openChallenges = useMemo(
    () => challenges.filter((c) => c.status === 'open').slice(0, 6),
    [challenges]
  );

  const customTournamentGames = useMemo(
    () =>
      games
        .filter((g) => g.active && (g.gameType === 'tournament' || g.gameType === 'both'))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [games]
  );

  const customChallengeGames = useMemo(
    () =>
      games
        .filter((g) => g.active && (g.gameType === 'challenge' || g.gameType === 'both'))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [games]
  );

  const quickActions = [
    {
      id: 'add-money',
      label: 'Add money',
      icon: CreditCard,
      onClick: () => (user ? onNavigate('wallet-add') : onOpenAuth()),
    },
    {
      id: 'withdraw',
      label: 'Withdraw',
      icon: Banknote,
      onClick: () => (user ? onNavigate('wallet-withdraw') : onOpenAuth()),
    },
    {
      id: 'my-matches',
      label: 'My matches',
      icon: Gamepad2,
      onClick: () => onNavigate('my-matches'),
    },
    {
      id: 'my-challenges',
      label: 'Challenges',
      icon: Swords,
      onClick: () => onNavigate('challenges'),
    },
  ];

  const activeDot = bannerIndex % activeBanners.length;

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Smooth Marquee Notice Ticker (Tornado Np Storm Cyan) */}
      {settings.announcementText && (
        <button
          type="button"
          onClick={() => onNavigate('support')}
          aria-label={settings.announcementText}
          className="w-full rounded-xl bg-[#0C1520] border border-cyan-500/25 px-3 py-2 flex items-center gap-2 overflow-hidden cursor-pointer active:opacity-80"
        >
          <Megaphone className="w-4 h-4 text-cyan-400 shrink-0" />
          <div className="relative flex-1 overflow-hidden">
            <div className="animate-marquee text-xs font-semibold text-slate-100 whitespace-nowrap">
              <span className="pr-10">{settings.announcementText}</span>
              <span className="pr-10" aria-hidden="true">
                {settings.announcementText}
              </span>
            </div>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-cyan-400/75 shrink-0" />
        </button>
      )}

      {/* BIGGER PURE CLEAN Hero Slider Banner (Zero text/button clutter over artwork) */}
      <div className="space-y-2">
        <div
          className="relative w-full rounded-2xl overflow-hidden bg-[#0C1520] border border-cyan-500/25 touch-pan-y"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null || activeBanners.length <= 1) return;
            const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
            if (dx > 40) {
              setBannerIndex((prev) => (prev - 1 + activeBanners.length) % activeBanners.length);
            } else if (dx < -40) {
              setBannerIndex((prev) => (prev + 1) % activeBanners.length);
            }
            touchStartX.current = null;
          }}
        >
          <div
            className="flex transition-transform duration-300 ease-out will-change-transform"
            style={{ transform: `translate3d(-${activeDot * 100}%, 0, 0)` }}
          >
            {activeBanners.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                onClick={() => handleBannerTap(b)}
                aria-label={b.title || `${settings.platformName} banner ${idx + 1}`}
                className="w-full shrink-0 block aspect-[16/9] sm:aspect-[16/7.2] bg-[#0C1520] cursor-pointer overflow-hidden"
              >
                <BannerImg
                  src={b.imageUrl}
                  alt={b.title || `${settings.platformName} banner`}
                  eager={idx === 0}
                  className="w-full h-full object-cover object-center"
                />
              </button>
            ))}
          </div>
        </div>

        {/* Clean subtle dots below the banner */}
        {activeBanners.length > 1 && (
          <div className="flex items-center justify-center gap-1.5">
            {activeBanners.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => setBannerIndex(idx)}
                className={`h-1.5 rounded-full transition-[width,background-color] duration-200 cursor-pointer ${
                  idx === activeDot ? 'w-6 bg-cyan-400' : 'w-1.5 bg-slate-700'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Compact Download App Banner */}
      <PWAInstallButton variant="banner" apkUrl={settings.apkDownloadUrl} />

      {/* Clean 4-Tile Quick Actions */}
      <section aria-label="Quick Actions" className="grid grid-cols-4 gap-2">
        {quickActions.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-cyan-500/20 bg-[#0C1520] active:bg-[#132234] active:scale-[0.97] py-3 px-1 transition-transform duration-100 cursor-pointer min-h-[70px]"
            >
              <Icon className="w-5 h-5 text-cyan-400 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-100 text-center leading-tight truncate w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </section>

      {/* Smooth Segmented Mode Toggle */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <div>
            <h2 className="font-display text-sm font-extrabold uppercase tracking-wide text-white">
              Exclusive Live
            </h2>
            <p className="text-[11px] text-slate-400">
              {segment === 'tournaments' ? 'Choose a tournament game' : 'Choose a 1v1 challenge game'}
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Game Modes"
          className="w-full rounded-xl border border-cyan-500/25 bg-[#0C1520] p-1 grid grid-cols-2 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={segment === 'tournaments'}
            onClick={() => setSegment('tournaments')}
            className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
              segment === 'tournaments'
                ? 'bg-gradient-to-r from-cyan-500 to-sky-500 text-[#060B11]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Trophy className="w-4 h-4 shrink-0" />
            <span>Tournaments</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={segment === 'challenges'}
            onClick={() => setSegment('challenges')}
            className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
              segment === 'challenges'
                ? 'bg-gradient-to-r from-cyan-500 to-sky-500 text-[#060B11]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Swords className="w-4 h-4 shrink-0" />
            <span>Challenges</span>
          </button>
        </div>
      </div>

      {/* Clean 3-Column Square Game Grid (Nepali Adda style) */}
      {segment === 'tournaments' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {customTournamentGames.length > 0
              ? customTournamentGames.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onNavigate('tournaments', { gameId: g.id, label: g.name })}
                    className="flex flex-col items-center gap-1.5 text-center active:scale-[0.96] transition-transform duration-100 cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-2xl overflow-hidden bg-[#0C1520] border border-cyan-500/20">
                      <BannerImg
                        src={g.imageUrl || ARTWORK.survival}
                        alt={g.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-100 leading-tight line-clamp-1 w-full">
                      {g.name}
                    </span>
                  </button>
                ))
              : DEFAULT_TOURNAMENT_MODES.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onNavigate('tournaments', card.preset)}
                    className="flex flex-col items-center gap-1.5 text-center active:scale-[0.96] transition-transform duration-100 cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-2xl overflow-hidden bg-[#0C1520] border border-cyan-500/20">
                      <BannerImg
                        src={card.image}
                        alt={card.label}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-100 leading-tight line-clamp-1 w-full">
                      {card.label}
                    </span>
                  </button>
                ))}
          </div>

          {/* Active Tournaments Preview */}
          <div className="space-y-2.5 pt-1 cv-auto">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-white">
                Live &amp; Upcoming Matches
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('tournaments')}
                className="text-xs font-bold text-cyan-400 cursor-pointer"
              >
                See all
              </button>
            </div>

            {liveTournaments.length === 0 ? (
              <div className="rounded-2xl border border-cyan-500/15 bg-[#0C1520] px-5 py-7 text-center space-y-1">
                <Trophy className="w-6 h-6 text-cyan-400/70 mx-auto" />
                <div className="text-sm font-bold text-white">No live matches right now</div>
                <p className="text-xs text-slate-400">
                  New tournaments posted by admin appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {liveTournaments.map((t) => {
                  const joined = Math.max(slotCounts[t.id] || 0, t.joinedCount || 0);
                  const hasBanner = Boolean(t.bannerUrl && !isLegacySeedAsset(t.bannerUrl));
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTournament(t)}
                      className="rounded-2xl bg-[#0C1520] border border-cyan-500/15 p-3 text-left active:scale-[0.98] transition-transform duration-100 flex items-center gap-3 overflow-hidden cursor-pointer"
                    >
                      <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[#070B14] border border-cyan-500/20 flex items-center justify-center">
                        {hasBanner ? (
                          <BannerImg
                            src={t.bannerUrl}
                            alt={t.title}
                            className="w-full h-full object-cover"
                          />
                        ) : t.gameMode === 'clash_squad' ? (
                          <Swords className="w-5 h-5 text-cyan-400" />
                        ) : (
                          <Trophy className="w-5 h-5 text-cyan-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                          <span
                            className={
                              t.status === 'live' ? 'text-emerald-400' : 'text-cyan-400'
                            }
                          >
                            {t.status}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400 truncate">
                            {t.gameName || t.teamMode}
                          </span>
                        </div>
                        <div className="text-sm font-extrabold text-white truncate">
                          {t.title}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 tabular-nums">
                          <span className="text-amber-300">
                            Prize {formatMoney(t.prizePool, settings.currencySymbol)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Users className="w-3 h-3" />
                            {joined}/{t.maxPlayers}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {customChallengeGames.length > 0
              ? customChallengeGames.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onNavigate('challenges', { gameId: g.id, label: g.name })}
                    className="flex flex-col items-center gap-1.5 text-center active:scale-[0.96] transition-transform duration-100 cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-2xl overflow-hidden bg-[#0C1520] border border-cyan-500/20">
                      <BannerImg
                        src={g.imageUrl || ARTWORK.clashWolf}
                        alt={g.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-100 leading-tight line-clamp-1 w-full">
                      {g.name}
                    </span>
                  </button>
                ))
              : DEFAULT_CHALLENGE_MODES.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onNavigate('challenges', card.preset)}
                    className="flex flex-col items-center gap-1.5 text-center active:scale-[0.96] transition-transform duration-100 cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-2xl overflow-hidden bg-[#0C1520] border border-cyan-500/20">
                      <BannerImg
                        src={card.image}
                        alt={card.label}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-100 leading-tight line-clamp-1 w-full">
                      {card.label}
                    </span>
                  </button>
                ))}
          </div>

          <div className="space-y-2.5 pt-1 cv-auto">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-white">
                Open Challenges
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('challenges')}
                className="inline-flex items-center gap-1 text-xs font-bold text-cyan-400 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create / View all
              </button>
            </div>

            {openChallenges.length === 0 ? (
              <div className="rounded-2xl border border-cyan-500/15 bg-[#0C1520] px-5 py-7 text-center space-y-2">
                <Swords className="w-6 h-6 text-cyan-400/70 mx-auto" />
                <div className="text-sm font-bold text-white">No open challenges yet</div>
                <p className="text-xs text-slate-400">
                  Be the first to host a Clash Squad or Lone Wolf challenge.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('challenges')}
                  className="mt-1 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-bold text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Post Challenge
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {openChallenges.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      onNavigate(
                        'challenges',
                        c.gameId ? { gameId: c.gameId } : { challengeMode: c.mode }
                      )
                    }
                    className="rounded-2xl bg-[#0C1520] border border-cyan-500/15 p-3.5 text-left active:scale-[0.98] transition-transform duration-100 space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="uppercase text-cyan-400 truncate">
                        {c.gameName || (c.mode === 'lonewolf' ? 'Lone Wolf' : 'Clash Squad')} ·{' '}
                        {c.teamLabel}
                      </span>
                      <span className="text-slate-400 shrink-0">{c.rounds}R</span>
                    </div>
                    <div className="text-sm font-extrabold text-white truncate">
                      {c.creatorName}
                    </div>
                    <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                      <span className="text-slate-300">
                        Entry {formatMoney(c.entryCoins, settings.currencySymbol)}
                      </span>
                      <span className="text-emerald-400">
                        Win {formatMoney(c.winningCoins, settings.currencySymbol)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
