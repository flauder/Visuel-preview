/* Texte du post LinkedIn accompagnant un carrousel (F6). Fonctions pures, aucun chiffre inventé. */

const STOP = new Set(('les des une un le la du de et en pour par avec sans dans sur vous nous votre vos est sont qui que quoi '
  + 'comment pourquoi plus moins tout tous cette ces ses son sa leur leurs mais donc car aux au il elle ils elles on '
  + 'pas ne ce cet quel quelle faire fait peut doit être avoir slide page jouer').split(' '));

const KNOWN_TAGS = [
  [/\bagents?\s+ia\b|\bagent\b/i, '#AgentsIA'],
  [/\bia\b|intelligence artificielle/i, '#IntelligenceArtificielle'],
  [/automatis/i, '#Automatisation'],
  [/\bpme\b|petites? entreprises?|tpe\b|artisan/i, '#PME'],
  [/dirigeant|d[eé]cideur|management|manager/i, '#Leadership'],
  [/donn[eé]es|data/i, '#Data'],
  [/productivit[eé]|temps gagn|gagner du temps/i, '#Productivite'],
  [/transformation|digital|num[eé]rique/i, '#TransformationDigitale'],
  [/vente|commercial|client/i, '#Vente'],
  [/formation|apprendre|p[eé]dagog/i, '#Formation']
];

function clean(s) {
  return String(s || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function deckText(slides = []) {
  return slides.map(s => [s.title, s.caption, s.leftCol, s.rightCol, s.quote, ...(Array.isArray(s.pillars) ? s.pillars : [])]
    .filter(Boolean).join(' ')).join(' ');
}

/* ---------- Chiffres : valeur signée, unité et sens (hausse / baisse) ---------- */

const UNIT_RE = '(%|pts?\\b|points?\\b|k€|m€|md€|M€|Md€|€|\\$|£|k\\b|M\\b|min\\b|h\\b|jours?\\b|ans?\\b|mois\\b|semaines?\\b|x\\b|fois\\b)?';
const NUM_RE = new RegExp(`([+\\-−–]?)\\s?([$€£]?)\\s?(\\d{1,3}(?:[\\u00A0\\u202F ]\\d{3}(?!\\d))+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)\\s?${UNIT_RE}`, 'g');
const UP_RE = /(hausse|augment|progress|croissance|gagn|gain|plus de|bond|am[eé]lior)/i;
const DOWN_RE = /(baisse|recul|diminu|chute|perte|perd|moins de|r[eé]duc|r[eé]dui|repli|d[eé]grad)/i;

function normUnit(u = '', pre = '') {
  const x = String(u || pre || '').toLowerCase();
  if (!x) return '';
  if (x === '%') return '%';
  if (/^pts?$|^points?$/.test(x)) return 'pt';
  if (/^(k€|m€|md€|€)$/.test(x)) return x;
  if (x === '$' || x === '£') return x;
  if (/^jours?$/.test(x)) return 'jour';
  if (/^ans?$/.test(x)) return 'an';
  if (/^semaines?$/.test(x)) return 'semaine';
  if (x === 'fois' || x === 'x') return 'x';
  return x;
}

/** Quantités d'un texte : [{ n (signé si un signe est écrit), abs, signed, unit, dir, raw }]. */
export function extractQuantities(text) {
  const src = String(text || '').replace(/#\S+/g, ' ');
  const out = [];
  NUM_RE.lastIndex = 0;
  let m;
  while ((m = NUM_RE.exec(src))) {
    let [, sign, pre, num, unit] = m;
    // Signe accepté seulement en début de mot : « 2022-2024 » n'est pas un nombre négatif
    const prev = src[m.index - 1] || ' ';
    if (sign && /[\p{L}\p{N}]/u.test(prev)) sign = '';
    const abs = Number(num.replace(/[\u00A0\u202F ]/g, '').replace(',', '.'));
    if (!Number.isFinite(abs)) continue;
    const neg = sign === '-' || sign === '−' || sign === '–';
    // Sens lu dans la même proposition (après la dernière ponctuation), 40 caractères au plus
    const before = src.slice(Math.max(0, m.index - 40), m.index).toLowerCase().split(/[.;,:!?\n→]/).pop();
    const dir = neg ? 'down' : sign === '+' ? 'up' : (DOWN_RE.test(before) ? 'down' : (UP_RE.test(before) ? 'up' : ''));
    out.push({ n: neg ? -abs : abs, abs, signed: !!sign, unit: normUnit(unit, pre), dir, raw: m[0].trim() });
  }
  return out;
}

/** Quantités des données de graphiques (« Libellé : valeur | référence », unité chartUnit). */
function chartQuantities(slides = []) {
  const out = [];
  for (const s of slides) {
    if (!s || typeof s.chartData !== 'string' || !s.chartData.trim()) continue;
    const unit = normUnit(typeof s.chartUnit === 'string' ? s.chartUnit.replace(/\s/g, '') : '');
    for (const line of s.chartData.split(/\n+/)) {
      const idx = line.search(/[:=]/);
      if (idx < 0) continue;
      for (const part of line.slice(idx + 1).split('|')) {
        const q = extractQuantities(` ${part.trim()}`)[0];
        if (q) out.push({ ...q, unit: q.unit || unit, dir: q.n < 0 ? 'down' : '' });
      }
    }
  }
  return out;
}

/** Quantités autorisées : textes des slides ET données des graphiques. */
export function deckQuantities(slides = []) {
  return [...extractQuantities(deckText(slides)), ...chartQuantities(slides)];
}

/** Ensemble des nombres (valeur absolue, écriture normalisée) présents dans le deck. */
export function deckNumbers(slides = []) {
  return new Set(deckQuantities(slides).map(q => String(q.abs)));
}

/** Une quantité du post correspond-elle à une source ? Valeur, signe, unité et sens doivent concorder. */
function matches(q, src) {
  if (q.abs !== src.abs) return false;
  if (q.unit && src.unit && q.unit !== src.unit) return false;
  if (q.unit && !src.unit && ['%', 'pt', '€', 'k€', 'm€', 'md€', '$', '£'].includes(q.unit)) return false;
  const srcNeg = src.n < 0 || src.dir === 'down';
  const srcPos = (src.signed && src.n > 0) || src.dir === 'up';
  if (q.signed && (q.n < 0) !== (src.n < 0)) return false;
  if (q.dir === 'up' && srcNeg) return false;
  if (q.dir === 'down' && srcPos) return false;
  return true;
}

export function postNumbersAreGrounded(text, slides = []) {
  const allowed = deckQuantities(slides);
  return extractQuantities(text).every(q => allowed.some(src => matches(q, src)));
}

function camel(word) {
  return word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '')
    .replace(/^./, c => c.toUpperCase());
}

export function buildHashtags(slides = [], max = 5) {
  const text = deckText(slides);
  const tags = [];
  for (const [re, tag] of KNOWN_TAGS) {
    if (re.test(text) && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= max) return tags;
  }
  const freq = new Map();
  for (const w of text.toLowerCase().match(/[a-zàâäéèêëîïôöùûüç]{6,}/g) || []) {
    if (STOP.has(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  for (const [w, count] of [...freq.entries()].sort((a, b) => b[1] - a[1])) {
    if (count < 2) break;
    if (tags.length >= Math.max(3, Math.min(max, 5))) break;
    const tag = `#${camel(w)}`;
    if (!tags.includes(tag)) tags.push(tag);
  }
  while (tags.length < 3) {
    const extra = ['#LinkedIn', '#Strategie', '#Innovation'].find(t => !tags.includes(t));
    if (!extra) break;
    tags.push(extra);
  }
  return tags.slice(0, max);
}

function findQuestion(slides = []) {
  for (let i = slides.length - 1; i >= 0; i--) {
    const parts = [slides[i].caption, slides[i].title, slides[i].quote].map(clean).filter(Boolean);
    for (const p of parts) {
      const q = ((p.match(/[^.!?]+\?/g) || [])[0] || '').trim();
      if (q) return q;
    }
  }
  return '';
}

/**
 * Construit le post LinkedIn à partir du deck. Ton : 'sobre' | 'direct' | 'chaleureux' | 'pédagogique' | 'drôle'.
 * @returns {{hook:string, body:string[], cta:string, hashtags:string[], text:string}}
 */
export function buildLinkedInPost(slides = [], { tone = 'sobre' } = {}) {
  const list = (Array.isArray(slides) ? slides : []).filter(s => s && (s.title || s.caption));
  if (!list.length) return { hook: '', body: [], cta: '', hashtags: [], text: '' };
  const hook = clean(list[0].title) || clean(list[0].caption);
  const body = [];
  for (const s of list.slice(1, -1)) {
    const t = clean(s.title);
    const c = clean(s.caption);
    if (!t) continue;
    const line = c && c.length <= 120 && c.toLowerCase() !== t.toLowerCase() ? `${t} ${c}` : t;
    body.push(`→ ${line}`);
    if (body.length >= 5) break;
  }
  const question = findQuestion(list);
  const ctaByTone = {
    'drôle': 'Promis, aucun robot n’a été maltraité pendant la rédaction de ce post. Et vous ?',
    'chaleureux': 'Je serais ravi de lire votre expérience en commentaire.',
    'pédagogique': 'Enregistrez ce carrousel pour le relire au bon moment.',
    'direct': 'Dites-moi en commentaire.',
    sobre: 'Votre avis m’intéresse.'
  };
  const cta = question || ctaByTone[tone] || ctaByTone.sobre;
  const hashtags = buildHashtags(list);
  const intro = list.length > 2 ? 'L’essentiel, slide après slide :' : '';
  const text = [hook, '', intro, ...body, '', cta, '', hashtags.join(' ')]
    .filter((l, i, a) => !(l === '' && a[i - 1] === ''))
    .join('\n').replace(/^\n+|\n+$/g, '');
  return { hook, body, cta, hashtags, text };
}

/** Valide une proposition Gemini : structure, longueur, et aucun chiffre absent du deck. Sinon null. */
export function validateGeminiPost(raw, slides = []) {
  if (!raw || typeof raw !== 'object') return null;
  const hook = clean(raw.hook);
  const body = Array.isArray(raw.body) ? raw.body.map(clean).filter(Boolean).slice(0, 8) : [];
  const cta = clean(raw.cta);
  let hashtags = Array.isArray(raw.hashtags) ? raw.hashtags.map(h => `#${camel(String(h).replace(/^#/, ''))}`).filter(h => h.length > 2) : [];
  hashtags = [...new Set(hashtags)].slice(0, 5);
  if (!hook || !body.length) return null;
  const text = [hook, '', ...body, '', cta, '', hashtags.join(' ')].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > 3000) return null;
  if (!postNumbersAreGrounded(text, slides)) return null;
  return { hook, body, cta, hashtags, text };
}
