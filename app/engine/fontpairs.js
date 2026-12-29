/* Paires de polices (titre + texte) du rendu des slides. Module pur : aucun accès au navigateur.
 *
 * Toutes les polices sont sous licence SIL Open Font License 1.1, récupérées depuis npm
 * (@fontsource/*) et servies localement depuis ./fonts (licences dans ./fonts/licences).
 * Le rendu canvas reste écrit avec ses familles historiques (« Instrument Serif » pour les titres,
 * « Inter » pour le texte) : mapCanvasFont() les remplace à la volée par la paire choisie.
 */

export const LATIN_RANGE = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
export const LATIN_EXT_RANGE = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';

const INTER = { family: 'Inter', slug: 'inter', weights: [400, 500, 600, 700, 800], pkg: '@fontsource/inter', serif: false };

/**
 * display : police des titres (weights = fichiers disponibles ; levels = graisse fine / normale / affirmée).
 * text    : police du texte courant, des légendes et des titres « Moderne ».
 */
export const FONT_PAIRS = [
  {
    id: 'signature', label: 'Signature', note: 'Instrument Serif · Inter',
    display: { family: 'Instrument Serif', slug: 'instrument-serif', weights: [400], levels: { light: 400, normal: 400, bold: 400 }, pkg: '@fontsource/instrument-serif', serif: true },
    text: INTER
  },
  {
    id: 'garamond', label: 'Garamond', note: 'Cormorant Garamond · Inter',
    display: { family: 'Cormorant Garamond', slug: 'cormorant-garamond', weights: [500, 600, 700], levels: { light: 500, normal: 600, bold: 700 }, pkg: '@fontsource/cormorant-garamond', serif: true },
    text: INTER
  },
  {
    id: 'presse', label: 'Presse', note: 'Newsreader · Inter',
    display: { family: 'Newsreader', slug: 'newsreader', weights: [400, 500, 600], levels: { light: 400, normal: 500, bold: 600 }, pkg: '@fontsource/newsreader', serif: true },
    text: INTER
  },
  {
    id: 'chaleureux', label: 'Chaleureux', note: 'Fraunces · Inter',
    display: { family: 'Fraunces', slug: 'fraunces', weights: [300, 400, 500], levels: { light: 300, normal: 400, bold: 500 }, pkg: '@fontsource/fraunces', serif: true },
    text: INTER
  },
  {
    id: 'magazine', label: 'Magazine', note: 'Playfair Display · Source Sans 3',
    display: { family: 'Playfair Display', slug: 'playfair-display', weights: [500, 600, 700], levels: { light: 500, normal: 500, bold: 700 }, pkg: '@fontsource/playfair-display', serif: true },
    text: { family: 'Source Sans 3', slug: 'source-sans-3', weights: [400, 500, 600, 700, 800], pkg: '@fontsource/source-sans-3', serif: false }
  },
  {
    id: 'contraste', label: 'Contraste', note: 'DM Serif Display · DM Sans',
    display: { family: 'DM Serif Display', slug: 'dm-serif-display', weights: [400], levels: { light: 400, normal: 400, bold: 400 }, pkg: '@fontsource/dm-serif-display', serif: true },
    text: { family: 'DM Sans', slug: 'dm-sans', weights: [400, 500, 600, 700, 800], pkg: '@fontsource/dm-sans', serif: false }
  },
  {
    id: 'classique', label: 'Classique', note: 'Libre Caslon Text · Inter',
    display: { family: 'Libre Caslon Text', slug: 'libre-caslon-text', weights: [400, 600], levels: { light: 400, normal: 400, bold: 600 }, pkg: '@fontsource/libre-caslon-text', serif: true },
    text: INTER
  },
  {
    id: 'epure', label: 'Épuré', note: 'Manrope, sans sérif',
    display: { family: 'Manrope', slug: 'manrope', weights: [600, 700, 800], levels: { light: 600, normal: 700, bold: 800 }, pkg: '@fontsource/manrope', serif: false },
    text: { family: 'Manrope', slug: 'manrope', weights: [400, 500, 600, 700, 800], pkg: '@fontsource/manrope', serif: false }
  }
];

export const DEFAULT_FONT_PAIR = 'signature';
export const TITLE_SCALE_MIN = 0.9;
export const TITLE_SCALE_MAX = 1.15;
export const WEIGHT_LEVELS = ['light', 'normal', 'bold'];

// Familles écrites en dur dans le moteur de rendu (renderer, plaquette, schémas)
const SOURCE_DISPLAY = ['instrument serif', 'playfair display'];
const SOURCE_TEXT = ['inter'];

export function getFontPair(id) {
  return FONT_PAIRS.find(p => p.id === id) || FONT_PAIRS[0];
}

/** Réglages typographiques validés : paire connue, taille des titres 90 à 115 %, graisse connue. */
export function normalizeFontSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const id = FONT_PAIRS.some(p => p.id === r.id) ? r.id : DEFAULT_FONT_PAIR;
  let scale = Number(r.titleScale);
  if (!Number.isFinite(scale)) scale = 1;
  scale = Math.min(TITLE_SCALE_MAX, Math.max(TITLE_SCALE_MIN, Math.round(scale * 100) / 100));
  const weight = WEIGHT_LEVELS.includes(r.weight) ? r.weight : 'normal';
  return { id, titleScale: scale, weight };
}

/** Graisses de titre réellement distinctes pour une paire (une police à graisse unique n'en a qu'une). */
export function availableWeightLevels(pairOrId) {
  const pair = typeof pairOrId === 'string' ? getFontPair(pairOrId) : (pairOrId || FONT_PAIRS[0]);
  const lv = pair.display.levels;
  return WEIGHT_LEVELS.filter(l => l === 'normal' || lv[l] !== lv.normal);
}

/** Familles et graisse effectives pour le rendu. */
export function resolveFonts(settings) {
  const s = normalizeFontSettings(settings);
  const pair = getFontPair(s.id);
  return {
    id: pair.id,
    display: pair.display.family,
    text: pair.text.family,
    displayWeight: pair.display.levels[s.weight] || pair.display.levels.normal,
    displaySerif: !!pair.display.serif,
    titleScale: s.titleScale
  };
}

export function cssFamily(name) {
  const n = String(name || '').trim();
  return /^[A-Za-z-]+$/.test(n) ? n : `"${n.replace(/"/g, '')}"`;
}

function familyStack(family, serif) {
  return `${cssFamily(family)}, ${serif ? 'Georgia, "Times New Roman", serif' : 'system-ui, sans-serif'}`;
}

const FONT_RE = /^\s*((?:(?:italic|oblique|normal|small-caps|bold|bolder|lighter|\d{3})\s+)*)(\d+(?:\.\d+)?px(?:\/[\d.]+(?:px)?)?)\s+(.+)$/i;

/**
 * Remplace les familles historiques d'une déclaration canvas `font` par la paire choisie.
 * « Instrument Serif » / « Playfair Display » → police des titres (et sa graisse) ;
 * « Inter » → police du texte (graisse conservée). Les autres familles (monospace…) restent.
 * Idempotente : une déclaration déjà convertie n'est plus modifiée.
 */
export function mapCanvasFont(font, fonts) {
  if (typeof font !== 'string' || !fonts) return font;
  const m = FONT_RE.exec(font);
  if (!m) return font;
  const prefix = m[1] || '';
  const size = m[2];
  const families = m[3];
  const first = families.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
  if (SOURCE_DISPLAY.includes(first)) {
    if (first === fonts.display.toLowerCase() && prefix.includes(String(fonts.displayWeight))) return font;
    const style = /italic|oblique/i.test(prefix) ? 'italic ' : '';
    return `${style}${fonts.displayWeight} ${size} ${familyStack(fonts.display, fonts.displaySerif)}`;
  }
  if (SOURCE_TEXT.includes(first)) {
    if (first === fonts.text.toLowerCase()) return font;
    return `${prefix}${size} ${familyStack(fonts.text, false)}`;
  }
  return font;
}

/** Fichiers woff2 d'une police (sous-ensembles latin et latin étendu). */
export function fontFilesFor(face, weights = null, subsets = ['latin', 'latin-ext']) {
  const ws = Array.isArray(weights) && weights.length ? weights.filter(w => face.weights.includes(w)) : face.weights;
  const out = [];
  for (const w of ws) {
    for (const sub of subsets) {
      out.push({
        family: face.family,
        weight: w,
        file: `${face.slug}-${sub}-${w}-normal.woff2`,
        unicodeRange: sub === 'latin' ? LATIN_RANGE : LATIN_EXT_RANGE
      });
    }
  }
  return out;
}

/** Tous les fichiers nécessaires au rendu d'une paire (titres : graisse choisie ; texte : toutes). */
export function filesForSettings(settings) {
  const s = normalizeFontSettings(settings);
  const pair = getFontPair(s.id);
  const dw = pair.display.levels[s.weight] || pair.display.levels.normal;
  const files = [...fontFilesFor(pair.display, [dw]), ...fontFilesFor(pair.text)];
  const seen = new Set();
  return files.filter(f => (seen.has(f.file) ? false : (seen.add(f.file), true)));
}

/** Liste complète des fichiers de toutes les paires (précache du service worker, contrôle des fichiers). */
export function allFontFiles() {
  const seen = new Set();
  const out = [];
  for (const p of FONT_PAIRS) {
    for (const f of [...fontFilesFor(p.display), ...fontFilesFor(p.text)]) {
      if (!seen.has(f.file)) { seen.add(f.file); out.push(f.file); }
    }
  }
  return out;
}
