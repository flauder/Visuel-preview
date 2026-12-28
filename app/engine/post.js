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

/** Ensemble des nombres présents dans le deck : tout chiffre du post doit en faire partie. */
export function deckNumbers(slides = []) {
  return new Set((deckText(slides).match(/\d+(?:[.,]\d+)?/g) || []));
}

export function postNumbersAreGrounded(text, slides = []) {
  const allowed = deckNumbers(slides);
  const used = String(text || '').replace(/#\S+/g, '').match(/\d+(?:[.,]\d+)?/g) || [];
  return used.every(n => allowed.has(n));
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
