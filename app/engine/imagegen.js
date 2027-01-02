/* Moteur d'images sur mesure (F1 à F4).
 * Fonctions pures : bible de style par support, prompt par slide, consignes de retouche,
 * chaîne de fournisseurs avec repli. Aucun accès réseau ici : les fournisseurs sont injectés.
 */

const HEX = /^#[0-9a-f]{6}$/i;

export const PROVIDER_LABELS = { gemini: 'Gemini', openai: 'OpenAI', pollinations: 'IA gratuite' };

const COLOR_NAMES = [
  ['#FAF7F2', 'warm ivory'], ['#FFFFFF', 'pure white'], ['#0A1130', 'deep navy'], ['#155EEF', 'electric blue'],
  ['#0b0b0a', 'warm black'], ['#ece8e1', 'off-white'], ['#b9a27a', 'muted champagne gold'], ['#C2410C', 'burnt terracotta'],
  ['#15803D', 'forest green'], ['#9F1239', 'deep bordeaux'], ['#6D28D9', 'royal violet'], ['#E11D48', 'coral red'],
  ['#0B1120', 'midnight blue'], ['#38BDF8', 'sky blue'], ['#FBF6EE', 'sand beige'], ['#F6F7F2', 'soft cream']
];

function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Nom anglais approximatif d'une couleur hexadécimale (le plus proche de la liste). */
export function describeColor(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  let best = null;
  let bestD = Infinity;
  for (const [h, name] of COLOR_NAMES) {
    const c = hexToRgb(h);
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  return best || '';
}

function luminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 1;
  const lin = c => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

const DIRECTION_STYLES = {
  metaphor: {
    genre: 'premium editorial still-life photography: one clear hero object or scene that turns the idea into a visual metaphor',
    framing: 'clean composition around a single hero subject, generous calm negative space, subtle depth of field'
  },
  real: {
    genre: 'authentic documentary editorial photography of real professionals in real workplaces, 35mm lens, candid moments',
    framing: 'natural candid framing, subject on one side, calm background on the other'
  },
  typo: {
    genre: 'minimal premium editorial still life, a single object on a seamless backdrop',
    framing: 'centered minimal composition with very large empty areas'
  }
};

/**
 * F1 — Bible de style d'un support : identique pour toutes les slides d'un même deck et d'une même direction.
 * @param {{palette?:object, directionId?:string, audience?:string, artDirection?:string}} opts
 */
export function buildStyleBible(opts = {}) {
  const p = opts.palette || {};
  const bg = HEX.test(p.bg || '') ? p.bg : '#FAF7F2';
  const ink = HEX.test(p.ink || '') ? p.ink : '#0A1130';
  const accent = HEX.test(p.accent || '') ? p.accent : '#155EEF';
  const dark = luminance(bg) < 0.2;
  const dir = DIRECTION_STYLES[opts.directionId] || DIRECTION_STYLES.metaphor;
  const audience = String(opts.audience || '').toLowerCase();
  const playful = /coll[eé]g|[eé]l[eè]ve|grand public|enfant/.test(audience);

  const lighting = dark
    ? 'low-key cinematic lighting, warm soft highlights, deep velvety shadows'
    : 'soft natural morning daylight from a window, gentle long shadows';
  const materials = dark
    ? 'matte black surfaces, brushed metal, smoked glass, fine paper'
    : 'matte paper, warm light wood, cream stone, brushed metal';
  const paletteLine = `${describeColor(bg)} ${bg} as dominant background tone, ${describeColor(ink)} ${ink} for dark elements, ${describeColor(accent)} ${accent} as the only accent color, used sparingly`;
  const forbidden = [
    'no logos', 'no brand names', 'no watermark', 'no extra text or letters beyond the requested words',
    'no children', 'no clutter', 'no neon glow', 'no cheesy stock-photo look', 'no robots with human faces'
  ];
  const styleLine = [
    `Art direction: ${dir.genre}${playful ? ', with a light, witty touch' : ''}.`,
    `Color palette: ${paletteLine}.`,
    `Lighting: ${lighting}.`,
    `Materials: ${materials}.`,
    `Framing: ${dir.framing}.`,
    'Consistency: same set, same light and the same color grading as every other image of this series.'
  ].join(' ');

  return {
    id: `${opts.directionId || 'metaphor'}:${bg}:${ink}:${accent}`,
    palette: { bg, ink, accent },
    dark,
    lighting,
    materials,
    framing: dir.framing,
    forbidden,
    styleLine
  };
}

// Personnes et métiers (texte replié sans accents) : seuls cas où un visage peut apparaître dans l'image.
// Radical de 5 lettres ou plus = début de mot ; plus court = mot exact. Règle générale, aucun texte visé.
export const PERSON_STEMS = [
  'personne', 'personnes', 'humain', 'humains', 'homme', 'hommes', 'femme', 'femmes', 'gens', 'visage', 'portrait',
  'client', 'clients', 'cliente', 'collaborat', 'collegue', 'salarie', 'employe', 'equipe', 'equipes', 'manager',
  'dirigeant', 'patron', 'directeur', 'directrice', 'fondateur', 'fondatrice', 'entrepreneu', 'artisan', 'commercant',
  'vendeur', 'vendeuse', 'conseiller', 'conseillere', 'technicien', 'ingenieur', 'medecin', 'infirmi', 'docteur',
  'avocat', 'comptable', 'boulanger', 'boulangere', 'cuisinier', 'chef', 'serveur', 'serveuse', 'coiffeu', 'plombier',
  'electricien', 'mecanicien', 'agriculteu', 'enseignant', 'professeur', 'formateur', 'formatrice', 'eleve', 'etudiant',
  'recruteu', 'candidat', 'stagiaire', 'architecte', 'pharmacien', 'kine', 'developpeu', 'designer', 'consultant',
  'patient', 'patients', 'utilisateur', 'utilisatrice', 'citoyen', 'habitant', 'parent', 'parents', 'famille', 'enfant'
];

function foldFr(text) {
  return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

/** Le texte parle-t-il explicitement d'une personne ou d'un métier ? */
export function mentionsPerson(text) {
  const words = foldFr(text);
  return words.some(w => PERSON_STEMS.some(st => (st.length >= 5 ? w.startsWith(st) : w === st)));
}

/** Interdits d'une slide : ceux de la bible + visages en gros plan si le texte ne parle pas d'une personne. */
export function forbiddenForSlide(slide = {}, bible = {}) {
  const text = [slide.title, slide.caption, slide.analysis?.keyMessage, slide.quote].filter(Boolean).join(' ');
  const base = Array.isArray(bible.forbidden) ? bible.forbidden : [];
  if (mentionsPerson(text)) return base.slice();
  return [...base, 'no human faces', 'no close-up portraits of people', 'no person as the main subject'];
}

/** Mots du texte de la slide (pour vérifier qu'un chiffre dans l'image vient bien de l'utilisateur). */
function slideNumbers(slide = {}) {
  const raw = [slide.title, slide.caption, slide.leftCol, slide.rightCol, slide.chartData, slide.quote].filter(Boolean).join(' ');
  return new Set((raw.match(/\d+(?:[.,]\d+)?/g) || []));
}

/**
 * F2 / A3 — Texte intégré à l'image : 4 mots au plus, 28 caractères au plus,
 * aucun chiffre qui ne figure pas déjà dans la slide.
 */
export function sanitizeImageText(text, slide = {}) {
  let t = String(text || '').replace(/[«»"“”]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const words = t.split(' ');
  if (words.length > 4) t = words.slice(0, 4).join(' ');
  if (t.length > 28) t = t.slice(0, 28).replace(/\s+\S*$/, '').trim();
  const nums = t.match(/\d+(?:[.,]\d+)?/g) || [];
  if (nums.length) {
    const allowed = slideNumbers(slide);
    if (nums.some(n => !allowed.has(n))) return '';
  }
  return t;
}

/** Texte entre guillemets français dans une consigne visuelle ou une métaphore (« ZONE INTERDITE »). */
export function findQuotedImageText(slide = {}, concept = {}) {
  const sources = [concept.imageText, slide.imageText, slide.visualDirective, slide.visualMetaphor, concept.scene].filter(Boolean);
  for (const s of sources) {
    if (s === concept.imageText || s === slide.imageText) return String(s);
    const m = String(s).match(/«\s*([^»]{1,40})\s*»|"([^"]{1,40})"/);
    if (m) return (m[1] || m[2] || '').trim();
  }
  return '';
}

export function aspectWord(aspectRatio = '16:9') {
  const [w, h] = String(aspectRatio).split(':').map(Number);
  if (!w || !h) return 'landscape';
  if (Math.abs(w - h) < 0.01) return 'square';
  return w > h ? 'landscape' : 'portrait';
}

/**
 * F2 — Prompt d'image d'une slide : scène concrète + texte intégré + bible + interdits.
 */
/* Bichromie active : les couleurs froides ou acidulées des métaphores sont retirées de la scène,
 * l'image est demandée directement dans la palette noir chaud et champagne du support. */
// Mots de couleur anglais uniquement (les scènes sont rédigées en anglais) ; jamais « rose », « jaune » français, qui ont d'autres sens
// Adjectifs de couleur anglais en minuscules seulement (« Blue Origin », nom propre, est gardé) ;
// remplacés par « champagne » pour que la phrase garde son sens (« a teal and purple gradient » → « a champagne gradient »)
const COLD_COLOR_WORDS = /\b(?:(?:electric|deep|navy|royal|sky|baby|neon|bright|pastel)\s+)?(?:blue|navy|cyan|turquoise|teal|pastel|neon|yellow|purple|violet|lime)\b/g;
export function warmPaletteScene(scene) {
  return String(scene || '')
    .replace(COLD_COLOR_WORDS, 'champagne')
    .replace(/\bchampagne(?:\s*(?:,|and|or|&)\s*champagne)+\b/g, 'champagne')
    .replace(/\bchampagne\s+champagne\b/g, 'champagne')
    .replace(/\s{2,}/g, ' ').trim();
}
export const DUOTONE_STYLE = 'Warm black and champagne palette, low-key warm light, rich shadows; no blue, no pastel, no saturated colors.';

export function buildSlideImagePrompt(slide = {}, concept = {}, bible = buildStyleBible(), opts = {}) {
  let scene = String(
    concept.scene || slide.analysis?.scene || slide.visualMetaphor || slide.imagePrompt || slide.title || 'a calm editorial workspace'
  ).replace(/\s+/g, ' ').trim();
  // Scène tapée par l'utilisateur : jamais modifiée (seule la consigne de palette est ajoutée)
  if (opts.duotone && !opts.userScene) scene = warmPaletteScene(scene) || 'a calm editorial workspace';
  const message = String(slide.analysis?.keyMessage || slide.title || '').replace(/\s+/g, ' ').trim();
  const imageText = sanitizeImageText(findQuotedImageText(slide, concept), slide);
  const ratio = aspectWord(opts.aspectRatio);
  const textClause = imageText
    ? `The only readable text in the image is "${imageText}", written naturally on an object of the scene, spelled exactly as given, in French.`
    : 'The image contains no readable text at all.';
  return [
    `Create a ${ratio} image for a premium LinkedIn carousel slide.`,
    `Scene: ${scene}.`,
    message ? `The image must make this message obvious at first glance: "${message.slice(0, 140)}".` : '',
    textClause,
    bible.styleLine,
    opts.duotone ? DUOTONE_STYLE : '',
    'Keep a calm, empty area where a headline can be placed.',
    `Avoid: ${forbiddenForSlide(slide, bible).join(', ')}.`
  ].filter(Boolean).join(' ');
}

const REFINEMENTS = [
  [/plus\s+chaleureu(x|se)|plus\s+chaud/, 'warmer golden light and warmer color grading'],
  [/plus\s+froid/, 'cooler, crisp daylight'],
  [/plus\s+sombre|plus\s+dark/, 'darker, low-key lighting'],
  [/plus\s+lumineu(x|se)|plus\s+clair/, 'brighter, high-key lighting'],
  [/vue\s+(de|du)\s+dessus|a\s+plat|flat\s*lay/, 'top-down flat lay view'],
  [/gros\s+plan|plus\s+pr[eè]s/, 'close-up shot'],
  [/plan\s+large|plus\s+loin/, 'wide shot with more context'],
  [/plus\s+sobre|plus\s+minimal|[eé]pur[eé]|moins\s+charg[eé]/, 'more minimal: fewer objects, more negative space'],
  [/plus\s+dr[oô]le|humour|amusant|dr[oô]le/, 'add a playful, witty visual twist'],
  [/sans\s+(personne|humain|gens)/, 'no people at all'],
  [/avec\s+(une\s+|des\s+)?(personne|humain|gens|collaborat)/, 'include a professional adult person in a natural candid pose'],
  [/\b3\s*d\b/, 'premium 3D render with soft studio light'],
  [/r[eé]aliste|photo\b/, 'ultra realistic photograph'],
  [/illustration|dessin/, 'refined editorial illustration'],
  [/plus\s+premium|plus\s+luxe|haut\s+de\s+gamme/, 'more premium: refined materials, luxury magazine finish'],
  [/plus\s+color[eé]|plus\s+de\s+couleur/, 'slightly more vivid colors while keeping the palette']
];

function normalizeFr(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * F4 / A4 — Applique une consigne de retouche en français. Retourne le prompt modifié et la liste des ajustements.
 */
export function applyRefinement(prompt, instruction) {
  const base = String(prompt || '').replace(/\s*Adjustments:[^]*$/, '').trim();
  const previous = (String(prompt || '').match(/Adjustments:\s*([^]*)$/) || [])[1] || '';
  const instr = String(instruction || '').trim();
  if (!instr) return { prompt: String(prompt || ''), applied: [] };
  const n = normalizeFr(instr);
  const applied = [];
  for (const [re, en] of REFINEMENTS) {
    if (re.test(n) || re.test(instr.toLowerCase())) applied.push(en);
  }
  if (!applied.length) applied.push(`as requested by the user (in French): "${instr.slice(0, 160)}"`);
  const all = [previous.replace(/\.$/, ''), ...applied].filter(Boolean).join('; ');
  return { prompt: `${base} Adjustments: ${all}.`, applied };
}

/** Ordre des fournisseurs selon les clés disponibles. */
export function planProviders({ hasGemini = false, hasOpenAI = false, allowFree = true, preferred = '' } = {}) {
  const list = [];
  if (hasGemini) list.push('gemini');
  if (hasOpenAI) list.push('openai');
  if (preferred && list.includes(preferred)) {
    list.splice(list.indexOf(preferred), 1);
    list.unshift(preferred);
  }
  if (allowFree) list.push('pollinations');
  return list;
}

function isFatalForChain(err) {
  return err && err.name === 'AbortError';
}

/**
 * F3 / A5 — Essaie chaque fournisseur dans l'ordre ; passe au suivant en cas d'échec (quota, facturation, 404, réseau).
 * @param {{prompt:string, aspectRatio?:string, signal?:AbortSignal, providers:string[], impl:Object<string,Function>}} opts
 * @returns {Promise<{dataUrl:string, provider:string, errors:string[]}>}
 */
export async function generateCustomImage({ prompt, aspectRatio = '16:9', signal = null, providers = [], impl = {} } = {}) {
  const errors = [];
  const kinds = [];
  for (const name of providers) {
    const fn = impl[name];
    if (typeof fn !== 'function') continue;
    if (signal?.aborted) {
      const e = new Error('Génération annulée.');
      e.name = 'AbortError';
      throw e;
    }
    try {
      const dataUrl = await fn(prompt, aspectRatio, signal);
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        return { dataUrl, provider: name, errors };
      }
      errors.push(`${PROVIDER_LABELS[name] || name} : réponse sans image`);
    } catch (e) {
      if (isFatalForChain(e)) throw e;
      kinds.push(e?.kind || '');
      const msg = String(e?.message || e);
      errors.push(`${PROVIDER_LABELS[name] || name} : ${/failed to fetch|networkerror|load failed/i.test(msg) ? 'réseau indisponible' : msg}`);
    }
  }
  const err = new Error(errors.length ? `Aucun fournisseur d'images n'a abouti (${errors.join(' ; ')}).` : 'Aucun fournisseur d\'images disponible.');
  err.providerErrors = errors;
  // Tous les fournisseurs refusent pour la même raison (clé, quota) : motif typé conservé
  if (kinds.length && kinds.every(k => k && k === kinds[0])) err.kind = kinds[0];
  throw err;
}


/** Version courte du prompt (220 caractères) pour le générateur gratuit, qui tronque les prompts longs. */
export function buildCompactPrompt(slide = {}, concept = {}, bible = buildStyleBible()) {
  const scene = String(concept.scene || slide.visualMetaphor || slide.title || 'editorial still life').replace(/\s+/g, ' ').trim();
  const p = bible.palette || {};
  const noFace = mentionsPerson([slide.title, slide.caption].filter(Boolean).join(' ')) ? '' : ', no faces';
  const tail = `, ${describeColor(p.bg)} and ${describeColor(p.ink)} palette, ${describeColor(p.accent)} accents, ${bible.dark ? 'low-key light' : 'soft daylight'}, editorial photo, no text${noFace}`;
  const room = Math.max(60, 220 - tail.length);
  return (scene.length > room ? scene.slice(0, room).replace(/\s+\S*$/, '') : scene) + tail;
}

/**
 * Verdict du vérificateur d'image (Gemini) : un contrôle présent n'est pas une acceptation.
 * @param {null|{score:number, hasBrand?:boolean, hasChild?:boolean, contradictsText?:boolean}} check
 * @returns {{checked:boolean, accepted:boolean, verified:boolean, reasons:string[], score:number|null}}
 */
export function imageVerdict(check, { minScore = 7 } = {}) {
  if (!check || typeof check !== 'object') return { checked: false, accepted: true, verified: false, reasons: [], score: null };
  const reasons = [];
  const score = Number(check.score);
  if (check.hasBrand) reasons.push('marque visible');
  if (check.hasChild) reasons.push('enfant visible');
  if (check.contradictsText) reasons.push('contredit le texte');
  if (!Number.isFinite(score) || score < minScore) reasons.push(`score ${Number.isFinite(score) ? score : '?'}/10`);
  const accepted = !reasons.length;
  return { checked: true, accepted, verified: accepted, reasons, score: Number.isFinite(score) ? score : null };
}
