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

test('E2E Brief 8 pages: consignes séparées, 8 slides du plan, noms composés (robot aspirateur -> vacuum), aucune photo de rover, aucun doublon, aucun texte de remplissage', async () => {
  const { generateLocalStoryboard } = await import('../app/gemini.js');
  const { renderSlideToCanvas } = await import('../app/renderer.js');

  const brief = [
    'Crée un carrousel LinkedIn de 8 pages sur comment fonctionne un agent IA',
    'Public : Dirigeants',
    'Direction artistique : Exécutif sobre',
    'Format : 4:5',
    'Ton : sobre',
    'Page 1 — Un chatbot répond. Un agent agit.',
    'La différence décisive pour votre équipe.',
    'Page 2 — Comme un robot aspirateur, il choisit le chemin.',
    'Vous fixez l’objectif et les limites.',
    'Page 3 — Ce qui se passe sous le capot',
    '- Le modèle : il décide quoi faire',
    '- L’objectif : la mission confiée',
    '- Le contexte : vos données utiles',
    '- Les outils : vos logiciels',
    'Page 4 — Étape 1 : clarifier, puis tester et déployer',
    '- Étape 1 : cadrer le besoin',
    '- Étape 2 : brancher vos outils',
    '- Étape 3 : valider les résultats',
    'Page 5 — Qu’est-ce que ça vous rapporte ?',
    '30 minutes gagnées chaque matin sur vos e-mails.',
    'Avant : 45 min | Sans agent',
    'Après : 15 min | Avec agent',
    'Page 6 — Ce qu’il ne faut pas confier sans validation',
    'Les décisions juridiques et financières restent humaines.',
    'Page 7 — « La clarté d’exécution fait la différence. »',
    'Page 8 — À vous de jouer.',
    'Quelle tâche confieriez-vous en premier ?'
  ].join('\n');

  const deck = generateLocalStoryboard({ idea: brief, audience: 'Grand public', pageCount: 'auto', imageStyle: 'photoreal' });

  // 1. Exactement 8 slides, consignes extraites et jamais transformées en slides
  assert.equal(deck.slides.length, 8, `Attendu 8 slides, reçu ${deck.slides.length}`);
  assert.equal(deck.parsedParams.audience, 'Dirigeants');
  assert.equal(deck.parsedParams.universeId, 'executif');
  assert.equal(deck.parsedParams.format, '4:5');
  assert.equal(deck.parsedParams.tone, 'sobre');
  for (const s of deck.slides) {
    assert.doesNotMatch(s.title, /^(Public|Direction artistique|Format|Ton|Crée un carrousel)/i, `Consigne devenue slide: ${s.title}`);
    assert.equal(s.concepts.length, 3, `3 propositions attendues sur "${s.title}"`);
  }
  assert.match(deck.slides[0].title, /Un chatbot répond/i);
  assert.match(deck.slides[1].title, /robot aspirateur/i);
  assert.match(deck.slides[7].title, /À vous de jouer/i);

  // 2. Nom composé « robot aspirateur » -> « robot vacuum cleaner » + aucune photo de rover ne passe
  const slide2 = deck.slides[1];
  assert.match(slide2.analysis.visualQuery, /vacuum/i, `Requête visuelle attendue avec "vacuum", reçu: "${slide2.analysis.visualQuery}"`);
  const rover = { url: 'https://x.test/rover.jpg', title: 'NASA Mars Curiosity robot rover on red planet', tags: ['robot', 'mars', 'rover'], width: 1920, height: 1080 };
  const vac = { url: 'https://x.test/vac.jpg', title: 'Autonomous robot vacuum cleaner on wooden floor', tags: ['robot', 'vacuum', 'cleaner'], width: 1600, height: 1066 };
  assert.equal(scoreCandidate(rover, { visualQuery: slide2.analysis.visualQuery }, slide2.analysis, null), 0, 'Un rover martien ne doit jamais passer pour robot aspirateur');
  assert.ok(scoreCandidate(vac, { visualQuery: slide2.analysis.visualQuery }, slide2.analysis, null) >= RELEVANCE_THRESHOLD);

  // 3. Une même photo n'est jamais utilisée deux fois dans un deck
  const usedUrls = new Set();
  const mockFetch = async () => [vac];
  const r1 = await selectBestImage({ visualQuery: 'robot vacuum cleaner' }, slide2.analysis, null, { fetchCandidates: mockFetch, downloadSafe: async u => `data:image/jpeg;base64,${u}`, usedUrls });
  const r2 = await selectBestImage({ visualQuery: 'robot vacuum cleaner' }, slide2.analysis, null, { fetchCandidates: mockFetch, downloadSafe: async u => `data:image/jpeg;base64,${u}`, usedUrls });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, false, 'La même URL photo ne doit jamais être réutilisée deux fois dans un deck');

  // 4. Aucun schéma générique cycle sur la page 4 qui ne contient pas Planifier/Agir/Vérifier/Corriger
  assert.notEqual(deck.slides[3].kind, 'cycle', 'Pas de cycle générique sans étapes Planifier/Agir/Vérifier/Corriger');

  // 5. Aucun texte de remplissage dans un rendu sans photo
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const drawnTexts = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
    scale() {}, save() {}, restore() {}, fillRect() {}, strokeRect() {}, rect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, clip() {}, drawImage() {}, setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 12 }),
    fillText(t) { drawnTexts.push(String(t || '')); },
    fill() {}, stroke() {}
  };
  try {
    for (let i = 0; i < deck.slides.length; i++) {
      await renderSlideToCanvas({ width: 0, height: 0, getContext: () => ctx }, deck.slides[i], i, deck.slides.length, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });
    }
    for (const t of drawnTexts) {
      assert.doesNotMatch(t, /Photographie immersive pleine page|Image \(6–7 col\.\)|Visuel \/ Chiffre clé|Photo libre, Radar/i, `Texte de remplissage interdit: "${t}"`);
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Slide 7/8 (Point 1): exclut les photos d’enfants sauf audience Collégiens ou texte parlant d’enfants', () => {
  const childCar = { url: 'https://x.test/kid.jpg', title: 'Young child holding car steering wheel', tags: ['kid', 'steering', 'wheel'], width: 1400, height: 900 };
  const adultCar = { url: 'https://x.test/adult.jpg', title: 'Hands holding leather steering wheel on highway', tags: ['hands', 'steering', 'wheel'], width: 1400, height: 900 };
  const concept = { visualQuery: 'hand steering wheel', scene: 'Calm hands holding steering wheel' };

  assert.equal(scoreCandidate(childCar, concept, { audience: 'Dirigeants', keyMessage: 'Les limites de l’autonomie' }), 0, 'Photo d’enfant exclue pour Dirigeants');
  assert.ok(scoreCandidate(adultCar, concept, { audience: 'Dirigeants', keyMessage: 'Les limites de l’autonomie' }) >= RELEVANCE_THRESHOLD);
  assert.ok(scoreCandidate(childCar, concept, { audience: 'Collégiens', keyMessage: 'Comprendre la conduite' }) >= RELEVANCE_THRESHOLD, 'Autorisé pour audience Collégiens');
  assert.ok(scoreCandidate(childCar, concept, { audience: 'Grand public', keyMessage: 'Sécurité des enfants en voiture' }) >= RELEVANCE_THRESHOLD, 'Autorisé si le texte parle d’enfants');
});

test('Slide 7/8 (Point 2): exclut les photos avec marque identifiable (lexicon.json) et rejette sur hasBrand / hasChild / contradictsText avec Gemini', async () => {
  const concept = { visualQuery: 'hand steering wheel', scene: 'Hands on steering wheel' };
  const bmw = { url: 'https://x.test/bmw.jpg', title: 'Driver hands on BMW steering wheel logo', tags: ['bmw', 'steering', 'wheel'], width: 1600, height: 1000 };
  const mercedes = { url: 'https://x.test/mb.jpg', title: 'Mercedes interior steering wheel', tags: ['mercedes', 'steering', 'wheel'], width: 1600, height: 1000 };
  const clean = { url: 'https://x.test/clean.jpg', title: 'Calm driver hands on leather steering wheel', tags: ['hands', 'steering', 'wheel'], width: 1600, height: 1000 };

  assert.equal(scoreCandidate(bmw, concept, { audience: 'Dirigeants', keyMessage: 'Les limites' }), 0, 'Marque BMW exclue');
  assert.equal(scoreCandidate(mercedes, concept, { audience: 'Dirigeants', keyMessage: 'Les limites' }), 0, 'Marque Mercedes exclue');
  assert.ok(scoreCandidate(clean, concept, { audience: 'Dirigeants', keyMessage: 'Les limites' }) >= RELEVANCE_THRESHOLD);

  // Rejet Gemini si hasBrand, hasChild ou contradictsText vaut true même avec score >= 7
  const rejectedRes = await selectBestImage(concept, { audience: 'Dirigeants', keyMessage: 'Les limites' }, null, {
    fetchCandidates: async () => [clean],
    downloadSafe: async u => `data:image/jpeg;base64,${u}`,
    verifyWithGemini: async () => ({ score: 8, hasBrand: false, hasChild: false, contradictsText: true, reason: 'Contredit le message' })
  });
  assert.equal(rejectedRes.ok, false, 'Image contredisant le texte doit être rejetée par la vérification Gemini');
  assert.equal(rejectedRes.fallbackConceptC, true);
});



