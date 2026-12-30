/* TEMPS 2 — manipulation directe : zones de texte dessinées (toutes les formes, 4:5 et 16:9, paires de polices,
 * taille des titres), champs éditables sur la slide, historique Annuler / Rétablir, opérations du rail. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderSlideToCanvas, getHitRegions } from '../app/renderer.js';
import {
  parseFieldId, isSingleLine, displayedList, getFieldValue, setFieldValue, fieldLabel, parseCanvasFont,
  buildHitRegions, regionAt, editorGeometry, DEFAULT_LISTS
} from '../app/engine/hitregions.js';
import { captureState, restoreState, createUndoRedo, deckLists, SETTINGS_KEYS } from '../app/engine/history.js';
import { applyToAllDirections, applyStructuralOp, duplicateSlide } from '../app/engine/dirsync.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ---------- Contexte canvas simulé : transformations suivies, mesures proportionnelles au corps ---------- */
function mockCanvas() {
  const calls = [];
  const noop = () => {};
  let m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const stack = [];
  const sizeOf = font => Number((/([\d.]+)px/.exec(String(font)) || [0, 16])[1]);
  const ctx = {
    font: '10px sans-serif', fillStyle: '#000000', strokeStyle: '#000000', textAlign: 'start', textBaseline: 'alphabetic',
    letterSpacing: '0px', lineWidth: 1, lineCap: 'butt', globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none',
    save() { stack.push({ ...m, font: this.font, fillStyle: this.fillStyle, textAlign: this.textAlign, letterSpacing: this.letterSpacing }); },
    restore() { const s = stack.pop(); if (s) { m = { a: s.a, b: s.b, c: s.c, d: s.d, e: s.e, f: s.f }; this.font = s.font; this.fillStyle = s.fillStyle; this.textAlign = s.textAlign; this.letterSpacing = s.letterSpacing; } },
    scale(sx, sy) { m = { ...m, a: m.a * sx, b: m.b * sx, c: m.c * sy, d: m.d * sy }; },
    translate(tx, ty) { m = { ...m, e: m.e + m.a * tx + m.c * ty, f: m.f + m.b * tx + m.d * ty }; },
    rotate: noop, setTransform(a, b, c, d, e, f) { m = { a, b, c, d, e, f }; }, resetTransform() { m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    getTransform() { return { ...m }; },
    reset() { m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; stack.length = 0; },
    fillRect: noop, strokeRect: noop, clearRect: noop, rect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    arc: noop, arcTo: noop, ellipse: noop, quadraticCurveTo: noop, bezierCurveTo: noop, fill: noop, stroke: noop, clip: noop,
    drawImage: noop, setLineDash: noop, strokeText: noop, roundRect: noop, putImageData: noop,
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }), createPattern: () => null,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    measureText(t) {
      const s = sizeOf(this.font);
      return { width: String(t ?? '').length * s * 0.5, fontBoundingBoxAscent: s * 0.9, fontBoundingBoxDescent: s * 0.25, actualBoundingBoxAscent: s * 0.7, actualBoundingBoxDescent: s * 0.1 };
    },
    fillText(t, x, y, maxW) { calls.push({ t: String(t ?? ''), x, y, maxW }); }
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  ctx.canvas = canvas;
  return { canvas, calls };
}

async function regionsOf(slide, meta = {}, idx = 1, total = 7) {
  const prev = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  try {
    const { canvas, calls } = mockCanvas();
    const ok = await renderSlideToCanvas(canvas, slide, idx, total, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', hitRegions: true, ...meta });
    assert.equal(ok, true);
    return { regions: getHitRegions(canvas), calls };
  } finally { globalThis.document = prev; }
}

const SLIDES = {
  cover: { kind: 'cover', title: 'Un agent ne répond pas. Il agit.', caption: 'Sous-titre de couverture', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent' },
  photo: { kind: 'photo', title: 'Gardez la main sur les décisions sensibles.', caption: 'Les dépenses restent validées.', leftCol: '3 | Validations', rightCol: '0 | Surprise' },
  'photo-round': { kind: 'photo-round', title: 'Vous fixez l’objectif, il choisit le chemin.', caption: 'L’agent découpe la mission.', leftCol: '4 | Étapes', rightCol: '1 | Objectif' },
  typo: { kind: 'typo', title: 'Un chatbot répond.\nUn agent agit.', caption: 'Comment fonctionne un agent IA.' },
  pillars: { kind: 'pillars', title: 'Quatre capacités clés.', caption: 'Ce qui change le travail.', pillars: ['Percevoir | Lit le contexte', 'Planifier | Découpe l’objectif', 'Agir | Exécute', 'Apprendre | Mesure'] },
  pillarRows: { kind: 'pillars', title: 'Trois mots.', caption: 'Sans description.', pillars: ['Clarté', 'Preuve', 'Action'] },
  cycle: { kind: 'cycle', title: 'Il fonctionne en boucle.', caption: 'Chaque tour améliore le suivant.', cycleSteps: ['Observer', 'Planifier', 'Agir', 'Vérifier'] },
  timeline: { kind: 'timeline', title: 'Déployer en quatre temps.', caption: 'Une méthode simple.', pillars: ['Cadrer | Une tâche', 'Tester | Un pilote', 'Mesurer | Le temps', 'Étendre | Aux équipes'] },
  metrics: { kind: 'metrics', title: 'Ce que cela rapporte.', caption: 'Trente minutes par jour.', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent' },
  split: { kind: 'split', title: 'Avant et après.', caption: 'Deux manières.', leftCol: 'Manuel | Copier, coller', rightCol: 'Agent | Vous validez' },
  quote: { kind: 'quote', title: 'Le mot de la fin.', quote: 'Un bon agent rend du temps aux équipes.' },
  bar: { kind: 'bar', title: 'Volumes traités.', caption: 'Source : vos données.', chartData: 'Avril : 120\nMai : 140', dataSource: 'user' },
  closing: { kind: 'closing', title: 'À vous de jouer.', caption: 'Quelle tâche aimeriez-vous déléguer ?' },
  infographic: { kind: 'infographic', title: 'Le guide.', caption: 'Comparez selon vos usages.', quote: 'La bonne approche.' }
};
// Champs que chaque forme dessine (dans les deux formats) : ceux-ci doivent être éditables sur la slide
const EXPECT = {
  cover: ['title', 'caption', 'leftCol.0', 'rightCol.0'],
  photo: ['title', 'caption', 'leftCol.0', 'leftCol.1', 'rightCol.0', 'rightCol.1'],
  'photo-round': ['title', 'caption', 'leftCol.0', 'leftCol.1', 'rightCol.0', 'rightCol.1'],
  typo: ['title', 'caption'],
  pillars: ['title', 'caption', 'pillars.0.0', 'pillars.0.1', 'pillars.3.0', 'pillars.3.1'],
  pillarRows: ['title', 'caption', 'pillars.0.0', 'pillars.2.0'],
  cycle: ['title', 'caption', 'cycleSteps.0.0', 'cycleSteps.3.0'],
  timeline: ['title', 'caption', 'pillars.0.0', 'pillars.0.1', 'pillars.3.0'],
  metrics: ['title', 'caption', 'leftCol.0', 'leftCol.1', 'rightCol.0', 'rightCol.1'],
  split: ['title', 'caption', 'leftCol.0', 'leftCol.1', 'rightCol.0', 'rightCol.1'],
  quote: ['title', 'quote'],
  bar: ['title', 'caption'],
  closing: ['title', 'caption'],
  infographic: ['title', 'caption', 'quote']
};

for (const format of ['4:5', '16:9']) {
  test(`Zones de texte dessinées : toutes les formes (${format})`, async () => {
    const W = format === '16:9' ? 1600 : 1080, H = format === '16:9' ? 900 : 1350;
    for (const [name, slide] of Object.entries(SLIDES)) {
      const { regions } = await regionsOf(slide, { format });
      const ids = regions.map(r => r.id);
      for (const id of EXPECT[name]) assert.ok(ids.includes(id), `${name} ${format} : zone ${id} absente (${ids.join(', ')})`);
      for (const r of regions) {
        assert.ok(parseFieldId(r.id), `${name} : identifiant de champ valide (${r.id})`);
        assert.ok(r.w > 0 && r.h > 0 && r.size > 0 && r.lineHeight > 0, `${name} ${r.id} : dimensions`);
        assert.ok(r.x >= -1 && r.y >= -1 && r.x + r.w <= W + 1 && r.y + r.h <= H + 1, `${name} ${format} ${r.id} : dans la slide (${r.x},${r.y},${r.w},${r.h})`);
        assert.ok(r.family && typeof r.color === 'string' && ['left', 'center', 'right'].includes(r.align), `${name} ${r.id} : police, couleur, alignement`);
        assert.ok(r.firstBaseline > r.y && r.firstBaseline <= r.y + r.h + 0.5, `${name} ${r.id} : ligne de base dans la zone`);
        assert.equal(r.lineBoxes.length, r.lines.length, `${name} ${r.id} : une boîte par ligne`);
        assert.ok(r.key, 'clé de zone');
      }
    }
  });
}

test('Zones : la taille des titres et la paire de polices changent la zone du titre', async () => {
  const s = SLIDES.typo;
  const a = (await regionsOf(s, { fontPair: { id: 'signature', titleScale: 0.9, weight: 'normal' } })).regions.find(r => r.id === 'title');
  const b = (await regionsOf(s, { fontPair: { id: 'signature', titleScale: 1.15, weight: 'normal' } })).regions.find(r => r.id === 'title');
  assert.ok(b.size > a.size, `taille 115 % > 90 % (${b.size} > ${a.size})`);
  const c = (await regionsOf(s, { fontPair: { id: 'epure', titleScale: 1, weight: 'normal' } })).regions.find(r => r.id === 'title');
  assert.ok(c.size > 0 && c.family, 'paire épurée : zone du titre présente');
});

test('Zones : coordonnées en unités de la slide quel que soit l’échelle du rendu', async () => {
  const full = (await regionsOf(SLIDES.metrics)).regions.find(r => r.id === 'leftCol.0');
  const half = (await regionsOf(SLIDES.metrics, { scale: 0.5 })).regions.find(r => r.id === 'leftCol.0');
  assert.ok(Math.abs(full.x - half.x) < 0.01 && Math.abs(full.y - half.y) < 0.01 && Math.abs(full.size - half.size) < 0.01);
});

test('Zones : le champ en cours d’édition est masqué (non dessiné) mais sa zone reste connue', async () => {
  const { regions, calls } = await regionsOf(SLIDES.pillars, { hideField: 'pillars.1.0' });
  assert.ok(regions.some(r => r.id === 'pillars.1.0'));
  assert.ok(!calls.some(c => c.t === 'Planifier'), 'libellé masqué');
  assert.ok(calls.some(c => c.t === 'Percevoir'), 'les autres libellés restent dessinés');
  const t = await regionsOf(SLIDES.typo, { hideField: 'title' });
  assert.ok(!t.calls.some(c => /chatbot/.test(c.t)) && t.calls.some(c => /Comment fonctionne/.test(c.t)));
});

test('Zones : jamais enregistrées sans demande (miniatures, exports)', async () => {
  const prev = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  try {
    const { canvas } = mockCanvas();
    await renderSlideToCanvas(canvas, SLIDES.typo, 0, 3, { format: '4:5', themeId: 'executif' });
    assert.deepEqual(getHitRegions(canvas), []);
  } finally { globalThis.document = prev; }
});

test('Champs : lecture et écriture (texte, colonnes, piliers, frise, cycle)', () => {
  assert.deepEqual(parseFieldId('pillars.2.1'), { field: 'pillars', index: 2, part: 1 });
  assert.deepEqual(parseFieldId('leftCol.0'), { field: 'leftCol', part: 0 });
  assert.equal(parseFieldId('image'), null);
  assert.equal(isSingleLine('title'), false);
  assert.equal(isSingleLine('rightCol.1'), true);
  const s = { kind: 'metrics', title: 'T', leftCol: '45 min | Sans agent', rightCol: '' };
  assert.equal(getFieldValue(s, 'leftCol.0'), '45 min');
  assert.equal(getFieldValue(s, 'leftCol.1'), 'Sans agent');
  // Chiffre saisi par l'utilisateur : accepté tel quel
  assert.equal(setFieldValue(s, 'leftCol.0', '62 %'), true);
  assert.equal(s.leftCol, '62 % | Sans agent');
  assert.equal(setFieldValue(s, 'rightCol.1', 'Avec | agent\n'), true);
  assert.equal(s.rightCol, ' | Avec / agent');
  assert.equal(getFieldValue(s, 'rightCol.1'), 'Avec / agent', 'barre verticale et retour à la ligne neutralisés');
  assert.equal(setFieldValue(s, 'title', 'Ligne 1\nLigne 2'), true);
  assert.equal(s.title, 'Ligne 1\nLigne 2');
  assert.equal(setFieldValue(s, 'title', 'Ligne 1\nLigne 2'), false, 'valeur identique : rien ne change');
  // Piliers
  const p = { kind: 'pillars', pillars: ['A | a', 'B | b'] };
  setFieldValue(p, 'pillars.1.1', 'bb');
  assert.deepEqual(p.pillars, ['A | a', 'B | bb']);
  setFieldValue(p, 'pillars.0.0', 'Alpha');
  assert.deepEqual(p.pillars, ['Alpha | a', 'B | bb']);
  // Frise sans éléments : la liste affichée par défaut devient la liste de la slide
  const t = { kind: 'timeline' };
  assert.deepEqual(displayedList(t, 'pillars'), DEFAULT_LISTS.timeline);
  setFieldValue(t, 'pillars.0.0', 'Cadrer');
  assert.equal(t.pillars.length, 4);
  assert.equal(t.pillars[0], 'Cadrer | Clarifier l’objectif');
  // Cycle avec moins de 3 étapes : on modifie les 4 étapes affichées
  const c = { kind: 'cycle', cycleSteps: ['Un'] };
  assert.deepEqual(displayedList(c, 'cycleSteps'), DEFAULT_LISTS.cycle);
  setFieldValue(c, 'cycleSteps.2.0', 'Contrôler');
  assert.deepEqual(c.cycleSteps, ['Planifier', 'Agir', 'Contrôler', 'Corriger']);
  // Libellés lisibles
  assert.equal(fieldLabel('caption', 'cover'), 'sous-titre');
  assert.equal(fieldLabel('pillars.1.0', 'timeline'), 'étape 2');
  assert.equal(fieldLabel('cycleSteps.0.0', 'cycle'), 'étape 1 du cycle');
});

test('Regroupement des lignes : alignements, interligne, zones distinctes d’un même champ, zone sous le pointeur', () => {
  const line = (id, text, x, y, align = 'left', size = 40, maxW = 600) => ({ id, text, x, y, w: text.length * size * 0.5, maxW, font: `400 ${size}px "Inter", sans-serif`, k: 1, color: '#111111', align, baseline: 'alphabetic', ls: 0, asc: size * 0.9, desc: size * 0.25 });
  const regs = buildHitRegions([
    line('title', 'Première ligne', 100, 200), line('title', 'Seconde', 100, 250),
    line('caption', 'Centré', 540, 400, 'center', 30, 800),
    line('rightCol.0', 'Agent', 900, 700, 'right', 20, 300),
    line('leftCol.0', 'Gauche', 100, 800), line('title', 'Ailleurs', 100, 1000)
  ]);
  const t = regs.find(r => r.key === 'title');
  assert.equal(t.lines.length, 2);
  assert.equal(t.lineHeight, 50);
  assert.equal(t.firstBaseline, 200);
  assert.ok(regs.some(r => r.key === 'title#2' && r.id === 'title'), 'champ dessiné à deux endroits : deux zones');
  const c = regs.find(r => r.id === 'caption');
  assert.equal(c.align, 'center');
  assert.equal(c.boxX, 540 - 400);
  assert.equal(regs.find(r => r.id === 'rightCol.0').boxX, 600);
  assert.equal(regionAt(regs, 120, 190).id, 'title');
  assert.equal(regionAt(regs, 10, 10), null);
  assert.deepEqual(parseCanvasFont('italic 700 36px "Instrument Serif", Georgia, serif'), { style: 'italic', weight: '700', size: 36, family: '"Instrument Serif", Georgia, serif' });
  const f = parseCanvasFont('bold 20px Inter');
  assert.equal(f.weight, '700');
  assert.equal(f.size, 20);
});

test('Géométrie de la saisie : première ligne de base posée sur celle du dessin, à l’échelle d’affichage', () => {
  const reg = { x: 100, y: 164, w: 400, h: 120, boxX: 100, boxW: 880, size: 40, lineHeight: 44, asc: 36, desc: 10, firstBaseline: 200, letterSpacing: 2 };
  const k = 0.5;
  const g = editorGeometry(reg, k);
  // ligne de base CSS = haut + demi-interlignage + jambage haut
  const baseline = g.top + (g.lineHeight - (reg.asc + reg.desc) * k) / 2 + reg.asc * k;
  assert.ok(Math.abs(baseline - reg.firstBaseline * k) < 1e-9);
  assert.equal(g.fontSize, 20);
  assert.equal(g.lineHeight, 22);
  assert.equal(g.left, 50);
  assert.equal(g.width, 440);
  assert.equal(g.letterSpacing, 1);
});

/* ---------- Historique global ---------- */
function fakeState() {
  const img = 'data:image/jpeg;base64,' + 'A'.repeat(5000);
  const mk = (dir, n) => Array.from({ length: n }, (_, i) => ({ kind: i === 0 ? 'cover' : 'typo', title: `S${i + 1}`, image: i === 0 ? `${img}${dir}` : '', layout: { focal: { fx: 0.5, fy: 0.5 } }, pillars: ['A', 'B'] }));
  const d0 = mk(0, 4), d1 = mk(1, 4), d2 = mk(2, 4);
  return {
    slides: d0, directions: [{ id: 'a', slides: d0 }, { id: 'b', slides: d1 }, { id: 'c', slides: d2 }], activeDirection: 0, active: 1,
    universeId: 'executif', themeId: 'executif', customPalette: null, visualStyle: 'editorial', fontStyle: 'serif-exec', bgTexture: 'solid', corners: 'sharp', titleAlign: 'left',
    fontPair: { id: 'signature', titleScale: 1, weight: 'normal' }, format: '4:5', imagePreset: 'photo'
  };
}

test('Historique : état complet (3 directions + réglages), restauration, images partagées par référence', () => {
  const st = fakeState();
  const snap = captureState(st, 'changement d’univers');
  assert.equal(snap.label, 'changement d’univers');
  for (const k of ['universeId', 'themeId', 'fontPair', 'format']) assert.ok(k in snap.settings);
  assert.ok(SETTINGS_KEYS.includes('fontPair') && SETTINGS_KEYS.includes('format'));
  assert.equal(snap.lists.length, 3);
  assert.equal(snap.lists[1][0].image, st.directions[1].slides[0].image, 'image : même chaîne (aucune copie)');
  assert.notEqual(snap.lists[0][0].pillars, st.slides[0].pillars, 'listes copiées');
  // Modifications : réglages, direction, structure, texte
  const s0 = st.slides[0];
  st.universeId = 'magazine'; st.fontPair = { id: 'garamond', titleScale: 1.1, weight: 'normal' }; st.format = '16:9';
  st.slides[1].title = 'Modifié';
  st.slides.splice(2, 1);
  st.directions[1].slides.splice(2, 1);
  st.directions[2].slides.splice(2, 1);
  st.activeDirection = 2; st.slides = st.directions[2].slides;
  const res = restoreState(st, snap);
  assert.equal(st.universeId, 'executif');
  assert.equal(st.fontPair.id, 'signature');
  assert.equal(st.format, '4:5');
  assert.equal(st.activeDirection, 0);
  assert.equal(st.slides, st.directions[0].slides);
  assert.equal(st.slides.length, 4);
  assert.equal(st.slides[1].title, 'S2');
  assert.equal(st.slides[0], s0, 'objet d’origine réutilisé');
  assert.ok(res.directionChanged && res.formatChanged);
  assert.deepEqual(deckLists(st).map(l => l.length), [4, 4, 4]);
  assert.ok(st.directions.every((d, i) => d.slides[0].image.endsWith(String(i))), 'chaque direction garde son image');
});

test('Historique : Annuler / Rétablir, libellés, salve annulée (drop), pile plafonnée à 40', () => {
  const h = createUndoRedo(40);
  const st = fakeState();
  h.record(captureState(st, 'a'));
  st.universeId = 'magazine';
  h.record(captureState(st, 'b'));
  st.format = '16:9';
  assert.equal(h.peekUndo().label, 'b');
  const u = h.undo(captureState(st, ''));
  assert.equal(u.label, 'b');
  restoreState(st, u);
  assert.equal(st.format, '4:5');
  assert.equal(h.peekRedo().label, 'b', 'Rétablir porte le libellé de l’action annulée');
  const r = h.redo(captureState(st, ''));
  restoreState(st, r);
  assert.equal(st.format, '16:9');
  assert.equal(h.peekUndo().label, 'b');
  // Nouvelle action : Rétablir vidé ; action sans effet (drop) : Rétablir retrouvé
  h.undo(captureState(st, ''));
  assert.equal(h.redoSize, 1);
  h.record(captureState(st, 'c'));
  assert.equal(h.redoSize, 0);
  h.drop();
  assert.equal(h.redoSize, 1);
  for (let i = 0; i < 60; i++) h.record(captureState(st, `x${i}`));
  assert.equal(h.size, 40);
  h.clear();
  assert.equal(h.size, 0);
  assert.equal(h.undo(null), null);
});

/* ---------- Opérations du rail (trois directions) ---------- */
test('Rail : déplacer, ajouter, dupliquer, supprimer dans les 3 directions, images propres conservées', () => {
  const st = fakeState();
  const clone = (s, d) => ({ ...s, image: '', directionId: d?.id });
  const titles = () => st.directions.map(d => d.slides.map(s => s.title).join(','));
  applyToAllDirections(st.directions, 0, st.slides, { type: 'move', from: 0, to: 2 }, clone);
  assert.deepEqual(titles(), Array(3).fill('S2,S3,S1,S4'));
  assert.ok(st.directions.every((d, i) => d.slides[2].image.endsWith(String(i))), 'image suivie dans chaque direction');
  applyToAllDirections(st.directions, 0, st.slides, { type: 'duplicate', index: 2 }, clone);
  assert.deepEqual(titles(), Array(3).fill('S2,S3,S1,S1,S4'));
  assert.ok(st.directions.every((d, i) => d.slides[3].image === d.slides[2].image && d.slides[3] !== d.slides[2] && d.slides[3].kind === 'cover'), 'chaque direction duplique sa slide (forme, image)');
  assert.notEqual(st.directions[0].slides[3].image, st.directions[1].slides[3].image);
  assert.notEqual(st.directions[0].slides[3].layout, st.directions[0].slides[2].layout, 'objets imbriqués copiés');
  applyToAllDirections(st.directions, 0, st.slides, { type: 'insert', at: 1, slide: { kind: 'typo', title: 'Nouvelle slide' } }, clone);
  assert.deepEqual(titles(), Array(3).fill('S2,Nouvelle slide,S3,S1,S1,S4'));
  applyToAllDirections(st.directions, 0, st.slides, { type: 'delete', index: 0 }, clone);
  assert.deepEqual(titles(), Array(3).fill('Nouvelle slide,S3,S1,S1,S4'));
  // Une slide reste toujours
  const one = [{ title: 'seule' }];
  applyStructuralOp(one, { type: 'delete', index: 0 });
  assert.equal(one.length, 1);
  const d = duplicateSlide({ title: 'x', loading: true, pillars: ['a'] });
  assert.equal(d.loading, undefined);
});

test('Interface : barre du Studio (Annuler, Rétablir, 4:5 / 16:9, Présenter), rail (+, menu, glisser), raccourcis', () => {
  const html = read('index.html');
  for (const id of ['btn-undo', 'btn-redo', 'fmt-toggle', 'btn-present', 'btn-rail-add', 'studio-toast', 'btn-toast-undo']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /data-format="4:5"/);
  assert.match(html, /data-format="16:9"/);
  const main = read('app/main.js');
  assert.match(main, /createUndoRedo\(40\)/);
  assert.match(main, /e\.key === 'y' \|\| e\.key === 'Y'\) \|\| \(e\.shiftKey && \(e\.key === 'z' \|\| e\.key === 'Z'\)\)/);
  assert.match(main, /present\?\.open\(\)/);
  assert.match(main, /structuralEditAll\(dirOp\)/);
  assert.match(main, /n >= MAX_DECK_SLIDES/);
  for (const label of ['changement de forme', 'choix de la proposition', 'changement de direction', 'changement d’univers', 'changement de police', 'changement de format', 'déplacement de slide', 'nouvelle slide', 'duplication de slide', 'suppression de slide'])
    assert.ok(main.includes(label), label);
  const rail = read('app/railops.js');
  for (const k of ['dragstart', 'dragover', 'drop', 'contextmenu', "'Delete'", "'ArrowUp'", "'ArrowDown'", "(e.key === 'd' || e.key === 'D')"]) assert.ok(rail.includes(k), k);
  const pres = read('app/present.js');
  assert.match(pres, /requestFullscreen/);
  assert.match(pres, /is-idle/);
  const sw = read('sw.js');
  for (const f of ['hitregions.js', 'history.js', 'directedit.js', 'railops.js', 'present.js']) assert.ok(sw.includes(f), f);
});
