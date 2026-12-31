/* Retouche en langage naturel (F10). Fonction pure : phrase française → liste d'actions.
 * Les actions sont appliquées par main.js. Si rien n'est compris, main.js peut demander à Gemini.
 */

const ORDINALS = {
  premiere: 1, premier: 1, un: 1, une: 1, deux: 2, deuxieme: 2, seconde: 2, second: 2, trois: 3, troisieme: 3,
  quatre: 4, quatrieme: 4, cinq: 5, cinquieme: 5, six: 6, sixieme: 6, sept: 7, septieme: 7, huit: 8, huitieme: 8,
  neuf: 9, neuvieme: 9, dix: 10, dixieme: 10, onze: 11, douze: 12
};

const KIND_WORDS = [
  [/radar|araignee/, 'radar'],
  [/barres?|histogramme/, 'bar'],
  [/courbe|tendance/, 'line'],
  [/anneau|donut|camembert/, 'donut'],
  [/cycle|boucle/, 'cycle'],
  [/frise|etapes|chronolog|timeline/, 'timeline'],
  [/piliers|colonnes/, 'pillars'],
  [/citation/, 'quote'],
  [/chiffres?\s+cles?|chiffre\s+cle|chiffres/, 'metrics'],
  [/comparaison|avant\s*\/?\s*apres|avant\s+apres|diptyque/, 'split'],
  [/infographie/, 'infographic'],
  [/cote\s+a\s+cote/, 'photo-round'],
  [/pleine\s+page|photo\s+immersive|immersive|grande\s+photo/, 'photo'],
  [/typo(graphie|graphique)?|texte\s+seul|sans\s+photo|monumental/, 'typo'],
  [/cloture|appel\s+a\s+l.action|conclusion\s+finale/, 'closing'],
  [/couverture/, 'cover'],
  [/photo/, 'photo']
];

const IMAGE_ADJ = /(chaleureu|chaud|froid|sombre|lumineu|clair|dessus|gros\s+plan|plan\s+large|sobre|minimal|epure|drole|humour|realiste|illustration|dessin|\b3d\b|premium|luxe|colore|personne|humain|gens)/;

export function normalizeCommand(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
}

function toNumber(tok) {
  if (tok == null) return null;
  if (/^\d+$/.test(tok)) return Number(tok);
  return ORDINALS[tok] || null;
}

/** Numéro de slide (1-based) visé par la phrase, sinon null. */
export function findSlideRef(n, { slideCount = 0, active = 0 } = {}) {
  const patterns = [
    /\b(?:slide|page|diapo(?:sitive)?)\s+(?:n[°o]?\s*)?(\d+|[a-z]+)\b/,
    /\b(\d+|premiere|deuxieme|troisieme|quatrieme|cinquieme|sixieme|septieme|huitieme|neuvieme|dixieme|seconde|derniere)\s+(?:slide|page|diapo)/,
    /\b(?:la|le)\s+(\d+)\b/
  ];
  for (const re of patterns) {
    const m = n.match(re);
    if (!m) continue;
    if (m[1] === 'derniere') return slideCount || null;
    const v = toNumber(m[1]);
    if (v) return v;
  }
  if (/\b(derniere|la fin)\b/.test(n) && /\b(slide|page)\b/.test(n)) return slideCount || null;
  if (/\b(cette|la)\s+(slide|page)\b(?!\s+\d)|\bici\b|\bslide actuelle\b|\bcelle-ci\b/.test(n)) return active + 1;
  return null;
}

function afterColonOrEn(raw, keyword) {
  const re = new RegExp(`${keyword}[^:«"]*?(?::|«|"|\\ben\\b|\\bpar\\b)\\s*(.+)$`, 'i');
  const m = String(raw).match(re);
  if (!m) return '';
  return m[1].replace(/[»"]\s*$/, '').trim();
}

function kindFrom(n) {
  for (const [re, kind] of KIND_WORDS) if (re.test(n)) return kind;
  return null;
}

/**
 * @param {string} text phrase de l'utilisateur
 * @param {{slideCount:number, active:number}} ctx active = index 0-based de la slide affichée
 * @returns {{actions:object[], understood:boolean}}
 */
export function parseEditCommand(text, ctx = {}) {
  const raw = String(text || '').trim();
  const n = normalizeCommand(raw);
  const actions = [];
  if (!n) return { actions, understood: false };
  const ref = findSlideRef(n, ctx);
  const target = ref || (ctx.active ?? 0) + 1;

  // Directions
  const dir = n.match(/\bdirection\s+(\d|un|une|deux|trois|metaphore|reel|reelle|typo\w*)\b/);
  if (dir) {
    const map = { metaphore: 1, reel: 2, reelle: 2 };
    const idx = map[dir[1]] || toNumber(dir[1]) || (dir[1].startsWith('typo') ? 3 : null);
    if (idx >= 1 && idx <= 3) actions.push({ type: 'direction', index: idx });
  }

  // Univers
  const uni = n.match(/\bunivers\s+(executif|minimaliste|magazine|cinematique|humain|ma marque|marque)\b/);
  if (uni) actions.push({ type: 'universe', id: uni[1].includes('marque') ? 'marque' : uni[1] });

  // Suppression / déplacement
  if (/\b(supprime|supprimer|enleve|enlever|retire|retirer|efface)\b/.test(n) && ref) {
    actions.push({ type: 'deleteSlide', slide: ref });
    return { actions, understood: true };
  }
  const mv = n.match(/\b(?:deplace|deplacer|mets|mettre|place|placer)\s+(?:la\s+)?(?:slide|page)\s+(\d+)\s+(?:en|a la|a|apres la|avant la)\s+(?:position\s+|slide\s+|page\s+)?(\d+)/);
  if (mv) {
    actions.push({ type: 'moveSlide', from: Number(mv[1]), to: Number(mv[2]) });
    return { actions, understood: true };
  }

  // Ajout de slide
  if (/\b(ajoute|ajouter|insere|inserer|rajoute|nouvelle slide|nouvelle page)\b/.test(n) && /\b(slide|page)\b/.test(n)) {
    const after = (n.match(/\bapres\s+(?:la\s+)?(?:slide|page)?\s*(\d+)/) || [])[1];
    const titleRaw = afterColonOrEn(raw, '(?:titre|intitul[ée]e?|sur)');
    actions.push({
      type: 'addSlide',
      after: after ? Number(after) : target,
      kind: kindFrom(n.replace(/\b(ajoute|ajouter|slide|page)\b/g, '')) || 'typo',
      title: titleRaw || '',
      caption: ''
    });
    return { actions, understood: true };
  }

  // Titre / conclusion
  if (/\btitre\b/.test(n) && /[:«"]|\ben\b|\bpar\b/.test(raw)) {
    const v = afterColonOrEn(raw, 'titre');
    if (v) actions.push({ type: 'setTitle', slide: target, value: v });
  }
  if (/\b(conclusion|sous-titre|sous titre|legende|texte du bas)\b/.test(n) && /[:«"]|\ben\b|\bpar\b/.test(raw)) {
    const v = afterColonOrEn(raw, '(?:conclusion|sous-titre|sous titre|l[ée]gende|texte du bas)');
    if (v) actions.push({ type: 'setCaption', slide: target, value: v });
  }

  // Image
  const mentionsImage = /\b(image|photo|visuel|illustration)\b/.test(n);
  if (mentionsImage && /\b(change|changer|refais|refaire|autre|nouvelle|remplace|regenere|regenerer|modifie)\b/.test(n)) {
    const instr = raw.replace(/^.*?\b(?:image|photo|visuel|illustration)\b[^a-zà-ÿ]*/i, '').replace(/^(de la|du|de|sur la)\s+(slide|page)\s+\S+\s*/i, '').trim();
    actions.push({ type: 'refineImage', slide: target, instruction: instr });
  } else if (mentionsImage && IMAGE_ADJ.test(n)) {
    actions.push({ type: 'refineImage', slide: target, instruction: raw });
  }

  // Type de slide
  const transform = /\b(passe|passer|mets|mettre|transforme|transformer|change|changer|convertis|convertir|en mode|format|fais)\b/.test(n);
  if (transform && !mentionsImage && !actions.some(a => a.type === 'setTitle' || a.type === 'setCaption')) {
    const k = kindFrom(n.replace(/\b(slide|page|diapo)\s+\S+/g, ''));
    if (k) actions.push({ type: 'setKind', slide: target, kind: k });
  }

  // Ton et sobriété globale
  if (!mentionsImage && /\bplus\s+(drole|fun|amusant|leger)\b|\bavec\s+humour\b/.test(n)) actions.push({ type: 'tone', value: 'drôle' });
  if (!mentionsImage && /\bplus\s+(sobre|classe|elegant|epure|minimal)\b/.test(n) && !ref) actions.push({ type: 'universe', id: 'executif' });
  if (!mentionsImage && ref && /\bplus\s+(chaleureu\w*|sombre|lumineu\w*|clair)\b/.test(n)) {
    actions.push({ type: 'refineImage', slide: ref, instruction: raw });
  }

  return { actions, understood: actions.length > 0 };
}

/** Valide et nettoie des actions proposées par Gemini. */
export function sanitizeActions(list, slideCount) {
  const KINDS = new Set(['photo', 'photo-round', 'typo', 'metrics', 'split', 'cycle', 'timeline', 'pillars', 'quote', 'bar', 'line', 'donut', 'radar', 'closing', 'cover', 'infographic', 'dots', 'dial', 'units']);
  const UNIV = new Set(['executif', 'minimaliste', 'magazine', 'cinematique', 'humain', 'marque']);
  const okSlide = v => Number.isInteger(v) && v >= 1 && v <= slideCount;
  const out = [];
  for (const a of Array.isArray(list) ? list.slice(0, 12) : []) {
    if (!a || typeof a !== 'object') continue;
    const t = a.type;
    if ((t === 'setTitle' || t === 'setCaption') && okSlide(a.slide) && typeof a.value === 'string' && a.value.trim()) out.push({ type: t, slide: a.slide, value: a.value.trim().slice(0, 200) });
    else if (t === 'setKind' && okSlide(a.slide) && KINDS.has(a.kind)) out.push({ type: t, slide: a.slide, kind: a.kind });
    else if (t === 'refineImage' && okSlide(a.slide)) out.push({ type: t, slide: a.slide, instruction: String(a.instruction || '').slice(0, 200) });
    else if (t === 'addSlide' && (okSlide(a.after) || a.after === 0)) out.push({ type: t, after: a.after, kind: KINDS.has(a.kind) ? a.kind : 'typo', title: String(a.title || '').slice(0, 160), caption: String(a.caption || '').slice(0, 220) });
    else if (t === 'deleteSlide' && okSlide(a.slide) && slideCount > 1) out.push({ type: t, slide: a.slide });
    else if (t === 'moveSlide' && okSlide(a.from) && okSlide(a.to)) out.push({ type: t, from: a.from, to: a.to });
    else if (t === 'direction' && [1, 2, 3].includes(a.index)) out.push({ type: t, index: a.index });
    else if (t === 'universe' && UNIV.has(a.id)) out.push({ type: t, id: a.id });
    else if (t === 'tone' && typeof a.value === 'string') out.push({ type: t, value: a.value });
  }
  return out;
}
