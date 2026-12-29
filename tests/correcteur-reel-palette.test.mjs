// Visuel génératif « Réel » : sur un univers sombre, jamais de panneau blanc ; fond teinté de l'univers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawGenerativeVisual } from '../app/genart.js';

function mockCtx() {
  const fills = [];
  const grad = () => ({ addColorStop() {} });
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', globalAlpha: 1, globalCompositeOperation: '', font: '', textAlign: '', textBaseline: '',
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, rect() {}, clip() {}, arc() {}, stroke() {}, fill() {},
    bezierCurveTo() {}, quadraticCurveTo() {}, setLineDash() {}, strokeRect() {}, translate() {}, scale() {}, rotate() {},
    createLinearGradient: grad, createRadialGradient: grad,
    fillRect(x, y, w, h) { fills.push({ style: this.fillStyle, w, h }); }
  };
  return { ctx, fills };
}
const lum = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };

test('Réel sans clé, univers sombre : fond du panneau proche du fond de l’univers (pas de papier blanc)', () => {
  const T = { bg: '#0b0b0a', ink: '#ece8e1', accent: '#b9a27a', isExec: true };
  const { ctx, fills } = mockCtx();
  drawGenerativeVisual(ctx, { x: 0, y: 0, w: 500, h: 1000 }, { family: 'real', motif: 'loop', seed: 3 }, T, { mode: 'panel' });
  const panel = fills.find(f => f.w === 500 && f.h === 1000 && typeof f.style === 'string' && f.style.startsWith('#'));
  assert.ok(panel, 'fond du panneau dessiné');
  assert.ok(lum(panel.style) < 0.2, `fond sombre attendu, reçu ${panel.style}`);
});

test('Réel sans clé, univers clair : fond teinté clair conservé', () => {
  const T = { bg: '#FAF7F2', ink: '#0A1130', accent: '#155EEF' };
  const { ctx, fills } = mockCtx();
  drawGenerativeVisual(ctx, { x: 0, y: 0, w: 500, h: 1000 }, { family: 'real', motif: 'flow', seed: 5 }, T, { mode: 'panel' });
  const panel = fills.find(f => f.w === 500 && f.h === 1000 && typeof f.style === 'string' && f.style.startsWith('#'));
  assert.ok(panel && lum(panel.style) > 0.8, `fond clair attendu, reçu ${panel?.style}`);
});
