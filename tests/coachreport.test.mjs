import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, buildCoachReport, computeScoreProgression, formatReportText, validateGeminiCoachAdvice } from '../app/engine/coachreport.js';
import { analyzePitch, extractFillers, normalizeFillerTerm } from '../app/coach.js';

const slides = [{ title: 'Couverture' }, { title: 'Le constat' }, { title: 'La méthode' }];
const words = n => Array.from({ length: n }, (_, i) => `mot${i}`).join(' ');

test('formatDuration', () => {
  assert.equal(formatDuration(42), '42 s');
  assert.equal(formatDuration(68), '1 min 08 s');
  assert.equal(formatDuration(-3), '0 s');
});

test('Tics : normalisation et comptage', () => {
  assert.equal(normalizeFillerTerm('Euhhh'), 'euh');
  assert.equal(normalizeFillerTerm('voila'), 'voilà');
  const r = extractFillers('Euh bon, du coup on avance. Euhh voilà.');
  assert.equal(r.total, 4);
  assert.equal(r.counts.euh, 2);
});

test('analyzePitch reste rétrocompatible', () => {
  const r = analyzePitch(words(70), 30);
  for (const k of ['words', 'wpm', 'fillers', 'elapsedSec', 'score', 'tips']) assert.ok(k in r, k);
  assert.equal(r.words, 70);
  assert.equal(r.wpm, 140);
});

test('Compte rendu : mesures exactes, statuts et slide non répétée', () => {
  const report = buildCoachReport({
    slides,
    segments: [
      { rawSec: 30, transcripts: [words(70)], visited: true },
      { rawSec: 70, transcripts: ['euh ' + words(100), 'du coup ' + words(40)], visited: true }
    ],
    projectTitle: 'Test'
  });
  assert.equal(report.totalSec, 100);
  assert.equal(report.totalWords, 70 + 101 + 42);
  assert.equal(report.slides[0].wpm, 140);
  assert.equal(report.slides[0].durationStatus, 'ok');
  assert.equal(report.slides[1].durationStatus, 'long');
  assert.equal(report.slides[2].durationStatus, 'skipped');
  assert.equal(report.slides[2].wpm, null);
  assert.equal(report.totalFillers, 2);
  assert.deepEqual(report.fillerSummary.map(f => f.slides), [[2], [2]]);
  assert.ok(report.strengths.length >= 1 && report.strengths.length <= 4); // 4 depuis l'ajout du fond et de la voix
  assert.ok(report.improvements.length >= 1 && report.improvements.length <= 4);
  assert.equal(report.globalScore, Math.round((report.slides[0].score + report.slides[1].score) / 2));
});

test('Compte rendu : aucun chiffre inventé dans les points forts et axes', () => {
  const report = buildCoachReport({ slides, segments: [{ rawSec: 30, transcripts: [words(70)], visited: true }] });
  const allowed = new Set(['1', '2', '3', '5', '15', '30', '45', '55', '70', '110', '125', '140', '155', '165', '100']);
  for (const s of [...report.strengths, ...report.improvements]) {
    for (const n of s.match(/\d+/g) || []) assert.ok(allowed.has(n) || report.slides.some(x => String(x.score) === n), `chiffre ${n} dans « ${s} »`);
  }
});

test('Compte rendu : aucune parole → honnête, score nul', () => {
  const report = buildCoachReport({ slides, segments: [{ rawSec: 12, transcripts: [], visited: true }] });
  assert.equal(report.totalWords, 0);
  assert.equal(report.globalScore, null);
  assert.equal(report.avgWpm, null);
  assert.match(report.improvements[0], /microphone/);
});

test('Progression du score', () => {
  const r = { id: 'b', globalScore: 80 };
  assert.equal(computeScoreProgression([], r).trend, 'first');
  assert.equal(computeScoreProgression([r, { id: 'a', globalScore: 72 }], r).delta, 8);
  assert.equal(computeScoreProgression([r, { id: 'a', globalScore: 85 }], r).trend, 'down');
  assert.equal(computeScoreProgression([], { id: 'x', globalScore: null }).trend, 'none');
});

test('Texte à copier : sections et transcription', () => {
  const report = buildCoachReport({ slides, segments: [{ rawSec: 30, transcripts: ['bonjour à tous'], visited: true }] });
  const t = formatReportText(report);
  for (const k of ['MESURES GLOBALES', 'POINTS FORTS', 'AXES D’AMÉLIORATION', 'DÉTAIL PAR SLIDE', 'TRANSCRIPTION COMPLÈTE PAR SLIDE', 'bonjour à tous']) assert.ok(t.includes(k), k);
  assert.ok(!t.includes('GEMINI'));
  assert.ok(formatReportText(report, { geminiAdvice: { summary: 'Bien.', delivery: [], structure: [], slideNotes: [] } }).includes('GEMINI'));
});

test('Validation des conseils Gemini', () => {
  assert.equal(validateGeminiCoachAdvice(null), null);
  assert.equal(validateGeminiCoachAdvice({}), null);
  const v = validateGeminiCoachAdvice({ summary: 'x'.repeat(900), delivery: ['a', '', 'b', 'c', 'd', 'e'], slideNotes: [{ slide: 2, advice: 'ok' }, { slide: 99, advice: 'hors deck' }] }, 3);
  assert.equal(v.summary.length, 420);
  assert.equal(v.delivery.length, 4);
  assert.deepEqual(v.slideNotes, [{ slide: 2, advice: 'ok' }]);
});

test('Repères de durée selon le type de slide', () => {
  const r = buildCoachReport({
    slides: [{ title: 'Couv', kind: 'cover' }, { title: 'Contenu', kind: 'photo' }, { title: 'Fin', kind: 'closing' }],
    segments: [
      { rawSec: 10, transcripts: [words(20)], visited: true },
      { rawSec: 10, transcripts: [words(20)], visited: true },
      { rawSec: 40, transcripts: [words(80)], visited: true }
    ]
  });
  assert.equal(r.slides[0].durationStatus, 'ok');
  assert.equal(r.slides[1].durationStatus, 'short');
  assert.equal(r.slides[2].durationStatus, 'long');
});

test('Mots de remplissage : jamais « prise de parole très propre », avertissement de captation', () => {
  const r = buildCoachReport({ slides, segments: [{ rawSec: 30, transcripts: [words(70)], visited: true }] });
  const all = [...r.strengths, ...r.improvements].join(' ');
  assert.ok(!/très propre/.test(all));
  assert.ok(formatReportText(r).includes('pas toujours captées'));
});
