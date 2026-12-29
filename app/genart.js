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

/* ---------- Famille « Réel » : composition architecturale (plan, volumes, parcours, horizon) ---------- */

// Couleurs « dessin d'architecte » : papier clair et encre (ou nuit si le texte est posé dessus).
function planPalette(T = {}, mode, onDark) {
  const bg = T.bg || '#0b0b0a';
  const ink = T.ink || '#111111';
  const darkSlide = lum(bg) < 0.2;
  if (mode === 'emblem') {
    return { paper: null, ink: darkSlide ? ink : ink, line: rgba(ink, 0.5), faint: rgba(ink, darkSlide ? 0.12 : 0.1), accent: T.accent || '#b9a27a', fill: bg, side: mix(bg, ink, 0.1), top: mix(bg, ink, 0.05), dark: darkSlide };
  }
  if (onDark) {
    const base = darkSlide ? mix(bg, '#1a2230', 0.35) : (T.darkBar || ink);
    const lineInk = darkSlide ? ink : '#ffffff';
    return { paper: base, ink: lineInk, line: rgba(lineInk, 0.55), faint: rgba(lineInk, 0.1), accent: darkSlide ? T.accent : mix(T.accent, '#ffffff', 0.3), fill: mix(base, lineInk, 0.05), side: mix(base, lineInk, 0.1), top: mix(base, lineInk, 0.16), dark: true };
  }
  // Univers sombre : jamais de papier blanc (aspect maquette, rupture avec la slide). Fond teinté de
  // l'univers (à peine éclairci), traits à l'encre de l'univers, parcours à l'accent, volumes en valeurs proches.
  if (darkSlide) {
    const paper = mix(bg, ink, 0.05);
    return { paper, ink, line: rgba(ink, 0.4), faint: rgba(ink, 0.07), accent: T.accent || '#b9a27a', fill: mix(bg, ink, 0.1), side: mix(bg, ink, 0.065), top: mix(bg, ink, 0.16), dark: true, night: true };
  }
  const paper = mix(bg, ink, 0.045);
  return { paper, ink, line: rgba(ink, 0.62), faint: rgba(ink, 0.1), accent: T.accent, fill: mix(paper, '#ffffff', 0.35), side: mix(paper, ink, 0.1), top: mix(paper, '#ffffff', 0.6), dark: false };
}

function drawPlanVisual(ctx, box, spec, T, opts, mode) {
  const onDark = !!opts.focus && mode === 'panel';
  const P = planPalette(T, mode, onDark);
  const F = opts.focus || box;
  const r = rng((spec.seed || 1) + 101);
  ctx.save();
  ctx.beginPath();
  if (opts.radius_px && ctx.roundRect) ctx.roundRect(box.x, box.y, box.w, box.h, opts.radius_px);
  else ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  if (P.paper) { ctx.fillStyle = P.paper; ctx.fillRect(box.x, box.y, box.w, box.h); }

  const hy = Math.round(F.y + F.h * (spec.motif === 'horizon' ? 0.3 : 0.34));
  const bottom = box.y + box.h;
  const vp = { x: F.x + F.w * 0.5, y: hy };
  // ciel : dégradé très doux vers l'horizon
  if (P.paper) {
    const sky = ctx.createLinearGradient(0, box.y, 0, hy);
    sky.addColorStop(0, rgba(P.ink, 0));
    sky.addColorStop(1, rgba(P.ink, P.night ? 0.05 : (P.dark ? 0.08 : 0.05)));
    ctx.fillStyle = sky; ctx.fillRect(box.x, box.y, box.w, hy - box.y);
    if (P.night) {
      // lueur de l'accent sur l'horizon : profondeur, pas de papier
      const gl = ctx.createRadialGradient(vp.x, hy, 0, vp.x, hy, Math.max(F.w, F.h) * 0.75);
      gl.addColorStop(0, rgba(P.accent, 0.14));
      gl.addColorStop(1, rgba(P.accent, 0));
      ctx.fillStyle = gl; ctx.fillRect(box.x, box.y, box.w, box.h);
    }
  }
  // ligne d'horizon bâtie : silhouette lointaine très légère (échelle de la ville)
  {
    const sr = rng((spec.seed || 1) + 7);
    let x = box.x;
    ctx.fillStyle = rgba(P.ink, P.night ? 0.045 : (P.dark ? 0.07 : 0.06));
    ctx.strokeStyle = rgba(P.ink, P.night ? 0.08 : (P.dark ? 0.14 : 0.12));
    ctx.lineWidth = 1;
    while (x < box.x + box.w) {
      const bw = Math.max(8, box.w * (0.025 + sr() * 0.05));
      const bh = (hy - box.y) * (0.05 + sr() * sr() * 0.32);
      ctx.fillRect(x, hy - bh, bw - 2, bh);
      ctx.strokeRect(Math.round(x) + 0.5, Math.round(hy - bh) + 0.5, Math.round(bw - 2), Math.round(bh));
      x += bw + sr() * box.w * 0.03;
    }
  }
  // sol en perspective : fuyantes et lignes de profondeur
  ctx.lineWidth = 1;
  ctx.strokeStyle = P.faint;
  for (let i = -14; i <= 14; i++) {
    ctx.beginPath(); ctx.moveTo(vp.x, hy); ctx.lineTo(vp.x + i * box.w * 0.13, bottom + 20); ctx.stroke();
  }
  let gy = hy + 4, step = 6;
  while (gy < bottom) { ctx.beginPath(); ctx.moveTo(box.x, gy); ctx.lineTo(box.x + box.w, gy); ctx.stroke(); step *= 1.38; gy += step; }
  ctx.strokeStyle = P.line; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(box.x, hy + 0.5); ctx.lineTo(box.x + box.w, hy + 0.5); ctx.stroke();

  // projection d'un point du sol (u : latéral -1..1, d : profondeur 0 = devant, 1 = horizon)
  const span = Math.max(F.w, box.w * 0.8, F.h * 0.55) * 0.6;
  const groundH = bottom - hy;
  const proj = (u, d) => {
    const k = Math.pow(1 - d, 1.55);
    return { x: vp.x + u * span * k, y: hy + (bottom - hy) * k, k };
  };
  const motif = spec.motif || 'orbit';
  // volumes : positions déterministes, le volume principal au centre de la composition
  const layoutsBy = {
    flow: [[-0.95, 0.15], [-0.35, 0.42], [0.3, 0.6], [0.85, 0.75]],
    horizon: [[-0.75, 0.62], [0.75, 0.58], [-0.42, 0.8], [0.45, 0.84]],
    echo: [[-0.6, 0.38], [0.62, 0.42], [0, 0.82]],
    network: [[-0.7, 0.3], [0.1, 0.5], [0.75, 0.32], [-0.2, 0.75], [0.55, 0.8]],
    default: [[0, 0.32], [-0.85, 0.16], [0.8, 0.48], [-0.42, 0.7], [0.45, 0.76]]
  };
  const pos = layoutsBy[motif] || layoutsBy.default;
  const mainIdx = motif === 'flow' ? 3 : (motif === 'horizon' ? 0 : 0);
  const blocks = pos.map(([u, d], i) => {
    const isMain = i === mainIdx;
    const h = (isMain ? (motif === 'layers' ? 1.15 : 0.85) : 0.3 + r() * 0.4);
    const w = isMain ? 0.5 : 0.28 + r() * 0.18;
    return { u, d, h, w, isMain };
  }).sort((a, b) => b.d - a.d);

  const blockGeom = b => {
    const p = proj(b.u, b.d);
    const W = b.w * span * p.k, H = b.h * groundH * p.k * 0.62;
    const x0 = p.x - W / 2, x1 = p.x + W / 2, yb = p.y, yt = p.y - H;
    const depth = 0.16; // recul de la face arrière vers le point de fuite
    const back = (x, y) => ({ x: x + (vp.x - x) * depth, y: y + (hy - y) * depth });
    return { p, W, H, x0, x1, yb, yt, back };
  };

  // parcours au sol selon le sens du texte
  const ground = (u, d) => proj(u, d);
  ctx.save();
  ctx.strokeStyle = P.accent; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  if (motif === 'loop' || motif === 'orbit') {
    const c = blocks.find(b => b.isMain);
    const rings = motif === 'orbit' ? [0.55, 0.9] : [0.62];
    rings.forEach((rr, ri) => {
      dash(ctx, ri ? [3, 9] : [10, 8]);
      ctx.beginPath();
      for (let a = 0; a <= 64; a++) {
        const t = (a / 64) * Math.PI * 2;
        const q = ground(c.u + Math.cos(t) * rr, Math.min(0.97, Math.max(0, c.d + Math.sin(t) * rr * 0.24)));
        if (a === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    });
    dash(ctx, []);
    if (motif === 'loop') {
      [0.2, 1.75, 3.3, 4.85].forEach(t => {
        const q = ground(c.u + Math.cos(t) * 0.62, c.d + Math.sin(t) * 0.62 * 0.24);
        const q2 = ground(c.u + Math.cos(t + 0.08) * 0.62, c.d + Math.sin(t + 0.08) * 0.62 * 0.24);
        arrowHead(ctx, q2.x, q2.y, Math.atan2(q2.y - q.y, q2.x - q.x), 11, P.accent, 2.2);
      });
    }
  } else if (motif === 'horizon') {
    ctx.strokeStyle = P.line; ctx.lineWidth = 1.4;
    [-0.18, 0.18].forEach(u => { const a = ground(u, 0), b = ground(0, 1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
    ctx.strokeStyle = P.accent; dash(ctx, [12, 12]); ctx.lineWidth = 2.2;
    const a = ground(0, 0), b = ground(0, 0.97); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); dash(ctx, []);
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = k === 0 ? P.accent : rgba(P.ink, 0.28 - k * 0.05); ctx.lineWidth = k === 0 ? 1.8 : 1.1;
      ctx.beginPath(); ctx.arc(vp.x, hy, F.h * (0.12 + k * 0.07), Math.PI, 0); ctx.stroke();
    }
  } else if (motif === 'guard') {
    const c = blocks.find(b => b.isMain);
    dash(ctx, [7, 7]);
    const pts = [[c.u - 0.42, c.d - 0.22], [c.u + 0.42, c.d - 0.22], [c.u + 0.42, c.d + 0.2], [c.u - 0.42, c.d + 0.2]].map(([u, d]) => ground(u, Math.max(0, d)));
    ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.stroke();
    dash(ctx, []);
    pts.forEach(q => { ctx.fillStyle = P.accent; ctx.fillRect(q.x - 3, q.y - 14, 6, 14); });
  } else {
    // flux, réseau, écho, couches : liaisons au sol entre les volumes
    const order = blocks.slice().sort((a, b) => a.u - b.u);
    const links = motif === 'network'
      ? order.flatMap((a, i) => order.slice(i + 1).filter(b => Math.hypot(a.u - b.u, a.d - b.d) < 0.95).map(b => [a, b]))
      : order.slice(1).map((b, i) => [order[i], b]);
    dash(ctx, [10, 9]);
    links.forEach(([a, b]) => {
      const qa = ground(a.u, a.d), qb = ground(b.u, b.d);
      ctx.beginPath(); ctx.moveTo(qa.x, qa.y);
      bez(ctx, qa.x, qa.y + (bottom - hy) * 0.08, qb.x, qb.y + (bottom - hy) * 0.08, qb.x, qb.y);
      ctx.stroke();
    });
    dash(ctx, []);
    if (motif === 'flow') {
      const last = order[order.length - 1];
      const q = ground(last.u, last.d);
      arrowHead(ctx, q.x, q.y, -0.25, 12, P.accent, 2.2);
    }
  }
  ctx.restore();

  // volumes (du plus lointain au plus proche) : face avant, face latérale vers le centre, toit
  for (const b of blocks) {
    const g = blockGeom(b);
    const side = g.p.x < vp.x ? 'right' : 'left';
    const ex = side === 'right' ? g.x1 : g.x0;
    const bt = g.back(ex, g.yt), bb = g.back(ex, g.yb);
    const t0 = g.back(g.x0, g.yt), t1 = g.back(g.x1, g.yt);
    ctx.lineWidth = b.isMain ? 1.6 : 1.1;
    ctx.strokeStyle = b.isMain ? rgba(P.ink, P.night ? 0.72 : 0.85) : P.line;
    // côté
    ctx.beginPath(); ctx.moveTo(ex, g.yt); ctx.lineTo(bt.x, bt.y); ctx.lineTo(bb.x, bb.y); ctx.lineTo(ex, g.yb); ctx.closePath();
    ctx.fillStyle = P.side; ctx.fill(); ctx.stroke();
    // toit
    ctx.beginPath(); ctx.moveTo(g.x0, g.yt); ctx.lineTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y); ctx.lineTo(g.x1, g.yt); ctx.closePath();
    ctx.fillStyle = P.top; ctx.fill(); ctx.stroke();
    // face avant + niveaux
    ctx.fillStyle = P.fill; ctx.fillRect(g.x0, g.yt, g.W, g.H); ctx.strokeRect(g.x0, g.yt, g.W, g.H);
    const floors = Math.max(2, Math.round(g.H / Math.max(10, g.W * 0.16)));
    ctx.strokeStyle = b.isMain ? rgba(P.ink, 0.28) : P.faint; ctx.lineWidth = 1;
    for (let f = 1; f < floors; f++) {
      const y = g.yt + (g.H * f) / floors;
      ctx.beginPath(); ctx.moveTo(g.x0 + g.W * 0.08, y); ctx.lineTo(g.x1 - g.W * 0.08, y); ctx.stroke();
    }
    if (b.isMain && spec.motif === 'layers') {
      ctx.strokeStyle = P.accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(g.x0, g.yt + g.H / floors); ctx.lineTo(g.x1, g.yt + g.H / floors); ctx.stroke();
    }
    b.g = g;
  }
  // écho : ondes entre les deux volumes principaux
  if (motif === 'echo' && blocks.length >= 2) {
    const [a, b2] = blocks.filter(x => x.d < 0.6).slice(0, 2);
    if (a?.g && b2?.g) {
      const pa = { x: a.g.p.x, y: a.g.yt }, pb = { x: b2.g.p.x, y: b2.g.yt };
      const mx = (pa.x + pb.x) / 2, my = Math.min(pa.y, pb.y) - F.h * 0.12;
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = k ? rgba(P.ink, 0.25) : P.accent; ctx.lineWidth = k ? 1.1 : 2;
        dash(ctx, k ? [3, 7] : []);
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y - 6); ctx.quadraticCurveTo(mx, my - k * 22, pb.x, pb.y - 6); ctx.stroke();
      }
      dash(ctx, []);
    }
  }
  // repère : pastille avec l'icône du sens de la slide, au-dessus du volume principal
  const main = blocks.find(b => b.isMain);
  if (main?.g) {
    const R = Math.max(20, Math.min(F.w, F.h) * 0.085);
    const cx = main.g.p.x, cy = Math.max(box.y + R + 18, main.g.yt - R * 1.9);
    ctx.strokeStyle = P.accent; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(cx, cy + R); ctx.lineTo(cx, main.g.yt - 4); ctx.stroke();
    circle(ctx, cx, main.g.yt - 4, 3.5); ctx.fillStyle = P.accent; ctx.fill();
    circle(ctx, cx, cy, R); ctx.fillStyle = P.paper || P.fill; ctx.fill();
    ctx.lineWidth = 1.8; ctx.strokeStyle = P.accent; ctx.stroke();
    if (spec.icon) strokeIcon(ctx, spec.icon, cx, cy, R * 1.15, P.ink, Math.max(1.6, R * 0.05));
    else { circle(ctx, cx, cy, R * 0.22); ctx.fillStyle = P.accent; ctx.fill(); }
  }
  // cadre de plan : filet intérieur et repères d'angle
  if (mode === 'panel') {
    const m = Math.max(14, Math.min(box.w, box.h) * 0.035), L = m * 1.3;
    ctx.strokeStyle = rgba(P.ink, P.night ? 0.24 : (P.dark ? 0.35 : 0.4)); ctx.lineWidth = 1.2;
    [[box.x + m, box.y + m, 1, 1], [box.x + box.w - m, box.y + m, -1, 1], [box.x + box.w - m, bottom - m, -1, -1], [box.x + m, bottom - m, 1, -1]].forEach(([x, y, sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y); ctx.stroke();
    });
    if (P.night) {
      const v = ctx.createRadialGradient(box.x + box.w / 2, box.y + box.h * 0.45, Math.min(box.w, box.h) * 0.3, box.x + box.w / 2, box.y + box.h * 0.45, Math.hypot(box.w, box.h) * 0.62);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = v; ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    if (onDark) {
      const v = ctx.createLinearGradient(0, box.y, 0, bottom);
      v.addColorStop(0, 'rgba(0,0,0,0.25)'); v.addColorStop(0.5, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.fillStyle = v; ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    grain(ctx, box.x, box.y, box.w, box.h, 0.04);
  }
  ctx.restore();
  return true;
}

/* ---------- Famille « Typographique » : spécimen du mot clé de la slide ---------- */

function drawGlyphVisual(ctx, box, spec, T, opts, mode) {
  const bg = T.bg || '#0b0b0a';
  const darkSlide = lum(bg) < 0.2;
  const panel = mode === 'panel';
  const base = panel ? (darkSlide ? mix(bg, T.ink || '#ffffff', 0.04) : (T.darkBar || T.ink || '#111111')) : null;
  const ink = panel ? (darkSlide ? (T.ink || '#ece8e1') : '#ffffff') : (T.ink || '#111111');
  const accent = panel && !darkSlide ? mix(T.accent, '#ffffff', 0.3) : (T.accent || '#b9a27a');
  const F = opts.focus || box;
  ctx.save();
  ctx.beginPath();
  if (opts.radius_px && ctx.roundRect) ctx.roundRect(box.x, box.y, box.w, box.h, opts.radius_px);
  else ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  if (base) { ctx.fillStyle = base; ctx.fillRect(box.x, box.y, box.w, box.h); }

  const word = String(spec.word || '').trim() || '?';
  const padX = F.w * 0.06;
  // place réservée à la pastille de l'icône, au bout de la ligne de base
  const iconRoom = spec.icon ? Math.min(F.h * 0.2, F.w * 0.12) : 0;
  const maxW = F.w - padX * 2 - iconRoom;
  let size = Math.min(F.h * 0.62, 420);
  ctx.font = `400 ${size}px "Instrument Serif", Georgia, serif`;
  let w = ctx.measureText(word).width;
  if (w > maxW) { size = Math.max(28, size * maxW / w); ctx.font = `400 ${size}px "Instrument Serif", Georgia, serif`; w = ctx.measureText(word).width; }
  const baseY = F.y + F.h * 0.5 + size * 0.3;
  const x0 = F.x + (F.w - w - iconRoom) / 2;
  // lignes de spécimen : capitales, hauteur d'x, ligne de base, jambage
  const guides = [[-0.72, 0.12, [2, 8]], [-0.47, 0.12, [2, 8]], [0, 0.5, []], [0.22, 0.1, [2, 8]]];
  guides.forEach(([k, a, d]) => {
    ctx.strokeStyle = k === 0 ? rgba(accent, 0.7) : rgba(ink, a); ctx.lineWidth = k === 0 ? 1.4 : 1;
    dash(ctx, d);
    const y = Math.round(baseY + k * size) + 0.5;
    ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke();
  });
  dash(ctx, []);
  // mot au trait, première lettre pleine (accent discret)
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineWidth = Math.max(1, size / 170);
  ctx.strokeStyle = rgba(ink, 0.78);
  ctx.strokeText(word, x0, baseY);
  const first = word.charAt(0);
  ctx.fillStyle = rgba(accent, 0.9);
  ctx.fillText(first, x0, baseY);
  // repères de chasse : traits verticaux aux bords du mot
  ctx.strokeStyle = rgba(ink, 0.22); ctx.lineWidth = 1;
  [x0, x0 + w].forEach(x => { ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, baseY - size * 0.86); ctx.lineTo(Math.round(x) + 0.5, baseY + size * 0.3); ctx.stroke(); });
  // icône du sens, en petit, au bout de la ligne de base
  if (spec.icon) {
    const s2 = Math.max(18, Math.min(size * 0.34, iconRoom * 0.62));
    const ix = x0 + w + iconRoom * 0.55;
    circle(ctx, ix, baseY - s2 * 0.62, s2 * 0.66);
    ctx.fillStyle = base || bg; ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.9); ctx.lineWidth = 1.3; ctx.stroke();
    strokeIcon(ctx, spec.icon, ix, baseY - s2 * 0.62, s2 * 0.78, ink, Math.max(1.4, s2 * 0.045));
  }
  if (panel) grain(ctx, box.x, box.y, box.w, box.h, 0.05);
  ctx.restore();
  return true;
}

/**
 * Dessine un visuel génératif dans `box`, composition centrée dans `focus` (zone libre de texte).
 * La famille dépend de la direction créative (voir genvisual.js) : symbole, architecture ou typographie.
 * @param {{icon?:string, motif?:string, seed?:number, family?:string, word?:string}} spec
 */
export function drawGenerativeVisual(ctx, box, spec = {}, T = {}, opts = {}) {
  const mode = opts.mode === 'emblem' ? 'emblem' : 'panel';
  if (spec.family === 'real') return drawPlanVisual(ctx, box, spec, T, opts, mode);
  if (spec.family === 'typo') return drawGlyphVisual(ctx, box, spec, T, opts, mode);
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
