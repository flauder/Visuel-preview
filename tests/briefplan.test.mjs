import test from 'node:test';
import assert from 'node:assert/strict';
import { studioPlan } from '../app/engine/briefplan.js';
import { bankThreshold, FREE_BANK_MIN_SCORE, DUOTONE_FREE_MIN_SCORE, PEXELS_MIN_SCORE } from '../app/engine/genvisual.js';

const deck = [
  { kind: 'cover', title: 'Rappeler les leads plus vite' },
  { kind: 'typo', title: 'Aujourd’hui 4 h pour rappeler, demain 15 min', caption: '' , leftCol: '', rightCol: '' },
  { kind: 'photo', title: 'Le client attend', caption: '' },
  { kind: 'pillars', title: 'Trois leviers', pillars: [] },
  { kind: 'closing', title: 'Merci' }
];

test('plan : photos annoncées avec bichromie, couverture comprise', () => {
  const p = studioPlan(deck, { format: '16:9', imageTreatment: 'duotone' });
  assert.ok(p.photoSlides.includes(0) && p.photoSlides.includes(2));
  assert.ok(!p.photoSlides.includes(3));
  assert.ok(p.tips.some(t => /bichromie/.test(t) && /crédit/.test(t)));
});

test('plan : aucune conversion sur la couverture ni la conclusion, aucun chiffre inventé', () => {
  const p = studioPlan(deck, { format: '16:9' });
  for (const c of p.conversions) assert.ok(c.index !== 0 && c.index !== 4);
  const noFig = studioPlan([{ kind: 'typo', title: 'Écouter le client' }], {});
  assert.equal(noFig.conversions.length, 0);
});

test('plan : le carrousel 4:5 parle du fil continu', () => {
  assert.ok(studioPlan(deck, { format: '4:5', thread: 'off' }).tips.some(t => /fil continu/.test(t)));
  assert.ok(!studioPlan(deck, { format: '16:9' }).tips.some(t => /fil continu/.test(t)));
});

test('seuil banque libre : plus souple en bichromie, inchangé sinon', () => {
  assert.equal(bankThreshold({ hasPexels: false }), FREE_BANK_MIN_SCORE);
  assert.equal(bankThreshold({ hasPexels: false, duotone: true }), DUOTONE_FREE_MIN_SCORE);
  assert.ok(DUOTONE_FREE_MIN_SCORE < FREE_BANK_MIN_SCORE && DUOTONE_FREE_MIN_SCORE >= 0.5);
  assert.equal(bankThreshold({ hasPexels: true, duotone: true }), PEXELS_MIN_SCORE);
});

import { buildSlideImagePrompt, warmPaletteScene } from '../app/engine/imagegen.js';
test('bichromie : prompt image sans couleurs froides, palette noir et champagne', () => {
  assert.equal(/blue|pastel|yellow/i.test(warmPaletteScene('yellow note with electric blue checkmarks on pastel wall')), false);
  const p = buildSlideImagePrompt({ title: 'Test', visualMetaphor: 'robot with electric blue line' }, {}, undefined, { duotone: true });
  assert.ok(/champagne/.test(p) && !/electric blue/.test(p.match(/Scene:[^.]*/)[0]));
  const n = buildSlideImagePrompt({ title: 'Test', visualMetaphor: 'robot with electric blue line' }, {}, undefined, {});
  assert.ok(/electric blue/.test(n));
});

test('bichromie : les mots français (rose, bleu) et la scène tapée ne sont jamais modifiés', () => {
  assert.equal(warmPaletteScene('Une rose posée, océan bleu'), 'Une rose posée, océan bleu');
  const p = buildSlideImagePrompt({ title: 'T' }, { scene: 'yellow taxi in the rain' }, undefined, { duotone: true, userScene: true });
  assert.ok(/yellow taxi/.test(p));
});
