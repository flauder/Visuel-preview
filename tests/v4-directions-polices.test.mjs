import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FONT_PAIRS, getFontPair, normalizeFontSettings, resolveFonts, mapCanvasFont, availableWeightLevels, filesForSettings, allFontFiles, DEFAULT_FONT_PAIR } from '../app/engine/fontpairs.js';
import { metaphorConceptFor, realConceptFor, imageConceptsForDirection, collectUsedUrls, missingImageIndices, packDirections, unpackDirections, migrateProject } from '../app/engine/dirimages.js';
import { pickGenerativeVisual, planGenerativeVisuals, planEntryFor, keywordFor, familyFor } from '../app/engine/genvisual.js';
import { buildThreeDirections } from '../app/engine/creative.js';
import { analyzeDeck } from '../app/engine/narrative.js';
import { buildThemeSpec } from '../app/infographic.js';
import { saveProjectState, loadProjectState } from '../app/storage.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NON_IMAGE = ['cycle', 'pillars', 'timeline', 'split', 'quote', 'infographic', 'typo', 'closing', 'radar', 'bar', 'line', 'donut'];
const IMG = n => `data:image/jpeg;base64,${Buffer.from('image-' + n).toString('base64')}`;

/* ---------------- Registre des polices ---------------- */

test('polices : 6 à 8 paires, fichiers woff2 présents (latin + latin étendu) et licences OFL', () => {
  assert.ok(FONT_PAIRS.length >= 6 && FONT_PAIRS.length <= 8, `${FONT_PAIRS.length} paires`);
  assert.equal(new Set(FONT_PAIRS.map(p => p.id)).size, FONT_PAIRS.length, 'identifiants uniques');
  assert.equal(getFontPair(DEFAULT_FONT_PAIR).display.family, 'Instrument Serif', 'paire actuelle conservée par défaut');
  for (const f of allFontFiles()) {
    assert.ok(fs.existsSync(path.join(ROOT, 'fonts', f)), `fichier manquant : fonts/${f}`);
  }
  for (const p of FONT_PAIRS) {
    for (const face of [p.display, p.text]) {
      assert.match(face.pkg, /^@fontsource\//);
      assert.ok(fs.existsSync(path.join(ROOT, 'fonts', 'licences', `${face.slug}-OFL.txt`)), `licence manquante : ${face.slug}`);
      assert.match(fs.readFileSync(path.join(ROOT, 'fonts', 'licences', `${face.slug}-OFL.txt`), 'utf8'), /SIL Open Font License/);
      for (const w of Object.values(p.display.levels)) assert.ok(p.display.weights.includes(w), `${p.id} : graisse ${w} sans fichier`);
    }
    const files = filesForSettings({ id: p.id });
    assert.ok(files.some(f => f.file.includes('-latin-ext-')), `${p.id} : sous-ensemble latin étendu`);
  }
});

test('polices : réglages normalisés (paire inconnue, taille 90–115 %, graisse inconnue)', () => {
  assert.deepEqual(normalizeFontSettings(null), { id: 'signature', titleScale: 1, weight: 'normal' });
  assert.deepEqual(normalizeFontSettings({ id: 'inconnue', titleScale: 3, weight: 'gras' }), { id: 'signature', titleScale: 1.15, weight: 'normal' });
  assert.equal(normalizeFontSettings({ id: 'garamond', titleScale: 0.5 }).titleScale, 0.9);
  assert.equal(normalizeFontSettings({ titleScale: 'abc' }).titleScale, 1);
  assert.deepEqual(availableWeightLevels('signature'), ['normal'], 'une seule graisse : pas de choix factice');
  assert.deepEqual(availableWeightLevels('garamond'), ['light', 'normal', 'bold']);
  const r = resolveFonts({ id: 'garamond', weight: 'bold', titleScale: 1.1 });
  assert.equal(r.display, 'Cormorant Garamond');
  assert.equal(r.displayWeight, 700);
  assert.equal(r.titleScale, 1.1);
});

test('polices : mapCanvasFont remplace titres et texte, garde le reste, idempotente', () => {
  const F = resolveFonts({ id: 'magazine' });
  assert.equal(mapCanvasFont('400 72px "Instrument Serif", Georgia, serif', F), '500 72px "Playfair Display", Georgia, "Times New Roman", serif');
  assert.equal(mapCanvasFont('800 22px Inter, sans-serif', F), '800 22px "Source Sans 3", system-ui, sans-serif');
  assert.equal(mapCanvasFont('italic 400 24px "Instrument Serif", Georgia, serif', F).startsWith('italic 500 24px "Playfair Display"'), true);
  assert.equal(mapCanvasFont('700 18px ui-monospace, monospace', F), '700 18px ui-monospace, monospace');
  const once = mapCanvasFont('600 40px Inter, sans-serif', F);
  assert.equal(mapCanvasFont(once, F), once, 'déjà convertie : inchangée');
  const sig = resolveFonts({ id: 'signature' });
  assert.equal(mapCanvasFont('800 22px Inter, sans-serif', sig), '800 22px Inter, sans-serif', 'paire actuelle : rendu identique');
});

test('polices : les schémas AntV reçoivent la paire choisie', () => {
  const T = { isExec: true, bg: '#0b0b0a', accent: '#b9a27a', ink: '#ece8e1', muted: '#b9b5ae' };
  assert.equal(buildThemeSpec(T).labelFont, 'Instrument Serif');
  const t = buildThemeSpec(T, { id: 'garamond', weight: 'bold' });
  assert.equal(t.labelFont, 'Cormorant Garamond');
  assert.equal(t.labelWeight, '700');
  assert.equal(t.textFont, 'Inter');
  assert.equal(buildThemeSpec({ ...T, isExec: false }, { id: 'contraste' }).textFont, 'DM Sans');
});

test('polices : sw.js précache toutes les polices (OPTIONAL) et le service worker a changé de version', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const f of allFontFiles()) assert.ok(sw.includes(`./fonts/${f}`), `sw.js : ${f}`);
  for (const m of ['./app/fonts.js', './app/engine/fontpairs.js', './app/engine/dirimages.js']) assert.ok(sw.includes(`'${m}'`), `sw.js : ${m}`);
  assert.doesNotMatch(sw, /studio-editorial-v7\.7'/);
});

/* ---------------- Images par direction ---------------- */

const DECK = [
  { kind: 'cover', title: 'Et si votre robot aspirateur vous aidait à comprendre les agents IA ?' },
  { kind: 'photo', title: 'Un assistant classique répond à vos questions.', caption: 'Vous gardez la main sur chaque étape.' },
  { kind: 'photo', title: 'Un agent, lui, agit.', caption: 'Il reçoit une mission, observe son environnement et adapte ses actions.' },
  { kind: 'cycle', title: 'Il fonctionne en boucle', caption: 'observer, planifier, agir, vérifier.' },
  { kind: 'photo', title: 'Exemple', caption: 'Un boulanger souhaite anticiper ses ventes du samedi.' },
  { kind: 'photo', title: 'Les limites', caption: 'Une mauvaise donnée peut entraîner une mauvaise décision.' },
  { kind: 'closing', title: 'Quelle tâche aimeriez-vous déléguer ?' }
];

function threeDirections() {
  const ctx = { theme: DECK[0].title, audience: 'Dirigeants', objective: 'expliquer', tone: 'sobre' };
  return buildThreeDirections(analyzeDeck(DECK.map(s => ({ ...s })), ctx), ctx);
}

test('directions : requêtes de banque propres à chaque direction (symbole / scène concrète), sans doublon', () => {
  const dirs = threeDirections();
  const meta = imageConceptsForDirection(dirs[0].slides, 'metaphor', NON_IMAGE);
  const real = imageConceptsForDirection(dirs[1].slides, 'real', NON_IMAGE);
  const mq = meta.filter(Boolean).map(c => c.visualQuery);
  const rq = real.filter(Boolean).map(c => c.visualQuery);
  assert.ok(mq.length >= 4 && rq.length >= 4);
  assert.equal(new Set(mq).size, mq.length, 'Métaphore : un symbole différent par slide');
  assert.equal(new Set(rq).size, rq.length, 'Réel : une scène différente par slide');
  assert.equal(mq.filter(q => rq.includes(q)).length, 0, 'aucune requête commune entre Métaphore et Réel');
  assert.equal(imageConceptsForDirection(dirs[2].slides, 'typo', NON_IMAGE).filter(Boolean).length, 0, 'Typographique : aucune photo');
  // le thème du deck (robot aspirateur) ne ramène pas toutes les slides au même symbole
  assert.ok(mq.filter(q => /robot vacuum/.test(q)).length <= 1, 'le symbole du thème n’apparaît qu’une fois');
});

test('directions : métaphore symbolique jamais concrète, scène réelle jamais vague', () => {
  const used = new Set();
  const a = metaphorConceptFor({ title: 'Exemple', caption: 'Un boulanger souhaite anticiper ses ventes du samedi.' }, used);
  assert.notEqual(a.metaphorId, 'boulangerie', 'le métier reste à la direction Réel');
  const b = realConceptFor({ title: 'Un assistant répond.', analysis: { visualQuery: 'human hand' } });
  assert.notEqual(b.visualQuery, 'human hand', 'expression « garder la main » : pas de photo de main');
  const c = realConceptFor({ title: 'Exemple', analysis: { visualQuery: 'artisan baker' } });
  assert.equal(c.visualQuery, 'artisan baker');
});

test('directions : visuels génératifs de familles différentes, plan jamais réutilisé d’une direction à l’autre', () => {
  const dirs = threeDirections();
  const fam = dirs.map(d => planGenerativeVisuals(d.slides)[0].family);
  assert.deepEqual(fam, ['metaphor', 'real', 'typo']);
  const planMeta = planGenerativeVisuals(dirs[0].slides);
  const realSlide = dirs[1].slides[1];
  assert.equal(planEntryFor(planMeta, realSlide, 1).family, 'real', 'même texte, autre direction : visuel recalculé');
  assert.equal(familyFor({}), 'metaphor', 'ancien projet sans direction : famille par défaut');
  assert.equal(keywordFor({ title: 'Il fonctionne en boucle : observer, planifier.' }), 'boucle');
  assert.equal(pickGenerativeVisual({ title: 'Les limites', directionId: 'typo' }, 2).word, 'limites');
});

test('directions : URL utilisées collectées sur toutes les directions ; slides à compléter', () => {
  const slides = [{ kind: 'photo', image: IMG(1), imageMeta: { sourceUrl: 'https://a' } }, { kind: 'photo', image: '' }];
  const dirs = [{ slides }, { slides: [{ kind: 'photo', image: IMG(2), imageMeta: { sourceUrl: 'https://b' } }, { kind: 'photo-round', image: '', imageMeta: { source: 'generative' } }] }];
  assert.deepEqual([...collectUsedUrls(slides, dirs)].sort(), ['https://a', 'https://b']);
  assert.deepEqual(missingImageIndices(dirs[1].slides, NON_IMAGE), [1]);
  assert.deepEqual(missingImageIndices(dirs[1].slides, NON_IMAGE, { skipGenerative: true }), [], 'arrière-plan : visuel génératif déjà retenu');
  assert.deepEqual(missingImageIndices([{ kind: 'photo', image: '', imageMeta: { chosenBy: 'user' } }, { kind: 'cycle' }], NON_IMAGE), []);
});

test('directions : empaquetage de sauvegarde (direction active écrite une seule fois) et retour à l’identique', () => {
  const active = [{ kind: 'photo', image: IMG('a') }];
  const dirs = [{ id: 'metaphor', slides: [{ kind: 'photo', image: IMG('m') }] }, { id: 'real', slides: active }, { id: 'typo', slides: [{ kind: 'typo' }] }];
  const packed = packDirections(dirs, 1);
  assert.equal(packed[1].slides, null);
  assert.equal(packed[0].slides[0].image, IMG('m'));
  const back = unpackDirections(packed, 1, active);
  assert.equal(back[1].slides, active, 'la direction active est exactement `slides`');
  assert.equal(back[0].slides[0].image, IMG('m'));
});

test('migration : ancien projet → images rattachées à la direction active, choix utilisateur conservés', () => {
  const shared = IMG('partagée');
  const saved = {
    activeDirection: 1,
    slides: [{ kind: 'photo-round', title: 'A', image: shared, imageMeta: { source: 'pexels', sourceUrl: 'https://p/1' } }],
    directions: [
      { id: 'metaphor', slides: [{ kind: 'photo', title: 'A', image: shared, imageMeta: { source: 'pexels' } }, { kind: 'photo', title: 'B', image: shared, imageMeta: { chosenBy: 'user' } }] },
      { id: 'real', slides: [{ kind: 'photo-round', title: 'A (ancienne copie)', image: '' }] },
      { id: 'typo', slides: [{ kind: 'typo', title: 'A' }] }
    ]
  };
  const m = migrateProject(saved);
  assert.equal(m.directions[1].slides, m.slides, 'direction active = slides (dernières retouches)');
  assert.equal(m.slides[0].image, shared, 'image de la direction active conservée');
  assert.equal(m.slides[0].directionId, 'real');
  assert.equal(m.directions[0].slides[0].image, '', 'image partagée retirée de l’autre direction');
  assert.equal(m.directions[0].slides[0].imageMeta, undefined);
  assert.equal(m.directions[0].slides[1].image, shared, 'image posée par l’utilisateur : gardée');
  assert.equal(m.directions[0].slides[0].directionId, 'metaphor');
  const noDirs = migrateProject({ slides: [{ kind: 'photo', image: IMG(3) }] });
  assert.deepEqual(noDirs.directions, []);
  assert.equal(noDirs.slides[0].image, IMG(3));
  const badIdx = migrateProject({ slides: [], activeDirection: 9, directions: [{ id: 'metaphor', slides: [] }] });
  assert.equal(badIdx.activeDirection, 0);
});

/* ---------------- Sauvegarde locale : images de toutes les directions ---------------- */

function mockStores() {
  const data = new Map();
  const idb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {};
            const store = {
              getAllKeys: () => ({ result: [...data.keys()] }),
              get: k => ({ result: data.get(k) }),
              put: (v, k) => { data.set(k, v); return {}; },
              delete: k => { data.delete(k); return {}; },
              clear: () => { data.clear(); return {}; }
            };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return { objectStore: () => store, set oncomplete(fn) { tx.oncomplete = fn; }, set onerror(fn) {}, set onabort(fn) {} };
          }
        };
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  const map = new Map();
  const ls = { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
  return { idb, ls, data, map };
}

test('sauvegarde : les images de chaque direction vont dans IndexedDB et reviennent dans leur direction', async () => {
  const prev = { idb: globalThis.indexedDB, ls: globalThis.localStorage };
  const m = mockStores();
  globalThis.indexedDB = m.idb;
  globalThis.localStorage = m.ls;
  try {
    const active = [{ kind: 'photo-round', image: IMG('reel-1') }, { kind: 'cycle', image: '' }];
    const dirs = [
      { id: 'metaphor', slides: [{ kind: 'cover', image: IMG('meta-1') }, { kind: 'cycle', image: '' }] },
      { id: 'real', slides: active },
      { id: 'typo', slides: [{ kind: 'typo', image: '' }, { kind: 'cycle', image: '' }] }
    ];
    const res = await saveProjectState({ slides: active, activeDirection: 1, directions: packDirections(dirs, 1), fontPair: { id: 'garamond', titleScale: 1.1, weight: 'bold' } });
    assert.equal(res.ok, true);
    assert.equal(m.data.size, 2, 'deux images distinctes en IndexedDB');
    const raw = [...m.map.values()][0];
    assert.doesNotMatch(raw, /data:image/, 'aucune image en clair dans localStorage');
    const loaded = await loadProjectState();
    assert.equal(loaded.slides[0].image, IMG('reel-1'));
    assert.equal(loaded.directions[1].slides, null, 'direction active non dupliquée');
    assert.equal(loaded.directions[0].slides[0].image, IMG('meta-1'));
    assert.deepEqual(loaded.fontPair, { id: 'garamond', titleScale: 1.1, weight: 'bold' });
    const restored = migrateProject(loaded);
    assert.equal(restored.directions[1].slides[0].image, IMG('reel-1'));
    assert.equal(restored.directions[0].slides[0].image, IMG('meta-1'));
  } finally {
    globalThis.indexedDB = prev.idb;
    globalThis.localStorage = prev.ls;
  }
});
