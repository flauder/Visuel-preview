/* Images par direction créative. Module pur (testable dans Node).
 *
 * Chaque direction a ses propres slides (state.directions[i].slides) : mise en page ET images.
 * L'image d'une slide dans une direction = directions[i].slides[j].image (+ imageMeta) ; la direction
 * active est exposée dans state.slides (même tableau, mêmes objets). Ce module fournit :
 *  - les requêtes de banque propres à chaque direction (Métaphore : symbole ; Réel : scène concrète) ;
 *  - l'inventaire des URL déjà utilisées (aucune photo en double d'une direction à l'autre) ;
 *  - l'empaquetage pour la sauvegarde (la direction active n'est pas écrite deux fois) ;
 *  - la migration des anciens projets (images rattachées à la direction active uniquement).
 */
import { foldWords } from './icons.js';
import { motifsFor } from './genvisual.js';
import { getMetaphors } from './creative.js';

export const DIRECTION_IDS = ['metaphor', 'real', 'typo'];

// Métaphores « concrètes » (un métier, un produit) : réservées à la direction Réel
const CONCRETE_METAPHORS = new Set(['boulangerie', 'atelier', 'commercial', 'vehicule_premium', 'habitacle', 'formation', 'etudiants', 'collegiens_ia', 'logiciel']);
// Repli symbolique selon le motif du texte (même lexique que les visuels génératifs)
const MOTIF_TO_METAPHOR = {
  loop: 'processus', guard: 'controle', horizon: 'strategie', echo: 'ecoute',
  flow: 'choix_du_chemin', layers: 'architecture_systeme', network: 'reseau', orbit: 'autonomie'
};

function stemHit(words, kw) {
  const k = foldWords(kw).join('');
  if (!k) return false;
  return words.some(w => (k.length >= 4 ? w.startsWith(k) : w === k));
}

function slideOwnText(slide = {}) {
  return [slide.title, slide.caption, slide.analysis?.keyMessage].filter(Boolean).join(' ');
}

/**
 * Concept symbolique pour la direction Métaphore : la métaphore la plus proche du texte de CETTE slide
 * (sans le thème du deck, qui ramènerait toutes les slides au même symbole), jamais deux fois la même.
 */
export function metaphorConceptFor(slide = {}, used = new Set(), list = null) {
  const metaphors = (Array.isArray(list) && list.length ? list : getMetaphors()).filter(m => !CONCRETE_METAPHORS.has(m.id));
  const words = foldWords(slideOwnText(slide));
  const titleWords = foldWords(slide.title);
  let best = null;
  let bestScore = 0;
  for (const m of metaphors) {
    if (used.has(m.id)) continue;
    let score = 0;
    for (const kw of m.keywords || []) {
      if (stemHit(titleWords, kw)) score += 3;
      else if (stemHit(words, kw)) score += 2;
    }
    if (score > bestScore) { bestScore = score; best = m; }
  }
  if (!best) {
    for (const motif of motifsFor(slide)) {
      const m = metaphors.find(x => x.id === MOTIF_TO_METAPHOR[motif] && !used.has(x.id));
      if (m) { best = m; break; }
    }
  }
  if (!best) best = metaphors.find(m => !used.has(m.id)) || null;
  if (!best) return null;
  used.add(best.id);
  return {
    id: 'A',
    approach: 'Métaphore visuelle',
    metaphorId: best.id,
    title: `Métaphore · ${best.notion}`,
    scene: best.scene,
    visualQuery: best.visualQuery,
    imagePrompt: `${best.scene}, refined editorial art direction, natural shadows, high contrast clarity`
  };
}

// Scènes de travail concrètes (règles générales sur les mots du texte, aucune ne vise un texte précis)
const REAL_SCENES = [
  [['valid', 'approuv', 'signat', 'humain', 'controle', 'verifi', 'depense'], 'documents signing desk', 'Manager reviewing and signing printed documents at an office desk, natural daylight, candid documentary photo, no text'],
  [['client', 'clients', 'servic', 'accueil'], 'customer service counter', 'Employee serving a customer at a bright shop counter, candid documentary photo, no text'],
  [['equipe', 'reunion', 'collabor', 'ensemble'], 'team meeting office', 'Small team meeting around a table in a bright office, candid documentary photo, no text'],
  [['donnee', 'donnees', 'analys', 'tableau', 'chiffre', 'rapport'], 'laptop charts analysis', 'Analyst studying charts on a laptop in a calm office, natural window light, candid photo, no text'],
  [['vente', 'ventes', 'boutique', 'commerce', 'magasin'], 'shop owner counter', 'Shop owner working behind the counter of a small store, warm natural light, candid photo, no text'],
  [['question', 'questions', 'repond', 'assistant', 'conversation'], 'laptop typing desk', 'Person typing a question on a laptop at a wooden desk, natural light, candid photo, no text'],
  [['tache', 'taches', 'repetiti', 'deleg', 'email', 'mail'], 'paperwork laptop desk', 'Office worker handling paperwork and a laptop at a desk, natural light, candid documentary photo, no text']
];

const VAGUE_TERMS = new Set(['human', 'hand', 'hands', 'person', 'people', 'man', 'woman', 'object', 'thing']);

function realSceneFromText(slide) {
  const words = foldWords(slideOwnText(slide));
  for (const [stems, query, scene] of REAL_SCENES) {
    if (stems.some(st => words.some(w => (st.length >= 4 ? w.startsWith(st) : w === st)))) return { query, scene };
  }
  return { query: 'laptop office desk', scene: 'Professional working on a laptop in a bright contemporary office, candid documentary photo, no text' };
}

/**
 * Concept de situation réelle pour la direction Réel : la scène concrète du texte (sujet analysé),
 * sinon une scène de travail déduite des mots de la slide ; jamais la requête symbolique de Métaphore.
 */
export function realConceptFor(slide = {}, avoidQueries = new Set()) {
  const base = Array.isArray(slide.concepts) ? slide.concepts[1] : null;
  const analysed = String(slide.analysis?.visualQuery || '').trim();
  let query = analysed || String(base?.visualQuery || '').trim();
  let scene = base?.scene || '';
  const metaphorQueries = new Set((getMetaphors() || []).filter(m => !CONCRETE_METAPHORS.has(m.id)).map(m => m.visualQuery));
  // Requête trop vague pour une scène de terrain (« human hand » vient souvent d'une expression : « garder la main »)
  const vague = !!query && foldWords(query).every(w => VAGUE_TERMS.has(w));
  if (!query || vague || avoidQueries.has(query) || metaphorQueries.has(query)) {
    const r = realSceneFromText(slide);
    query = r.query;
    scene = r.scene;
  }
  avoidQueries.add(query);
  return {
    id: 'B',
    approach: 'Situation réelle',
    title: 'Mise en situation concrète',
    scene: scene || `Everyday professional scene showing ${query}, candid documentary photo, no text`,
    visualQuery: query,
    imagePrompt: `${scene || query}, authentic documentary framing, subtle warm tones`
  };
}

/**
 * Concepts d'image de toutes les slides d'une direction (dans l'ordre du deck, pour éviter les doublons).
 * Une slide dont le concept a été choisi par l'utilisateur garde son concept.
 */
export function imageConceptsForDirection(slides = [], directionId = 'metaphor', nonImageKinds = []) {
  const usedMetaphors = new Set();
  const usedQueries = new Set();
  return (Array.isArray(slides) ? slides : []).map(s => {
    if (!s || nonImageKinds.includes(s.kind)) return null;
    const chosen = Array.isArray(s.concepts) ? (s.concepts[s.conceptChosen?.index ?? 0] || s.concepts[0]) : null;
    if (s.conceptChosen?.chosenBy === 'user' && chosen) return chosen;
    if (directionId === 'metaphor') return metaphorConceptFor(s, usedMetaphors) || chosen;
    if (directionId === 'real') return realConceptFor(s, usedQueries);
    return chosen;
  });
}

/** URL source de toutes les images déjà posées, toutes directions confondues. */
export function collectUsedUrls(slides = [], directions = []) {
  const used = new Set();
  const add = list => (Array.isArray(list) ? list : []).forEach(sl => {
    const u = sl?.imageMeta?.sourceUrl;
    if (typeof u === 'string' && u.trim()) used.add(u.trim());
  });
  add(slides);
  (Array.isArray(directions) ? directions : []).forEach(d => add(d?.slides));
  return used;
}

/** Slides d'une direction à qui il manque une image (images choisies par l'utilisateur jamais remplacées). */
export function missingImageIndices(slides = [], nonImageKinds = [], { skipGenerative = false } = {}) {
  const out = [];
  (Array.isArray(slides) ? slides : []).forEach((s, i) => {
    if (!s || s.image || nonImageKinds.includes(s.kind) || s.imageMeta?.chosenBy === 'user') return;
    if (skipGenerative && s.imageMeta?.source === 'generative') return; // déjà traitée : visuel génératif retenu
    out.push(i);
  });
  return out;
}

/** Pour la sauvegarde : la direction active est déjà dans `slides`, elle n'est pas écrite deux fois. */
export function packDirections(directions = [], activeIndex = 0) {
  return (Array.isArray(directions) ? directions : []).map((d, i) => ({ ...d, slides: i === activeIndex ? null : (Array.isArray(d?.slides) ? d.slides : []) }));
}

/** Inverse de packDirections : la direction active reprend exactement le tableau `slides`. */
export function unpackDirections(directions = [], activeIndex = 0, slides = []) {
  return (Array.isArray(directions) ? directions : []).map((d, i) => ({ ...d, slides: i === activeIndex || !Array.isArray(d?.slides) ? (i === activeIndex ? slides : []) : d.slides }));
}

/**
 * Projet sauvegardé (ou importé) → images rattachées à leur direction.
 *  - La direction active reprend `slides` (dernières retouches et images) ;
 *  - ancien projet : une image présente dans une autre direction et identique à une image de la
 *    direction active est retirée (elle venait d'un partage) sauf si l'utilisateur l'avait posée là ;
 *  - chaque slide connaît sa direction (directionId), utile au choix du visuel génératif.
 */
export function migrateProject(saved) {
  if (!saved || typeof saved !== 'object') return saved;
  const slides = Array.isArray(saved.slides) ? saved.slides : [];
  const dirs = Array.isArray(saved.directions) ? saved.directions.filter(d => d && typeof d === 'object') : [];
  if (!dirs.length) return { ...saved, directions: [], activeDirection: 0 };
  let ai = Number.isInteger(saved.activeDirection) ? saved.activeDirection : 0;
  if (ai < 0 || ai >= dirs.length) ai = 0;
  const activeImages = new Set(slides.map(s => s?.image).filter(v => typeof v === 'string' && v));
  const out = dirs.map((d, i) => {
    const id = typeof d.id === 'string' && d.id ? d.id : DIRECTION_IDS[i] || `dir${i}`;
    if (i === ai) {
      slides.forEach(s => { if (s && !s.directionId) s.directionId = id; });
      return { ...d, id, slides };
    }
    const list = (Array.isArray(d.slides) ? d.slides : []).map(s => {
      if (!s || typeof s !== 'object') return s;
      const c = { ...s };
      if (!c.directionId) c.directionId = id;
      if (c.image && activeImages.has(c.image) && c.imageMeta?.chosenBy !== 'user') {
        c.image = '';
        delete c.imageMeta;
      }
      return c;
    });
    return { ...d, id, slides: list };
  });
  return { ...saved, slides, directions: out, activeDirection: ai };
}
