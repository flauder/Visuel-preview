/* Corrections de l'audit externe (29/12/2026) : chaque test échoue sur e28e716 et passe après correction. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { readXlsx, inflateRawNative, XLSX_LIMITS } from '../app/engine/xlsx.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = name => new Uint8Array(fs.readFileSync(path.join(ROOT, 'tests/fixtures', name)));
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function memStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
if (!globalThis.localStorage) globalThis.localStorage = memStorage();

/* ---------- 2. Bombe ZIP ---------- */
test('Point 2 — bombe ZIP : la décompression native s’arrête dès le plafond, sans tout lire en mémoire', async () => {
  // 200 Mo de zéros compressés (~200 Ko), taille déclarée fausse (100 octets)
  const zipBytes = fixture('bombe-zip.xlsx');
  const deflated = zlib.deflateRawSync(Buffer.alloc(8 * 1024 * 1024));
  // Plafond de 1 Mo : rejet, alors que l'ancienne version renvoyait les 8 Mo complets
  await assert.rejects(() => inflateRawNative(deflated, { maxBytes: 1024 * 1024 }), /trop volumineuse/);
  // Classeur piégé : rejet propre et rapide avec le décodeur natif par défaut
  const t0 = Date.now();
  await assert.rejects(() => readXlsx(zipBytes), /trop volumineuse/);
  assert.ok(Date.now() - t0 < 5000, 'arrêt rapide');
  assert.equal(XLSX_LIMITS.maxEntryBytes, 40 * 1024 * 1024);
});

test('Point 2 — le plafond réel est transmis au décodeur injecté (taille déclarée non fiable)', async () => {
  const seen = [];
  const inflateRaw = (b, opts = {}) => {
    seen.push(opts.maxBytes);
    return zlib.inflateRawSync(b, opts.maxBytes ? { maxOutputLength: opts.maxBytes + 1 } : {});
  };
  await assert.rejects(() => readXlsx(fixture('bombe-zip.xlsx'), { inflateRaw }), /trop volumineuse|maxOutputLength|Cannot create a Buffer|buffer/i);
  assert.ok(seen.length > 0 && seen.every(v => Number.isFinite(v) && v <= XLSX_LIMITS.maxEntryBytes), 'maxBytes transmis');
  // Un classeur sain reste lisible
  const ok = await readXlsx(fixture('ventes-2026.xlsx'), { inflateRaw });
  assert.ok(ok.sheets.length >= 1);
});

test('Point 2 — en-tête local hors du fichier : erreur claire, jamais de RangeError brute', async () => {
  const bytes = fixture('bombe-zip-tronque.xlsx');
  await assert.rejects(() => readXlsx(bytes, { inflateRaw: b => zlib.inflateRawSync(b) }), err => {
    assert.notEqual(err.name, 'RangeError');
    assert.match(err.message, /corrompu/);
    return true;
  });
});

/* ---------- 3. Modèles IA et erreurs typées ---------- */
import { geminiJson, generatePostWithGemini, generateImageWithGemini, setGeminiKey, TEXT_MODELS, IMAGE_MODELS } from '../app/gemini.js';
import { generateImageWithOpenAI, setOpenAIKey, OPENAI_IMAGE_MODELS } from '../app/openai.js';

const httpRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const geminiOk = obj => httpRes(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });

test('Point 3 — geminiJson remonte une erreur typée (401/403, 429, 400 avec le vrai code, réseau) au lieu de null', async () => {
  setGeminiKey('AIzaSyTEST');
  try {
    const cases = [
      [httpRes(403, { error: { message: 'Permission denied' } }), 'auth', /403/],
      [httpRes(401, { error: { message: 'unauthenticated' } }), 'auth', /401/],
      [httpRes(429, { error: { message: 'Resource has been exhausted (e.g. check quota).' } }), 'quota', /429/],
      [httpRes(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }), 'auth', /400/],
      [httpRes(400, { error: { message: 'Invalid JSON payload received.' } }), 'bad_request', /400/]
    ];
    for (const [res, kind, re] of cases) {
      const err = await geminiJson('x', { fetchImpl: async () => res }).then(() => null, e => e);
      assert.ok(err, `erreur attendue (${kind})`);
      assert.equal(err.kind, kind);
      assert.match(err.message, re);
      assert.doesNotMatch(err.message, /404/);
    }
    const net = await generatePostWithGemini([{ title: 'a' }], { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }).then(() => null, e => e);
    assert.equal(net?.kind, 'network');
    // Sans clé : null (aucune requête)
    setGeminiKey('');
    assert.equal(await geminiJson('x', { fetchImpl: async () => { throw new Error('ne doit pas être appelé'); } }), null);
  } finally {
    setGeminiKey('');
  }
});

test('Point 3 — texte : repli sur le modèle suivant si 404, avec les modèles documentés', async () => {
  setGeminiKey('AIzaSyTEST');
  const urls = [];
  try {
    const out = await geminiJson('x', {
      fetchImpl: async url => { urls.push(url); return urls.length === 1 ? httpRes(404, { error: { message: 'models/x is not found' } }) : geminiOk({ ok: 1 }); }
    });
    assert.deepEqual(out, { ok: 1 });
    assert.ok(urls[0].includes(`/models/${TEXT_MODELS[0]}:generateContent`));
    assert.ok(urls[1].includes(`/models/${TEXT_MODELS[1]}:generateContent`));
  } finally {
    setGeminiKey('');
  }
});

test('Point 3 — image Gemini : clé refusée en 400 = un seul appel et message « clé », jamais « 404 »', async () => {
  setGeminiKey('AIzaSyINVALID');
  const prev = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => { calls.push(url); return httpRes(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }); };
  try {
    const err = await generateImageWithGemini('p', null, '4:5').then(() => null, e => e);
    assert.ok(err);
    assert.equal(calls.length, 1, 'pas de repli inutile sur les autres modèles');
    assert.match(err.message, /Clé API/);
    assert.match(err.message, /400/);
    // Modèle retiré : repli, et le message garde le vrai code (400)
    calls.length = 0;
    globalThis.fetch = async url => { calls.push(url); return httpRes(400, { error: { message: 'Model is not supported for generateContent' } }); };
    const err2 = await generateImageWithGemini('p', null, '4:5').then(() => null, e => e);
    assert.equal(calls.length, IMAGE_MODELS.length);
    assert.match(err2.message, /400/);
    assert.doesNotMatch(err2.message, /404/);
  } finally {
    globalThis.fetch = prev;
    setGeminiKey('');
  }
});

test('Point 3 — OpenAI : modèles documentés dans l’ordre, erreurs typées', async () => {
  setOpenAIKey('sk-test');
  try {
    const models = [];
    const b64 = Buffer.from('x').toString('base64');
    const img = await generateImageWithOpenAI('p', '1:1', null, async (_u, o) => {
      const m = JSON.parse(o.body).model; models.push(m);
      return m === OPENAI_IMAGE_MODELS[0] ? httpRes(404, { error: { message: 'model not found' } }) : httpRes(200, { data: [{ b64_json: b64 }] });
    });
    assert.equal(img, `data:image/png;base64,${b64}`);
    assert.deepEqual(models, ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst']);
    const e429 = await generateImageWithOpenAI('p', '1:1', null, async () => httpRes(429, { error: { message: 'Rate limit' } })).then(() => null, e => e);
    assert.equal(e429.kind, 'quota');
    assert.equal(e429.status, 429);
  } finally {
    setOpenAIKey('');
  }
});

/* ---------- 9. Plaquette A4 : police de titre de la paire, quel que soit l'univers ---------- */
import { renderBrochurePage } from '../app/brochure.js';

async function brochureFonts(meta) {
  const fonts = [];
  class Ctx { constructor() { this._f = '10px sans-serif'; } get font() { return this._f; } set font(v) { this._f = v; fonts.push(v); } }
  const ctx = new Proxy(new Ctx(), {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 10 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return typeof k === 'string' ? () => {} : undefined;
    },
    set(t, k, v) { t[k] = v; return true; }
  });
  const slides = [{ kind: 'cover', title: 'Un titre clé', caption: 'c' }, { kind: 'metrics', title: 'Chiffres', leftCol: '45 min | avant', rightCol: '15 min | après' }, { kind: 'closing', title: 'À vous.' }];
  for (const page of [0, 1]) await renderBrochurePage({ width: 0, height: 0, getContext: () => ctx }, slides, meta, page);
  return fonts;
}

test('Point 9 — plaquette en univers Minimaliste : titres dans la police de titre de la paire choisie', async () => {
  for (const [id, family] of [['garamond', 'Cormorant Garamond'], ['magazine', 'Playfair Display']]) {
    const fonts = await brochureFonts({ themeId: 'pure', universeId: 'minimaliste', fontPair: { id } });
    const big = fonts.filter(f => /\b(1[0-9]{2}|[5-9][0-9])px\b/.test(f));
    assert.ok(big.length, 'titres dessinés');
    assert.ok(big.every(f => f.includes(family)), `${id} : ${big.join(' | ')}`);
  }
});

/* ---------- 1, 11, 14, 15, 16 : contrôles du contrôleur principal ---------- */
test('Point 1 — app/main.js : VALID_KINDS importé, un seul import de ./gemini.js', () => {
  const src = read('app/main.js');
  const imports = src.match(/^import[\s\S]*?from\s+'[^']+';$/gm) || [];
  const normalizeImport = imports.find(l => l.includes("'./engine/normalize.js'")) || '';
  assert.match(normalizeImport, /\bVALID_KINDS\b/);
  assert.equal(imports.filter(l => l.includes("'./gemini.js'")).length, 1);
});

test('Point 11 — stopAllVoice arrête aussi la dictée de retouche et remet aria-pressed à false', () => {
  const src = read('app/main.js');
  const body = src.slice(src.indexOf('function stopAllVoice('), src.indexOf('\n}\n', src.indexOf('function stopAllVoice(')));
  assert.match(body, /editDictation\.stop\(\)/);
  assert.match(body, /btn-mic-edit[\s\S]*aria-pressed', 'false'/);
});

test('Point 14 — commandes vocales generate_images et export_pdf branchées', () => {
  const src = read('app/main.js');
  assert.match(src, /cmd === 'generate_images'[\s\S]{0,300}generateAllMissingImages\(\)/);
  assert.match(src, /cmd === 'export_pdf'[\s\S]{0,300}\$\('btn-export-pdf'\)\?\.click\(\)/);
});

test('Point 15 — plus de setInterval(syncBusyUI) ; plan génératif mémoïsé', () => {
  const src = read('app/main.js');
  assert.doesNotMatch(src, /setInterval\(\s*syncBusyUI/);
  assert.doesNotMatch(src, /genPlan:\s*planGenerativeVisuals\(/);
  assert.match(src, /genPlan:\s*genPlanFor\(/);
});

test('Point 16 — libellés : clés (en-têtes exacts) et bouton vidéo selon le format réel', async () => {
  const html = read('index.html');
  const keyDlg = html.slice(html.indexOf('<dialog id="key-dialog"'), html.indexOf('</dialog>', html.indexOf('<dialog id="key-dialog"')));
  assert.match(keyDlg, /x-goog-api-key<\/code> pour Gemini/);
  assert.match(keyDlg, /Authorization<\/code> pour OpenAI et Pexels/);
  const { videoFormatLabel } = await import('../app/animation.js');
  const prev = globalThis.MediaRecorder;
  try {
    globalThis.MediaRecorder = { isTypeSupported: t => t.startsWith('video/webm') };
    assert.equal(videoFormatLabel(), 'WebM');
    globalThis.MediaRecorder = { isTypeSupported: t => t.startsWith('video/mp4') };
    assert.equal(videoFormatLabel(), 'MP4');
  } finally {
    globalThis.MediaRecorder = prev;
  }
});

/* ---------- 4. Validation d'un projet .json ---------- */
import { normalizeSlide, normalizeProject } from '../app/engine/normalize.js';

test('Point 4 — normalizeSlide borne les sous-objets d’un .json importé', () => {
  const concepts = Array.from({ length: 20000 }, (_, i) => ({ id: `C${i}`, approach: 'x', family: 'photo', hierarchy: ['a', 'b'], evil: { deep: 1 } }));
  const s = normalizeSlide({
    kind: 'photo', title: 't', concepts,
    conceptChosen: { index: 99, chosenBy: 'user' },
    layout: { focal: { fx: 7, fy: -3 }, chosenBy: 'user', junk: [1, 2, 3] },
    imageMeta: { source: { x: 1 }, creator: 42, license: 'CC0', sourceUrl: 'javascript:alert(1)', score: 'abc', verified: 'yes', chosenBy: 'user' }
  });
  assert.equal(s.concepts.length, 3);
  assert.equal(s.concepts[0].evil, undefined);
  assert.deepEqual(s.concepts[0].hierarchy, ['a', 'b']);
  assert.deepEqual(s.conceptChosen, { index: 0, chosenBy: 'user' });
  assert.deepEqual(s.layout, { focal: { fx: 1, fy: 0 }, chosenBy: 'user' });
  assert.equal(s.imageMeta.source, undefined);
  assert.equal(s.imageMeta.creator, undefined);
  assert.equal(s.imageMeta.license, 'CC0');
  assert.equal(s.imageMeta.sourceUrl, '');
  assert.equal(s.imageMeta.score, undefined);
  assert.equal(s.imageMeta.verified, undefined);
  assert.equal(s.imageMeta.chosenBy, 'user');
});

test('Point 4 — normalizeProject : champs de projet restaurés ou remis à leur valeur par défaut', () => {
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  const pal = { bg: '#FFFFFF', ink: '#111111', accent: '#C2410C', surface: '#FFFFFF', pastels: ['#FFFFFF', '#F6F4EF', '#F2F0EA', '#EEF0F3'], isExec: false, evil: 'x' };
  const p = normalizeProject({ universeId: 'marque', customPalette: pal, brandLogo: logo, brandPalette: pal, objective: 'vendre', tone: 'direct', pageCount: 7, directionIndex: 2 });
  assert.equal(p.universeId, 'marque');
  assert.equal(p.brandLogo, logo);
  assert.equal(p.brandPalette.accent, '#C2410C');
  assert.equal(p.brandPalette.evil, undefined);
  assert.equal(p.objective, 'vendre');
  assert.equal(p.tone, 'direct');
  assert.equal(p.pageCount, 7);
  assert.equal(p.directionIndex, 2);
  // Fichier ancien ou incomplet : valeurs par défaut (jamais celles du projet précédent)
  assert.deepEqual(normalizeProject({}), { universeId: 'executif', customPalette: null, brandLogo: '', brandPalette: null, objective: 'expliquer', tone: 'sobre', pageCount: 'auto', directionIndex: 0 });
  // Valeurs piégées
  const bad = normalizeProject({ universeId: 'x', brandLogo: 'javascript:alert(1)', customPalette: { bg: 'red; x', ink: '#000', accent: '#fff' }, pageCount: 999, directionIndex: 7, activeDirection: 1 });
  assert.equal(bad.universeId, 'executif');
  assert.equal(bad.brandLogo, '');
  assert.equal(bad.customPalette, null);
  assert.equal(bad.pageCount, 'auto');
  assert.equal(normalizeProject({ activeDirection: 1 }).directionIndex, 1);
  // « Ma marque » sans palette : univers par défaut
  assert.equal(normalizeProject({ universeId: 'marque' }).universeId, 'executif');
});

test('Point 4 — grille Openverse : miniatures filtrées par ^https://', () => {
  const src = read('app/main.js');
  assert.match(src, /\/\^https:\\\/\\\/\/i\.test\(it\.thumb\)/);
});

/* ---------- 12. Images géantes ---------- */
import { readImageSize, checkImageLimits, checkDataUrlLimits, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from '../app/engine/imgheader.js';

function pngHeader(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return new Uint8Array(b);
}
function jpegHeader(w, h) {
  // SOI, APP0 (16 octets), SOF0
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof]);
}
function webpVp8x(w, h) {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(22, 4); b.write('WEBP', 8, 'ascii'); b.write('VP8X', 12, 'ascii'); b.writeUInt32LE(10, 16);
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return new Uint8Array(b);
}

test('Point 12 — dimensions lues dans l’en-tête PNG / JPEG / WebP, refus au-delà de 12000 × 12000', () => {
  assert.deepEqual(readImageSize(pngHeader(25000, 25000)), { width: 25000, height: 25000, format: 'png' });
  assert.deepEqual(readImageSize(jpegHeader(4032, 3024)), { width: 4032, height: 3024, format: 'jpeg' });
  assert.deepEqual(readImageSize(webpVp8x(13000, 800)), { width: 13000, height: 800, format: 'webp' });
  assert.equal(MAX_IMAGE_SIDE, 12000);
  assert.equal(MAX_IMAGE_BYTES, 25 * 1024 * 1024);
  assert.match(checkImageLimits(pngHeader(25000, 25000), 1_000_000), /trop grande \(25000 × 25000/);
  assert.match(checkImageLimits(webpVp8x(13000, 800), 5000), /trop grande/);
  assert.equal(checkImageLimits(jpegHeader(4032, 3024), 3_000_000), null);
  assert.match(checkImageLimits(null, 30 * 1024 * 1024), /trop lourde/);
  const dataUrl = `data:image/png;base64,${Buffer.from(pngHeader(20000, 100)).toString('base64')}`;
  assert.match(checkDataUrlLimits(dataUrl), /trop grande/);
});

test('Point 12 — import Brief : image géante refusée avant décodage ; « Tout retirer » et plafond de fichiers', async () => {
  const { processFile, MAX_IMPORTS } = await import('../app/imports.js');
  const bytes = pngHeader(25000, 25000);
  const file = { name: 'geante.png', type: 'image/png', size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(0) };
  const prev = globalThis.createImageBitmap;
  let decoded = false;
  globalThis.createImageBitmap = async () => { decoded = true; throw new Error('ne doit pas être décodée'); };
  try {
    const rec = await processFile(file);
    assert.equal(rec.status, 'error');
    assert.match(rec.error, /trop grande/);
    assert.equal(decoded, false);
    const heavy = await processFile({ name: 'lourde.jpg', type: 'image/jpeg', size: 30 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(8) });
    assert.match(heavy.error, /trop lourde/);
  } finally {
    globalThis.createImageBitmap = prev;
  }
  assert.ok(MAX_IMPORTS > 0 && MAX_IMPORTS <= 100);
  assert.match(read('index.html'), /id="btn-src-clear"[^>]*>Tout retirer</);
  assert.match(read('app/main.js'), /f\.size > MAX_IMAGE_BYTES/);
});

/* ---------- 6. Trois directions synchronisées ---------- */
import { applyToAllDirections, syncTextAcross } from '../app/engine/dirsync.js';

function threeDirs() {
  const mk = (id, img) => ({ id, slides: ['A', 'B', 'C', 'D'].map((t, i) => ({ kind: id === 'typo' ? 'typo' : 'photo', title: t, caption: '', image: img ? `data:image/png;base64,${id}${i}` : '', directionId: id })) });
  return [mk('metaphor', true), mk('real', true), mk('typo', false)];
}
const clone = (s, d) => ({ ...s, image: '', imageMeta: undefined, directionId: d?.id });

test('Point 6 — suppression, ajout, déplacement appliqués aux trois directions, images des slides inchangées conservées', () => {
  const dirs = threeDirs();
  const active = dirs[0].slides;
  const realC = dirs[1].slides[2];
  applyToAllDirections(dirs, 0, active, { type: 'delete', index: 1 }, clone);
  assert.deepEqual(dirs.map(d => d.slides.map(s => s.title).join('')), ['ACD', 'ACD', 'ACD']);
  assert.equal(dirs[1].slides[1], realC, 'même objet : image propre à la direction Réel conservée');
  assert.equal(dirs[1].slides[1].image, 'data:image/png;base64,real2');
  applyToAllDirections(dirs, 0, active, { type: 'insert', at: 1, slide: { kind: 'photo', title: 'N', caption: '' } }, clone);
  assert.deepEqual(dirs.map(d => d.slides.map(s => s.title).join('')), ['ANCD', 'ANCD', 'ANCD']);
  assert.equal(dirs[2].slides[1].directionId, 'typo');
  assert.notEqual(dirs[1].slides[1], dirs[2].slides[1], 'une copie par direction');
  applyToAllDirections(dirs, 0, active, { type: 'move', from: 3, to: 0 }, clone);
  assert.deepEqual(dirs.map(d => d.slides.map(s => s.title).join('')), ['DANC', 'DANC', 'DANC']);
});

test('Point 6 — titre et conclusion recopiés dans les autres directions (forme et visuel restent locaux)', () => {
  const dirs = threeDirs();
  dirs[0].slides[0].title = 'Nouveau titre';
  dirs[0].slides[0].kind = 'radar';
  syncTextAcross(dirs, 0, 0, { title: 'Nouveau titre' }, { activeLen: 4, previousTitle: 'A' });
  assert.equal(dirs[1].slides[0].title, 'Nouveau titre');
  assert.equal(dirs[2].slides[0].title, 'Nouveau titre');
  assert.equal(dirs[1].slides[0].kind, 'photo', 'la forme reste propre à la direction');
  assert.equal(dirs[1].slides[0].image, 'data:image/png;base64,real0');
  // Directions désalignées (ancien projet) : correspondance par l'ancien titre
  dirs[1].slides.splice(3, 1);
  syncTextAcross(dirs, 0, 2, { caption: 'Conclusion' }, { activeLen: 4, previousTitle: 'C' });
  assert.equal(dirs[1].slides[2].caption, 'Conclusion');
});

test('Points 6, 7, 8 — branchements dans main.js (Storyboard, retouche, photos importées, bascule IA)', () => {
  const src = read('app/main.js');
  const sb = src.slice(src.indexOf("$('sb-list').addEventListener('click'"), src.indexOf("// Studio controls"));
  assert.match(sb, /structuralEditAll\(\{ type: 'delete'/);
  assert.match(sb, /structuralEditAll\(\{ type: 'insert'/);
  const edit = src.slice(src.indexOf('async function applyEditActions'), src.indexOf('async function runEditCommand'));
  for (const t of ["'insert'", "'delete'", "'move'"]) assert.ok(edit.includes(`type: ${t}`), t);
  assert.match(edit, /setTitle[\s\S]{0,120}syncTextToDirections/);
  assert.match(edit, /setCaption[\s\S]{0,120}syncTextToDirections/);
  // Photos importées : Métaphore et Réel, aux deux endroits
  const place = src.slice(src.indexOf('function placeImportedPhotos'), src.indexOf("$('btn-analyze').addEventListener"));
  assert.match(place, /d\.id === 'typo'/);
  assert.equal((src.match(/placeImportedPhotos\(\)/g) || []).length - 1, 2, 'appelée dans Analyser et Affiner');
  assert.doesNotMatch(src, /placePhotos\(state\.slides, \{ format: state\.format \}\);\n\s+(const importNote|state\.active)/);
  // Bascule IA : trois directions et libellé selon le fournisseur
  const t0 = src.indexOf("$('btn-source-toggle')?.addEventListener");
  const tog = src.slice(t0, src.indexOf('\n});\n', t0));
  assert.match(tog, /state\.directions/);
  assert.match(src, /Passer en images IA \(\$\{aiProviderName\(\)\}\)/);
});

/* ---------- 17. Service worker ---------- */
test('Point 17 — sw.js : noyau allégé, OPTIONAL non préchargé, version incrémentée', () => {
  const sw = read('sw.js');
  const core = [...(sw.match(/const CORE=\[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g))].map(m => m[1]);
  const opt = [...(sw.match(/const OPTIONAL=\[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g))].map(m => m[1]);
  for (const legacy of ['studio-guide.html', 'studio-guide.css', 'studio-guide.js', 'studio-guide-bridge.js', 'studio.html', 'studio.css', 'studio.js', 'studio-aurora.css', 'studio-voice.js', 'studio-cinema.js', 'studio-mobile.js', 'studio-mobile.css', 'studio-mobile.webmanifest', 'studio-quality.js', 'studio-companion.js', 'studio-companion.css']) {
    assert.ok(!core.includes(legacy), `${legacy} encore dans CORE`);
    assert.ok(fs.existsSync(path.join(ROOT, legacy)), `${legacy} ne doit pas être supprimé du dépôt`);
  }
  for (const v of ['vendor/antv-infographic.esm.js', 'vendor/gifenc.esm.js']) {
    assert.ok(!core.includes(v), `${v} hors du noyau`);
    assert.ok(opt.includes(v), `${v} dans OPTIONAL`);
  }
  const install = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  assert.doesNotMatch(install, /OPTIONAL/);
  assert.match(sw, /const VERSION='studio-editorial-v7\.(\d+)'/);
  assert.ok(Number(/v7\.(\d+)'/.exec(sw)[1]) >= 12);
  // Tous les modules de l'application chargés par index.html restent dans le noyau
  for (const f of ['app/engine/imgheader.js', 'app/engine/dirsync.js']) assert.ok(core.includes(f), f);
});
