import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzePitch } from '../app/coach.js';
import {
  getGeminiKey,
  setGeminiKey,
  frToEnVisualQuery,
  generateLocalStoryboard,
  searchOpenversePhotos,
  urlToSafeDataUrl
} from '../app/gemini.js';
import { detectVoiceCommand } from '../app/voice.js';
import {
  renderSlideToCanvas,
  getDefaultChartData,
  clearImgCache,
  THEMES,
  SLIDE_KINDS
} from '../app/renderer.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockLocalStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: k => { store.delete(k); },
    clear: () => { store.clear(); },
    _store: store
  };
}

function createMockCanvas() {
  const texts = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: txt => ({ width: String(txt || '').length * 10 }),
    fillText: (txt, x, y, maxW) => { texts.push({ txt: String(txt), x, y, maxW }); }
  };
  return {
    width: 1080,
    height: 1350,
    getContext: () => ctx,
    _texts: texts
  };
}

/* ==================== 1. app/coach.js ==================== */

test('coach.js: aucune regex lookbehind (compatibilité Safari < 16.4)', () => {
  const src = readText('app/coach.js');
  assert.equal(/\(\?<[=!]/.test(src), false, 'coach.js ne doit pas contenir de lookbehind (?<= ou (?<!');
});

test('coach.js: détection des tics de langage français (y compris consécutifs et accentués)', () => {
  const sample = 'Euh bonjour, du coup en fait voilà le bilan, genre un truc ou un machin, ben bah donc euh merci.';
  const res = analyzePitch(sample, 30);
  // Tics attendus : Euh, du coup, en fait, voilà, genre, truc, machin, ben, bah, donc euh => 10
  assert.equal(res.fillers, 10, `Attendu 10 tics, obtenu ${res.fillers}`);
});

test('coach.js: ne déclenche pas de faux positifs sur des mots contenant un tic', () => {
  const sample = 'Nous avons bénéficié de résultats neutres et généraux sans aucun blocage.';
  const res = analyzePitch(sample, 10);
  assert.equal(res.fillers, 0);
});

test('coach.js: ponctuation isolée («, », !, ?, —) exclue du compte de mots', () => {
  const res = analyzePitch('« Bonjour ! » — Comment allez-vous ? ...', 10);
  // Mots réels : Bonjour, Comment, allez-vous => 3
  assert.equal(res.words, 3);
});

test('coach.js: calcul WPM, score et cas vide', () => {
  const empty = analyzePitch('   ', 15);
  assert.equal(empty.words, 0);
  assert.equal(empty.wpm, 0);
  assert.equal(empty.score, 0);

  // 70 mots en 30 secondes => 140 mots/min (rythme idéal), 0 tic => score 100
  const seventyWords = Array.from({ length: 70 }, (_, i) => `mot${i}`).join(' ');
  const ideal = analyzePitch(seventyWords, 30);
  assert.equal(ideal.words, 70);
  assert.equal(ideal.wpm, 140);
  assert.equal(ideal.fillers, 0);
  assert.equal(ideal.score, 100);

  // Débit trop rapide + durée > 60s + 3 tics => pénalités cumulées, score borné >= 40
  const fastWithFillers = `${seventyWords} euh du coup voilà`;
  const penalized = analyzePitch(fastWithFillers, 10);
  assert.ok(penalized.wpm > 175);
  assert.equal(penalized.fillers, 3);
  assert.ok(penalized.score < 100 && penalized.score >= 40);
});

/* ==================== 2. app/gemini.js ==================== */

test('gemini.js: aucune regex lookbehind (compatibilité Safari < 16.4)', () => {
  const src = readText('app/gemini.js');
  assert.equal(/\(\?<[=!]/.test(src), false, 'gemini.js ne doit pas contenir de lookbehind');
});

test('gemini.js: setGeminiKey("") purge KEY_STORAGE et toutes les LEGACY_KEYS', () => {
  const prev = globalThis.localStorage;
  const mock = createMockLocalStorage({
    'studio.geminiKey': 'AIza-main',
    'studio.da.geminiKey': 'AIza-old-1',
    'studio.v4.geminiKey': 'AIza-old-2',
    'studio-executif-gemini-key': 'AIza-old-3',
    'other.key': 'keep-me'
  });
  globalThis.localStorage = mock;
  try {
    assert.equal(getGeminiKey(), 'AIza-main');
    setGeminiKey('');
    assert.equal(mock.getItem('studio.geminiKey'), null);
    assert.equal(mock.getItem('studio.da.geminiKey'), null);
    assert.equal(mock.getItem('studio.v4.geminiKey'), null);
    assert.equal(mock.getItem('studio-executif-gemini-key'), null);
    assert.equal(getGeminiKey(), '');
    assert.equal(mock.getItem('other.key'), 'keep-me');
  } finally {
    globalThis.localStorage = prev;
  }
});

test('gemini.js: frToEnVisualQuery reconnaît les mots accentués français', () => {
  assert.match(frToEnVisualQuery('équipe'), /team meeting/i);
  assert.match(frToEnVisualQuery('réunion'), /team meeting/i);
  assert.match(frToEnVisualQuery('étape'), /pathway modern/i);
  assert.match(frToEnVisualQuery('décideurs'), /business executive/i);
  assert.match(frToEnVisualQuery('clientes'), /business meeting/i);
});

test('gemini.js: generateLocalStoryboard fonctionne pour 1, 6 et 12 pages', () => {
  const idea = 'Déployer un agent IA en PME\nGain de temps\nContrôle humain\nQualité mesurée\nROI rapide';

  const one = generateLocalStoryboard({ idea, audience: 'Dirigeants', pageCount: 1, imageStyle: 'photoreal' });
  assert.equal(one.mode, 'local');
  assert.equal(one.slides.length, 1);
  assert.equal(one.slides[0].kind, 'infographic');
  assert.equal(one.slides[0].columns.length, 4);

  const six = generateLocalStoryboard({ idea, audience: 'Dirigeants', pageCount: 6, imageStyle: '3d' });
  assert.equal(six.slides.length, 6);
  assert.equal(six.slides[0].kind, 'cover');
  assert.equal(six.slides.at(-1).kind, 'closing');

  // Comportement volontairement changé (29/12/2026) : plus de pages « Point clé n°X » de remplissage.
  // Avec 4 idées, 12 pages demandées donnent couverture + sommaire + 4 idées + essentiel + clôture.
  const twelve = generateLocalStoryboard({ idea, audience: 'Équipe interne', pageCount: 12, imageStyle: 'mixed' });
  assert.equal(twelve.slides.length, 8);
  assert.ok(!JSON.stringify(twelve.slides).includes('Point clé n°'));
  assert.equal(twelve.slides[0].kind, 'cover');
  assert.equal(twelve.slides.at(-1).kind, 'closing');
});

test('gemini.js: urlToSafeDataUrl ne renvoie jamais une URL http(s) brute en cas d’échec', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Network error'); };
  try {
    const res = await urlToSafeDataUrl('https://upload.wikimedia.org/test.jpg', 'https://api.openverse.org/thumb.jpg');
    assert.equal(res, null);
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    assert.equal(await urlToSafeDataUrl(dataUrl), dataUrl);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('gemini.js: timeout AbortController rejette une Error avec message lisible (pas string "timeout")', async () => {
  const prevFetch = globalThis.fetch;
  const prevSetTimeout = globalThis.setTimeout;
  // Simuler un timeout immédiat dans createLinkedAbort
  globalThis.setTimeout = (fn, _ms) => prevSetTimeout(fn, 5);
  globalThis.fetch = (_url, opts) => new Promise((_resolve, reject) => {
    opts.signal.addEventListener('abort', () => reject(opts.signal.reason), { once: true });
  });
  try {
    await assert.rejects(
      () => searchOpenversePhotos('office'),
      err => {
        assert.ok(err instanceof Error, `L’erreur de timeout doit être une Error, reçu: ${typeof err} (${JSON.stringify(err)})`);
        assert.match(err.message, /Délai dépassé/i);
        return true;
      }
    );
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.setTimeout = prevSetTimeout;
  }
});

/* ==================== 3. app/voice.js ==================== */

test('voice.js: detectVoiceCommand détecte suivante, précédente, images, pdf et ignore le reste', () => {
  assert.equal(detectVoiceCommand('Slide suivante'), 'next');
  assert.equal(detectVoiceCommand('page suivante s il vous plait'), 'next');
  assert.equal(detectVoiceCommand('slide précédente'), 'prev');
  assert.equal(detectVoiceCommand('Page precedente'), 'prev');
  assert.equal(detectVoiceCommand('Génère les images'), 'generate_images');
  assert.equal(detectVoiceCommand('exporter en PDF'), 'export_pdf');
  assert.equal(detectVoiceCommand('Bonjour à tous voici le résumé'), null);
});

/* ==================== 4. app/renderer.js ==================== */

test('renderer.js: getDefaultChartData couvre radar, bar, line, donut et fallback', () => {
  for (const k of ['radar', 'bar', 'line', 'donut', 'unknown']) {
    const d = getDefaultChartData(k);
    assert.equal(typeof d, 'string');
    assert.ok(d.split('\n').length >= 4);
  }
});

test('renderer.js: parseChartData (via renderSlideToCanvas) gère valeurs normales, milliers 1 500 / 1.500, négatifs et chaîne vide sans récursion infinie', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  try {
    // 1. Valeurs normales + séparateurs de milliers (espace, point, et devise "1.500 €")
    const cv1 = createMockCanvas();
    await renderSlideToCanvas(
      cv1,
      { kind: 'bar', title: 'Test barres', chartData: 'Alpha : 1 500\nBeta : 2.500\nBudget : 1.500 €\nGamma : 42,5' },
      0, 1, { format: '4:5', themeId: 'ivory' }
    );
    const rendered1 = cv1._texts.map(t => t.txt);
    assert.ok(rendered1.includes('1500'), `Attendu 1500 dans ${JSON.stringify(rendered1)}`);
    assert.ok(rendered1.includes('2500'), `Attendu 2500 dans ${JSON.stringify(rendered1)}`);
    assert.ok(rendered1.filter(t => t === '1500').length >= 2, `Attendu deux valeurs 1500 (1 500 et 1.500 €) dans ${JSON.stringify(rendered1)}`);
    assert.ok(rendered1.includes('42.5'), `Attendu 42.5 dans ${JSON.stringify(rendered1)}`);

    // 2. Valeurs négatives CONSERVÉES (audit 2, A01). Ce test encodait auparavant « bornées à 0 » :
    //    comportement volontairement changé, un chiffre négatif ne doit jamais devenir 0.
    const cv2 = createMockCanvas();
    await renderSlideToCanvas(
      cv2,
      { kind: 'bar', title: 'Négatifs', chartData: 'Perte : -50\nGain : 100' },
      0, 1, { format: '4:5', themeId: 'ivory' }
    );
    const rendered2 = cv2._texts.map(t => t.txt);
    assert.ok(rendered2.includes('\u221250'), `Attendu −50 pour valeur négative dans ${JSON.stringify(rendered2)}`);
    assert.ok(!rendered2.includes('0'));
    assert.ok(rendered2.includes('100'));

    // 3. Chaîne vide ou invalide -> plus d'exemple substitué en silence (audit 2, A02) :
    //    cadre « Données à compléter », aucun chiffre d'exemple dessiné, sans récursion infinie.
    const cv3 = createMockCanvas();
    await renderSlideToCanvas(
      cv3,
      { kind: 'radar', title: 'Vide', chartData: '' },
      0, 1, { format: '4:5', themeId: 'ivory' }
    );
    const rendered3 = cv3._texts.map(t => t.txt);
    assert.ok(rendered3.includes('Données à compléter'));
    assert.ok(!rendered3.includes('Vitesse'));

    const cv4 = createMockCanvas();
    await renderSlideToCanvas(
      cv4,
      { kind: 'donut', title: 'Invalide', chartData: 'ligne sans valeur' },
      0, 1, { format: '16:9', themeId: 'night' }
    );
    const rendered4 = cv4._texts.map(t => t.txt);
    assert.ok(rendered4.includes('Données à compléter'));
    assert.ok(!rendered4.includes('Gain direct'));
  } finally {
    globalThis.document = prevDoc;
  }
});

test('renderer.js: expose clearImgCache et implémente un cache LRU borné', () => {
  assert.equal(typeof clearImgCache, 'function');
  clearImgCache();
  const src = readText('app/renderer.js');
  assert.match(src, /const\s+IMG_CACHE_MAX\s*=\s*\d+/);
  assert.match(src, /imgCache\.size\s*>=\s*IMG_CACHE_MAX/);
  assert.match(src, /imgCache\.keys\(\)\.next\(\)\.value/);
  assert.ok(Object.keys(THEMES).length >= 10);
  assert.ok(SLIDE_KINDS.length >= 15);
});

/* ==================== 5. Non-régression storage.js, voice.js & main.js ==================== */

test('storage.js: gère tx.onabort et sérialise les écritures IndexedDB via une file', () => {
  const src = readText('app/storage.js');
  assert.match(src, /tx\.onabort\s*=/, 'STORAGE_tx doit écouter tx.onabort');
  assert.match(src, /STORAGE_writeQueue/, 'storage.js doit posséder une file de sérialisation d’écriture');
  assert.match(src, /STORAGE_enqueueWrite\(/, 'clearStoredImages et saveProjectState doivent utiliser STORAGE_enqueueWrite');
});

test('voice.js: expose resetSegment() et utilise resultOffset pour isoler les slides en dictée continue', () => {
  const src = readText('app/voice.js');
  assert.match(src, /function\s+resetSegment\s*\(\)/);
  assert.match(src, /resultOffset\s*=\s*lastResultCount/);
  assert.match(src, /for\s*\(\s*let\s+i\s*=\s*resultOffset\s*;/);
  assert.match(src, /return\s*\{[^}]*resetSegment[^}]*\}/);
  const mainSrc = readText('app/main.js');
  assert.match(mainSrc, /coachDictation\?\.resetSegment\(\)/);
});

test('main.js: import JSON valide columns et rejette les URLs https:// brutes dans safeImg', () => {
  const mainSrc = readText('app/main.js');
  const normSrc = readText('app/engine/normalize.js');
  assert.match(mainSrc, /normalizeDeckPayload\(/);
  assert.match(normSrc, /SAFE_DATA_IMG_RE\s*=\s*\/\^data:image\\\/\(png\|jpeg\|jpg\|webp\|gif\);base64,\/i/);
  assert.equal(/rawImg\.startsWith\(['"]https:\/\/['"]\)/.test(normSrc), false, 'safeImg ne doit plus accepter https:// brut');
  assert.match(normSrc, /function normalizeColumns\(/);
});

/* ==================== 6. index.html, sw.js & CSP ==================== */

test('index.html & app/*.js: aucun attribut style="" inline, aucun <script> inline, aucun résidu Xavier Flauder / edit-kind', () => {
  const html = readText('index.html');
  assert.equal(/\bstyle\s*=/i.test(html), false, 'index.html ne doit contenir aucun attribut style="" inline');

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /\bsrc\s*=/i, 'Chaque <script> doit charger un fichier externe via src=');
    assert.equal(body.trim(), '', 'Aucun code JS inline dans <script>');
  }

  const appFiles = fs.readdirSync(path.join(ROOT, 'app')).filter(f => f.endsWith('.js'));
  for (const f of appFiles) {
    const src = readText(path.join('app', f));
    assert.equal(/\bstyle\s*=/i.test(src), false, `app/${f} ne doit pas générer d’attribut style="" inline`);
    assert.equal(/Xavier Flauder/i.test(src), false, `Résidu "Xavier Flauder" dans app/${f}`);
    assert.equal(/edit-kind/i.test(src), false, `Résidu "edit-kind" dans app/${f}`);
  }
  assert.equal(/Xavier Flauder/i.test(html), false, 'Résidu "Xavier Flauder" dans index.html');
  assert.equal(/edit-kind/i.test(html), false, 'Résidu "edit-kind" dans index.html');
});

test('index.html: CSP complète (upload.wikimedia.org, font-src, worker-src, form-action)', () => {
  const html = readText('index.html');
  const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMatch, 'Balise meta Content-Security-Policy introuvable');
  const csp = cspMatch[1];
  const connectSrc = csp.match(/connect-src\s+([^;]+)/i)?.[1] || '';
  assert.match(connectSrc, /https:\/\/upload\.wikimedia\.org/);
  assert.match(csp, /font-src\s+'self'/i);
  assert.match(csp, /worker-src\s+'self'/i);
  assert.match(csp, /form-action\s+'self'/i);
  assert.match(csp, /script-src\s+'self'/i);
  assert.match(csp, /style-src\s+'self'/i);
});

test('sw.js: tous les fichiers CORE et OPTIONAL existent sur disque et zéro doublon', () => {
  const sw = readText('sw.js');
  const coreBlock = sw.match(/const\s+CORE\s*=\s*\[([\s\S]*?)\];/)?.[1];
  const optBlock = sw.match(/const\s+OPTIONAL\s*=\s*\[([\s\S]*?)\];/)?.[1];
  assert.ok(coreBlock, 'CORE introuvable dans sw.js');
  assert.ok(optBlock, 'OPTIONAL introuvable dans sw.js');

  const extract = b => [...b.matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
  const core = extract(coreBlock);
  const opt = extract(optBlock);
  assert.ok(core.includes('./app/storage.js'), 'app/storage.js doit être dans CORE');

  for (const rel of [...core, ...opt]) {
    const abs = path.join(ROOT, rel);
    assert.equal(fs.existsSync(abs), true, `Asset manquant dans sw.js : ${rel}`);
  }
  assert.equal(new Set(core).size, core.length, 'Doublon détecté dans CORE');
  assert.equal(new Set(opt).size, opt.length, 'Doublon détecté dans OPTIONAL');
  const overlap = core.filter(x => opt.includes(x));
  assert.deepEqual(overlap, [], `Doublons entre CORE et OPTIONAL : ${overlap.join(', ')}`);
});

test('main.js & index.html: tous les IDs référencés par $(\'...\') existent dans index.html', () => {
  const html = readText('index.html');
  const main = readText('app/main.js');
  const idsInHtml = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const usedIds = new Set([...main.matchAll(/\$\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]));
  assert.ok(usedIds.size > 30, 'Doit détecter les IDs utilisés par main.js');
  const missing = [...usedIds].filter(id => !idsInHtml.has(id));
  assert.deepEqual(missing, [], `IDs référencés par main.js mais absents de index.html : ${missing.join(', ')}`);
});
