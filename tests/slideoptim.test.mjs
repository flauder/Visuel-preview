import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeSlide, auditDeck, blankSlideOf, applySuggestion } from '../app/engine/slideoptim.js';

const ids = (s, ctx) => optimizeSlide(s, ctx).map(x => x.id);

test('Titre trop long : la fin passe en sous-texte, aucun mot perdu', () => {
  const s = { kind: 'photo', title: 'Notre délai de rappel est beaucoup trop long : il nous fait perdre des ventes chaque semaine dans toutes nos concessions', caption: '' };
  const g = optimizeSlide(s, { index: 1, total: 5 }).find(x => x.id === 'title-split');
  assert.equal(g.patch.title, 'Notre délai de rappel est beaucoup trop long');
  assert.match(g.patch.caption, /^Il nous fait perdre des ventes/);
});

test('Texte dense : première phrase gardée, la suite sur une nouvelle slide', () => {
  const s = { kind: 'photo', title: 'Le délai', caption: 'Nous passons de 45 minutes à 12 minutes grâce au nouvel outil. Cela libère du temps pour les conseillers. Ils rappellent plus de clients chaque jour. Et la satisfaction augmente nettement selon nos premiers retours terrain.' };
  const g = optimizeSlide(s, { index: 1, total: 5 }).find(x => x.id === 'caption-split');
  assert.equal(g.patch.caption, 'Nous passons de 45 minutes à 12 minutes grâce au nouvel outil.');
  const moved = g.newSlides.map(n => `${n.title} ${n.caption}`).join(' ');
  assert.match(moved, /Cela libère du temps/);
  assert.match(moved, /premiers retours terrain/);
});

test('Durées comparées → cadran ; part → points sur 100 ; avant/après chiffré → carrés (chiffres du texte seulement)', () => {
  const d = optimizeSlide({ kind: 'photo', title: 'Le délai', caption: 'Nous passons de 45 minutes à 12 minutes.' }, { index: 1, total: 5 }).find(x => x.id === 'to-dial');
  assert.deepEqual([d.patch.kind, d.patch.leftCol, d.patch.rightCol], ['dial', '45 minutes | Aujourd’hui', '12 minutes | Demain']);
  const p = optimizeSlide({ kind: 'typo', title: '38 % des leads attendent le lendemain' }, { index: 1, total: 5 }).find(x => x.id === 'to-dots');
  assert.equal(p.patch.leftCol.split('|')[0].trim(), '38 %');
  const u = optimizeSlide({ kind: 'photo', title: 'Quatre points de plus', leftCol: '11 % | actuel', rightCol: '15 % | objectif' }, { index: 1, total: 5 }).find(x => x.id === 'to-units');
  assert.deepEqual([u.patch.leftCol, u.patch.rightCol], ['11 % | actuel', '15 % | objectif']);
  const sp = optimizeSlide({ kind: 'photo', title: 'Avant et après', caption: 'Avant 4 outils, après 1 seul outil.' }, { index: 1, total: 5 }).find(x => x.id === 'to-split');
  assert.ok(sp && sp.patch.kind === 'split');
});

test('Énumération → piliers ; aucune suggestion sur une slide déjà claire', () => {
  const g = optimizeSlide({ kind: 'typo', title: 'Trois causes', caption: 'Pas de conseiller dédié; des leads mal attribués; aucun suivi le week-end' }, { index: 1, total: 5 }).find(x => x.id === 'to-pillars');
  assert.deepEqual(g.patch.pillars, ['Pas de conseiller dédié', 'Des leads mal attribués', 'Aucun suivi le week-end']);
  assert.deepEqual(ids({ kind: 'photo-round', title: 'Un agent agit', caption: 'Il choisit le chemin.' }, { index: 2, total: 5 }), []);
});

test('Liste trop longue coupée ; graphique vide signalé ; majuscules corrigées', () => {
  const g = optimizeSlide({ kind: 'pillars', title: 'Liste', pillars: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }, { index: 1, total: 5 }).find(x => x.id === 'list-split');
  assert.equal(g.patch.pillars.length + g.newSlides[0].pillars.length, 7);
  assert.ok(ids({ kind: 'bar', title: 'Graph', chartData: '' }, { index: 1, total: 5 }).includes('chart-empty'));
  const t = optimizeSlide({ kind: 'typo', title: 'CONCLUSION GÉNÉRALE' }, { index: 1, total: 5 }).find(x => x.id === 'title-case');
  assert.equal(t.patch.title, 'Conclusion générale');
});

test('Contrôle du support : couverture, clôture, doublons, titres d’aide', () => {
  const deck = [
    { kind: 'photo', title: 'Rappeler nos leads plus vite' },
    { kind: 'typo', title: 'Nouvelle slide' },
    { kind: 'photo', title: 'Le délai de rappel nous coûte des ventes' },
    { kind: 'photo', title: 'Le délai de rappel coûte des ventes' }
  ];
  const a = auditDeck(deck).map(x => x.id);
  for (const id of ['to-cover', 'to-closing', 'no-title', 'dup']) assert.ok(a.includes(id), id);
});

test('Slide vide par forme : texte d’aide, aucune donnée inventée', () => {
  const m = blankSlideOf('metrics');
  assert.equal(m.leftCol, '');
  assert.equal(blankSlideOf('bar').chartData, '');
  assert.equal(applySuggestion({ title: 'A', kind: 'typo' }, { patch: { kind: 'cover' } }).kind, 'cover');
});
