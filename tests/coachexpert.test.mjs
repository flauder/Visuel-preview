import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExpertReview, modelSentence } from '../app/engine/coachexpert.js';
import { buildCoachReport } from '../app/engine/coachreport.js';

const slides = [
  { kind: 'cover', title: 'Rappeler un client en 12 minutes au lieu de 45', caption: 'Soit 38 % de rendez-vous en plus.' },
  { kind: 'stat', title: 'Le délai actuel nous coûte des ventes', caption: 'Un lead rappelé après 1 heure convertit deux fois moins.' },
  { kind: 'closing', title: 'Lancer un pilote sur trois sites en mars' }
];
const run = (transcripts, sec = 30) => buildCoachReport({ slides, segments: transcripts.map(t => ({ rawSec: sec, visited: true, transcripts: [t] })), projectTitle: 'T' });

test('Phrase modèle : conclusion du titre puis preuve, sans rien inventer', () => {
  assert.equal(modelSentence(slides[0]), 'Rappeler un client en 12 minutes au lieu de 45 : soit 38 % de rendez-vous en plus.');
  assert.equal(modelSentence(slides[2]), 'Lancer un pilote sur trois sites en mars.');
});

test('Orateur faible : verdict « Pas prêt », fautes prouvées par ses propres mots', () => {
  const r = buildExpertReview(run([
    'alors bonjour à tous je vais vous présenter un petit sujet sur lequel on travaille depuis quelques semaines avec les équipes',
    'voilà il y a plein de choses à dire sur ce sujet et on a regardé beaucoup de données ensemble pendant des semaines',
    'voilà merci beaucoup pour votre attention si vous avez des questions je suis disponible pour en parler après'
  ]), slides);
  assert.equal(r.level, 'not');
  assert.match(r.headline, /point le plus faible/);
  const byId = Object.fromEntries(r.criteria.map(c => [c.id, c]));
  assert.ok(byId.hook.score <= 3 && /alors bonjour/.test(byId.hook.evidence));
  assert.ok(byId.close.score <= 3);
  assert.ok(byId.message.score <= 3);
  assert.ok(byId.proof.score <= 3);
  assert.ok(r.fixes.length >= 2 && r.fixes[0].said.startsWith('alors bonjour') && r.fixes[0].model.startsWith('Rappeler un client'));
});

test('Orateur solide : verdict « Prêt à présenter »', () => {
  const r = buildExpertReview(run([
    'Rappeler un client en 12 minutes au lieu de 45 c’est 38 % de rendez-vous en plus pour nos sites chaque mois',
    'Ensuite pourquoi c’est urgent : le délai actuel nous coûte des ventes car un lead rappelé après 1 heure convertit deux fois moins',
    'Donc je vous propose de lancer un pilote sur trois sites en mars et je vous demande votre accord aujourd’hui'
  ], 9), slides);
  assert.equal(r.level, 'ready', JSON.stringify(r.criteria.map(c => [c.id, c.score])));
  assert.equal(r.fixes.length, 0);
});

test('Pas assez de parole : aucun verdict inventé', () => {
  assert.equal(buildExpertReview(run(['bonjour', '', '']), slides), null);
});
