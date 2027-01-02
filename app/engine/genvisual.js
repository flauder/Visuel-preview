/* Visuels éditoriaux génératifs (sans clé, sans réseau) : choix du sens et de la stratégie d'image.
 * Fonctions pures : aucune dépendance au navigateur. Le dessin est dans app/genart.js.
 *
 * Un visuel génératif = une icône Lucide qui porte le sens de la slide (voir icons.js) +
 * un motif géométrique métaphorique (boucle, flux, calques, réseau, horizon, périmètre, écho, orbite).
 * Règles générales sur les mots du texte : aucune ne vise un texte précis.
 */
import { foldWords, pickIcon, NEUTRAL_ICONS } from './icons.js';

export const GEN_MOTIFS = ['orbit', 'loop', 'flow', 'layers', 'network', 'horizon', 'guard', 'echo'];

// Ordre = priorité. Un radical de 4 lettres ou plus couvre le début des mots ; plus court = mot exact.
export const MOTIF_LEXICON = [
  ['loop', ['boucle', 'boucles', 'cycle', 'cycles', 'iter', 'iteratif', 'recommenc', 'routine', 'cyclique']],
  ['guard', ['limit', 'risque', 'risques', 'mauvais', 'mauvaise', 'erreur', 'danger', 'valid', 'control', 'securit', 'protect', 'vigilan', 'sensible', 'sensibles', 'prudence', 'interdit']],
  ['horizon', ['vision', 'futur', 'avenir', 'demain', 'horizon', 'objectif', 'ambition', 'anticip', 'prevoi', 'prevision', 'strateg', 'perspective', 'tendance']],
  ['echo', ['question', 'questions', 'repond', 'reponse', 'reponses', 'dialogu', 'convers', 'echange', 'ecoute', 'message', 'parole', 'demande']],
  ['flow', ['agir', 'agit', 'action', 'actions', 'execut', 'etape', 'etapes', 'processus', 'parcours', 'chemin', 'delegu', 'avanc', 'mission', 'livr', 'flux']],
  ['layers', ['couche', 'couches', 'contexte', 'niveau', 'niveaux', 'socle', 'empil', 'strate', 'architectur', 'document', 'documente', 'documentees', 'dossier']],
  ['network', ['reseau', 'reseaux', 'donnee', 'donnees', 'connect', 'systeme', 'ecosysteme', 'data', 'analys', 'relie', 'lien', 'liens']],
  ['orbit', ['agent', 'agents', 'robot', 'robots', 'ia', 'intelligen', 'autonom', 'assistant', 'machine', 'automat']]
];

const ROTATION = ['orbit', 'horizon', 'network', 'layers', 'flow', 'echo'];

function stemMatches(word, stem) {
  return stem.length >= 4 ? word.startsWith(stem) : word === stem;
}

function slideText(slide = {}) {
  return [slide.title, slide.caption, slide.analysis?.keyMessage].filter(Boolean).join(' ');
}

/** Motifs qui correspondent au texte, par ordre de priorité (titre avant légende). */
export function motifsFor(slide = {}) {
  const out = [];
  for (const words of [foldWords(slide.title), foldWords(slideText(slide))]) {
    for (const [motif, stems] of MOTIF_LEXICON) {
      if (out.includes(motif)) continue;
      if (words.some(w => stems.some(st => stemMatches(w, st)))) out.push(motif);
    }
  }
  if (/\?\s*$/.test(String(slide.title || slide.caption || '').trim()) && !out.includes('echo')) out.push('echo');
  return out;
}

function hashStr(s) {
  let h = 2166136261;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Visuel d'une slide isolée (repli quand le plan du deck n'est pas fourni). */
// Pronoms : trop faibles pour porter un visuel (« vous » ne doit pas donner une silhouette).
const WEAK_WORDS = /\b(vous|vos|votre|nous|nos|notre|moi|je|tu|on)\b/gi;

/* Familles de visuels génératifs, une par direction créative (aucune image commune entre directions) :
 *  - metaphor : grande icône au trait + motif en orbite (symbole) ;
 *  - real     : composition architecturale (sol en perspective, volumes, parcours, horizon) ;
 *  - typo     : motif typographique (mot clé du titre en très grand corps, filets, repères). */
export const GEN_FAMILIES = ['metaphor', 'real', 'typo'];
export function familyFor(slide = {}) {
  return GEN_FAMILIES.includes(slide?.directionId) ? slide.directionId : 'metaphor';
}

const KEYWORD_STOP = new Set(['votre', 'notre', 'leurs', 'cette', 'comme', 'aussi', 'avec', 'dans', 'pour', 'sans', 'mais', 'donc', 'alors', 'chaque', 'toute', 'toutes', 'tous', 'plus', 'moins', 'entre', 'vers', 'quand', 'quelle', 'quelles', 'quel', 'quels', 'aimeriez', 'pouvez', 'doivent', 'peut', 'cela', 'celle', 'ceux', 'elles', 'etre', 'avoir', 'fait', 'faire', 'exemple', 'classique', 'souhaite']);
/** Mot du titre qui porte le sens (celui qui a donné le motif, sinon le plus long), tel qu'écrit. */
export function keywordFor(slide = {}) {
  const fromTitle = keywordIn(slide.title);
  return fromTitle || keywordIn(slide.caption);
}
function keywordIn(text) {
  const raw = String(text || '').replace(/\n/g, ' ');
  const words = raw.match(/[\p{L}][\p{L}’'-]*/gu) || [];
  const fold = w => foldWords(w)[0] || '';
  const cands = words.filter(w => w.length >= 4 && !KEYWORD_STOP.has(fold(w)) && !/^(vous|nous|ils|elles)$/i.test(w));
  for (const [, stems] of MOTIF_LEXICON) {
    const hit = cands.find(w => stems.some(st => stemMatches(fold(w), st)));
    if (hit) return hit.toLowerCase();
  }
  const best = cands.slice().sort((a, b) => b.length - a.length)[0];
  return best ? best.toLowerCase() : '';
}

export function pickGenerativeVisual(slide = {}, index = 0, used = { icons: new Set(), motifs: new Set() }) {
  const strip = t => String(t || '').replace(WEAK_WORDS, ' ');
  const label = strip(slide.title);
  const desc = strip([slide.caption, slide.analysis?.keyMessage].filter(Boolean).join(' '));
  let icon = pickIcon(label, desc, used.icons);
  // Toutes les icônes pertinentes déjà prises : on réutilise la plus juste plutôt qu'une forme neutre
  if (NEUTRAL_ICONS.includes(icon)) icon = pickIcon(label, desc, new Set());
  const semanticIcon = !NEUTRAL_ICONS.includes(icon);
  const candidates = motifsFor(slide);
  let motif = candidates.find(m => !used.motifs.has(m));
  if (!motif && slide.kind === 'cover') motif = 'orbit';
  if (!motif) motif = candidates[0] || ROTATION.find(m => !used.motifs.has(m)) || ROTATION[index % ROTATION.length];
  if (slide.kind === 'cover' && !candidates.length) motif = 'orbit';
  const family = familyFor(slide);
  // Métaphore : une page sur deux (hors couverture), le mot qui porte le sens en très grand corps au lieu
  // de l'icône dans des anneaux — jamais deux visuels « icône en orbite » consécutifs (D-04)
  const kw = keywordFor(slide);
  const look = family === 'metaphor' && slide.kind !== 'cover' && slide.kind !== 'closing' && index % 2 === 0 && kw ? 'word' : 'emblem';
  return {
    source: 'generative',
    family,
    look,
    word: family === 'typo' || look === 'word' ? kw : '',
    icon: semanticIcon ? icon : '',
    motif,
    seed: hashStr(`${slide.title}|${index}`),
    key: hashStr(slideText(slide))
  };
}

/**
 * Plan du deck : icônes distinctes d'une slide à l'autre, motifs variés quand le texte le permet.
 * La couverture passe en premier ; elle reçoit le motif le plus fort.
 */
/** Fige le visuel dessiné actuel d'une slide (appelé avant qu'une correction de texte ne le change). */
export function lockGenerative(plan, slide, index) {
  const e = planEntryFor(plan, slide, index);
  return { icon: e.icon || '', motif: e.motif, word: e.word || '', family: e.family || 'metaphor', seed: e.seed };
}

export function planGenerativeVisuals(slides = []) {
  const used = { icons: new Set(), motifs: new Set() };
  return (Array.isArray(slides) ? slides : []).map((s, i) => {
    const v = pickGenerativeVisual(s || {}, i, used);
    if (v.icon) used.icons.add(v.icon);
    used.motifs.add(v.motif);
    return v;
  });
}

/** Le visuel du plan correspond-il encore à cette slide (texte inchangé) ? */
export function planEntryFor(plan, slide, index) {
  // Visuel figé par une correction de texte : gardé tant que la famille (direction) est la même
  const lk = slide?.genLock;
  if (lk && lk.motif && (lk.family || 'metaphor') === familyFor(slide)) {
    const base = pickGenerativeVisual(slide, index);
    // Le mot affiché en grand suit toujours le texte actuel (jamais un mot qui n'y figure plus) — B10
    return { ...base, icon: lk.icon ?? base.icon, motif: lk.motif, seed: Number.isFinite(lk.seed) ? lk.seed : base.seed };
  }
  const e = Array.isArray(plan) ? plan[index] : null;
  // Le plan d'une autre direction ne sert jamais : même texte, mais autre famille de visuel
  if (e && e.key === hashStr(slideText(slide)) && (e.family || 'metaphor') === familyFor(slide)) return e;
  return pickGenerativeVisual(slide, index);
}

// Banque libre sans clé (Openverse, Wikimedia) : seules les photos très pertinentes sont gardées.
export const FREE_BANK_MIN_SCORE = 0.8;
export const PEXELS_MIN_SCORE = 0.3;

/** Seuil de pertinence selon la banque utilisée. */
/* En bichromie, la photo est retraitée (noir et champagne) : une photo libre moins littérale reste
 * élégante et cohérente avec le support. Le nom concret principal reste exigé dans ses métadonnées. */
export const DUOTONE_FREE_MIN_SCORE = 0.6;
export function bankThreshold({ hasPexels = false, duotone = false } = {}) {
  if (hasPexels) return PEXELS_MIN_SCORE;
  return duotone ? DUOTONE_FREE_MIN_SCORE : FREE_BANK_MIN_SCORE;
}

/**
 * Que faire quand la banque n'a rien donné de pertinent ?
 *  - clé IA : image sur mesure (Gemini / OpenAI) ;
 *  - sans clé : visuel génératif dessiné, jamais d'appel automatique à l'IA gratuite (qualité trop aléatoire).
 */
export function fallbackStrategy({ hasAiKey = false } = {}) {
  return hasAiKey ? 'ai' : 'generative';
}
