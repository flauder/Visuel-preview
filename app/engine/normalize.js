/* Pure data normalization & validation for Gemini responses, JSON imports, and local persistence. */

import { checkDataUrlLimits } from './imgheader.js';

export const VALID_KINDS = new Set([
  'cover', 'photo', 'photo-round', 'typo', 'split', 'metrics',
  'radar', 'bar', 'line', 'donut',
  'cycle', 'timeline', 'pillars', 'quote', 'infographic', 'closing',
  'dots', 'dial', 'units'
]);

export const MAX_GENERATED_SLIDES = 15;
export const MAX_IMPORTED_SLIDES = 50;

export const SAFE_DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;
const HEX_RE = /^#[0-9a-f]{3,8}$/i;
const MAX_CONCEPTS = 3;

export function safeJsonParse(text, contextLabel = 'JSON') {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`${contextLabel} vide ou illisible.`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${contextLabel} invalide : syntaxe JSON incorrecte.`);
  }
}

function toStringArray(val, maxItems = 12) {
  if (Array.isArray(val)) {
    return val
      .map(item => (typeof item === 'string' ? item : item && typeof item === 'object' ? String(item.text || item.title || item.name || '') : String(item ?? '')))
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(/\r?\n|;|•/)
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

function normalizeColumns(rawCols) {
  if (!Array.isArray(rawCols)) return undefined;
  const cols = rawCols
    .filter(c => c && typeof c === 'object')
    .slice(0, 4)
    .map(c => ({
      name: String(c.name || '').trim(),
      tag: String(c.tag || c.tagline || '').trim(),
      tagline: String(c.tagline || c.tag || '').trim(),
      items: toStringArray(c.items, 6),
      ideal: String(c.ideal || '').trim()
    }));
  return cols.length ? cols : undefined;
}

function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

const clamp01 = v => Math.max(0, Math.min(1, v));

/** Copie à plat : chaînes (2000 car.), nombres finis, booléens, listes de chaînes (12). */
function cleanFlatObject(o) {
  const out = {};
  for (const [k, v] of Object.entries(o).slice(0, 40)) {
    if (typeof v === 'string') out[k] = v.slice(0, 2000);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (Array.isArray(v)) out[k] = v.filter(x => typeof x === 'string' || typeof x === 'number').slice(0, 12).map(x => String(x).slice(0, 400));
  }
  return out;
}

/** Cadrage : point focal fx/fy dans [0, 1], origine du choix, inversion gauche-droite. */
function normalizeLayout(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  const f = raw.focal;
  if (isPlainObject(f) && Number.isFinite(Number(f.fx)) && Number.isFinite(Number(f.fy))) {
    out.focal = { fx: clamp01(Number(f.fx)), fy: clamp01(Number(f.fy)) };
  }
  if (typeof raw.chosenBy === 'string') out.chosenBy = raw.chosenBy.slice(0, 16);
  if (typeof raw.sideFlip === 'boolean') out.sideFlip = raw.sideFlip;
  return Object.keys(out).length ? out : null;
}

const META_STRINGS = ['source', 'creator', 'license', 'sourceUrl', 'styleBibleId', 'directionId', 'chosenBy', 'importId', 'textHash', 'rejectedAi'];

/** Métadonnées d'image : champs texte typés et bornés, score numérique, vérification booléenne. */
function normalizeImageMeta(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  for (const k of META_STRINGS) if (typeof raw[k] === 'string') out[k] = raw[k].slice(0, k === 'sourceUrl' ? 1000 : 200);
  if (out.sourceUrl && !/^https:\/\//i.test(out.sourceUrl)) out.sourceUrl = '';
  const score = Number(raw.score);
  if (raw.score != null && Number.isFinite(score)) out.score = Math.max(0, Math.min(1, score));
  if (typeof raw.verified === 'boolean') out.verified = raw.verified;
  return Object.keys(out).length ? out : null;
}

export function normalizeSlide(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const kind = VALID_KINDS.has(s.kind) ? s.kind : 'photo';
  const rawImg = typeof s.image === 'string' ? s.image.trim() : '';
  // Contrôle d'en-tête avant tout décodage (images d'un .json ou d'une restauration comprises) : image géante refusée
  const safeImg = SAFE_DATA_IMG_RE.test(rawImg) && !checkDataUrlLimits(rawImg) ? rawImg : '';
  const columns = normalizeColumns(s.columns);

  const out = {
    kind,
    title: String(s.title || '').trim(),
    caption: String(s.caption || '').trim(),
    leftCol: String(s.leftCol || '').trim(),
    rightCol: String(s.rightCol || '').trim(),
    visualMetaphor: String(s.visualMetaphor || '').trim(),
    imagePrompt: String(s.imagePrompt || '').trim(),
    quote: typeof s.quote === 'string' ? s.quote.trim() : '',
    chartData: typeof s.chartData === 'string' ? s.chartData.trim() : '',
    pillars: toStringArray(s.pillars, 8),
    image: safeImg,
    loading: false
  };

  if (columns) out.columns = columns;

  // Preserve optional V3 director-level fields when present and well-typed
  if (isPlainObject(s.analysis)) out.analysis = s.analysis;
  if (typeof s.narrativeRole === 'string' && s.narrativeRole.trim()) out.narrativeRole = s.narrativeRole.trim();
  // Sous-objets d'un fichier importé : bornés et typés (un tableau géant ou des types inattendus figeaient l'interface)
  if (Array.isArray(s.concepts)) {
    const concepts = s.concepts.filter(isPlainObject).slice(0, MAX_CONCEPTS).map(cleanFlatObject);
    if (concepts.length) out.concepts = concepts;
  }
  if (isPlainObject(s.conceptChosen)) {
    const idx = Number(s.conceptChosen.index);
    out.conceptChosen = { index: Number.isInteger(idx) && idx >= 0 && idx < MAX_CONCEPTS ? idx : 0 };
    if (typeof s.conceptChosen.chosenBy === 'string') out.conceptChosen.chosenBy = s.conceptChosen.chosenBy.slice(0, 16);
  }
  // Titre derrière le sujet : mot géant (court) et masque de détourage (PNG en data URL, contrôlé comme une image)
  if (typeof s.depthWord === 'string' && s.depthWord.trim()) out.depthWord = s.depthWord.trim().slice(0, 14);
  // Visuel dessiné figé après une correction de texte (le visuel ne change pas quand seul le titre change)
  if (s.genLock && typeof s.genLock === 'object') {
    const g = {};
    for (const k of ['icon', 'motif', 'word', 'family']) if (typeof s.genLock[k] === 'string' && s.genLock[k].length <= 40 && /^[\p{L}\p{N} _-]*$/u.test(s.genLock[k])) g[k] = s.genLock[k];
    if (Number.isFinite(s.genLock.seed)) g.seed = Math.trunc(s.genLock.seed);
    if (g.motif) out.genLock = g;
  }
  if (typeof s.depthFor === 'string' && s.depthFor.length <= 120) out.depthFor = s.depthFor;
  if (typeof s.depthMask === 'string' && /^data:image\/png;base64,/i.test(s.depthMask) && !checkDataUrlLimits(s.depthMask)) out.depthMask = s.depthMask;
  const layout = normalizeLayout(s.layout);
  if (layout) out.layout = layout;
  const imageMeta = normalizeImageMeta(s.imageMeta);
  if (imageMeta) out.imageMeta = imageMeta;
  if (s.dataSource === 'user' || s.dataSource === 'ai' || s.dataSource === 'example') out.dataSource = s.dataSource;
  if (typeof s.why === 'string' && s.why.trim()) out.why = s.why.trim();
  if (s.quality && typeof s.quality === 'object') out.quality = s.quality;
  if (typeof s.visualDirective === 'string' && s.visualDirective.trim()) out.visualDirective = s.visualDirective.trim();
  if (Array.isArray(s.cycleSteps) && s.cycleSteps.length) out.cycleSteps = s.cycleSteps.map(String);
  if (typeof s.sideFlip === 'boolean') out.sideFlip = s.sideFlip;
  if (typeof s.directionId === 'string' && s.directionId.trim()) out.directionId = s.directionId.trim();
  // Unité d'affichage des graphiques issus d'un fichier importé (k€, %, …)
  if (typeof s.chartUnit === 'string' && s.chartUnit.length <= 8) out.chartUnit = s.chartUnit;
  // Fidélité des chiffres : avertissement d'import (fichier tronqué, unités mêlées) et chiffres clés à renseigner
  if (typeof s.dataWarning === 'string' && s.dataWarning.trim()) out.dataWarning = s.dataWarning.trim().slice(0, 400);
  if (s.kpiPending === true) out.kpiPending = true;
  // Référence IndexedDB momentanément illisible : conservée pour ne jamais perdre l'image (voir storage.js)
  if (!safeImg && typeof s.pendingImageRef === 'string' && /^img_[a-z0-9]+_\d+$/.test(s.pendingImageRef)) out.pendingImageRef = s.pendingImageRef;

  return out;
}

export function normalizeDiagnostic(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
  const spokenReply = typeof raw.spokenReply === 'string' ? raw.spokenReply.trim() : '';
  const tips = toStringArray(raw.tips, 6);
  if (!summary && !spokenReply && !tips.length) return null;
  return {
    summary: summary || 'Plan éditorial prêt.',
    spokenReply: spokenReply || summary || 'Votre plan est prêt.',
    tips
  };
}

export function normalizeDeckPayload(raw, { maxSlides = MAX_IMPORTED_SLIDES, label = 'Projet' } = {}) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.slides) || !raw.slides.length) {
    throw new Error(`${label} invalide : aucune slide trouvée.`);
  }
  if (raw.slides.length > maxSlides) {
    throw new Error(`${label} refusé : ${raw.slides.length} slides reçues (limite maximale : ${maxSlides} slides).`);
  }
  const slides = raw.slides.map(normalizeSlide);
  const diagnostic = normalizeDiagnostic(raw.diagnostic || (raw.summary || raw.tips ? raw : null));
  return {
    ...raw,
    slides,
    diagnostic
  };
}

/* ---------- Projet complet (.json enregistré puis rouvert) ---------- */

const UNIVERSE_IDS = ['executif', 'minimaliste', 'magazine', 'cinematique', 'humain', 'marque'];
const OBJECTIVES = ['expliquer', 'convaincre', 'vendre', 'inspirer'];
const TONES = ['sobre', 'direct', 'chaleureux', 'pédagogique', 'drôle'];
const PALETTE_COLORS = ['bg', 'surface', 'soft', 'ink', 'muted', 'secondary', 'line', 'accent', 'accentLight', 'darkBar', 'darkText'];
const MAX_LOGO_CHARS = 3 * 1024 * 1024;

/** Palette (brief ou marque) : couleurs hexadécimales uniquement ; null si inexploitable. */
export function normalizePalette(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  for (const k of PALETTE_COLORS) if (typeof raw[k] === 'string' && HEX_RE.test(raw[k])) out[k] = raw[k];
  if (!out.bg || !out.ink || !out.accent) return null;
  for (const k of ['pastels', 'pills']) {
    if (Array.isArray(raw[k])) {
      const list = raw[k].filter(c => typeof c === 'string' && HEX_RE.test(c)).slice(0, 4);
      if (list.length === 4) out[k] = list;
    }
  }
  if (typeof raw.fromBrief === 'boolean') out.fromBrief = raw.fromBrief;
  if (typeof raw.isExec === 'boolean') out.isExec = raw.isExec;
  if (typeof raw.themeId === 'string' && /^[a-z0-9-]{1,24}$/i.test(raw.themeId)) out.themeId = raw.themeId;
  return out;
}

/**
 * Champs de projet d'un .json importé, validés. Chaque champ absent ou invalide vaut sa valeur par
 * défaut (jamais la valeur du projet précédent). Les slides et directions sont traitées à part
 * (normalizeDeckPayload, restauration des directions).
 */
export function normalizeProject(raw) {
  const d = isPlainObject(raw) ? raw : {};
  const universeId = UNIVERSE_IDS.includes(d.universeId) ? d.universeId : 'executif';
  const brandLogo = typeof d.brandLogo === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(d.brandLogo) && d.brandLogo.length <= MAX_LOGO_CHARS && !checkDataUrlLimits(d.brandLogo) ? d.brandLogo : '';
  const brandPalette = normalizePalette(d.brandPalette);
  const pc = Number(d.pageCount);
  const pageCount = Number.isInteger(pc) && pc >= 1 && pc <= MAX_GENERATED_SLIDES ? pc : 'auto';
  const rawIdx = Number.isInteger(d.directionIndex) ? d.directionIndex : d.activeDirection;
  return {
    // « Ma marque » sans palette de marque n'a pas de sens : retour à l'univers par défaut
    universeId: universeId === 'marque' && !brandPalette ? 'executif' : universeId,
    customPalette: normalizePalette(d.customPalette),
    brandLogo,
    brandPalette,
    objective: OBJECTIVES.includes(d.objective) ? d.objective : 'expliquer',
    tone: TONES.includes(d.tone) ? d.tone : 'sobre',
    pageCount,
    directionIndex: Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 3 ? rawIdx : 0
  };
}
