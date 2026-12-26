import type { CustomThemeConfig, ThemeFontDisplay, ThemeRadius } from '../shared/types';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const VALID_FONTS: ThemeFontDisplay[] = [
  'Outfit',
  'Space Grotesk',
  'Rajdhani',
  'Orbitron',
  'Plus Jakarta Sans',
];

const VALID_RADII: ThemeRadius[] = ['sharp', 'rounded', 'pill'];

export const DEFAULT_THEME_CONFIG: CustomThemeConfig = {
  themeName: 'Storm Cyan (Default)',
  summary: 'Original Tornado Np esports look with Deep Obsidian surfaces and Storm Cyan accents.',
  bg: '#060B11',
  surface: '#0C1520',
  surfaceAlt: '#132234',
  primary: '#06B6D4',
  primaryHover: '#22D3EE',
  onPrimary: '#060B11',
  text: '#F1F5F9',
  muted: '#94A3B8',
  border: '#1E3A4C',
  radius: 'rounded',
  fontDisplay: 'Outfit',
  accentGlow: false,
  announcementBarBg: '#0C1520',
  tagline: '',
};

function sanitizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (HEX_RE.test(trimmed)) return trimmed.toUpperCase();
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function getReadableTextColor(hexBg: string): '#060B11' | '#FFFFFF' {
  const [r, g, b] = hexToRgb(sanitizeHex(hexBg, '#06B6D4'));
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.56 ? '#060B11' : '#FFFFFF';
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(sanitizeHex(hex, '#06B6D4'));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function sanitizeThemeConfig(raw: unknown): CustomThemeConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const primary = sanitizeHex(d.primary, DEFAULT_THEME_CONFIG.primary);
  const bg = sanitizeHex(d.bg, DEFAULT_THEME_CONFIG.bg);
  const surface = sanitizeHex(d.surface, DEFAULT_THEME_CONFIG.surface);
  const surfaceAlt = sanitizeHex(d.surfaceAlt, DEFAULT_THEME_CONFIG.surfaceAlt);
  const primaryHover = sanitizeHex(d.primaryHover, DEFAULT_THEME_CONFIG.primaryHover);
  const onPrimary = sanitizeHex(d.onPrimary, getReadableTextColor(primary));
  const text = sanitizeHex(d.text, getReadableTextColor(bg) === '#FFFFFF' ? '#F8FAFC' : '#0F172A');
  const muted = sanitizeHex(d.muted, getReadableTextColor(bg) === '#FFFFFF' ? '#94A3B8' : '#475569');
  const border = sanitizeHex(d.border, hexToRgb(primary).length ? DEFAULT_THEME_CONFIG.border : '#1E3A4C');
  const radius = VALID_RADII.includes(d.radius as ThemeRadius)
    ? (d.radius as ThemeRadius)
    : 'rounded';
  const fontDisplay = VALID_FONTS.includes(d.fontDisplay as ThemeFontDisplay)
    ? (d.fontDisplay as ThemeFontDisplay)
    : 'Outfit';

  return {
    themeName: String(d.themeName || 'AI Custom Theme').trim().slice(0, 48),
    summary: String(d.summary || 'Custom theme generated from uploaded photo.').trim().slice(0, 200),
    bg,
    surface,
    surfaceAlt,
    primary,
    primaryHover,
    onPrimary,
    text,
    muted,
    border,
    radius,
    fontDisplay,
    accentGlow: Boolean(d.accentGlow),
    announcementBarBg: sanitizeHex(d.announcementBarBg, surface),
    tagline: typeof d.tagline === 'string' ? d.tagline.trim().slice(0, 80) : '',
  };
}

export function parseCustomThemeJson(raw?: string | null): CustomThemeConfig | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return sanitizeThemeConfig(parsed);
  } catch {
    return null;
  }
}

export function serializeThemeConfig(theme: CustomThemeConfig): string {
  const clean = sanitizeThemeConfig(theme) || DEFAULT_THEME_CONFIG;
  return JSON.stringify(clean).slice(0, 1500);
}

const RADIUS_CARD_MAP: Record<ThemeRadius, string> = {
  sharp: '0.375rem',
  rounded: '1rem',
  pill: '1.5rem',
};

const RADIUS_BTN_MAP: Record<ThemeRadius, string> = {
  sharp: '0.25rem',
  rounded: '0.75rem',
  pill: '9999px',
};

export function applyThemeToDocument(theme: CustomThemeConfig | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const metaTheme = document.querySelector('meta[name="theme-color"]');

  if (!theme) {
    delete root.dataset.customTheme;
    const props = [
      '--app-bg',
      '--app-surface',
      '--app-surface-alt',
      '--app-primary',
      '--app-primary-hover',
      '--app-primary-soft',
      '--app-primary-soft-2',
      '--app-primary-border',
      '--app-on-primary',
      '--app-text',
      '--app-muted',
      '--app-border',
      '--app-radius-card',
      '--app-radius-btn',
      '--app-font-display',
      '--app-shadow-glow',
      '--app-announcement-bg',
    ];
    for (const p of props) root.style.removeProperty(p);
    if (metaTheme) metaTheme.setAttribute('content', DEFAULT_THEME_CONFIG.bg);
    return;
  }

  const clean = sanitizeThemeConfig(theme);
  if (!clean) return;

  root.dataset.customTheme = 'on';
  root.style.setProperty('--app-bg', clean.bg);
  root.style.setProperty('--app-surface', clean.surface);
  root.style.setProperty('--app-surface-alt', clean.surfaceAlt);
  root.style.setProperty('--app-primary', clean.primary);
  root.style.setProperty('--app-primary-hover', clean.primaryHover);
  root.style.setProperty('--app-primary-soft', hexToRgba(clean.primary, 0.14));
  root.style.setProperty('--app-primary-soft-2', hexToRgba(clean.primary, 0.24));
  root.style.setProperty('--app-primary-border', hexToRgba(clean.primary, 0.42));
  root.style.setProperty('--app-on-primary', clean.onPrimary);
  root.style.setProperty('--app-text', clean.text);
  root.style.setProperty('--app-muted', clean.muted);
  root.style.setProperty('--app-border', clean.border);
  root.style.setProperty('--app-radius-card', RADIUS_CARD_MAP[clean.radius]);
  root.style.setProperty('--app-radius-btn', RADIUS_BTN_MAP[clean.radius]);
  root.style.setProperty(
    '--app-font-display',
    `"${clean.fontDisplay}", system-ui, sans-serif`
  );
  root.style.setProperty(
    '--app-shadow-glow',
    clean.accentGlow ? `0 0 22px ${hexToRgba(clean.primary, 0.28)}` : 'none'
  );
  root.style.setProperty('--app-announcement-bg', clean.announcementBarBg || clean.surface);

  if (metaTheme) metaTheme.setAttribute('content', clean.bg);
}
