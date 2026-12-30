// « Ajouter sur cette slide » (classification, intégration selon la forme, débordement, consignes locales,
// réécriture Gemini contrôlée, historique) et « Nouveau projet » (contrôles statiques).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  classifySlideText, isDeckLevel, integrateContent, applyLocalInstruction, splitLongText, toListItem, toKpi,
  meaningShift, validateSlideRewrite, snapshotDeck, restoreDeckLists, createHistory, formHint, LIMITS
} from '../app/engine/slideadd.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const CTX = { slideCount: 7, active: 2 };
const pillars4 = () => ({ kind: 'pillars', title: 'Sous le capot', pillars: ['Le modèle | Il décide', 'L’objectif | La mission', 'Le contexte | Vos données', 'Les outils | Vos logiciels'] });

/* ---------- Classification ---------- */

test('Consigne ou contenu : verbes d’édition, commandes du deck, appels à l’action', () => {
  const instr = ['ajoute un pilier Sécurité : données en France', 'raccourcis la conclusion', 'remplace « agent » par « assistant »', 'enlève le dernier pilier',
    'transforme en radar', 'passe la slide 5 en barres', 'direction 2', 'univers magazine', 'titre de la slide 2 : Vous décidez.', 'Ajoutez un pilier Sécurité',
    'merci de raccourcir le titre', 'rends la présentation plus percutante', 'fais plus court', 'simplifie le titre'];
  for (const t of instr) assert.equal(classifySlideText(t, CTX), 'instruction', t);
  const content = ['Sécurité : données hébergées en France', 'Cadrer les besoins', 'Avril : 120', 'Écrivez-nous avant vendredi', 'Gardez la main sur chaque envoi',
    'Passez à l’action', 'Transformez votre service client', 'Contactez-nous dès aujourd’hui', 'Complétez le formulaire en ligne', 'Merci pour votre attention',
    '« Faites plus avec moins »', '30 % de temps gagné'];
  for (const t of content) assert.equal(classifySlideText(t, CTX), 'content', t);
  assert.equal(classifySlideText('bonjour', CTX), 'ambiguous');
  assert.equal(classifySlideText('   ', CTX), 'empty');
  assert.ok(isDeckLevel('rends la présentation plus percutante'));
  assert.ok(!isDeckLevel('raccourcis la conclusion'));
});

/* ---------- Intégration selon la forme ---------- */

test('Piliers : « Titre : description » reconnu, ajouté en fin de liste', () => {
  const r = integrateContent(pillars4(), 'Sécurité : données hébergées en France');
  assert.ok(r.ok);
  assert.equal(r.patch.pillars.length, 5);
  assert.equal(r.patch.pillars[4], 'Sécurité | Données hébergées en France');
  assert.deepEqual(r.newSlides, []);
  assert.match(r.message, /Nouveau pilier « Sécurité » ajouté \(5\/6\)/);
  assert.equal(toListItem('Clarté | Un message'), 'Clarté | Un message');
  assert.equal(toListItem('Preuve — un chiffre ou un exemple'), 'Preuve | Un chiffre ou un exemple');
  assert.equal(toListItem('Mesurer'), 'Mesurer');
});

test('Piliers pleins : le surplus part sur une nouvelle slide juste après (et c’est dit)', () => {
  const r = integrateContent(pillars4(), 'A : a\nB : b\nC : c');
  assert.equal(r.patch.pillars.length, LIMITS.listItems);
  assert.equal(r.newSlides.length, 1);
  assert.equal(r.newSlides[0].kind, 'pillars');
  assert.deepEqual(r.newSlides[0].pillars, ['C | C']);
  assert.equal(r.newSlides[0].title, 'Sous le capot (suite)');
  assert.match(r.message, /Slide pleine/);
  assert.match(r.message, /nouvelle slide juste après/);
});

test('Cycle et frise : nouvelle étape (les étapes de l’analyse servent de base)', () => {
  const c = integrateContent({ kind: 'cycle', analysis: { cycleSteps: ['Planifier', 'Agir', 'Vérifier', 'Corriger'] } }, 'Apprendre');
  assert.deepEqual(c.patch.cycleSteps, ['Planifier', 'Agir', 'Vérifier', 'Corriger', 'Apprendre']);
  assert.match(c.message, /Nouvelle étape « Apprendre » ajoutée/);
  const t = integrateContent({ kind: 'timeline', pillars: ['Étape 1 | Cadrer'] }, 'Mesurer : suivre trois indicateurs');
  assert.deepEqual(t.patch.pillars, ['Étape 1 | Cadrer', 'Mesurer | Suivre trois indicateurs']);
  // Cycle sans étapes : il affiche les 4 étapes par défaut ; la nouvelle s'y ajoute (rien ne disparaît à l'écran)
  const solo = integrateContent({ kind: 'cycle' }, 'Apprendre');
  assert.deepEqual(solo.patch.cycleSteps, ['Planifier', 'Agir', 'Vérifier', 'Corriger', 'Apprendre']);
  assert.match(solo.message, /4 étapes affichées sont conservées/);
  const own = integrateContent({ kind: 'cycle', pillars: ['A', 'B', 'C'] }, 'D');
  assert.deepEqual(own.patch.pillars, ['A', 'B', 'C', 'D']);
});

test('Graphique : « Libellé : valeur » ajouté ; autre format refusé sans rien modifier', () => {
  const r = integrateContent({ kind: 'bar', chartData: 'Jan : 10\nFév : 12' }, 'Mars : 15');
  assert.equal(r.patch.chartData, 'Jan : 10\nFév : 12\nMars : 15');
  assert.equal(r.patch.dataSource, 'user');
  const radar = integrateContent({ kind: 'radar', chartData: 'Vitesse : 94 | 42' }, 'Sécurité = 90 | 60');
  assert.equal(radar.patch.chartData.split('\n')[1], 'Sécurité : 90 | 60');
  const bad = integrateContent({ kind: 'bar', chartData: 'Jan : 10' }, 'une hausse nette');
  assert.equal(bad.ok, false);
  assert.equal(bad.patch, undefined);
  assert.match(bad.message, /Libellé : valeur/);
  const full = integrateContent({ kind: 'line', chartData: Array.from({ length: 12 }, (_, i) => `M${i} : ${i}`).join('\n') }, 'M12 : 12');
  assert.equal(full.ok, false);
  assert.match(full.message, /12 valeurs/);
});

test('Chiffres clés : premier champ vide rempli ; pleins → nouvelle slide ; sans chiffre → conclusion', () => {
  assert.equal(toKpi('Avec agent : 15 min'), '15 min | Avec agent');
  assert.equal(toKpi('45 min | Sans agent'), '45 min | Sans agent');
  assert.equal(toKpi('30 % de temps gagné'), '30 % | Temps gagné');
  assert.equal(toKpi('aucun chiffre ici'), '');
  const a = integrateContent({ kind: 'metrics', leftCol: '', rightCol: '', kpiPending: true }, 'Délai : 24 h');
  assert.deepEqual(a.patch, { leftCol: '24 h | Délai', dataSource: 'user' });
  const b = integrateContent({ kind: 'metrics', leftCol: '45 min | Sans', rightCol: '' }, 'Avec agent : 15 min');
  assert.equal(b.patch.rightCol, '15 min | Avec agent');
  const c = integrateContent({ kind: 'metrics', title: 'Gain', leftCol: '45 min | Sans', rightCol: '15 min | Avec' }, '30 % de temps gagné');
  assert.deepEqual(c.patch, {});
  assert.equal(c.newSlides[0].leftCol, '30 % | Temps gagné');
  assert.equal(c.newSlides[0].kpiPending, true);
  const d = integrateContent({ kind: 'metrics', leftCol: '45 min | Sans', caption: '' }, 'La relecture reste humaine');
  assert.equal(d.patch.caption, 'La relecture reste humaine');
});

test('Citation remplacée ; couverture : sous-titre ; slide texte : conclusion complétée', () => {
  const q = integrateContent({ kind: 'quote', quote: 'Ancienne' }, '« Le temps, c’est la marge. »');
  assert.equal(q.patch.quote, 'Le temps, c’est la marge.');
  assert.equal(q.message, 'Citation remplacée.');
  const cov = integrateContent({ kind: 'cover', caption: '' }, 'Comment fonctionne un agent IA');
  assert.equal(cov.patch.caption, 'Comment fonctionne un agent IA');
  const ph = integrateContent({ kind: 'photo', caption: 'Comme un robot laveur' }, 'il s’arrête quand vous le décidez');
  assert.equal(ph.patch.caption, 'Comme un robot laveur. Il s’arrête quand vous le décidez.');
});

test('Texte long : nouvelle slide proposée (pas appliquée) ; conclusion pleine : nouvelle slide créée', () => {
  const long = 'Un agent IA lit vos e-mails et prépare les réponses. Il apprend de vos corrections au fil des semaines. Vous gardez la main sur chaque envoi, et rien ne part sans votre accord. Le gain se mesure dès la première semaine.';
  const r = integrateContent({ kind: 'photo', caption: 'Court.' }, long);
  assert.deepEqual(r.patch, {});
  assert.deepEqual(r.newSlides, []);
  assert.equal(r.propose.length, 1);
  assert.equal(r.propose[0].kind, 'typo');
  assert.equal(r.propose[0].title, 'Un agent IA lit vos e-mails et prépare les réponses.');
  assert.ok(r.propose[0].caption.startsWith('Il apprend'));
  assert.match(r.message, /Créer une nouvelle slide juste après/);
  const fullCap = 'x'.repeat(200) + '.';
  const o = integrateContent({ kind: 'typo', caption: fullCap }, 'Une phrase de plus pour conclure.');
  assert.deepEqual(o.patch, {});
  assert.equal(o.newSlides.length, 1);
  assert.match(o.message, /Conclusion pleine/);
});

test('Découpe d’un texte long : titres et conclusions bornés, reste signalé', () => {
  const t = Array.from({ length: 15 }, (_, i) => `Phrase numéro ${i + 1} qui décrit un point important du projet en cours.`).join(' ');
  const { slides, rest } = splitLongText(t);
  assert.equal(slides.length, 3);
  for (const s of slides) { assert.ok(s.title.length <= 100); assert.ok(s.caption.length <= LIMITS.caption); }
  assert.ok(rest.startsWith('Phrase numéro 13'));
  const p = integrateContent({ kind: 'photo' }, t);
  assert.equal(p.propose.length, 3);
  assert.ok(p.rest.startsWith('Phrase numéro 13'));
  assert.match(p.message, /restera dans le champ/);
});

/* ---------- Consignes locales ---------- */

test('Consignes sur cette slide : ajoute, remplace, enlève, raccourcis', () => {
  const add = applyLocalInstruction(pillars4(), 'ajoute un pilier Sécurité : données en France', CTX);
  assert.ok(add.handled);
  assert.equal(add.patch.pillars[4], 'Sécurité | Données en France');
  const cap = applyLocalInstruction({ kind: 'pillars', pillars: [] }, 'ajoute en conclusion : Vous gardez la main.', CTX);
  assert.equal(cap.patch.caption, 'Vous gardez la main.');
  const rep = applyLocalInstruction({ kind: 'photo', title: 'Un agent agit', caption: 'L’agent agit.' }, 'remplace « agent » par « assistant »', CTX);
  assert.deepEqual(rep.patch, { title: 'Un assistant agit', caption: 'L’assistant agit.' });
  const del = applyLocalInstruction(pillars4(), 'enlève le pilier contexte', CTX);
  assert.equal(del.patch.pillars.length, 3);
  assert.ok(!del.patch.pillars.some(p => p.startsWith('Le contexte')));
  const last = applyLocalInstruction({ kind: 'bar', chartData: 'A : 1\nB : 2\nC : 3' }, 'retire la dernière donnée', CTX);
  assert.equal(last.patch.chartData, 'A : 1\nB : 2');
  const sh = applyLocalInstruction({ kind: 'photo', caption: 'Comme un robot laveur, il travaille dans les limites. Il s’arrête seul.' }, 'raccourcis la conclusion', CTX);
  assert.equal(sh.patch.caption, 'Comme un robot laveur, il travaille dans les limites.');
  // Consignes de deck : laissées au moteur de retouche existant
  assert.equal(applyLocalInstruction(pillars4(), 'ajoute une slide citation après la 2', CTX).handled, false);
  assert.equal(applyLocalInstruction(pillars4(), 'supprime la slide 3', CTX).handled, false);
  assert.equal(applyLocalInstruction(pillars4(), 'passe en radar', CTX).handled, false);
});

/* ---------- Image et réécriture Gemini ---------- */

test('Changement de sens mesuré (image gardée, « Refaire l’image » proposé au-delà de 0,5)', () => {
  assert.ok(meaningShift('Un agent agit vite', 'Un agent agit vite et bien') < 0.5);
  assert.ok(meaningShift('Un agent agit vite', 'La cuisine italienne est délicieuse') >= 0.5);
});

test('Réécriture Gemini : champs bornés, aucun chiffre absent du texte saisi ou du deck', () => {
  const slide = { kind: 'photo', title: 'Gain', caption: 'Avant.' };
  const deck = [{ title: '45 min sans agent' }];
  assert.deepEqual(validateSlideRewrite({ caption: 'Gain de 30 minutes par jour.' }, slide, { userText: '30 minutes', deckSlides: deck }).patch, { caption: 'Gain de 30 minutes par jour.' });
  assert.ok(validateSlideRewrite({ caption: 'Gagnez 99 % de temps.' }, slide, { userText: 'Écrivez-nous', deckSlides: deck }).rejected);
  assert.ok(validateSlideRewrite({ caption: 'x'.repeat(400) }, slide, {}).rejected);
  assert.ok(validateSlideRewrite({ chartData: 'Avril hausse' }, { kind: 'bar' }, { userText: 'Avril' }).rejected);
  assert.ok(validateSlideRewrite({ image: 'data:image/png;base64,AAAA', kind: 'radar' }, slide, {}).rejected, 'champs de direction ignorés');
  assert.ok(validateSlideRewrite({ caption: 'Avant.' }, slide, {}).rejected, 'aucune modification');
  assert.ok(validateSlideRewrite(null, slide, {}).rejected);
  const ok = validateSlideRewrite({ pillars: ['A | a', 'B | b', 'C | c', 'D | d', 'E | e', 'F | f', 'G | g'] }, { kind: 'pillars', pillars: [] }, {});
  assert.equal(ok.patch.pillars.length, 6);
});

/* ---------- Historique ---------- */

test('Historique : instantané des 3 directions, restauration à l’identique, image obtenue depuis gardée', () => {
  const a = { kind: 'pillars', title: 'A', pillars: ['X'] };
  const b = { kind: 'photo', title: 'B', caption: 'c', image: '' };
  const slides = [a, b];
  const other = [{ kind: 'photo', title: 'A', pillars: ['X'] }, { kind: 'typo', title: 'B' }];
  const directions = [{ id: 'metaphor', slides }, { id: 'real', slides: other }];
  const snap = snapshotDeck({ slides, directions, activeDirection: 0, active: 1 }, 'ajout');
  // Modifications : pilier, image obtenue, slide insérée partout
  a.pillars.push('Y');
  b.image = 'data:image/png;base64,NEW';
  slides.splice(1, 0, { kind: 'typo', title: 'N' });
  other.splice(1, 0, { kind: 'typo', title: 'N' });
  other[0].pillars = ['X', 'Y'];
  const lists = restoreDeckLists(snap, [slides, other]);
  assert.equal(lists[0].length, 2);
  assert.equal(lists[0][0], a, 'objet d’origine réutilisé');
  assert.deepEqual(lists[0][0].pillars, ['X']);
  assert.equal(lists[0][1].image, 'data:image/png;base64,NEW', 'image obtenue après l’instantané gardée');
  assert.deepEqual(lists[1][0].pillars, ['X']);
  assert.equal(lists[1].length, 2);
  const h = createHistory(3);
  for (let i = 0; i < 5; i++) h.push({ label: `s${i}` });
  assert.equal(h.size, 3);
  assert.equal(h.pop().label, 's4');
  assert.equal(h.peek().label, 's3');
  h.clear();
  assert.equal(h.pop(), null);
});

test('Aide de saisie selon la forme', () => {
  assert.equal(formHint('pillars').label, 'Piliers');
  assert.match(formHint('bar').example, /Avril : 120/);
  assert.equal(formHint('typo').label, 'Typographie');
  assert.equal(formHint(undefined).label, 'Texte et image');
});

/* ---------- Interface et remise à zéro (contrôles statiques) ---------- */

test('Interface : barre unique « Ajouter sur cette slide », Annuler, bouton + des miniatures', () => {
  const html = read('index.html');
  const main = read('app/main.js');
  assert.match(html, /<label class="add-label" for="edit-command">Ajouter sur cette slide<\/label>/);
  assert.match(html, /<textarea id="edit-command"/);
  assert.equal((html.match(/id="edit-command"/g) || []).length, 1, 'une seule barre');
  assert.match(html, /id="btn-undo"/);
  assert.match(main, /thumb-add/);
  assert.match(main, /e\.key === 'Enter' && !e\.shiftKey/);
  assert.match(main, /\(e\.key === 'z' \|\| e\.key === 'Z'\) && !inField/);
  assert.match(main, /createUndoRedo\(40\)/);
});

test('Nouveau projet : dialogue stylé, trois choix, préférences conservées, stockage vidé', () => {
  const html = read('index.html');
  const main = read('app/main.js');
  const storage = read('app/storage.js');
  assert.match(html, /id="btn-new-project"/);
  assert.match(html, /id="btn-new-project-home"/);
  assert.match(html, /<dialog id="reset-dialog">/);
  for (const t of ['Enregistrer d’abord (.json)', 'Tout effacer', 'Annuler', 'Vos clés et préférences sont conservées']) assert.ok(html.includes(t), t);
  assert.match(html, /id="btn-clear-key"[^>]*>Effacer mes clés</);
  const reset = main.slice(main.indexOf('async function resetProject()'));
  const body = reset.slice(0, reset.indexOf('\n}\n'));
  assert.ok(!/confirm\(/.test(body), 'pas de confirm() natif');
  for (const call of ['clearProjectState()', 'resetImports()', 'clearImgCache()', 'clearDiagramCache()', 'undoHistory.clear()', 'revokeAnimPreview()', 'genAbort?.abort()', 'stopBackgroundImages()', 'goStep(1)'])
    assert.ok(body.includes(call), call);
  assert.match(body, /fontPair: state\.fontPair/);
  assert.match(main, /if \(resetting\) return;/);
  assert.match(storage, /export function clearProjectState\(\)/);
  assert.match(storage, /STORAGE_enqueueWrite\(async \(\) => \{\n\s+try \{\n\s+localStorage\.removeItem\(STORAGE_STATE_KEY\)/);
  const sw = read('sw.js');
  assert.ok(sw.includes("'./app/engine/slideadd.js'"));
});
