import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBrief } from '../app/engine/brief.js';
import { generateLocalStoryboard } from '../app/gemini.js';

const PARA = "Rappeler les leads plus vite. Aujourd'hui nos conseillers rappellent un lead en 4 h en moyenne, demain en 15 min. Le client compare trois concessions le même jour. Trois leviers : une alerte immédiate, un script court, un suivi quotidien. Objectif : plus de rendez-vous en atelier.";

test('brief en un seul paragraphe : une idée par phrase', () => {
  const lines = parseBrief(PARA).contentLines;
  assert.equal(lines.length, 5);
  assert.equal(lines[0], 'Rappeler les leads plus vite.');
});

test('brief en un seul paragraphe : titres complets et tous différents', () => {
  const sb = generateLocalStoryboard({ idea: PARA, pageCount: 'auto' });
  const titles = sb.slides.map(s => s.title);
  assert.ok(sb.slides.length >= 5, `seulement ${sb.slides.length} slides`);
  assert.equal(new Set(titles).size, titles.length, `doublons : ${titles.join(' / ')}`);
  for (const t of titles) assert.ok(!t.includes('…'), t);
});

test('brief structuré en lignes : inchangé', () => {
  assert.deepEqual(parseBrief('Titre\nIdée un\nIdée deux').contentLines, ['Titre', 'Idée un', 'Idée deux']);
});

test('une seule phrase à virgules (audit U-01) : une idée par proposition, couverture conservée, cadran des deux durées, aucun « … »', () => {
  const P = "Nos commerciaux rappellent les leads en moyenne en 4 heures alors que le client compare trois concessions le même jour, donc nous devons passer à un rappel en 15 minutes grâce à une alerte immédiate sur le téléphone du vendeur, un script d'appel court de trente secondes et un suivi quotidien par le chef des ventes, avec pour objectif plus de rendez-vous en atelier et moins de leads perdus.";
  const sb = generateLocalStoryboard({ idea: P, pageCount: 'auto' });
  assert.ok(sb.slides.length >= 6, `${sb.slides.length} slides`);
  assert.equal(sb.slides[0].kind, 'cover');
  const titles = sb.slides.map(s => s.title);
  assert.equal(new Set(titles).size, titles.length);
  assert.ok(titles.every(t => !t.includes('…')));
  const dial = sb.slides.find(s => s.kind === 'dial');
  assert.ok(dial && /4 heures/.test(dial.leftCol) && /15 minutes/.test(dial.rightCol));
  const lev = sb.slides.find(s => s.kind === 'pillars');
  assert.equal(lev.pillars.length, 3);
  assert.ok(sb.tips.some(t => /repris tels quels/.test(t)));
});

test('abréviations : « M. Dupont » reste dans la même idée', () => {
  const lines = parseBrief('Rappeler plus vite. Le client compare trois concessions, un script court aide. Mais M. Dupont doute du projet car le budget est serré.').contentLines;
  assert.ok(lines.some(l => l.includes('M. Dupont')), lines.join(' / '));
  assert.ok(!lines.some(l => /M\.$/.test(l)));
});
