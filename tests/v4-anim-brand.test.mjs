import test from 'node:test';
import assert from 'node:assert/strict';
import { countUpText, slideAtCount, buildFramePlan, buildHumorPlan, normalizeHumorBeats, outputSize, pickVideoMime, slideHasNumbers } from '../app/engine/animate.js';
import { extractDominantColors, buildBrandPalette, contrastRatio, ensureContrast, brandToThemePalette } from '../app/engine/brand.js';

test('A7 — comptage : de 0 à la valeur exacte, format conservé, années figées', () => {
  assert.equal(countUpText('45 min | 15 min', 0), '0 min | 0 min');
  assert.equal(countUpText('45 min | 15 min', 1), '45 min | 15 min');
  assert.equal(countUpText('Gain : 42,5 %', 1), 'Gain : 42,5 %');
  assert.match(countUpText('Gain : 42,5 %', 0.5), /^Gain : \d+,\d %$/);
  assert.equal(countUpText('Bilan 2026 : 120 clients', 0), 'Bilan 2026 : 0 clients');
  const s = { title: '30 minutes gagnées', leftCol: '45 min | Sans agent', pillars: ['3 étapes'] };
  assert.equal(slideAtCount(s, 1), s);
  assert.equal(slideAtCount(s, 0).leftCol, '0 min | Sans agent');
  assert.equal(slideAtCount(s, 0).pillars[0], '0 étapes');
  assert.equal(s.leftCol, '45 min | Sans agent', 'la slide source n’est pas modifiée');
  assert.ok(slideHasNumbers(s));
  assert.ok(!slideHasNumbers({ title: 'Sans chiffre' }));
});

test('A7 — plan de frames : durée bornée, dernière frame complète et tenue', () => {
  const plan = buildFramePlan({ preset: 'complet', durationSec: 4, fps: 15 });
  assert.equal(plan.frames.length, 60);
  assert.equal(plan.delayMs, 67);
  const last = plan.frames.at(-1);
  assert.equal(last.alpha, 1);
  assert.equal(last.countT, 1);
  assert.equal(last.offsetY, 0);
  assert.ok(plan.frames[0].alpha < 0.2);
  assert.ok(plan.frames[0].countT === 0);
  const zoomOnly = buildFramePlan({ preset: 'zoom', durationSec: 20, fps: 10 });
  assert.equal(zoomOnly.frames.length, 80, 'durée plafonnée à 8 s');
  assert.ok(zoomOnly.frames.every(f => f.alpha === 1 && f.countT === 1));
});

test('F8 — GIF en trois temps : tremblement au rebondissement, chute tenue plus longtemps', () => {
  assert.equal(normalizeHumorBeats({ setup: 'Seul' }), null);
  assert.deepEqual(normalizeHumorBeats({ setup: ' A ', twist: 'B', punch: 'C' }), ['A', 'B', 'C']);
  const plan = buildHumorPlan(3, 12);
  const byBeat = [0, 1, 2].map(b => plan.frames.filter(f => f.beat === b));
  assert.ok(byBeat[2].length > byBeat[0].length);
  assert.ok(byBeat[1].some(f => f.shakeX !== 0));
  assert.ok(byBeat[0].every(f => f.shakeX === 0));
  assert.ok(byBeat[0].some(f => f.mix > 0 && f.next === 1));
  assert.equal(plan.frames.at(-1).mix, 0);
});

test('Formats et conteneur vidéo', () => {
  assert.deepEqual(outputSize('4:5'), { width: 1080, height: 1350 });
  assert.deepEqual(outputSize('16:9', true), { width: 720, height: 405 });
  assert.equal(pickVideoMime(t => t === 'video/webm'), 'video/webm');
  assert.equal(pickVideoMime(t => t.startsWith('video/mp4')), 'video/mp4;codecs=avc1.42E01E');
  assert.equal(pickVideoMime(() => false), '');
});

function pixels(list) {
  const arr = [];
  for (const [rgba, n] of list) for (let i = 0; i < n; i++) arr.push(...rgba);
  return new Uint8ClampedArray(arr);
}

test('A10 — logo : couleurs dominantes sans fond ni transparence, contraste du texte ≥ 4,5', () => {
  const data = pixels([[[255, 255, 255, 255], 500], [[0, 0, 0, 0], 300], [[200, 30, 40, 255], 120], [[20, 40, 90, 255], 80], [[205, 32, 38, 255], 30]]);
  const colors = extractDominantColors(data);
  assert.equal(colors.length, 2);
  assert.ok(/^#C/.test(colors[0]), colors.join(','));
  const pal = buildBrandPalette(colors);
  assert.ok(contrastRatio(pal.ink, pal.bg) >= 4.5);
  assert.ok(contrastRatio(pal.accent, pal.bg) >= 3);
  assert.equal(pal.accent, colors[0]);
  const theme = brandToThemePalette(pal);
  assert.equal(theme.bg, pal.bg);
  assert.equal(theme.isExec, false);
  assert.equal(buildBrandPalette([]), null);
  assert.deepEqual(extractDominantColors(pixels([[[255, 255, 255, 255], 50]])), []);
});

test('Contraste : une couleur trop claire est assombrie jusqu’au seuil', () => {
  const fixed = ensureContrast('#FFE680', '#FAF8F4', 4.5);
  assert.ok(contrastRatio(fixed, '#FAF8F4') >= 4.5);
  const onDark = ensureContrast('#333333', '#0B0B0A', 4.5);
  assert.ok(contrastRatio(onDark, '#0B0B0A') >= 4.5);
});
