/* Optimisation des slides (pur, testable sous Node) :
 *  1. optimizeSlide : diagnostic d'une slide et corrections prêtes à appliquer (aperçu possible) ;
 *  2. auditDeck : contrôle de tout le support (densité, doublons, enchaînement, ouverture, clôture) ;
 *  3. blankSlideOf : slide vide d'une forme donnée (insertion rapide).
 * Règle cardinale : aucun mot ni chiffre inventé ; on déplace, découpe ou met en forme le texte existant.
 */
import { sentences, splitLongText, LIMITS } from './slideadd.js';
import { parseDuration, parseShare } from './dataart.js';

const flat = s => String(s || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => flat(s).split(' ').filter(Boolean);
const cap1 = s => (s ? s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1) : s);
const norm = s => flat(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const STOP = new Set('les des une pour avec dans sur par pas que qui est sont aux plus mais vos nos leur cette ces son ses tout tous elle ils nous vous'.split(' '));
const content = s => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w)));

export const TITLE_MAX = 70;
export const DENSE_WORDS = 45;
const TEXT_KINDS = new Set(['photo', 'photo-round', 'typo', 'cover']);
const LIST_KINDS = new Set(['pillars', 'timeline', 'cycle']);
const CHART_KINDS = new Set(['bar', 'line', 'donut', 'radar']);

/** Chiffres avec leur contexte court (« 45 min », « 38 % »…), tirés du texte existant. */
function figuresIn(text) {
  const out = [];
  const re = /(\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?\s*(?:%|k€|m€|€|min(?:utes)?|h\b|heures?|jours?|semaines?|mois|ans?|x\b|pts?|points?)?)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1].trim();
    if (/^(19|20)\d{2}$/.test(raw)) continue; // années
    if (!out.includes(raw)) out.push(raw);
  }
  return out;
}

/** Libellé court autour d'un chiffre : les mots qui suivent (ou précèdent) dans la même proposition. */
function labelFor(text, fig) {
  const t = flat(text);
  const i = t.indexOf(fig);
  if (i < 0) return '';
  const after = t.slice(i + fig.length).replace(/^[\s,;:–—-]+/, '').split(/[,;.:!?–—]|(?:^|\s)(?:et|contre|vs|au lieu de|puis|à|a|grâce|pour|avec|sur|en)(?=\s)/i)[0];
  const before = t.slice(0, i).split(/[,;.:!?–—]/).pop().replace(/\b(de|en|à|a|avec|sans|pour|soit|plus de|moins de|près de)\s*$/i, '').trim();
  const cand = words(after).slice(0, 5).join(' ') || words(before).slice(-4).join(' ');
  return cap1(cand.replace(/^(de|d’|d'|des|du)\s+/i, '').trim());
}

/** Slide vide d'une forme : texte d'aide seulement, à remplacer (aucun contenu inventé). */
function colLabel(col) { return flat(String(col || '').split('|').slice(1).join(' ')); }
function cmpHint(t) { return /\b(avant|apr[eè]s|contre|vs\.?|versus|au lieu de|passe\w* de|objectif)\b/i.test(t) || /\bde\s*\d[^.]{0,25}?\s(?:à|a)\s+\d/i.test(t); }

export function blankSlideOf(kind = 'typo', base = {}) {
  const s = { kind, title: 'Nouvelle slide', caption: '', visualMetaphor: '', image: '', ...base };
  if (kind === 'metrics') { s.title = 'Votre chiffre clé'; s.leftCol = ''; s.rightCol = ''; }
  if (kind === 'split') { s.title = 'Avant / après'; s.leftCol = ''; s.rightCol = ''; }
  if (kind === 'pillars' || kind === 'timeline') { s.title = kind === 'timeline' ? 'Les étapes' : 'Les points clés'; s.pillars = []; }
  if (kind === 'quote') { s.title = 'Citation'; s.quote = ''; }
  if (kind === 'dots' || kind === 'dial' || kind === 'units') { s.title = 'Votre chiffre en image'; s.leftCol = ''; s.rightCol = ''; }
  if (CHART_KINDS.has(kind)) { s.title = 'Votre graphique'; s.chartData = ''; }
  return s;
}

/**
 * Suggestions d'optimisation pour une slide.
 * @returns {{id:string,label:string,why:string,patch:object,newSlides?:object[]}[]} du plus utile au moins utile
 */
export function optimizeSlide(slide = {}, { index = 0, total = 1 } = {}) {
  const out = [];
  const kind = slide.kind || 'photo';
  const title = flat(slide.title);
  const caption = flat(slide.caption);
  const all = `${title} ${caption}`.trim();

  // 1. Titre trop long : la fin passe en sous-texte (rien n'est perdu)
  if (title.length > TITLE_MAX) {
    const m = title.match(/^(.{12,}?)(?:\s*:\s|\s+[—–-]\s+|\.\s+|,\s(?=(?:car|parce|donc|mais|afin|pour|soit)\b))(.+)$/i);
    let head; let tail;
    if (m) { head = m[1].trim(); tail = m[2].trim(); }
    else {
      const ph = sentences(title);
      if (ph.length > 1) { head = ph[0]; tail = ph.slice(1).join(' '); }
    }
    if (head && tail && head.length <= TITLE_MAX + 10) {
      out.push({
        id: 'title-split', label: 'Raccourcir le titre',
        why: `Titre de ${title.length} caractères : on lit difficilement plus de ${TITLE_MAX}. La fin passe en sous-texte, rien n’est supprimé.`,
        patch: { title: head.replace(/[.,;:]$/, ''), caption: flat(`${cap1(tail).replace(/[.]?$/, '.')} ${caption}`) }
      });
    }
  }

  // 2. Texte trop dense : la première phrase reste, la suite part sur une nouvelle slide
  if (caption.length > LIMITS.longText && sentences(caption).length >= 2 && !LIST_KINDS.has(kind)) {
    const ph = sentences(caption);
    const keep = ph[0];
    const rest = ph.slice(1).join(' ');
    const split = splitLongText(rest, { maxSlides: 2 });
    if (split.slides.length && !split.rest) {
      out.push({
        id: 'caption-split', label: 'Alléger : la suite sur une nouvelle slide',
        why: `${words(caption).length} mots sous le titre : une slide se lit en 3 secondes. La première phrase reste, la suite devient ${split.slides.length > 1 ? `${split.slides.length} slides` : 'une slide'} juste après.`,
        patch: { caption: keep },
        newSlides: split.slides.map(x => ({ kind: 'typo', title: x.title, caption: x.caption }))
      });
    }
  }

  const figs = figuresIn(all);
  // Le chiffre devient l'image : durées → cadran, part sur 100 → points, avant/après chiffré → carrés
  const colVals = [slide.leftCol, slide.rightCol].map(c => flat(String(c || '').split('|')[0])).filter(x => /\d/.test(x));
  const durs = (all.match(/\d+(?:[.,]\d+)?\s*h(?:eures?)?(?:\s*\d{1,2}(?!\d))?|\d+(?:[.,]\d+)?\s*(?:min(?:utes)?|jours?|semaines?)\b/gi) || []).map(flat);
  const artBase = TEXT_KINDS.has(kind) || kind === 'metrics' || kind === 'split';
  if (artBase && kind !== 'cover') {
    const colDur = colVals.filter(v => parseDuration(v) !== null);
    const d2 = colDur.length === 2 ? colDur : (!colVals.length && durs.length >= 2 ? durs.slice(0, 2) : null);
    const pctOnly = colVals.length ? colVals.filter(v => /%/.test(v)) : (all.match(/\d+(?:[.,]\d+)?\s*%/g) || []);
    const nums2 = colVals.length === 2 ? colVals : (cmpHint(all) && figs.length >= 2 ? figs.slice(0, 2) : null);
    if (d2) {
      out.push({
        id: 'to-dial', label: 'Montrer les durées sur un cadran',
        why: `${d2[0]} contre ${d2[1]} : sur un cadran, l’écart de temps se voit avant même d’être lu.`,
        patch: {
          kind: 'dial', leftCol: `${d2[0]} | ${colLabel(slide.leftCol) || 'Aujourd’hui'}`, rightCol: `${d2[1]} | ${colLabel(slide.rightCol) || 'Demain'}`,
          // Titre réduit à une étiquette (« Aujourd’hui ») : le titre dit le message, « De 4 h à 15 min »
          ...(!/\d/.test(flat(slide.title)) && words(flat(slide.title)).length <= 3 ? { title: `De ${d2[0]} à ${d2[1]}`, caption: d2.every(v => flat(slide.caption).includes(v)) ? '' : slide.caption } : {})
        }
      });
    }
    if (pctOnly.length >= 1 && parseShare(pctOnly[0]) !== null && !(pctOnly.length === 2 && colVals.length === 2)) {
      const share = Math.round(parseShare(pctOnly[0]));
      const src = colVals.length ? [slide.leftCol, slide.rightCol].find(c => String(c || '').includes(pctOnly[0])) : null;
      out.push({
        id: 'to-dots', label: `Montrer ${share} sur 100`,
        why: `${pctOnly[0]} devient ${share} points allumés sur 100 : la proportion se voit d’un coup d’œil.`,
        patch: { kind: 'dots', leftCol: `${pctOnly[0]} | ${colLabel(src) || labelFor(all, pctOnly[0]) || ''}`.replace(/\s\|\s$/, ''), rightCol: '' }
      });
    }
    if (!d2 && nums2 && nums2.every(v => /\d/.test(v)) && !nums2.some(v => parseDuration(v) !== null)) {
      out.push({
        id: 'to-units', label: 'Montrer l’écart en carrés',
        why: `${nums2[0]} puis ${nums2[1]} : chaque carré compte, l’écart ressort en couleur.`,
        patch: { kind: 'units', leftCol: `${nums2[0]} | ${colLabel(slide.leftCol) || 'avant'}`, rightCol: `${nums2[1]} | ${colLabel(slide.rightCol) || 'après'}` }
      });
    }
  }
  const fromTo = /\b(?:de|d’|d')\s*\d[^.]{0,25}?\s(?:à|a)\s+\d/i.test(all);
  const cmp = fromTo || /\b(avant|apr[eè]s|contre|vs\.?|versus|au lieu de)\b/i.test(all);

  // 3. Comparaison chiffrée enfouie dans le texte → Avant / après
  if (cmp && figs.length >= 2 && TEXT_KINDS.has(kind) && !out.some(x => x.id === 'to-dial')) {
    const [a, b] = figs;
    const la = fromTo ? 'Avant' : (labelFor(all, a) || 'Avant');
    const lb = fromTo ? 'Après' : (labelFor(all, b) || 'Après');
    out.push({
      id: 'to-split', label: 'Mettre la comparaison en avant / après',
      why: `Le texte compare ${a} et ${b} : face à face, l’écart se voit en une seconde.`,
      patch: { kind: 'split', leftCol: `${a} | ${la}`, rightCol: `${b} | ${lb}` }
    });
  }

  // 4. Chiffres noyés dans une phrase → Chiffres clés
  if (figs.length >= 1 && TEXT_KINDS.has(kind) && kind !== 'cover' && !(cmp && figs.length >= 2)) {
    const [a, b] = figs;
    out.push({
      id: 'to-metrics', label: figs.length >= 2 ? 'Faire ressortir les deux chiffres' : 'Faire ressortir le chiffre',
      why: `${figs.slice(0, 2).join(' et ')} ${figs.length >= 2 ? 'sont noyés' : 'est noyé'} dans le texte : en grand, ${figs.length >= 2 ? 'ils deviennent' : 'il devient'} le message.`,
      patch: { kind: 'metrics', leftCol: `${a} | ${labelFor(all, a) || words(title).slice(0, 5).join(' ')}`, rightCol: b ? `${b} | ${labelFor(all, b) || words(title).slice(0, 5).join(' ')}` : '' }
    });
  }

  // 5. Énumération dans le texte → piliers ou étapes
  if (!LIST_KINDS.has(kind) && caption) {
    let items = [];
    if (caption.includes(';')) items = caption.split(';');
    else if (/(?:^|\s)\d[).]\s/.test(caption)) items = caption.split(/(?:^|\s)\d[).]\s/);
    else if (/,/.test(caption) && /\bet\b/.test(caption)) items = caption.replace(/\s+et\s+(?=[^,]+$)/, ', ').split(',');
    items = items.map(x => flat(x).replace(/^[-•–]\s*/, '').replace(/[.;]$/, '')).filter(Boolean);
    const ok = items.length >= 3 && items.length <= LIMITS.listItems && items.every(x => words(x).length <= 9);
    if (ok) {
      const steps = /\b(etape|étape|puis|ensuite|d'abord|d’abord|enfin|phase)\b/i.test(caption);
      out.push({
        id: steps ? 'to-timeline' : 'to-pillars', label: steps ? 'Transformer l’énumération en étapes' : 'Transformer l’énumération en piliers',
        why: `${items.length} éléments listés dans une phrase : en ${steps ? 'étapes numérotées' : 'blocs séparés'}, chacun se lit d’un coup d’œil.`,
        patch: { kind: steps ? 'timeline' : 'pillars', pillars: items.map(cap1), caption: '' }
      });
    }
  }

  // 6. Liste trop longue → coupée en deux slides
  if (LIST_KINDS.has(kind) && Array.isArray(slide.pillars) && slide.pillars.length > 5) {
    const half = Math.ceil(slide.pillars.length / 2);
    out.push({
      id: 'list-split', label: 'Couper la liste en deux slides',
      why: `${slide.pillars.length} éléments sur une slide : au-delà de 5, plus rien ne ressort.`,
      patch: { pillars: slide.pillars.slice(0, half) },
      newSlides: [{ kind, title: `${title.replace(/\s*\(suite\)$/i, '')} (suite)`, caption: '', pillars: slide.pillars.slice(half) }]
    });
  }

  // 7. Liste de 1 ou 2 éléments → texte simple
  if (LIST_KINDS.has(kind) && Array.isArray(slide.pillars) && slide.pillars.length > 0 && slide.pillars.length <= 2 && kind !== 'cycle') {
    out.push({
      id: 'list-to-text', label: 'Passer en slide de texte',
      why: `${slide.pillars.length} élément${slide.pillars.length > 1 ? 's' : ''} seulement : une forme en piliers paraît vide.`,
      patch: { kind: 'photo-round', caption: flat(`${caption} ${slide.pillars.map(p => String(p).split('|').map(x => x.trim()).filter(Boolean).join(' : ')).join('. ')}.`) }
    });
  }

  // 8. Graphique sans assez de données
  if (CHART_KINDS.has(kind)) {
    const rows = String(slide.chartData || '').split('\n').filter(l => /\d/.test(l));
    if (rows.length < 2) {
      out.push({
        id: 'chart-empty', label: rows.length ? 'Afficher la valeur en chiffre clé' : 'Passer en slide de texte',
        why: rows.length ? 'Un graphique à une seule valeur ne compare rien : en grand chiffre, elle porte mieux.' : 'Graphique sans données : la slide afficherait des valeurs d’exemple.',
        patch: rows.length ? { kind: 'metrics', leftCol: `${rows[0].split(/[:|]/).slice(1).join(' ').trim()} | ${rows[0].split(/[:|]/)[0].trim()}`, rightCol: '' } : { kind: 'typo' }
      });
    }
  }

  // 9. Première slide : couverture ; dernière : clôture
  if (index === 0 && total > 1 && kind !== 'cover' && words(title).length <= 14) {
    out.push({ id: 'to-cover', label: 'En faire la couverture', why: 'La première slide arrête le défilement : la forme couverture met le titre en majesté.', patch: { kind: 'cover' } });
  }
  if (index === total - 1 && total > 2 && kind !== 'closing') {
    out.push({ id: 'to-closing', label: 'En faire la slide de clôture', why: 'La dernière slide doit appeler à l’action : la forme clôture la met en valeur.', patch: { kind: 'closing' } });
  }

  // 10. Titre en majuscules ou terminé par un point
  if (title && title === title.toUpperCase() && /[A-Z]{4}/.test(title)) {
    out.push({ id: 'title-case', label: 'Titre en minuscules', why: 'Un titre tout en majuscules se lit plus lentement et paraît crié.', patch: { title: cap1(title.toLocaleLowerCase('fr-FR')) } });
  } else if (/[^.]\.$/.test(title) && !/\.\s/.test(title)) {
    out.push({ id: 'title-dot', label: 'Retirer le point final du titre', why: 'Un titre ne prend pas de point final.', patch: { title: title.replace(/\.$/, '') } });
  }
  return out;
}

/** Applique une suggestion à une copie de la slide (pour l'aperçu ou l'application). */
export function applySuggestion(slide, sug) {
  return { ...slide, ...(sug?.patch || {}) };
}

/**
 * Contrôle de tout le support.
 * @returns {{index:number,id:string,label:string,why:string,fix?:object}[]} fix : {suggestion} ou {kind}
 */
export function auditDeck(slides = []) {
  const issues = [];
  const n = slides.length;
  slides.forEach((s, i) => {
    const t = flat(s.title);
    if (!t || /^nouvelle slide$/i.test(t) || /^(votre chiffre clé|votre chiffre en image|votre graphique|les points clés|les étapes|citation)$/i.test(t)) {
      issues.push({ index: i, id: 'no-title', label: `Slide ${i + 1} sans vrai titre`, why: 'Le titre d’aide n’a pas été remplacé.' });
    }
    const w = words(`${t} ${flat(s.caption)}`).length;
    const sugs = optimizeSlide(s, { index: i, total: n });
    if (w > DENSE_WORDS) {
      const fix = sugs.find(x => x.id === 'caption-split' || x.id === 'title-split');
      issues.push({ index: i, id: 'dense', label: `Slide ${i + 1} trop chargée`, why: `${w} mots : visez moins de ${DENSE_WORDS}.`, fix: fix ? { suggestion: fix } : undefined });
    }
    const strong = sugs.find(x => ['to-dial', 'to-dots', 'to-units', 'to-split', 'to-metrics', 'to-pillars', 'to-timeline', 'list-split', 'chart-empty', 'title-split'].includes(x.id) && !(w > DENSE_WORDS && x.id === 'title-split'));
    if (strong) issues.push({ index: i, id: strong.id, label: `Slide ${i + 1} : ${strong.label.charAt(0).toLowerCase()}${strong.label.slice(1)}`, why: strong.why, fix: { suggestion: strong } });
  });
  // Doublons de titre
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = content(slides[i].title); const b = content(slides[j].title);
      if (a.size < 2 || b.size < 2) continue;
      const inter = [...a].filter(x => b.has(x)).length;
      if (inter / Math.min(a.size, b.size) >= 0.75) issues.push({ index: j, id: 'dup', label: `Slides ${i + 1} et ${j + 1} disent presque la même chose`, why: `Titres très proches : fusionnez ou différenciez-les.`, ref: i });
    }
  }
  // Trois formes identiques à la suite
  for (let i = 2; i < n; i++) {
    const k = slides[i].kind;
    if (k && k === slides[i - 1].kind && k === slides[i - 2].kind) {
      const alt = { photo: 'photo-round', 'photo-round': 'photo', typo: 'photo-round' }[k];
      issues.push({ index: i - 1, id: 'monotone', label: `Slides ${i - 1} à ${i + 1} : même mise en page à la suite`, why: 'Trois fois la même forme : l’œil décroche. Variez celle du milieu.', fix: alt ? { kind: alt } : undefined });
    }
  }
  if (n > 1 && slides[0].kind !== 'cover') issues.push({ index: 0, id: 'to-cover', label: 'La première slide n’est pas une couverture', why: 'La couverture arrête le défilement et pose le sujet.', fix: { kind: 'cover' } });
  if (n > 2 && slides[n - 1].kind !== 'closing') issues.push({ index: n - 1, id: 'to-closing', label: 'Pas de slide de clôture', why: 'Terminez par un appel à l’action : la forme clôture le met en valeur.', fix: { kind: 'closing' } });
  // Dédoublonnage (une même slide, un même identifiant)
  const seen = new Set();
  return issues.filter(x => { const k = `${x.index}:${x.id}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.index - b.index);
}
