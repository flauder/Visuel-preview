/* Dessin canvas des visuels éditoriaux génératifs (voir app/engine/genvisual.js pour le choix du sens).
 * Net à toute résolution (vectoriel), dans la palette de l'univers, sans réseau ni clé.
 * Deux usages :
 *  - « panel »  : remplace une photo absente (plein cadre, côte à côte) : fond profond + motif + icône ;
 *  - « emblem » : illustration au trait posée sur le fond d'une slide texte (pas de fond propre).
 */
import { iconPath } from './engine/icons.js';

function rgbOf(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = rgbOf(a), B = rgbOf(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
function rgba(hex, a) {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}
function lum(hex) {
  const lin = c => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = rgbOf(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

// Générateur pseudo-aléatoire déterministe (même slide → même dessin, partout : vignette, export).
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0; s ^= s >>> 16; return (s >>> 0) / 4294967296; };
}

let grainTile = null;
function grain(ctx, x, y, w, h, alpha) {
  if (!alpha || typeof document === 'undefined' || typeof document.createElement !== 'function' || typeof ctx.createPattern !== 'function') return;
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 160;
    const g = grainTile.getContext('2d');
    const im = g.createImageData(160, 160);
    const r = rng(7);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = Math.round(r() * 255);
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }
  const pat = ctx.createPattern(grainTile, 'repeat');
  if (!pat) return;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** Accent lisible sur fond sombre (texte posé sur une photo ou un visuel génératif). */
export function accentOnDark(T = {}) {
  return lum(T.bg || '#000000') < 0.2 ? T.accent : mix(T.accent, '#ffffff', 0.32);
}

/** Couleurs du visuel selon l'univers (fond profond même en univers clair : le texte blanc reste lisible). */
export function genPalette(T = {}, mode = 'panel') {
  const bg = T.bg || '#0b0b0a';
  const darkSlide = lum(bg) < 0.2;
  if (mode === 'emblem') {
    return {
      base: bg,
      line: darkSlide ? T.accent : T.accent,
      soft: darkSlide ? rgba(T.ink || '#ffffff', 0.14) : rgba(T.ink || '#000000', 0.12),
      faint: darkSlide ? rgba(T.ink || '#ffffff', 0.07) : rgba(T.ink || '#000000', 0.06),
      glow: darkSlide ? rgba(T.accent, 0.16) : rgba(T.accent, 0.08),
      dark: darkSlide,
      nodeFill: bg,
      // Exécutif sobre : jamais d'aplat d'accent, les points pleins prennent l'encre
      dot: T.isExec ? (T.ink || '#ece8e1') : T.accent
    };
  }
  const base = darkSlide ? bg : (T.darkBar || T.ink || '#111111');
  const accent = darkSlide ? T.accent : mix(T.accent, '#ffffff', 0.32);
  return {
    base,
    lift: mix(base, accent, 0.16),
    deep: mix(base, '#000000', 0.32),
    line: accent,
    soft: 'rgba(255,255,255,0.15)',
    faint: 'rgba(255,255,255,0.065)',
    glow: rgba(accent, 0.22),
    dark: true,
    nodeFill: base,
    dot: T.isExec ? (T.ink || '#ece8e1') : accent
  };
}

function strokeIcon(ctx, name, cx, cy, size, color, px, glow = null) {
  const p = iconPath(name);
  if (!p) return false;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = px / (size / 24);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = size * 0.12 / (size / 24); }
  ctx.strokeStyle = color;
  ctx.stroke(p);
  ctx.restore();
  return true;
}

// Compatibilité avec les contextes 2D minimaux (tests, anciens navigateurs)
function dash(ctx, seg) { if (typeof ctx.setLineDash === 'function') ctx.setLineDash(seg); }
function bez(ctx, a, b, c, d, x, y) {
  if (typeof ctx.bezierCurveTo === 'function') ctx.bezierCurveTo(a, b, c, d, x, y);
  else ctx.lineTo(x, y);
}

function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); }

function node(ctx, x, y, r, P, filled = false) {
  circle(ctx, x, y, r);
  ctx.fillStyle = filled ? P.dot : P.nodeFill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = P.line;
  ctx.stroke();
}

function arrowHead(ctx, x, y, angle, s, color, lw = 1.6) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const pt = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(...pt(-s, -s * 0.62)); ctx.lineTo(x, y); ctx.lineTo(...pt(-s, s * 0.62)); ctx.stroke();
  ctx.restore();
}

/* ---------- Motifs ---------- */

function motifOrbit(ctx, c, R, P, _box, r) {
  const radii = [0.62, 0.9, 1.22, 1.62, 2.1];
  radii.forEach((k, i) => {
    ctx.strokeStyle = i === 1 ? rgba(P.line, 0.55) : (i % 2 ? P.soft : P.faint);
    ctx.lineWidth = i === 1 ? 1.6 : 1.1;
    dash(ctx, i === 3 ? [2, 9] : []);
    circle(ctx, c.x, c.y, R * k); ctx.stroke();
  });
  dash(ctx, []);
  // arcs d'accent et satellites
  radii.slice(0, 4).forEach((k, i) => {
    const a0 = r() * Math.PI * 2;
    ctx.strokeStyle = rgba(P.line, 0.95 - i * 0.18);
    ctx.lineWidth = 2.2 - i * 0.3;
    ctx.beginPath(); ctx.arc(c.x, c.y, R * k, a0, a0 + 0.5 + r() * 0.7); ctx.stroke();
    const a = a0 + 0.5 + r() * 0.7;
    node(ctx, c.x + Math.cos(a) * R * k, c.y + Math.sin(a) * R * k, 5 + (i === 1 ? 3 : 0), P, i === 1);
  });
}

function motifLoop(ctx, c, R, P) {
  ctx.strokeStyle = P.faint; ctx.lineWidth = 1;
  [1.45, 1.9].forEach(k => { circle(ctx, c.x, c.y, R * k); ctx.stroke(); });
  dash(ctx, [3, 10]);
  ctx.strokeStyle = P.soft;
  circle(ctx, c.x, c.y, R * 0.72); ctx.stroke();
  dash(ctx, []);
  // anneau principal en 4 arcs séparés par des nœuds, flèches dans le sens de la boucle
  const n = 4, gap = 0.2;
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + (i * Math.PI * 2) / n + gap;
    const a1 = -Math.PI / 2 + ((i + 1) * Math.PI * 2) / n - gap;
    ctx.strokeStyle = rgba(P.line, 0.9); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(c.x, c.y, R, a0, a1); ctx.stroke();
    arrowHead(ctx, c.x + Math.cos(a1) * R, c.y + Math.sin(a1) * R, a1 + Math.PI / 2, 13, P.line, 2.4);
    const an = -Math.PI / 2 + (i * Math.PI * 2) / n;
    node(ctx, c.x + Math.cos(an) * R, c.y + Math.sin(an) * R, 11, P, i === 0);
  }
}

function motifFlow(ctx, c, R, P, box) {
  const lines = 9;
  for (let i = 0; i < lines; i++) {
    const t = (i - (lines - 1) / 2) / ((lines - 1) / 2);
    const yStart = c.y + t * R * 1.55;
    const yEnd = c.y + t * R * 0.34;
    const accent = Math.abs(t) < 0.3;
    ctx.strokeStyle = accent ? rgba(P.line, 0.85) : (Math.abs(t) < 0.8 ? P.soft : P.faint);
    ctx.lineWidth = accent ? 2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(box.x - 10, yStart);
    bez(ctx, c.x - R * 1.4, yStart, c.x - R * 1.25, yEnd, c.x - R * 0.72, yEnd);
    ctx.stroke();
    // sortie : faisceau resserré qui file vers la droite
    ctx.beginPath();
    ctx.moveTo(c.x + R * 0.72, c.y + t * R * 0.2);
    ctx.lineTo(box.x + box.w + 10, c.y + t * R * 0.2 + t * R * 0.1);
    ctx.stroke();
  }
  // chevrons d'avancée
  for (let k = 0; k < 3; k++) {
    arrowHead(ctx, c.x + R * (1.05 + k * 0.28), c.y, 0, 14, rgba(P.line, 0.9 - k * 0.25), 2.2);
  }
  ctx.strokeStyle = rgba(P.line, 0.9); ctx.lineWidth = 1.8;
  circle(ctx, c.x, c.y, R * 0.72); ctx.stroke();
  ctx.strokeStyle = P.faint; ctx.lineWidth = 1;
  circle(ctx, c.x, c.y, R * 0.92); ctx.stroke();
}

function motifLayers(ctx, c, R, P) {
  const n = 4;
  const w = R * 1.25, h = R * 0.42, step = R * 0.3;
  for (let i = n - 1; i >= 0; i--) {
    const y = c.y + R * 0.22 + i * step;
    ctx.beginPath();
    ctx.moveTo(c.x, y - h); ctx.lineTo(c.x + w, y); ctx.lineTo(c.x, y + h); ctx.lineTo(c.x - w, y); ctx.closePath();
    ctx.fillStyle = rgba(P.nodeFill, 0.92);
    ctx.fill();
    ctx.strokeStyle = i === 0 ? rgba(P.line, 0.95) : (i === 1 ? rgba(P.line, 0.5) : P.soft);
    ctx.lineWidth = i === 0 ? 2 : 1.2;
    ctx.stroke();
  }
  // faisceau vertical : l'icône repose sur la couche supérieure
  dash(ctx, [2, 7]);
  ctx.strokeStyle = P.soft; ctx.lineWidth = 1;
  [-1, 1].forEach(s => { ctx.beginPath(); ctx.moveTo(c.x + s * w, c.y + R * 0.22); ctx.lineTo(c.x + s * w, c.y - R * 0.95); ctx.stroke(); });
  dash(ctx, []);
}

function motifNetwork(ctx, c, R, P, box, r) {
  const pts = [];
  const cols = 9, rows = Math.max(5, Math.round(9 * box.h / Math.max(1, box.w)));
  for (let i = 0; i <= cols; i++) {
    for (let j = 0; j <= rows; j++) {
      const x = box.x + (i / cols) * box.w + (r() - 0.5) * box.w / cols * 0.7;
      const y = box.y + (j / rows) * box.h + (r() - 0.5) * box.h / rows * 0.7;
      const d = Math.hypot(x - c.x, y - c.y);
      if (d < R * 0.8) continue;
      pts.push({ x, y, d });
    }
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dd = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
      if (dd < Math.max(box.w / cols, box.h / rows) * 1.25) {
        ctx.strokeStyle = P.faint;
        ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke();
      }
    }
  }
  // liens d'accent vers le pivot central (les plus proches)
  const near = pts.slice().sort((a, b) => a.d - b.d).slice(0, 7);
  near.forEach((p, k) => {
    ctx.strokeStyle = rgba(P.line, 0.75 - k * 0.06); ctx.lineWidth = 1.5;
    const a = Math.atan2(p.y - c.y, p.x - c.x);
    ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a) * R * 0.74, c.y + Math.sin(a) * R * 0.74); ctx.lineTo(p.x, p.y); ctx.stroke();
  });
  pts.forEach(p => {
    const isNear = near.includes(p);
    circle(ctx, p.x, p.y, isNear ? 5 : 2.2);
    ctx.fillStyle = isNear ? P.dot : P.soft;
    ctx.fill();
  });
  ctx.strokeStyle = rgba(P.line, 0.9); ctx.lineWidth = 1.8;
  circle(ctx, c.x, c.y, R * 0.72); ctx.stroke();
}

function motifHorizon(ctx, c, R, P, box) {
  const hy = c.y + R * 0.58;
  // soleil : arcs concentriques au-dessus de l'horizon
  for (let k = 0; k < 6; k++) {
    ctx.strokeStyle = k === 0 ? rgba(P.line, 0.95) : rgba(P.line, 0.6 - k * 0.09);
    ctx.lineWidth = k === 0 ? 2 : 1.2;
    ctx.beginPath(); ctx.arc(c.x, hy, R * (0.9 + k * 0.32), Math.PI, 0); ctx.stroke();
  }
  // horizon
  ctx.strokeStyle = rgba(P.line, 0.9); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(box.x, hy); ctx.lineTo(box.x + box.w, hy); ctx.stroke();
  // sol en perspective
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x, hy, box.w, box.y + box.h - hy); ctx.clip();
  ctx.strokeStyle = P.faint; ctx.lineWidth = 1;
  for (let i = -12; i <= 12; i++) {
    ctx.beginPath(); ctx.moveTo(c.x, hy); ctx.lineTo(c.x + i * box.w * 0.16, box.y + box.h + 40); ctx.stroke();
  }
  let y = hy + 6, step = 8;
  while (y < box.y + box.h) {
    ctx.strokeStyle = P.faint;
    ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke();
    step *= 1.45; y += step;
  }
  ctx.restore();
}

function motifGuard(ctx, c, R, P) {
  const s = R * 1.08;
  // périmètre en pointillés + cadre intérieur
  dash(ctx, [6, 8]);
  ctx.strokeStyle = rgba(P.line, 0.8); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(c.x - s, c.y - s, s * 2, s * 2, s * 0.12) : ctx.rect(c.x - s, c.y - s, s * 2, s * 2); ctx.stroke();
  dash(ctx, []);
  ctx.strokeStyle = P.soft; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.rect(c.x - s * 0.74, c.y - s * 0.74, s * 1.48, s * 1.48); ctx.stroke();
  // équerres de visée (contrôle humain)
  const b = s * 1.32, L = s * 0.28;
  ctx.strokeStyle = rgba(P.line, 0.95); ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(c.x + dx * b, c.y + dy * (b - L)); ctx.lineTo(c.x + dx * b, c.y + dy * b); ctx.lineTo(c.x + dx * (b - L), c.y + dy * b);
    ctx.stroke();
  });
  // flux extérieurs arrêtés à la frontière
  ctx.lineWidth = 1.2;
  [-0.5, 0, 0.5].forEach((t, i) => {
    ctx.strokeStyle = i === 1 ? rgba(P.line, 0.6) : P.faint;
    ctx.beginPath(); ctx.moveTo(c.x - s * 3, c.y + t * s); ctx.lineTo(c.x - s * 1.08, c.y + t * s); ctx.stroke();
    node(ctx, c.x - s * 1.08, c.y + t * s, i === 1 ? 6 : 4, P, i === 1);
  });
}

function motifEcho(ctx, c, R, P) {
  for (let k = 0; k < 7; k++) {
    const rr = R * (0.72 + k * 0.26);
    ctx.strokeStyle = k === 0 ? rgba(P.line, 0.9) : rgba(P.line, Math.max(0.05, 0.5 - k * 0.07));
    ctx.lineWidth = k === 0 ? 2 : 1.2;
    dash(ctx, k % 2 === 1 ? [2, 8] : []);
    circle(ctx, c.x, c.y, rr); ctx.stroke();
  }
  dash(ctx, []);
  // deux bulles de dialogue au trait, en orbite
  [[-0.78, -0.62, 0.34], [0.86, 0.58, 0.26]].forEach(([dx, dy, k], i) => {
    const x = c.x + dx * R * 1.7, y = c.y + dy * R * 1.7, w = R * k * 2, h = R * k * 1.3;
    ctx.strokeStyle = i ? P.soft : rgba(P.line, 0.8); ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, h * 0.45) : ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.moveTo(x - w * 0.18, y + h / 2); ctx.lineTo(x - w * 0.3, y + h / 2 + h * 0.35); ctx.lineTo(x - w * 0.02, y + h / 2);
    ctx.fillStyle = P.nodeFill; ctx.fill(); ctx.stroke();
    for (let d = -1; d <= 1; d++) { circle(ctx, x + d * w * 0.2, y, 2.4); ctx.fillStyle = i ? P.soft : P.dot; ctx.fill(); }
  });
}

const MOTIFS = { orbit: motifOrbit, loop: motifLoop, flow: motifFlow, layers: motifLayers, network: motifNetwork, horizon: motifHorizon, guard: motifGuard, echo: motifEcho };

/** Position de l'icône selon le motif (le motif « calques » la pose au-dessus des plans). */
function heroCenter(motif, c, R) {
  if (motif === 'layers') return { x: c.x, y: c.y - R * 0.5, k: 0.62 };
  if (motif === 'horizon') return { x: c.x, y: c.y + R * 0.08, k: 0.7 };
  if (motif === 'guard') return { x: c.x, y: c.y, k: 0.86 };
  return { x: c.x, y: c.y, k: 0.78 };
}

/**
 * Dessine un visuel génératif dans `box`, composition centrée dans `focus` (zone libre de texte).
 * @param {{icon?:string, motif?:string, seed?:number}} spec
 */
export function drawGenerativeVisual(ctx, box, spec = {}, T = {}, opts = {}) {
  const mode = opts.mode === 'emblem' ? 'emblem' : 'panel';
  const P = genPalette(T, mode);
  const F = opts.focus || box;
  const r = rng(spec.seed || 1);
  const R = Math.max(24, Math.min(F.w, F.h) * (opts.radius || (mode === 'emblem' ? 0.3 : 0.27)));
  const c = { x: F.x + F.w / 2, y: F.y + F.h / 2 };

  ctx.save();
  ctx.beginPath();
  if (opts.radius_px && ctx.roundRect) ctx.roundRect(box.x, box.y, box.w, box.h, opts.radius_px);
  else ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();

  if (mode === 'panel') {
    // fond profond : halo de la teinte d'accent derrière le sujet, bords assombris
    ctx.fillStyle = P.base;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    const big = Math.hypot(box.w, box.h);
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, big * 0.62);
    g.addColorStop(0, P.lift);
    g.addColorStop(0.45, P.base);
    g.addColorStop(1, P.deep);
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    // trame fine (grille éditoriale)
    ctx.strokeStyle = 'rgba(255,255,255,0.028)';
    ctx.lineWidth = 1;
    const step = Math.max(36, Math.round(Math.min(box.w, box.h) / 14));
    for (let x = box.x + ((c.x - box.x) % step); x < box.x + box.w; x += step) { ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, box.y); ctx.lineTo(Math.round(x) + 0.5, box.y + box.h); ctx.stroke(); }
    for (let y = box.y + ((c.y - box.y) % step); y < box.y + box.h; y += step) { ctx.beginPath(); ctx.moveTo(box.x, Math.round(y) + 0.5); ctx.lineTo(box.x + box.w, Math.round(y) + 0.5); ctx.stroke(); }
  }

  // halo doux derrière le sujet
  const halo = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R * 1.6);
  halo.addColorStop(0, P.glow);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(box.x, box.y, box.w, box.h);

  const motif = MOTIFS[spec.motif] ? spec.motif : 'orbit';
  if (opts.cover && mode === 'panel' && motif !== 'network') {
    // Couverture : champ de points reliés en arrière-plan (profondeur), sous le motif principal
    const P2 = { ...P, line: mix(P.line, P.base, 0.45), soft: 'rgba(255,255,255,0.08)', faint: 'rgba(255,255,255,0.035)' };
    ctx.save();
    motifNetwork(ctx, c, R * 2.3, P2, box, rng((spec.seed || 1) + 11));
    ctx.restore();
  }
  ctx.save();
  MOTIFS[motif](ctx, c, R, P, box, r);
  ctx.restore();

  // icône héroïque au trait fin, avec un léger éclat
  const hc = heroCenter(motif, c, R);
  const size = R * hc.k * 1.25;
  if (spec.icon) {
    if (motif !== 'layers' && motif !== 'horizon') {
      circle(ctx, hc.x, hc.y, R * 0.7);
      ctx.fillStyle = rgba(P.nodeFill, 0.55);
      ctx.fill();
    }
    strokeIcon(ctx, spec.icon, hc.x, hc.y, size, P.line, Math.max(2, size * 0.016), P.dark ? rgba(P.line, 0.55) : null);
  } else {
    node(ctx, hc.x, hc.y, R * 0.12, P, true);
  }

  if (mode === 'panel') {
    const v = ctx.createRadialGradient(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) * 0.35, box.x + box.w / 2, box.y + box.h / 2, Math.hypot(box.w, box.h) * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = v;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    grain(ctx, box.x, box.y, box.w, box.h, 0.06);
  }
  ctx.restore();
  return true;
}
