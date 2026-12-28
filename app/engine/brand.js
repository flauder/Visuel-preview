/* Import de marque (F11) — extraction des couleurs d'un logo et palette lisible. Fonctions pures. */

export function hexOf([r, g, b]) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function rgbOf(hex) {
  const h = String(hex || '').replace('#', '');
  return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) : [0, 0, 0];
}

export function relLuminance(hex) {
  const lin = c => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = rgbOf(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a, b) {
  const [l1, l2] = [relLuminance(a), relLuminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

function saturation([r, g, b]) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  return max === 0 ? 0 : (max - min) / max;
}

/** Assombrit une couleur jusqu'à atteindre le contraste voulu sur le fond. */
export function ensureContrast(hex, bg, target = 4.5) {
  let [r, g, b] = rgbOf(hex);
  for (let i = 0; i < 40 && contrastRatio(hexOf([r, g, b]), bg) < target; i++) {
    const darkBg = relLuminance(bg) < 0.3;
    if (darkBg) { r += (255 - r) * 0.12; g += (255 - g) * 0.12; b += (255 - b) * 0.12; }
    else { r *= 0.88; g *= 0.88; b *= 0.88; }
  }
  return hexOf([r, g, b]);
}

/**
 * Couleurs dominantes d'un logo à partir de pixels RGBA.
 * Ignore les pixels transparents, presque blancs et presque noirs (fonds et contours).
 * @param {Uint8ClampedArray|number[]} data
 * @returns {string[]} 1 à 3 couleurs hexadécimales, de la plus présente à la moins présente
 */
export function extractDominantColors(data, { max = 3 } = {}) {
  const buckets = new Map();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (r > 236 && g > 236 && b > 236) continue;
    if (r < 22 && g < 22 && b < 22) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    cur.n++; cur.r += r; cur.g += g; cur.b += b;
    buckets.set(key, cur);
  }
  const sorted = [...buckets.values()].sort((x, y) => y.n - x.n).map(c => [c.r / c.n, c.g / c.n, c.b / c.n]);
  const picked = [];
  for (const c of sorted) {
    if (picked.every(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 60)) picked.push(c);
    if (picked.length >= max) break;
  }
  return picked.map(hexOf);
}

/**
 * Palette complète d'univers « Ma marque » : fond clair, texte foncé lisible, accent = couleur la plus saturée du logo.
 * @returns {{bg:string, ink:string, accent:string, colors:string[]}|null}
 */
export function buildBrandPalette(colors = [], { dark = false } = {}) {
  if (!colors.length) return null;
  const rgb = colors.map(rgbOf);
  const accentIdx = rgb.reduce((best, c, i) => (saturation(c) > saturation(rgb[best]) ? i : best), 0);
  const bg = dark ? '#0B0B0A' : '#FAF8F4';
  const accentRaw = colors[accentIdx];
  const darkest = colors.slice().sort((a, b) => relLuminance(a) - relLuminance(b))[0];
  const inkCandidate = relLuminance(darkest) < 0.12 ? darkest : (dark ? '#ECE8E1' : '#14161C');
  const ink = ensureContrast(inkCandidate, bg, 7);
  const accent = ensureContrast(accentRaw, bg, 3);
  return { bg, ink, accent, colors };
}

/** Palette prête pour le moteur de rendu (mêmes clés que les thèmes). */
export function brandToThemePalette(p) {
  if (!p) return null;
  const dark = relLuminance(p.bg) < 0.2;
  return {
    bg: p.bg,
    surface: dark ? '#141412' : '#FFFFFF',
    soft: dark ? '#1A1A18' : '#F1EEE8',
    ink: p.ink,
    muted: dark ? '#B9B5AE' : '#4B5563',
    secondary: dark ? '#86827B' : '#6B7280',
    line: dark ? '#2B2A27' : '#E5E1D8',
    accent: p.accent,
    accentLight: p.accent,
    darkBar: dark ? p.bg : p.ink,
    darkText: dark ? p.ink : '#FFFFFF',
    pastels: dark ? ['#151513', '#151513', '#151513', '#151513'] : ['#FFFFFF', '#F6F4EF', '#F2F0EA', '#EEF0F3'],
    pills: dark ? ['#20201D', '#20201D', '#20201D', '#20201D'] : ['#EDEAE3', '#E7E4DC', '#E2DFD6', '#E9E6DF'],
    isExec: false
  };
}
