import { useMemo, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Gamepad2,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  adminDeleteGame,
  adminSaveGame,
  adminToggleGameActive,
} from '../../lib/firestoreService';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import type {
  Challenge,
  ChallengeRoomSetting,
  GameItem,
  GameType,
  Tournament,
} from '../../shared/types';

interface AdminGamesTabProps {
  games: GameItem[];
  tournaments: Tournament[];
  challenges: Challenge[];
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const DEFAULT_CS_SETTINGS: ChallengeRoomSetting[] = [
  { id: 'team_size', label: 'Team Size', options: ['1v1', '2v2', '3v3', '4v4'] },
  { id: 'throwable', label: 'Throwable Limit', options: ['Yes', 'No'] },
  { id: 'headshot', label: 'Headshot Mode', options: ['Yes', 'No'] },
  { id: 'gun_attr', label: 'Gun Attribute', options: ['Yes', 'No'] },
  { id: 'room_coins', label: 'Room Coins', options: ['Default', '9980'] },
  { id: 'char_skill', label: 'Character Skill', options: ['Yes', 'No'] },
];

function makeSettingId(): string {
  return `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function AdminGamesTab({
  games,
  tournaments,
  challenges,
  onNotify,
  onError,
}: AdminGamesTabProps) {
  const [view, setView] = useState<'list' | 'form'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [joinFieldLabel, setJoinFieldLabel] = useState('In-game name');
  const [imageUrl, setImageUrl] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [gameType, setGameType] = useState<GameType>('tournament');
  const [challengeSettings, setChallengeSettings] = useState<ChallengeRoomSetting[]>([]);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setJoinFieldLabel('In-game name');
    setImageUrl('');
    setSortOrder('0');
    setActive(true);
    setGameType('tournament');
    setChallengeSettings([]);
    setCollapsedIds({});
  };

  const openCreateForm = () => {
    resetForm();
    setView('form');
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError('Please choose a JPG, PNG, or WebP image file.');
      return;
    }
    try {
      const compressed = await compressImageFileToDataUrl(file, 480, 0.72);
      setImageUrl(compressed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const onFileInput = async (e: ChangeEvent<HTMLInputElement>) => {
    await handleFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    await handleFile(e.dataTransfer.files?.[0]);
  };

  // Challenge Room Settings Helpers
  const addSetting = () => {
    if (challengeSettings.length >= 12) {
      onError('Maximum 12 challenge room settings allowed per game.');
      return;
    }
    const id = makeSettingId();
    setChallengeSettings((prev) => [...prev, { id, label: '', options: ['', ''] }]);
    setCollapsedIds((prev) => ({ ...prev, [id]: false }));
  };

  const loadDefaultPreset = () => {
    setChallengeSettings(
      DEFAULT_CS_SETTINGS.map((s) => ({ ...s, id: `${s.id}_${Math.random().toString(36).slice(2, 4)}`, options: [...s.options] }))
    );
    setCollapsedIds({});
  };

  const removeSetting = (id: string) => {
    setChallengeSettings((prev) => prev.filter((s) => s.id !== id));
  };

  const moveSetting = (idx: number, dir: -1 | 1) => {
    setChallengeSettings((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const updateSettingLabel = (id: string, label: string) => {
    setChallengeSettings((prev) => prev.map((s) => (s.id === id ? { ...s, label } : s)));
  };

  const updateOptionValue = (settingId: string, optIdx: number, val: string) => {
    setChallengeSettings((prev) =>
      prev.map((s) => {
        if (s.id !== settingId) return s;
        const options = [...s.options];
        options[optIdx] = val;
        return { ...s, options };
      })
    );
  };

  const addOption = (settingId: string) => {
    setChallengeSettings((prev) =>
      prev.map((s) => {
        if (s.id !== settingId || s.options.length >= 5) return s;
        return { ...s, options: [...s.options, ''] };
      })
    );
  };

  const removeOption = (settingId: string, optIdx: number) => {
    setChallengeSettings((prev) =>
      prev.map((s) => {
        if (s.id !== settingId || s.options.length <= 2) return s;
        return { ...s, options: s.options.filter((_, i) => i !== optIdx) };
      })
    );
  };

  const moveOption = (settingId: string, optIdx: number, dir: -1 | 1) => {
    setChallengeSettings((prev) =>
      prev.map((s) => {
        if (s.id !== settingId) return s;
        const target = optIdx + dir;
        if (target < 0 || target >= s.options.length) return s;
        const options = [...s.options];
        [options[optIdx], options[target]] = [options[target], options[optIdx]];
        return { ...s, options };
      })
    );
  };

  const getDuplicateIndices = (options: string[]): Set<number> => {
    const seen = new Map<string, number[]>();
    options.forEach((raw, idx) => {
      const key = raw.trim().toLowerCase();
      if (!key) return;
      const arr = seen.get(key) || [];
      arr.push(idx);
      seen.set(key, arr);
    });
    const dupes = new Set<number>();
    seen.forEach((idxs) => {
      if (idxs.length > 1) idxs.forEach((i) => dupes.add(i));
    });
    return dupes;
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const s of challengeSettings) next[s.id] = true;
    setCollapsedIds(next);
  };

  const expandAll = () => {
    setCollapsedIds({});
  };

  const saveGame = async (createAnother: boolean) => {
    if (!name.trim()) {
      onError('Please enter a game name.');
      return;
    }

    const usesChallengeSettings = gameType === 'challenge' || gameType === 'both';
    let cleanedSettings: ChallengeRoomSetting[] = [];
    if (usesChallengeSettings && challengeSettings.length > 0) {
      for (const s of challengeSettings) {
        const label = s.label.trim();
        const nonEmptyOptions = s.options.map((o) => o.trim()).filter(Boolean);
        // Skip completely empty newly-added draft rows cleanly
        if (!label && nonEmptyOptions.length === 0) continue;
        if (!label) {
          onError('Every challenge room setting needs a name (or delete the empty card).');
          return;
        }
        if (nonEmptyOptions.length < 2) {
          onError(`Setting "${label}" needs at least 2 options.`);
          return;
        }
        const uniqueLower = new Set(nonEmptyOptions.map((o) => o.toLowerCase()));
        if (uniqueLower.size !== nonEmptyOptions.length) {
          onError(`Setting "${label}" has duplicate option values. Please fix duplicates first.`);
          return;
        }
        cleanedSettings.push({
          id: s.id || makeSettingId(),
          label: label.slice(0, 50),
          options: nonEmptyOptions.slice(0, 5),
        });
      }
    }

    setSaving(true);
    try {
      await adminSaveGame(editingId, {
        name: name.trim(),
        joinFieldLabel: joinFieldLabel.trim() || 'In-game name',
        imageUrl,
        sortOrder: Number(sortOrder) || 0,
        active,
        gameType,
        challengeSettings: cleanedSettings,
      });
      // Immediately clean empty draft rows out of UI state after saving
      setChallengeSettings(cleanedSettings);
      onNotify(
        editingId
          ? `Game "${name.trim()}" updated.`
          : `Game "${name.trim()}" added to the app!`
      );
      if (createAnother) {
        setEditingId(null);
        setName('');
        setJoinFieldLabel('In-game name');
        setImageUrl('');
        setSortOrder(String((Number(sortOrder) || 0) + 1));
        setActive(true);
        setChallengeSettings([]);
      } else {
        resetForm();
        setView('list');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save game.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await saveGame(false);
  };

  const startEdit = (game: GameItem) => {
    setEditingId(game.id);
    setName(game.name);
    setJoinFieldLabel(game.joinFieldLabel || 'In-game name');
    setImageUrl(game.imageUrl || '');
    setSortOrder(String(game.sortOrder ?? 0));
    setActive(game.active);
    setGameType(game.gameType);
    setChallengeSettings(
      game.challengeSettings && game.challengeSettings.length > 0
        ? game.challengeSettings.map((s) => ({ ...s, options: [...s.options] }))
        : []
    );
    setCollapsedIds({});
    setView('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (game: GameItem) => {
    const usedInT = tournaments.filter((t) => t.gameId === game.id).length;
    const usedInC = challenges.filter((c) => c.gameId === game.id).length;
    if (usedInT > 0 || usedInC > 0) {
      onError(
        `Cannot delete "${game.name}" because it has ${usedInT} tournament(s) and ${usedInC} challenge(s). Toggle "Shown in the app" off instead.`
      );
      return;
    }
    try {
      await adminDeleteGame(game.id);
      if (editingId === game.id) {
        resetForm();
        setView('list');
      }
      onNotify(`Deleted "${game.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete game.');
    }
  };

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...games]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter(
        (g) =>
          !q ||
          g.name.toLowerCase().includes(q) ||
          g.joinFieldLabel.toLowerCase().includes(q)
      );
  }, [games, searchQuery]);

  if (view === 'form') {
    const showChallengeSettings = gameType === 'challenge' || gameType === 'both';

    return (
      <div className="space-y-5 max-w-2xl">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#0C1520] border border-cyan-500/20 p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Gamepad2 className="w-5 h-5 text-cyan-400" />
                {editingId ? 'Edit Game' : 'Create Game'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                New games appear under Tournaments and/or 1v1 Challenges automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setView('list');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Back
            </button>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-200">
                Name <span className="text-rose-400">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Survival, Clash Squad, Lone Wolf, Per Kill"
                className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-200">
                What players enter when joining <span className="text-rose-400">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={60}
                value={joinFieldLabel}
                onChange={(e) => setJoinFieldLabel(e.target.value)}
                placeholder="In-game name"
                className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-200 block">Image</span>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
                  dragging
                    ? 'border-cyan-400 bg-cyan-500/10'
                    : 'border-white/15 bg-[#060B11]'
                }`}
              >
                {imageUrl ? (
                  <div className="relative inline-block">
                    <img
                      src={imageUrl}
                      alt={name || 'Game preview'}
                      className="w-32 h-32 object-cover rounded-xl border border-white/10 mx-auto"
                    />
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      aria-label="Remove game image"
                      className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Upload className="w-5 h-5 text-slate-400" />
                    <div className="text-sm text-slate-300">
                      Drag &amp; Drop your files or{' '}
                      <label className="text-cyan-400 font-bold cursor-pointer hover:underline">
                        Browse
                        <input
                          type="file"
                          accept="image/*"
                          onChange={onFileInput}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Square artwork works best for the 3-column Home grid.
                    </p>
                  </div>
                )}
                {imageUrl && (
                  <div className="mt-3">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer">
                      <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                      Change image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={onFileInput}
                        className="sr-only"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-200">Sort order</span>
              <input
                type="number"
                min={0}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full sm:w-44 rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white font-mono"
              />
            </label>

            {/* Toggle switch */}
            <div className="flex items-start gap-3 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => setActive((v) => !v)}
                className={`relative mt-0.5 w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                  active ? 'bg-cyan-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    active ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
              <div>
                <div className="text-sm font-bold text-white">Shown in the app</div>
                <p className="text-xs text-slate-400">
                  Switch off to hide a game. Games with matches or challenges cannot be deleted.
                </p>
              </div>
            </div>

            {/* Game type selector */}
            <div className="space-y-2 pt-1">
              <span className="text-xs font-bold text-slate-200 block">
                Game type <span className="text-rose-400">*</span>
              </span>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setGameType('challenge')}
                  className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                    gameType === 'challenge'
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-[#060B11] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <Swords
                    className={`w-4 h-4 shrink-0 ${
                      gameType === 'challenge' ? 'text-cyan-400' : 'text-slate-400'
                    }`}
                  />
                  <span>1v1 challenges (players create and accept)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setGameType('tournament')}
                  className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                    gameType === 'tournament'
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-[#060B11] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <Trophy
                    className={`w-4 h-4 shrink-0 ${
                      gameType === 'tournament' ? 'text-cyan-400' : 'text-slate-400'
                    }`}
                  />
                  <span>Tournaments (you create matches)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setGameType('both')}
                  className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                    gameType === 'both'
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-[#060B11] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      gameType === 'both' ? 'text-cyan-400' : 'text-slate-400'
                    }`}
                  />
                  <span>Both (Tournaments &amp; 1v1 challenges)</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                A game is used for tournaments, for 1v1 challenges, or both.
              </p>
            </div>

            {/* Challenge Room Settings Builder (matching Video 2) */}
            {showChallengeSettings && (
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white">Challenge room settings</h3>
                    <p className="text-[11px] text-slate-400">
                      What a player chooses when creating a challenge, e.g. &quot;Character skill&quot; with Yes / No.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {challengeSettings.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={collapseAll}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          Collapse all
                        </button>
                        <button
                          type="button"
                          onClick={expandAll}
                          className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          Expand all
                        </button>
                      </>
                    )}
                    {challengeSettings.length === 0 && (
                      <button
                        type="button"
                        onClick={loadDefaultPreset}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 hover:bg-cyan-500/25 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        Load CS Preset
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {challengeSettings.map((setting, sIdx) => {
                    const isCollapsed = Boolean(collapsedIds[setting.id]);
                    const dupes = getDuplicateIndices(setting.options);
                    return (
                      <div
                        key={setting.id}
                        className="rounded-xl bg-[#060B11] border border-white/10 overflow-hidden"
                      >
                        {/* Card header */}
                        <div className="px-3.5 py-2.5 bg-[#09111B] border-b border-white/5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => moveSetting(sIdx, -1)}
                              disabled={sIdx === 0}
                              aria-label="Move setting up"
                              className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSetting(sIdx, 1)}
                              disabled={sIdx === challengeSettings.length - 1}
                              aria-label="Move setting down"
                              className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-extrabold text-white truncate">
                              {setting.label.trim() || `Setting #${sIdx + 1}`}
                            </span>
                            {dupes.size > 0 && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                                Duplicate
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => removeSetting(setting.id)}
                              aria-label={`Delete setting ${setting.label || sIdx + 1}`}
                              className="p-1 rounded text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedIds((prev) => ({
                                  ...prev,
                                  [setting.id]: !prev[setting.id],
                                }))
                              }
                              aria-label={isCollapsed ? 'Expand setting' : 'Collapse setting'}
                              className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                            >
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronUp className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Card body */}
                        {!isCollapsed && (
                          <div className="p-3.5 space-y-3">
                            <label className="block space-y-1">
                              <span className="text-xs font-bold text-slate-300">
                                Setting <span className="text-rose-400">*</span>
                              </span>
                              <input
                                type="text"
                                maxLength={50}
                                value={setting.label}
                                onChange={(e) => updateSettingLabel(setting.id, e.target.value)}
                                placeholder="e.g. Character Skill, Throwable Limit, Room Coins"
                                className="w-full rounded-lg bg-[#0C1520] border border-white/10 focus:border-cyan-400 focus:outline-none px-3 py-2 text-sm text-white placeholder:text-slate-500"
                              />
                            </label>

                            <div className="space-y-2">
                              <span className="text-xs font-bold text-slate-300 block">
                                Options (2 to 5)
                              </span>
                              {setting.options.map((opt, oIdx) => {
                                const isDupe = dupes.has(oIdx);
                                return (
                                  <div key={oIdx} className="space-y-1">
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        maxLength={40}
                                        value={opt}
                                        onChange={(e) =>
                                          updateOptionValue(setting.id, oIdx, e.target.value)
                                        }
                                        placeholder={`Option ${oIdx + 1}`}
                                        className={`flex-1 rounded-lg bg-[#0C1520] border focus:outline-none px-3 py-2 text-sm text-white placeholder:text-slate-500 ${
                                          isDupe
                                            ? 'border-rose-500 focus:border-rose-400'
                                            : 'border-white/10 focus:border-cyan-400'
                                        }`}
                                      />
                                      <button
                                        type="button"
                                        disabled={oIdx === 0}
                                        onClick={() => moveOption(setting.id, oIdx, -1)}
                                        aria-label="Move option up"
                                        className="p-2 rounded-lg bg-slate-800/80 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={oIdx === setting.options.length - 1}
                                        onClick={() => moveOption(setting.id, oIdx, 1)}
                                        aria-label="Move option down"
                                        className="p-2 rounded-lg bg-slate-800/80 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={setting.options.length <= 2}
                                        onClick={() => removeOption(setting.id, oIdx)}
                                        aria-label="Remove option"
                                        className="p-2 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 disabled:opacity-30 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    {isDupe && (
                                      <p className="text-[11px] font-semibold text-rose-400 pl-1">
                                        This value field has a duplicate value.
                                      </p>
                                    )}
                                  </div>
                                );
                              })}

                              {setting.options.length < 5 && (
                                <button
                                  type="button"
                                  onClick={() => addOption(setting.id)}
                                  className="w-full py-2 rounded-lg bg-[#0C1520] hover:bg-cyan-500/10 border border-dashed border-white/15 hover:border-cyan-400/40 text-xs font-bold text-slate-200 cursor-pointer"
                                >
                                  Add to options (2 to 5)
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={addSetting}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-cyan-400" />
                    Add setting
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 hover:from-cyan-400 hover:to-sky-300 text-[#060B11] text-sm font-extrabold transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Create'}
            </button>
            {!editingId && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveGame(true)}
                className="min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Create &amp; create another
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                resetForm();
                setView('list');
              }}
              className="min-h-[42px] px-4 py-2.5 rounded-xl bg-transparent hover:bg-white/5 border border-white/10 text-slate-300 text-sm font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white">Games</h2>
          <p className="text-xs text-slate-400">
            Manage tournament &amp; 1v1 challenge cards and custom room settings.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 hover:from-cyan-400 hover:to-sky-300 text-[#060B11] text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New game
        </button>
      </div>

      <div className="rounded-2xl bg-[#0C1520] border border-cyan-500/20 overflow-hidden">
        <div className="p-3.5 border-b border-white/10 flex items-center gap-2">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search games"
              className="w-full rounded-xl bg-[#060B11] border border-white/10 focus:border-cyan-400 focus:outline-none pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        {filteredGames.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400 space-y-2">
            <div>No games found.</div>
            {games.length === 0 && (
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-[#060B11] text-xs font-extrabold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create your first game
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#060B11] text-xs font-semibold text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Players enter</th>
                  <th className="py-3 px-4 text-center">Shown</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-center">Settings</th>
                  <th className="py-3 px-4 text-right">Order</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredGames.map((g) => (
                  <tr key={g.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-[140px]">
                        <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#060B11] border border-white/10 shrink-0 flex items-center justify-center">
                          {g.imageUrl ? (
                            <img src={g.imageUrl} alt={g.name} className="w-full h-full object-cover" />
                          ) : (
                            <Gamepad2 className="w-4 h-4 text-cyan-400" />
                          )}
                        </div>
                        <span className="font-bold text-white truncate">{g.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300 text-xs whitespace-nowrap">
                      {g.joinFieldLabel}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          adminToggleGameActive(g)
                            .then(() =>
                              onNotify(`"${g.name}" is now ${g.active ? 'hidden' : 'shown'}.`)
                            )
                            .catch((err) => onError(err instanceof Error ? err.message : String(err)))
                        }
                        aria-label={`Toggle visibility for ${g.name}`}
                        className="inline-flex items-center justify-center cursor-pointer"
                      >
                        {g.active ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : (
                          <XCircle className="w-5 h-5 text-rose-400" />
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                          g.gameType === 'challenge'
                            ? 'bg-amber-500/15 border-amber-400/30 text-amber-300'
                            : g.gameType === 'both'
                              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                              : 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
                        }`}
                      >
                        {g.gameType === 'challenge'
                          ? '1v1 challenges'
                          : g.gameType === 'both'
                            ? 'Both'
                            : 'Tournaments'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center text-xs text-slate-300 font-mono">
                      {g.challengeSettings?.length ? g.challengeSettings.length : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-300">
                      {g.sortOrder}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(g)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(g)}
                          aria-label={`Delete ${g.name}`}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
