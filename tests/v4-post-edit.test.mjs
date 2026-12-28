import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLinkedInPost, postNumbersAreGrounded, validateGeminiPost, buildHashtags } from '../app/engine/post.js';
import { parseEditCommand, sanitizeActions, findSlideRef, normalizeCommand } from '../app/engine/edit.js';

const DECK = [
  { title: 'Un chatbot répond.\nUn agent agit.', caption: 'Comment fonctionne un agent IA' },
  { title: 'Vous fixez l’objectif.\nIl choisit le chemin.', caption: 'Comme un robot laveur, il travaille dans les limites que vous fixez.' },
  { title: 'Qu’est-ce que ça vous rapporte ?', caption: '30 minutes gagnées sur vos e-mails.', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent' },
  { title: 'À vous de jouer.', caption: 'C’est quoi, la tâche que vous aimeriez automatiser ? Répondez en commentaire.' }
];

test('A6 — post : accroche = première slide, question finale reprise, 3 à 5 hashtags', () => {
  const p = buildLinkedInPost(DECK);
  assert.equal(p.hook, 'Un chatbot répond. Un agent agit.');
  assert.match(p.cta, /aimeriez automatiser \?$/);
  assert.ok(p.hashtags.length >= 3 && p.hashtags.length <= 5, p.hashtags.join(' '));
  assert.ok(p.hashtags.includes('#AgentsIA'));
  assert.ok(p.body.some(l => l.includes('Il choisit le chemin.')));
  assert.ok(postNumbersAreGrounded(p.text, DECK));
  assert.ok(!/\n{3,}/.test(p.text));
});

test('A6 — aucun chiffre absent du deck : une proposition Gemini qui invente un chiffre est rejetée', () => {
  const good = validateGeminiPost({ hook: 'Un agent agit.', body: ['45 min sans agent, 15 min avec.'], cta: 'Et vous ?', hashtags: ['IA', '#Agents'] }, DECK);
  assert.ok(good);
  assert.deepEqual(good.hashtags, ['#IA', '#Agents']);
  const bad = validateGeminiPost({ hook: 'Un agent agit.', body: ['Gagnez 73 % de temps.'], cta: 'Et vous ?', hashtags: [] }, DECK);
  assert.equal(bad, null);
  assert.equal(validateGeminiPost({ hook: '', body: [] }, DECK), null);
});

test('Post : deck vide et ton drôle sans question', () => {
  assert.equal(buildLinkedInPost([]).text, '');
  const p = buildLinkedInPost([{ title: 'Rentabilité d’une boulangerie' }, { title: 'Le pain du samedi' }, { title: 'Merci' }], { tone: 'drôle' });
  assert.match(p.cta, /robot/);
  assert.ok(buildHashtags([{ title: 'Rentabilité boulangerie boulangerie' }]).length >= 3);
});

const CTX = { slideCount: 8, active: 2 };
const cases = [
  ['Passe la slide 3 en radar', { type: 'setKind', slide: 3, kind: 'radar' }],
  ['mets la page 5 en chiffres clés', { type: 'setKind', slide: 5, kind: 'metrics' }],
  ['transforme la deuxième slide en citation', { type: 'setKind', slide: 2, kind: 'quote' }],
  ['Change le titre de la slide 4 : Le vrai coût du temps perdu', { type: 'setTitle', slide: 4, value: 'Le vrai coût du temps perdu' }],
  ['conclusion de la slide 2 : Vous gardez la main', { type: 'setCaption', slide: 2, value: 'Vous gardez la main' }],
  ['change l’image de la slide 6', { type: 'refineImage', slide: 6 }],
  ['image plus chaleureuse', { type: 'refineImage', slide: 3 }],
  ['la photo en vue de dessus', { type: 'refineImage', slide: 3 }],
  ['supprime la slide 7', { type: 'deleteSlide', slide: 7 }],
  ['ajoute une slide citation après la 2', { type: 'addSlide', after: 2, kind: 'quote' }],
  ['déplace la slide 5 en position 2', { type: 'moveSlide', from: 5, to: 2 }],
  ['direction 2', { type: 'direction', index: 2 }],
  ['passe en direction typographique', { type: 'direction', index: 3 }],
  ['univers magazine', { type: 'universe', id: 'magazine' }],
  ['rends le tout plus sobre', { type: 'universe', id: 'executif' }],
  ['plus drôle', { type: 'tone', value: 'drôle' }],
  ['mets cette slide en côte à côte', { type: 'setKind', slide: 3, kind: 'photo-round' }],
  ['dernière slide en clôture', null]
];

test('A9 — au moins 12 formulations françaises reconnues', () => {
  let ok = 0;
  for (const [phrase, expected] of cases) {
    const { actions, understood } = parseEditCommand(phrase, CTX);
    if (!expected) continue;
    assert.ok(understood, `non compris : ${phrase}`);
    const a = actions.find(x => x.type === expected.type);
    assert.ok(a, `action ${expected.type} absente pour « ${phrase} » → ${JSON.stringify(actions)}`);
    for (const [k, v] of Object.entries(expected)) assert.equal(a[k], v, `${phrase} : ${k}`);
    ok++;
  }
  assert.ok(ok >= 12, `${ok} formulations`);
});

test('Retouche : référence de slide et phrase incomprise', () => {
  assert.equal(findSlideRef(normalizeCommand('la dernière slide'), CTX), 8);
  assert.equal(findSlideRef(normalizeCommand('cette slide'), CTX), 3);
  assert.equal(findSlideRef(normalizeCommand('la troisième page'), CTX), 3);
  assert.equal(parseEditCommand('bonjour', CTX).understood, false);
  assert.equal(parseEditCommand('', CTX).understood, false);
});

test('Actions Gemini : validation stricte (types, bornes, types de slide)', () => {
  const out = sanitizeActions([
    { type: 'setKind', slide: 2, kind: 'radar' },
    { type: 'setKind', slide: 99, kind: 'radar' },
    { type: 'setKind', slide: 2, kind: 'hologramme' },
    { type: 'deleteSlide', slide: 1 },
    { type: 'hack', slide: 1 },
    { type: 'direction', index: 4 },
    { type: 'universe', id: 'magazine' }
  ], 5);
  assert.deepEqual(out.map(a => a.type), ['setKind', 'deleteSlide', 'universe']);
  assert.deepEqual(sanitizeActions([{ type: 'deleteSlide', slide: 1 }], 1), []);
  assert.deepEqual(sanitizeActions('pas un tableau', 3), []);
});

import { extractEnumerationItems } from '../app/engine/semantic.js';
test('Énumération : une phrase avec subordonnée n’est pas une liste de piliers', () => {
  assert.deepEqual(extractEnumerationItems('Comme un robot aspirateur, un agent reçoit une mission, observe son environnement et adapte ses actions.'), []);
  assert.equal(extractEnumerationItems('Moins de tâches répétitives, décisions mieux documentées, temps disponible pour les clients.').length, 3);
});
