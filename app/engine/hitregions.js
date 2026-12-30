/* Zones de texte réellement dessinées sur une slide (« hit-regions ») et champs éditables sur la slide.
 * Fonctions pures (testables sous Node) : le moteur de rendu (app/renderer.js) enregistre chaque ligne de
 * texte dessinée avec son champ, sa police, sa couleur, son alignement et sa position ; ce module les
 * regroupe en zones, retrouve la zone sous le pointeur, lit et écrit la valeur du champ dans la slide et
 * calcule la géométrie de la zone de saisie posée exactement sur le texte dessiné.
 *
 * Identifiants de champ :
 *   title · caption · quote                 → champ texte de la slide
 *   leftCol.0 · leftCol.1 · rightCol.0/1     → chiffre (0) ou libellé (1) d'une colonne « valeur | libellé »
 *   pillars.N.0 · pillars.N.1                → libellé (0) ou description (1) du pilier / de l'étape de frise N
 *   cycleSteps.N.0 · cycleSteps.N.1          → étape N du cycle (libellé, description)
 */

/** Listes affichées par le moteur quand la slide n'en porte pas (renderer.js, infographic.js DEFAULT_ITEMS). */
export const DEFAULT_LISTS = Object.freeze({
  pillars: ['Clarté | Un message par page', 'Preuve | Un chiffre ou un exemple', 'Contraste | Avant / Après immédiat', 'Action | Une question ouverte'],
  timeline: ['Étape 1 | Clarifier l’objectif', 'Étape 2 | Structurer les preuves', 'Étape 3 | Déployer simplement', 'Étape 4 | Mesurer l’impact'],
  cycle: ['Planifier', 'Agir', 'Vérifier', 'Corriger']
});

const TEXT_FIELDS = new Set(['title', 'caption', 'quote']);
const COL_FIELDS = new Set(['leftCol', 'rightCol']);
const LIST_FIELDS = new Set(['pillars', 'cycleSteps']);

/** Décompose un identifiant de champ. */
export function parseFieldId(id) {
  const parts = String(id || '').split('.');
  const field = parts[0];
  if (TEXT_FIELDS.has(field) && parts.length === 1) return { field };
  if (COL_FIELDS.has(field) && parts.length === 2) return { field, part: Number(parts[1]) === 1 ? 1 : 0 };
  if (LIST_FIELDS.has(field) && parts.length === 3 && /^\d+$/.test(parts[1])) return { field, index: Number(parts[1]), part: Number(parts[2]) === 1 ? 1 : 0 };
  return null;
}

/** Champ sur une seule ligne (chiffre, libellé, élément de liste) : Entrée valide, aucun retour à la ligne. */
export function isSingleLine(id) {
  const p = parseFieldId(id);
  return !!p && !TEXT_FIELDS.has(p.field);
}

/** Liste réellement affichée par le moteur pour une forme à éléments (même règle que le dessin). */
export function displayedList(slide, field) {
  if (!slide) return [];
  if (field === 'cycleSteps') {
    const steps = slide.cycleSteps || slide.analysis?.cycleSteps || slide.pillars;
    return (Array.isArray(steps) && steps.length >= 3 ? steps : DEFAULT_LISTS.cycle).map(String);
  }
  const items = Array.isArray(slide.pillars) && slide.pillars.length ? slide.pillars : slide.analysis?.enumItems;
  if (Array.isArray(items) && items.length) return items.map(String);
  return (slide.kind === 'timeline' ? DEFAULT_LISTS.timeline : DEFAULT_LISTS.pillars).slice();
}

const splitPair = raw => {
  const [head, ...rest] = String(raw ?? '').split('|');
  return [String(head || '').trim(), rest.join('|').trim()];
};
const joinPair = (head, desc) => (desc ? `${head} | ${desc}` : head);
// Partie d'un couple « valeur | libellé » : une ligne, jamais de barre verticale (elle séparerait les parties)
const cleanPart = v => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/[ \t]{2,}/g, ' ').trim();

/** Valeur éditable d'un champ (texte saisi par l'utilisateur, jamais le texte transformé du dessin). */
export function getFieldValue(slide, id) {
  const p = parseFieldId(id);
  if (!p || !slide) return '';
  if (TEXT_FIELDS.has(p.field)) return String(slide[p.field] ?? '');
  if (COL_FIELDS.has(p.field)) return splitPair(slide[p.field])[p.part];
  const list = displayedList(slide, p.field);
  return list[p.index] === undefined ? '' : splitPair(list[p.index])[p.part];
}

/**
 * Écrit la valeur d'un champ dans la slide (mutation). Renvoie true si la slide a changé.
 * Les chiffres saisis sont acceptés tels quels (donnée de l'utilisateur) ; une liste affichée par défaut
 * devient la liste de la slide (on modifie ce qui est affiché).
 */
export function setFieldValue(slide, id, value) {
  const p = parseFieldId(id);
  if (!p || !slide) return false;
  if (TEXT_FIELDS.has(p.field)) {
    const v = String(value ?? '').replace(/\r\n?/g, '\n');
    if (String(slide[p.field] ?? '') === v) return false;
    slide[p.field] = v;
    return true;
  }
  if (COL_FIELDS.has(p.field)) {
    const pair = splitPair(slide[p.field]);
    pair[p.part] = cleanPart(value);
    const next = pair[0] || pair[1] ? joinPair(pair[0], pair[1]) : '';
    if (String(slide[p.field] ?? '') === next) return false;
    slide[p.field] = next;
    if (slide.kpiPending && pair[0]) slide.kpiPending = !!(!String(slide.leftCol || '').split('|')[0].trim() || !String(slide.rightCol || '').split('|')[0].trim());
    return true;
  }
  const list = displayedList(slide, p.field);
  if (p.index >= list.length) return false;
  const pair = splitPair(list[p.index]);
  pair[p.part] = cleanPart(value);
  const nextItem = joinPair(pair[0], pair[1]);
  if (list[p.index] === nextItem && Array.isArray(slide[p.field])) return false;
  const next = list.slice();
  next[p.index] = nextItem;
  // Libellé vidé : l'élément disparaît (comme dans le panneau, une ligne vide n'est pas gardée)
  const cleaned = next.filter(it => splitPair(it)[0] || splitPair(it)[1]);
  slide[p.field] = cleaned;
  return true;
}

/** Libellé lisible d'un champ (infobulle, historique). */
export function fieldLabel(id, kind = '') {
  const p = parseFieldId(id);
  if (!p) return 'texte';
  if (p.field === 'title') return 'titre';
  if (p.field === 'caption') return kind === 'cover' ? 'sous-titre' : 'conclusion';
  if (p.field === 'quote') return 'citation';
  if (COL_FIELDS.has(p.field)) return `${p.part === 0 ? 'chiffre' : 'libellé'} de la colonne ${p.field === 'leftCol' ? 1 : 2}`;
  const n = p.index + 1;
  if (p.field === 'cycleSteps') return `étape ${n} du cycle`;
  if (kind === 'timeline') return `${p.part === 0 ? 'étape' : 'détail de l’étape'} ${n}`;
  return `${p.part === 0 ? 'pilier' : 'description du pilier'} ${n}`;
}

/* ---------- Zones à partir des enregistrements du moteur ---------- */

const FONT_RE = /^\s*(?:(italic|oblique)\s+)?(?:(small-caps)\s+)?(?:(normal|bold|bolder|lighter|[1-9]00)\s+)?(?:(?:ultra-|extra-|semi-)?(?:condensed|expanded)\s+)?([\d.]+)px(?:\s*\/\s*[\d.]+\w*)?\s+(.+?)\s*$/i;

/** Décompose une police canvas (« italic 400 34px "Inter", sans-serif »). */
export function parseCanvasFont(font) {
  const m = FONT_RE.exec(String(font || ''));
  if (!m) return { style: 'normal', weight: '400', size: 16, family: 'sans-serif' };
  const w = m[3] === 'bold' ? '700' : (!m[3] || m[3] === 'normal' ? '400' : m[3]);
  return { style: m[1] || 'normal', weight: w, size: Number(m[4]), family: m[5] };
}

const normAlign = a => (a === 'center' ? 'center' : (a === 'right' || a === 'end' ? 'right' : 'left'));

function lineTop(r, asc, desc) {
  const b = r.baseline || 'alphabetic';
  if (b === 'top' || b === 'hanging') return r.y;
  if (b === 'middle') return r.y - (asc + desc) / 2;
  if (b === 'bottom' || b === 'ideographic') return r.y - asc - desc;
  return r.y - asc;
}

/**
 * Regroupe les lignes enregistrées par champ.
 * Enregistrement « ligne » : { id, text, x, y (ligne de base), w, maxW, font, k, color, align, baseline, ls, asc, desc }
 * Enregistrement « bloc » (schéma AntV) : { id, box: true, x, y, w, h, size, family, weight, style, color, align,
 *   lineHeight, asc, desc, firstBaseline, lines }
 */
export function buildHitRegions(records = []) {
  // Lignes consécutives d'un même champ = une zone ; un champ dessiné à deux endroits (ex. chiffres d'une
  // comparaison en 16:9) donne deux zones de clés distinctes (« rightCol.0#2 ») qui modifient le même champ.
  const groups = new Map();
  const seen = new Map();
  let prev = null;
  for (const r of records) {
    if (!r || !r.id) { prev = null; continue; }
    let key = r.id;
    if (prev && prev.id === r.id && !r.box && !prev.box) key = prev.key;
    else if (seen.has(r.id)) { seen.set(r.id, seen.get(r.id) + 1); key = `${r.id}#${seen.get(r.id)}`; }
    else seen.set(r.id, 1);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
    prev = { id: r.id, key, box: !!r.box };
  }
  const out = [];
  for (const [key, list] of groups) {
    const first = list[0];
    const id = first.id;
    if (first.box) {
      out.push({
        key, id, x: first.x, y: first.y, w: first.w, h: first.h,
        size: first.size, family: first.family, weight: String(first.weight || '400'), fontStyle: first.fontStyle || 'normal',
        color: first.color, align: normAlign(first.align), lineHeight: first.lineHeight, letterSpacing: 0,
        asc: first.asc, desc: first.desc, firstBaseline: first.firstBaseline,
        boxX: first.boxX ?? first.x, boxW: first.boxW ?? first.w, lines: first.lines || [], upper: false, antv: true,
        lineBoxes: Array.isArray(first.lineBoxes) ? first.lineBoxes : [{ x: first.x, y: first.y, w: first.w, h: first.h }]
      });
      continue;
    }
    const f = parseCanvasFont(first.font);
    const k = first.k || 1;
    const size = f.size * k;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const lineBoxes = [];
    for (const r of list) {
      const a = normAlign(r.align);
      const left = a === 'center' ? r.x - r.w / 2 : a === 'right' ? r.x - r.w : r.x;
      const top = lineTop(r, r.asc, r.desc);
      lineBoxes.push({ x: left, y: top, w: r.w, h: r.asc + r.desc });
      x0 = Math.min(x0, left); x1 = Math.max(x1, left + r.w);
      y0 = Math.min(y0, top); y1 = Math.max(y1, top + r.asc + r.desc);
    }
    // Interligne : écart entre lignes de base consécutives (sinon 1,2 fois le corps)
    const gaps = [];
    for (let i = 1; i < list.length; i++) {
      const d = list[i].y - list[i - 1].y;
      if (d > size * 0.5) gaps.push(d);
    }
    gaps.sort((a, b) => a - b);
    const lineHeight = gaps.length ? gaps[Math.floor(gaps.length / 2)] : Math.round(size * 1.2);
    const align = normAlign(first.align);
    const maxW = Math.max(0, ...list.map(r => r.maxW || 0));
    const wrapW = maxW || (x1 - x0);
    const anchor = first.x;
    const boxX = align === 'center' ? anchor - wrapW / 2 : align === 'right' ? anchor - wrapW : (maxW ? anchor : x0);
    const lines = list.map(r => r.text);
    const upper = lines.join('').length > 2 && lines.every(l => l === l.toUpperCase()) && /[a-zà-ÿ]/i.test(lines.join(''));
    out.push({
      key, id, x: x0, y: y0, w: x1 - x0, h: y1 - y0,
      size, family: f.family, weight: f.weight, fontStyle: f.style,
      color: first.color, align, lineHeight, letterSpacing: (first.ls || 0) * k,
      asc: first.asc, desc: first.desc, firstBaseline: lineTop(first, first.asc, first.desc) + first.asc,
      boxX, boxW: wrapW, lines, upper, antv: false, lineBoxes,
      // Titre en deux phrases dessinées sur des lignes distinctes (la saisie reproduit ce retour à la ligne)
      groups: new Set(list.map(r => r.g || 0)).size,
      // Couleur de chaque phrase du titre (la seconde est souvent en accent)
      groupColors: [...new Set(list.map(r => r.g || 0))].map(g => list.find(r => (r.g || 0) === g).color)
    });
  }
  return out;
}

/** Zone sous un point (unités de la slide) : la plus petite qui le contient, marge `pad` comprise. */
export function regionAt(regions = [], x, y, pad = 8) {
  let best = null, bestA = Infinity;
  for (const r of regions) {
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) {
      const a = r.w * r.h;
      if (a < bestA) { best = r; bestA = a; }
    }
  }
  return best;
}

/**
 * Géométrie de la zone de saisie posée sur le texte dessiné, en pixels d'affichage (k = pixels par unité de slide).
 * La première ligne de base de la saisie tombe sur celle du dessin : haut = ligne de base − demi-interlignage − jambage haut.
 */
export function editorGeometry(region, k) {
  const fontSize = region.size * k;
  // Interligne du dessin, même s'il est plus serré que la hauteur de la police (titres en serif à 1,03)
  const lineHeight = region.lineHeight * k;
  const asc = region.asc * k, desc = region.desc * k;
  const halfLeading = (lineHeight - (asc + desc)) / 2;
  const top = region.firstBaseline * k - halfLeading - asc;
  const width = Math.max(region.boxW, region.w, region.size) * k;
  const left = (region.boxW >= region.w ? region.boxX : region.x) * k;
  return { left, top, width, fontSize, lineHeight, letterSpacing: (region.letterSpacing || 0) * k, minHeight: Math.max(lineHeight, region.h * k) };
}

/* Titre en deux phrases : le moteur pose la seconde phrase sur sa propre ligne. La saisie montre ce retour
 * à la ligne (sans l'enregistrer) pour que chaque ligne tombe sur la ligne dessinée. */
const SENTENCE_BREAK = /(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Ý«"“])/u;
const SENTENCE_NL = /(?<=[.!?…])\n(?=[A-ZÀ-ÖØ-Ý«"“])/u;
/** Texte affiché dans la saisie (retour à la ligne visuel entre les deux phrases si le dessin le fait). */
export function editorText(value, region) {
  const v = String(value ?? '');
  if (!region || !(region.groups > 1) || v.includes('\n')) return { text: v, soft: false };
  return SENTENCE_BREAK.test(v) ? { text: v.replace(SENTENCE_BREAK, '\n'), soft: true } : { text: v, soft: false };
}
/** Valeur relue : le retour à la ligne visuel redevient l'espace d'origine. */
export function editorValue(text, soft) {
  const v = String(text ?? '');
  return soft ? v.replace(SENTENCE_NL, ' ') : v;
}
