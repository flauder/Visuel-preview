import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeSlide, AUDIENCES, OBJECTIVES, TONES, getLexicon } from '../app/engine/semantic.js';
import { analyzeDeck, computeNarrativeArc } from '../app/engine/narrative.js';
import { generateLocalStoryboard } from '../app/gemini.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('EF-07: lexicon.json contient au moins 200 noms concrets français→anglais', () => {
  const lex = getLexicon();
  assert.ok(Object.keys(lex).length >= 200, `Attendu >= 200 entrées, reçu ${Object.keys(lex).length}`);
});

test('EF-01: les 7 phrases obligatoires en position 3/7 produisent l’intention exacte', () => {
  const ctx = { index: 2, total: 7, audience: 'Dirigeants', objective: 'expliquer' };
  const cases = [
    ['Un chatbot répond. Un agent agit.', 'Comparaison'],
    ['Comment fonctionne un agent IA ?', 'Explication'],
    ['30 minutes gagnées par jour', 'Statistique'],
    ['Vous fixez l’objectif. Il choisit le chemin.', 'Métaphore'],
    ['À vous de jouer.', 'Appel à l\'action'],
    ['Étape 1 : clarifier, puis déployer.', 'Processus'],
    ['« La clarté fait la différence. »', 'Citation']
  ];
  for (const [title, expected] of cases) {
    const res = analyzeSlide({ title }, ctx);
    assert.equal(res.intent, expected, `Pour "${title}" : attendu "${expected}", reçu "${res.intent}" (règle ${res.rule})`);
    assert.ok(res.confidence > 0);
    assert.ok(res.scene.length > 10);
  }
});

test('EF-03 & EF-04: 9 audiences, 4 objectifs, 4 tons disponibles', () => {
  assert.equal(AUDIENCES.length, 9);
  assert.equal(OBJECTIVES.length, 4);
  assert.equal(TONES.length, 4);
});

test('EF-05: déroulé narratif correct pour 1, 5, 7 et 12 pages', () => {
  assert.equal(computeNarrativeArc(1).length, 1);
  assert.equal(computeNarrativeArc(5).length, 5);
  assert.equal(computeNarrativeArc(7).length, 7);
  assert.equal(computeNarrativeArc(12).length, 12);
  assert.equal(computeNarrativeArc(7)[0], 'accroche');
  assert.equal(computeNarrativeArc(7)[6], 'appel à l\'action');
  assert.ok(!computeNarrativeArc(7).includes('respiration'));
});

test('EF-05: jamais trois slides consécutives de la même famille + aucune donnée inventée', () => {
  const slides = Array.from({ length: 7 }, (_, i) => ({
    kind: 'photo',
    title: `Comment fonctionne le levier ${i + 1} ?`,
    caption: 'Explication simple sans chiffre.'
  }));
  const analyzed = analyzeDeck(slides, { audience: 'Artisans', objective: 'expliquer' });
  for (let i = 2; i < analyzed.length; i++) {
    const f0 = analyzed[i - 2].analysis.recommendedFamily;
    const f1 = analyzed[i - 1].analysis.recommendedFamily;
    const f2 = analyzed[i].analysis.recommendedFamily;
    assert.ok(!(f0 === f1 && f1 === f2), `3 familles consécutives identiques (${f2}) à l'index ${i}`);
  }
  // Slide "preuve" sans chiffre doit devenir "démonstration"
  assert.ok(analyzed.every(s => s.narrativeRole !== 'preuve'));
  // Chaque slide a un why cohérent
  assert.ok(analyzed.every(s => typeof s.why === 'string' && s.why.length > 15));
});

test('Règle 10: generateLocalStoryboard sans chiffres ne crée aucune slide graphique avec chiffres inventés', () => {
  const deck = generateLocalStoryboard({
    idea: 'Rentabilité d’une boulangerie\nMaîtriser le coût matières\nOptimiser les tournées de four\nFidéliser les clients du quartier',
    audience: 'Artisans',
    pageCount: 6,
    imageStyle: 'photoreal'
  });
  const chartKinds = new Set(['radar', 'bar', 'line', 'donut', 'metrics']);
  assert.equal(deck.slides.length, 6);
  for (const s of deck.slides) {
    assert.equal(chartKinds.has(s.kind), false, `Slide graphique interdite sans données : ${s.kind}`);
    assert.ok(s.why && s.why.length > 15);
  }
});

test('EF-01 (Page 6): analyzeSlide analyse titre, conclusion, leftCol, rightCol et chartData -> Chiffre clé recommandé', () => {
  const page6 = {
    kind: 'metrics',
    title: 'Qu’est-ce que ça vous rapporte ?',
    caption: '30 minutes gagnées sur vos e-mails.',
    leftCol: '45 min | Sans agent',
    rightCol: '15 min | Avec agent',
    dataSource: 'user'
  };
  const res = analyzeSlide(page6, { index: 5, total: 7, audience: 'Dirigeants', objective: 'expliquer' });
  assert.equal(res.intent, 'Statistique');
  assert.equal(res.recommendedFamily, 'Chiffre clé');
  assert.ok(res.numbers.length >= 3, 'Doit extraire les chiffres de caption, leftCol et rightCol');
});

test('Slide 8/8 (Point 1): règle générale Mot-clé : valeur sur les 8 mots-clés (Signature, Auteur, Public, Format, Ton, Direction artistique, Style, Pages)', async () => {
  const { parseBrief } = await import('../app/engine/semantic.js');
  const brief = [
    'Public : Dirigeants',
    'Format : 4:5',
    'Ton : direct',
    'Direction artistique : Exécutif sobre',
    'Style : sobre',
    'Pages : 3',
    'Auteur : Studio',
    'Page 1 — Un chatbot répond. Un agent agit.',
    'Page 2 — Vous fixez l’objectif.',
    'Page 3 — Passez à l’action.',
    'Quelle tâche confieriez-vous en premier ?',
    'Signature : Xavier Flauder'
  ].join('\n');

  const parsed = parseBrief(brief);
  assert.equal(parsed.params.audience, 'Dirigeants');
  assert.equal(parsed.params.format, '4:5');
  assert.equal(parsed.params.tone, 'direct');
  assert.equal(parsed.params.universeId, 'executif');
  assert.equal(parsed.params.style, 'sobre');
  assert.equal(parsed.params.pageCount, 3);
  assert.equal(parsed.params.author, 'Xavier Flauder');
  assert.equal(parsed.pages.length, 3);

  const deck = generateLocalStoryboard({ idea: brief, pageCount: 'auto', imageStyle: 'photoreal' });
  assert.equal(deck.slides.length, 3);
  for (const s of deck.slides) {
    const combined = `${s.title} ${s.caption}`;
    assert.doesNotMatch(combined, /Signature|Xavier Flauder|Auteur|Public|Format|Direction artistique|Style|Pages/i, `Consigne présente dans le texte de la slide: "${combined}"`);
  }
});


