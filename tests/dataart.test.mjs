import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDuration, parseShare, dialScale, readDataArt } from '../app/engine/dataart.js';

test('Durées lues en minutes', () => {
  assert.equal(parseDuration('2 h 40'), 160);
  assert.equal(parseDuration('2h40'), 160);
  assert.equal(parseDuration('15 min'), 15);
  assert.equal(parseDuration('3 jours'), 4320);
  assert.equal(parseDuration('environ'), null);
  assert.deepEqual(dialScale(160), { max: 180, label: '3 heures' });
});

test('Parts sur 100', () => {
  assert.equal(parseShare('38 %'), 38);
  assert.equal(parseShare('3 sur 10'), 30);
  assert.equal(parseShare('aucune'), null);
});

test('Données des trois formes : rien d’inventé, « à renseigner » si absent', () => {
  const d = readDataArt({ kind: 'dots', leftCol: '38 % | Leads non rappelés' });
  assert.deepEqual([d.filled, d.big, d.label], [38, '38 %', 'Leads non rappelés']);
  assert.equal(readDataArt({ kind: 'dots', title: 'Sans chiffre' }).missing, true);
  const c = readDataArt({ kind: 'dial', leftCol: '2 h 40 | aujourd’hui', rightCol: '15 min | demain' });
  assert.deepEqual([c.a, c.b, c.scale.max], [160, 15, 180]);
  const u = readDataArt({ kind: 'units', leftCol: '231 | ventes aujourd’hui', rightCol: '315 | ventes demain' });
  assert.deepEqual([u.ca, u.cb, u.per, u.deltaText], [231, 315, 1, '+84']);
  const p = readDataArt({ kind: 'units', leftCol: '11 % | actuel', rightCol: '15 % | objectif' });
  assert.deepEqual([p.grid, p.deltaText], [100, '+4 points']);
  const big = readDataArt({ kind: 'units', leftCol: '2 100 | leads', rightCol: '2 900 | leads' });
  assert.ok(big.per > 1 && big.cb <= 400);
  assert.equal(readDataArt({ kind: 'units', leftCol: '', rightCol: '' }).missing, true);
});
