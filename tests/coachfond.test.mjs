import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePitch, extractFillers, repeatedPhrases } from '../app/coach.js';
import { buildCoachReport } from '../app/engine/coachreport.js';
import { applyExpertReview } from '../app/engine/coachexpert.js';

const slide = { kind: 'cover', title: 'Expliquer à des dirigeants de PME comment un agent IA fait gagner 30 minutes par jour' };
const NONSENSE = 'je pense que tu m entends mais je sais pas est-ce que tu penses mais je dis n importe quoi et donc ça va passer parce que je dis n importe quoi et c est très bien parce que je dis n importe quoi';
const GOOD = 'un agent IA fait gagner 30 minutes par jour à un dirigeant de PME parce qu il trie les demandes répond aux questions simples et prépare les décisions';

test('Hors sujet volontaire : score plafonné à 25, signalé comme hors sujet', () => {
  const r = analyzePitch(NONSENSE, 26, { slide });
  assert.equal(r.offTopic, true);
  assert.ok(r.score <= 25, String(r.score));
  assert.match(r.tips[0], /^Hors sujet/);
});

test('Doute et répétitions comptés comme tics', () => {
  const f = extractFillers(NONSENSE);
  assert.ok(f.counts['je pense'] === 1 && f.counts['je sais pas'] === 1);
  assert.ok(Object.keys(f.counts).some(k => /n importe quoi/.test(k)), JSON.stringify(f.counts));
  assert.ok(f.total >= 4, String(f.total));
  assert.deepEqual(repeatedPhrases('a b c').length, 0);
});

test('Bon passage : pas de plafond', () => {
  const r = analyzePitch(GOOD, 12, { slide });
  assert.equal(r.offTopic, false);
  assert.equal(r.messageCovered, true);
  assert.ok(r.score >= 70, String(r.score));
});

test('Compte rendu : le score de la slide et le score global tombent sur un hors-sujet', () => {
  const slides = [slide, { kind: 'closing', title: 'À vous de jouer.' }];
  const rep = buildCoachReport({ slides, segments: [{ rawSec: 33, visited: true, transcripts: [NONSENSE] }, { rawSec: 0, visited: false, transcripts: [] }], projectTitle: 'T' });
  applyExpertReview(rep, slides);
  assert.ok(rep.slides[0].score <= 25, String(rep.slides[0].score));
  assert.ok(rep.globalScore <= 45, String(rep.globalScore));
});
