import test from 'node:test';
import assert from 'node:assert/strict';

import { analyzeDeck } from '../app/engine/narrative.js';
import { getMetaphors, generateConcepts, generateConceptsForDeck, mergeGeminiConcepts } from '../app/engine/creative.js';

const DEMO_AGENT_IA_SLIDES = [
  { kind: 'cover', title: 'Un chatbot répond.\nUn agent agit.', caption: 'Comment fonctionne un agent IA', leftCol: 'Le chatbot', rightCol: 'L’agent' },
  { kind: 'photo', title: 'Vous fixez l’objectif.\nIl choisit le chemin.', caption: 'Comme un robot laveur, il travaille dans les limites que vous fixez.' },
  { kind: 'pillars', title: 'Qu’y a-t-il\nsous le capot ?', caption: '', pillars: ['Le modèle | Il décide quoi faire', 'L’objectif | La mission confiée', 'Le contexte | Vos données utiles', 'Les outils | Vos logiciels, vos règles'] },
  { kind: 'cycle', title: 'Il agit, vérifie\net s’adapte.', caption: 'S’il reste bloqué, il doit vous demander de l’aide.' },
  { kind: 'radar', title: 'Agent IA vs Manuel :\nl’écart sur 5 critères.', caption: 'Vous gagnez en vitesse et autonomie tout en gardant le contrôle humain.', chartData: 'Vitesse : 94 | 42\nQualité : 88 | 65\nCoût : 84 | 50\nAutonomie : 91 | 30\nContrôle : 95 | 75', dataSource: 'user' },
  { kind: 'metrics', title: 'Qu’est-ce que ça\nvous rapporte ?', caption: '30 minutes gagnées sur vos e-mails.', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent', dataSource: 'user' },
  { kind: 'closing', title: 'À vous de jouer.', caption: 'Répondez en commentaire.' }
];

test('EF-07: metaphors.json contient au moins 40 métaphores indexées avec scene, visualQuery et audiences', () => {
  const list = getMetaphors();
  assert.ok(list.length >= 40, `Attendu >= 40 métaphores, reçu ${list.length}`);
  for (const m of list) {
    assert.ok(m.notion && m.scene && m.visualQuery && Array.isArray(m.audiences) && m.audiences.length > 0);
  }
});

test('EF-06: trois approches différentes pour chaque slide de l’exemple « Agent IA » sans clé', () => {
  const analyzed = analyzeDeck(DEMO_AGENT_IA_SLIDES, { theme: 'Comment fonctionne un agent IA', audience: 'Dirigeants', objective: 'expliquer' });
  const enriched = generateConceptsForDeck(analyzed, { theme: 'Comment fonctionne un agent IA', audience: 'Dirigeants', objective: 'expliquer' });

  assert.equal(enriched.length, 7);
  for (const s of enriched) {
    assert.equal(s.concepts.length, 3);
    const approaches = new Set(s.concepts.map(c => c.approach));
    assert.equal(approaches.size, 3, `Approches doivent être distinctes pour "${s.title}"`);
    const scenes = new Set(s.concepts.map(c => c.scene));
    assert.equal(scenes.size, 3, `Scènes doivent être distinctes pour "${s.title}"`);
    for (const c of s.concepts) {
      assert.ok(c.family && c.why && c.emotion && Array.isArray(c.hierarchy) && c.hierarchy.length >= 2);
    }
    assert.ok(s.conceptChosen && s.conceptChosen.chosenBy === 'auto');
    assert.ok(s.conceptChosen.index >= 0 && s.conceptChosen.index <= 2);
  }
});

test('EF-08: repli propre sur les concepts locaux si Gemini renvoie un concept incomplet', () => {
  const { concepts: local } = generateConcepts(DEMO_AGENT_IA_SLIDES[0], null, { audience: 'Dirigeants' });
  const merged = mergeGeminiConcepts(local, [
    { approach: 'Métaphore originale Gemini', scene: 'Two minimalist chess pieces on a sunlit travertine table, no text', visualQuery: 'chess pieces stone', family: 'Comparaison', why: 'Contraste fort.' },
    { scene: '' }, // incomplet -> doit retomber sur local[1]
    null // null -> doit retomber sur local[2]
  ]);
  assert.equal(merged[0].approach, 'Métaphore originale Gemini');
  assert.equal(merged[1].scene, local[1].scene);
  assert.equal(merged[2].family, local[2].family);
});

test('Règle 11: un concept choisi manuellement (chosenBy: "user") n’est jamais écrasé', () => {
  const analyzed = analyzeDeck([DEMO_AGENT_IA_SLIDES[0]], { audience: 'Dirigeants' });
  analyzed[0].conceptChosen = { index: 2, chosenBy: 'user' };
  const enriched = generateConceptsForDeck(analyzed, { audience: 'Dirigeants', force: true });
  assert.deepEqual(enriched[0].conceptChosen, { index: 2, chosenBy: 'user' });
});

test('Règle 10 (Page 6): jamais de famille Graphique sans chartData avec dataSource="user", sinon Chiffre clé', () => {
  const page6 = DEMO_AGENT_IA_SLIDES[5]; // metrics avec 30 min / 45 min / 15 min mais SANS chartData
  const { concepts } = generateConcepts(page6, null, { audience: 'Dirigeants', index: 5, total: 7 });
  assert.equal(concepts[1].family, 'Chiffre clé');
  assert.ok(concepts.every(c => c.family !== 'Graphique'), 'Aucune proposition Graphique sans chartData utilisateur');

  const noUserSource = { title: 'Chiffres', chartData: 'A : 10\nB : 20\nC : 30', dataSource: 'example' };
  const resNoUser = generateConcepts(noUserSource, null, { audience: 'Dirigeants', index: 2, total: 7 });
  assert.ok(resNoUser.concepts.every(c => c.family !== 'Graphique'), 'Aucune proposition Graphique si dataSource !== "user"');

  const page5 = DEMO_AGENT_IA_SLIDES[4]; // radar AVEC chartData + dataSource="user"
  const resUser = generateConcepts(page5, null, { audience: 'Dirigeants', index: 4, total: 7 });
  assert.equal(resUser.concepts[1].family, 'Graphique');
});

test('Page 6 (Projet 1): le concept recommandé est Chiffre clé et reste Chiffre clé sans photo (pas de bascule Composition éditoriale)', async () => {
  const analyzed = analyzeDeck(DEMO_AGENT_IA_SLIDES, { theme: 'Comment fonctionne un agent IA', audience: 'Dirigeants', objective: 'expliquer' });
  const enriched = generateConceptsForDeck(analyzed, { theme: 'Comment fonctionne un agent IA', audience: 'Dirigeants', objective: 'expliquer' });
  const page6 = enriched[5];
  const recommended = page6.concepts[page6.conceptChosen.index];
  assert.equal(page6.analysis.intent, 'Statistique');
  assert.equal(page6.analysis.recommendedFamily, 'Chiffre clé');
  assert.equal(recommended.family, 'Chiffre clé');

  // Vérifie le rendu sans image : chiffres monumentaux >= 76 px et conclusion italique serif, aucun cadre vide "Visuel / Chiffre clé"
  const { renderSlideToCanvas } = await import('../app/renderer.js');
  const prevDoc = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  const drawn = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
    scale() {}, save() {}, restore() {}, fillRect() {}, strokeRect() {}, rect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, clip() {}, drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: t => ({ width: String(t || '').length * 12 }),
    fillText(t, x, y) { drawn.push({ t: String(t || ''), font: this.font, x, y }); },
    fill() {}, stroke() {}
  };
  try {
    await renderSlideToCanvas({ width: 0, height: 0, getContext: () => ctx }, page6, 5, 7, { format: '4:5', themeId: 'executif', universeId: 'executif', fontStyle: 'serif-exec', corners: 'sharp' });
    assert.ok(drawn.every(d => !/Visuel \/ Chiffre clé/i.test(d.t)), 'Aucun texte placeholder vide sur Chiffre clé sans image');
    const fig45 = drawn.find(d => d.t === '45 min');
    assert.ok(fig45 && /76px/.test(fig45.font), `Chiffre monumental >= 76px attendu, reçu: ${fig45?.font}`);
    const concl = drawn.find(d => d.t.includes('30 minutes gagnées'));
    assert.ok(concl && /italic/i.test(concl.font), `Conclusion en italique serif attendue, reçu: ${concl?.font}`);
  } finally {
    globalThis.document = prevDoc;
  }
});


