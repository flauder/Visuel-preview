import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPlanToCount, explicitPageCount, generateLocalStoryboard } from '../app/gemini.js';

const plan = Array.from({ length: 9 }, (_, i) => ({ title: `Idée ${i + 1}`, caption: `Détail ${i + 1}` }));

test('Pages : le nombre choisi prime sur le découpage du texte, sans perte d’idée', () => {
  const out = fitPlanToCount(plan, 5);
  assert.equal(out.length, 5);
  assert.equal(out[0].title, 'Idée 1');
  assert.equal(out[4].title, 'Idée 9');
  const all = JSON.stringify(out);
  for (let i = 2; i <= 8; i++) assert.ok(all.includes(`Idée ${i}`), `Idée ${i} conservée`);
});

test('Pages : auto ou valeur absente ne change rien', () => {
  assert.equal(explicitPageCount('auto'), 0);
  assert.equal(fitPlanToCount(plan, 'auto').length, 9);
  assert.equal(fitPlanToCount(plan, 12).length, 9);
});

test('Pages : aucune page de remplissage quand le texte est court', () => {
  const res = generateLocalStoryboard({ idea: 'Titre du sujet\nPremière idée forte.\nDeuxième idée forte.', pageCount: 12 });
  assert.ok(res.slides.length <= 5, `obtenu ${res.slides.length}`);
  assert.ok(!JSON.stringify(res.slides).includes('Point clé n°'));
});

test('Pages : un texte long réduit à 4 pages garde toutes ses idées', () => {
  const lines = ['Le sujet', ...Array.from({ length: 7 }, (_, i) => `Idée ${i + 1} : explication ${i + 1}.`)];
  const res = generateLocalStoryboard({ idea: lines.join('\n'), pageCount: 4 });
  assert.equal(res.slides.length, 4);
  const all = JSON.stringify(res.slides);
  for (let i = 1; i <= 7; i++) assert.ok(all.includes(`Idée ${i}`), `Idée ${i} conservée`);
});
