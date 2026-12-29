/* Chargement des paires de polices (FontFace, fichiers locaux) et application au rendu canvas.
 * Aucune règle CSS : les polices sont déclarées en JavaScript (CSP font-src 'self'). */
import { FONT_PAIRS, getFontPair, normalizeFontSettings, resolveFonts, filesForSettings, fontFilesFor, mapCanvasFont } from './engine/fontpairs.js';

const BASE = new URL('../fonts/', import.meta.url).href;
const faces = new Map(); // fichier → Promise<boolean>
const failed = new Map(); // fichier → famille (dernier chargement en échec)

function hasFontApi() {
  return typeof document !== 'undefined' && !!document.fonts && typeof FontFace === 'function';
}

function loadFile(f) {
  if (!hasFontApi()) return Promise.resolve(false);
  if (faces.has(f.file)) return faces.get(f.file);
  const p = (async () => {
    try {
      const face = new FontFace(f.family, `url(${BASE}${f.file}) format('woff2')`, {
        weight: String(f.weight), style: 'normal', display: 'swap', unicodeRange: f.unicodeRange
      });
      document.fonts.add(face);
      await face.load();
      failed.delete(f.file);
      return true;
    } catch (e) {
      console.warn('[polices] fichier indisponible', f.file, e?.message || e);
      faces.delete(f.file);
      failed.set(f.file, f.family);
      return false;
    }
  })();
  faces.set(f.file, p);
  return p;
}

const ready = new Map(); // clé de réglage → Promise
/** Charge les fichiers d'une paire (titres à la graisse choisie + texte). Résout quand tout est prêt. */
export function ensureFontsLoaded(settings) {
  const s = normalizeFontSettings(settings);
  const key = `${s.id}|${s.weight}`;
  if (!ready.has(key)) {
    // Un échec (fichier hors ligne, pas encore en cache) n'est pas mémorisé : le rendu suivant réessaie
    ready.set(key, Promise.all(filesForSettings(s).map(loadFile)).then(r => {
      const ok = r.every(Boolean);
      if (!ok) ready.delete(key);
      return ok;
    }));
  }
  return ready.get(key);
}

/** Familles de la paire dont un fichier n'a pas pu être chargé (dernier essai), pour un message précis. */
export function failedFontFamilies(settings) {
  const s = normalizeFontSettings(settings);
  return [...new Set(filesForSettings(s).filter(f => failed.has(f.file)).map(f => f.family))];
}

/** Les fichiers de cette paire sont-ils déjà chargés (aucune attente nécessaire) ? */
export function fontsReadySync(settings) {
  const s = normalizeFontSettings(settings);
  return filesForSettings(s).every(f => faces.has(f.file)) && ready.has(`${s.id}|${s.weight}`);
}

/** Aperçu du sélecteur : une graisse latine de chaque police de titre. */
export function loadPreviewFonts() {
  return Promise.all(FONT_PAIRS.map(p => loadFile(fontFilesFor(p.display, [p.display.levels.normal], ['latin'])[0])));
}

const patched = new WeakMap(); // contexte → { fonts }
/**
 * Fait passer toutes les déclarations `ctx.font` de ce contexte par la paire choisie.
 * Un seul accesseur par contexte ; la paire active peut changer d'un rendu à l'autre.
 */
export function applyFontsToContext(ctx, settings) {
  if (!ctx) return null;
  const fonts = resolveFonts(settings);
  const cur = patched.get(ctx);
  if (cur) { cur.fonts = fonts; return fonts; }
  const proto = Object.getPrototypeOf(ctx);
  const desc = proto && Object.getOwnPropertyDescriptor(proto, 'font');
  if (!desc || typeof desc.set !== 'function') return fonts;
  const holder = { fonts };
  try {
    Object.defineProperty(ctx, 'font', {
      configurable: true,
      get() { return desc.get.call(this); },
      set(v) { desc.set.call(this, mapCanvasFont(v, holder.fonts)); }
    });
    patched.set(ctx, holder);
  } catch { /* contexte non modifiable : polices d'origine */ }
  return fonts;
}

/** Fichiers latins à embarquer dans une SVG (schémas AntV) pour la paire choisie. */
export function svgFontFiles(settings, textWeights = [400, 500, 700]) {
  const s = normalizeFontSettings(settings);
  const pair = getFontPair(s.id);
  const dw = pair.display.levels[s.weight] || pair.display.levels.normal;
  return [
    ...fontFilesFor(pair.display, [dw], ['latin']),
    ...fontFilesFor(pair.text, textWeights, ['latin'])
  ];
}

export { resolveFonts, normalizeFontSettings, FONT_PAIRS, getFontPair };
