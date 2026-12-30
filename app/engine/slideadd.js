/* « Ajouter sur cette slide » : un texte saisi sous la slide met la présentation à jour.
 * Fonctions pures (testées sous Node) : classification consigne / contenu, intégration selon la forme
 * de la slide, découpe en nouvelle slide quand elle déborde, consignes locales simples, contrôle d'une
 * réécriture Gemini (aucun chiffre absent du texte saisi ou du deck), historique d'annulation.
 * Règle cardinale : aucun chiffre n'est inventé ; un format non reconnu est signalé, jamais deviné. */

import { normalizeCommand, findSlideRef, parseEditCommand } from './edit.js';
import { parseChartRows, chartDataStatus, kpiFieldPending } from './chartdata.js';
import { postNumbersAreGrounded } from './post.js';

/** Limites existantes du rendu : piliers et frises (6 éléments, AntV et grille canvas), graphiques (12 lignes),
 *  conclusion (220 caractères, comme les retouches). Au-delà, une nouvelle slide est créée juste après. */
export const LIMITS = Object.freeze({ listItems: 6, chartRows: 12, caption: 220, longText: 160, quote: 240, title: 160 });

export const LIST_FORM_KINDS = ['pillars', 'timeline', 'cycle'];
export const CHART_FORM_KINDS = ['bar', 'line', 'donut', 'radar'];
export const QUOTE_FORM_KINDS = ['quote', 'infographic'];

const flat = s => String(s || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
const cap1 = s => (s ? s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1) : s);
const endPunct = s => (/[.!?…»”"]$/.test(s) ? s : `${s}.`);
const stripQuotes = s => String(s || '').trim().replace(/^[«“"‘']\s*/, '').replace(/\s*[»”"’']$/, '').trim();

/* ---------- 1. Consigne ou contenu ? ---------- */

// Consigne ou contenu : les textes d'appel à l'action sont souvent à l'impératif (« Écrivez-nous », « Gardez la main »,
// « Passez à l'action ») et doivent rester du contenu. Sont des consignes :
//  - une tournure de demande (« peux-tu », « merci de », « il faut ») ;
//  - un verbe d'édition à la 2e personne du singulier (« ajoute », « raccourcis », « remplace ») ;
//  - tout autre impératif suivi d'un objet d'édition (« transformez la conclusion », « passe en radar »).
// Les infinitifs (« Cadrer les besoins ») restent du contenu : ce sont souvent des titres de piliers ou d'étapes.
const REQUEST = /^(?:s'il (?:te|vous) plait|stp|svp|merci de|merci d'|peux-tu|pouvez-vous|pourrais-tu|pourriez-vous|tu peux|vous pouvez|il faut|je veux que|je voudrais que|fais en sorte)\b/;
const STRONG_TU = /^(?:ajoute|rajoute|integre|insere|remplace|mets|enleve|retire|supprime|efface|raccourcis|abrege|allege|reformule|renomme|corrige|deplace|convertis|traduis|regenere|refais|resume|reduis)\b(?!-(?:nous|moi)\b)/;
const OTHER_IMPERATIVE = /^(?:ajoutez|rajoutez|integrez|inserez|remplacez|mettez|met|enlevez|retirez|supprimez|effacez|raccourcissez|abregez|allegez|reformulez|renommez|corrigez|deplacez|convertissez|traduisez|regenerez|refaites|resumez|reduisez|simplifie|simplifiez|transforme|transformez|passe|passez|change|changez|modifie|modifiez|fais|faites|rends|rendez|ecris|ecrivez|utilise|utilisez|inverse|inversez|coupe|coupez|complete|completez|developpe|developpez|precise|precisez|souligne|soulignez|garde|gardez|agrandis|agrandissez)\b/;
const EDIT_OBJECT = /\b(titre|sous-titre|sous titre|conclusion|legende|slide|page|diapo|piliers?|etapes?|donnees?|chiffres?|citation|texte|image|photo|visuel|graphique|phrase|liste|elements?|valeurs?|descriptions?|couleurs?|forme|radar|barres|courbe|anneau|camembert|cycle|frise|typo\w*|presentation|deck|carrousel)\b|[«»"“”]/;
const COMPARATIVE = /^(?:rends|rendez|fais|faites)\b.*\b(?:plus|moins|trop)\b/;

function looksLikeInstruction(n, raw, ctx) {
  if (REQUEST.test(n)) return true;
  if (STRONG_TU.test(n)) return true;
  if (COMPARATIVE.test(n)) return true;
  if (OTHER_IMPERATIVE.test(n)) return EDIT_OBJECT.test(n) || parseEditCommand(raw, ctx).understood;
  return false;
}

/**
 * @param {string} text texte saisi
 * @param {{slideCount?:number, active?:number}} ctx
 * @returns {'empty'|'instruction'|'content'|'ambiguous'}
 */
export function classifySlideText(text, ctx = {}) {
  const raw = String(text || '').trim();
  if (!raw) return 'empty';
  const n = normalizeCommand(raw);
  // Texte entièrement entre guillemets : toujours du contenu, ajouté tel quel (échappatoire aux consignes)
  if (/^[«“"]/.test(raw) && /[»”"]$/.test(raw) && raw.length > 2) return 'content';
  if (looksLikeInstruction(n, raw, ctx)) return 'instruction';
  // Commandes sans verbe : « direction 2 », « slide 3 en radar », « univers magazine »
  const parsed = parseEditCommand(raw, ctx);
  if (parsed.understood && raw.length <= 140) {
    const global = parsed.actions.some(a => ['direction', 'universe', 'tone', 'deleteSlide', 'moveSlide', 'addSlide'].includes(a.type));
    if (global || findSlideRef(n, ctx)) return 'instruction';
  }
  // Un mot seul, sans chiffre ni séparateur : trop court pour savoir quoi en faire
  if (!/\s/.test(raw) && !/\d/.test(raw) && !/[:|]/.test(raw)) return 'ambiguous';
  return 'content';
}

/** Consigne visant tout le support (et non cette slide) : interprétée par la retouche globale. */
export function isDeckLevel(text) {
  return /\b(presentation|deck|support|carrousel|toutes les (slides|pages)|chaque (slide|page)|l'ensemble|tout le (deck|support|document))\b/.test(normalizeCommand(text));
}

/* ---------- 2. Lecture du texte ---------- */

/** Lignes d'un texte collé (une par ligne, puces retirées). */
export function splitLines(text) {
  return String(text || '').split(/\r?\n|\s•\s/).map(l => l.replace(/^\s*(?:[-–—•*·]|\d+[.)])\s+/, '').trim()).filter(Boolean);
}

/** « Titre : description », « Titre | description », « Titre — description » → « Titre | description ». */
export function toListItem(line) {
  const s = flat(stripQuotes(line));
  if (!s) return '';
  const m = s.match(/^(.{1,60}?)\s*(?:\s:\s|:\s|\s\|\s|\|| — | – | - )\s*(.+)$/);
  if (m && m[1].trim() && m[2].trim()) return `${cap1(m[1].trim())} | ${cap1(m[2].trim())}`;
  if (s.length <= 48) return cap1(s);
  // Phrase longue sans séparateur : première proposition en libellé, la suite en explication
  const c = s.indexOf(', ');
  if (c >= 8 && c <= 48) return `${cap1(s.slice(0, c))} | ${cap1(s.slice(c + 2))}`;
  return cap1(s);
}

const QTY_RE = /([+\-−]?\s?\d[\d\s\u00A0\u202F]*(?:[.,]\d+)?\s?(?:%|k€|M€|Md€|€|\$|£|pts?\b|points?\b|min\b|minutes?\b|h\b|heures?\b|jours?\b|semaines?\b|mois\b|ans?\b|x\b|fois\b|clients?\b|leads?\b)?)/i;

/** Chiffre clé « valeur | libellé » lu dans le texte (le chiffre vient du texte, jamais d'ailleurs). */
export function toKpi(text) {
  const s = flat(stripQuotes(text));
  if (!/\d/.test(s)) return '';
  if (s.includes('|')) {
    const [a, ...b] = s.split('|').map(x => x.trim());
    return /\d/.test(a) ? `${a} | ${b.join(' ')}`.trim() : `${b.join(' ')} | ${a}`.trim();
  }
  const colon = s.match(/^(.+?)\s*:\s*(.+)$/);
  if (colon) {
    const [, l, r] = colon;
    if (/\d/.test(r) && r.length <= 24) return `${r.trim()} | ${cap1(l.trim())}`;
    if (/\d/.test(l) && l.length <= 24) return `${l.trim()} | ${cap1(r.trim())}`;
  }
  const m = s.match(QTY_RE);
  if (!m) return '';
  const val = m[1].trim();
  const label = flat(s.replace(m[1], ' ')).replace(/^[\s,;:–—-]+|[\s,;:–—.-]+$/g, '').replace(/^(?:de |d’|d'|des )/i, '');
  return `${val} | ${cap1(label) || 'Chiffre clé'}`;
}

/** Ligne de graphique « Libellé : valeur » reconnue (sinon null). */
export function toChartLine(line) {
  const s = flat(line).replace(/\s*=\s*/, ' : ');
  const rows = parseChartRows(s);
  if (rows.length !== 1) return null;
  return s.includes(':') || s.includes('|') ? s : null;
}

/** Phrases d'un texte (ponctuation conservée). */
export function sentences(text) {
  return flat(text).split(/(?<=[.!?…])\s+(?=[\p{Lu}«"“\d])/u).map(t => t.trim()).filter(Boolean);
}

function cutAtWord(s, max) {
  if (s.length <= max) return [s, ''];
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  const at = sp > max * 0.5 ? sp : max;
  return [s.slice(0, at).replace(/[\s,;:–—-]+$/, ''), s.slice(at).trim()];
}

/** Texte long → slides « titre + conclusion » (3 au plus). `rest` : texte non repris (signalé). */
export function splitLongText(text, { maxSlides = 3, titleMax = 100, captionMax = LIMITS.caption } = {}) {
  const queue = sentences(text);
  const out = [];
  while (queue.length && out.length < maxSlides) {
    let title = queue.shift();
    let extra = '';
    if (title.length > titleMax) [title, extra] = cutAtWord(title, titleMax - 10);
    let caption = extra;
    while (queue.length && (caption ? caption.length + 1 : 0) + queue[0].length <= captionMax) caption = caption ? `${caption} ${queue.shift()}` : queue.shift();
    if (caption.length > captionMax) {
      const [a, b] = cutAtWord(caption, captionMax);
      caption = a;
      queue.unshift(b);
    }
    out.push({ title: title.replace(/[.;:,]$/, '.'), caption });
  }
  return { slides: out, rest: queue.join(' ') };
}

/* ---------- 3. Contenu intégré selon la forme de la slide ---------- */

/** Liste affichée par la slide (piliers, frise, cycle) et champ qui la porte. */
export function listOf(slide) {
  if (slide?.kind === 'cycle') {
    if (Array.isArray(slide.cycleSteps) && slide.cycleSteps.length) return { field: 'cycleSteps', items: slide.cycleSteps.map(String) };
    if (Array.isArray(slide.analysis?.cycleSteps) && slide.analysis.cycleSteps.length) return { field: 'cycleSteps', items: slide.analysis.cycleSteps.map(String) };
    if (Array.isArray(slide.pillars) && slide.pillars.length >= 3) return { field: 'pillars', items: slide.pillars.map(String) };
    // Moins de 3 étapes : le cycle affiche ses 4 étapes par défaut (même règle que le rendu) ; on part de ce qui est affiché
    return { field: 'cycleSteps', items: DEFAULT_CYCLE.slice(), shown: true };
  }
  const items = Array.isArray(slide?.pillars) && slide.pillars.length ? slide.pillars : (Array.isArray(slide?.analysis?.enumItems) ? slide.analysis.enumItems : []);
  return { field: 'pillars', items: items.map(String) };
}

const label = item => String(item).split('|')[0].trim();
/** Étapes affichées par un cycle sans étapes (app/infographic.js DEFAULT_ITEMS.cycle, renderer.js drawCycleDiagram). */
const DEFAULT_CYCLE = ['Planifier', 'Agir', 'Vérifier', 'Corriger'];
const titleFlat = s => flat(s?.title || '').replace(/\s*\(suite\)\s*$/i, '');
const NOUN = { pillars: ['pilier', 'piliers', false], timeline: ['étape', 'étapes', true], cycle: ['étape', 'étapes', true] };
const suiteTitle = slide => (titleFlat(slide) ? `${titleFlat(slide)} (suite)` : 'Suite');

/**
 * Intègre un contenu à la slide selon sa forme.
 * @returns {{ok:boolean, patch?:object, newSlides?:object[], message:string, propose?:object[], error?:boolean}}
 *   patch : champs de contenu de la slide ; newSlides : slides à insérer juste après (débordement) ;
 *   propose : slides proposées (texte long), créées seulement si l'utilisateur confirme.
 */
export function integrateContent(slide, text, { forceCaption = false } = {}) {
  let raw = String(text || '').trim();
  if (!slide || !raw) return { ok: false, message: 'Rien à ajouter.', error: true };
  // Texte entièrement entre guillemets : ajouté tel quel, sans les guillemets
  if (/^[«“"]/.test(raw) && /[»”"]$/.test(raw)) raw = stripQuotes(raw);
  const kind = slide.kind || 'photo';

  if (!forceCaption && LIST_FORM_KINDS.includes(kind)) {
    const { field, items } = listOf(slide);
    const add = splitLines(raw).map(toListItem).filter(Boolean);
    if (!add.length) return { ok: false, message: 'Rien à ajouter.', error: true };
    const room = Math.max(0, LIMITS.listItems - items.length);
    const fit = add.slice(0, room);
    const over = add.slice(room);
    const [one, many, fem] = NOUN[kind];
    const e = fem ? 'e' : '';
    const patch = fit.length ? { [field]: [...items, ...fit] } : null;
    const newSlides = over.length ? [{ kind, title: suiteTitle(slide), caption: '', [field]: over.slice(0, LIMITS.listItems), dataSource: slide.dataSource }] : [];
    const names = fit.map(label).map(l => `« ${l} »`).join(', ');
    let message = '';
    if (fit.length === 1) message = `${fem ? 'Nouvelle' : 'Nouveau'} ${one} ${names} ajouté${e} (${items.length + 1}/${LIMITS.listItems}).`;
    else if (fit.length > 1) message = `${fit.length} ${many} ajouté${e}s : ${names} (${items.length + fit.length}/${LIMITS.listItems}).`;
    if (newSlides.length) message += `${message ? ' ' : ''}Slide pleine (${LIMITS.listItems} ${many} au plus) : ${over.length > 1 ? `${over.length} ${many} placé${e}s` : `« ${label(over[0])} » placé${e}`} sur une nouvelle slide juste après.`;
    if (kind === 'cycle' && listOf(slide).shown && fit.length) message += ' Les 4 étapes affichées sont conservées.';
    return { ok: true, patch: patch || {}, newSlides, message };
  }

  if (!forceCaption && CHART_FORM_KINDS.includes(kind)) {
    const lines = splitLines(raw);
    const parsed = lines.map(toChartLine);
    if (!lines.length || parsed.some(p => !p)) {
      const bad = lines[parsed.findIndex(p => !p)] || raw;
      return { ok: false, error: true, message: `Donnée non reconnue (« ${flat(bad).slice(0, 40)} ») : écrivez « Libellé : valeur », par exemple « Avril : 120 ». Rien n’a été modifié.` };
    }
    const cur = String(slide.chartData || '').trim();
    const curRows = parseChartRows(cur).length;
    const room = Math.max(0, LIMITS.chartRows - curRows);
    const fit = parsed.slice(0, room);
    if (!fit.length) return { ok: false, error: true, message: `Graphique complet (${LIMITS.chartRows} valeurs au plus) : retirez une valeur ou passez par une nouvelle slide.` };
    const chartData = [cur, ...fit].filter(Boolean).join('\n');
    const st = chartDataStatus({ ...slide, chartData });
    const rows = parseChartRows(fit.join('\n'));
    let message = `${fit.length > 1 ? `${fit.length} données ajoutées` : `Donnée « ${rows[0].label} : ${flat(fit[0].split(/[:|]/).slice(1).join(':'))} » ajoutée`} au graphique (${curRows + fit.length} valeur${curRows + fit.length > 1 ? 's' : ''}).`;
    if (parsed.length > fit.length) message += ` ${parsed.length - fit.length} non ajoutée${parsed.length - fit.length > 1 ? 's' : ''} : ${LIMITS.chartRows} valeurs au plus.`;
    if (!st.ok) message += ` ${st.message}`;
    return { ok: true, patch: { chartData, dataSource: 'user' }, newSlides: [], message };
  }

  if (!forceCaption && kind === 'metrics') {
    const kpi = toKpi(raw);
    if (kpi) {
      const value = kpi.split('|')[0].trim();
      if (kpiFieldPending(slide.leftCol)) return { ok: true, patch: { leftCol: kpi, dataSource: 'user' }, newSlides: [], message: `Chiffre clé « ${value} » placé dans la colonne 1.` };
      if (kpiFieldPending(slide.rightCol)) return { ok: true, patch: { rightCol: kpi, dataSource: 'user' }, newSlides: [], message: `Chiffre clé « ${value} » placé dans la colonne 2.` };
      return {
        ok: true, patch: {}, message: `Les deux chiffres clés sont déjà renseignés : « ${value} » est placé sur une nouvelle slide juste après (second chiffre à renseigner).`,
        newSlides: [{ kind: 'metrics', title: suiteTitle(slide), caption: '', leftCol: kpi, rightCol: '', kpiPending: true, dataSource: 'user' }]
      };
    }
    // Sans chiffre : le texte complète la conclusion (aucun chiffre deviné)
  }

  if (!forceCaption && QUOTE_FORM_KINDS.includes(kind)) {
    const q = flat(stripQuotes(raw));
    if (q.length > LIMITS.quote) return { ok: false, error: true, message: `Citation trop longue (${q.length} caractères, ${LIMITS.quote} au plus) : raccourcissez-la.` };
    return { ok: true, patch: { quote: q }, newSlides: [], message: slide.quote ? 'Citation remplacée.' : 'Citation ajoutée.' };
  }

  const t = flat(raw);
  if (!forceCaption && kind === 'cover') {
    if (t.length > LIMITS.longText) return proposeSlides(t, 'Texte long pour un sous-titre de couverture');
    return { ok: true, patch: { caption: t }, newSlides: [], message: slide.caption ? 'Sous-titre de couverture remplacé.' : 'Sous-titre de couverture ajouté.' };
  }

  // Slides texte et photo (et repli) : la conclusion est complétée
  if (t.length > LIMITS.longText) return proposeSlides(t, 'Texte long : il ne tient pas dans la conclusion');
  const cur = flat(slide.caption);
  const caption = cur ? `${endPunct(cur)} ${endPunct(cap1(t))}` : cap1(t);
  if (caption.length > LIMITS.caption) {
    const { slides, rest } = splitLongText(t);
    return {
      ok: true, patch: {}, newSlides: slides.map(s => ({ kind: 'typo', ...s })),
      message: `Conclusion pleine (${LIMITS.caption} caractères au plus) : le texte est placé sur une nouvelle slide juste après.${rest ? ' Une partie n’a pas pu être reprise : complétez-la.' : ''}`
    };
  }
  return { ok: true, patch: { caption }, newSlides: [], message: cur ? 'Conclusion complétée.' : 'Conclusion ajoutée.' };
}

function proposeSlides(text, why) {
  const { slides, rest } = splitLongText(text);
  const n = slides.length;
  return {
    ok: true, patch: {}, newSlides: [],
    propose: slides.map(s => ({ kind: 'typo', ...s })),
    rest,
    message: `${why} (${text.length} caractères). Créer ${n > 1 ? `${n} nouvelles slides` : 'une nouvelle slide'} juste après avec ce contenu ?${rest ? ' La fin du texte ne tient pas : elle restera dans le champ.' : ''}`
  };
}

/* ---------- 4. Consignes simples appliquées à cette slide, sans IA ---------- */

const ADD_RE = /^(?:(?:s'il (?:te|vous) plait|stp|svp|merci d'|merci de|peux-tu|pouvez-vous)\s*,?\s*)?(?:ajoute[rz]?|rajoute[rz]?|integre[rz]?|insere[rz]?|complete[rz]?)\s+/;
const ADD_NOUN = /^(?:(?:aussi|encore)\s+)?(?:(?:un|une|le|la|les|des|ce|cette|l')\s*)?(?:(?:nouveau|nouvelle|autre|dernier|derniere)\s+)?(pilier|etape|donnee|valeur|point|ligne|chiffre(?:\s+cle)?|element|phrase|texte|citation|sous-titre|sous titre|conclusion|legende)?s?\s*(?:suivante?s?)?\s*/;

function fieldText(s) {
  return [s.title, s.caption, s.quote, s.leftCol, s.rightCol, s.chartData, ...(s.pillars || []), ...(s.cycleSteps || [])].filter(Boolean).join(' ');
}

/** Rendu d'un passage du texte brut correspondant à une position du texte normalisé (accents retirés). */
function rawTail(raw, normPrefixLen) {
  // normalizeCommand garde une lettre par lettre (accents retirés, espaces réduits) : on compte les caractères utiles
  const target = normPrefixLen;
  let i = 0, k = 0;
  const src = raw.replace(/\s+/g, ' ').trim();
  while (i < src.length && k < target) {
    const ch = src[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    k += ch.length;
    i++;
  }
  return src.slice(i).trim();
}

/** Texte que la consigne « raccourcis » sait vraiment raccourcir (sinon la suggestion n'est pas proposée). */
export function canShorten(s) {
  const t = flat(s);
  return !!t && shorten(t).length < t.length;
}

function shorten(s) {
  const t = flat(s);
  if (!t) return t;
  const ph = sentences(t);
  if (ph.length > 1) return ph[0];
  const m = t.match(/^(.{12,}?)(?:,\s| : | — | – |;\s)/);
  if (m) return endPunct(m[1].trim());
  if (t.length > 70) return endPunct(cutAtWord(t, 60)[0]);
  return t;
}

/**
 * Consignes reconnues localement pour CETTE slide : ajoute…, remplace A par B, enlève X, raccourcis.
 * @returns {{handled:boolean, patch?:object, newSlides?:object[], propose?:object[], message?:string, error?:boolean}}
 */
export function applyLocalInstruction(slide, text, ctx = {}) {
  const raw = String(text || '').trim();
  const n = normalizeCommand(raw);
  if (!slide || !n) return { handled: false };
  const mentionsSlide = /\b(slide|page|diapo(?:sitive)?)s?\b/.test(n) && findSlideRef(n, ctx) !== (ctx.active ?? 0) + 1;
  const mentionsImage = /\b(image|photo|visuel|illustration)\b/.test(n);

  // ajoute … → contenu intégré à la slide
  const add = n.match(ADD_RE);
  if (add && !mentionsSlide && !mentionsImage && !/\b(slide|page|diapo)\b/.test(n)) {
    let rest = n.slice(add[0].length);
    const noun = rest.match(ADD_NOUN);
    const nounWord = noun?.[1] || '';
    rest = rest.slice(noun ? noun[0].length : 0);
    let toCaption = /^(?:a la |en |dans la )?(?:conclusion|legende|sous-titre|sous titre)\b/.test(rest) || /^(conclusion|sous-titre|sous titre|legende)$/.test(nounWord);
    rest = rest.replace(/^(?:a la |en |dans la )?(?:conclusion|legende|sous-titre|sous titre)\b\s*/, '').replace(/^(?:sur cette slide|ici)\s*/, '');
    rest = rest.replace(/\s*(?:a la |en |dans la )(?:conclusion|legende)$/, m => { toCaption = true; return ''; });
    rest = rest.replace(/^[:«"“\s-]+/, '');
    if (!rest) return { handled: false };
    // Texte d'origine (accents, majuscules) : même longueur utile que la partie normalisée retirée
    let original = rawTail(raw, n.length - rest.length).replace(/^[:«"“\s-]+/, '');
    original = original.replace(/\s*(?:à la|en|dans la)\s+(?:conclusion|légende|legende)\s*$/i, '');
    const r = integrateContent(slide, original, { forceCaption: toCaption || nounWord === 'phrase' && !LIST_FORM_KINDS.includes(slide.kind) });
    return { handled: true, ...r };
  }

  // remplace « A » par « B »
  const rep = raw.match(/^(?:remplace[rz]?|change[rz]?|modifie[rz]?)\s+(.+?)\s+(?:par|en)\s+(.+)$/i);
  if (rep && !mentionsSlide && !mentionsImage) {
    const a = stripQuotes(rep[1]);
    const b = stripQuotes(rep[2]);
    const na = normalizeCommand(a);
    const whole = { 'le titre': 'title', 'la conclusion': 'caption', 'le sous-titre': 'caption', 'la legende': 'caption', 'la citation': 'quote' }[na];
    if (whole && b) return { handled: true, ok: true, patch: { [whole]: b }, message: `${{ title: 'Titre', caption: 'Conclusion', quote: 'Citation' }[whole]} remplacé${whole === 'title' ? '' : 'e'}.` };
    if (a && b && normalizeCommand(fieldText(slide)).includes(na)) {
      const re = new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      const patch = {};
      let hits = 0;
      for (const f of ['title', 'caption', 'quote', 'leftCol', 'rightCol', 'chartData']) {
        if (typeof slide[f] === 'string' && re.test(slide[f])) { patch[f] = slide[f].replace(re, b); hits++; }
        re.lastIndex = 0;
      }
      for (const f of ['pillars', 'cycleSteps']) {
        if (Array.isArray(slide[f]) && slide[f].some(x => re.test(String(x)))) { re.lastIndex = 0; patch[f] = slide[f].map(x => String(x).replace(re, b)); hits++; }
        re.lastIndex = 0;
      }
      if (hits) return { handled: true, ok: true, patch, message: `« ${a} » remplacé par « ${b} ».` };
    }
  }

  // enlève X (sur cette slide ; « supprime la slide 3 » reste une retouche du deck)
  const del = n.match(/^(?:enleve[rz]?|retire[rz]?|supprime[rz]?|efface[rz]?)\s+(.+)$/);
  if (del && !mentionsImage && !/\b(slide|page|diapo)\b/.test(n)) {
    const what = del[1].trim();
    if (/^(?:la |le )?(?:conclusion|sous-titre|sous titre|legende)$/.test(what)) return { handled: true, ok: true, patch: { caption: '' }, message: 'Conclusion retirée.' };
    if (/^(?:la )?citation$/.test(what)) return { handled: true, ok: true, patch: { quote: '' }, message: 'Citation retirée.' };
    if (/^(?:les )?chiffres?(?: cles?)?$/.test(what)) return { handled: true, ok: true, patch: { leftCol: '', rightCol: '' }, message: 'Chiffres clés retirés.' };
    const target = what.replace(/^(?:le |la |l'|les )?(?:dernier |derniere )?(?:pilier|etape|donnee|valeur|ligne|point|element)s?\s*/, '').replace(/^[«"“]\s*|\s*[»"”]$/g, '').trim();
    const last = /\b(dernier|derniere)\b/.test(what);
    if (LIST_FORM_KINDS.includes(slide.kind)) {
      const { field, items } = listOf(slide);
      const idx = last ? items.length - 1 : items.findIndex(it => target && normalizeCommand(label(it)).includes(target));
      if (idx >= 0) return { handled: true, ok: true, patch: { [field]: items.filter((_, i) => i !== idx) }, message: `« ${label(items[idx])} » retiré (${items.length - 1} restant${items.length - 1 > 1 ? 's' : ''}).` };
    }
    if (CHART_FORM_KINDS.includes(slide.kind)) {
      const lines = String(slide.chartData || '').split(/\n+/).filter(l => l.trim());
      const idx = last ? lines.length - 1 : lines.findIndex(l => target && normalizeCommand(l.split(/[:=|]/)[0]).includes(target));
      if (idx >= 0) return { handled: true, ok: true, patch: { chartData: lines.filter((_, i) => i !== idx).join('\n') }, message: `Donnée « ${flat(lines[idx])} » retirée du graphique.` };
    }
  }

  // raccourcis (le titre | la conclusion | les descriptions)
  const sh = n.match(/^(?:raccourci[sr]?|raccourcissez|abrege[rz]?|allege[rz]?|simplifie[rz]?|resume[rz]?)\b(.*)$/);
  if (sh && !mentionsSlide) {
    const scope = sh[1];
    const patch = {};
    const done = [];
    const want = f => (!/titre|conclusion|legende|sous-titre|texte|pilier|etape|description/.test(scope)) || (f === 'title' ? /titre(?!.*sous)/.test(scope) && !/sous-titre/.test(scope) : f === 'caption' ? /conclusion|legende|sous-titre|texte/.test(scope) : /pilier|etape|description/.test(scope));
    if (want('caption') && slide.caption) { const v = shorten(slide.caption); if (v && v.length < flat(slide.caption).length) { patch.caption = v; done.push('conclusion'); } }
    if (want('title') && slide.title && (/titre/.test(scope) || !done.length)) { const v = shorten(slide.title); if (v && v.length < flat(slide.title).length) { patch.title = v; done.push('titre'); } }
    if (want('list') && LIST_FORM_KINDS.includes(slide.kind)) {
      const { field, items } = listOf(slide);
      const next = items.map(it => { const [h, ...r] = String(it).split('|'); const d = r.join('|').trim(); return d ? `${h.trim()} | ${shorten(d).replace(/\.$/, '')}` : String(it); });
      if (next.some((x, i) => x !== items[i])) { patch[field] = next; done.push('descriptions'); }
    }
    if (!done.length) return { handled: true, ok: false, error: false, patch: {}, message: 'Le texte est déjà court : rien à raccourcir sans le réécrire.' };
    return { handled: true, ok: true, patch, message: `${cap1(done.join(', '))} raccourci${done.length > 1 ? 's' : (done[0] === 'conclusion' ? 'e' : '')}.` };
  }

  return { handled: false };
}

/* ---------- 5. Sens et image ---------- */

const STOP = new Set('les des une un le la du de et en pour par avec sans dans sur vous nous votre vos est sont qui que plus moins tout tous cette ces son sa leur mais donc car aux au il elle on pas ne ce'.split(' '));
const words = s => new Set(normalizeCommand(s).replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));

/** Part du texte de la slide qui a changé de sens (0 : identique, 1 : tout nouveau). */
export function meaningShift(before, after) {
  const a = words(typeof before === 'string' ? before : fieldText(before || {}));
  const b = words(typeof after === 'string' ? after : fieldText(after || {}));
  if (!b.size) return a.size ? 1 : 0;
  let common = 0;
  for (const w of b) if (a.has(w)) common++;
  const union = new Set([...a, ...b]).size;
  return union ? 1 - common / union : 0;
}

/* ---------- 6. Réécriture Gemini contrôlée ---------- */

const REWRITE_FIELDS = ['title', 'caption', 'quote', 'leftCol', 'rightCol', 'chartData', 'pillars', 'cycleSteps'];

/**
 * Réponse Gemini → champs de contenu sûrs, ou null si elle est écartée.
 * Mêmes règles que la retouche (champs connus, longueurs bornées) et aucun chiffre absent du texte saisi
 * ou du deck (valeur, signe, unité et sens comparés).
 * @returns {{patch:object}|{rejected:string}}
 */
export function validateSlideRewrite(raw, slide, { userText = '', deckSlides = [] } = {}) {
  const src = raw && typeof raw === 'object' ? (raw.slide && typeof raw.slide === 'object' ? raw.slide : raw) : null;
  if (!src) return { rejected: 'réponse illisible' };
  const patch = {};
  for (const k of REWRITE_FIELDS) {
    if (!(k in src)) continue;
    const v = src[k];
    if (k === 'pillars' || k === 'cycleSteps') {
      if (!Array.isArray(v)) continue;
      const list = v.map(x => flat(typeof x === 'string' ? x : (x && (x.text || x.title)) || '')).filter(Boolean).slice(0, LIMITS.listItems).map(x => x.slice(0, 170));
      if (list.length) patch[k] = list;
    } else if (typeof v === 'string') {
      const max = k === 'title' ? LIMITS.title : k === 'caption' ? LIMITS.caption : k === 'quote' ? LIMITS.quote : k === 'chartData' ? 600 : 60;
      const val = k === 'chartData' ? String(v).trim() : flat(v);
      if (val.length > max) return { rejected: `${k} trop long` };
      patch[k] = k === 'title' ? String(v).trim().slice(0, max) : val;
    }
  }
  if (!Object.keys(patch).length) return { rejected: 'aucun champ exploitable' };
  if (patch.title === '') delete patch.title;
  if (patch.chartData != null) {
    const rows = parseChartRows(patch.chartData);
    const lines = patch.chartData.split(/\n+/).filter(l => l.trim());
    if (rows.length !== lines.length || rows.length > LIMITS.chartRows) return { rejected: 'données de graphique illisibles' };
  }
  const text = [patch.title, patch.caption, patch.quote, patch.leftCol, patch.rightCol, ...(patch.pillars || []), ...(patch.cycleSteps || []),
    String(patch.chartData || '').replace(/[:=|]/g, ' ')].filter(Boolean).join(' \n ');
  const sources = [...(Array.isArray(deckSlides) ? deckSlides : []), slide, { caption: String(userText || '') }].filter(Boolean);
  if (!postNumbersAreGrounded(text, sources)) return { rejected: 'chiffre absent du texte saisi et du deck' };
  // Rien de changé : inutile de l'appliquer
  const changed = Object.entries(patch).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(slide?.[k] ?? (Array.isArray(v) ? [] : '')));
  if (!changed) return { rejected: 'aucune modification proposée' };
  return { patch };
}

/* ---------- 7. Historique d'annulation (états des slides des trois directions) ---------- */

function cloneSlide(s) {
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) out[k] = v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  return out;
}

/** Instantané des slides (direction active et autres directions), avec les objets d'origine. */
export function snapshotDeck({ slides = [], directions = [], activeDirection = 0, active = 0 } = {}, label = '') {
  const lists = (Array.isArray(directions) && directions.length ? directions.map((d, i) => (i === activeDirection ? slides : d?.slides)) : [slides])
    .map(l => (Array.isArray(l) ? l : []));
  return {
    label,
    active,
    activeDirection,
    lists: lists.map(l => l.map(cloneSlide)),
    refs: lists.map(l => l.slice())
  };
}

/**
 * Listes de slides restaurées depuis un instantané. Les objets d'origine sont réutilisés (identité conservée),
 * leur contenu remis à l'identique ; une image obtenue depuis (absente de l'instantané) est gardée.
 * @returns {Array<Array<object>>} une liste par direction (ou une seule sans directions)
 */
export function restoreDeckLists(snap, currentLists = []) {
  const alive = new Set(currentLists.flat());
  return snap.lists.map((list, k) => list.map((clone, j) => {
    const orig = snap.refs[k]?.[j];
    const keepImage = orig && alive.has(orig) && !clone.image && typeof orig.image === 'string' && orig.image;
    const keptImage = keepImage ? orig.image : null;
    const keptMeta = keepImage ? orig.imageMeta : null;
    const target = orig && typeof orig === 'object' ? orig : {};
    for (const key of Object.keys(target)) if (!(key in clone)) delete target[key];
    Object.assign(target, cloneSlide(clone));
    if (keptImage) { target.image = keptImage; if (keptMeta) target.imageMeta = keptMeta; }
    target.loading = false;
    return target;
  }));
}

/** Pile d'annulation plafonnée. */
export function createHistory(limit = 20) {
  let stack = [];
  return {
    push(snap) { stack.push(snap); if (stack.length > limit) stack = stack.slice(-limit); return stack.length; },
    pop() { return stack.pop() || null; },
    peek() { return stack[stack.length - 1] || null; },
    clear() { stack = []; },
    get size() { return stack.length; }
  };
}

/* ---------- 8. Aide de saisie selon la forme ---------- */

/** Libellé court de la forme et exemple de saisie (indication du champ, jamais injecté dans la slide). */
export function formHint(kind) {
  const k = kind || 'photo';
  if (k === 'pillars') return { label: 'Piliers', example: 'nouveau pilier « Sécurité : données hébergées en France »' };
  if (k === 'timeline') return { label: 'Frise', example: 'nouvelle étape « Mesurer : suivre trois indicateurs »' };
  if (k === 'cycle') return { label: 'Cycle', example: 'nouvelle étape « Apprendre »' };
  if (CHART_FORM_KINDS.includes(k)) return { label: 'Graphique', example: 'nouvelle donnée « Avril : 120 »' };
  if (k === 'metrics') return { label: 'Chiffres clés', example: 'chiffre clé « 15 min | Avec l’agent »' };
  if (QUOTE_FORM_KINDS.includes(k)) return { label: 'Citation', example: 'la phrase à citer' };
  if (k === 'cover') return { label: 'Couverture', example: 'le sous-titre de couverture' };
  if (k === 'closing') return { label: 'Clôture', example: 'une phrase pour la conclusion' };
  if (k === 'typo') return { label: 'Typographie', example: 'une phrase pour la conclusion' };
  if (k === 'split') return { label: 'Avant / après', example: 'une phrase pour la conclusion' };
  return { label: 'Texte et image', example: 'une phrase pour la conclusion' };
}
