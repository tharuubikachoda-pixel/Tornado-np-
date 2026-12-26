import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Eye,
  ImagePlus,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Wallet,
} from 'lucide-react';
import { adminSaveSettings } from '../../lib/firestoreService';
import { extractThemeFromPhoto } from '../../lib/photoThemeExtractor';
import {
  applyThemeToDocument,
  DEFAULT_THEME_CONFIG,
  parseCustomThemeJson,
  sanitizeThemeConfig,
  serializeThemeConfig,
} from '../../lib/themeEngine';
import type {
  AppSettings,
  CustomThemeConfig,
  ThemeFontDisplay,
  ThemeRadius,
} from '../../shared/types';

interface AdminAIDesignerTabProps {
  settings: AppSettings;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const FONT_OPTIONS: ThemeFontDisplay[] = [
  'Outfit',
  'Space Grotesk',
  'Rajdhani',
  'Orbitron',
  'Plus Jakarta Sans',
];

const RADIUS_OPTIONS: Array<{ id: ThemeRadius; label: string }> = [
  { id: 'sharp', label: 'Sharp' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'pill', label: 'Pill' },
];

const COLOR_FIELDS: Array<{ key: keyof Pick<CustomThemeConfig, 'bg' | 'surface' | 'surfaceAlt' | 'primary' | 'primaryHover' | 'onPrimary' | 'text' | 'muted' | 'border'>; label: string }> = [
  { key: 'bg', label: 'Background' },
  { key: 'surface', label: 'Card / Header' },
  { key: 'surfaceAlt', label: 'Input / Chip' },
  { key: 'primary', label: 'Primary Color' },
  { key: 'primaryHover', label: 'Hover / Glow' },
  { key: 'onPrimary', label: 'Button Text' },
  { key: 'text', label: 'Main Text' },
  { key: 'muted', label: 'Muted Text' },
  { key: 'border', label: 'Border' },
];

async function compressPhotoForAI(file: File): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    return { dataUrl, base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function AdminAIDesignerTab({ settings, onNotice, onError }: AdminAIDesignerTabProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentSavedTheme = useMemo(
    () => parseCustomThemeJson(settings.customThemeJson),
    [settings.customThemeJson]
  );

  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoMimeType, setPhotoMimeType] = useState('image/jpeg');
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewActive, setPreviewActive] = useState(false);
  const [draftTheme, setDraftTheme] = useState<CustomThemeConfig>(
    () => currentSavedTheme || DEFAULT_THEME_CONFIG
  );

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError('Please choose a PNG, JPG, or WebP photo.');
      return;
    }
    try {
      const compressed = await compressPhotoForAI(file);
      setPhotoDataUrl(compressed.dataUrl);
      setPhotoBase64(compressed.base64);
      setPhotoMimeType(compressed.mimeType);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load photo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerate = async () => {
    if (!photoDataUrl) {
      onError('Upload a reference photo or app screenshot first.');
      return;
    }
    setGenerating(true);
    try {
      const extracted = await extractThemeFromPhoto(photoDataUrl, prompt.trim());
      const clean = sanitizeThemeConfig(extracted);
      if (!clean) {
        onError('Could not read colors from that photo. Please try another image.');
        return;
      }
      setDraftTheme(clean);
      applyThemeToDocument(clean);
      setPreviewActive(true);
      onNotice(
        `Generated "${clean.themeName}" from your photo (no API key needed) — tap "Apply to Whole App" to publish for everyone.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to extract theme from photo.');
    } finally {
      setGenerating(false);
    }
  };

  const handleTogglePreview = () => {
    if (previewActive) {
      applyThemeToDocument(currentSavedTheme);
      setPreviewActive(false);
    } else {
      applyThemeToDocument(draftTheme);
      setPreviewActive(true);
    }
  };

  const handleApplyToApp = async () => {
    setSaving(true);
    try {
      const serialized = serializeThemeConfig(draftTheme);
      const nextSettings: AppSettings = {
        ...settings,
        customThemeJson: serialized,
      };
      await adminSaveSettings(nextSettings);
      applyThemeToDocument(draftTheme);
      setPreviewActive(false);
      onNotice(`Published "${draftTheme.themeName}"! Every player now sees the new app design live.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save theme.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    try {
      await adminSaveSettings({
        ...settings,
        customThemeJson: '',
      });
      setDraftTheme(DEFAULT_THEME_CONFIG);
      applyThemeToDocument(null);
      setPreviewActive(false);
      onNotice('Restored the default Tornado Np Storm Cyan theme for all players.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to reset theme.');
    } finally {
      setSaving(false);
    }
  };

  const updateField = <K extends keyof CustomThemeConfig>(key: K, value: CustomThemeConfig[K]) => {
    const next = { ...draftTheme, [key]: value };
    setDraftTheme(next);
    if (previewActive) applyThemeToDocument(next);
  };

  const radiusCardPx = draftTheme.radius === 'sharp' ? 6 : draftTheme.radius === 'pill' ? 22 : 14;
  const radiusBtnPx = draftTheme.radius === 'sharp' ? 4 : draftTheme.radius === 'pill' ? 999 : 10;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-cyan-500/30 bg-[#161616] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">Photo Theme Designer</h2>
              <p className="text-xs text-zinc-400 mt-0.5 max-w-xl">
                Upload any photo or app screenshot — colors, contrast, font, and corner style are
                extracted directly in your browser (no API key needed, works on Vercel) and applied
                live to the whole Tornado Np app.
              </p>
            </div>
          </div>
          {currentSavedTheme && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              Active: {currentSavedTheme.themeName}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left column: Upload & AI prompt */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#161616] p-5 space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />

            {photoDataUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black">
                <img
                  src={photoDataUrl}
                  alt="Reference design photo"
                  className="max-h-72 w-full object-contain"
                />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg bg-black/75 px-3 py-1.5 text-xs font-bold text-white hover:bg-black cursor-pointer"
                  >
                    Change Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoDataUrl('');
                      setPhotoBase64('');
                    }}
                    className="rounded-lg bg-rose-600/90 p-1.5 text-white hover:bg-rose-500 cursor-pointer"
                    aria-label="Remove photo"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/15 bg-[#101010] px-4 py-10 text-center transition hover:border-cyan-400/60 hover:bg-cyan-500/5 cursor-pointer"
              >
                <ImagePlus className="h-9 w-9 text-cyan-400" />
                <span className="text-sm font-bold text-white">
                  Tap to upload photo or screenshot
                </span>
                <span className="text-xs text-zinc-400">
                  PNG, JPG, or WebP · Any gaming poster, logo, or app reference
                </span>
              </button>
            )}

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                Style Keywords (Optional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. dark red sharp glow, light clean pill, gold gaming..."
                className="w-full rounded-xl border border-white/15 bg-[#101010] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating || !photoDataUrl}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-extrabold text-[#060B11] transition hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting theme from photo...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate App Theme from Photo
                </>
              )}
            </button>
          </div>

          {/* Fine-tune generated theme */}
          <div className="rounded-2xl border border-white/10 bg-[#161616] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-white">{draftTheme.themeName}</h3>
                <p className="text-xs text-zinc-400">{draftTheme.summary}</p>
              </div>
              <button
                type="button"
                onClick={handleTogglePreview}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  previewActive
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                    : 'border-white/15 bg-[#222222] text-zinc-200 hover:bg-[#2C2C2C]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {previewActive ? 'Exit Live Preview' : 'Preview Live'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {COLOR_FIELDS.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#101010] px-2.5 py-2 cursor-pointer"
                >
                  <input
                    type="color"
                    value={draftTheme[key]}
                    onChange={(e) => updateField(key, e.target.value.toUpperCase())}
                    className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-zinc-200 truncate">{label}</div>
                    <div className="font-mono text-[10px] text-zinc-500">{draftTheme[key]}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                  Heading Font
                </label>
                <select
                  value={draftTheme.fontDisplay}
                  onChange={(e) =>
                    updateField('fontDisplay', e.target.value as ThemeFontDisplay)
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#101010] px-3 py-2 text-xs text-white"
                >
                  {FONT_OPTIONS.map((font) => (
                    <option key={font} value={font}>
                      {font}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                  Button &amp; Card Style
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {RADIUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateField('radius', opt.id)}
                      className={`rounded-lg py-2 text-[11px] font-bold cursor-pointer border ${
                        draftTheme.radius === opt.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-white/10 bg-[#101010] text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#101010] px-3 py-2 cursor-pointer self-end h-[38px]">
                <span className="text-xs font-semibold text-zinc-200">Button Glow</span>
                <input
                  type="checkbox"
                  checked={draftTheme.accentGlow}
                  onChange={(e) => updateField('accentGlow', e.target.checked)}
                  className="h-4 w-4 accent-cyan-400"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => void handleApplyToApp()}
                disabled={saving}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 text-sm font-extrabold text-[#060B11] cursor-pointer disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Applying...' : 'Apply to Whole App'}
              </button>
              <button
                type="button"
                onClick={() => void handleResetDefault()}
                disabled={saving}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#222222] hover:bg-[#2C2C2C] px-4 text-xs font-bold text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Default
              </button>
            </div>
          </div>
        </div>

        {/* Right column: Mini mobile app live preview */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-white/10 bg-[#161616] p-4 space-y-3 lg:sticky lg:top-20">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Phone Preview
            </div>
            <div
              className="mx-auto max-w-[300px] overflow-hidden border p-3 space-y-3 shadow-2xl"
              style={{
                backgroundColor: draftTheme.bg,
                borderColor: draftTheme.border,
                borderRadius: 24,
                color: draftTheme.text,
              }}
            >
              {/* Mock header */}
              <div
                className="flex items-center justify-between px-3 py-2 border"
                style={{
                  backgroundColor: draftTheme.surface,
                  borderColor: draftTheme.border,
                  borderRadius: radiusCardPx,
                }}
              >
                <div className="flex items-center gap-2">
                  <img
                    src={settings.logoUrl || '/pwa-192x192.png'}
                    alt=""
                    className="h-7 w-7 rounded-lg object-cover border"
                    style={{ borderColor: draftTheme.primary }}
                  />
                  <span
                    className="text-sm font-extrabold"
                    style={{
                      fontFamily: `"${draftTheme.fontDisplay}", system-ui, sans-serif`,
                      color: draftTheme.text,
                    }}
                  >
                    {settings.platformName || 'Tornado Np'}
                  </span>
                </div>
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold"
                  style={{
                    backgroundColor: draftTheme.primary,
                    color: draftTheme.onPrimary,
                    borderRadius: radiusBtnPx,
                  }}
                >
                  <Wallet className="h-3 w-3" />
                  Rs. 250
                </span>
              </div>

              {/* Mock banner */}
              <div
                className="p-4 border"
                style={{
                  background: `linear-gradient(135deg, ${draftTheme.surface}, ${draftTheme.surfaceAlt})`,
                  borderColor: draftTheme.primary,
                  borderRadius: radiusCardPx,
                  boxShadow: draftTheme.accentGlow
                    ? `0 0 20px ${draftTheme.primary}44`
                    : 'none',
                }}
              >
                <div
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: draftTheme.primary }}
                >
                  {draftTheme.themeName}
                </div>
                <div
                  className="text-base font-extrabold mt-0.5 leading-tight"
                  style={{
                    fontFamily: `"${draftTheme.fontDisplay}", system-ui, sans-serif`,
                    color: draftTheme.text,
                  }}
                >
                  {draftTheme.tagline || 'Daily Custom Rooms'}
                </div>
                <div
                  className="text-[11px] mt-1"
                  style={{ color: draftTheme.muted }}
                >
                  Solo · Duo · Squad · Instant payouts
                </div>
                <div
                  className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-extrabold"
                  style={{
                    backgroundColor: draftTheme.primary,
                    color: draftTheme.onPrimary,
                    borderRadius: radiusBtnPx,
                  }}
                >
                  <Trophy className="h-3 w-3" />
                  Join Match
                </div>
              </div>

              {/* Mock quick tiles */}
              <div className="grid grid-cols-2 gap-2">
                {['Add money', 'My matches'].map((lbl) => (
                  <div
                    key={lbl}
                    className="border p-2.5 text-center text-[11px] font-bold"
                    style={{
                      backgroundColor: draftTheme.surface,
                      borderColor: draftTheme.border,
                      borderRadius: radiusCardPx,
                      color: draftTheme.text,
                    }}
                  >
                    {lbl}
                  </div>
                ))}
              </div>
              <div
                className="flex items-center justify-around border py-2 text-[10px] font-bold"
                style={{
                  backgroundColor: draftTheme.surface,
                  borderColor: draftTheme.border,
                  borderRadius: radiusCardPx,
                  color: draftTheme.muted,
                }}
              >
                <span style={{ color: draftTheme.primary }}>Home</span>
                <span>Wallet</span>
                <span>Ranks</span>
                <span>Me</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
