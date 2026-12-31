import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFigures, spokenNumbers, checkCoverage, analyzeVoice, buildSpeakerNotes, buildRetryPlan, compareRuns, validateQaQuestions, validateQaEvaluation, VOICE_FPS } from '../app/engine/coachinsight.js';
import { buildCoachReport } from '../app/engine/coachreport.js';

const slide = { kind: 'stat', title: 'Le délai de rappel passe de 45 minutes à 12 minutes', caption: 'Soit 38 % de rendez-vous en plus sur 18 sites.' };

test('Chiffres de la slide extraits avec leur unité, sans doublon', () => {
  const f = extractFigures(`${slide.title} ${slide.caption}`).map(x => x.raw);
  assert.deepEqual(f, ['45 minutes', '12 minutes', '38 %', '18']);
});

test('Nombres prononcés : chiffres et mots', () => {
  const n = spokenNumbers('on est passé de quarante-cinq minutes à 12 et trente-huit pour cent');
  assert.ok(n.has(45) && n.has(12) && n.has(38));
  assert.ok(spokenNumbers('1 500 leads').has(1500));
});

test('Contrôle du message : message passé, chiffre oublié détecté', () => {
  const c = checkCoverage(slide, 'Notre délai de rappel passe de 45 minutes à 12 minutes sur nos sites');
  assert.equal(c.messageCovered, true);
  assert.deepEqual(c.figuresMissed, ['38 %', '18']);
  assert.ok(c.coverage > 0 && c.coverage < 100);
});

test('Contrôle du message : hors sujet = non passé ; silence = aucune note', () => {
  assert.equal(checkCoverage(slide, 'bonjour à tous merci d’être venus ce matin').messageCovered, false);
  const empty = checkCoverage(slide, '');
  assert.equal(empty.hasSpeech, false);
  assert.equal(empty.coverage, 0);
});

function frames(pattern) {
  // pattern : liste de [secondes, rms]
  return pattern.flatMap(([sec, v]) => Array.from({ length: Math.round(sec * VOICE_FPS) }, (_, k) => (v > 0.01 ? v * (1 + 0.6 * Math.sin(k)) : v)));
}

test('Voix : pauses, plus long silence et expressivité mesurés', () => {
  const v = analyzeVoice(frames([[1, 0.001], [5, 0.08], [1, 0.001], [5, 0.08], [3, 0.001], [5, 0.08]]));
  assert.equal(v.pauses, 2);
  assert.equal(v.longPauses, 1);
  assert.equal(v.longestSilenceSec, 3);
  assert.ok(['ok', 'lively'].includes(v.expressiveness));
});

test('Voix : volume constant = monotone ; trop peu de mesures = null', () => {
  const flat = analyzeVoice(Array.from({ length: 200 }, (_, i) => (i < 10 ? 0.001 : 0.05)));
  assert.equal(flat.expressiveness, 'flat');
  assert.equal(analyzeVoice([0.1, 0.2]), null);
});

test('Fiche orateur : message, chiffres et durée cible tirés de la slide', () => {
  const n = buildSpeakerNotes(slide, { min: 15, max: 55 });
  assert.equal(n.message, slide.title);
  assert.ok(n.figures.includes('38 %'));
  assert.equal(n.target, '15–55 s');
});

test('Compte rendu : couverture, chiffres oubliés et voix intégrés', () => {
  const slides = [slide, { kind: 'text', title: 'Prochaine étape : pilote sur trois sites' }];
  const r = buildCoachReport({
    slides,
    segments: [
      { rawSec: 30, visited: true, transcripts: ['Le délai de rappel passe de 45 minutes à 12 minutes grâce à la nouvelle organisation des équipes'], voiceFrames: frames([[1, 0.001], [10, 0.08], [1, 0.001], [10, 0.08]]) },
      { rawSec: 20, visited: true, transcripts: ['merci à tous pour votre attention ce matin nous allons maintenant passer à la suite du programme'] }
    ],
    projectTitle: 'Test'
  });
  assert.equal(r.messagesPassed, 1);
  assert.equal(r.spokenWithContent, 2);
  assert.ok(r.figuresMissed.some(f => f.figure === '38 %' && f.slide === 1));
  assert.ok(r.improvements.some(t => /non transmis/.test(t)));
  assert.ok(r.improvements.some(t => /38 %/.test(t)));
  assert.ok(r.voice && r.voice.pauses >= 1);
  const plan = buildRetryPlan(r);
  assert.deepEqual(plan.map(p => p.index), [0, 1]);
});

test('Passage trop court : ni débit ni verdict de message (pas de chiffres absurdes)', () => {
  const r = buildCoachReport({ slides: [slide], segments: [{ rawSec: 2, visited: true, transcripts: ['Le délai de rappel baisse'] }], projectTitle: 'T' });
  assert.equal(r.slides[0].wpm, null);
  assert.equal(r.slides[0].coverage.hasSpeech, false);
  assert.ok(!r.improvements.some(t => /non transmis/.test(t)));
});

test('Message reformulé : un mot clé du titre suffit sur un titre court', () => {
  const c = checkCoverage({ title: 'Un chatbot répond. Un agent agit.' }, 'la différence est simple le chatbot se contente de répondre alors que l agent lui passe à l action');
  assert.equal(c.messageCovered, true);
});

test('Répétition ciblée : comparaison avant / après', () => {
  const before = { slides: [{ index: 0, title: 'A', elapsedSec: 60, score: 60, coverage: { coverage: 40 } }] };
  const after = { slides: [{ index: 0, title: 'A', elapsedSec: 40, score: 80, coverage: { coverage: 90 }, visited: true }] };
  const [row] = compareRuns(before, after, [0]);
  assert.equal(row.delta.score, 20);
  assert.equal(row.delta.coverage, 50);
  assert.equal(row.delta.sec, -20);
});

test('Questions-réponses : validation stricte des réponses Gemini', () => {
  assert.deepEqual(validateQaQuestions({ questions: ['Quel est le coût réel du dispositif ?', 'x', 'Quels risques pour les équipes en place ?', 'Quand décidez-vous ?', 'Quatrième question en trop ici ?'] }),
    ['Quel est le coût réel du dispositif ?', 'Quels risques pour les équipes en place ?', 'Quand décidez-vous ?']);
  assert.equal(validateQaQuestions({}), null);
  const ev = validateQaEvaluation({ summary: 'Bien', items: [{ score: 14, feedback: 'Direct', better: 'Mieux' }, { score: 'a', feedback: '' }] }, 3);
  assert.equal(ev.items.length, 1);
  assert.equal(ev.items[0].score, 10);
  assert.equal(validateQaEvaluation(null, 3), null);
});
