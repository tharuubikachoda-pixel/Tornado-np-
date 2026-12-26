import type { CustomThemeConfig, ThemeFontDisplay, ThemeRadius } from '../shared/types';
import { getReadableTextColor } from './themeEngine';

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hn < 60) [rn, gn, bn] = [c, x, 0];
  else if (hn < 120) [rn, gn, bn] = [x, c, 0];
  else if (hn < 180) [rn, gn, bn] = [0, c, x];
  else if (hn < 240) [rn, gn, bn] = [0, x, c];
  else if (hn < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return [(rn + m) * 255, (gn + m) * 255, (bn + m) * 255];
}

function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l)));
  return rgbToHex(r, g, b);
}

function nameFromHue(h: number, isLight: boolean): string {
  const prefix = isLight ? 'Light' : 'Dark';
  if (h < 18 || h >= 340) return `${prefix} Crimson Arena`;
  if (h < 42) return `${prefix} Ember Esports`;
  if (h < 68) return `${prefix} Gold Pro`;
  if (h < 155) return `${prefix} Emerald Strike`;
  if (h < 205) return `${prefix} Storm Cyan`;
  if (h < 255) return `${prefix} Cobalt Rush`;
  if (h < 295) return `${prefix} Neon Violet`;
  return `${prefix} Magenta Pulse`;
}

function pickFromPrompt(prompt: string): {
  forceLight?: boolean;
  forceDark?: boolean;
  hueOverride?: number;
  radius?: ThemeRadius;
  fontDisplay?: ThemeFontDisplay;
  accentGlow?: boolean;
} {
  const p = prompt.toLowerCase();
  const out: {
    forceLight?: boolean;
    forceDark?: boolean;
    hueOverride?: number;
    radius?: ThemeRadius;
    fontDisplay?: ThemeFontDisplay;
    accentGlow?: boolean;
  } = {};

  if (/\b(light|white|bright|safa|seto)\b/.test(p)) out.forceLight = true;
  if (/\b(dark|black|kalo|night)\b/.test(p)) out.forceDark = true;

  if (/\b(red|crimson|rato)\b/.test(p)) out.hueOverride = 352;
  else if (/\b(orange|fire|aago|suntala)\b/.test(p)) out.hueOverride = 24;
  else if (/\b(gold|yellow|pahelo|sun)\b/.test(p)) out.hueOverride = 46;
  else if (/\b(green|emerald|hariyo)\b/.test(p)) out.hueOverride = 152;
  else if (/\b(cyan|aqua|teal)\b/.test(p)) out.hueOverride = 188;
  else if (/\b(blue|nilo|cobalt)\b/.test(p)) out.hueOverride = 218;
  else if (/\b(purple|violet|baijani)\b/.test(p)) out.hueOverride = 272;
  else if (/\b(pink|rose|magenta|gulabi)\b/.test(p)) out.hueOverride = 330;

  if (/\b(sharp|boxy|square|flat)\b/.test(p)) out.radius = 'sharp';
  else if (/\b(pill|round|circle|soft)\b/.test(p)) out.radius = 'pill';
  else if (/\b(rounded|normal|smooth)\b/.test(p)) out.radius = 'rounded';

  if (/\b(orbitron|cyber|sci-?fi|futuristic)\b/.test(p)) out.fontDisplay = 'Orbitron';
  else if (/\b(rajdhani|tactical|military|gaming)\b/.test(p)) out.fontDisplay = 'Rajdhani';
  else if (/\b(space|modern|minimal)\b/.test(p)) out.fontDisplay = 'Space Grotesk';
  else if (/\b(clean|jakarta|simple)\b/.test(p)) out.fontDisplay = 'Plus Jakarta Sans';

  if (/\b(glow|neon|shine|chamkilo)\b/.test(p)) out.accentGlow = true;
  if (/\b(no glow|matte|flat)\b/.test(p)) out.accentGlow = false;

  return out;
}

/**
 * Pure client-side photo palette & style extractor (works directly in the browser on Vercel
 * with zero API keys and zero backend calls).
 */
export async function extractThemeFromPhoto(
  dataUrl: string,
  prompt = ''
): Promise<CustomThemeConfig> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not read the uploaded photo.'));
    el.src = dataUrl;
  });

  const sampleW = 72;
  const sampleH = 72;
  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser canvas unavailable.');

  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  // Quantize vibrant pixels into 24 hue buckets to find dominant accent color
  const hueWeight = new Float64Array(24);
  const hueSatSum = new Float64Array(24);
  const hueValSum = new Float64Array(24);
  let lumSum = 0;
  let totalPixels = 0;
  let edgeContrastSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 180) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const [h, s, l] = rgbToHsl(r, g, b);
    lumSum += l;
    totalPixels += 1;

    // Weight saturated mid-tone pixels highest for accent extraction
    if (s >= 0.22 && l >= 0.16 && l <= 0.84) {
      const bucket = Math.floor(h / 15) % 24;
      const weight = s * s * (1 - Math.abs(l - 0.52));
      hueWeight[bucket] += weight;
      hueSatSum[bucket] += s * weight;
      hueValSum[bucket] += h * weight;
    }

    if (i >= 4) {
      const prevLum = (data[i - 4] + data[i - 3] + data[i - 2]) / 3;
      const currLum = (r + g + b) / 3;
      edgeContrastSum += Math.abs(currLum - prevLum);
    }
  }

  const avgLum = totalPixels > 0 ? lumSum / totalPixels : 0.2;
  const avgContrast = totalPixels > 0 ? edgeContrastSum / totalPixels : 15;

  let bestBucket = 12; // default cyan
  let bestWeight = 0;
  for (let b = 0; b < 24; b++) {
    if (hueWeight[b] > bestWeight) {
      bestWeight = hueWeight[b];
      bestBucket = b;
    }
  }

  const extractedHue = bestWeight > 0 ? hueValSum[bestBucket] / bestWeight : 188;
  const extractedSat =
    bestWeight > 0 ? Math.min(0.92, Math.max(0.55, hueSatSum[bestBucket] / bestWeight)) : 0.8;

  const overrides = pickFromPrompt(prompt);
  const hue = overrides.hueOverride ?? extractedHue;
  const isLight = overrides.forceLight ? true : overrides.forceDark ? false : avgLum > 0.68;

  const primary = hslToHex(hue, Math.min(0.9, Math.max(0.64, extractedSat)), isLight ? 0.44 : 0.54);
  const primaryHover = hslToHex(hue + 10, Math.min(0.92, extractedSat), isLight ? 0.36 : 0.64);
  const onPrimary = getReadableTextColor(primary);

  const bg = isLight ? hslToHex(hue, 0.22, 0.96) : hslToHex(hue, 0.38, 0.055);
  const surface = isLight ? '#FFFFFF' : hslToHex(hue, 0.32, 0.095);
  const surfaceAlt = isLight ? hslToHex(hue, 0.2, 0.92) : hslToHex(hue, 0.28, 0.14);
  const border = isLight ? hslToHex(hue, 0.18, 0.84) : hslToHex(hue, 0.26, 0.22);
  const text = isLight ? '#0F172A' : hslToHex(hue, 0.18, 0.96);
  const muted = isLight ? '#475569' : hslToHex(hue, 0.14, 0.66);

  const radius: ThemeRadius = overrides.radius ?? (avgContrast > 24 ? 'sharp' : avgContrast < 11 ? 'pill' : 'rounded');
  const fontDisplay: ThemeFontDisplay =
    overrides.fontDisplay ?? (avgContrast > 22 ? 'Rajdhani' : avgLum < 0.3 ? 'Orbitron' : 'Outfit');
  const accentGlow = overrides.accentGlow ?? !isLight;

  const themeName = nameFromHue(hue, isLight);
  const summary = prompt.trim()
    ? `Matched your photo palette with "${prompt.trim().slice(0, 60)}" (applied locally, no API key needed).`
    : `Built a ${isLight ? 'clean light' : 'high-contrast dark'} esports theme directly from your photo colors (no API key needed).`;

  return {
    themeName,
    summary: summary.slice(0, 200),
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
    accentGlow,
    announcementBarBg: surface,
    tagline: 'Play Sharp · Win Instant',
  };
}
