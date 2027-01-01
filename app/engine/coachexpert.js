/* Coach expert (local, instantané) : verdict franc, grille de dirigeant, preuves et corrections.
 * Tout est déduit des slides et de la transcription réelle : aucune mesure ni citation inventée.
 * V2 : règles recalibrées après un test à deux agents (orateur simulé / expert juge à l'aveugle).
 */
import { extractFigures, spokenNumbers } from './coachinsight.js';

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'\-]/g, ' ');
const toks = s => norm(s).split(/[^a-z0-9%]+/).filter(Boolean);
const rawWords = s => String(s || '').trim().split(/\s+/).filter(Boolean);
const clamp = v => Math.max(0, Math.min(10, Math.round(v)));

const STOP = new Set(('alors aussi autre autres avant avec avoir bien cela celle celui cette ceux chaque comme comment dans depuis donc elle elles encore entre etre fait faire font leur leurs mais meme moins notre nous parce pendant peut plus pour quand quel quelle quels sans selon sont sous tout toute toutes tous tres vers votre vous etait sera cest quil ceci voici voila afin ainsi assez beaucoup chez ici juste lors puis rien sinon tant toujours trop vraiment deja quoi qu y a t il ils elle on les des une un le la de du et en au aux ce ca se sa son ses que qui est sur par pas ne je tu me te mon ma mes ton ta vos nos lui leur ont avez avons suis').split(' '));
const SYN = { capot: ['machine', 'moteur', 'dedans', 'briques', 'pieces'], manuel: ['main', 'manuellement', 'humain'], rapporte: ['gagne', 'gagnez', 'rendu', 'retour', 'gain', 'gains', 'rentabilite'], chatbot: ['chat', 'chatbot', 'bot'], objectif: ['mission', 'but'], chemin: ['trajet', 'route'], adapte: ['ajuste', 'corrige'], verifie: ['controle', 'verifier'] };

/** Mots pleins d'un texte (normalisés). */
function contentWords(text) {
  return toks(text).filter(w => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));
}
function editLe1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
/** Correspondance tolérante : même racine (5 lettres), une lettre d'écart (« capo » = « capot ») ou synonyme. */
function wordMatch(target, spokenSet) {
  const r = target.slice(0, 5);
  for (const w of spokenSet) {
    if (w === target || (target.length >= 5 && w.length >= 5 && w.slice(0, 5) === r) || (target.length >= 4 && editLe1(w, target))) return true;
  }
  for (const s of (SYN[target] || [])) if (spokenSet.has(s)) return true;
  return false;
}

/** Texte affiché d'une slide (ce que l'auditoire lit). */
function displayedText(slide = {}) {
  const parts = [slide.title, slide.caption, slide.leftCol, slide.rightCol, slide.quote];
  for (const k of ['pillars', 'cycleSteps']) if (Array.isArray(slide[k])) parts.push(...slide[k]);
  return parts.filter(Boolean).join(' ').replace(/\|/g, ' ');
}

const ANNOUNCE = /\b(reste a|une fois|voyons|passons|traduit|traduisons|concretement|est ce que|comment on|ce qui le distingue|ce qui distingue|a vous de jouer|venons en|regardons|maintenant|prochaine question|deuxieme|troisieme|derniere chose|pour finir|ce qui nous amene|autrement dit|les chiffres|place aux|cote chiffres|et sous|et dedans)\b/;
const QUESTION = /\b(est ce que|comment|pourquoi|combien|quel|quelle|quels|quelles|qu est ce)\b/;
const LOST = /\b(ou est ce que j en etais|ou j en etais|je ne sais plus|j ai perdu le fil|ou on en etait)\b/;
const HOOK = /\b(retenez|retenir|a retenir|si vous ne retenez|une seule chose|decision|trancher|tranche|vous demander|rapporte|enjeu|probleme|coute|perdez|gagnez|imaginez|la semaine derniere|hier|j ai demande|l autre jour|ce matin|l an dernier)\b/;
const DECISION_VERB = /\b(feu vert|valid\w*|oui|decid\w*|budget|lanc\w*|go|accord|j attends|je vous demande|nous demandons|engag\w*|signer|arbitr\w*)\b/;
const DECISION_OBJ = /\b(pilote|test|essai|projet|service|equipe|perimetre|semaines?|mois|cas|processus|deploiement|boite|e mails|mails|client)\b/;
const DEADLINE = /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|d ici|avant|semaine prochaine|demain|fin du mois|des maintenant|cette semaine|aujourd hui|ce soir|dans \w+ (jours|semaines|mois))\b/;
const ANTI_DECISION = /\b(pas d urgence|on a le temps|on verra|attendre de voir|pas forcement maintenant|rien ne presse|on peut attendre|tant pis)\b/;
const HEDGE = /\b(je crois|je pense|peut etre|je ne sais pas|enfin j espere|a peu pres|avec des pincettes|pas encore chiffre|pas une etude|je dirais|il me semble|plus ou moins)\b/g;
const DISCREDIT = /\b(pas une etude|avec des pincettes|pas encore chiffre|pas vraiment chiffre|a prendre avec|je ne garantis|pas scientifique)\b/g;
const DIGRESS_MARK = /\b(d ailleurs|bref|on s en fiche|je ne vais pas rentrer dans le detail|petite parenthese|parenthese|au passage|ca me rappelle|je referme|pour la petite histoire|rien a voir)\b/g;
const FILLER = /\b(du coup|en fait|voila|euh|hein|genre|bah|ben|enfin bref|bon(?= (alors|donc|ben|bah|ok|voila|je|on|ca|euh|bref|enfin|il|tant|la))|^bon|^alors|quoi$)\b/g;
const VAGUE = /\b(enormement|beaucoup|une bonne partie|tres raisonnable|plein de|a peu pres tous|pas mal|vraiment mieux)\b/;
const KIND_BUDGET = k => (k === 'cover' ? [20, 30] : k === 'closing' ? [15, 30] : [25, 45]);

export function firstWords(text, n = 20) { return rawWords(text).slice(0, n).join(' '); }

function cleanTitle(t) {
  return String(t || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Phrase modèle : la conclusion d'abord, puis la preuve (texte de la slide uniquement, ponctuation propre). */
export function modelSentence(slide = {}) {
  const lc = x => (x ? x.charAt(0).toLowerCase() + x.slice(1) : x);
  const joinSentences = x => x.replace(/\.\s+(\S)/g, (_, c) => `, ${c.toLowerCase()}`).replace(/[.:;,]+$/, '');
  const title = cleanTitle(slide.title);
  const cap = cleanTitle(slide.caption);
  const proof = cap ? cap.split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, '') : '';
  const part = c => String(c || '').split('|').map(x => x.trim()).filter(Boolean).map((x, k) => (k ? lc(x) : x)).join(' ');
  const cols = slide.leftCol && slide.rightCol ? `${part(slide.leftCol)} contre ${lc(part(slide.rightCol))}` : '';
  const items = [...(slide.pillars || []), ...(slide.cycleSteps || [])].map(x => String(x).split('|')[0].trim()).filter(Boolean);
  if (slide.kind === 'closing' && !(DECISION_VERB.test(norm(title)) || DECISION_OBJ.test(norm(title)))) {
    return `${joinSentences(title)} : je vous demande un oui pour [votre projet précis], avec une réponse avant [date].`;
  }
  if (/\?\s*$/.test(title)) {
    if (items.length >= 2) return `${items.length} éléments : ${items.slice(0, -1).map(lc).join(', ')} et ${lc(items[items.length - 1])}.`;
    const ans = [proof, cols && /\d/.test(cols) ? cols : ''].filter(Boolean);
    if (ans.length) return `${ans[0]}${ans[1] ? ` : ${lc(ans[1])}` : ''}.`;
    return `${title.replace(/\?\s*$/, '').trim()} : répondez en une phrase.`;
  }
  const pairs = chartPairs(slide).slice(0, 2).map(p => `${lc(p.label)} ${p.a} contre ${p.b}`);
  if (pairs.length) return `${joinSentences(title)} : ${pairs.join(', ')}${proof ? `. ${proof}` : ''}.`;
  const support = proof || cols || (items.length >= 2 ? `${items.slice(0, -1).map(lc).join(', ')} et ${lc(items[items.length - 1])}` : '');
  return support ? `${joinSentences(title)} : ${lc(support)}.` : `${joinSentences(title)}.`;
}

/** Chiffres attendus d'une slide (on ignore « 5 critères » si les critères sont énumérés). */
function expectedFigures(slide) {
  const text = [slide.title, slide.caption, slide.leftCol, slide.rightCol].filter(Boolean).join(' ').replace(/\|/g, ' ');
  return extractFigures(text).filter(f => {
    const after = norm(text).split(String(f.value))[1] || '';
    return !(f.value <= 10 && !f.unit && /^\s*(criteres|etapes|piliers|points|axes|raisons|briques|questions)/.test(after));
  });
}
function chartPairs(slide) {
  return String(slide.chartData || '').split('\n').map(l => {
    const m = l.match(/^(.*?):\s*([\d.,]+)\s*\|\s*([\d.,]+)/);
    return m ? { label: m[1].trim(), a: Number(m[2].replace(',', '.')), b: Number(m[3].replace(',', '.')) } : null;
  }).filter(Boolean);
}

function analyzeSlide(slide, seg) {
  const t = seg.transcript || '';
  const n = norm(t);
  const w = toks(t);
  const set = new Set(w);
  const head20 = new Set(toks(firstWords(t, 20)));
  const disp = contentWords(displayedText(slide));
  const dispUnique = [...new Set(disp)];
  const covered = dispUnique.filter(x => wordMatch(x, set)).length;
  const overlap = dispUnique.length ? covered / dispUnique.length : 0;
  // Lecture : presque tout ce qui est dit est déjà écrit, et on n'en dit guère plus que l'écran
  const dispAll = toks(displayedText(slide));
  const ratio = dispAll.length ? w.length / dispAll.length : 99;
  const dispSet = new Set(disp);
  const spokenContent = contentWords(t);
  const added = spokenContent.filter(x => !wordMatch(x, dispSet)).length;
  const addedRatio = spokenContent.length ? added / spokenContent.length : 1;
  const reading = w.length >= 5 && spokenContent.length >= 3 && ratio < 2.2 && addedRatio < 0.25 && overlap > 0.7;

  // Message d'abord
  const title = cleanTitle(slide.title);
  let messageFirst;
  if (/\?\s*$/.test(title)) {
    const answer = [...new Set(contentWords([slide.caption, slide.leftCol, slide.rightCol, ...(slide.pillars || []), ...(slide.cycleSteps || [])].filter(Boolean).join(' ').replace(/\|/g, ' ')))];
    const nums = spokenNumbers(firstWords(t, 20));
    const figs = extractFigures(displayedText(slide)).map(f => f.value);
    messageFirst = answer.some(x => wordMatch(x, head20)) || figs.some(v => nums.has(v));
  } else {
    const tw = [...new Set(contentWords(title))];
    messageFirst = !tw.length || tw.some(x => wordMatch(x, head20));
  }

  // Chiffres
  const figs = expectedFigures(slide);
  const nums = spokenNumbers(t);
  const approx = f => new RegExp(`(pres de|plus de|environ|presque|quasi|moins de)\\s+${f.value}`).test(norm(displayedText(slide)));
  const figsSaid = figs.filter(f => nums.has(f.value) || [...nums].some(v => Math.abs(v - f.value) / Math.max(1, f.value) <= 0.1 && approx(f)) || (approx(f) && figs.some(g => g !== f && nums.has(g.value))));
  const pairs = chartPairs(slide);
  const pairsSaid = pairs.filter(p => nums.has(p.a) || nums.has(p.b));
  const vague = (figs.length || pairs.length) && VAGUE.test(n) && figsSaid.length === 0 && pairsSaid.length === 0;
  // Chiffre faux : un nombre prononcé proche (±30 %) mais différent d'un chiffre affiché non cité
  const wrong = [];
  for (const f of figs.filter(f => !figsSaid.includes(f))) {
    if (f.value < 2) continue;
    const near = [...nums].find(v => v !== f.value && v > 0 && Math.abs(v - f.value) / f.value <= 0.3 && !figs.some(g => g.value === v));
    if (near !== undefined) wrong.push({ said: near, shown: f.raw });
  }

  // Digression : fenêtres de 15 mots sans aucun mot de la slide
  const deckWords = new Set(disp);
  let windows = 0, off = 0;
  for (let i = 0; i + 15 <= w.length; i += 15) {
    windows++;
    const win = new Set(w.slice(i, i + 15));
    if (![...deckWords].some(x => wordMatch(x, win))) off++;
  }
  const digressRate = windows >= 2 ? off / windows : 0;
  const fillerCount = (n.match(FILLER) || []).length;
  const hedges = (n.match(HEDGE) || []).length + 3 * (n.match(DISCREDIT) || []).length;
  const digressMarks = (n.match(DIGRESS_MARK) || []).length;
  return { wrong, words: w.length, reading, overlap, messageFirst, figs, figsSaid, pairs, pairsSaid, vague, digressRate, fillerCount, hedges, digressMarks, lost: LOST.test(n) };
}

function transitionOk(prevSlide, prevT, curT) {
  const head = norm(firstWords(curT, 15));
  if (LOST.test(head)) return false;
  if (ANNOUNCE.test(head) || QUESTION.test(head)) return true;
  const prevWords = new Set([...contentWords(rawWords(prevT).slice(-30).join(' ')), ...contentWords(cleanTitle(prevSlide?.title))]);
  const headSet = new Set(toks(head));
  return [...prevWords].some(x => x.length >= 5 && wordMatch(x, headSet));
}

/**
 * Analyse experte d'un compte rendu (sortie de buildCoachReport) avec les slides d'origine.
 * Renvoie null si l'essai ne contient pas assez de parole pour juger.
 */
export function buildExpertReview(report, slides = []) {
  const rs = Array.isArray(report?.slides) ? report.slides : [];
  if (!rs.length) return null;
  const totalWords = rs.reduce((a, s) => a + rawWords(s.transcript).length, 0);
  if (totalWords < 25) return null;
  const sl = i => slides[i] || { title: rs[i]?.title || '' };
  const A = rs.map(s => analyzeSlide(sl(s.index), s));
  const spokenIdx = rs.filter(s => rawWords(s.transcript).length >= 5).map(s => s.index);
  const last = rs.length - 1;
  const totalSec = rs.reduce((a, s) => a + (s.elapsedSec || 0), 0);
  const minutes = Math.max(totalSec / 60, 0.5);
  const blocking = [];
  const criteria = [];
  const fixes = [];
  const addFix = (i, fault, extra = '') => {
    if (fixes.some(f => f.slide === i)) return;
    let model = modelSentence(sl(i)) + extra;
    if (i === rs.length - 1) {
      // Demande : on reprend le projet réellement cité par l'orateur s'il existe
      const w = rawWords(rs[i].transcript);
      const k = w.findIndex(x => /^(pilote|projet|test|essai|déploiement|deploiement)$/i.test(x.replace(/[^\p{L}]/gu, '')));
      if (k >= 0) model = `${cleanTitle(sl(i).title).replace(/[.!]+$/, '')} : je vous demande un oui pour ${w.slice(Math.max(0, k - 1), k + 8).join(' ')}, avec votre réponse avant [date].`;
    }
    fixes.push({ slide: i, fault, said: firstWords(rs[i].transcript, 18), model });
  };

  // Slides sautées (hors clôture)
  const skipped = rs.filter(s => s.index !== last && rawWords(s.transcript).length === 0 && spokenIdx.length >= 2);
  if (skipped.length) blocking.push({ id: 'skip', text: `Vous avez sauté ${skipped.length > 1 ? `les slides ${skipped.map(s => s.index + 1).join(', ')}` : `la slide ${skipped[0].index + 1}`} : votre auditoire ne sait pas « ${cleanTitle(sl(skipped[0].index).title)} ».` });

  // 1. La demande finale (toujours la dernière slide)
  const closeT = norm(rs[last]?.transcript || '');
  const anti = ANTI_DECISION.test(closeT);
  const parts = [DECISION_VERB.test(closeT), DECISION_OBJ.test(closeT), DEADLINE.test(closeT)];
  const got = parts.filter(Boolean).length;
  let closeScore = anti ? Math.min(2, [0, 3, 6, 10][got]) : [0, 3, 6, 10][got];
  // Demande contraire à la slide de clôture (nombre de sites, mois…) : faute majeure
  const closeShown = norm(displayedText(sl(last)));
  const MONTHS = /\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/g;
  const shownMonths = closeShown.match(MONTHS) || [];
  const saidMonths = closeT.match(MONTHS) || [];
  const shownNums = [...spokenNumbers(closeShown)];
  const saidNums = [...spokenNumbers(closeT)];
  const contradicts = (shownMonths.length && saidMonths.length && !saidMonths.some(m => shownMonths.includes(m)))
    || (shownNums.length && saidNums.length && !saidNums.some(v => shownNums.includes(v)) && shownNums.some(v => v < 100));
  if (contradicts) closeScore = Math.min(closeScore, 4);
  if (!parts[0]) closeScore = Math.min(closeScore, 3);
  const missing = [!parts[0] && 'une décision attendue', !parts[1] && 'un périmètre précis', !parts[2] && 'une échéance'].filter(Boolean);
  criteria.push({
    id: 'close', label: 'La demande finale', score: clamp(closeScore),
    evidence: contradicts ? `Votre demande orale (« …${rawWords(rs[last].transcript).slice(-14).join(' ')} ») ne correspond pas à votre slide de clôture (« ${cleanTitle(sl(last).title)} ») : le comité ne saura pas quoi valider.`
      : anti ? `Vous désamorcez votre propre demande : « …${rawWords(rs[last].transcript).slice(-12).join(' ')} ».`
      : !rs[last]?.transcript ? 'Vous n’avez rien dit sur la dernière slide.'
        : missing.length ? `Votre fin (« …${rawWords(rs[last].transcript).slice(-12).join(' ')} ») : il manque ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} et ${missing[missing.length - 1]}` : missing[0]}.`
          : 'Vous terminez sur une décision précise, un périmètre et une échéance.',
    advice: 'Finissez par une demande à trois éléments : ce que vous voulez (un oui, un budget), sur quoi (le périmètre exact) et pour quand (une date).'
  });
  if (anti || closeScore <= 3) blocking.push({ id: 'close', text: anti ? 'Vous terminez en disant qu’il n’y a pas d’urgence : votre présentation ne produira aucune décision.' : 'Vous terminez sans rien demander : votre présentation ne produira aucune décision.' });
  if (closeScore < 7 && rs[last]?.transcript) addFix(last, 'Pas de demande claire à la fin', '');

  // 2. Le message d'abord (plafonné si l'orateur lit ses slides)
  const sp = spokenIdx.filter(i => A[i].words >= 12);
  const readers = spokenIdx.filter(i => A[i].reading);
  const isReading = readers.length >= 3;
  const mfBad = sp.filter(i => !A[i].messageFirst || A[i].reading);
  let mScore = sp.length ? 10 * (sp.length - mfBad.length) / sp.length : 5;
  if (isReading) mScore = Math.min(mScore, 3);
  criteria.push({
    id: 'message', label: 'Le message d’abord', score: clamp(mScore),
    evidence: isReading ? `Vous lisez vos slides : sur ${readers.length} slides, vous reprenez le texte affiché presque mot pour mot sans rien y ajouter.`
      : mfBad.length ? `Sur ${mfBad.length} slide${mfBad.length > 1 ? 's' : ''} sur ${sp.length}, la conclusion n’arrive pas dans vos premiers mots${readers.length ? ' ou vous lisez l’écran' : ''} (slide${mfBad.length > 1 ? 's' : ''} ${mfBad.map(i => i + 1).join(', ')}).`
        : 'Chaque slide commence par sa conclusion, avec vos propres mots.',
    advice: isReading ? 'Ne lisez jamais : l’auditoire lit plus vite que vous parlez. Dites ce que la slide change pour eux, avec un exemple ou un chiffre qui n’est pas écrit.'
      : 'Ouvrez chaque slide par sa conclusion, puis prouvez-la. Un dirigeant décroche si la conclusion arrive en dernier.'
  });
  if (isReading) blocking.push({ id: 'read', text: `Vous lisez vos slides (${readers.length} sur ${spokenIdx.length}) : l’auditoire n’a pas besoin de vous pour lire.` });
  const ADD_BY_KIND = { cover: 'l’enjeu pour eux, en un chiffre', pillars: 'lequel de ces éléments est le plus critique pour eux, et pourquoi', cycle: 'ce qui se passe quand ça bloque, avec un cas réel', radar: 'l’écart le plus fort et ce qu’il change pour eux', chart: 'l’écart le plus fort et ce qu’il change pour eux', metrics: 'ce que ce gain représente pour toute l’équipe sur un mois', closing: 'la décision précise que vous attendez' };
  for (const i of (isReading ? readers : mfBad)) {
    const lu = A[i].reading;
    addFix(i, lu ? 'Vous lisez la slide' : 'La conclusion n’arrive pas en premier', lu ? ` Puis ajoutez ce que l’écran ne dit pas : ${ADD_BY_KIND[sl(i).kind] || 'un exemple tiré de votre activité'}.` : '');
  }

  // 3. Les preuves chiffrées
  const withFig = spokenIdx.filter(i => A[i].figs.length || A[i].pairs.length);
  if (withFig.length) {
    let need = 0, got2 = 0;
    const missed = [];
    for (const i of withFig) {
      const a = A[i];
      need += a.figs.length; got2 += a.figsSaid.length;
      if (a.pairs.length) { need += 2; got2 += Math.min(2, a.pairsSaid.length); }
      const miss = a.figs.filter(f => !a.figsSaid.includes(f) && !a.wrong.some(x => x.shown === f.raw)).map(f => f.raw);
      if (a.pairs.length && a.pairsSaid.length < 2) miss.push(`les scores du graphique (${a.pairs.slice(0, 2).map(p => `${p.label} ${p.a} contre ${p.b}`).join(', ')})`);
      if (miss.length || a.wrong.length) missed.push({ i, miss, vague: a.vague });
    }
    const vagueS = missed.filter(m => m.vague);
    const wrongS = withFig.flatMap(i => A[i].wrong.map(x => ({ i, ...x })));
    got2 = Math.max(0, got2 - wrongS.length);
    criteria.push({
      id: 'proof', label: 'Les preuves chiffrées', score: clamp(need ? 10 * got2 / need : 10),
      evidence: wrongS.length ? `Chiffres faux : ${wrongS.slice(0, 3).map(x => `vous dites ${x.said}, la slide dit ${x.shown} (slide ${x.i + 1})`).join(' ; ')}. Un comité qui lit l’écran pendant que vous parlez le voit immédiatement.`
        : missed.length ? `${vagueS.length ? `Vous remplacez les chiffres par des adjectifs (« énormément », « très raisonnable »). ` : ''}Non cités : ${missed.slice(0, 3).map(m => `${m.miss.join(', ')} (slide ${m.i + 1})`).join(' ; ')}.` : 'Vos chiffres clés sont tous prononcés.',
      advice: vagueS.length ? 'Remplacez chaque « énormément » par le nombre exact de la slide, puis marquez une seconde de silence.' : 'Un chiffre affiché mais non dit ne compte pas : prononcez-le, puis marquez une seconde de silence.'
    });
    for (const x of wrongS) addFix(x.i, `Chiffre faux : vous dites ${x.said}, la slide dit ${x.shown}`);
    for (const m of missed) if (m.miss.length) addFix(m.i, `Chiffre non cité : ${m.miss[0]}`);
    if (wrongS.length >= 2) blocking.push({ id: 'wrong', text: `Vos chiffres ne correspondent pas à vos slides (${wrongS.length} écarts, par exemple « ${wrongS[0].said} » au lieu de « ${wrongS[0].shown} ») : votre crédibilité tombe à la première question.` });
  }

  // 4. L'accroche (toujours la première slide)
  const open = norm(firstWords(rs[0]?.transcript || '', 40));
  const readsOpening = A[0]?.reading;
  const hasHook = !readsOpening && (/\d/.test(open) || [...spokenNumbers(open)].some(v => v > 1) || QUESTION.test(open) || HOOK.test(open));
  const weakStart = /^(bonjour|alors|bon|du coup|en fait|voila)\b/.test(open);
  criteria.push({
    id: 'hook', label: 'L’accroche', score: !open ? 0 : readsOpening ? 3 : hasHook && !weakStart ? 9 : hasHook ? 7 : weakStart ? 2 : 5,
    evidence: !open ? 'Rien n’a été dit sur la première slide.' : readsOpening ? `Vous ouvrez en lisant la slide (« ${firstWords(rs[0].transcript, 10)} ») : aucun enjeu pour l’auditoire.` : hasHook ? (weakStart ? `L’enjeu est là, mais vous ouvrez par « ${firstWords(rs[0].transcript, 4)} » : supprimez ce démarrage.` : 'Vous ouvrez sur un enjeu, une décision, un chiffre ou une histoire : l’attention est captée.')
      : `Vous commencez par « ${firstWords(rs[0].transcript, 10)}… » : aucun enjeu, aucun chiffre, aucune question.`,
    advice: 'Les 15 premières secondes décident de l’écoute : ouvrez sur l’enjeu, le chiffre le plus fort ou la décision que vous allez demander.'
  });

  // 5. Le fil (transitions, digressions, perte du fil)
  const pairsT = spokenIdx.filter(i => i > 0 && spokenIdx.includes(i - 1));
  const badT = pairsT.filter(i => !transitionOk(sl(i - 1), rs[i - 1].transcript, rs[i].transcript));
  // Digression : marqueurs explicites (parenthèse, « ça me rappelle »…) ou long passage hors sujet ; une histoire liée au sujet n'est pas une digression
  const digressing = spokenIdx.filter(i => i > 0 && i < last && A[i].words >= 30 && (A[i].digressMarks >= 2 || (A[i].digressMarks >= 1 && A[i].digressRate > 0.4) || (A[i].digressRate > 0.6 && A[i].words >= 80)));
  const lostAt = spokenIdx.filter(i => A[i].lost);
  // Les transitions pèsent peu (détection imparfaite sur du texte transcrit) ; digressions et perte du fil pèsent lourd
  let fil = pairsT.length ? 10 - 4 * badT.length / pairsT.length : 8;
  // Une seule digression courte chez un bon orateur reste mineure ; plusieurs, c'est un défaut majeur
  fil -= (digressing.length === 1 ? 1.5 : 2.5 * digressing.length) + 3 * lostAt.length;
  const filEv = [
    digressing.length ? `Vous digressez sur ${digressing.length > 1 ? `les slides ${digressing.map(i => i + 1).join(', ')}` : `la slide ${digressing[0] + 1}`} : une grande partie de ce que vous dites ne parle plus du sujet de la slide` : '',
    lostAt.length ? `vous perdez le fil (« où est-ce que j’en étais ») slide ${lostAt.map(i => i + 1).join(', ')}` : '',
    badT.length ? `${badT.length} passage${badT.length > 1 ? 's' : ''} de slide sans lien avec la précédente (slide${badT.length > 1 ? 's' : ''} ${badT.map(i => i + 1).join(', ')})` : ''
  ].filter(Boolean);
  criteria.push({
    id: 'thread', label: 'Le fil du propos', score: clamp(fil),
    evidence: filEv.length ? `${filEv.join(' ; ')}.` : 'Chaque slide s’enchaîne sur la précédente : le fil est facile à suivre.',
    advice: digressing.length ? 'Une slide, une idée : coupez les anecdotes et les parenthèses qui ne servent pas la décision.' : 'Reliez chaque slide à la précédente en une phrase : reprenez son idée ou annoncez la question à laquelle la suivante répond.'
  });
  if (digressing.length >= 2 || lostAt.length) blocking.push({ id: 'digress', text: `Vous digressez et perdez le fil (slides ${[...new Set([...digressing, ...lostAt])].sort((a, b) => a - b).map(i => i + 1).join(', ')}) : votre auditoire ne sait plus ce qu’il doit retenir.` });

  // 6. L'assurance (prudence excessive)
  const hedges = A.reduce((a, x) => a + x.hedges, 0);
  const hedgeRate = hedges / minutes;
  criteria.push({
    id: 'assurance', label: 'L’assurance', score: clamp(hedgeRate > 3 ? 3 : hedgeRate > 1.5 ? 6 : 9),
    evidence: hedges ? `${hedges} formule${hedges > 1 ? 's' : ''} de prudence (« je crois », « à peu près », « peut-être »…), soit ${hedgeRate.toFixed(1).replace('.', ',')} par minute.` : 'Aucune formule de prudence : vous parlez comme quelqu’un qui sait.',
    advice: 'Devant des dirigeants, chaque « je crois » retire du poids à votre chiffre. Affirmez ce que vous savez, et dites clairement ce qui reste à vérifier, une seule fois.'
  });
  if (hedgeRate > 3) blocking.push({ id: 'hedge', text: `Vous doutez à voix haute (${hedges} « je crois », « à peu près »…) : un dirigeant ne valide pas un projet que son porteur ne défend pas.` });

  // 7. Rythme et temps
  const fillers = A.reduce((a, x) => a + x.fillerCount, 0);
  const fillerRate = fillers / minutes;
  const spokenWords = rs.reduce((a, s) => a + rawWords(s.transcript).length, 0);
  const wpm = totalSec > 0 ? Math.round(spokenWords / (totalSec / 60)) : null;
  const budget = rs.reduce((a, s) => { const [mn, mx] = KIND_BUDGET(sl(s.index).kind); return [a[0] + mn, a[1] + mx]; }, [0, 0]);
  const pIssues = [];
  let pace = 10;
  if (totalSec > 1.5 * budget[1]) { pace -= totalSec > 2 * budget[1] ? 8 : 6; pIssues.push(`${Math.round(totalSec / 60)} min au total pour un repère de ${Math.round(budget[0] / 60)} à ${Math.round(budget[1] / 60)} min`); }
  if (totalSec < 0.6 * budget[0]) { pace -= 3; pIssues.push(`${totalSec} s au total : beaucoup trop court pour convaincre (repère ${Math.round(budget[0] / 60)} à ${Math.round(budget[1] / 60)} min)`); }
  if (wpm !== null && wpm > 170) { pace -= 3; pIssues.push(`débit de ${wpm} mots/min, trop rapide (repère 125 à 155)`); }
  if (wpm !== null && wpm < 110) { pace -= 2; pIssues.push(`débit de ${wpm} mots/min, trop lent`); }
  if (fillerRate > 3) { pace -= fillerRate > 6 ? 4 : 2; pIssues.push(`${fillers} tics (« du coup », « en fait », « voilà »…), soit ${Math.round(fillerRate)} par minute`); }
  const terse = spokenIdx.filter(i => i > 0 && i < last && (rs[i].elapsedSec || 0) < 13 && A[i].words < 35);
  if (terse.length >= 3) { pace -= 4; pIssues.push(`${terse.length} slides expédiées en moins de 13 s (slides ${terse.map(i => i + 1).join(', ')}) : vous donnez les faits sans expliquer ni convaincre, aucun exemple, aucune conséquence pour eux`); }
  const closeSec = rs[last]?.elapsedSec || 0;
  if (rs[last]?.transcript && closeSec < 10) { pace -= 1; pIssues.push(`clôture expédiée en ${closeSec} s`); }
  criteria.push({
    id: 'pace', label: 'Rythme et temps', score: clamp(pace),
    evidence: pIssues.length ? `${pIssues.join(' ; ')}.` : `Durée totale et débit maîtrisés (${wpm ?? '—'} mots/min).`,
    advice: 'Visez 125 à 155 mots par minute et 30 à 45 secondes par slide. Remplacez chaque tic par un silence d’une seconde.'
  });
  if (fillerRate > 3) {
    const worst = spokenIdx.slice().sort((a, b) => A[b].fillerCount - A[a].fillerCount)[0];
    if (worst !== undefined && A[worst].fillerCount) {
      const said = firstWords(rs[worst].transcript, 22);
      const cleaned = said.replace(/\b(du coup|en fait|voilà|voila|euh|hein|genre|bah|ben|enfin bref)\b\s*/gi, '').replace(/^(bon|alors)\s+/i, '').replace(/\s+/g, ' ').trim();
      fixes.push({ slide: worst, fault: `${A[worst].fillerCount} tics sur cette slide`, said, model: cleaned ? `${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}…` : said });
    }
  }
  if (fillerRate > 6) blocking.push({ id: 'fillers', text: `Vos tics (${Math.round(fillerRate)} par minute) masquent votre message : on n’entend plus que « du coup » et « en fait ».` });

  // Verdict et phrase de tête (ordre de priorité fixe, pas « le critère le plus bas »)
  const avg = criteria.reduce((a, c) => a + c.score, 0) / criteria.length;
  const ORDER = ['close', 'wrong', 'read', 'skip', 'digress', 'hedge'];
  blocking.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id) + (ORDER.indexOf(a.id) < 0 ? 99 : 0));
  const level = blocking.length ? 'not' : avg >= 7.5 && criteria.every(c => c.score >= 6) ? 'ready' : avg >= 5.5 ? 'almost' : 'not';
  const verdict = level === 'ready' ? 'Prêt à présenter' : level === 'almost' ? 'Presque prêt' : 'Pas prêt';
  let headline;
  if (blocking.length) headline = blocking[0].text;
  else if (level === 'ready') {
    const minor = criteria.filter(c => c.score < 8).sort((a, b) => a.score - b.score)[0];
    headline = minor ? `Vous pouvez présenter. Un seul réglage : ${minor.label.toLowerCase()} (${minor.evidence.charAt(0).toLowerCase()}${minor.evidence.slice(1)})` : 'Vous pouvez présenter tel quel. Refaites un essai complet la veille pour garder le rythme.';
  } else {
    const PRI = ['close', 'message', 'thread', 'assurance', 'pace', 'proof', 'hook'];
    const weak = criteria.filter(c => c.score < 7).sort((a, b) => PRI.indexOf(a.id) - PRI.indexOf(b.id))[0] || criteria[0];
    headline = `Votre point le plus faible : ${weak.label.toLowerCase()}. ${weak.evidence}`;
  }
  const POSITIVE = /^(Chaque|Vos chiffres|Vous ouvrez sur|Vous terminez sur|Aucune formule|Durée totale)/;
  const strengths = criteria.filter(c => c.score >= 8 && POSITIVE.test(c.evidence) && !(c.id === 'assurance' && isReading)).map(c => `${c.label} : ${c.evidence}`).slice(0, level === 'not' ? 2 : 4);
  // Même un orateur prêt reçoit au moins deux pistes de progrès (les deux critères les moins bien notés)
  const progress = criteria.filter(c => !POSITIVE.test(c.evidence)).sort((a, b) => a.score - b.score).map(c => `${c.label} : ${c.evidence} ${c.advice}`);
  progress.push('Préparez les questions du comité : lancez la simulation questions-réponses et entraînez-vous à répondre en 30 secondes, conclusion d’abord.');
  progress.push('Refaites un essai complet chronométré dans les conditions réelles, debout, sans notes.');
  let improvements = [...blocking.map(b => b.text), ...criteria.filter(c => c.score < 7 && !blocking.some(b => b.id === c.id)).map(c => `${c.label} : ${c.evidence} ${c.advice}`)].slice(0, 4);
  if (improvements.length < 2) improvements = [...improvements, ...progress].slice(0, 2);
  return {
    level, verdict, headline, score: Math.round(blocking.length ? Math.min(avg * 10, 45 - 5 * (blocking.length - 1)) : avg * 10), blocking: blocking.map(b => b.id),
    criteria, fixes: fixes.sort((a, b) => a.slide - b.slide).slice(0, 6), strengths, improvements,
    retryPlan: (() => {
      const list = [];
      const add = (i, why) => { if (i === undefined || i < 0) return; const e = list.find(x => x.index === i); if (e) { if (!e.why.includes(why)) e.why.push(why); } else list.push({ index: i, why: [why] }); };
      for (const b of blocking) {
        if (b.id === 'close') add(last, 'demande finale absente');
        if (b.id === 'skip') skipped.forEach(x => add(x.index, 'slide sautée'));
        if (b.id === 'read') readers.forEach(i => add(i, 'slide lue'));
        if (b.id === 'digress') [...digressing, ...lostAt].forEach(i => add(i, 'digression'));
        if (b.id === 'fillers') { const worst = spokenIdx.slice().sort((a, b2) => A[b2].fillerCount - A[a].fillerCount)[0]; add(worst, 'tics'); }
      }
      if (!blocking.some(b => b.id === 'close') && closeScore < 7) add(last, 'demande incomplète');
      fixes.forEach(f => { if (!list.some(x => x.index === f.slide)) add(f.slide, f.fault.charAt(0).toLowerCase() + f.fault.slice(1)); });
      return list.slice(0, 3);
    })(),
    perSlide: rs.map((x, i) => ({ messageFirst: A[i].words >= 12 ? (A[i].messageFirst && !A[i].reading) : (A[i].reading ? false : null), reading: A[i].reading, figuresMissed: [...A[i].figs.filter(f => !A[i].figsSaid.includes(f)).map(f => f.raw), ...(A[i].pairs.length && A[i].pairsSaid.length < 2 ? ['scores du graphique'] : [])] })),
    closeTooShort: !!(rs[last]?.transcript && closeSec < 10), lastIndex: last
  };
}

/** Aligne le compte rendu sur le coach expert : un seul score, des points forts et axes cohérents avec le verdict. */
export function applyExpertReview(report, slides = []) {
  if (!report || report.targeted) return null;
  const ex = buildExpertReview(report, slides);
  if (!ex) return null;
  report.globalScore = ex.score;
  if (ex.strengths.length) report.strengths = ex.strengths;
  else report.strengths = ['Aucun point fort net sur cet essai : concentrez-vous sur la correction prioritaire.'];
  if (ex.improvements.length) report.improvements = ex.improvements;
  report.expert = { verdict: ex.verdict, level: ex.level };
  // Cohérence : le détail par slide et les slides à refaire découlent des mêmes règles que le verdict
  report.slides.forEach((sl, i) => {
    const p = ex.perSlide[i];
    if (!p || !sl.coverage) return;
    sl.coverage.hasSpeech = p.messageFirst !== null;
    sl.coverage.messageCovered = !!p.messageFirst;
    sl.coverage.figuresMissed = p.figuresMissed;
    sl.coverage.reading = !!p.reading;
    // Même règle que le score en direct : message non passé ou slide lue, score plafonné à 50
    if (p.messageFirst === false && typeof sl.score === 'number') sl.score = Math.min(sl.score, 50);
  });
  report.retryPlan = ex.retryPlan;
  if (ex.closeTooShort) { const c = report.slides[ex.lastIndex]; c.durationStatus = 'short'; c.durationLabel = 'Trop courte (< 10 s)'; }
  return ex;
}
