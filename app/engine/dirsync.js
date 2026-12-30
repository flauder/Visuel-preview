/* Synchronisation des trois directions créatives (fonctions pures).
 * Le CONTENU du deck (texte, chiffres, données des graphiques, listes) et sa structure (ajout, suppression,
 * déplacement de page) sont communs aux trois directions ; la DIRECTION ARTISTIQUE (forme, visuels, cadrage)
 * reste propre à chacune. Les slides inchangées gardent leur objet, donc leur image propre à la direction. */

/** Propriétés de CONTENU : une correction faite dans une direction vaut pour les trois. */
export const CONTENT_FIELDS = Object.freeze([
  'title', 'caption', 'leftCol', 'rightCol', 'chartData', 'chartUnit', 'pillars', 'quote', 'cycleSteps', 'columns',
  'dataSource', 'dataWarning', 'kpiPending'
]);

/** Propriétés de DIRECTION ARTISTIQUE : jamais recopiées d'une direction à l'autre. */
export const DIRECTION_FIELDS = Object.freeze([
  'kind', 'image', 'imageMeta', 'imagePrompt', 'visualMetaphor', 'visualDirective', 'layout', 'concepts', 'conceptChosen',
  'sideFlip', 'directionId', 'loading', 'pendingImageRef', 'quality', 'why', 'analysis', 'narrativeRole', 'hideEyebrow'
]);

const copyVal = v => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

/** Champs de contenu modifiés entre deux états d'une slide (copies indépendantes). */
export function contentDiff(before = {}, after = {}) {
  const out = {};
  for (const k of CONTENT_FIELDS) {
    const a = before?.[k], b = after?.[k];
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out[k] = copyVal(b);
  }
  return out;
}

/** Instantané des champs de contenu d'une slide. */
export function contentSnapshot(slide = {}) {
  const out = {};
  for (const k of CONTENT_FIELDS) if (slide?.[k] !== undefined) out[k] = copyVal(slide[k]);
  return out;
}

/** Copie d'une slide pour « Dupliquer » : contenu et direction artistique recopiés (objets clonés),
 *  image partagée par référence (aucune copie de la donnée en mémoire), aucun chargement en cours. */
export function duplicateSlide(s) {
  const out = {};
  for (const [k, v] of Object.entries(s || {})) {
    if (k === 'loading') continue;
    out[k] = copyVal(v);
  }
  return out;
}

/** Applique une opération de structure à une liste de slides (mutation).
 *  op : { type: 'insert', at, slide } | { type: 'delete', index } | { type: 'move', from, to } | { type: 'duplicate', index } */
export function applyStructuralOp(slides, op, makeSlide = s => s) {
  if (!Array.isArray(slides) || !op) return slides;
  if (op.type === 'duplicate') {
    // Chaque direction duplique SA slide (sa forme, son image)
    if (op.index >= 0 && op.index < slides.length) slides.splice(op.index + 1, 0, duplicateSlide(slides[op.index]));
  } else if (op.type === 'insert') {
    const at = Math.max(0, Math.min(slides.length, op.at | 0));
    slides.splice(at, 0, makeSlide(op.slide));
  } else if (op.type === 'delete') {
    if (op.index >= 0 && op.index < slides.length && slides.length > 1) slides.splice(op.index, 1);
  } else if (op.type === 'move') {
    if (op.from >= 0 && op.from < slides.length && op.to >= 0 && op.to < slides.length && op.from !== op.to) {
      const [m] = slides.splice(op.from, 1);
      slides.splice(op.to, 0, m);
    }
  }
  return slides;
}

const keyOf = s => String(s?.title || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Directions désalignées (anciens projets) : chaque slide active retrouve sa sœur par le titre,
 *  sinon une copie sans image est créée. */
export function reconcileSlides(otherSlides, activeSlides, makeSlide) {
  const pool = (otherSlides || []).slice();
  return activeSlides.map(a => {
    const k = keyOf(a);
    const j = pool.findIndex(o => o && keyOf(o) === k);
    if (j >= 0) return pool.splice(j, 1)[0];
    return makeSlide(a);
  });
}

/**
 * Opération de structure sur la direction active ET les deux autres.
 * @param {Array} directions state.directions
 * @param {number} activeIdx direction active
 * @param {Array} activeSlides slides de la direction active (mutées)
 * @param {object} op { type: 'insert', at, slide } | { type: 'delete', index } | { type: 'move', from, to }
 * @param {(slide, direction|null) => object} cloneFor copie d'une slide pour une direction (sans image)
 */
export function applyToAllDirections(directions, activeIdx, activeSlides, op, cloneFor) {
  const preLen = activeSlides.length;
  applyStructuralOp(activeSlides, op, s => cloneFor(s, directions?.[activeIdx] || null));
  (directions || []).forEach((d, k) => {
    if (!d || k === activeIdx) return;
    if (!Array.isArray(d.slides)) d.slides = [];
    if (d.slides === activeSlides) return;
    if (d.slides.length === preLen) applyStructuralOp(d.slides, op, s => cloneFor(s, d));
    else d.slides = reconcileSlides(d.slides, activeSlides, s => cloneFor(s, d));
  });
  return activeSlides;
}

/**
 * Contenu d'une slide (titre, conclusion, chiffres, données de graphique, listes) recopié dans les autres directions.
 * Alignement par position ; directions désalignées : par l'ancien titre.
 */
export function syncTextAcross(directions, activeIdx, index, patch, { activeLen = null, previousTitle = null } = {}) {
  let n = 0;
  (directions || []).forEach((d, k) => {
    if (!d || k === activeIdx || !Array.isArray(d.slides)) return;
    let target = null;
    if (activeLen == null || d.slides.length === activeLen) target = d.slides[index];
    else if (previousTitle != null) target = d.slides.find(s => keyOf(s) === keyOf({ title: previousTitle }));
    if (!target) return;
    // Contenu uniquement : un champ de direction artistique n'est jamais recopié
    for (const [k, v] of Object.entries(patch || {})) {
      if (DIRECTION_FIELDS.includes(k)) continue;
      if (v === undefined) delete target[k];
      else target[k] = copyVal(v);
    }
    n++;
  });
  return n;
}
