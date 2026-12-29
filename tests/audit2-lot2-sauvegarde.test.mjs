/* Audit externe n° 2 — LOT 2 : sauvegarde et réouverture sans perte. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { fitProjectFile, checkProjectFileSize, MAX_PROJECT_BYTES, byteSize } from '../app/engine/projectfile.js';
import { normalizeDeckPayload, normalizeSlide, normalizeProject, MAX_IMPORTED_SLIDES } from '../app/engine/normalize.js';
import { migrateProject, packDirections } from '../app/engine/dirimages.js';
import { syncTextAcross, contentDiff, contentSnapshot, CONTENT_FIELDS, DIRECTION_FIELDS } from '../app/engine/dirsync.js';
import { buildThreeDirections } from '../app/engine/creative.js';
import { withDataSlides } from '../app/importui.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** Image JPEG synthétique valide (en-tête SOF 1400 × 1400) d'environ `kib` Kio, unique par `seed`. */
function fakeJpeg(kib, seed) {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x05, 0x78, 0x05, 0x78, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  const body = Buffer.alloc(kib * 1024 - head.length, seed % 251);
  body.write(`seed-${seed}`, 0);
  return `data:image/jpeg;base64,${Buffer.concat([head, body]).toString('base64')}`;
}

function bigProject() {
  // 15 pages ; direction active (15 images) + une seconde direction (15 autres images) = 30 images de 400 Kio
  const slides = Array.from({ length: 15 }, (_, i) => normalizeSlide({ kind: 'photo', title: `Page ${i + 1}`, caption: 'Conclusion.', image: fakeJpeg(400, i), directionId: 'metaphore' }));
  const other = Array.from({ length: 15 }, (_, i) => normalizeSlide({ kind: 'photo', title: `Page ${i + 1}`, caption: 'Conclusion.', image: fakeJpeg(400, 100 + i), directionId: 'reel' }));
  const directions = [{ id: 'metaphore', label: 'Métaphore', slides }, { id: 'reel', label: 'Réel', slides: other }, { id: 'typo', label: 'Typographique', slides: slides.map(s => ({ ...s, image: '' })) }];
  return { projectFormat: 2, idea: 'Brief B', theme: 'Projet lourd', slides, activeDirection: 0, directionIndex: 0, directions: packDirections(directions, 0) };
}

test('A07 — 15 pages et 30 images de 400 Kio : enregistré sous le plafond, rouvert puis réexporté à l’identique', async () => {
  const p = bigProject();
  const fit = await fitProjectFile(p);
  assert.equal(fit.ok, true);
  assert.equal(fit.recompressed, 0);
  assert.ok(fit.bytes > 15 * 1024 * 1024, `le scénario du rapport dépasse l’ancien plafond (${fit.bytes} o)`);
  assert.equal(checkProjectFileSize(fit.bytes), null, 'tout fichier enregistré est réimportable');
  // Réouverture : mêmes slides, mêmes images dans chaque direction
  const d = JSON.parse(fit.json);
  const norm = normalizeDeckPayload(d, { maxSlides: MAX_IMPORTED_SLIDES });
  const dirs = d.directions.map((x, i) => ({ ...x, slides: i === 0 ? norm.slides : (x.slides || []).map(normalizeSlide) }));
  const mig = migrateProject({ slides: norm.slides, directions: dirs, activeDirection: 0 });
  const imgs = [...mig.slides, ...mig.directions[1].slides].map(s => s.image).filter(Boolean);
  assert.equal(imgs.length, 30);
  // Réexport : fichier identique
  const again = await fitProjectFile({ ...d, slides: mig.slides, directions: packDirections(mig.directions, 0) });
  assert.equal(again.json, fit.json);
});

test('A07 — projet au-delà du plafond : images recompressées dans une copie, sinon refus avant téléchargement', async () => {
  const p = bigProject();
  const small = 2 * 1024 * 1024;
  const compress = async src => src.slice(0, 40000);
  const fit = await fitProjectFile(p, { compress, maxBytes: small });
  assert.equal(fit.ok, true);
  assert.ok(fit.bytes <= small);
  assert.ok(fit.recompressed >= 30);
  assert.ok(p.slides[0].image.length > 400000, 'l’état en cours n’est jamais modifié');
  const refused = await fitProjectFile(p, { maxBytes: small });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /trop lourd/);
  // Ouverture et enregistrement partagent le même plafond ; fichier compact (sans indentation)
  const main = read('app/main.js');
  assert.ok(!main.includes('15 * 1024 * 1024'), 'ancien plafond de réouverture retiré');
  assert.match(main, /checkProjectFileSize\(f\.size\)/);
  assert.match(main, /fitProjectFile\(project/);
  assert.ok(!/JSON\.stringify\(payload, null, 2\)/.test(read('app/exports.js')));
  assert.ok(MAX_PROJECT_BYTES >= 40 * 1024 * 1024);
  assert.equal(byteSize('é'), 2);
});

test('A08 — limite commune : données importées plafonnées, ajouts manuels et commandes refusés à 50 pages', () => {
  const deck = Array.from({ length: 49 }, (_, i) => normalizeSlide({ kind: 'typo', title: `P${i}` }));
  const out = withDataSlides(deck, [{ kind: 'bar', title: 'D1', chartData: 'A : 1\nB : 2' }, { kind: 'bar', title: 'D2', chartData: 'A : 1\nB : 2' }], normalizeSlide);
  assert.equal(out.length, MAX_IMPORTED_SLIDES);
  const main = read('app/main.js');
  assert.match(main, /const MAX_DECK_SLIDES = MAX_IMPORTED_SLIDES/);
  assert.match(main, /op\?\.type === 'insert' && state\.slides\.length >= MAX_DECK_SLIDES/);
  assert.match(main, /\$\('btn-add-slide'\)\.addEventListener\('click', \(\) => \{\n  if \(state\.slides\.length >= MAX_DECK_SLIDES\)/);
  assert.match(main, /if \(n\(\) >= MAX_DECK_SLIDES\)/, 'commande « ajoute une slide » bornée');
  // Import .json : au-delà, refus explicite (même limite)
  assert.throws(() => normalizeDeckPayload({ slides: Array.from({ length: 51 }, () => ({ title: 'x' })) }), /limite maximale : 50/);
});

test('A09 — le brief et le diagnostic sont enregistrés et restaurés ; brief absent → vidé', () => {
  const main = read('app/main.js');
  const build = main.slice(main.indexOf('function buildProjectFile()'), main.indexOf("$('btn-save-json')"));
  assert.match(build, /idea: state\.idea \|\| ''/);
  assert.match(build, /diagnostic: state\.diagnostic/);
  const load = main.slice(main.indexOf("$('file-json').addEventListener"), main.indexOf('// Coach controls'));
  assert.match(load, /state\.idea = typeof d\.idea === 'string' \? d\.idea\.slice\(0, 200000\) : '';/);
  assert.ok(load.indexOf('state.idea =') < load.indexOf('syncControlsFromState()'), 'champ du brief mis à jour à l’ouverture');
});

test('A10 — IndexedDB indisponible : références d’images conservées, jamais remplacées par des chaînes vides', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const prevIdb = globalThis.indexedDB;
  delete globalThis.indexedDB; // base indisponible
  try {
    const { loadProjectState, saveProjectState } = await import('../app/storage.js');
    const saved = {
      slides: [{ kind: 'photo', title: 'A', image: '__idb__:img_abc_123' }, { kind: 'typo', title: 'B', image: '' }],
      directions: [{ id: 'm', slides: null }, { id: 'r', slides: [{ kind: 'photo', title: 'A', image: '__idb__:img_def_456' }] }],
      activeDirection: 0
    };
    store.set('studio.pwa.v5.state', JSON.stringify(saved));
    const st = await loadProjectState();
    assert.equal(st.restoreIncomplete, 2);
    assert.equal(st.slides[0].image, '');
    assert.equal(st.slides[0].pendingImageRef, 'img_abc_123');
    // La référence survit à la normalisation (restauration) mais pas à une copie pour une autre direction
    assert.equal(normalizeSlide(st.slides[0]).pendingImageRef, 'img_abc_123');
    assert.equal(normalizeSlide({ ...st.slides[0], image: 'data:image/png;base64,AAAA' }).pendingImageRef, undefined);
    // L'utilisateur modifie un titre : la sauvegarde réécrit les références intactes
    st.slides[0].title = 'A modifié';
    const res = await saveProjectState(st);
    assert.equal(res.ok, true);
    assert.equal(res.pendingImages, 2);
    const back = JSON.parse(store.get('studio.pwa.v5.state'));
    assert.equal(back.slides[0].image, '__idb__:img_abc_123');
    assert.equal(back.slides[0].title, 'A modifié');
    assert.equal(back.directions[1].slides[0].image, '__idb__:img_def_456');
    assert.equal(back.slides[0].pendingImageRef, undefined);
    // Sauvegardes destructrices suspendues : aucun élagage de la base tant que des images sont en attente
    assert.match(read('app/storage.js'), /if \(db && !pendingKeys\.size\)/);
  } finally {
    if (prevIdb !== undefined) globalThis.indexedDB = prevIdb;
    delete globalThis.localStorage;
  }
});

test('A11 — données de contenu synchronisées entre les 3 directions ; forme et visuels propres à chacune', () => {
  const base = [
    { kind: 'cover', title: 'Titre', caption: 'Sous-titre' },
    { kind: 'bar', title: 'Ventes par région', caption: 'Nord en tête.', chartData: 'A : 10\nB : 20' },
    { kind: 'closing', title: 'Merci' }
  ];
  const dirs = buildThreeDirections(base, { theme: 'Ventes' }).map(d => ({ ...d, slides: d.slides.map(s => normalizeSlide(s)) }));
  assert.equal(dirs.length, 3);
  const idx = dirs[0].slides.findIndex(s => /Ventes par région/.test(s.title));
  assert.ok(idx >= 0);
  dirs[1].slides[idx].image = 'data:image/jpeg;base64,REEL';
  const kindsBefore = dirs.map(d => d.slides[idx].kind);
  // Correction dans « Métaphore » : 10 → 90, titre modifié
  const s = dirs[0].slides[idx];
  const before = contentSnapshot(s);
  s.chartData = 'A : 90\nB : 20';
  s.title = 'Ventes par région, nouveau titre';
  s.pillars = ['Un', 'Deux'];
  const patch = contentDiff(before, s);
  assert.deepEqual(Object.keys(patch).sort(), ['chartData', 'pillars', 'title']);
  syncTextAcross(dirs, 0, idx, patch, { activeLen: dirs[0].slides.length, previousTitle: before.title });
  for (const d of dirs) {
    assert.equal(d.slides[idx].chartData, 'A : 90\nB : 20', `${d.id} : valeur A = 90`);
    assert.equal(d.slides[idx].title, 'Ventes par région, nouveau titre');
  }
  assert.notEqual(dirs[1].slides[idx].pillars, dirs[0].slides[idx].pillars, 'copies indépendantes');
  assert.deepEqual(dirs.map(d => d.slides[idx].kind), kindsBefore, 'forme propre à chaque direction');
  assert.equal(dirs[1].slides[idx].image, 'data:image/jpeg;base64,REEL', 'visuel propre à chaque direction');
  // Listes explicites et disjointes
  for (const f of ['chartData', 'chartUnit', 'pillars', 'quote', 'leftCol', 'rightCol', 'cycleSteps']) assert.ok(CONTENT_FIELDS.includes(f), f);
  for (const f of ['kind', 'image', 'imageMeta', 'layout']) assert.ok(DIRECTION_FIELDS.includes(f), f);
  assert.ok(!CONTENT_FIELDS.some(f => DIRECTION_FIELDS.includes(f)));
  // Un champ de direction artistique n'est jamais recopié, même s'il figure dans un patch
  syncTextAcross(dirs, 0, idx, { kind: 'donut', image: '' }, { activeLen: dirs[0].slides.length });
  assert.equal(dirs[1].slides[idx].image, 'data:image/jpeg;base64,REEL');
  // L'éditeur utilise la synchronisation du contenu pour chaque champ modifié
  assert.match(read('app/main.js'), /const patch = contentDiff\(before, s\);\n    if \(Object\.keys\(patch\)\.length\) syncTextToDirections\(state\.active, patch, prevTitle\);/);
});

test('B11 — images d’un .json (slides, directions, logo) : contrôle d’en-tête des dimensions avant décodage', () => {
  // PNG 13 000 × 100 : en-tête IHDR seul (fortement compressible)
  const png = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(png, 0);
  png.writeUInt32BE(13000, 16); png.writeUInt32BE(100, 20);
  const giant = `data:image/png;base64,${png.toString('base64')}`;
  assert.equal(normalizeSlide({ kind: 'photo', title: 'x', image: giant }).image, '');
  png.writeUInt32BE(1200, 16);
  const ok = `data:image/png;base64,${png.toString('base64')}`;
  assert.equal(normalizeSlide({ kind: 'photo', title: 'x', image: ok }).image, ok);
  png.writeUInt32BE(13000, 16);
  assert.equal(normalizeProject({ brandLogo: `data:image/png;base64,${png.toString('base64')}` }).brandLogo, '');
  // Directions : restaurées par normalizeSlide (même contrôle)
  assert.match(read('app/main.js'), /d\.slides\.slice\(0, MAX_IMPORTED_SLIDES\)\.map\(normalizeSlide\)/);
});
