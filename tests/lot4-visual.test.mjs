import test from 'node:test';
import assert from 'node:assert/strict';

import { scoreCandidate, rankImageCandidates, selectBestImage, isImageStale, computeAspectRatioForBox, RELEVANCE_THRESHOLD } from '../app/engine/visual.js';
import { hashSlideText } from '../app/engine/semantic.js';

test('EF-16: scoreCandidate récompense la correspondance métadonnées + largeur >=1080 + orientation', () => {
  const concept = { visualQuery: 'robot vacuum rug', scene: 'Sleek robot vacuum navigating around a woven rug on oak floor' };
  const analysis = { subject: 'robot', action: 'choisit', visualQuery: 'robot vacuum rug' };
  const layout = { imageBox: { w: 1200, h: 700 } };

  const good = { title: 'Robot vacuum cleaning rug on floor', tags: ['robot', 'vacuum', 'rug'], description: 'Autonomous robot', width: 1400, height: 900 };
  const bad = { title: 'People wearing masks in university room', tags: ['masks', 'university'], description: 'Classroom', width: 640, height: 900 };

  const sGood = scoreCandidate(good, concept, analysis, layout);
  const sBad = scoreCandidate(bad, concept, analysis, layout);

  assert.ok(sGood >= 0.6, `Attendu bon score >= 0.6, reçu ${sGood}`);
  assert.ok(sBad < RELEVANCE_THRESHOLD, `Attendu mauvais score < ${RELEVANCE_THRESHOLD}, reçu ${sBad}`);

  const ranked = rankImageCandidates([bad, good], concept, analysis, layout);
  assert.equal(ranked[0].title, good.title);
  assert.equal(ranked[0].verified, false);
});

test('EF-16.3: selectBestImage essaie les 3 meilleurs candidats avant d’échouer', async () => {
  const tried = [];
  const concept = { visualQuery: 'artisan baker bread', scene: 'Artisan baker pulling sourdough bread from oven' };
  const cands = [
    { url: 'https://a.test/1.jpg', title: 'Artisan baker bread oven', width: 1200, height: 800, license: 'CC-BY' },
    { url: 'https://a.test/2.jpg', title: 'Artisan baker sourdough bread', width: 1200, height: 800, license: 'CC-BY' },
    { url: 'https://a.test/3.jpg', title: 'Baker bread loaves', width: 1200, height: 800, license: 'CC0' }
  ];
  const res = await selectBestImage(concept, { subject: 'boulanger', visualQuery: 'artisan baker bread' }, { imageBox: { w: 1200, h: 800 } }, {
    fetchCandidates: async () => cands,
    downloadSafe: async url => {
      tried.push(url);
      return tried.length === 3 ? 'data:image/jpeg;base64,OK3' : null;
    }
  });
  assert.equal(tried.length, 3);
  assert.equal(res.ok, true);
  assert.equal(res.dataUrl, 'data:image/jpeg;base64,OK3');
  assert.equal(res.imageMeta.verified, false);
});

test('EF-18.2: sous le seuil 0.3, aucune photo et bascule Concept C avec message explicite', async () => {
  const concept = { visualQuery: 'luxury car architecture', scene: 'Luxury sedan parked near concrete pavilion' };
  const res = await selectBestImage(concept, { subject: 'vehicule' }, null, {
    fetchCandidates: async () => [{ url: 'https://x.test/bee.jpg', title: 'Honey bee on yellow flower', tags: ['bee'], width: 800, height: 600 }],
    downloadSafe: async u => u
  });
  assert.equal(res.ok, false);
  assert.equal(res.fallbackConceptC, true);
  assert.match(res.message, /Aucune photo assez fidèle/i);
});

test('EF-17 & EF-18.1: vérification Gemini passe verified=true et rejette score < 7', async () => {
  const concept = { visualQuery: 'analog stopwatch desk', scene: 'Two analog stopwatches on desk' };
  const res = await selectBestImage(concept, { keyMessage: '30 min gagnées' }, null, {
    fetchCandidates: async () => [
      { url: 'https://a.test/bad.jpg', title: 'Analog stopwatch desk', width: 1200, height: 800 },
      { url: 'https://a.test/good.jpg', title: 'Analog stopwatch desk studio', width: 1200, height: 800 }
    ],
    downloadSafe: async u => `data:image/jpeg;base64,${u.includes('good') ? 'GOOD' : 'BAD'}`,
    verifyWithGemini: async dataUrl => dataUrl.includes('GOOD')
      ? { score: 9, reason: 'Parfait', focal: { fx: 0.5, fy: 0.4 } }
      : { score: 4, reason: 'Hors sujet', correctedPrompt: 'two stopwatches' }
  });
  assert.equal(res.ok, true);
  assert.equal(res.imageMeta.verified, true);
  assert.equal(res.imageMeta.score, 0.9);
  assert.deepEqual(res.focal, { fx: 0.5, fy: 0.4 });
});

test('EF-18.4 & EF-17: isImageStale détecte un changement de texte et computeAspectRatioForBox adapte le ratio', () => {
  const slide = { title: 'Titre initial', caption: 'Cap', image: 'data:image/png;base64,X' };
  slide.imageMeta = { textHash: hashSlideText(slide), chosenBy: 'user' };
  assert.equal(isImageStale(slide), false);
  slide.title = 'Titre modifié par l’utilisateur';
  assert.equal(isImageStale(slide), true);

  assert.equal(computeAspectRatioForBox({ w: 1600, h: 900 }), '16:9');
  assert.equal(computeAspectRatioForBox({ w: 1080, h: 1350 }), '4:5');
  assert.equal(computeAspectRatioForBox({ w: 800, h: 800 }), '1:1');
});

test('demos.html: CSP stricte, IDs DOM présents, exclu du service worker et ancien script supprimé', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const html = readFileSync(new URL('../demos.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../app/demos.js', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

  assert.equal(existsSync(new URL('../scripts/generate-demos.mjs', import.meta.url)), false, 'scripts/generate-demos.mjs doit être supprimé');
  assert.match(html, /Content-Security-Policy/);
  assert.doesNotMatch(html, /\sstyle=/i, 'Aucun attribut style inline dans demos.html');
  assert.doesNotMatch(js, /\sstyle=/i, 'Aucun attribut style inline généré dans app/demos.js');
  const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)];
  assert.equal(inlineScripts.length, 0, 'Aucun script inline dans demos.html');

  const ids = [...new Set([...js.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]))];
  assert.ok(ids.length >= 10);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `ID manquant dans demos.html: ${id}`);
  }

  assert.doesNotMatch(sw, /'\.\/demos\.html'/);
  assert.doesNotMatch(sw, /'\.\/app\/demos\.js'/);
  assert.match(sw, /path\.endsWith\('\/demos\.html'\)\|\|path\.endsWith\('\/app\/demos\.js'\)/);
});

