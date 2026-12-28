/* High-fidelity Canvas 2D renderer for Studio Exécutif PWA.
 * 6 curated editorial themes + 11 visual/shape layouts + 4:5 & 16:9 support.
 */

import { computeSlideLayout } from './engine/layout.js';
import { isDuplicateCaption } from './engine/semantic.js';

export const THEMES = {
  executif:  { label: 'Exécutif sobre',       bg: '#0b0b0a', surface: '#121210', soft: '#161614', ink: '#ece8e1', muted: '#b9b5ae', secondary: '#86827b', line: '#2b2a27', accent: '#b9a27a', accentAlt: '#a9b4c2', accentLight: '#b9a27a', darkBar: '#0b0b0a', darkText: '#ece8e1', pastels: ['#141412', '#141412', '#141412', '#141412'], pills: ['#1f1e1b', '#1f1e1b', '#1f1e1b', '#1f1e1b'], isExec: true },
  ivory:     { label: 'Ivoire & Bleu nuit',   bg: '#FAF7F2', surface: '#FFFFFF', soft: '#F1ECE2', ink: '#0A1130', muted: '#5B647A', accent: '#155EEF', accentLight: '#60A5FA', darkBar: '#0A1130', darkText: '#FFFFFF', pastels: ['#FFF4EC', '#EEF9F4', '#EFF6FF', '#F5F0FF'], pills: ['#FDE6D4', '#D5F0E3', '#DBEAFE', '#E9D5FF'] },
  pure:      { label: 'Blanc & Électrique',   bg: '#FFFFFF', surface: '#F8FAFC', soft: '#F1F5F9', ink: '#0B132B', muted: '#64748B', accent: '#1D5BFF', accentLight: '#60A5FA', darkBar: '#0B132B', darkText: '#FFFFFF', pastels: ['#EFF6FF', '#F0FDF4', '#FEF3C7', '#F5F3FF'], pills: ['#DBEAFE', '#DCFCE7', '#FDE68A', '#EDE9FE'] },
  night:     { label: 'Nuit Exécutive',       bg: '#0B1120', surface: '#162033', soft: '#1E293B', ink: '#F8FAFC', muted: '#94A3B8', accent: '#38BDF8', accentLight: '#7DD3FC', darkBar: '#1E293B', darkText: '#FFFFFF', pastels: ['#16243D', '#122B29', '#2A1F3D', '#2E2218'], pills: ['#1E3A5F', '#164E3B', '#3B2560', '#4A311D'] },
  gold:      { label: 'Carbone & Or',         bg: '#121214', surface: '#1C1C20', soft: '#26262B', ink: '#F9F6F0', muted: '#A8A29E', accent: '#D97706', accentLight: '#FBBF24', darkBar: '#1E1B18', darkText: '#F9F6F0', pastels: ['#241F17', '#1E2421', '#221E29', '#291E1C'], pills: ['#453214', '#1F3A2E', '#36274A', '#472822'] },
  terracotta:{ label: 'Sable & Terracotta',   bg: '#FBF6EE', surface: '#FFFFFF', soft: '#F2E7D8', ink: '#1C1917', muted: '#57534E', accent: '#C2410C', accentLight: '#FDBA74', darkBar: '#1C1917', darkText: '#FFFFFF', pastels: ['#FFF1E6', '#F5F0E6', '#FEF3C7', '#FDECE8'], pills: ['#FED7AA', '#E7D8C5', '#FDE68A', '#FECACA'] },
  forest:    { label: 'Vert Stratégie',       bg: '#F5F8F6', surface: '#FFFFFF', soft: '#E6EFEA', ink: '#0F241D', muted: '#466157', accent: '#15803D', accentLight: '#86EFAC', darkBar: '#0F241D', darkText: '#FFFFFF', pastels: ['#ECFDF5', '#F0F9FF', '#FEF9C3', '#F3F4F6'], pills: ['#D1FAE5', '#E0F2FE', '#FEF08A', '#E5E7EB'] },
  bordeaux:  { label: 'Bordeaux Éditorial',   bg: '#FBF7F8', surface: '#FFFFFF', soft: '#F2E6E9', ink: '#1F1215', muted: '#6B5A5E', accent: '#9F1239', accentLight: '#FDA4AF', darkBar: '#2A1219', darkText: '#FFFFFF', pastels: ['#FFF1F2', '#FEF3C7', '#F5F3FF', '#F3F4F6'], pills: ['#FFE4E6', '#FDE68A', '#EDE9FE', '#E5E7EB'] },
  ocean:     { label: 'Océan & Corail',       bg: '#F2F7FB', surface: '#FFFFFF', soft: '#E2EDF6', ink: '#0B2545', muted: '#4E6B8A', accent: '#E11D48', accentLight: '#FB7185', darkBar: '#0B2545', darkText: '#FFFFFF', pastels: ['#FFF1F2', '#E0F2FE', '#FEF3C7', '#ECFDF5'], pills: ['#FFE4E6', '#BAE6FD', '#FDE68A', '#D1FAE5'] },
  lavender:  { label: 'Studio Lavande',       bg: '#F7F5FF', surface: '#FFFFFF', soft: '#ECE7FE', ink: '#1E1B4B', muted: '#5B568A', accent: '#6D28D9', accentLight: '#C4B5FD', darkBar: '#1E1B4B', darkText: '#FFFFFF', pastels: ['#F5F3FF', '#EFF6FF', '#FDF2F8', '#ECFDF5'], pills: ['#DDD6FE', '#DBEAFE', '#FCE7F3', '#D1FAE5'] },
  sage:      { label: 'Sauge & Crème',        bg: '#F6F7F2', surface: '#FFFFFF', soft: '#E8ECE0', ink: '#1E2923', muted: '#55665C', accent: '#4D7C0F', accentLight: '#BEF264', darkBar: '#1E2923', darkText: '#FFFFFF', pastels: ['#F7FEE7', '#FEFCE8', '#F0FDF4', '#F5F5F4'], pills: ['#ECFCCB', '#FEF08A', '#DCFCE7', '#E7E5E4'] }
};

export const VISUAL_STYLES = [
  { id: 'editorial', label: 'Éditorial' },
  { id: 'magazine',  label: 'Magazine' },
  { id: 'neon',      label: 'Tech / Halo' },
  { id: 'bauhaus',   label: 'Géométrique' },
  { id: 'glass',     label: 'Organique' },
  { id: 'luxe',      label: 'Minimal Luxe' }
];

export const FONT_STYLES = [
  { id: 'serif-exec', label: 'Sérif Exécutif', titleFont: '"Instrument Serif", Georgia, serif', titleWeight: 400, uppercase: false },
  { id: 'modern',     label: 'Moderne',        titleFont: 'Inter, sans-serif', titleWeight: 800, uppercase: false },
  { id: 'editorial',  label: 'Éditorial',      titleFont: '"Playfair Display", Georgia, "Times New Roman", serif', titleWeight: 600, uppercase: false },
  { id: 'tech',       label: 'Tech Mono',      titleFont: 'ui-monospace, SFMono-Regular, Menlo, monospace', titleWeight: 700, uppercase: false },
  { id: 'impact',     label: 'Impact',         titleFont: 'Inter, sans-serif', titleWeight: 800, uppercase: true }
];

export const BG_TEXTURES = [
  { id: 'solid',    label: 'Uni' },
  { id: 'gradient', label: 'Dégradé' },
  { id: 'dots',     label: 'Points' },
  { id: 'grid',     label: 'Grille' },
  { id: 'halo',     label: 'Halo doux' }
];

export const CORNER_STYLES = [
  { id: 'sharp',    label: 'Carré',     r: 0 },
  { id: 'balanced', label: 'Équilibré', r: 18 },
  { id: 'round',    label: 'Arrondi',   r: 34 }
];

export const SLIDE_KINDS = [
  { id: 'cover',       label: 'Couverture (Glissez →)' },
  { id: 'photo',       label: 'Visuel bord-à-bord + Thèse' },
  { id: 'photo-round', label: 'Image et texte côte à côte' },
  { id: 'typo',        label: 'Typographie monumentale' },
  { id: 'radar',       label: 'Radar / Araignée (5 axes)' },
  { id: 'bar',         label: 'Graphique Barres' },
  { id: 'line',        label: 'Courbe / Tendance' },
  { id: 'donut',       label: 'Anneau / Répartition' },
  { id: 'split',       label: 'Diptyque Avant / Après' },
  { id: 'metrics',     label: 'Chiffres clés + Visuel' },
  { id: 'cycle',       label: 'Schéma Cycle (4 étapes)' },
  { id: 'timeline',    label: 'Frise / Étapes (1 → 4)' },
  { id: 'pillars',     label: '4 Piliers' },
  { id: 'quote',       label: 'Citation grand format' },
  { id: 'infographic', label: 'Infographie 4 colonnes' },
  { id: 'closing',     label: 'Clôture & Appel à l’action' }
];

const IMG_CACHE_MAX = 15;
const imgCache = new Map();

function fnv1aKey(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}_${str.length}`;
}

export function clearImgCache() {
  imgCache.clear();
}

function loadImg(src) {
  if (!src) return Promise.resolve(null);
  const key = fnv1aKey(String(src));
  if (imgCache.has(key)) {
    const val = imgCache.get(key);
    imgCache.delete(key);
    imgCache.set(key, val);
    return val;
  }
  const p = new Promise(resolve => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => {
      imgCache.delete(key);
      resolve(null);
    };
    im.src = src;
  });
  if (imgCache.size >= IMG_CACHE_MAX) {
    const oldest = imgCache.keys().next().value;
    if (oldest !== undefined) imgCache.delete(oldest);
  }
  imgCache.set(key, p);
  return p;
}

function contrastText(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#FFFFFF';
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.42 ? '#0A1130' : '#FFFFFF';
}

function wrapTextInfo(ctx, text, maxW, maxLines = 4) {
  const paragraphs = String(text || '').split(/\n/);
  const out = [];
  let truncated = false;
  for (const para of paragraphs) {
    const cleanPara = para
      .replace(/[ \t]+/g, ' ')
      .trim()
      .replace(/ ([?!:;»])/g, '\u00A0$1')
      .replace(/([«]) /g, '$1\u00A0');
    const words = cleanPara.split(' ').filter(Boolean);
    if (!words.length) continue;
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (line && ctx.measureText(test).width > maxW) {
        out.push(line);
        line = w;
        if (out.length === maxLines) { truncated = true; return { lines: out, truncated }; }
      } else {
        line = test;
      }
    }
    if (line) {
      if (out.length === maxLines) { truncated = true; return { lines: out, truncated }; }
      out.push(line);
    }
  }
  return { lines: out, truncated };
}

function wrapText(ctx, text, maxW, maxLines = 4) {
  return wrapTextInfo(ctx, text, maxW, maxLines).lines;
}

function fitTitle(ctx, text, maxW, maxLines, startSize, minSize = 22, fontFamily = 'Inter, sans-serif', uppercase = false, fontWeight = 800) {
  const raw = uppercase ? String(text || '').toUpperCase() : String(text || '');
  const floorSize = Math.min(minSize, 24);
  let size = uppercase ? Math.round(startSize * 0.88) : startSize;
  ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
  let res = wrapTextInfo(ctx, raw, maxW, maxLines);
  while (size > floorSize && (res.truncated || res.lines.some(l => ctx.measureText(l).width > maxW))) {
    size -= 4;
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    res = wrapTextInfo(ctx, raw, maxW, maxLines);
  }
  if (res.truncated) {
    // Jamais de texte coupé : autorise des lignes supplémentaires plutôt que tronquer
    res = wrapTextInfo(ctx, raw, maxW, maxLines + 4);
  }
  return { size, lines: res.lines };
}

function fitBodyText(ctx, text, maxW, maxH, startSize, minSize = 18, fontPrefix = '400', fontFamily = 'Inter, sans-serif', lineRatio = 1.38) {
  const raw = String(text || '').trim();
  if (!raw) return { size: startSize, lines: [], lineHeight: Math.round(startSize * lineRatio) };
  let size = startSize;
  while (size >= minSize) {
    ctx.font = `${fontPrefix} ${size}px ${fontFamily}`;
    const lh = Math.round(size * lineRatio);
    const maxLines = Math.max(2, Math.floor(maxH / lh));
    const res = wrapTextInfo(ctx, raw, maxW, maxLines);
    if (!res.truncated) return { size, lines: res.lines, lineHeight: lh };
    size -= 2;
  }
  ctx.font = `${fontPrefix} ${minSize}px ${fontFamily}`;
  const lh = Math.round(minSize * lineRatio);
  return { size: minSize, lines: wrapText(ctx, raw, maxW, 10), lineHeight: lh };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawCoverImage(ctx, img, x, y, w, h, radius = 0, focal = { fx: 0.5, fy: 0.5 }) {
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / nw, h / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  const fx = Math.max(0, Math.min(1, typeof focal?.fx === 'number' ? focal.fx : 0.5));
  const fy = Math.max(0, Math.min(1, typeof focal?.fy === 'number' ? focal.fy : 0.5));
  const ox = Math.min(0, Math.max(w - dw, w * 0.5 - dw * fx));
  const oy = Math.min(0, Math.max(h - dh, h * 0.5 - dh * fy));
  ctx.drawImage(img, x + ox, y + oy, dw, dh);
  ctx.restore();
}

function drawCycleDiagram(ctx, x, y, w, h, T, steps = null) {
  const exec = !!T.isExec;
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  } else {
    ctx.fillStyle = T.surface;
    ctx.fillRect(x, y, w, h);
  }
  const labels = (Array.isArray(steps) && steps.length >= 3
    ? steps.slice(0, 4).map(s => String(s).split('|')[0].trim())
    : ['Planifier', 'Agir', 'Vérifier', 'Corriger']);
  const cx = x + w / 2, cy = y + h * 0.45;
  const r = Math.min(w, h) * 0.16;
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - r, cy - r * 0.72, r * 2, r * 1.44);
  } else {
    ctx.fillStyle = T.darkBar;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = T.darkText;
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(r * 0.28)}px Inter, sans-serif`;
  ctx.fillText('Objectif', cx, cy - 4);
  ctx.font = `500 ${Math.round(r * 0.21)}px Inter, sans-serif`;
  ctx.fillText('de la mission', cx, cy + r * 0.25);

  ctx.fillStyle = T.ink;
  ctx.font = `800 ${Math.round(r * 0.28)}px Inter, sans-serif`;
  if (labels.length === 4) {
    ctx.fillText(labels[0], cx, cy - r - r * 0.72, w * 0.44);
    ctx.fillText(labels[1], cx + r + r * 1.25, cy + 8, w * 0.3);
    ctx.fillText(labels[2], cx, cy + r + r * 0.85, w * 0.44);
    ctx.fillText(labels[3], cx - r - r * 1.25, cy + 8, w * 0.3);
  } else {
    const arLbl = r * 2.05;
    labels.forEach((lbl, i) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / labels.length;
      ctx.fillText(lbl, cx + Math.cos(ang) * arLbl, cy + Math.sin(ang) * arLbl + 8, w * 0.34);
    });
  }

  ctx.strokeStyle = T.accent;
  ctx.lineWidth = exec ? 1.5 : Math.max(5, r * 0.07);
  ctx.lineCap = exec ? 'butt' : 'round';
  const ar = r * 1.5;
  const arcSegs = labels.length === 3
    ? [[-1.1, -0.15], [0.95, 1.9], [3.05, 4.0]]
    : [[-1.1, -0.35], [0.35, 1.1], [2.0, 2.75], [3.5, 4.25]];
  arcSegs.forEach(([a1, a2]) => {
    ctx.beginPath(); ctx.arc(cx, cy, ar, a1, a2); ctx.stroke();
  });

  const pw = Math.min(w * 0.64, 620), ph = Math.min(68, h * 0.11);
  const px = cx - pw / 2, py = y + h - ph - 20;
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    ctx.fillStyle = T.accent;
  } else {
    ctx.fillStyle = T.darkBar;
    roundRect(ctx, px, py, pw, ph, ph / 2); ctx.fill();
    ctx.fillStyle = T.darkText;
  }
  ctx.font = `700 ${Math.round(ph * 0.40)}px Inter, sans-serif`;
  ctx.fillText('Boucle continue sous contrôle humain', cx, py + ph * 0.65, pw - 36);
  ctx.textAlign = 'left';
}

function drawTimeline(ctx, x, y, w, h, pillars, T) {
  const exec = !!T.isExec;
  const items = (pillars && pillars.length ? pillars : [
    'Étape 1 | Clarifier l’objectif',
    'Étape 2 | Structurer les preuves',
    'Étape 3 | Déployer simplement',
    'Étape 4 | Mesurer l’impact'
  ]).slice(0, 4);
  const pad = Math.round(w * 0.055);
  const rowH = (h - 40) / items.length;
  const lineX = x + pad + 26;

  ctx.strokeStyle = T.accent;
  ctx.lineWidth = exec ? 1 : 5;
  ctx.beginPath();
  ctx.moveTo(lineX, y + 48);
  ctx.lineTo(lineX, y + 48 + (items.length - 1) * rowH);
  ctx.stroke();

  items.forEach((raw, i) => {
    const [head, desc] = String(raw).split('|').map(s => s.trim());
    const cy = y + 20 + i * rowH;
    if (exec) {
      ctx.fillStyle = T.bg;
      ctx.fillRect(lineX - 20, cy + 8, 40, 40);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(lineX - 20 + 0.5, cy + 8.5, 39, 39);
      ctx.fillStyle = T.accent;
    } else {
      ctx.fillStyle = T.accent;
      ctx.beginPath(); ctx.arc(lineX, cy + 28, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = contrastText(T.accent);
    }
    ctx.font = '800 22px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), lineX, cy + 36);
    ctx.textAlign = 'left';

    const cardX = lineX + 44, cardW = w - (cardX - x) - pad;
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(cardX + 0.5, cy + 0.5, cardW - 1, rowH - 19);
    } else {
      ctx.fillStyle = T.pastels[i % 4];
      roundRect(ctx, cardX, cy, cardW, rowH - 18, 20); ctx.fill();
    }
    ctx.fillStyle = T.ink;
    ctx.font = '800 28px Inter, sans-serif';
    ctx.fillText(head || `Étape ${i + 1}`, cardX + 24, cy + 44, cardW - 48);
    if (desc) {
      ctx.fillStyle = T.muted;
      ctx.font = '500 22px Inter, sans-serif';
      wrapText(ctx, desc, cardW - 48, 2).forEach((l, k) => ctx.fillText(l, cardX + 24, cy + 80 + k * 28));
    }
  });
}

function drawSplitCompare(ctx, x, y, w, h, slide, T) {
  const exec = !!T.isExec;
  const pad = Math.round(w * 0.055), gap = 22;
  const cw = (w - pad * 2 - gap) / 2;
  const [lH, lS] = (slide.leftCol || 'Avant | Processus manuel et chronophage').split('|').map(s => s.trim());
  const [rH, rS] = (slide.rightCol || 'Après | Exécution rapide et fiable').split('|').map(s => s.trim());

  // Left card
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + pad + 0.5, y + 10.5, cw - 1, h - 21);
  } else {
    ctx.fillStyle = T.soft;
    roundRect(ctx, x + pad, y + 10, cw, h - 20, 26); ctx.fill();
  }
  ctx.fillStyle = exec ? (T.secondary || T.muted) : T.muted;
  ctx.font = '800 24px Inter, sans-serif';
  ctx.fillText('AVANT', x + pad + 32, y + 66);
  ctx.fillStyle = T.ink;
  ctx.font = '800 42px Inter, sans-serif';
  wrapText(ctx, lH || 'Sans méthode', cw - 64, 3).forEach((l, k) => ctx.fillText(l, x + pad + 32, y + 140 + k * 52));
  if (lS) {
    ctx.fillStyle = T.muted;
    ctx.font = '500 26px Inter, sans-serif';
    wrapText(ctx, lS, cw - 64, 5).forEach((l, k) => ctx.fillText(l, x + pad + 32, y + 320 + k * 36));
  }

  // Right card
  const rx = x + pad + cw + gap;
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, y + 10.5, cw - 1, h - 21);
    ctx.strokeStyle = T.accent;
    ctx.beginPath(); ctx.moveTo(rx + 32, y + 82.5); ctx.lineTo(rx + 96, y + 82.5); ctx.stroke();
  } else {
    ctx.fillStyle = T.darkBar;
    roundRect(ctx, rx, y + 10, cw, h - 20, 26); ctx.fill();
  }
  ctx.fillStyle = exec ? T.accent : T.accentLight;
  ctx.font = '800 24px Inter, sans-serif';
  ctx.fillText('APRÈS', rx + 32, y + 66);
  ctx.fillStyle = exec ? T.ink : T.darkText;
  ctx.font = '800 42px Inter, sans-serif';
  wrapText(ctx, rH || 'Avec méthode', cw - 64, 3).forEach((l, k) => ctx.fillText(l, rx + 32, y + 140 + k * 52));
  if (rS) {
    ctx.fillStyle = exec ? T.muted : '#CBD5E1';
    ctx.font = '500 26px Inter, sans-serif';
    wrapText(ctx, rS, cw - 64, 5).forEach((l, k) => ctx.fillText(l, rx + 32, y + 320 + k * 36));
  }
}

function drawQuoteStage(ctx, x, y, w, h, slide, T) {
  const exec = !!T.isExec;
  const pad = Math.round(w * 0.055);
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + pad + 0.5, y + 20.5, w - pad * 2 - 1, h - 41);
  } else {
    ctx.fillStyle = T.darkBar;
    roundRect(ctx, x + pad, y + 20, w - pad * 2, h - 40, 32); ctx.fill();
  }
  ctx.fillStyle = exec ? T.accent : T.accentLight;
  ctx.font = '800 110px Inter, sans-serif';
  ctx.fillText('“', x + pad + 44, y + 135);
  ctx.fillStyle = exec ? T.ink : T.darkText;
  const ft = fitTitle(ctx, slide.quote || slide.caption || slide.title || '', w - pad * 2 - 110, 5, 48, 30);
  ft.lines.forEach((l, k) => ctx.fillText(l, x + pad + 54, y + 205 + k * (ft.size * 1.25)));
  if (exec) {
    ctx.strokeStyle = T.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + pad + 54, y + h - 102); ctx.lineTo(x + pad + 142, y + h - 102); ctx.stroke();
  } else {
    ctx.fillStyle = T.accentLight;
    ctx.fillRect(x + pad + 54, y + h - 104, 88, 6);
  }
}

function drawPillarsGrid(ctx, x, y, w, h, pillars, T) {
  const exec = !!T.isExec;
  const items = (pillars && pillars.length ? pillars : [
    'Clarté | Un message par page',
    'Preuve | Un chiffre ou un exemple',
    'Contraste | Avant / Après immédiat',
    'Action | Une question ouverte'
  ]).slice(0, 4);
  const pad = Math.round(w * 0.05), gap = 20;
  const isThree = items.length === 3;
  const colsCount = isThree ? 3 : 2;
  const cw = (w - pad * 2 - gap * (colsCount - 1)) / colsCount;
  const ch = isThree ? (h - 24) : ((h - 24 - gap) / 2);
  items.forEach((raw, i) => {
    const [head, desc] = String(raw).split('|').map(s => s.trim());
    const cx = x + pad + (i % colsCount) * (cw + gap);
    const cy = y + 12 + (isThree ? 0 : Math.floor(i / 2) * (ch + gap));
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1);
      ctx.strokeStyle = T.accent;
      ctx.strokeRect(cx + 24.5, cy + 22.5, 36, 36);
      ctx.fillStyle = T.accent;
      ctx.font = '700 20px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), cx + 42, cy + 48);
      ctx.textAlign = 'left';
    } else {
      ctx.fillStyle = T.pastels[i % 4];
      roundRect(ctx, cx, cy, cw, ch, 20); ctx.fill();
      ctx.strokeStyle = T.line || 'rgba(10,17,48,0.08)';
      ctx.lineWidth = 1;
      roundRect(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 20); ctx.stroke();
      ctx.fillStyle = T.accent;
      ctx.beginPath(); ctx.arc(cx + 38, cy + 40, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = contrastText(T.accent);
      ctx.font = '800 20px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), cx + 38, cy + 47);
      ctx.textAlign = 'left';
    }
    const textMaxW = cw - 40;
    ctx.fillStyle = T.ink;
    ctx.font = `800 ${isThree ? 24 : 28}px Inter, sans-serif`;
    const hl = wrapText(ctx, head || '', textMaxW, isThree ? 5 : 2);
    hl.forEach((l, k) => ctx.fillText(l, cx + 20, cy + 104 + k * (isThree ? 32 : 34), textMaxW));
    if (desc) {
      ctx.fillStyle = T.muted;
      ctx.font = `500 ${isThree ? 20 : 22}px Inter, sans-serif`;
      const dl = wrapText(ctx, desc, textMaxW, 4);
      dl.forEach((l, k) => ctx.fillText(l, cx + 20, cy + 150 + (hl.length - 1) * 34 + k * 28, textMaxW));
    }
  });
}

function drawInfographicPage(ctx, slide, meta, W, H, M, T, fontCfg, cornerCfg) {
  const exec = !!T.isExec;
  const isWide = W > H;
  const cardR = exec ? 0 : (cornerCfg ? cornerCfg.r : 20);
  const titleFont = fontCfg ? fontCfg.titleFont : 'Inter, sans-serif';
  const uppercase = fontCfg ? fontCfg.uppercase : false;
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);
  drawBgTexture(ctx, W, H, T, meta.bgTexture);
  ctx.fillStyle = T.muted;
  ctx.font = '700 20px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText((meta.theme || 'GUIDE PRATIQUE 2026').toUpperCase(), M, 52, W * 0.55);
  ctx.textAlign = 'right';
  ctx.fillStyle = T.ink;
  ctx.fillText(meta.author || 'Studio Exécutif', W - M, 52, W * 0.35);
  ctx.textAlign = 'left';

  ctx.fillStyle = T.ink;
  const ft = fitTitle(ctx, slide.title || '', W - M * 2, 2, isWide ? 48 : 58, 36, titleFont, uppercase);
  ft.lines.forEach((l, i) => ctx.fillText(l, M, (isWide ? 112 : 124) + i * (ft.size * 1.12)));

  const validCols = Array.isArray(slide.columns) ? slide.columns.filter(c => c && typeof c === 'object') : [];
  const cols = (validCols.length >= 2 ? validCols : [
    { name: 'Pilier 1', tag: 'L’expert', items: ['Structurer vos projets', 'Exécution précise', 'Qualité éditoriale'], ideal: 'Idéal pour : projets exigeants.' },
    { name: 'Pilier 2', tag: 'Le polyvalent', items: ['Créer au quotidien', 'Synthèse rapide', 'Prise en main simple'], ideal: 'Idéal pour : usages variés.' },
    { name: 'Pilier 3', tag: 'L’intégré', items: ['Relié à vos outils', 'Données centralisées', 'Travail en équipe'], ideal: 'Idéal pour : équipes connectées.' },
    { name: 'Pilier 4', tag: 'Le maîtrisé', items: ['Confidentialité forte', 'Règles sur mesure', 'Contrôle humain'], ideal: 'Idéal pour : enjeux sensibles.' }
  ]).slice(0, 4);

  const accents = exec ? [T.accent, T.accent, T.accent, T.accent] : [T.accent, '#15803D', '#C2410C', '#6D28D9'];
  const gap = 16, cw = (W - M * 2 - gap * (cols.length - 1)) / cols.length;
  const cy = isWide ? 212 : 272;
  const ch = isWide ? 470 : 685;

  cols.forEach((c, i) => {
    const x = M + i * (cw + gap);
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, cy + 0.5, cw - 1, ch - 1);
    } else {
      ctx.fillStyle = T.pastels[i % 4];
      roundRect(ctx, x, cy, cw, ch, cardR); ctx.fill();
    }
    ctx.fillStyle = T.ink;
    ctx.font = `800 ${isWide ? 22 : 24}px Inter, sans-serif`;
    wrapText(ctx, c.name || `Option ${i + 1}`, cw - 28, 2).forEach((l, k) => ctx.fillText(l, x + 16, cy + 36 + k * 26));

    const pillY = cy + (isWide ? 74 : 86);
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 12.5, pillY + 0.5, cw - 25, 33);
      ctx.fillStyle = T.accent;
    } else {
      ctx.fillStyle = T.pills[i % 4];
      roundRect(ctx, x + 12, pillY, cw - 24, 34, Math.min(10, cardR)); ctx.fill();
      ctx.fillStyle = T.ink;
    }
    ctx.font = '700 15px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(c.tag || '').slice(0, 24), x + cw / 2, pillY + 22, cw - 32);
    ctx.textAlign = 'left';

    const idealH = isWide ? 84 : 102;
    const idealY = cy + ch - idealH - 12;
    let iy = pillY + (isWide ? 56 : 66);
    const itemSize = isWide ? 15 : 17;
    const itemLH = isWide ? 20 : 22;
    (c.items || []).slice(0, 3).forEach(item => {
      if (iy + itemLH > idealY - 8) return;
      if (exec) {
        ctx.strokeStyle = T.accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x + 18, iy - 5); ctx.lineTo(x + 26, iy - 5); ctx.stroke();
      } else {
        ctx.fillStyle = accents[i % 4];
        ctx.beginPath(); ctx.arc(x + 22, iy - 5, 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = T.ink;
      ctx.font = `600 ${itemSize}px Inter, sans-serif`;
      const il = wrapText(ctx, item, cw - 42, isWide ? 2 : 3);
      il.forEach((l, k) => ctx.fillText(l, x + 34, iy + k * itemLH));
      iy += il.length * itemLH + (isWide ? 12 : 18);
    });

    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 12.5, idealY + 0.5, cw - 25, idealH - 1);
      ctx.fillStyle = T.muted;
    } else {
      ctx.fillStyle = T.pills[i % 4];
      roundRect(ctx, x + 12, idealY, cw - 24, idealH, Math.min(12, cardR)); ctx.fill();
      ctx.fillStyle = T.ink;
    }
    ctx.font = `600 ${isWide ? 14 : 15}px Inter, sans-serif`;
    wrapText(ctx, c.ideal || '', cw - 40, 3).forEach((l, k) => ctx.fillText(l, x + 20, idealY + 26 + k * 20));
  });

  const by = cy + ch + 20;
  const bh = isWide ? 148 : 210;
  const leftW = Math.round((W - M * 2) * 0.60);
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(M + 0.5, by + 0.5, leftW - 1, bh - 1);
  } else {
    ctx.fillStyle = T.surface;
    roundRect(ctx, M, by, leftW, bh, cardR); ctx.fill();
  }
  ctx.fillStyle = T.ink;
  ctx.font = '800 22px Inter, sans-serif';
  ctx.fillText('L’essentiel à retenir', M + 24, by + 42);
  ctx.fillStyle = T.muted;
  ctx.font = '500 20px Inter, sans-serif';
  wrapText(ctx, slide.caption || 'Comparez chaque option selon vos usages réels.', leftW - 48, 3).forEach((l, k) => ctx.fillText(l, M + 24, by + 78 + k * 28));

  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(M + leftW + 18.5, by + 0.5, W - M * 2 - leftW - 19, bh - 1);
    ctx.fillStyle = T.ink;
  } else {
    ctx.fillStyle = T.darkBar;
    roundRect(ctx, M + leftW + 18, by, W - M * 2 - leftW - 18, bh, cardR); ctx.fill();
    ctx.fillStyle = T.darkText;
  }
  ctx.font = '700 20px Inter, sans-serif';
  wrapText(ctx, '« ' + (slide.quote || 'La bonne approche est celle qui sert votre réalité.') + ' »', W - M * 2 - leftW - 60, 4).forEach((l, k) => ctx.fillText(l, M + leftW + 40, by + 48 + k * 28));

  if (!isWide) {
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(M + 0.5, H - 103.5, W - M * 2 - 1, 67);
      ctx.fillStyle = T.accent;
    } else {
      ctx.fillStyle = T.pills[0];
      roundRect(ctx, M, H - 104, W - M * 2, 68, Math.min(34, cardR + 12)); ctx.fill();
      ctx.fillStyle = T.ink;
    }
    ctx.font = '700 22px Inter, sans-serif';
    ctx.textAlign = 'center';
    const ctaText = [meta.author, meta.tagline].filter(Boolean).join(' · ') || 'Enregistrez ce guide pour vos projets';
    ctx.fillText(ctaText, W / 2, H - 62, W - M * 2 - 48);
    ctx.textAlign = 'left';
  }
}

export const MAX_SLIDE_DECORS = 2;

function drawVisualStyleDecor(ctx, W, H, M, T, styleId, index, initialDecors = 0) {
  let decors = initialDecors;
  const takeDecor = () => {
    if (decors >= MAX_SLIDE_DECORS) return false;
    decors++;
    return true;
  };
  ctx.save();
  if (styleId === 'magazine') {
    // 2 décors max : barre supérieure + filet accent (aucun numéro en filigrane)
    if (takeDecor()) {
      ctx.fillStyle = T.accent;
      ctx.fillRect(0, 0, W, 10);
    }
    if (takeDecor()) {
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(M, 94); ctx.lineTo(M + 64, 94); ctx.stroke();
    }
  } else if (styleId === 'neon') {
    if (takeDecor()) {
      const g1 = ctx.createRadialGradient(W * 0.88, H * 0.12, 10, W * 0.88, H * 0.12, W * 0.55);
      g1.addColorStop(0, T.accent);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
    }
    if (takeDecor()) {
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 3;
      const b = 34;
      ctx.beginPath(); ctx.moveTo(24, 24 + b); ctx.lineTo(24, 24); ctx.lineTo(24 + b, 24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(W - 24 - b, 24); ctx.lineTo(W - 24, 24); ctx.lineTo(W - 24, 24 + b); ctx.stroke();
    }
  } else if (styleId === 'bauhaus') {
    if (takeDecor()) {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = T.accent;
      ctx.beginPath(); ctx.arc(W - 40, 60, 180, 0, Math.PI * 2); ctx.fill();
    }
    if (takeDecor()) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = T.accent;
      roundRect(ctx, M - 24, 122, 8, 140, 4); ctx.fill();
    }
  } else if (styleId === 'glass') {
    if (takeDecor()) {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = T.accent;
      ctx.beginPath(); ctx.ellipse(W * 0.82, H * 0.16, 250, 160, -0.35, 0, Math.PI * 2); ctx.fill();
    }
    if (takeDecor()) {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = T.surface;
      ctx.lineWidth = 2;
      roundRect(ctx, 26, 26, W - 52, H - 52, 28); ctx.stroke();
    }
  } else if (styleId === 'luxe') {
    if (takeDecor()) {
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(24, 24, W - 48, H - 48);
    }
    if (takeDecor()) {
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = T.ink;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(M, 86); ctx.lineTo(W - M, 86); ctx.stroke();
    }
  }
  ctx.restore();
  return decors;
}

function drawStyledCoverImage(ctx, img, x, y, w, h, radius, styleId, T, focal = { fx: 0.5, fy: 0.5 }, overlay = 'none') {
  let rx = x, ry = y, rw = w, rh = h, rad = T.isExec ? 0 : radius;
  const isEdgeToEdge = (x === 0 && radius === 0);
  if (!T.isExec && !isEdgeToEdge && (styleId === 'magazine' || styleId === 'glass' || styleId === 'luxe' || styleId === 'neon')) {
    rad = styleId === 'glass' ? 32 : styleId === 'luxe' ? 8 : 22;
  }
  ctx.save();
  if (!T.isExec && (styleId === 'magazine' || styleId === 'glass')) {
    ctx.shadowColor = 'rgba(10,17,48,0.18)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = T.surface;
    roundRect(ctx, rx, ry, rw, rh, rad);
    ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  drawCoverImage(ctx, img, rx, ry, rw, rh, rad, focal);
  if (overlay === 'scrim' || overlay === 'subtle') {
    const g = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    g.addColorStop(0, overlay === 'scrim' ? 'rgba(11,11,10,0.32)' : 'rgba(11,11,10,0.08)');
    g.addColorStop(1, overlay === 'scrim' ? 'rgba(11,11,10,0.58)' : 'rgba(11,11,10,0.22)');
    ctx.fillStyle = g;
    roundRect(ctx, rx, ry, rw, rh, rad);
    ctx.fill();
  }
  if (T.isExec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
  } else if (styleId === 'neon') {
    ctx.strokeStyle = T.accent;
    ctx.lineWidth = 4;
    roundRect(ctx, rx + 2, ry + 2, rw - 4, rh - 4, rad);
    ctx.stroke();
  } else if (styleId === 'luxe') {
    ctx.strokeStyle = T.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    roundRect(ctx, rx + 8, ry + 8, rw - 16, rh - 16, Math.max(2, rad - 4));
    ctx.stroke();
  } else if (styleId === 'bauhaus') {
    ctx.fillStyle = T.accent;
    ctx.fillRect(rx, ry + rh - 12, rw * 0.35, 12);
  }
  ctx.restore();
}

function drawTypoSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors = 0) {
  const isWide = meta.format === '16:9';
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const frameTop = 106;
  const frameH = H - 170;
  const isCentered = meta.titleAlign === 'center' || slide.directionId === 'typo';
  const isModernDir = !isCentered && (meta.fontStyle === 'modern' || slide.directionId === 'real');
  const flipRight = isModernDir && !!slide.sideFlip;
  const padX = M + (isCentered ? 56 : 40);
  const maxW = W - padX * 2;
  const hasCaption = !!(slide.caption && !isDuplicateCaption(slide.title, slide.caption));

  ctx.save();
  // Maximum 2 décors par slide : n'ajoute le cadre ou la barre verticale que si le budget décor le permet
  if (usedDecors < MAX_SLIDE_DECORS) {
    if (isModernDir) {
      // Direction 2 (Réel / Sans-serif) : filet vertical accentué alterné gauche/droite (pas de cadre complet)
      const barX = flipRight ? (W - M - 4) : M;
      ctx.fillStyle = T.accent;
      ctx.fillRect(barX, frameTop + 24, 4, frameH - 48);
    } else if (!isCentered) {
      // Direction 1 (Métaphore / Éditorial serif) : cadre filet 1px classique
      ctx.strokeStyle = T.line || (T.isExec ? '#2b2a27' : 'rgba(10,17,48,0.14)');
      ctx.lineWidth = 1;
      ctx.strokeRect(M + 0.5, frameTop + 0.5, W - M * 2 - 1, frameH - 1);
    } else {
      // Direction 3 (Typographique) : double filet haut/bas minimaliste, beaucoup d'espace négatif
      ctx.strokeStyle = T.line || (T.isExec ? '#2b2a27' : 'rgba(10,17,48,0.16)');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(M + 80, frameTop + 0.5); ctx.lineTo(W - M - 80, frameTop + 0.5);
      ctx.moveTo(M + 80, frameTop + frameH - 0.5); ctx.lineTo(W - M - 80, frameTop + frameH - 0.5);
      ctx.stroke();
    }
  }

  const maxLines = (slide.title || '').length > 60 ? 4 : 3;
  const baseTitleSize = isCentered ? Math.round(layout.titleSize * 1.16) : (isModernDir ? Math.round(layout.titleSize * 0.94) : layout.titleSize + 6);
  let ft = fitTitle(ctx, slide.title || '', maxW, maxLines, baseTitleSize, 26, fontCfg.titleFont, fontCfg.uppercase, weight);
  let body = hasCaption
    ? fitBodyText(ctx, slide.caption, isCentered ? Math.round(maxW * 0.88) : maxW, Math.round(frameH * 0.36), isWide ? 28 : 30, 18, '400', 'Inter, sans-serif', 1.42)
    : { size: 0, lines: [], lineHeight: 0 };

  const eyebrowBlockH = 56;
  const measureBlockH = (titleRes, bodyRes) => {
    const titleH = titleRes.lines.length * (titleRes.size * layout.lineHeight);
    const bodyH = bodyRes.lines.length ? (32 + bodyRes.lines.length * bodyRes.lineHeight) : 0;
    return eyebrowBlockH + titleH + bodyH;
  };

  let blockH = measureBlockH(ft, body);
  // Si le texte occupe moins de la moitié de la hauteur, agrandir le titre puis centrer verticalement
  if (blockH < frameH * 0.5) {
    const grown = fitTitle(ctx, slide.title || '', maxW, maxLines + 1, Math.round(baseTitleSize * 1.28), 28, fontCfg.titleFont, fontCfg.uppercase, weight);
    if (grown.size >= ft.size) {
      ft = grown;
      blockH = measureBlockH(ft, body);
    }
  }
  const blockTop = blockH < frameH * 0.65
    ? frameTop + Math.round((frameH - blockH) / 2)
    : frameTop + (isWide ? 48 : 72);

  const align = isCentered ? 'center' : (flipRight ? 'right' : 'left');
  const anchorX = isCentered ? W / 2 : (flipRight ? W - padX : padX);
  ctx.textAlign = align;

  // Context eyebrow label in spaced uppercase
  const eyebrow = slide.hideEyebrow ? '' : (slide.narrativeRole || meta.theme || 'THÈSE').toUpperCase();
  ctx.fillStyle = T.accent;
  ctx.font = `600 ${isWide ? 16 : 18}px Inter, sans-serif`;
  if (eyebrow) ctx.fillText(eyebrow.split('').join(' '), anchorX, blockTop + 18, maxW);

  // Accent rule under eyebrow
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = T.isExec ? 1 : 2;
  ctx.beginPath();
  if (isCentered) {
    ctx.moveTo(W / 2 - 42, blockTop + 36.5);
    ctx.lineTo(W / 2 + 42, blockTop + 36.5);
  } else if (flipRight) {
    ctx.moveTo(W - padX - 64, blockTop + 36.5);
    ctx.lineTo(W - padX, blockTop + 36.5);
  } else {
    ctx.moveTo(padX, blockTop + 36.5);
    ctx.lineTo(padX + 64, blockTop + 36.5);
  }
  ctx.stroke();

  // Monumental title
  ctx.fillStyle = T.ink;
  ctx.font = `${weight} ${ft.size}px ${fontCfg.titleFont}`;
  const titleStartY = blockTop + eyebrowBlockH + ft.size;
  ft.lines.forEach((l, i) => ctx.fillText(l, anchorX, titleStartY + i * (ft.size * layout.lineHeight), maxW));
  const afterTitle = titleStartY + ft.lines.length * (ft.size * layout.lineHeight) + 32;

  if (body.lines.length) {
    ctx.fillStyle = T.muted;
    ctx.font = `400 ${body.size}px Inter, sans-serif`;
    const bodyMaxW = isCentered ? Math.round(maxW * 0.88) : maxW;
    body.lines.forEach((l, i) => ctx.fillText(l, anchorX, afterTitle + i * body.lineHeight, bodyMaxW));
  }
  ctx.restore();
}

function drawClosingSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors = 0) {
  const isWide = meta.format === '16:9';
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const frameTop = 106;
  const frameH = H - 170;
  const isCentered = meta.titleAlign === 'center' || slide.directionId === 'typo';
  const isModernDir = !isCentered && (meta.fontStyle === 'modern' || slide.directionId === 'real');
  const padX = M + (isCentered ? 56 : 40);
  const maxW = W - padX * 2;
  const rawTitle = String(slide.title || 'À vous de jouer.').trim();
  const rawCaption = String(slide.caption || '').trim();
  const captionHasQuestion = /\?/.test(rawCaption);

  ctx.save();
  if (usedDecors < MAX_SLIDE_DECORS) {
    if (isModernDir) {
      ctx.fillStyle = T.accent;
      ctx.fillRect(M, frameTop + 24, 4, frameH - 48);
    } else {
      ctx.strokeStyle = T.line || (T.isExec ? '#2b2a27' : 'rgba(10,17,48,0.14)');
      ctx.lineWidth = 1;
      ctx.strokeRect(M + 0.5, frameTop + 0.5, W - M * 2 - 1, frameH - 1);
    }
  }

  // Si la conclusion contient une question : elle devient l'élément principal (en grand, avec l'accent) et l'affirmation passe au-dessus, plus petite
  const mainText = captionHasQuestion ? rawCaption : rawTitle;
  const secondaryText = captionHasQuestion ? rawTitle : (isDuplicateCaption(rawTitle, rawCaption) ? '' : rawCaption);

  const mainStartSize = Math.round(layout.titleSize * (isCentered ? 1.32 : 1.24));
  const mainFit = fitTitle(ctx, mainText, maxW, 4, mainStartSize, 30, fontCfg.titleFont, fontCfg.uppercase, weight);
  const secFit = secondaryText
    ? fitBodyText(ctx, secondaryText, isCentered ? Math.round(maxW * 0.88) : maxW, Math.round(frameH * 0.25), isWide ? 28 : 30, 18, '500', 'Inter, sans-serif', 1.38)
    : { size: 0, lines: [], lineHeight: 0 };

  const secH = secFit.lines.length ? secFit.lines.length * secFit.lineHeight + 34 : 0;
  const mainH = mainFit.lines.length * (mainFit.size * layout.lineHeight);
  const totalBlockH = secH + mainH + 36;
  const blockTop = frameTop + Math.max(40, Math.round((frameH - totalBlockH) / 2));

  const anchorX = isCentered ? W / 2 : padX;
  ctx.textAlign = isCentered ? 'center' : 'left';

  let curY = blockTop;
  if (captionHasQuestion) {
    // Affirmation au-dessus, plus petite
    if (secFit.lines.length) {
      ctx.fillStyle = T.muted;
      ctx.font = `500 ${secFit.size}px Inter, sans-serif`;
      secFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + secFit.size + i * secFit.lineHeight, maxW));
      curY += secFit.lines.length * secFit.lineHeight + 22;
    }
    ctx.strokeStyle = T.accent;
    ctx.lineWidth = T.isExec ? 1 : 2;
    ctx.beginPath();
    if (isCentered) { ctx.moveTo(W / 2 - 42, curY + 0.5); ctx.lineTo(W / 2 + 42, curY + 0.5); }
    else { ctx.moveTo(padX, curY + 0.5); ctx.lineTo(padX + 64, curY + 0.5); }
    ctx.stroke();
    curY += 28;
    // Question principale en grand, avec l'accent
    ctx.fillStyle = T.accent;
    ctx.font = `${weight} ${mainFit.size}px ${fontCfg.titleFont}`;
    mainFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + mainFit.size + i * (mainFit.size * layout.lineHeight), maxW));
  } else {
    ctx.strokeStyle = T.accent;
    ctx.lineWidth = T.isExec ? 1 : 2;
    ctx.beginPath();
    if (isCentered) { ctx.moveTo(W / 2 - 42, curY + 0.5); ctx.lineTo(W / 2 + 42, curY + 0.5); }
    else { ctx.moveTo(padX, curY + 0.5); ctx.lineTo(padX + 64, curY + 0.5); }
    ctx.stroke();
    curY += 28;
    ctx.fillStyle = T.ink;
    ctx.font = `${weight} ${mainFit.size}px ${fontCfg.titleFont}`;
    mainFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + mainFit.size + i * (mainFit.size * layout.lineHeight), maxW));
    curY += mainH + 32;
    if (secFit.lines.length) {
      ctx.fillStyle = T.accent;
      ctx.font = `500 ${secFit.size}px Inter, sans-serif`;
      secFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + secFit.size + i * secFit.lineHeight, maxW));
    }
  }

  // Auteur affiché en en-tête uniquement ; pas de répétition en pied de slide
  ctx.restore();
}

function drawAttributionFooter(ctx, slide, T, W, H, M) {
  const m = slide?.imageMeta;
  if (!m || !slide.image) return;
  const lic = String(m.license || '').toUpperCase();
  if (!lic || lic === 'PERSONNEL' || lic === 'IA' || lic === 'CC0' || lic === 'PDM') return;
  const credit = [m.creator ? `Photo : ${m.creator}` : 'Photo libre', lic === 'PEXELS' ? 'Pexels' : lic].filter(Boolean).join(' · ');
  ctx.save();
  ctx.fillStyle = T.secondary || T.muted;
  ctx.font = '500 15px Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(credit, W - M, H - 16, W * 0.65);
  ctx.restore();
}

/* ---------- Executive Data Visualizations (Radar, Bar, Line, Donut) ---------- */
export function getDefaultChartData(kind) {
  if (kind === 'radar') return 'Vitesse : 92 | 45\nQualité : 88 | 62\nCoût : 82 | 48\nAutonomie : 90 | 35\nContrôle : 95 | 72';
  if (kind === 'bar') return 'E-mails : 85\nSynthèse : 78\nVeille : 68\nReporting : 92';
  if (kind === 'line') return 'Sem. 1 : 22\nSem. 2 : 39\nSem. 3 : 58\nSem. 4 : 76\nSem. 5 : 94';
  if (kind === 'donut') return 'Gain direct : 45\nQualité : 25\nRéactivité : 18\nVeille : 12';
  return 'Axe 1 : 85\nAxe 2 : 72\nAxe 3 : 90\nAxe 4 : 65';
}

function parseChartNumber(raw) {
  let s = String(raw || '').trim().replace(/[^\d.,-]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return Number.isNaN(n) ? NaN : n;
}

function parseChartData(slide, _isFallback = false) {
  const raw = String(slide.chartData || '').trim() || getDefaultChartData(slide.kind);
  const rows = raw.split(/\n+/).map(line => {
    const clean = line.trim();
    if (!clean) return null;
    const sep = clean.includes(':') ? ':' : (clean.includes('=') ? '=' : '|');
    const idx = clean.indexOf(sep);
    if (idx === -1) return null;
    const label = clean.slice(0, idx).trim().slice(0, 22);
    const valPart = clean.slice(idx + 1).trim();
    const nums = valPart.split('|').map(parseChartNumber).filter(n => !Number.isNaN(n));
    if (!label || !nums.length) return null;
    return { label, v1: Math.max(0, nums[0]), v2: nums.length > 1 ? Math.max(0, nums[1]) : null };
  }).filter(Boolean).slice(0, 8);
  if (rows.length >= 2) return rows;
  if (_isFallback) return [{ label: 'Axe 1', v1: 80, v2: null }, { label: 'Axe 2', v1: 60, v2: null }];
  return parseChartData({ kind: slide.kind, chartData: getDefaultChartData(slide.kind) }, true);
}

function isDefaultChartSlide(slide) {
  const cur = String(slide?.chartData || '').trim();
  return !cur || cur === getDefaultChartData(slide?.kind).trim();
}

function drawChartCard(ctx, x, y, w, h, T, r, isExample = false) {
  const exec = !!T.isExec;
  const pad = Math.round(w * 0.052);
  const cx = x + pad, cy = y + 12, cw = w - pad * 2, ch = h - 24;
  ctx.save();
  if (exec) {
    ctx.strokeStyle = T.line || '#2b2a27';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1);
  } else {
    ctx.fillStyle = T.surface;
    roundRect(ctx, cx, cy, cw, ch, r);
    ctx.fill();
    ctx.strokeStyle = T.soft;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (isExample) {
    const bw = 82, bh = 24;
    const bx = cx + cw - bw - 14, by = cy + 12;
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    } else {
      ctx.fillStyle = T.soft;
      roundRect(ctx, bx, by, bw, bh, 8);
      ctx.fill();
    }
    ctx.fillStyle = T.muted;
    ctx.font = '700 13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Exemple', bx + bw / 2, by + 16);
  }
  ctx.restore();
  return { cx, cy, cw, ch };
}

function drawRadarChart(ctx, x, y, w, h, slide, T, r) {
  const exec = !!T.isExec;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, isDefaultChartSlide(slide));
  const items = parseChartData(slide).slice(0, 6);
  const n = items.length;
  const maxVal = Math.max(10, ...items.map(d => Math.max(d.v1, d.v2 || 0)));
  const centerX = cx + cw / 2;
  const centerY = cy + ch * 0.54;
  const compact = cw < 760;
  const rad = Math.min(cw * (compact ? 0.24 : 0.30), ch * (compact ? 0.29 : 0.34));
  const hasCompare = items.some(d => d.v2 !== null);

  // Concentric rings
  ctx.save();
  [0.25, 0.5, 0.75, 1].forEach(lvl => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const px = centerX + Math.cos(a) * rad * lvl;
      const py = centerY + Math.sin(a) * rad * lvl;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = exec ? (T.line || '#2b2a27') : T.muted;
    ctx.globalAlpha = exec ? 1 : (lvl === 1 ? 0.28 : 0.14);
    ctx.lineWidth = exec ? 1 : (lvl === 1 ? 2 : 1.5);
    ctx.stroke();
  });

  // Spokes & axis labels
  ctx.globalAlpha = exec ? 1 : 0.16;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(centerX + Math.cos(a) * rad, centerY + Math.sin(a) * rad);
    ctx.strokeStyle = exec ? (T.line || '#2b2a27') : T.muted;
    ctx.lineWidth = exec ? 1 : 1.5;
    ctx.stroke();
  }

  // Secondary comparison polygon (Avant)
  if (hasCompare) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const ratio = Math.min(1, (items[i].v2 ?? 0) / maxVal);
      const px = centerX + Math.cos(a) * rad * ratio;
      const py = centerY + Math.sin(a) * rad * ratio;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (!exec) {
      ctx.fillStyle = T.muted;
      ctx.globalAlpha = 0.14;
      ctx.fill();
    }
    ctx.globalAlpha = exec ? 0.85 : 0.55;
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = exec ? (T.accentAlt || T.muted) : T.muted;
    ctx.lineWidth = exec ? 1.5 : 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Primary polygon (Avec / Cible) — trait uniquement en Exécutif sobre (zéro aplat champagne)
  ctx.beginPath();
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    const ratio = Math.min(1, items[i].v1 / maxVal);
    const px = centerX + Math.cos(a) * rad * ratio;
    const py = centerY + Math.sin(a) * rad * ratio;
    pts.push({ px, py, a, item: items[i] });
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (!exec) {
    ctx.fillStyle = T.accent;
    ctx.globalAlpha = 0.24;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = exec ? 2.5 : 4.5;
  ctx.stroke();

  // Vertices & Labels
  pts.forEach(({ px, py, a, item }) => {
    if (exec) {
      ctx.fillStyle = T.bg;
      ctx.fillRect(px - 4, py - 4, 8, 8);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 4, py - 4, 8, 8);
    } else {
      ctx.fillStyle = T.surface;
      ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    const lx = centerX + Math.cos(a) * (rad + (compact ? 32 : 46));
    const ly = centerY + Math.sin(a) * (rad + (compact ? 28 : 36));
    const align = Math.abs(Math.cos(a)) < 0.2 ? 'center' : (Math.cos(a) > 0 ? 'left' : 'right');
    ctx.textAlign = align;
    const maxLblW = align === 'center'
      ? Math.max(90, cw * 0.42)
      : Math.max(68, (align === 'left' ? (cx + cw - lx - 14) : (lx - cx - 14)));
    ctx.fillStyle = T.ink;
    ctx.font = `800 ${compact ? 19 : 23}px Inter, sans-serif`;
    ctx.fillText(item.label, lx, ly, maxLblW);
    ctx.fillStyle = T.accent;
    ctx.font = `700 ${compact ? 17 : 20}px Inter, sans-serif`;
    ctx.fillText(hasCompare && item.v2 !== null ? `${item.v1} vs ${item.v2}` : `${item.v1}`, lx, ly + (compact ? 22 : 25), maxLblW);
  });

  if (hasCompare) {
    ctx.textAlign = 'left';
    if (exec) {
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx + 28, cy + 30); ctx.lineTo(cx + 46, cy + 30); ctx.stroke();
      ctx.fillStyle = T.ink;
      ctx.font = '600 18px Inter, sans-serif';
      ctx.fillText('Cible / Après', cx + 54, cy + 36);
      ctx.strokeStyle = T.accentAlt || T.muted;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(cx + 210, cy + 30); ctx.lineTo(cx + 228, cy + 30); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText('Référence / Avant', cx + 236, cy + 36);
    } else {
      ctx.fillStyle = T.accent;
      roundRect(ctx, cx + 28, cy + 22, 16, 16, 4); ctx.fill();
      ctx.fillStyle = T.ink;
      ctx.font = '700 19px Inter, sans-serif';
      ctx.fillText('Cible / Après', cx + 52, cy + 37);
      ctx.fillStyle = T.muted;
      roundRect(ctx, cx + 210, cy + 22, 16, 16, 4); ctx.fill();
      ctx.fillText('Référence / Avant', cx + 234, cy + 37);
    }
  }
  ctx.restore();
}

function drawBarChart(ctx, x, y, w, h, slide, T, r) {
  const exec = !!T.isExec;
  const barR = exec ? 0 : Math.min(14, r);
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, isDefaultChartSlide(slide));
  const items = parseChartData(slide).slice(0, 6);
  const maxVal = Math.max(1, ...items.map(d => d.v1));
  const topVal = Math.max(...items.map(d => d.v1));
  const padX = 40, padY = 44;
  const rowH = (ch - padY * 2) / items.length;
  const labelW = Math.min(240, cw * 0.30);
  const valColW = 92;
  const barMaxW = Math.max(80, cw - padX * 2 - labelW - valColW);

  ctx.save();
  items.forEach((d, i) => {
    const ry = cy + padY + i * rowH + rowH * 0.2;
    const bh = Math.min(44, rowH * 0.48);
    ctx.fillStyle = T.ink;
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(d.label, cx + padX, ry + bh * 0.72, labelW - 16);

    const bx = cx + padX + labelW;
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, ry + 0.5, barMaxW - 1, bh - 1);
    } else {
      ctx.fillStyle = T.soft;
      roundRect(ctx, bx, ry, barMaxW, bh, barR); ctx.fill();
    }

    const fillW = d.v1 <= 0 ? 0 : Math.max(10, (d.v1 / maxVal) * barMaxW);
    if (fillW > 0) {
      if (exec) {
        // Zéro arrondi, zéro aplat champagne : barre encadrée filet accent ou neutre
        ctx.fillStyle = T.soft;
        ctx.fillRect(bx, ry, fillW, bh);
        ctx.strokeStyle = d.v1 === topVal ? T.accent : (T.accentAlt || T.muted);
        ctx.lineWidth = d.v1 === topVal ? 2 : 1;
        ctx.strokeRect(bx + 0.5, ry + 0.5, fillW - 1, bh - 1);
      } else {
        ctx.fillStyle = d.v1 === topVal ? T.accent : T.darkBar;
        roundRect(ctx, bx, ry, fillW, bh, barR); ctx.fill();
      }
    }

    ctx.fillStyle = d.v1 === topVal && d.v1 > 0 ? T.accent : T.ink;
    ctx.font = '800 25px Inter, sans-serif';
    const valX = bx + fillW + 14;
    ctx.fillText(String(d.v1), valX, ry + bh * 0.74, Math.max(48, cx + cw - valX - 16));
  });
  ctx.restore();
}

function drawLineChart(ctx, x, y, w, h, slide, T, r) {
  const exec = !!T.isExec;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, isDefaultChartSlide(slide));
  const items = parseChartData(slide).slice(0, 7);
  const maxVal = Math.max(1, ...items.map(d => d.v1)) * 1.15;
  const padL = 56, padR = 56, padT = 64, padB = 72;
  const gw = cw - padL - padR, gh = ch - padT - padB;
  const gx = cx + padL, gy = cy + padT;

  ctx.save();
  for (let k = 0; k <= 4; k++) {
    const ly = gy + (gh * k) / 4;
    ctx.strokeStyle = exec ? (T.line || '#2b2a27') : T.muted;
    ctx.globalAlpha = exec ? 1 : 0.14;
    ctx.lineWidth = exec ? 1 : 1.5;
    ctx.beginPath(); ctx.moveTo(gx, ly); ctx.lineTo(gx + gw, ly); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const pts = items.map((d, i) => ({
    px: gx + (items.length > 1 ? (gw * i) / (items.length - 1) : gw / 2),
    py: gy + gh - (d.v1 / maxVal) * gh,
    d
  }));

  // Gradient area under curve (désactivé en Exécutif sobre : pas d'aplat champagne)
  if (!exec) {
    const grad = ctx.createLinearGradient(0, gy, 0, gy + gh);
    grad.addColorStop(0, T.accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(pts[0].px, gy + gh);
    pts.forEach(p => ctx.lineTo(p.px, p.py));
    ctx.lineTo(pts[pts.length - 1].px, gy + gh);
    ctx.closePath();
    ctx.globalAlpha = 0.20;
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Trend line
  ctx.globalAlpha = 1;
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.px, p.py); else ctx.lineTo(p.px, p.py); });
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = exec ? 2.5 : 5;
  ctx.lineJoin = exec ? 'miter' : 'round';
  ctx.stroke();

  // Nodes & labels
  pts.forEach(({ px, py, d }) => {
    if (exec) {
      ctx.fillStyle = T.bg;
      ctx.fillRect(px - 4, py - 4, 8, 8);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 4, py - 4, 8, 8);
    } else {
      ctx.fillStyle = T.surface;
      ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = T.accent;
    ctx.font = '800 22px Inter, sans-serif';
    ctx.fillText(String(d.v1), px, py - 18);

    ctx.fillStyle = T.ink;
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText(d.label, px, gy + gh + 36, gw / items.length + 14);
  });
  ctx.restore();
}

function drawDonutChart(ctx, x, y, w, h, slide, T, r) {
  const exec = !!T.isExec;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, isDefaultChartSlide(slide));
  const items = parseChartData(slide).slice(0, 5);
  const sum = Math.max(1, items.reduce((a, b) => a + b.v1, 0));
  const palette = exec
    ? [T.accent, T.accentAlt || '#a9b4c2', T.muted, T.secondary || '#86827b', T.line || '#2b2a27']
    : [T.accent, T.darkBar, T.accentLight, T.muted, '#94A3B8'];

  const compact = cw < 760;
  const dcx = cx + cw * (compact ? 0.28 : 0.30);
  const dcy = cy + ch * 0.5;
  const outerR = Math.min(cw * (compact ? 0.18 : 0.22), ch * (compact ? 0.28 : 0.33));
  const ringW = exec ? Math.max(10, Math.round(outerR * 0.18)) : Math.round(outerR * 0.34);

  ctx.save();
  let start = -Math.PI / 2;
  items.forEach((d, i) => {
    const slice = (d.v1 / sum) * Math.PI * 2;
    if (slice <= 0) return;
    ctx.beginPath();
    ctx.arc(dcx, dcy, outerR, start, start + Math.max(0.02, slice - 0.03));
    ctx.strokeStyle = palette[i % palette.length];
    ctx.lineWidth = ringW;
    ctx.stroke();
    start += slice;
  });

  // Center KPI (real max item, not items[0])
  const topItem = items.reduce((best, cur) => (cur.v1 > best.v1 ? cur : best), items[0]);
  const topPct = Math.round((topItem.v1 / sum) * 100);
  ctx.textAlign = 'center';
  ctx.fillStyle = T.ink;
  ctx.font = `800 ${compact ? 42 : 52}px Inter, sans-serif`;
  ctx.fillText(`${topPct}%`, dcx, dcy + 6, outerR * 1.35);
  ctx.fillStyle = T.muted;
  ctx.font = `700 ${compact ? 17 : 20}px Inter, sans-serif`;
  ctx.fillText(topItem.label, dcx, dcy + (compact ? 30 : 36), outerR * 1.3);

  // Right legend with guaranteed non-overlapping clearance from donut ring
  const lx = Math.max(dcx + outerR + ringW * 0.5 + 28, cx + cw * 0.56);
  const legendW = Math.max(80, cx + cw - lx - 18);
  const stepY = Math.min(76, Math.max(54, (ch - 64) / Math.max(1, items.length)));
  const lyStart = cy + (ch - items.length * stepY) / 2 + 24;
  ctx.textAlign = 'left';
  items.forEach((d, i) => {
    const ly = lyStart + i * stepY;
    const pct = Math.round((d.v1 / sum) * 100);
    if (exec) {
      ctx.strokeStyle = palette[i % palette.length];
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(lx, ly - 6); ctx.lineTo(lx + 18, ly - 6); ctx.stroke();
    } else {
      ctx.fillStyle = palette[i % palette.length];
      roundRect(ctx, lx, ly - 15, 18, 18, 5); ctx.fill();
    }
    ctx.fillStyle = T.ink;
    ctx.font = `800 ${compact ? 20 : 23}px Inter, sans-serif`;
    ctx.fillText(d.label, lx + 28, ly + 2, legendW - 28);
    ctx.fillStyle = T.muted;
    ctx.font = `700 ${compact ? 17 : 20}px Inter, sans-serif`;
    ctx.fillText(`${pct} % (${d.v1})`, lx + 28, ly + (compact ? 24 : 28), legendW - 28);
  });
  ctx.restore();
}

function drawBgTexture(ctx, W, H, T, textureId) {
  if (!textureId || textureId === 'solid') return;
  ctx.save();
  if (textureId === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, T.bg);
    g.addColorStop(1, T.soft);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (textureId === 'dots') {
    ctx.fillStyle = T.ink;
    ctx.globalAlpha = 0.08;
    for (let x = 32; x < W; x += 42) {
      for (let y = 32; y < H; y += 42) {
        ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (textureId === 'grid') {
    ctx.strokeStyle = T.ink;
    ctx.globalAlpha = 0.055;
    ctx.lineWidth = 1;
    for (let x = 56; x < W; x += 56) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 56; y < H; y += 56) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  } else if (textureId === 'halo') {
    const g = ctx.createRadialGradient(W * 0.85, H * 0.15, 20, W * 0.85, H * 0.15, W * 0.65);
    g.addColorStop(0, T.accent);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

const canvasRenderTokens = new WeakMap();
const NON_IMAGE_RENDER_KINDS = new Set(['infographic', 'cycle', 'pillars', 'timeline', 'split', 'quote', 'radar', 'bar', 'line', 'donut', 'typo']);

function drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, overPhoto = false) {
  ctx.fillStyle = overPhoto ? '#ece8e1' : (T.isExec ? (T.secondary || T.muted) : T.ink);
  ctx.font = T.isExec ? '500 18px Inter, sans-serif' : '700 26px Inter, sans-serif';
  ctx.textAlign = 'left';
  const headerLabel = T.isExec
    ? (meta.author || slide.narrativeRole || 'STUDIO EXÉCUTIF').toUpperCase().split('').join(' ')
    : (meta.author || 'Studio Exécutif');
  let labelX = M;
  const brandImg = meta._brandImg;
  if (brandImg && brandImg.naturalWidth) {
    const h = 46;
    const w = Math.min(220, Math.round(brandImg.naturalWidth * (h / brandImg.naturalHeight)));
    const dh = Math.round(w * (brandImg.naturalHeight / brandImg.naturalWidth));
    ctx.drawImage(brandImg, M, 62 - 34 - Math.max(0, (dh - h) / 2), w, Math.min(dh, h));
    labelX = M + w + 18;
  }
  ctx.fillText(headerLabel, labelX, 62, W * 0.65 - (labelX - M));
  if (T.isExec) {
    ctx.strokeStyle = overPhoto ? 'rgba(236,232,225,0.28)' : (T.line || '#2b2a27');
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(M, 82.5); ctx.lineTo(W - M, 82.5); ctx.stroke();
  }
  if (total > 1) {
    if (!T.isExec && !overPhoto && (styleId === 'neon' || styleId === 'bauhaus')) {
      ctx.fillStyle = T.accent;
      roundRect(ctx, W - M - 92, 34, 92, 38, 19); ctx.fill();
      ctx.fillStyle = contrastText(T.accent);
      ctx.textAlign = 'center';
      ctx.font = '800 21px Inter, sans-serif';
      ctx.fillText(`${index + 1} / ${total}`, W - M - 46, 60);
    } else {
      ctx.fillStyle = overPhoto ? T.accent : (T.isExec ? T.accent : T.ink);
      ctx.textAlign = 'right';
      ctx.font = T.isExec ? '500 18px Inter, sans-serif' : '700 26px Inter, sans-serif';
      ctx.fillText(`${index + 1} / ${total}`, W - M, 62);
    }
  }
  ctx.textAlign = 'left';
}

function drawImmersivePhotoSlide(ctx, slide, preloadedImg, layout, T, fontCfg, styleId, meta, W, H, M, index, total) {
  // Sans photo pertinente : bascule proprement sur la proposition sans image (zéro texte de remplissage)
  if (!preloadedImg) {
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, false);
    drawTypoSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M);
    return;
  }

  const isWide = meta.format === '16:9';
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const tb = layout.textBox;

  // Image pleine page (0, 0, W, H)
  drawCoverImage(ctx, preloadedImg, 0, 0, W, H, 0, layout.focal);

  // Voile de lisibilité (scrim) orienté sur la zone texte (opposée au point focal) et renforcé si sujet centré
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  const strong = !!layout.strongScrim;
  if (layout.textZone === 'top') {
    scrim.addColorStop(0, strong ? 'rgba(11,11,10,0.96)' : 'rgba(11,11,10,0.88)');
    scrim.addColorStop(0.42, strong ? 'rgba(11,11,10,0.78)' : 'rgba(11,11,10,0.52)');
    scrim.addColorStop(0.68, 'rgba(11,11,10,0.14)');
    scrim.addColorStop(1, 'rgba(11,11,10,0.36)');
  } else {
    scrim.addColorStop(0, 'rgba(11,11,10,0.42)');
    scrim.addColorStop(0.32, 'rgba(11,11,10,0.12)');
    scrim.addColorStop(0.52, strong ? 'rgba(11,11,10,0.84)' : 'rgba(11,11,10,0.68)');
    scrim.addColorStop(1, strong ? 'rgba(11,11,10,0.97)' : 'rgba(11,11,10,0.94)');
  }
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, true);

  // Texte en surimpression dans la zone calme (layout.textBox)
  const isLongTitle = String(slide.title || '').trim().length > 60;
  const maxW = tb.w;
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tb.x, tb.y - 18.5);
  ctx.lineTo(tb.x + 56, tb.y - 18.5);
  ctx.stroke();

  const ft = fitTitle(ctx, slide.title || '', maxW, isLongTitle ? 4 : 3, layout.titleSize, 26, fontCfg.titleFont, fontCfg.uppercase, weight);
  ctx.fillStyle = '#ece8e1';
  ctx.font = `${weight} ${ft.size}px ${fontCfg.titleFont}`;
  const titleStartY = tb.y + ft.size;
  ft.lines.forEach((l, i) => ctx.fillText(l, tb.x, titleStartY + i * (ft.size * layout.lineHeight), maxW));
  let curY = titleStartY + ft.lines.length * (ft.size * layout.lineHeight) + 20;

  if (slide.caption && !isDuplicateCaption(slide.title, slide.caption)) {
    const availH = Math.max(70, H - curY - 96);
    const body = fitBodyText(ctx, slide.caption, maxW, availH, isWide ? 24 : 26, 17, '400', 'Inter, sans-serif', 1.38);
    ctx.fillStyle = '#b9b5ae';
    ctx.font = `400 ${body.size}px Inter, sans-serif`;
    body.lines.forEach((l, i) => ctx.fillText(l, tb.x, curY + i * body.lineHeight, maxW));
    curY += body.lines.length * body.lineHeight + 16;
  }

  if (slide.leftCol || slide.rightCol) {
    const [lH] = (slide.leftCol || '').split('|').map(s => s.trim());
    const [rH] = (slide.rightCol || '').split('|').map(s => s.trim());
    const colW = Math.floor(maxW * 0.46);
    const colY = Math.min(H - 96, curY + 18);
    ctx.fillStyle = '#ece8e1';
    ctx.font = '700 28px Inter, sans-serif';
    if (lH) ctx.fillText(lH, tb.x, colY, colW);
    ctx.fillStyle = T.accent;
    if (rH) ctx.fillText(rH, tb.x + colW + 24, colY, colW);
  }

  if (slide.kind === 'cover' && total > 1) {
    ctx.fillStyle = T.accent;
    ctx.textAlign = 'right';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText('Glissez →', W - M, H - 48);
    ctx.textAlign = 'left';
  }
  drawAttributionFooter(ctx, slide, T, W, H, M);
}

function drawSideBySideSlide(ctx, slide, preloadedImg, layout, T, fontCfg, cornerCfg, styleId, meta, W, H, M) {
  // Sans photo pertinente : bascule proprement sur la proposition sans image (zéro texte de remplissage)
  if (!preloadedImg) {
    drawTypoSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M);
    return;
  }

  const isWide = meta.format === '16:9';
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const ib = layout.imageBox;
  const tb = layout.textBox;
  const rad = T.isExec ? 0 : cornerCfg.r;

  // Image à gauche (6 à 7 colonnes)
  drawStyledCoverImage(ctx, preloadedImg, ib.x, ib.y, ib.w, ib.h, rad, styleId, T, layout.focal, layout.overlay);

  // Texte à droite (5 à 6 colonnes)
  const isLongTitle = String(slide.title || '').trim().length > 60;
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tb.x, tb.y + 8.5);
  ctx.lineTo(tb.x + 48, tb.y + 8.5);
  ctx.stroke();

  const ft = fitTitle(ctx, slide.title || '', tb.w, isLongTitle ? 5 : 4, layout.titleSize, 24, fontCfg.titleFont, fontCfg.uppercase);
  ctx.fillStyle = T.ink;
  ctx.font = `${weight} ${ft.size}px ${fontCfg.titleFont}`;
  const titleStartY = tb.y + 38 + ft.size;
  ft.lines.forEach((l, i) => ctx.fillText(l, tb.x, titleStartY + i * (ft.size * layout.lineHeight), tb.w));
  let curY = titleStartY + ft.lines.length * (ft.size * layout.lineHeight) + 24;

  if (slide.caption && !isDuplicateCaption(slide.title, slide.caption)) {
    const availH = Math.max(80, H - curY - 96);
    const body = fitBodyText(ctx, slide.caption, tb.w, availH, isWide ? 24 : 22, 16, '400', 'Inter, sans-serif', 1.4);
    ctx.fillStyle = T.muted;
    ctx.font = `400 ${body.size}px Inter, sans-serif`;
    body.lines.forEach((l, i) => ctx.fillText(l, tb.x, curY + i * body.lineHeight, tb.w));
    curY += body.lines.length * body.lineHeight + 20;
  }

  if (slide.leftCol || slide.rightCol) {
    const [lH, lS] = (slide.leftCol || '').split('|').map(s => s.trim());
    const [rH, rS] = (slide.rightCol || '').split('|').map(s => s.trim());
    if (lH) {
      ctx.fillStyle = T.ink;
      ctx.font = '700 26px Inter, sans-serif';
      ctx.fillText(lH, tb.x, curY, tb.w);
      curY += 32;
      if (lS) {
        ctx.fillStyle = T.muted;
        ctx.font = '400 20px Inter, sans-serif';
        ctx.fillText(lS, tb.x, curY, tb.w);
        curY += 34;
      }
    }
    if (rH) {
      ctx.fillStyle = T.accent;
      ctx.font = '700 26px Inter, sans-serif';
      ctx.fillText(rH, tb.x, curY, tb.w);
      curY += 32;
      if (rS) {
        ctx.fillStyle = T.muted;
        ctx.font = '400 20px Inter, sans-serif';
        ctx.fillText(rS, tb.x, curY, tb.w);
      }
    }
  }
  drawAttributionFooter(ctx, slide, T, W, H, M);
}

export async function renderSlideToCanvas(canvas, slide, index, total, meta = {}) {
  const myToken = (canvasRenderTokens.get(canvas) || 0) + 1;
  canvasRenderTokens.set(canvas, myToken);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
    if (canvasRenderTokens.get(canvas) !== myToken) return false;
  }

  const isWide = meta.format === '16:9';
  const needsImg = !NON_IMAGE_RENDER_KINDS.has(slide.kind) && !(isWide && slide.kind === 'closing') && !!slide.image;
  const preloadedImg = needsImg ? await loadImg(slide.image) : null;
  if (canvasRenderTokens.get(canvas) !== myToken) return false;
  if (meta.brandLogo && typeof meta.brandLogo === 'string') {
    const brandImg = await loadImg(meta.brandLogo);
    if (canvasRenderTokens.get(canvas) !== myToken) return false;
    meta = { ...meta, _brandImg: brandImg };
  }

  const baseTheme = THEMES[meta.themeId] || THEMES.executif;
  const T = meta.customPalette && meta.customPalette.bg ? { ...baseTheme, ...meta.customPalette } : baseTheme;
  const styleId = meta.visualStyle || 'editorial';
  const fontCfg = FONT_STYLES.find(f => f.id === meta.fontStyle) || (T.isExec ? FONT_STYLES[0] : FONT_STYLES[1]);
  const cornerCfg = CORNER_STYLES.find(c => c.id === meta.corners) || (T.isExec ? CORNER_STYLES[0] : CORNER_STYLES[1]);
  const titleAlign = meta.titleAlign === 'center' ? 'center' : 'left';
  const W = isWide ? 1600 : 1080;
  const H = isWide ? 900 : 1350;
  const layout = computeSlideLayout(slide, isWide ? '16:9' : '4:5', meta.universeId || (T.isExec ? 'executif' : 'minimaliste'));
  const M = layout.margins.x;
  const scale = typeof meta.scale === 'number' && meta.scale > 0 && meta.scale <= 2 ? meta.scale : 1;
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  if (scale !== 1) ctx.scale(scale, scale);

  if (slide.kind === 'infographic') {
    drawInfographicPage(ctx, slide, meta, W, H, M, T, fontCfg, cornerCfg);
    return true;
  }

  // Photographie immersive : image pleine page + voile + texte en surimpression en bas (4:5 et 16:9)
  if (slide.kind === 'photo' || slide.kind === 'cover') {
    drawImmersivePhotoSlide(ctx, slide, preloadedImg, layout, T, fontCfg, styleId, meta, W, H, M, index, total);
    return true;
  }

  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);
  let usedDecors = 0;
  if (meta.bgTexture && meta.bgTexture !== 'solid') {
    drawBgTexture(ctx, W, H, T, meta.bgTexture);
    usedDecors++;
  }
  if (!T.isExec) usedDecors = drawVisualStyleDecor(ctx, W, H, M, T, styleId, index, usedDecors);

  drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, false);

  if (slide.kind === 'typo') {
    drawTypoSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors);
    return true;
  }

  if (slide.kind === 'closing') {
    drawClosingSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors);
    return true;
  }

  // Image et texte côte à côte : image 6 à 7 colonnes à gauche, texte à droite (4:5 et 16:9)
  if (slide.kind === 'photo-round') {
    drawSideBySideSlide(ctx, slide, preloadedImg, layout, T, fontCfg, cornerCfg, styleId, meta, W, H, M);
    return true;
  }

  // Chiffre clé sans image : chiffres monumentaux (76 px à l'échelle 1280) au centre, libellés dessous, conclusion en italique serif
  if (slide.kind === 'metrics' && !preloadedImg) {
    const exec = !!T.isExec;
    const weight = fontCfg.titleWeight || (exec ? 400 : 800);
    const serifFont = exec ? '"Instrument Serif", Georgia, serif' : fontCfg.titleFont;
    const isLong = String(slide.title || '').trim().length > 60;
    const ft = fitTitle(ctx, slide.title || '', W - M * 2, isLong ? 3 : 2, layout.titleSize, 34, fontCfg.titleFont, fontCfg.uppercase);
    ctx.fillStyle = T.ink;
    ctx.font = `${weight} ${ft.size}px ${fontCfg.titleFont}`;
    ctx.textAlign = 'left';
    const titleY = isWide ? 168 : 172;
    ft.lines.forEach((l, i) => ctx.fillText(l, M, titleY + i * (ft.size * layout.lineHeight), W - M * 2));

    // Cadre central épuré (filet 1 px en Exécutif sobre, zéro arrondi, zéro aplat champagne)
    const boxY = isWide ? 280 : 340;
    const boxH = isWide ? 360 : 520;
    const boxW = W - M * 2;
    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(M + 0.5, boxY + 0.5, boxW - 1, boxH - 1);
    } else {
      ctx.fillStyle = T.surface;
      roundRect(ctx, M, boxY, boxW, boxH, cornerCfg.r); ctx.fill();
    }

    const [lBig, lSub] = (slide.leftCol || '').split('|').map(s => s.trim());
    const [rBig, rSub] = (slide.rightCol || '').split('|').map(s => s.trim());
    const hasBoth = !!(lBig && rBig);
    const figSize = Math.round(76 * Math.max(1, W / 1280));
    const figY = boxY + Math.round(boxH * 0.52);

    ctx.textAlign = 'center';
    if (hasBoth) {
      const midX = W / 2;
      ctx.strokeStyle = exec ? (T.line || '#2b2a27') : T.soft;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(midX + 0.5, boxY + 48); ctx.lineTo(midX + 0.5, boxY + boxH - 48); ctx.stroke();

      const colMaxW = boxW / 2 - 48;
      ctx.fillStyle = T.ink;
      ctx.font = `${weight} ${figSize}px ${serifFont}`;
      ctx.fillText(lBig, M + boxW * 0.25, figY, colMaxW);
      ctx.fillStyle = T.accent;
      ctx.fillText(rBig, M + boxW * 0.75, figY, colMaxW);

      ctx.fillStyle = T.muted;
      ctx.font = `500 ${isWide ? 24 : 26}px Inter, sans-serif`;
      if (lSub) ctx.fillText(lSub, M + boxW * 0.25, figY + 52, colMaxW);
      if (rSub) ctx.fillText(rSub, M + boxW * 0.75, figY + 52, colMaxW);
    } else {
      const singleBig = lBig || rBig || (slide.analysis?.numbers?.[0] || '—');
      const singleSub = lSub || rSub || '';
      ctx.fillStyle = T.accent;
      ctx.font = `${weight} ${Math.round(figSize * 1.15)}px ${serifFont}`;
      ctx.fillText(singleBig, W / 2, figY, boxW - 64);
      if (singleSub) {
        ctx.fillStyle = T.muted;
        ctx.font = `500 ${isWide ? 26 : 28}px Inter, sans-serif`;
        ctx.fillText(singleSub, W / 2, figY + 56, boxW - 64);
      }
    }
    ctx.textAlign = 'left';

    // Conclusion en italique serif sous le bloc de chiffres
    if (slide.caption) {
      const capTop = boxY + boxH + (isWide ? 48 : 68);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(M, capTop - 24.5); ctx.lineTo(M + 56, capTop - 24.5); ctx.stroke();
      ctx.fillStyle = T.ink;
      ctx.font = `italic 400 ${isWide ? 32 : 36}px ${serifFont}`;
      wrapText(ctx, slide.caption, boxW, 3).forEach((l, k) => ctx.fillText(l, M, capTop + 16 + k * (isWide ? 44 : 50), boxW));
    }
    return true;
  }

  const isLongTitle = String(slide.title || '').trim().length > 60;

  if (isWide) {
    if (slide.kind === 'closing') {
      ctx.fillStyle = T.darkBar;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = T.accentLight;
      ctx.font = '600 22px Inter, sans-serif';
      ctx.fillText((meta.author || 'Studio Exécutif').toUpperCase(), M, 84, W - M * 2);
      ctx.fillStyle = T.darkText;
      const ft = fitTitle(ctx, slide.title || 'À vous de jouer.', W - M * 2, isLongTitle ? 3 : 2, layout.titleSize + 10, 42, fontCfg.titleFont, fontCfg.uppercase);
      ft.lines.forEach((l, i) => ctx.fillText(l, M, 340 + i * (ft.size * 1.18)));
      ctx.fillStyle = T.isExec ? T.muted : '#CBD5E1';
      ctx.font = '500 32px Inter, sans-serif';
      wrapText(ctx, slide.caption || 'Répondez en commentaire.', W - M * 2, 2).forEach((l, i) => ctx.fillText(l, M, 550 + i * 48));
      ctx.fillStyle = T.accentLight;
      ctx.font = '600 24px Inter, sans-serif';
      ctx.fillText(meta.tagline || 'Présentation exécutive', M, H - 64, W - M * 2);
      return true;
    }

    const leftW = layout.textBox.w;
    const titleWeight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
    ctx.fillStyle = T.ink;
    const ft = fitTitle(ctx, slide.title || '', leftW, isLongTitle ? 4 : 3, layout.titleSize, 32, fontCfg.titleFont, fontCfg.uppercase, titleWeight);
    ctx.font = `${titleWeight} ${ft.size}px ${fontCfg.titleFont}`;
    ft.lines.forEach((l, i) => ctx.fillText(l, M, 188 + i * (ft.size * layout.lineHeight), leftW));
    const titleBottom = 188 + ft.lines.length * (ft.size * layout.lineHeight);

    if (slide.caption) {
      ctx.fillStyle = T.muted;
      ctx.font = '500 26px Inter, sans-serif';
      wrapText(ctx, slide.caption, leftW, 4).forEach((l, i) => ctx.fillText(l, M, Math.max(390, titleBottom + 32) + i * 38, leftW));
    }

    if (slide.leftCol || slide.rightCol) {
      const [lb, ls] = (slide.leftCol || '').split('|').map(s => s.trim());
      const [rb, rs] = (slide.rightCol || '').split('|').map(s => s.trim());
      ctx.fillStyle = T.accent;
      ctx.font = '800 44px Inter, sans-serif';
      ctx.fillText(lb || '', M, 710, Math.floor(leftW * 0.48));
      ctx.fillText(rb || '', M + Math.floor(leftW * 0.52), 710, Math.floor(leftW * 0.48));
      ctx.fillStyle = T.ink;
      ctx.font = '600 22px Inter, sans-serif';
      if (ls) ctx.fillText(ls, M, 748, Math.floor(leftW * 0.48));
      if (rs) ctx.fillText(rs, M + Math.floor(leftW * 0.52), 748, Math.floor(leftW * 0.48));
    }

    const vx = layout.imageBox.x, vy = layout.imageBox.y, vw = layout.imageBox.w, vh = layout.imageBox.h;
    const cycleSteps = slide.cycleSteps || slide.analysis?.cycleSteps || slide.pillars;
    const pillarItems = slide.pillars?.length ? slide.pillars : slide.analysis?.enumItems;
    if (slide.kind === 'cycle') drawCycleDiagram(ctx, vx, vy, vw, vh, T, cycleSteps);
    else if (slide.kind === 'pillars') drawPillarsGrid(ctx, vx, vy, vw, vh, pillarItems, T);
    else if (slide.kind === 'timeline') drawTimeline(ctx, vx, vy, vw, vh, pillarItems, T);
    else if (slide.kind === 'split') drawSplitCompare(ctx, vx, vy, vw, vh, slide, T);
    else if (slide.kind === 'quote') drawQuoteStage(ctx, vx, vy, vw, vh, slide, T);
    else if (slide.kind === 'radar') drawRadarChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else if (slide.kind === 'bar') drawBarChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else if (slide.kind === 'line') drawLineChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else if (slide.kind === 'donut') drawDonutChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else {
      const img = preloadedImg;
      if (img) drawStyledCoverImage(ctx, img, vx, vy, vw, vh, cornerCfg.r, styleId, T, layout.focal, layout.overlay);
      else {
        if (!T.isExec) {
          ctx.fillStyle = T.soft;
          roundRect(ctx, vx, vy, vw, vh, cornerCfg.r); ctx.fill();
        } else {
          ctx.strokeStyle = T.line; ctx.lineWidth = 1; ctx.strokeRect(vx + 0.5, vy + 0.5, vw - 1, vh - 1);
        }
        if (slide.loading) {
          ctx.fillStyle = T.muted;
          ctx.textAlign = 'center';
          ctx.font = '600 24px Inter, sans-serif';
          ctx.fillText('Génération en cours…', vx + vw / 2, vy + vh / 2, vw - 48);
          ctx.textAlign = 'left';
        }
      }
    }
    drawAttributionFooter(ctx, slide, T, W, H, M);
    return true;
  }

  // 4:5 LinkedIn Carousel layout
  const titleWeight45 = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  ctx.fillStyle = T.ink;
  const ft = fitTitle(ctx, slide.title || '', W - M * 2, isLongTitle ? 3 : 2, layout.titleSize, 26, fontCfg.titleFont, fontCfg.uppercase, titleWeight45);
  ctx.font = `${titleWeight45} ${ft.size}px ${fontCfg.titleFont}`;
  ctx.textAlign = titleAlign;
  const tx = titleAlign === 'center' ? W / 2 : M;
  ft.lines.forEach((l, i) => ctx.fillText(l, tx, 162 + i * (ft.size * layout.lineHeight), W - M * 2));
  ctx.textAlign = 'left';

  const stageY = slide.kind === 'closing' ? 255 : (isLongTitle ? 372 : 338);
  const stageH = slide.kind === 'closing' ? 855 : (isLongTitle ? 610 : 645);
  const cycleSteps45 = slide.cycleSteps || slide.analysis?.cycleSteps || slide.pillars;
  const pillarItems45 = slide.pillars?.length ? slide.pillars : slide.analysis?.enumItems;

  if (slide.kind === 'cycle') {
    drawCycleDiagram(ctx, 0, stageY, W, stageH, T, cycleSteps45);
  } else if (slide.kind === 'pillars') {
    drawPillarsGrid(ctx, 0, stageY, W, stageH, pillarItems45, T);
  } else if (slide.kind === 'timeline') {
    drawTimeline(ctx, 0, stageY, W, stageH, pillarItems45, T);
  } else if (slide.kind === 'split') {
    drawSplitCompare(ctx, 0, stageY, W, stageH, slide, T);
  } else if (slide.kind === 'quote') {
    drawQuoteStage(ctx, 0, stageY, W, stageH, slide, T);
  } else if (slide.kind === 'radar') {
    drawRadarChart(ctx, 0, stageY, W, stageH, slide, T, cornerCfg.r);
  } else if (slide.kind === 'bar') {
    drawBarChart(ctx, 0, stageY, W, stageH, slide, T, cornerCfg.r);
  } else if (slide.kind === 'line') {
    drawLineChart(ctx, 0, stageY, W, stageH, slide, T, cornerCfg.r);
  } else if (slide.kind === 'donut') {
    drawDonutChart(ctx, 0, stageY, W, stageH, slide, T, cornerCfg.r);
  } else {
    const img = preloadedImg;
    const padX = T.isExec ? M : 0;
    const rad = T.isExec ? 0 : cornerCfg.r;
    if (img) drawStyledCoverImage(ctx, img, padX, stageY, W - padX * 2, stageH, rad, styleId, T, layout.focal, layout.overlay);
    else {
      if (T.isExec) {
        ctx.strokeStyle = T.line || '#2b2a27';
        ctx.lineWidth = 1;
        ctx.strokeRect(padX + 0.5, stageY + 0.5, W - padX * 2 - 1, stageH - 1);
      } else {
        ctx.fillStyle = T.soft;
        roundRect(ctx, padX, stageY, W - padX * 2, stageH, rad); ctx.fill();
      }
      if (slide.loading) {
        ctx.fillStyle = T.muted;
        ctx.textAlign = 'center';
        ctx.font = '600 24px Inter, sans-serif';
        ctx.fillText('Génération du visuel…', W / 2, stageY + stageH / 2 - 14, W - 96);
        ctx.textAlign = 'left';
      }
    }
  }

  if (slide.kind === 'closing') {
    const barY = 1110;
    ctx.fillStyle = T.darkBar;
    ctx.fillRect(0, barY, W, H - barY);
    ctx.fillStyle = T.darkText;
    ctx.font = '800 50px Inter, sans-serif';
    ctx.fillText(slide.caption || 'Répondez en commentaire.', M, barY + 104, W - M * 2);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 26px Inter, sans-serif';
    ctx.fillText([meta.author, meta.tagline].filter(Boolean).join(' · '), M, barY + 186, W - M * 2 - 210);
    ctx.fillStyle = T.accentLight;
    ctx.textAlign = 'right';
    ctx.font = '700 28px Inter, sans-serif';
    ctx.fillText('Enregistrez', W - M, barY + 186);
    ctx.textAlign = 'left';
    drawAttributionFooter(ctx, slide, T, W, H, M);
    return true;
  }

  const footY = stageY + stageH;
  const hasCols = !!(slide.leftCol || slide.rightCol);

  if (slide.kind === 'metrics' && hasCols) {
    const [lBig, lSub] = (slide.leftCol || '').split('|').map(s => s.trim());
    const [rBig, rSub] = (slide.rightCol || '').split('|').map(s => s.trim());
    ctx.textAlign = 'center';
    ctx.fillStyle = T.accent;
    ctx.font = '800 66px Inter, sans-serif';
    ctx.fillText(lBig || '', W * 0.28, footY + 92, 420);
    ctx.fillText(rBig || '', W * 0.72, footY + 92, 420);
    ctx.fillStyle = T.ink;
    ctx.font = '700 28px Inter, sans-serif';
    ctx.fillText(lSub || '', W * 0.28, footY + 134, 420);
    ctx.fillText(rSub || '', W * 0.72, footY + 134, 420);
    ctx.textAlign = 'left';
    if (slide.caption) {
      ctx.fillStyle = T.ink;
      ctx.font = '700 32px Inter, sans-serif';
      wrapText(ctx, slide.caption, W - M * 2, 2).forEach((l, k) => ctx.fillText(l, M, footY + 218 + k * 42));
    }
  } else if (slide.kind === 'cover') {
    if (hasCols) {
      ctx.textAlign = 'center';
      ctx.fillStyle = T.ink;
      ctx.font = '800 44px Inter, sans-serif';
      ctx.fillText((slide.leftCol || '').split('|')[0].trim(), W * 0.27, footY + 92, 430);
      ctx.fillStyle = T.accent;
      ctx.fillText((slide.rightCol || '').split('|')[0].trim(), W * 0.73, footY + 92, 430);
      ctx.textAlign = 'left';
    } else if (slide.caption) {
      ctx.fillStyle = T.ink;
      ctx.font = '700 36px Inter, sans-serif';
      wrapText(ctx, slide.caption, W - M * 2, 2).forEach((l, k) => ctx.fillText(l, M, footY + 94 + k * 46));
    }
    ctx.fillStyle = T.ink;
    ctx.font = '700 28px Inter, sans-serif';
    ctx.fillText(meta.theme || slide.caption || '', M, H - 64, total > 1 ? W - M * 2 - 200 : W - M * 2);
    if (total > 1) {
      ctx.fillStyle = T.accent;
      ctx.textAlign = 'right';
      ctx.font = '700 30px Inter, sans-serif';
      ctx.fillText('Glissez →', W - M, H - 64);
    }
    ctx.textAlign = 'left';
  } else if (slide.kind !== 'split' && slide.kind !== 'quote') {
    let nextY = footY + 86;
    if (hasCols) {
      const [lH, lS] = (slide.leftCol || '').split('|').map(s => s.trim());
      const [rH, rS] = (slide.rightCol || '').split('|').map(s => s.trim());
      const colW = (W - M * 2 - 32) / 2;
      ctx.fillStyle = T.ink;
      ctx.font = '800 34px Inter, sans-serif';
      ctx.fillText(lH || '', M, nextY, colW);
      ctx.fillText(rH || '', W / 2 + 16, nextY, colW);
      ctx.fillStyle = T.muted;
      ctx.font = '500 26px Inter, sans-serif';
      if (lS) ctx.fillText(lS, M, nextY + 38, colW);
      if (rS) ctx.fillText(rS, W / 2 + 16, nextY + 38, colW);
      nextY += 108;
    }
    if (slide.caption) {
      const capNorm = String(slide.caption).toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, ' ').trim();
      const diagItems = slide.kind === 'pillars'
        ? (slide.pillars?.length ? slide.pillars : slide.analysis?.enumItems || [])
        : (slide.kind === 'cycle' ? (slide.cycleSteps || slide.analysis?.cycleSteps || []) : []);
      const diagNorm = diagItems.map(it => String(it).split('|')[0]).join(' ').toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, ' ').trim();
      const isRedundantDiagCaption = diagNorm.length >= 10 && capNorm && (diagNorm.includes(capNorm) || capNorm.includes(diagNorm));
      if (!isRedundantDiagCaption) {
        ctx.fillStyle = T.ink;
        ctx.font = '700 36px Inter, sans-serif';
        wrapText(ctx, slide.caption, W - M * 2, 3).forEach((l, k) => ctx.fillText(l, M, nextY + k * 48));
      }
    }
  } else if (slide.caption) {
    ctx.fillStyle = T.ink;
    ctx.font = '700 34px Inter, sans-serif';
    wrapText(ctx, slide.caption, W - M * 2, 2).forEach((l, k) => ctx.fillText(l, M, footY + 96 + k * 44));
  }
  drawAttributionFooter(ctx, slide, T, W, H, M);
  return true;
}
