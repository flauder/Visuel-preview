import test from 'node:test';
import assert from 'node:assert/strict';

import { FAMILIES, UNIVERSES, EXECUTIF_TOKENS, computeSlideLayout, computeDefaultFocal, familyToKind } from '../app/engine/layout.js';
import { renderSlideToCanvas, THEMES, SLIDE_KINDS } from '../app/renderer.js';

function createMockCanvas() {
  const ops = [];
  const ctx = {
    scale() {}, save() {}, restore() {}, fillRect() {}, strokeRect() {}, rect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, arcTo() {},
    quadraticCurveTo() {}, fill() {}, stroke() {}, clip() {}, drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 14 }),
    fillText(t, x, y) { ops.push({ t: String(t || ''), x, y }); }
  };
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, ops };
}

test('EF-14: tokens exacts de l’univers Exécutif sobre et 5 univers disponibles', () => {
  assert.equal(UNIVERSES.length, 5);
  assert.equal(UNIVERSES[0].id, 'executif');
  assert.equal(THEMES.executif.bg, '#0b0b0a');
  assert.equal(THEMES.executif.ink, '#ece8e1');
  assert.equal(THEMES.executif.muted, '#b9b5ae');
  // V8 (D-03) : texte secondaire éclairci pour un contraste d'environ 7:1 sur le fond #0b0b0a (auparavant #86827b, ~5:1)
  assert.equal(THEMES.executif.secondary, '#a8a196');
  assert.equal(THEMES.executif.line, '#2b2a27');
  assert.equal(THEMES.executif.accent, '#b9a27a');
  assert.equal(THEMES.executif.accentAlt, '#a9b4c2');
  assert.equal(EXECUTIF_TOKENS.corners, 0);
});

test('EF-10 & EF-11: les 10 familles rendues en 4:5 et 16:9 avec titre court et titre de 90 caractères sans erreur ni débordement', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const shortTitle = 'Clarté et impact immédiat.';
  const longTitle = 'Comment structurer une décision complexe en cinq minutes chrono devant un comité de direction exigeant';
  assert.ok(longTitle.length >= 90);

  try {
    assert.equal(FAMILIES.length, 10);
    assert.ok(SLIDE_KINDS.some(k => k.id === 'typo'));

    for (const fam of FAMILIES) {
      const kind = fam.defaultKind;
      for (const format of ['4:5', '16:9']) {
        for (const title of [shortTitle, longTitle]) {
          const slide = {
            kind,
            title,
            caption: 'Synthèse concrète adaptée au public.',
            leftCol: 'Avant | Manuel',
            rightCol: 'Après | Structuré',
            pillars: ['Étape 1 | Clarifier', 'Étape 2 | Mesurer', 'Étape 3 | Agir', 'Étape 4 | Vérifier'],
            quote: 'La simplicité est la sophistication suprême.',
            columns: [{ name: 'Option A', tag: 'Simple', items: ['Rapide', 'Clair'], ideal: 'PME' }]
          };
          const layout = computeSlideLayout(slide, format, 'executif');
          if (title.length > 60) {
            const shortLayout = computeSlideLayout({ ...slide, title: shortTitle }, format, 'executif');
            assert.ok(layout.titleSize < shortLayout.titleSize, `La taille du titre doit baisser pour >60 caractères (${kind} ${format})`);
          }
          const { canvas } = createMockCanvas();
          const ok = await renderSlideToCanvas(canvas, slide, 0, 5, { format, themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });
          assert.equal(ok, true, `Échec rendu ${kind} en ${format}`);
          assert.equal(canvas.width, format === '16:9' ? 1600 : 1080);
          assert.equal(canvas.height, format === '16:9' ? 900 : 1350);
        }
      }
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('EF-11: paramètre scale réduit le canevas pour les vignettes sans affecter l’export scale=1', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  try {
    const { canvas } = createMockCanvas();
    await renderSlideToCanvas(canvas, { kind: 'typo', title: 'Test vignette' }, 0, 1, { format: '4:5', scale: 0.25 });
    assert.equal(canvas.width, 270);
    assert.equal(canvas.height, 338);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('EF-12: point focal tiers supérieur pour photos de personnes, centre sinon, et respect du choix manuel', () => {
  assert.deepEqual(computeDefaultFocal({ title: 'Équipe en réunion', imagePrompt: 'portrait of executive team' }), { fx: 0.5, fy: 0.33 });
  assert.deepEqual(computeDefaultFocal({ title: 'Architecture', imagePrompt: 'minimalist stone building' }), { fx: 0.5, fy: 0.5 });
  assert.deepEqual(computeDefaultFocal({ layout: { focal: { fx: 0.2, fy: 0.8 }, chosenBy: 'user' } }), { fx: 0.2, fy: 0.8 });
  assert.equal(familyToKind('Typographie monumentale'), 'typo');
  assert.equal(familyToKind('Graphique', { title: 'Sans chartData', dataSource: 'user' }), 'metrics');
});

test('Section 9: Photographie immersive (pleine page + voile + texte en bas) vs Côte à côte (6-7 col gauche, texte droite) en 4:5 et 16:9', () => {
  for (const format of ['4:5', '16:9']) {
    const W = format === '16:9' ? 1600 : 1080;
    const H = format === '16:9' ? 900 : 1350;

    const imm = computeSlideLayout({ kind: 'photo', title: 'Titre court.' }, format, 'executif');
    assert.equal(imm.imageBox.x, 0);
    assert.equal(imm.imageBox.y, 0);
    assert.equal(imm.imageBox.w, W);
    assert.equal(imm.imageBox.h, H);
    assert.equal(imm.overlay, 'scrim');
    assert.ok(imm.textBox.y >= Math.round(H * 0.5), `Texte immersif doit être en bas (${format})`);

    const side = computeSlideLayout({ kind: 'photo-round', title: 'Titre court.' }, format, 'executif');
    assert.equal(side.imageBox.startCol, 0);
    assert.ok(side.imageBox.spanCols >= 6 && side.imageBox.spanCols <= 7, `Image côte à côte sur 6-7 col (${format}), reçu ${side.imageBox.spanCols}`);
    assert.equal(side.textBox.startCol, side.imageBox.spanCols);
    assert.ok(side.textBox.x > side.imageBox.x + side.imageBox.w, `Texte côte à côte doit être à droite de l'image (${format})`);
  }
});

test('Section 9: Comparaison en Exécutif sobre dessine 2 cadres en filet #2b2a27 1 px sans aplat', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const strokes = [];
  const fills = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
    scale() {}, save() {}, restore() {}, rect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    arc() {}, clip() {}, drawImage() {}, setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 12 }),
    fillText() {},
    fillRect(x, y, w, h) { fills.push({ style: this.fillStyle, x, y, w, h }); },
    strokeRect(x, y, w, h) { strokes.push({ style: this.strokeStyle, lw: this.lineWidth, x, y, w, h }); },
    fill() { fills.push({ style: this.fillStyle, path: true }); },
    stroke() {}
  };
  try {
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    await renderSlideToCanvas(canvas, {
      kind: 'split',
      title: 'Un chatbot répond. Un agent agit.',
      leftCol: 'Le chatbot | Répond',
      rightCol: 'L’agent | Agit'
    }, 0, 7, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });

    const hairlineFrames = strokes.filter(s => s.style === '#2b2a27' && s.lw === 1 && s.w > 300 && s.h > 400);
    assert.equal(hairlineFrames.length, 2, `Attendu 2 cadres #2b2a27 de 1 px, trouvé ${hairlineFrames.length}`);
    const cardFills = fills.filter(f => !f.path && !(f.x === 0 && f.y === 0 && f.w === 1080 && f.h === 1350));
    assert.equal(cardFills.length, 0, 'Aucun aplat sur les colonnes Comparaison en Exécutif sobre');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Section 9: Exécutif sobre supprime tous les arrondis et tout aplat champagne (accent en trait ou texte uniquement)', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const champagneFills = [];
  const roundedCalls = [];
  const makeSpyCanvas = () => {
    const ctx = {
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
      scale() {}, save() {}, restore() {}, rect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
      arc() {}, clip() {}, drawImage() {}, setLineDash() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: t => ({ width: String(t || '').length * 12 }),
      fillText() {},
      strokeRect() {},
      stroke() {},
      roundRect(x, y, w, h, r) { if (r > 0) roundedCalls.push({ r, x, y, w, h }); },
      fillRect(x, y, w, h) {
        if (String(this.fillStyle).toLowerCase() === '#b9a27a') champagneFills.push({ op: 'fillRect', x, y, w, h });
      },
      fill() {
        if (String(this.fillStyle).toLowerCase() === '#b9a27a') champagneFills.push({ op: 'fill' });
      }
    };
    return { width: 0, height: 0, getContext: () => ctx };
  };

  const kinds = ['pillars', 'timeline', 'bar', 'radar', 'line', 'donut', 'split', 'cycle', 'quote', 'typo', 'infographic'];
  try {
    for (const kind of kinds) {
      const canvas = makeSpyCanvas();
      await renderSlideToCanvas(canvas, {
        kind,
        title: 'Test Exécutif sobre',
        caption: 'Synthèse.',
        leftCol: 'Avant | Manuel',
        rightCol: 'Après | Agent',
        pillars: ['A | Un', 'B | Deux', 'C | Trois', 'D | Quatre'],
        chartData: 'Vitesse : 94 | 42\nQualité : 88 | 65\nCoût : 84 | 50\nAutonomie : 91 | 30\nContrôle : 95 | 75',
        dataSource: 'user'
      }, 1, 7, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });
    }
    assert.equal(roundedCalls.length, 0, `Aucun arrondi autorisé en Exécutif sobre, trouvé: ${JSON.stringify(roundedCalls)}`);
    assert.equal(champagneFills.length, 0, `Aucun aplat champagne autorisé en Exécutif sobre, trouvé: ${JSON.stringify(champagneFills)}`);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Slide 7/8 (Point 3): texte placé à l’opposé du point focal (haut si focal en bas, bas sinon) + voile renforcé si sujet centré', () => {
  const bottomSubject = computeSlideLayout({ kind: 'photo', title: 'Les limites.', layout: { focal: { fx: 0.5, fy: 0.72 }, chosenBy: 'auto' } }, '4:5', 'executif');
  assert.equal(bottomSubject.textZone, 'top');
  assert.ok(bottomSubject.textBox.y < 200, `Texte doit être en haut quand le sujet est en bas, reçu y=${bottomSubject.textBox.y}`);

  const topSubject = computeSlideLayout({ kind: 'photo', title: 'Les limites.', layout: { focal: { fx: 0.5, fy: 0.25 }, chosenBy: 'auto' } }, '4:5', 'executif');
  assert.equal(topSubject.textZone, 'bottom');
  assert.ok(topSubject.textBox.y > 650, `Texte doit être en bas quand le sujet est en haut, reçu y=${topSubject.textBox.y}`);
  assert.equal(topSubject.strongScrim, false);

  const centerSubject = computeSlideLayout({ kind: 'photo', title: 'Les limites.', layout: { focal: { fx: 0.5, fy: 0.5 }, chosenBy: 'auto' } }, '4:5', 'executif');
  assert.equal(centerSubject.strongScrim, true, 'Voile renforcé obligatoire quand le sujet est centré');
});

test('Slide 7/8 (Point 4): Exécutif sobre utilise strictement Instrument Serif 400 (jamais 800) et accent #b9a27a (jamais orange)', async () => {
  const { parseBrief } = await import('../app/engine/semantic.js');
  assert.equal(parseBrief('Direction artistique : éditorial\nPage 1 — Test').params.universeId, 'executif');

  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const fontsUsed = [];
  const colorsUsed = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
    scale() {}, save() {}, restore() {}, fillRect() {}, strokeRect() {}, rect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, clip() {}, drawImage() {}, setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 12 }),
    fillText() { fontsUsed.push(this.font); colorsUsed.push(String(this.fillStyle).toLowerCase()); },
    fill() {}, stroke() { colorsUsed.push(String(this.strokeStyle).toLowerCase()); }
  };
  try {
    await renderSlideToCanvas({ width: 0, height: 0, getContext: () => ctx }, {
      kind: 'split',
      title: 'Les limites de l’autonomie',
      leftCol: 'Avant | Manuel',
      rightCol: 'Après | Contrôlé'
    }, 6, 8, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });

    const serifFonts = fontsUsed.filter(f => /Instrument Serif/i.test(f));
    assert.ok(serifFonts.length > 0, 'Instrument Serif doit être utilisé pour le titre');
    assert.ok(serifFonts.every(f => /\b400\b/.test(f) && !/\b[6789]00\b/.test(f)), `Instrument Serif doit être en graisse 400 uniquement, reçu: ${JSON.stringify(serifFonts)}`);
    assert.ok(colorsUsed.includes('#b9a27a'), 'Accent champagne #b9a27a attendu');
    assert.ok(!colorsUsed.includes('#c2410c') && !colorsUsed.includes('#d97706'), 'Aucun accent orange autorisé en Exécutif sobre');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Slide 8/8 (Point 2): slide CTA avec question en conclusion — question principale en grand avec accent, affirmation plus petite au-dessus', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const drawn = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
    scale() {}, save() {}, restore() {}, fillRect() {}, strokeRect() {}, rect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, clip() {}, drawImage() {}, setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 10 }),
    fillText(t, x, y) { drawn.push({ t: String(t || ''), font: this.font, fill: String(this.fillStyle).toLowerCase(), x, y }); },
    fill() {}, stroke() {}
  };
  try {
    await renderSlideToCanvas({ width: 0, height: 0, getContext: () => ctx }, {
      kind: 'closing',
      title: 'À vous de jouer.',
      caption: 'Quelle tâche confieriez-vous en premier ?'
    }, 7, 8, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });

    const aff = drawn.find(d => d.t.includes('À vous de jouer'));
    const quest = drawn.find(d => d.t.includes('Quelle tâche'));
    assert.ok(aff && quest, 'Affirmation et question doivent être rendues');
    assert.ok(aff.y < quest.y, `Affirmation (y=${aff.y}) doit passer au-dessus de la question (y=${quest.y})`);
    const affSize = parseInt((aff.font.match(/(\d+)px/) || [])[1] || '0', 10);
    const questSize = parseInt((quest.font.match(/(\d+)px/) || [])[1] || '0', 10);
    assert.ok(questSize > affSize, `Question (${questSize}px) doit être plus grande que l’affirmation (${affSize}px)`);
    assert.equal(quest.fill, '#b9a27a', 'La question principale doit utiliser la couleur d’accent');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Slide 8/8 (Point 3): centrage vertical quand texte court et 2 décors maximum par slide (pas de cumul grille + filigrane + barre + cadre)', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const drawn = [];
  const strokeRects = [];
  const topBars = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
    scale() {}, save() {}, restore() {}, rect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, clip() {}, drawImage() {}, setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 10 }),
    fillRect(x, y, w, h) { if (y === 0 && h > 0 && h <= 16 && w === 1080) topBars.push({ x, y, w, h }); },
    strokeRect(x, y, w, h) { strokeRects.push({ x, y, w, h }); },
    fillText(t, x, y) { drawn.push({ t: String(t || ''), font: this.font, x, y }); },
    fill() {}, stroke() {}
  };
  try {
    // 1. Centrage vertical sur texte court
    await renderSlideToCanvas({ width: 0, height: 0, getContext: () => ctx }, {
      kind: 'typo',
      title: 'Clarté.'
    }, 7, 8, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });
    const shortTitle = drawn.find(d => d.t === 'Clarté.');
    // Depuis les visuels génératifs : un texte court laisse assez de place pour un emblème dessiné
    // au-dessus du titre ; c'est l'ensemble emblème + texte qui est centré verticalement, le titre
    // se place donc dans la moitié basse (jamais collé en haut, jamais dans le pied de page).
    assert.ok(shortTitle && shortTitle.y > 500 && shortTitle.y < 1100, `Titre court doit être centré verticalement, reçu y=${shortTitle?.y}`);

    // 2. Style magazine + texture grille + typo : 2 décors max (donc PAS de filigrane géant NI de cadre en plus de grille + barre)
    drawn.length = 0;
    strokeRects.length = 0;
    topBars.length = 0;
    await renderSlideToCanvas({ width: 0, height: 0, getContext: () => ctx }, {
      kind: 'typo',
      title: 'Test décors'
    }, 7, 8, { format: '4:5', themeId: 'terracotta', universeId: 'magazine', visualStyle: 'magazine', bgTexture: 'grid', fontStyle: 'editorial', corners: 'sharp' });
    const watermark = drawn.find(d => d.t === '08');
    const outerFrame = strokeRects.find(r => r.w > 800 && r.h > 900);
    assert.equal(topBars.length, 1, 'Barre supérieure (2e décor après la grille)');
    assert.equal(watermark, undefined, 'Pas de filigrane 08 en 3e décor');
    assert.equal(outerFrame, undefined, 'Pas de cadre en 4e décor');
  } finally {
    globalThis.document = prevDoc;
  }
});



