/* Audit externe n° 2 — LOT 3 : générations et exports concurrents, budgets mémoire, confidentialité. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { imageVerdict } from '../app/engine/imagegen.js';
import { pdfImageFits, pdfPagesLabel, PDF_IMAGE_LIMITS } from '../app/imports.js';
import { detectDelimiter } from '../app/engine/tabular.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('app/main.js');
const fnBody = (src, start, end) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start) + start.length));

test('A12 — image rejetée (score 2/10, contradiction, aucun prompt corrigé) : jamais acceptée ni « vérifiée »', () => {
  const v = imageVerdict({ score: 2, contradictsText: true, hasBrand: false, hasChild: false });
  assert.equal(v.checked, true);
  assert.equal(v.accepted, false);
  assert.equal(v.verified, false);
  assert.match(v.reasons.join(', '), /contredit le texte/);
  assert.deepEqual(imageVerdict({ score: 9 }).verified, true);
  // Sans contrôle : image utilisable mais NON vérifiée
  assert.deepEqual([imageVerdict(null).accepted, imageVerdict(null).verified], [true, false]);
  const gen = fnBody(main, 'async function runImageGeneration', 'function loadDemo');
  assert.ok(!/verified: !!check/.test(gen), 'plus de « verified: !!check »');
  assert.match(gen, /verified: verdict\.verified/);
  // Après épuisement des essais : visuel génératif, rejet signalé, image jamais enregistrée
  const rej = gen.slice(gen.indexOf('if (!verdict.accepted) {'), gen.indexOf('const compressed = await compressImageDataUrl(imgData);'));
  assert.match(rej, /s\.image = '';/);
  assert.match(rej, /source: 'generative'/);
  assert.match(rej, /rejetée par le vérificateur/);
});

test('B01 / B02 — opérations individuelles : requête par slide, version et identité vérifiées après chaque attente, loading remis à zéro dans finally', () => {
  assert.match(main, /const slideOps = new WeakMap\(\);/);
  for (const [start, end] of [
    ['async function runFreeAiImage', "$('btn-free-ai').addEventListener"],
    ['async function regenerateSlideImage', "$('btn-regen-one').addEventListener"]
  ]) {
    const body = fnBody(main, start, end);
    assert.match(body, /const op = beginSlideOp\(targetSlide, targetIdx\);/, start);
    assert.match(body, /finally \{[\s\S]*await op\.finish\(\);/, `${start} : remise à zéro dans finally`);
    // Après chaque attente de résultat (génération puis compression), contrôle de validité
    const awaits = body.match(/await (generateFreeImagePollinations|generateCustomImage|compressImageDataUrl)\([^;]*;\n\s*if \(!op\.current\(\)\)/g) || [];
    assert.equal(awaits.length, 2, `${start} : contrôle après génération ET après compression`);
    assert.ok(!/if \(deckVersion !== myDeck \|\| state\.slides\[targetIdx\] !== targetSlide\) return false;/.test(body), 'plus de retour anticipé laissant loading = true');
  }
  const grid = fnBody(main, "$('ov-grid').addEventListener('click'", "$('btn-upload-one')");
  assert.equal((grid.match(/if \(!op\.current\(\)\)/g) || []).length, 2, 'banque : contrôle après téléchargement et compression');
  const up = fnBody(main, "$('file-photo').addEventListener('change'", 'r.readAsDataURL(f);');
  assert.equal((up.match(/if \(!op\.current\(\)\)/g) || []).length, 2, 'import : contrôle avant et après compression');
});

test('B03 — analyses concurrentes : identifiant d’analyse, précédente annulée, seule la dernière appliquée', () => {
  assert.match(main, /let analysisSeq = 0;/);
  const run = fnBody(main, 'async function runAnalyze()', "$('btn-refine').addEventListener");
  assert.match(run, /const run = beginAnalysis\(\);/);
  assert.match(run, /signal: run\.signal/);
  assert.ok(run.indexOf("if (!run.current()) return 'superseded';") < run.indexOf('bumpDeckVersion();'), 'résultat tardif ignoré avant toute application');
  const refine = fnBody(main, "$('btn-refine').addEventListener", 'function syncTextToDirections');
  assert.match(refine, /if \(!run\.current\(\)\) return;\n    bumpDeckVersion\(\);/);
  assert.match(read('app/gemini.js'), /\{ timeoutMs: 35000, key, signal \}/);
});

test('B04 / B05 — exports : PNG via canvas temporaire après rendu effectif ; PDF / PPTX / plaquette sur une copie stable', () => {
  const png = fnBody(main, "$('btn-export-png').addEventListener", '/** Contenu du fichier projet');
  assert.ok(!png.includes("exportPng($('slide-canvas')"), 'plus d’export du canvas affiché');
  assert.match(png, /const rendered = await renderSlideToCanvas\(cv, slide, idx, total, snap\.meta\);/);
  assert.ok(png.indexOf('const rendered') < png.indexOf('await exportPng(cv'));
  assert.match(main, /await exportPdf\(snap\.deck, snap\.meta\)/);
  assert.match(main, /await exportPptx\(snap\.deck, snap\.meta\)/);
  assert.match(main, /await exportBrochurePdf\(snap\.deck, snap\.meta\)/);
  assert.match(main, /function exportSnapshot\(slides = state\.slides\) \{\n  const deck = slides\.map\(s => \{\n    const c = \{ \.\.\.s, loading: false \};/);
});

test('B10 — police indisponible : nom de la police signalé, choix poursuivre / réessayer', async () => {
  const prev = { document: globalThis.document, FontFace: globalThis.FontFace };
  const added = [];
  globalThis.document = { fonts: { add: f => added.push(f), ready: Promise.resolve() } };
  globalThis.FontFace = class { constructor(family) { this.family = family; } load() { return Promise.reject(new Error('404')); } };
  const warn = console.warn; console.warn = () => {};
  try {
    const fonts = await import('../app/fonts.js?b10');
    const ok = await fonts.ensureFontsLoaded({ id: 'garamond', weight: 'normal' });
    assert.equal(ok, false);
    const names = fonts.failedFontFamilies({ id: 'garamond', weight: 'normal' });
    assert.ok(names.length >= 1 && names.every(n => typeof n === 'string' && n), JSON.stringify(names));
  } finally {
    console.warn = warn;
    globalThis.document = prev.document; globalThis.FontFace = prev.FontFace;
  }
  assert.match(read('app/renderer.js'), /if \(!fontsOk\) notifyFontFallback\(fontSettings\);/);
  const exp = fnBody(main, 'async function confirmExportFonts', "$('btn-export-pdf').addEventListener");
  assert.match(exp, /Police indisponible : \$\{names\}/);
  assert.match(exp, /poursuivre l’export avec une police de remplacement/);
  assert.match(exp, /réessayer le chargement/);
});

test('B14 — préchargement des autres directions : aucune génération IA payante sans réglage explicite (désactivé par défaut)', () => {
  const gen = fnBody(main, 'async function runImageGeneration', 'function loadDemo');
  assert.match(gen, /const aiAllowedHere = !background \|\| bgAiAllowed\(\);/);
  assert.match(gen, /const useAI = hasAnyAiKey\(\) && getImageSource\(\) === 'ia' && aiAllowedHere;/);
  assert.match(gen, /fallbackStrategy\(\{ hasAiKey: hasAnyAiKey\(\) && aiAllowedHere \}\)/);
  assert.match(main, /function bgAiAllowed\(\) \{ try \{ return localStorage\.getItem\(BG_AI_KEY\) === '1'; \}/);
  assert.match(read('index.html'), /id="bg-ai-allowed"> Autoriser les générations IA en arrière-plan/);
  assert.ok(!/id="bg-ai-allowed" checked/.test(read('index.html')));
});

test('B15 — mention précise sous l’import et option « Analyse locale uniquement »', () => {
  const html = read('index.html');
  assert.ok(!/Traitement local, aucun envoi/.test(html));
  assert.match(html, /Extraction locale des fichiers, aucun envoi/);
  assert.match(html, /si une clé Gemini est enregistrée, le texte du brief \(résumés de fichiers compris\) est envoyé à Gemini/);
  assert.match(html, /id="local-only-analysis"> Analyse locale uniquement/);
  assert.match(main, /res = localAnalysisOnly\(\) \? await generateLocalStoryboard\(daArgs\) : await analyzeWithDA/);
});

test('B07 — « 60 pages analysées sur 100 » et pages non lues signalées', () => {
  assert.equal(pdfPagesLabel(100, 60), '60 pages analysées sur 100');
  assert.equal(pdfPagesLabel(12, 12), '12 pages');
  assert.match(read('app/importui.js'), /pages analysées sur \$\{p\.pages\} : les pages \$\{p\.readPages \+ 1\} à \$\{p\.pages\}/);
});

test('B12 / B13 — budgets mémoire : images PDF contrôlées avant allocation, CSV lu par le début', () => {
  assert.equal(pdfImageFits(2000, 1500, 0), true);
  assert.equal(pdfImageFits(9000, 9000, 0), false, 'image géante refusée avant canvas');
  assert.equal(pdfImageFits(3000, 3000, PDF_IMAGE_LIMITS.maxTotalPixels - 1e6), false, 'budget total du document');
  const src = read('app/imports.js');
  assert.ok(src.indexOf('if (!pdfImageFits(w, h, pixelsUsed))') < src.indexOf('const cv = pdfImageToCanvas(obj);'));
  // Détection du séparateur sur le seul début du fichier ; limites de colonnes appliquées pendant la lecture
  const tab = read('app/engine/tabular.js');
  assert.match(tab, /const head = String\(text \|\| ''\)\.slice\(0, 64 \* 1024\);/);
  assert.match(tab, /if \(row\.length < maxCols\) row\.push/);
  assert.equal(detectDelimiter(`a;b;c\n1;2;3\n${'x'.repeat(200000)}`), ';');
});

test('C01 — miniatures du rail rendues à échelle réduite', () => {
  assert.match(main, /const THUMB_SCALE = 0\.3;/);
  // Temps 1 (fluidité) : un seul chemin de dessin des miniatures (drawThumb), utilisé par le rail complet et par
  // la mise à jour d'une miniature ; il dessine toujours à l'échelle réduite.
  assert.equal((main.match(/\{ \.\.\.meta\(\), scale: THUMB_SCALE \}/g) || []).length, 1);
  assert.match(main, /async function drawThumb\(idx\) \{[\s\S]*?renderSlideToCanvas\(cv, s, idx, state\.slides\.length, \{ \.\.\.meta\(\), scale: THUMB_SCALE \}\)/);
});

/** IndexedDB minimal en mémoire (open, transaction, get, getAllKeys, put, delete), compte les transactions. */
function fakeIndexedDb(data, { failReads = false } = {}) {
  const stats = { tx: 0 };
  const later = fn => setTimeout(fn, 0);
  const db = {
    objectStoreNames: { contains: () => true },
    close() {},
    transaction() {
      stats.tx++;
      const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
      let pending = 0;
      const done = () => later(() => { if (failReads) { tx.error = new Error('lecture refusée'); tx.onerror?.(); } else tx.oncomplete?.(); });
      const req = fn => { pending++; const r = { result: undefined, onsuccess: null }; later(() => { r.result = fn(); r.onsuccess?.(); if (--pending === 0) done(); }); return r; };
      tx.objectStore = () => ({
        get: k => req(() => data.get(k)),
        getAllKeys: () => req(() => [...data.keys()]),
        put: (v, k) => req(() => { data.set(k, v); }),
        delete: k => req(() => { data.delete(k); })
      });
      later(() => { if (pending === 0) done(); });
      return tx;
    }
  };
  return { stats, api: { open: () => { const r = { result: db, onsuccess: null, onerror: null, onupgradeneeded: null }; later(() => r.onsuccess?.()); return r; } } };
}

test('C02 / A10 — restauration : références dédupliquées lues en une transaction ; lecture refusée → références conservées', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const prev = globalThis.indexedDB;
  try {
    const { loadProjectState } = await import('../app/storage.js?c02');
    const refs = Array.from({ length: 15 }, (_, i) => `img_k${i}_10`);
    const saved = () => JSON.stringify({
      slides: refs.map((r, i) => ({ kind: 'photo', title: `P${i}`, image: `__idb__:${r}` })),
      directions: [{ id: 'm', slides: null }, { id: 'r', slides: refs.map((r, i) => ({ kind: 'photo', title: `P${i}`, image: `__idb__:${r}` })) }],
      activeDirection: 0
    });
    const data = new Map(refs.map(r => [r, `data:image/jpeg;base64,${r}`]));
    const ok = fakeIndexedDb(data);
    globalThis.indexedDB = ok.api;
    store.set('studio.pwa.v5.state', saved());
    const st = await loadProjectState();
    assert.equal(ok.stats.tx, 1, '30 références (15 distinctes) : une seule transaction');
    assert.equal(st.slides[3].image, 'data:image/jpeg;base64,img_k3_10');
    assert.equal(st.directions[1].slides[14].image, 'data:image/jpeg;base64,img_k14_10');
    assert.equal(st.restoreIncomplete, undefined);
    // Base ouverte mais lecture refusée : rien n'est perdu, tout reste en attente
    const ko = fakeIndexedDb(data, { failReads: true });
    globalThis.indexedDB = ko.api;
    store.set('studio.pwa.v5.state', saved());
    const st2 = await loadProjectState();
    assert.equal(st2.restoreIncomplete, 30);
    assert.equal(st2.slides[0].pendingImageRef, 'img_k0_10');
  } finally {
    if (prev === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = prev;
    delete globalThis.localStorage;
  }
});
