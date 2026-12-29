import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeSlide, normalizeDiagnostic, normalizeDeckPayload, safeJsonParse, MAX_IMPORTED_SLIDES } from '../app/engine/normalize.js';
import { saveProjectState, loadProjectState } from '../app/storage.js';
import { renderSlideToCanvas } from '../app/renderer.js';
import { exportPng } from '../app/exports.js';
import { IMAGE_MODELS, TEXT_MODELS } from '../app/gemini.js';
import { OPENAI_IMAGE_MODELS } from '../app/openai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* In-memory IndexedDB mock with injectable abort/error faults for C-01 testing */
function createMockIdb() {
  const data = new Map();
  let failNextWrite = false;
  let writeOps = 0;

  const indexedDBMock = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          close() {},
          transaction(_store, mode) {
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            const store = {
              getAllKeys() {
                const r = { result: [...data.keys()] };
                return r;
              },
              get(k) {
                const r = { result: data.get(k) };
                return r;
              },
              put(v, k) {
                if (failNextWrite) {
                  failNextWrite = false;
                  tx.error = new Error('Simulated IDB abort');
                  queueMicrotask(() => tx.onabort && tx.onabort());
                  return {};
                }
                writeOps++;
                data.set(k, v);
                return {};
              },
              delete(k) {
                data.delete(k);
                return {};
              },
              clear() {
                data.clear();
                return {};
              }
            };
            queueMicrotask(() => {
              if (!tx.error && tx.oncomplete) tx.oncomplete();
            });
            return {
              objectStore: () => store,
              set oncomplete(fn) { tx.oncomplete = fn; },
              set onerror(fn) { tx.onerror = fn; },
              set onabort(fn) { tx.onabort = fn; },
              get error() { return tx.error; }
            };
          }
        };
        req.result = db;
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };

  return {
    indexedDBMock,
    data,
    getWriteOps: () => writeOps,
    resetWriteOps: () => { writeOps = 0; },
    failNextWrite: () => { failNextWrite = true; }
  };
}

function createMockLocalStorage() {
  const map = new Map();
  let failNextSet = false;
  return {
    storage: {
      getItem: k => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => {
        if (failNextSet) { failNextSet = false; throw new Error('QuotaExceededError'); }
        map.set(k, String(v));
      },
      removeItem: k => map.delete(k)
    },
    failNextSet: () => { failNextSet = true; }
  };
}

test('C-01: saveProjectState — abort IDB, échec localStorage, zéro réécriture image sur frappe texte', async () => {
  const prevIdb = globalThis.indexedDB;
  const prevLs = globalThis.localStorage;
  const idb = createMockIdb();
  const ls = createMockLocalStorage();
  globalThis.indexedDB = idb.indexedDBMock;
  globalThis.localStorage = ls.storage;

  try {
    const img1 = 'data:image/png;base64,AAAA1111';
    const img2 = 'data:image/png;base64,BBBB2222';
    const v1 = { theme: 'Projet V1', slides: [{ kind: 'photo', title: 'Slide 1', image: img1 }] };

    // 1. Initial valid save
    const r1 = await saveProjectState(v1);
    assert.equal(r1.ok, true);
    assert.equal(r1.writtenImages, 1);
    assert.equal(idb.getWriteOps(), 1);

    // 2. Title-only edit must write ZERO images to IndexedDB
    idb.resetWriteOps();
    const v1Edit = { theme: 'Projet V1', slides: [{ kind: 'photo', title: 'Slide 1 modifiée', image: img1 }] };
    const rEdit = await saveProjectState(v1Edit);
    assert.equal(rEdit.ok, true);
    assert.equal(rEdit.writtenImages, 0);
    assert.equal(idb.getWriteOps(), 0);

    // 3. Simulated IDB abort leaves previous valid save intact
    idb.failNextWrite();
    const v2 = { theme: 'Projet V2', slides: [{ kind: 'photo', title: 'Slide 2', image: img2 }] };
    const rAbort = await saveProjectState(v2);
    assert.equal(rAbort.ok, false);
    assert.ok(rAbort.error);
    const loadedAfterAbort = await loadProjectState();
    assert.equal(loadedAfterAbort.slides[0].title, 'Slide 1 modifiée');
    assert.equal(loadedAfterAbort.slides[0].image, img1);

    // 4. Simulated localStorage quota failure leaves previous valid save intact (including its image!)
    ls.failNextSet();
    const rLsFail = await saveProjectState(v2);
    assert.equal(rLsFail.ok, false);
    assert.ok(rLsFail.error);
    const loadedAfterLsFail = await loadProjectState();
    assert.equal(loadedAfterLsFail.slides[0].title, 'Slide 1 modifiée');
    assert.equal(loadedAfterLsFail.slides[0].image, img1);
  } finally {
    globalThis.indexedDB = prevIdb;
    globalThis.localStorage = prevLs;
  }
});

test('C-02: normalize.js — 6 cas malformés sans plantage, 50 slides ok, 51 slides refusé', () => {
  // 1. tips reçu en string
  const d1 = normalizeDiagnostic({ summary: 'OK', tips: 'Conseil 1\nConseil 2' });
  assert.deepEqual(d1.tips, ['Conseil 1', 'Conseil 2']);
  // 2. pillars reçu en string
  const s1 = normalizeSlide({ kind: 'pillars', title: 'Test', pillars: 'A | a\nB | b' });
  assert.deepEqual(s1.pillars, ['A | a', 'B | b']);
  // 3. columns[].items reçu en string + entrée null
  const s2 = normalizeSlide({ kind: 'infographic', title: 'Comp', columns: [null, { name: 'Col 1', items: 'Item 1; Item 2' }] });
  assert.equal(s2.columns.length, 1);
  assert.deepEqual(s2.columns[0].items, ['Item 1', 'Item 2']);
  // 4. kind invalide remplacé par photo + loading forcé false
  const s3 = normalizeSlide({ kind: 'inconnu_xyz', loading: true, image: 'https://evil.test/x.png' });
  assert.equal(s3.kind, 'photo');
  assert.equal(s3.loading, false);
  assert.equal(s3.image, '');
  // 5. null/undefined slide ne plante pas
  const s4 = normalizeSlide(null);
  assert.equal(s4.kind, 'photo');
  // 6. JSON malformé lève une erreur claire
  assert.throws(() => safeJsonParse('{bad json', 'Test'), /syntaxe JSON incorrecte/i);

  // 50 slides conservé entièrement
  const slides50 = Array.from({ length: MAX_IMPORTED_SLIDES }, (_, i) => ({ kind: 'photo', title: `S${i + 1}` }));
  const ok50 = normalizeDeckPayload({ slides: slides50 });
  assert.equal(ok50.slides.length, 50);

  // 51 slides refusé avec message explicite (jamais tronqué en silence)
  const slides51 = [...slides50, { kind: 'photo', title: 'S51' }];
  assert.throws(() => normalizeDeckPayload({ slides: slides51 }), /51 slides reçues.*50/);
});

test('C-03: sw.js — contient ./, app/engine/normalize.js, repli navigate ./index.html et cache sur 5xx', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /'\.\/'/);
  assert.match(sw, /'\.\/app\/engine\/normalize\.js'/);
  assert.match(sw, /request\.mode==='navigate'/);
  assert.match(sw, /response\.status>=500/);
});

test('C-04: renderSlideToCanvas — deux rendus concurrents, le premier lent est annulé par le second', async () => {
  let resolveSlow;
  const prevDoc = globalThis.document;
  const prevImg = globalThis.Image;
  const drawnTitles = [];

  globalThis.document = { fonts: { ready: Promise.resolve() } };
  globalThis.Image = class {
    set src(v) {
      if (v.includes('SLOW')) {
        new Promise(r => { resolveSlow = r; }).then(() => { this.onload && this.onload(); });
      } else {
        queueMicrotask(() => this.onload && this.onload());
      }
    }
    get naturalWidth() { return 800; }
    get naturalHeight() { return 600; }
  };

  const mockCtx = {
    scale() {}, save() {}, restore() {}, fillRect() {}, strokeRect() {}, rect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, arc() {}, arcTo() {}, quadraticCurveTo() {}, fill() {}, stroke() {}, clip() {},
    drawImage() {}, measureText: t => ({ width: String(t || '').length * 14 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText(t) { if (t === 'LENT' || t === 'RAPIDE') drawnTitles.push(t); }
  };
  const canvas = { width: 0, height: 0, getContext: () => mockCtx };

  try {
    const pSlow = renderSlideToCanvas(canvas, { kind: 'photo', title: 'LENT', image: 'data:image/png;base64,SLOW' }, 0, 1, { format: '4:5' });
    await Promise.resolve();
    const pFast = renderSlideToCanvas(canvas, { kind: 'photo', title: 'RAPIDE', image: 'data:image/png;base64,FAST' }, 0, 1, { format: '4:5' });
    const rFast = await pFast;
    if (resolveSlow) resolveSlow();
    const rSlow = await pSlow;
    assert.equal(rFast, true);
    assert.equal(rSlow, false);
    assert.deepEqual(drawnTitles, ['RAPIDE']);
  } finally {
    globalThis.document = prevDoc;
    globalThis.Image = prevImg;
  }
});

test('C-08: exportPng rejette sa promesse si toBlob renvoie null', async () => {
  const fakeCanvas = { toBlob: cb => cb(null) };
  await assert.rejects(() => exportPng(fakeCanvas, 0, 'test'), /image vide/i);
});

// Correction du 29/12/2026 : la version du 28/12 refusait « gemini-3.1-flash-lite-image » et
// « gemini-nano-banana-2.1 » comme noms inventés. C'était une erreur : ces modèles figurent dans la
// documentation officielle (ai.google.dev/gemini-api/docs/models, vérifiée le 29/12/2026). Le test
// vérifie désormais la liste documentée et refuse les modèles éteints.
test('Section 18 Q2: modèles Gemini et OpenAI documentés, aucun modèle éteint', () => {
  assert.deepEqual(TEXT_MODELS, ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(IMAGE_MODELS.slice(0, 3), ['gemini-3.1-flash-image', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image']);
  // Seul dernier secours toléré après la liste documentée
  assert.ok(IMAGE_MODELS.slice(3).every(m => m === 'gemini-2.5-flash-image'));
  assert.deepEqual(OPENAI_IMAGE_MODELS, ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2']);
  const SHUT_DOWN = ['gemini-2.0-flash', 'gemini-3.1-flash-image-preview', 'gpt-image-1', 'gpt-image-1.5'];
  for (const m of [...TEXT_MODELS, ...IMAGE_MODELS, ...OPENAI_IMAGE_MODELS]) {
    assert.ok(!SHUT_DOWN.includes(m), `modèle éteint encore utilisé : ${m}`);
  }
  // Aucun nom de modèle codé en dur ailleurs dans le client Gemini
  const src = fs.readFileSync(path.join(ROOT, 'app/gemini.js'), 'utf8');
  for (const m of SHUT_DOWN) assert.ok(!src.includes(`'${m}'`), `${m} présent dans app/gemini.js`);
  assert.ok(!/gemini-2\.5-flash['"]/.test(src), 'gemini-2.5-flash (réservé aux utilisateurs existants) retiré');
});
