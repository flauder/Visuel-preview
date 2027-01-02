/* High-fidelity Canvas 2D renderer for Studio Exécutif PWA.
 * 6 curated editorial themes + 11 visual/shape layouts + 4:5 & 16:9 support.
 */

import { getDefaultChartData, chartDataStatus, kpiFieldPending } from './engine/chartdata.js';
import { computeSlideLayout } from './engine/layout.js';
import { isDuplicateCaption } from './engine/semantic.js';
import { ANTV_KINDS, getDiagramImage, parseItems } from './infographic.js';
import { pickIcons, drawIcon } from './engine/icons.js';
import { planEntryFor } from './engine/genvisual.js';
import { drawGenerativeVisual as drawGenerativeRaw, accentOnDark } from './genart.js';
import { findContentBox } from './engine/crop.js';
import { ensureFontsLoaded, applyFontsToContext, resolveFonts, failedFontFamilies } from './fonts.js';
import { buildHitRegions, displayedList } from './engine/hitregions.js';
import { readDataArt, DATA_ART_KINDS } from './engine/dataart.js';

/* ---------- Zones de texte dessinées (édition directe sur la slide) ----------
 * Pendant un rendu demandé avec meta.hitRegions, chaque ligne de texte d'un champ de la slide est enregistrée
 * (police, couleur, alignement, position) ; meta.hideField masque le texte de ce champ (la saisie le remplace).
 * Le dessin est synchrone : un seul enregistrement à la fois. */
let hitRec = null;
let hitField = null;
let hitHide = null;
let hitScale = 1;
// Groupe de phrases du titre en cours de dessin (titre en deux phrases : la seconde sur sa propre ligne)
let hitGroup = 0;
const hitStore = new WeakMap();
const hookedCtx = new WeakSet();
/** Zones de texte du dernier rendu de ce canvas demandé avec meta.hitRegions (unités de la slide). */
export function getHitRegions(canvas) { return hitStore.get(canvas) || []; }
const tf = id => { hitField = hitRec ? id : null; };
const tfEnd = () => { hitField = null; };
function recordText(ctx, id, text, x, y, maxW) {
  const m = ctx.getTransform();
  const k = Math.hypot(m.a, m.b) / hitScale;
  const mt = ctx.measureText(String(text));
  let w = mt.width;
  if (maxW > 0 && w > maxW) w = maxW;
  hitRec.push({
    id, text: String(text),
    x: (m.a * x + m.c * y + m.e) / hitScale, y: (m.b * x + m.d * y + m.f) / hitScale, k,
    w: w * k, maxW: maxW > 0 ? maxW * k : 0,
    g: hitGroup, font: ctx.font, color: typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '#888888',
    align: ctx.textAlign, baseline: ctx.textBaseline, ls: parseFloat(ctx.letterSpacing) || 0,
    asc: (mt.fontBoundingBoxAscent ?? mt.actualBoundingBoxAscent) * k, desc: (mt.fontBoundingBoxDescent ?? mt.actualBoundingBoxDescent) * k
  });
}
/* Traitement des images (bichromie) et « titre derrière le sujet » : état du rendu en cours. */
let imageTreatment = 'none';
let duoTheme = null;
let currentDepthMask = null;
const treatedCache = new WeakMap();
function duoGrainTile() {
  if (duoGrainTile.c) return duoGrainTile.c;
  const c = document.createElement('canvas'); c.width = c.height = 160;
  const g = c.getContext('2d'); const d = g.createImageData(160, 160);
  let x = 123456789;
  for (let i = 0; i < d.data.length; i += 4) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; const v = 128 + (((x >>> 0) % 96) - 48); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return (duoGrainTile.c = c);
}
/** Bichromie noir chaud et champagne (aucune lecture de pixels : compatible avec toute source d'image). */
function treatedImage(img) {
  if (!img || img._treated || typeof document === 'undefined') return img;
  const key = `${duoTheme?.dark}|${duoTheme?.mid}`;
  let byKey = treatedCache.get(img);
  if (byKey?.has(key)) return byKey.get(key);
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) return img;
  const k = Math.min(1, 1800 / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'color'; g.fillStyle = duoTheme?.mid || '#9a7a4c'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'soft-light'; g.fillStyle = duoTheme?.dark || '#15120f'; g.globalAlpha = 0.45; g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 0.07; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(duoGrainTile(), 'repeat'); g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  c._treated = true; c._box = img._box;
  if (!byKey) { byKey = new Map(); treatedCache.set(img, byKey); }
  byKey.set(key, c);
  return c;
}
/** Sujet détouré (même cadrage que la photo) : l'image, masquée par le masque alpha du détourage. */
function cutoutImage(img, mask) {
  const base = imageTreatment === 'duotone' ? treatedImage(img) : img;
  const w = base.naturalWidth || base.width, h = base.naturalHeight || base.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(base, 0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, 0, 0, w, h);
  c._treated = true; c._box = img._box;
  return c;
}

/** Visuels génératifs : même bichromie que les photos (le support entier forme une série). */
const duoScratchPool = [];
function duoScratch(i, w, h) {
  let c = duoScratchPool[i];
  if (!c) { c = document.createElement('canvas'); duoScratchPool[i] = c; }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}
function drawGenerativeVisual(ctx, box, spec, T, opts) {
  if (imageTreatment !== 'duotone' || typeof document === 'undefined' || !ctx.canvas) return drawGenerativeRaw(ctx, box, spec, T, opts);
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  // Deux toiles de travail réutilisées (rendu synchrone) : plus de deux canvas plein format créés à chaque appel
  const off = duoScratch(0, cw, ch);
  const g = off.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cw, ch);
  g.setTransform(ctx.getTransform());
  const res = drawGenerativeRaw(g, box, spec, T, opts);
  const t = duoScratch(1, cw, ch);
  const h = t.getContext('2d');
  h.setTransform(1, 0, 0, 1, 0, 0); h.globalAlpha = 1; h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, cw, ch);
  h.drawImage(off, 0, 0);
  h.globalCompositeOperation = 'saturation'; h.fillStyle = '#808080'; h.fillRect(0, 0, cw, ch);
  h.globalCompositeOperation = 'color'; h.fillStyle = duoTheme?.mid || '#9a7a4c'; h.fillRect(0, 0, cw, ch);
  h.globalCompositeOperation = 'soft-light'; h.globalAlpha = 0.4; h.fillStyle = duoTheme?.dark || '#15120f'; h.fillRect(0, 0, cw, ch);
  h.globalAlpha = 0.06; h.globalCompositeOperation = 'overlay'; h.fillStyle = h.createPattern(duoGrainTile(), 'repeat'); h.fillRect(0, 0, cw, ch);
  // Transparence d'origine conservée : seul le visuel est teinté, jamais le fond
  h.globalAlpha = 1; h.globalCompositeOperation = 'destination-in'; h.drawImage(off, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(t, 0, 0); ctx.restore();
  return res;
}

/* Fil continu : boîtes de tous les textes dessinés (unités de la slide), pour que la ligne passe entre les mots. */
let threadRec = null;
let threadScale = 1;
const threadHooked = new WeakSet();
function hookThreadText(ctx) {
  if (threadHooked.has(ctx)) return;
  threadHooked.add(ctx);
  const draw = ctx.fillText;
  if (typeof draw !== 'function') return;
  try {
    Object.defineProperty(ctx, 'fillText', {
      configurable: true, writable: true,
      value: function fillText(text, x, y, maxW) {
        if (threadRec && String(text).trim()) {
          try {
            const m = this.getTransform();
            const mt = this.measureText(String(text));
            let w = mt.width; if (maxW > 0 && w > maxW) w = maxW;
            const k = Math.hypot(m.a, m.b) / threadScale;
            const X = (m.a * x + m.c * y + m.e) / threadScale, Y = (m.b * x + m.d * y + m.f) / threadScale;
            const ww = w * k;
            const left = this.textAlign === 'center' ? X - ww / 2 : (this.textAlign === 'right' || this.textAlign === 'end') ? X - ww : X;
            const asc = (mt.actualBoundingBoxAscent || mt.fontBoundingBoxAscent || 20) * k, desc = (mt.actualBoundingBoxDescent || 6) * k;
            threadRec.push({ x0: left, x1: left + ww, y0: Y - asc, y1: Y + desc });
          } catch { /* mesure impossible : texte ignoré */ }
        }
        return arguments.length > 3 ? draw.call(this, text, x, y, maxW) : draw.call(this, text, x, y);
      }
    });
  } catch { /* contexte non modifiable */ }
}
function hookFillText(ctx) {
  if (hookedCtx.has(ctx)) return;
  hookedCtx.add(ctx);
  const draw = ctx.fillText;
  if (typeof draw !== 'function') return;
  try {
    Object.defineProperty(ctx, 'fillText', {
      configurable: true, writable: true,
      value: function fillText(text, x, y, maxW) {
        if (hitRec && hitField) {
          recordText(this, hitField, text, x, y, maxW);
          if (hitHide === hitField) return undefined;
        }
        return arguments.length > 3 ? draw.call(this, text, x, y, maxW) : draw.call(this, text, x, y);
      }
    });
  } catch { /* contexte non modifiable : pas d'édition directe */ }
}
/* Schéma AntV : textes de l'image (positions mesurées dans la SVG) rapportés à la zone du schéma. */
function recordAntvTexts(ctx, slide, img, box, T) {
  const texts = img.__texts;
  const fit = img.__fit;
  if (!hitRec || !Array.isArray(texts) || !fit || !(fit.w > 0)) return;
  const field = slide.kind === 'cycle' ? 'cycleSteps' : 'pillars';
  const parsed = displayedList(slide, field).map(raw => parseItems([raw])[0] || null);
  const used = new Set();
  const f = box.w / fit.w;
  for (const t of texts) {
    let id = null;
    for (let i = 0; i < parsed.length && !id; i++) {
      const it = parsed[i];
      if (!it) continue;
      if (!used.has(`${i}.0`) && it.label === t.text) id = `${i}.0`;
      else if (!used.has(`${i}.1`) && it.desc && it.desc === t.text) id = `${i}.1`;
    }
    if (!id) continue;
    used.add(id);
    const size = t.size * f;
    ctx.save();
    ctx.font = `${t.fontStyle === 'italic' ? 'italic ' : ''}${t.weight} ${size}px ${t.family}`;
    const mt = ctx.measureText('Hg');
    ctx.restore();
    const asc = mt.fontBoundingBoxAscent ?? size * 0.8;
    const desc = mt.fontBoundingBoxDescent ?? size * 0.2;
    const lines = t.lines.length ? t.lines : [{ top: t.y, bottom: t.y + t.h, left: t.x, right: t.x + t.w }];
    const L = l => ({ top: box.y + (l.top - fit.y) * f, bottom: box.y + (l.bottom - fit.y) * f, left: box.x + (l.left - fit.x) * f, right: box.x + (l.right - fit.x) * f });
    const ls = lines.map(L);
    const content = ls[0].bottom - ls[0].top;
    const fieldId = `${field}.${id}`;
    const rx = box.x + (t.x - fit.x) * f;
    const rec = {
      id: fieldId, box: true,
      x: Math.min(...ls.map(l => l.left)), y: ls[0].top, w: Math.max(...ls.map(l => l.right)) - Math.min(...ls.map(l => l.left)), h: ls[ls.length - 1].bottom - ls[0].top,
      size, family: t.family, weight: t.weight, fontStyle: t.fontStyle, color: t.color, align: t.align,
      lineHeight: ls.length > 1 ? (ls[ls.length - 1].top - ls[0].top) / (ls.length - 1) : Math.max(t.lineHeight * f, content),
      asc, desc, firstBaseline: ls[0].top + (content - (asc + desc)) / 2 + asc,
      lines: ls.map(() => ''),
      lineBoxes: ls.map(l => ({ x: l.left, y: l.top, w: l.right - l.left, h: l.bottom - l.top }))
    };
    // Zone de saisie : largeur de la boîte de texte AntV (le retour à la ligne y est calculé)
    rec.boxX = rx;
    rec.boxW = t.w * f;
    hitRec.push(rec);
    if (hitHide === fieldId) {
      ctx.save();
      ctx.fillStyle = T.bg;
      ctx.fillRect(rec.x - 4, rec.y - 4, rec.w + 8, rec.h + 8);
      ctx.restore();
    }
  }
}

export const THEMES = {
  executif:  { label: 'Exécutif sobre',       bg: '#0b0b0a', surface: '#121210', soft: '#161614', ink: '#ece8e1', muted: '#b9b5ae', secondary: '#a8a196', line: '#2b2a27', accent: '#b9a27a', accentAlt: '#a9b4c2', accentLight: '#b9a27a', darkBar: '#0b0b0a', darkText: '#ece8e1', pastels: ['#141412', '#141412', '#141412', '#141412'], pills: ['#1f1e1b', '#1f1e1b', '#1f1e1b', '#1f1e1b'], isExec: true },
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
  { id: 'closing',     label: 'Clôture & Appel à l’action' },
  { id: 'dots',        label: 'Chiffre en image · Points sur 100' },
  { id: 'dial',        label: 'Chiffre en image · Cadran de durées' },
  { id: 'units',       label: 'Chiffre en image · Carrés avant / après' }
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
    im.onload = () => { im._box = measureContentBox(im); resolve(im); };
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

// Zone utile de l'image (sans bandes ni liserés de bord), mesurée une fois au chargement.
function measureContentBox(im) {
  try {
    const nw = im.naturalWidth || im.width;
    const nh = im.naturalHeight || im.height;
    if (!nw || !nh || typeof document === 'undefined') return null;
    const w = 64;
    const h = Math.max(16, Math.min(256, Math.round(w * nh / nw)));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    const box = findContentBox(g.getImageData(0, 0, w, h));
    c.width = c.height = 0;
    return box;
  } catch {
    return null; // image d'une autre origine non lisible : image entière
  }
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

function splitLongWord(ctx, word, maxW) {
  if (!(maxW > 0) || ctx.measureText(word).width <= maxW) return [word];
  // Mot composé : coupe d'abord après le trait d'union (« rendez- / vous »), jamais au milieu d'une syllabe
  if (/\p{L}-\p{L}/u.test(word)) {
    const bits = word.split(/(?<=-)/);
    const out = [];
    let cur = '';
    for (const b of bits) {
      if (cur && ctx.measureText(cur + b).width > maxW) { out.push(cur); cur = b; }
      else cur += b;
    }
    if (cur) out.push(cur);
    if (out.every(x => ctx.measureText(x).width <= maxW)) return out;
  }
  const parts = [];
  let cur = '';
  for (const ch of Array.from(word)) {
    if (cur && ctx.measureText(cur + ch).width > maxW) { parts.push(cur); cur = ch; }
    else cur += ch;
  }
  if (cur) parts.push(cur);
  return parts;
}

function wrapTextInfo(ctx, text, maxW, maxLines = 4) {
  const paragraphs = String(text || '').split(/\n/);
  const out = [];
  let truncated = false;
  for (const para of paragraphs) {
    const cleanPara = para
      .replace(/[ \t]+/g, ' ')
      .trim()
      .replace(/(\p{L})'(\p{L})/gu, '$1\u2019$2')
      .replace(/ ([?!:;»])/g, '\u00A0$1')
      .replace(/([«]) /g, '$1\u00A0');
    // Mot plus large que la colonne (URL, identifiant) : découpé à la largeur mesurée
    const words = cleanPara.split(' ').filter(Boolean).flatMap(w => splitLongWord(ctx, w, maxW));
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

// Taille des titres choisie par l'utilisateur (90 à 115 %), fixée au début de chaque rendu synchrone.
let titleScaleCur = 1;

function fitTitle(ctx, text, maxW, maxLines, startSize, minSize = 22, fontFamily = 'Inter, sans-serif', uppercase = false, fontWeight = 800) {
  startSize = Math.round(startSize * titleScaleCur);
  minSize = Math.round(minSize * titleScaleCur);
  const raw = uppercase ? String(text || '').toUpperCase() : String(text || '');
  const floorSize = Math.min(minSize, 24);
  let size = uppercase ? Math.round(startSize * 0.88) : startSize;
  ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
  let res = wrapTextInfo(ctx, raw, maxW, maxLines);
  // Un titre ne coupe jamais un mot au milieu : la taille baisse tant qu'un mot seul dépasse la colonne
  const words = raw.split(/\s+/).filter(Boolean);
  const wordTooWide = () => words.some(w => ctx.measureText(w).width > maxW);
  while (size > floorSize && (res.truncated || wordTooWide() || res.lines.some(l => ctx.measureText(l).width > maxW))) {
    size -= 4;
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    res = wrapTextInfo(ctx, raw, maxW, maxLines);
  }
  if (res.truncated) {
    // Jamais de texte coupé : autorise des lignes supplémentaires plutôt que tronquer
    res = wrapTextInfo(ctx, raw, maxW, maxLines + 4);
  }
  res = balanceTitleLines(ctx, raw, maxW, res);
  return { size, lines: res.lines };
}

/** Pas de mot seul en dernière ligne d'un titre (« … plus / vite ») : colonne resserrée par pas de 6 %
 *  tant que le nombre de lignes ne change pas ; sinon le découpage d'origine est gardé. */
function balanceTitleLines(ctx, raw, maxW, res) {
  const last = res.lines[res.lines.length - 1] || '';
  if (res.lines.length < 2 || /\s/.test(last.trim()) || ctx.measureText(last).width >= 0.4 * ctx.measureText(res.lines[res.lines.length - 2]).width) return res;
  const words = String(raw).split(/\s+/).filter(Boolean);
  for (const k of [0.94, 0.88, 0.82]) {
    if (words.some(w => ctx.measureText(w).width > maxW * k)) break;
    const alt = wrapTextInfo(ctx, raw, maxW * k, res.lines.length);
    const altLast = alt.lines[alt.lines.length - 1] || '';
    if (!alt.truncated && alt.lines.length === res.lines.length && /\s/.test(altLast.trim())) return alt;
  }
  return res;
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

/* ---------- Traitement photo éditorial, identique sur tout le deck ----------
 * Règle générale (aucun cas particulier) : désaturation partielle, teinte de l'univers en
 * lumière douce, lavis « duotone » léger pour les univers sombres, vignette et grain fin.
 * Le même traitement s'applique à la slide active, aux vignettes et aux exports. */
const PHOTO_TREATMENTS = {
  executif:    { sat: 0.30, tint: [185, 162, 122], tintA: 0.16, wash: [38, 30, 20], washA: 0.16, vignette: 0.52, grain: 0.10 },
  cinematique: { sat: 0.26, tint: [56, 189, 248], tintA: 0.05, wash: [11, 17, 32], washA: 0.30, vignette: 0.60, grain: 0.11 },
  magazine:    { sat: 0.12, tint: [194, 65, 12], tintA: 0.05, wash: null, washA: 0, vignette: 0.26, grain: 0.08 },
  humain:      { sat: 0.04, tint: [243, 214, 170], tintA: 0.14, wash: null, washA: 0, vignette: 0.22, grain: 0.07 },
  minimaliste: { sat: 0.08, tint: null, tintA: 0, wash: null, washA: 0, vignette: 0.14, grain: 0.05 },
  marque:      { sat: 0.08, tint: null, tintA: 0, wash: null, washA: 0, vignette: 0.16, grain: 0.05 }
};
let activeTreatment = null;

function bgLuminance(hex) {
  const c = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(c)) return 1;
  const n = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
  return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2];
}

export function photoTreatmentFor(meta = {}, T = {}) {
  const id = meta.universeId || (T.isExec ? 'executif' : '');
  if (PHOTO_TREATMENTS[id]) return PHOTO_TREATMENTS[id];
  return bgLuminance(T.bg) < 0.2 ? PHOTO_TREATMENTS.cinematique : PHOTO_TREATMENTS.minimaliste;
}

// Grain : tuile de bruit déterministe (identique d'un rendu à l'autre), créée une seule fois.
let grainTile = null;
function getGrainTile() {
  if (grainTile !== null) return grainTile;
  grainTile = false;
  try {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return false;
    const c = document.createElement('canvas');
    c.width = 160; c.height = 160;
    const g = c.getContext('2d');
    if (!g || typeof g.createImageData !== 'function') return false;
    const im = g.createImageData(160, 160);
    let seed = 0x2f6b9e1d;
    for (let i = 0; i < im.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = 128 + (((seed >>> 24) & 255) - 128) * 0.85;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    grainTile = c;
  } catch {
    grainTile = false;
  }
  return grainTile;
}

function drawGrain(ctx, x, y, w, h, alpha) {
  if (!alpha || typeof ctx.createPattern !== 'function') return;
  const tile = getGrainTile();
  if (!tile) return;
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function treatPhoto(ctx, x, y, w, h, tr) {
  if (!tr) return;
  ctx.save();
  if (tr.sat) {
    ctx.globalCompositeOperation = 'saturation';
    ctx.globalAlpha = tr.sat;
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(x, y, w, h);
  }
  if (tr.wash && tr.washA) {
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = tr.washA;
    ctx.fillStyle = `rgb(${tr.wash.join(',')})`;
    ctx.fillRect(x, y, w, h);
  }
  if (tr.tint && tr.tintA) {
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = tr.tintA;
    ctx.fillStyle = `rgb(${tr.tint.join(',')})`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  if (tr.vignette) {
    const r = Math.max(w, h);
    const g = ctx.createRadialGradient(x + w / 2, y + h * 0.46, r * 0.28, x + w / 2, y + h * 0.46, r * 0.82);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${tr.vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
  drawGrain(ctx, x, y, w, h, tr.grain);
}

// Fond des slides sans photo en univers sombre : profondeur très douce (lumière en haut à gauche) et grain fin.
function drawPaperDepth(ctx, W, H, T) {
  if (bgLuminance(T.bg) >= 0.2) return;
  ctx.save();
  const g = ctx.createRadialGradient(W * 0.18, H * 0.08, 0, W * 0.18, H * 0.08, Math.max(W, H) * 1.05);
  g.addColorStop(0, 'rgba(236,232,225,0.045)');
  g.addColorStop(0.55, 'rgba(236,232,225,0.012)');
  g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  drawGrain(ctx, 0, 0, W, H, 0.045);
}

function drawCoverImage(ctx, img, x, y, w, h, radius = 0, focal = { fx: 0.5, fy: 0.5 }) {
  if (imageTreatment === 'duotone' && img && !img._treated) img = treatedImage(img);
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  // Recadrage « cover » sur la zone utile de l'image (bandes et liserés de bord exclus) :
  // l'image remplit toujours tout le cadre, quel que soit son ratio.
  const fullW = img.naturalWidth || img.width || 1;
  const fullH = img.naturalHeight || img.height || 1;
  const b = img._box || { x: 0, y: 0, w: 1, h: 1 };
  const sx0 = fullW * b.x, sy0 = fullH * b.y;
  const nw = Math.max(1, fullW * b.w);
  const nh = Math.max(1, fullH * b.h);
  const scale = Math.max(w / nw, h / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  const fx = Math.max(0, Math.min(1, typeof focal?.fx === 'number' ? focal.fx : 0.5));
  const fy = Math.max(0, Math.min(1, typeof focal?.fy === 'number' ? focal.fy : 0.5));
  // Fil continu : la ligne s'efface devant le sujet de la photo (zone autour du point focal)
  if (threadRec && img) {
    // Image en colonne (image et texte) : toute la colonne ; pleine page : la zone du sujet autour du point focal
    const half = w < 700 ? 0.5 : 0.22;
    threadRec.push({ x0: x + w * Math.max(0, fx - half), x1: x + w * Math.min(1, fx + half), y0: y + h * (half === 0.5 ? 0 : Math.max(0, fy - 0.24)), y1: y + h, soft: true });
  }
  const ox = Math.min(0, Math.max(w - dw, w * 0.5 - dw * fx));
  const oy = Math.min(0, Math.max(h - dh, h * 0.5 - dh * fy));
  // Source = partie visible uniquement (évite tout débordement hors de la zone utile)
  const sx = sx0 + (-ox) / scale, sy = sy0 + (-oy) / scale;
  ctx.drawImage(img, sx, sy, w / scale, h / scale, x, y, w, h);
  treatPhoto(ctx, x, y, w, h, activeTreatment);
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
    tf('cycleSteps.0.0'); ctx.fillText(labels[0], cx, cy - r - r * 0.72, w * 0.44);
    tf('cycleSteps.1.0'); ctx.fillText(labels[1], cx + r + r * 1.25, cy + 8, w * 0.3);
    tf('cycleSteps.2.0'); ctx.fillText(labels[2], cx, cy + r + r * 0.85, w * 0.44);
    tf('cycleSteps.3.0'); ctx.fillText(labels[3], cx - r - r * 1.25, cy + 8, w * 0.3);
    tfEnd();
  } else {
    const arLbl = r * 2.05;
    labels.forEach((lbl, i) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / labels.length;
      tf(`cycleSteps.${i}.0`);
      ctx.fillText(lbl, cx + Math.cos(ang) * arLbl, cy + Math.sin(ang) * arLbl + 8, w * 0.34);
      tfEnd();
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
    tf(`pillars.${i}.0`);
    ctx.fillText(head || `Étape ${i + 1}`, cardX + 24, cy + 44, cardW - 48);
    if (desc) {
      ctx.fillStyle = T.muted;
      ctx.font = '500 22px Inter, sans-serif';
      tf(`pillars.${i}.1`);
      wrapText(ctx, desc, cardW - 48, 2).forEach((l, k) => ctx.fillText(l, cardX + 24, cy + 80 + k * 28, cardW - 48));
    }
    tfEnd();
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
  tf('leftCol.0');
  wrapText(ctx, lH || 'Sans méthode', cw - 64, 3).forEach((l, k) => ctx.fillText(l, x + pad + 32, y + 140 + k * 52, cw - 64));
  if (lS) {
    ctx.fillStyle = T.muted;
    ctx.font = '500 26px Inter, sans-serif';
    tf('leftCol.1');
    wrapText(ctx, lS, cw - 64, 5).forEach((l, k) => ctx.fillText(l, x + pad + 32, y + 320 + k * 36, cw - 64));
  }
  tfEnd();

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
  tf('rightCol.0');
  wrapText(ctx, rH || 'Avec méthode', cw - 64, 3).forEach((l, k) => ctx.fillText(l, rx + 32, y + 140 + k * 52, cw - 64));
  if (rS) {
    ctx.fillStyle = exec ? T.muted : '#CBD5E1';
    ctx.font = '500 26px Inter, sans-serif';
    tf('rightCol.1');
    wrapText(ctx, rS, cw - 64, 5).forEach((l, k) => ctx.fillText(l, rx + 32, y + 320 + k * 36, cw - 64));
  }
  tfEnd();
}

function drawQuoteStage(ctx, x, y, w, h, slide, T) {
  // Citation éditoriale : guillemet typographique en serif, texte en serif, filet d'attribution.
  const exec = !!T.isExec;
  const pad = Math.round(w * 0.055);
  const ix = x + pad, iw = w - pad * 2;
  if (exec) {
    hRule(ctx, ix, y + 20, iw, T.line || '#2b2a27');
    hRule(ctx, ix, y + h - 20, iw, T.line || '#2b2a27');
  } else {
    ctx.fillStyle = T.darkBar;
    roundRect(ctx, ix, y + 20, iw, h - 40, 32); ctx.fill();
  }
  const ink = exec ? T.ink : T.darkText;
  const serifFont = '"Instrument Serif", Georgia, serif';
  ctx.fillStyle = exec ? T.accent : T.accentLight;
  ctx.font = `400 ${Math.round(Math.min(220, h * 0.36))}px ${serifFont}`;
  ctx.fillText('“', ix + 30, y + 20 + Math.round(Math.min(220, h * 0.36) * 0.78));
  const text = String(slide.quote || slide.caption || slide.title || '').trim();
  const ft = fitTitle(ctx, text, iw - 120, 5, Math.round(Math.min(64, w * 0.05)), 28, serifFont, false, 400);
  const lh = Math.round(ft.size * 1.12);
  const blockH = ft.lines.length * lh;
  const ty = y + Math.max(Math.round(h * 0.36), Math.round((h - blockH) / 2) + 30);
  ctx.fillStyle = ink;
  ctx.font = `400 ${ft.size}px ${serifFont}`;
  tf(slide.quote ? 'quote' : (slide.caption ? 'caption' : 'title'));
  ft.lines.forEach((l, k) => ctx.fillText(l, ix + 60, ty + k * lh, iw - 120));
  tfEnd();
  const ry = Math.min(y + h - 56, ty + (ft.lines.length - 1) * lh + 52);
  hRule(ctx, ix + 60, ry, 72, exec ? T.accent : T.accentLight, 1.5);
}

function hexAlpha(hex, a) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || ''));
  if (!m) return `rgba(128,128,128,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function setLetterSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

// Grammaire éditoriale des piliers : filet en tête de cellule, numéro « 01 » crénelé en accent,
// pictogramme Lucide fin aligné à droite (choisi selon le sens du libellé), libellé en titre,
// description en Inter sur deux à trois lignes.
function drawPillarsGrid(ctx, x, y, w, h, pillars, T, fontCfg = null) {
  const exec = !!T.isExec;
  const items = (pillars && pillars.length ? pillars : [
    'Clarté | Un message par page',
    'Preuve | Un chiffre ou un exemple',
    'Contraste | Avant / Après immédiat',
    'Action | Une question ouverte'
  ]).slice(0, 6).map(raw => {
    const [head, ...rest] = String(raw).split('|');
    return { label: (head || '').trim(), desc: rest.join(' ').trim() };
  });
  const n = items.length;
  if (!n) return;
  if (n <= 5 && items.every(it => !it.desc)) { drawPillarRows(ctx, x, y, w, h, items, T, fontCfg); return; }
  const ratio = w / h;
  const cols = n <= 2 ? n : n === 3 ? (ratio >= 2 ? 3 : 1) : n === 4 ? 2 : (ratio >= 1.6 ? 3 : 2);
  const rows = Math.ceil(n / cols);
  const gapX = Math.round(w * 0.045);
  const gapY = Math.round(h * 0.06);
  const cw = (w - gapX * (cols - 1)) / cols;
  // Cellules plafonnées (pas de grands vides) et grille centrée verticalement dans la zone.
  const chAvail = (h - gapY * (rows - 1)) / rows;
  const listMode = cols === 1;
  const k = Math.max(0.55, Math.min(1.15, cw / 430, chAvail / (listMode ? 200 : 300)));
  const icons = pickIcons(items);

  const lineColor = exec ? (T.line || '#2b2a27') : hexAlpha(T.ink, 0.16);
  const labelFont = exec ? '"Instrument Serif", Georgia, serif' : (fontCfg?.titleFont || 'Inter, sans-serif');
  const labelWeight = exec ? 400 : (fontCfg?.titleWeight || 800);
  const isSerif = /serif/i.test(labelFont) && !/sans-serif/i.test(labelFont.split(',')[0]);
  const baseLabel = Math.round((isSerif ? 54 : 40) * k);
  const descSize = Math.max(19, Math.round(23 * k));
  const descLH = Math.round(descSize * 1.42);
  const descMaxW = Math.min(cw * (listMode ? 0.8 : 0.92), descSize * (listMode ? 32 : 19));

  // Hauteur de cellule = contenu mesuré (libellé, description) + respiration, bornée par la zone :
  // jamais de grandes cellules vides ; le reste de la zone est réparti au-dessus et au-dessous.
  let natural = 0;
  for (const it of items) {
    ctx.font = `${labelWeight} ${baseLabel}px ${labelFont}`;
    const ll = Math.min(2, wrapText(ctx, it.label || '', cw - 4, 2).length || 1);
    ctx.font = `400 ${descSize}px Inter, sans-serif`;
    const dl = it.desc ? wrapText(ctx, it.desc, descMaxW, listMode ? 2 : 3).length : 0;
    const hgt = (listMode ? 100 : 126) * k + (ll - 1) * baseLabel * 1.08
      + (dl ? descSize * 1.75 + (dl - 1) * descLH + descSize * 0.4 : baseLabel * 0.3);
    natural = Math.max(natural, hgt);
  }
  const ch = Math.min(chAvail, Math.max(150 * k, natural + 70 * k));
  y += Math.max(0, (h - (ch * rows + gapY * (rows - 1))) / 2);

  items.forEach((it, i) => {
    const cx = x + (i % cols) * (cw + gapX);
    const cy = y + Math.floor(i / cols) * (ch + gapY);

    ctx.fillStyle = lineColor;
    ctx.fillRect(Math.round(cx), Math.round(cy), Math.round(cw), 1);

    ctx.fillStyle = T.accent;
    ctx.font = `600 ${Math.max(13, Math.round(16 * k))}px Inter, sans-serif`;
    setLetterSpacing(ctx, Math.max(2, Math.round(3 * k)));
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1).padStart(2, '0'), cx, cy + Math.round(40 * k));
    setLetterSpacing(ctx, 0);

    const iconSize = Math.round(44 * k);
    drawIcon(ctx, icons[i], cx + cw - iconSize - 2, cy + Math.round(20 * k), iconSize, exec ? T.ink : T.accent, exec ? 1.25 : 1.5);

    ctx.fillStyle = T.ink;
    const labelMaxW = cw - 4;
    let size = baseLabel;
    ctx.font = `${labelWeight} ${size}px ${labelFont}`;
    while (size > Math.round(baseLabel * 0.62) && ctx.measureText(it.label).width > labelMaxW) {
      size -= 2;
      ctx.font = `${labelWeight} ${size}px ${labelFont}`;
    }
    const labelLines = wrapText(ctx, it.label || '', labelMaxW, 2);
    const labelY = cy + Math.round((listMode ? 100 : 126) * k);
    tf(`pillars.${i}.0`);
    labelLines.forEach((l, li) => ctx.fillText(l, cx, labelY + li * Math.round(size * 1.08), labelMaxW));
    tfEnd();
    const labelBottom = labelY + (labelLines.length - 1) * Math.round(size * 1.08);

    if (it.desc) {
      ctx.fillStyle = exec ? hexAlpha(T.ink, 0.62) : T.muted;
      ctx.font = `400 ${descSize}px Inter, sans-serif`;
      const descTop = labelBottom + Math.round(descSize * 1.75);
      const room = cy + ch - descTop + descLH * 0.4;
      const maxLines = Math.max(1, Math.min(listMode ? 2 : 3, Math.floor(room / descLH) + 1));
      tf(`pillars.${i}.1`);
      wrapText(ctx, it.desc, descMaxW, maxLines).forEach((l, li) => ctx.fillText(l, cx, descTop + li * descLH, descMaxW));
      tfEnd();
    }
  });
  ctx.textAlign = 'left';
}

// Piliers sans description : rangées éditoriales qui occupent la zone (pictogramme dans un médaillon
// au trait, numéro, libellé en police de titre) au lieu de petits titres perdus dans le vide.
function drawPillarRows(ctx, x, y, w, h, items, T, fontCfg = null) {
  const exec = !!T.isExec;
  const n = items.length;
  const icons = pickIcons(items);
  const rowH = Math.min(h / n, Math.max(170, h * 0.34));
  const gridH = rowH * n;
  y += Math.max(0, (h - gridH) / 2);
  const lineColor = exec ? (T.line || '#2b2a27') : hexAlpha(T.ink, 0.16);
  const labelFont = fontCfg?.titleFont || 'Inter, sans-serif';
  const labelWeight = fontCfg?.titleWeight || (exec ? 400 : 800);
  const isSerif = /serif/i.test(labelFont.split(',')[0]) && !/sans-serif/i.test(labelFont.split(',')[0]);
  const tile = Math.round(Math.min(rowH * 0.62, w * 0.2, 150));
  const textX = x + tile + Math.round(w * 0.06);
  const textW = x + w - textX;
  const startSize = Math.round(Math.min(rowH * 0.3, isSerif ? 78 : 64));
  // Taille commune à toutes les rangées (la plus grande qui tient pour chaque libellé en 2 lignes)
  let size = startSize;
  for (;;) {
    ctx.font = `${labelWeight} ${size}px ${labelFont}`;
    const ok = items.every(it => {
      const info = wrapTextInfo(ctx, it.label || '', textW, 2);
      return !info.truncated && info.lines.length <= 2;
    });
    if (ok || size <= 28) break;
    size -= 2;
  }
  items.forEach((it, i) => {
    const ry = y + i * rowH;
    ctx.fillStyle = lineColor;
    ctx.fillRect(Math.round(x), Math.round(ry), Math.round(w), 1);
    if (i === n - 1) ctx.fillRect(Math.round(x), Math.round(ry + rowH), Math.round(w), 1);
    const cy = ry + rowH / 2;
    // médaillon : cercle au trait (carré en Exécutif sobre), halo très doux
    ctx.save();
    const halo = ctx.createRadialGradient(x + tile / 2, cy, 0, x + tile / 2, cy, tile * 0.75);
    halo.addColorStop(0, hexAlpha(T.accent, exec ? 0.08 : 0.14));
    halo.addColorStop(1, hexAlpha(T.accent, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - tile * 0.25, cy - tile * 0.75, tile * 1.5, tile * 1.5);
    ctx.strokeStyle = hexAlpha(T.accent, exec ? 0.55 : 0.6);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (exec) ctx.rect(x + 0.5, cy - tile / 2 + 0.5, tile - 1, tile - 1);
    else ctx.arc(x + tile / 2, cy, tile / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const isz = Math.round(tile * 0.46);
    drawIcon(ctx, icons[i], x + tile / 2 - isz / 2, cy - isz / 2, isz, exec ? T.ink : T.accent, (2 * 24) / isz);
    // numéro + libellé
    ctx.font = `${labelWeight} ${size}px ${labelFont}`;
    const lines = wrapText(ctx, it.label || '', textW, 2);
    const lh = Math.round(size * (isSerif ? 1.04 : 1.1));
    const numSize = Math.max(14, Math.round(size * 0.3));
    const blockH = numSize + Math.round(size * 0.45) + Math.round(size * 0.78) + (lines.length - 1) * lh;
    let ty = cy - blockH / 2;
    ctx.fillStyle = T.accent;
    ctx.font = `600 ${numSize}px Inter, sans-serif`;
    setLetterSpacing(ctx, Math.round(numSize * 0.25));
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1).padStart(2, '0'), textX, ty + numSize * 0.8);
    setLetterSpacing(ctx, 0);
    ty += numSize + Math.round(size * 0.45) + Math.round(size * 0.78);
    ctx.fillStyle = T.ink;
    ctx.font = `${labelWeight} ${size}px ${labelFont}`;
    tf(`pillars.${i}.0`);
    lines.forEach((l, li) => ctx.fillText(l, textX, ty + li * lh, textW));
    tfEnd();
  });
  ctx.textAlign = 'left';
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
  ctx.fillText((meta.theme || 'GUIDE PRATIQUE').toUpperCase(), M, 52, W * 0.55);
  ctx.textAlign = 'right';
  ctx.fillStyle = T.ink;
  ctx.fillText(meta.author || 'Studio Exécutif', W - M, 52, W * 0.35);
  ctx.textAlign = 'left';

  ctx.fillStyle = T.ink;
  const ft = fitTitle(ctx, slide.title || '', W - M * 2, 2, isWide ? 48 : 58, 36, titleFont, uppercase);
  tf('title');
  ft.lines.forEach((l, i) => ctx.fillText(l, M, (isWide ? 112 : 124) + i * (ft.size * 1.12)));
  tfEnd();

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
    wrapText(ctx, c.name || `Option ${i + 1}`, cw - 28, 2).forEach((l, k) => ctx.fillText(l, x + 16, cy + 36 + k * 26, cw - 28));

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
    wrapText(ctx, c.ideal || '', cw - 40, 3).forEach((l, k) => ctx.fillText(l, x + 20, idealY + 26 + k * 20, cw - 40));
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
  tf('caption');
  wrapText(ctx, slide.caption || 'Comparez chaque option selon vos usages réels.', leftW - 48, 3).forEach((l, k) => ctx.fillText(l, M + 24, by + 78 + k * 28, leftW - 48));
  tfEnd();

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
  tf('quote');
  wrapText(ctx, '« ' + (slide.quote || 'La bonne approche est celle qui sert votre réalité.') + ' »', W - M * 2 - leftW - 60, 4).forEach((l, k) => ctx.fillText(l, M + leftW + 40, by + 48 + k * 28, W - M * 2 - leftW - 60));
  tfEnd();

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
    const ctaText = [meta.author, meta.tagline || meta.theme].filter(Boolean).join(' · ');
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

function drawStyledCoverImage(ctx, img, x, y, w, h, radius, styleId, T, focal = { fx: 0.5, fy: 0.5 }, overlay = 'none', genSpec = null) {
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
  if (img) drawCoverImage(ctx, img, rx, ry, rw, rh, rad, focal);
  else drawGenerativeVisual(ctx, { x: rx, y: ry, w: rw, h: rh }, genSpec || {}, T, { mode: 'panel', radius_px: rad, radius: rw < rh ? 0.34 : 0.27 });
  if (img && (overlay === 'scrim' || overlay === 'subtle')) {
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

// Position de la slide dans le deck pendant le rendu (dessin synchrone, voir renderSlideToCanvas).
let renderPos = { index: 0, total: 0 };

const pad2 = n => String(n).padStart(2, '0');

// Filets : toujours en trait (jamais d'aplat d'accent, charte Exécutif sobre).
function hRule(ctx, x, y, w, color, lw = 1) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(x, Math.round(y) + 0.5); ctx.lineTo(x + w, Math.round(y) + 0.5); ctx.stroke();
  ctx.restore();
}
function vRule(ctx, x, y, h, color, lw = 1) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, y); ctx.lineTo(Math.round(x) + 0.5, y + h); ctx.stroke();
  ctx.restore();
}

// Surtitre éditorial : « 02 ——— PROBLÈME » (numéro en accent, filet, rôle espacé).
// Surtitre : 21 px (lisible sur téléphone une fois le 4:5 réduit à ~390 pt ; auparavant 17 px)
function drawKicker(ctx, x, y, num, role, T, align = 'left', size = 21) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = `500 ${size}px Inter, sans-serif`;
  setLetterSpacing(ctx, Math.round(size * 0.28));
  const numW = num ? ctx.measureText(num).width : 0;
  const roleW = role ? ctx.measureText(role).width : 0;
  const ruleW = num && role ? 54 : (num || role ? 40 : 56);
  const gap = 18;
  const total = (num ? numW + gap : 0) + ruleW + (role ? gap + roleW : 0);
  let cx = align === 'center' ? x - total / 2 : (align === 'right' ? x - total : x);
  if (num) { ctx.fillStyle = T.accent; ctx.fillText(num, cx, y); cx += numW + gap; }
  hRule(ctx, Math.round(cx), y - size * 0.36, ruleW, T.accent);
  cx += ruleW + gap;
  if (role) { ctx.fillStyle = T.secondary || T.muted; ctx.fillText(role, cx, y); }
  setLetterSpacing(ctx, 0);
  ctx.restore();
}

// Pied de carrousel commun aux slides texte et schéma : filet + « Glissez pour la suite » + flèche.
function drawSwipeFooter(ctx, T, W, H, M, index, total, footerY) {
  ctx.save();
  ctx.fillStyle = T.isExec ? (T.line || '#2b2a27') : hexAlpha(T.ink, 0.12);
  ctx.fillRect(M, footerY, W - M * 2, 1);
  if (total > 1 && index < total - 1) {
    ctx.fillStyle = T.isExec ? (T.secondary || T.muted) : T.muted;
    ctx.font = `400 ${W <= 1200 ? 26 : 22}px Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('Glissez pour la suite', M, footerY + 46, W - M * 2);
    ctx.strokeStyle = T.accent;
    ctx.lineWidth = 1.5;
    const ax = W - M - 2, ay = footerY + 38;
    ctx.beginPath(); ctx.moveTo(ax - 34, ay); ctx.lineTo(ax, ay); ctx.moveTo(ax - 9, ay - 8); ctx.lineTo(ax, ay); ctx.lineTo(ax - 9, ay + 8); ctx.stroke();
  }
  ctx.restore();
}

// Grand numéro de slide en filigrane fin (contour 1 px), jamais en aplat.
// Police de titre de l'univers courant (règle générale : les décors typographiques suivent les titres).
function drawWatermarkNumber(ctx, num, x, y, size, T, align = 'right', fontCfg = null) {
  if (typeof ctx.strokeText !== 'function') return false;
  ctx.save();
  const f = fontCfg || FONT_STYLES[0];
  const serif = /serif/i.test(f.titleFont.split(',')[0]) && !/sans-serif/i.test(f.titleFont.split(',')[0]);
  ctx.font = `${f.titleWeight || 400} ${serif ? size : Math.round(size * 0.82)}px ${f.titleFont}`;
  ctx.textAlign = align;
  ctx.strokeStyle = hexAlpha(T.accent, T.isExec ? 0.34 : 0.4);
  ctx.lineWidth = 1.2;
  ctx.strokeText(num, x, y);
  ctx.restore();
  return true;
}

function drawTitleGroups(ctx, title, x, y, lh, maxW, T, fontCfg, weight, accentSecond = true) {
  ctx.font = `${weight} ${title.size}px ${fontCfg.titleFont}`;
  let yy = y;
  // 2e phrase en accent seulement si elle reste courte (2 lignes max) : l'accent doit rester discret
  const accentOk = accentSecond && title.groups.length === 2 && title.groups[1].length <= 2;
  title.groups.forEach((lines, gi) => {
    ctx.fillStyle = gi > 0 && accentOk ? T.accent : T.ink;
    hitGroup = gi;
    lines.forEach(l => { ctx.fillText(l, x, yy, maxW); yy += lh; });
  });
  hitGroup = 0;
  return yy - lh;
}

/* Visuel génératif « emblème » dans la zone laissée libre par le texte (4:5) : aucune slide texte
 * ne garde plus d'environ un tiers de sa hauteur vide. Retourne la hauteur réservée (0 = pas d'emblème). */
function emblemHeight(free, avail, isWide) {
  if (isWide || free < avail * 0.3) return 0;
  return Math.round(Math.max(0, Math.min(free - 64, avail * 0.5)));
}
function drawEmblem(ctx, slide, meta, T, box) {
  if (!box || box.h < 160) return false;
  return drawGenerativeVisual(ctx, box, planEntryFor(meta.genPlan, slide, renderPos.index), T, { mode: 'emblem', radius: 0.27 });
}

/* Slides texte : trois compositions éditoriales qui alternent selon la position dans le deck
 * (règle générale, aucun cas particulier de texte) :
 *  - « numéro »    : grand numéro en filigrane, texte en bas à gauche ;
 *  - « colonne »   : numéro et rôle dans une colonne étroite, filet vertical, texte à droite ;
 *  - « manifeste » : titre monumental en tête (2e phrase en accent), conclusion en pied.
 * Direction typographique (titre centré) : composition centrée avec filigrane. */
function drawTypoSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors = 0) {
  const isWide = meta.format === '16:9';
  const { index, total } = renderPos;
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const serif = /serif/i.test(fontCfg.titleFont.split(',')[0]) && !/sans-serif/i.test(fontCfg.titleFont.split(',')[0]);
  const isCentered = meta.titleAlign === 'center' || slide.directionId === 'typo';
  const isModernDir = !isCentered && (meta.fontStyle === 'modern' || slide.directionId === 'real');
  const title = String(slide.title || '').trim();
  const hasCaption = !!(slide.caption && !isDuplicateCaption(slide.title, slide.caption));
  const role = slide.hideEyebrow ? '' : String(slide.narrativeRole || '').toUpperCase();
  const num = total > 1 ? pad2(index + 1) : '';
  let budget = Math.max(0, MAX_SLIDE_DECORS - usedDecors);
  const takeDecor = () => (budget > 0 ? (budget--, true) : false);

  const footerY = isWide ? null : H - 118;
  const top = isWide ? 132 : 150;
  const bottom = isWide ? H - 84 : footerY - 44;
  const lhRatio = serif ? 1.04 : 1.12;

  let variant = isCentered ? 'centered' : ['number', 'column', 'manifesto'][index % 3];
  if (variant === 'column' && title.length > (isWide ? 130 : 90)) variant = 'number';

  ctx.save();
  if (footerY !== null) drawSwipeFooter(ctx, T, W, H, M, index, total, footerY);

  const capSize = isWide ? 26 : 30;
  const capLH = Math.round(capSize * 1.45);

  if (variant === 'column') {
    const colW = isWide ? 300 : 210;
    const ruleX = M + colW;
    const tx = ruleX + (isWide ? 64 : 48);
    const maxW = W - M - tx;
    const ft = fitTitleGroups(ctx, title, maxW, isWide ? 5 : 6, isWide ? 78 : 84, 34, fontCfg, weight);
    const lh = Math.round(ft.size * lhRatio);
    const nLines = ft.groups.reduce((a, g) => a + g.length, 0);
    ctx.font = `400 ${capSize}px Inter, sans-serif`;
    const capLines = hasCaption ? wrapText(ctx, slide.caption, maxW, 5) : [];
    const titleH = Math.round(ft.size * 0.8) + (nLines - 1) * lh;
    const blockH = titleH + (capLines.length ? 44 + capLines.length * capLH : 0);
    const embH = emblemHeight(bottom - top - blockH, bottom - top, isWide);
    const groupH = blockH + (embH ? embH + 56 : 0);
    const groupTop = Math.round(top + Math.max(0, (bottom - top - groupH) / 2));
    if (embH) drawEmblem(ctx, slide, meta, T, { x: M, y: groupTop, w: W - M * 2, h: embH });
    const blockTop = groupTop + (embH ? embH + 56 : 0);
    if (takeDecor()) {
      vRule(ctx, ruleX, blockTop - 24, blockH + 48, T.isExec ? (T.line || '#2b2a27') : hexAlpha(T.ink, 0.14));
    }
    if (num && takeDecor()) {
      ctx.fillStyle = T.accent;
      ctx.font = `${fontCfg.titleWeight || 400} ${Math.round((isWide ? 120 : 132) * (serif ? 1 : 0.78))}px ${fontCfg.titleFont}`;
      ctx.fillText(num, M, blockTop + (isWide ? 92 : 100), colW - 24);
    }
    if (role) {
      ctx.fillStyle = T.secondary || T.muted;
      ctx.font = '500 15px Inter, sans-serif';
      setLetterSpacing(ctx, 4);
      wrapText(ctx, role, colW - 24, 2).forEach((l, i) => ctx.fillText(l, M, blockTop + (isWide ? 148 : 158) + i * 24, colW - 24));
      setLetterSpacing(ctx, 0);
    }
    tf('title');
    const lastY = drawTitleGroups(ctx, ft, tx, blockTop + Math.round(ft.size * 0.8), lh, maxW, T, fontCfg, weight);
    tfEnd();
    if (capLines.length) {
      ctx.fillStyle = T.muted;
      ctx.font = `400 ${capSize}px Inter, sans-serif`;
      tf('caption');
      capLines.forEach((l, i) => ctx.fillText(l, tx, lastY + 44 + Math.round(capSize * 0.8) + i * capLH, maxW));
      tfEnd();
    }
    ctx.restore();
    return;
  }

  if (variant === 'manifesto') {
    const maxW = W - M * 2;
    const ft = fitTitleGroups(ctx, title, isWide ? maxW * 0.86 : maxW, isWide ? 4 : 6, isWide ? 104 : 112, 40, fontCfg, weight);
    const lh = Math.round(ft.size * lhRatio);
    drawKicker(ctx, M, top + 8, num, role, T);
    const startY = top + 64 + Math.round(ft.size * 0.8);
    tf('title');
    const titleBottom = drawTitleGroups(ctx, ft, M, startY, lh, maxW, T, fontCfg, weight) + Math.round(ft.size * 0.25);
    tfEnd();
    const capW = isWide ? Math.round(maxW * 0.52) : Math.round(maxW * 0.78);
    ctx.font = `400 ${capSize}px Inter, sans-serif`;
    const capLinesM = hasCaption ? wrapText(ctx, slide.caption, capW, 4) : [];
    const capTopM = bottom - capLinesM.length * capLH;
    const gapTop = titleBottom + 56;
    const gapBottom = (capLinesM.length ? capTopM - 30 : bottom) - 56;
    const embH = emblemHeight(gapBottom - gapTop + 64, bottom - top, isWide);
    if (embH) {
      const h = Math.min(embH, gapBottom - gapTop);
      drawEmblem(ctx, slide, meta, T, { x: M, y: Math.round(gapTop + (gapBottom - gapTop - h) / 2), w: W - M * 2, h });
    }
    if (hasCaption) {
      const capLines = capLinesM;
      const capTop = capTopM;
      if (takeDecor()) {
        hRule(ctx, M, capTop - 30, 56, T.accent);
      }
      ctx.fillStyle = T.muted;
      ctx.font = `400 ${capSize}px Inter, sans-serif`;
      tf('caption');
      capLines.forEach((l, i) => ctx.fillText(l, M, capTop + Math.round(capSize * 0.8) + i * capLH, capW));
      tfEnd();
    }
    ctx.restore();
    return;
  }

  // « numéro » et « centré »
  const center = variant === 'centered';
  const padX = M + (center ? 40 : 0);
  const maxW = isWide && !center ? Math.round((W - M * 2) * 0.64) : W - padX * 2;
  // Titre court : plus grand (le titre porte la page) ; long : la taille s'ajuste pour tenir
  const startT = isWide ? 84 : (title.length <= 40 ? 132 : title.length <= 80 ? 112 : 96);
  const ft = fitTitleGroups(ctx, title, maxW, isWide ? 4 : 5, startT, 34, fontCfg, weight);
  const lh = Math.round(ft.size * lhRatio);
  const nLines = ft.groups.reduce((a, g) => a + g.length, 0);
  ctx.font = `400 ${capSize}px Inter, sans-serif`;
  const capW = center ? Math.round(maxW * 0.84) : maxW;
  const capLines = hasCaption ? wrapText(ctx, slide.caption, capW, 5) : [];
  const kickerH = 62;
  const titleH = Math.round(ft.size * 0.8) + (nLines - 1) * lh;
  const blockH = kickerH + titleH + (capLines.length ? 40 + capLines.length * capLH : 0);
  const free = Math.max(0, bottom - top - blockH);
  const embH = emblemHeight(free, bottom - top, isWide);
  let blockTop = Math.round(top + free * (center ? 0.5 : 0.56));
  if (embH) {
    // Emblème au-dessus du texte, l'ensemble centré verticalement (remplace le numéro en filigrane)
    const groupTop = Math.round(top + (bottom - top - (embH + 56 + blockH)) / 2);
    drawEmblem(ctx, slide, meta, T, { x: M, y: groupTop, w: W - M * 2, h: embH });
    blockTop = groupTop + embH + 56;
    budget = Math.max(0, budget - 1);
  }

  if (num && !embH && takeDecor()) {
    const wmSize = isWide ? 520 : 460;
    if (center) drawWatermarkNumber(ctx, num, W / 2, Math.max(top + wmSize * 0.72, blockTop - 8), wmSize, T, 'center', fontCfg);
    else drawWatermarkNumber(ctx, num, W - M + 10, top + Math.round(wmSize * 0.74), wmSize, T, 'right', fontCfg);
  }
  if (isModernDir && takeDecor()) {
    vRule(ctx, M - 28, blockTop + kickerH - 6, titleH + 12, T.accent, 3);
  }
  const ax = center ? W / 2 : padX;
  drawKicker(ctx, ax, blockTop + 18, num, role, T, center ? 'center' : 'left');
  ctx.textAlign = center ? 'center' : 'left';
  tf('title');
  const lastY = drawTitleGroups(ctx, ft, ax, blockTop + kickerH + Math.round(ft.size * 0.8), lh, maxW, T, fontCfg, weight);
  tfEnd();
  if (capLines.length) {
    ctx.fillStyle = T.muted;
    ctx.font = `400 ${capSize}px Inter, sans-serif`;
    tf('caption');
    capLines.forEach((l, i) => ctx.fillText(l, ax, lastY + 40 + Math.round(capSize * 0.8) + i * capLH, capW));
    tfEnd();
  }
  ctx.textAlign = 'left';
  ctx.restore();
}

/* Clôture : question ou appel à l'action en grand, signature éditoriale en pied. */
function drawClosingSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors = 0) {
  const isWide = meta.format === '16:9';
  const { index, total } = renderPos;
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const serif = /serif/i.test(fontCfg.titleFont.split(',')[0]) && !/sans-serif/i.test(fontCfg.titleFont.split(',')[0]);
  const isCentered = meta.titleAlign === 'center' || slide.directionId === 'typo';
  const isModernDir = !isCentered && (meta.fontStyle === 'modern' || slide.directionId === 'real');
  const rawTitle = String(slide.title || 'À vous de jouer.').trim();
  const rawCaption = String(slide.caption || '').trim();
  const captionHasQuestion = /\?/.test(rawCaption);
  let budget = Math.max(0, MAX_SLIDE_DECORS - usedDecors);
  const takeDecor = () => (budget > 0 ? (budget--, true) : false);
  const padX = M + (isCentered ? 40 : 0);
  const maxW = W - padX * 2;
  const anchorX = isCentered ? W / 2 : padX;
  const footY = H - (isWide ? 92 : 128);

  ctx.save();
  // Signature en pied : filet, auteur espacé, accroche du deck
  ctx.fillStyle = T.isExec ? (T.line || '#2b2a27') : hexAlpha(T.ink, 0.12);
  ctx.fillRect(M, footY, W - M * 2, 1);
  const sign = String(meta.author || '').trim();
  const tag = String(meta.tagline || meta.theme || '').trim();
  ctx.textAlign = 'left';
  if (sign) {
    ctx.fillStyle = T.ink;
    ctx.font = '500 18px Inter, sans-serif';
    setLetterSpacing(ctx, 5);
    ctx.fillText(sign.toUpperCase(), M, footY + 48, (W - M * 2) * 0.6);
    setLetterSpacing(ctx, 0);
  }
  if (tag) {
    ctx.fillStyle = T.secondary || T.muted;
    ctx.font = '400 20px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(tag, W - M, footY + 48, (W - M * 2) * 0.45);
    ctx.textAlign = 'left';
  }

  const mainText = captionHasQuestion ? rawCaption : rawTitle;
  const mainId = captionHasQuestion ? 'caption' : 'title';
  const secId = captionHasQuestion ? 'title' : 'caption';
  const secondaryText = captionHasQuestion ? rawTitle : (isDuplicateCaption(rawTitle, rawCaption) ? '' : rawCaption);
  const mainStart = Math.round((isWide ? 92 : 108) * (mainText.length > 60 ? 0.8 : 1));
  const mainFit = fitTitle(ctx, mainText, maxW, isWide ? 3 : 5, mainStart, 34, fontCfg.titleFont, fontCfg.uppercase, weight);
  const mainLH = Math.round(mainFit.size * (serif ? 1.04 : 1.12));
  const secFit = secondaryText
    ? fitBodyText(ctx, secondaryText, isCentered ? Math.round(maxW * 0.86) : Math.round(maxW * 0.8), 160, isWide ? 30 : 34, 20, '400', 'Inter, sans-serif', 1.4)
    : { size: 0, lines: [], lineHeight: 0 };
  const mainH = Math.round(mainFit.size * 0.8) + (mainFit.lines.length - 1) * mainLH;
  const secH = secFit.lines.length ? secFit.lines.length * secFit.lineHeight : 0;
  const blockH = 60 + mainH + (secH ? 44 + secH : 0);
  const top = isWide ? 140 : 170;
  const availC = footY - 60 - top;
  const embH = emblemHeight(availC - blockH, availC, isWide);
  let blockTop = Math.round(top + Math.max(0, (availC - blockH) * 0.55));
  if (embH) {
    const groupTop = Math.round(top + Math.max(0, (availC - (embH + 56 + blockH)) / 2));
    drawEmblem(ctx, slide, meta, T, { x: M, y: groupTop, w: W - M * 2, h: embH });
    blockTop = groupTop + embH + 56;
    budget = Math.max(0, budget - 1);
  } else if (total > 1 && takeDecor()) {
    // Filigrane : numéro de la dernière page
    const wm = isWide ? 520 : 460;
    drawWatermarkNumber(ctx, pad2(index + 1), isCentered ? W / 2 : W - M + 10, 150 + Math.round(wm * 0.74), wm, T, isCentered ? 'center' : 'right', fontCfg);
  }
  ctx.textAlign = isCentered ? 'center' : 'left';

  drawKicker(ctx, anchorX, blockTop + 18, '', captionHasQuestion ? 'À VOUS' : 'POUR CONCLURE', T, isCentered ? 'center' : 'left');
  if (isModernDir && takeDecor()) {
    vRule(ctx, M - 28, blockTop + 54, mainH + 12, T.accent, 3);
  }
  ctx.textAlign = isCentered ? 'center' : 'left';
  let curY = blockTop + 60;
  if (captionHasQuestion) {
    // Affirmation au-dessus, plus petite ; question principale en grand, avec l'accent
    if (secFit.lines.length) {
      ctx.fillStyle = T.muted;
      ctx.font = `400 ${secFit.size}px Inter, sans-serif`;
      tf(secId);
      secFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + Math.round(secFit.size * 0.8) + i * secFit.lineHeight, maxW));
      tfEnd();
      curY += secH + 30;
    }
    ctx.fillStyle = T.accent;
    ctx.font = `${weight} ${mainFit.size}px ${fontCfg.titleFont}`;
    tf(mainId);
    mainFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + Math.round(mainFit.size * 0.8) + i * mainLH, maxW));
    tfEnd();
  } else {
    ctx.fillStyle = T.ink;
    ctx.font = `${weight} ${mainFit.size}px ${fontCfg.titleFont}`;
    tf(mainId);
    mainFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + Math.round(mainFit.size * 0.8) + i * mainLH, maxW));
    tfEnd();
    curY += mainH + 44;
    if (secFit.lines.length) {
      ctx.fillStyle = T.accent;
      ctx.font = `400 ${secFit.size}px Inter, sans-serif`;
      tf(secId);
      secFit.lines.forEach((l, i) => ctx.fillText(l, anchorX, curY + Math.round(secFit.size * 0.8) + i * secFit.lineHeight, maxW));
      tfEnd();
    }
  }
  ctx.textAlign = 'left';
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
// Données : app/engine/chartdata.js (valeurs signées, jamais d'exemple substitué en silence).
export { getDefaultChartData };

const MINUS = '\u2212';
/** Valeur affichée : signe typographique, format français et unité quand la slide en porte une (chartUnit). */
function fmtChartValue(slide, v) {
  if (typeof slide?.chartUnit !== 'string') return Number(v) < 0 ? `${MINUS}${String(Math.abs(v))}` : String(v);
  const s = Number(Math.abs(v)).toLocaleString('fr-FR', { maximumFractionDigits: 4 }).replace(/\u202F/g, '\u00A0');
  const signed = Number(v) < 0 ? `${MINUS}${s}` : s;
  return slide.chartUnit ? `${signed}\u00A0${slide.chartUnit}` : signed;
}

/** Graphique sans données exploitables : cadre « Données à compléter », aucun chiffre dessiné. */
function drawChartPlaceholder(ctx, x, y, w, h, slide, T, r, status) {
  const exec = !!T.isExec;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, false);
  ctx.save();
  ctx.setLineDash?.([10, 8]);
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(cx + 24.5, cy + 24.5, cw - 49, ch - 49);
  ctx.setLineDash?.([]);
  ctx.textAlign = 'center';
  ctx.fillStyle = T.accent;
  ctx.font = '800 34px Inter, sans-serif';
  ctx.fillText(status.reason === 'negative' ? 'Forme à changer' : 'Données à compléter', cx + cw / 2, cy + ch / 2 - 18, cw - 80);
  ctx.fillStyle = T.muted;
  ctx.font = '500 22px Inter, sans-serif';
  const hint = status.message.replace(/^Données à compléter : /, '');
  wrapText(ctx, hint.charAt(0).toUpperCase() + hint.slice(1), cw - 120, 3)
    .forEach((l, k) => ctx.fillText(l, cx + cw / 2, cy + ch / 2 + 26 + k * 30, cw - 100));
  ctx.restore();
}

/** Données du graphique ou null (placeholder dessiné). */
function chartItemsOrPlaceholder(ctx, x, y, w, h, slide, T, r) {
  const st = chartDataStatus(slide);
  if (!st.ok) { drawChartPlaceholder(ctx, x, y, w, h, slide, T, r, st); return null; }
  return st;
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
  const st = chartItemsOrPlaceholder(ctx, x, y, w, h, slide, T, r);
  if (!st) return;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, st.example);
  const items = st.rows.slice(0, 6);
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
    ctx.fillText(hasCompare && item.v2 !== null ? `${fmtChartValue(slide, item.v1)} vs ${fmtChartValue(slide, item.v2)}` : fmtChartValue(slide, item.v1), lx, ly + (compact ? 22 : 25), maxLblW);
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
  const st = chartItemsOrPlaceholder(ctx, x, y, w, h, slide, T, r);
  if (!st) return;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, st.example);
  const items = st.rows.slice(0, 6);
  // Axe zéro adapté : valeurs signées conservées (une barre négative part vers la gauche du zéro)
  const minV = Math.min(0, ...items.map(d => d.v1));
  const maxV = Math.max(0, ...items.map(d => d.v1));
  const span = (maxV - minV) || 1;
  const topVal = Math.max(...items.map(d => d.v1));
  const padX = 40, padY = 44;
  const rowH = (ch - padY * 2) / items.length;
  const labelW = Math.min(240, cw * 0.30);
  const valColW = 92;
  const barMaxW = Math.max(80, cw - padX * 2 - labelW - valColW);
  const bx = cx + padX + labelW;
  const x0 = bx + (-minV / span) * barMaxW;

  ctx.save();
  items.forEach((d, i) => {
    const ry = cy + padY + i * rowH + rowH * 0.2;
    const bh = Math.min(44, rowH * 0.48);
    ctx.fillStyle = T.ink;
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(d.label, cx + padX, ry + bh * 0.72, labelW - 16);

    if (exec) {
      ctx.strokeStyle = T.line || '#2b2a27';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, ry + 0.5, barMaxW - 1, bh - 1);
    } else {
      ctx.fillStyle = T.soft;
      roundRect(ctx, bx, ry, barMaxW, bh, barR); ctx.fill();
    }

    const len = d.v1 === 0 ? 0 : Math.max(6, (Math.abs(d.v1) / span) * barMaxW);
    const startX = d.v1 >= 0 ? x0 : x0 - len;
    if (len > 0) {
      if (exec) {
        // Zéro arrondi, zéro aplat champagne : barre encadrée filet accent ou neutre
        ctx.fillStyle = T.soft;
        ctx.fillRect(startX, ry, len, bh);
        ctx.strokeStyle = d.v1 === topVal && d.v1 > 0 ? T.accent : (T.accentAlt || T.muted);
        ctx.lineWidth = d.v1 === topVal ? 2 : 1;
        ctx.strokeRect(startX + 0.5, ry + 0.5, len - 1, bh - 1);
      } else {
        ctx.fillStyle = d.v1 === topVal && d.v1 > 0 ? T.accent : T.darkBar;
        roundRect(ctx, startX, ry, len, bh, barR); ctx.fill();
      }
    }

    ctx.fillStyle = d.v1 === topVal && d.v1 > 0 ? T.accent : T.ink;
    ctx.font = '800 25px Inter, sans-serif';
    // Valeur positive : après la barre ; négative : à droite de l'axe zéro (zone libre)
    const valX = d.v1 >= 0 ? x0 + len + 14 : x0 + 14;
    ctx.fillText(fmtChartValue(slide, d.v1), valX, ry + bh * 0.74, Math.max(48, cx + cw - valX - 16));
  });
  if (minV < 0) {
    // Axe zéro
    ctx.strokeStyle = T.ink;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, cy + padY - 8); ctx.lineTo(x0, cy + ch - padY + 8); ctx.stroke();
  }
  ctx.restore();
}

function drawLineChart(ctx, x, y, w, h, slide, T, r) {
  const exec = !!T.isExec;
  const st = chartItemsOrPlaceholder(ctx, x, y, w, h, slide, T, r);
  if (!st) return;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, st.example);
  const items = st.rows.slice(0, 12);
  // Série longue (12 mois) : étiquettes de valeur seulement aux points remarquables, libellés plus petits
  const dense = items.length > 7;
  const vals = items.map(d => d.v1);
  const iMax = vals.indexOf(Math.max(...vals));
  const iMin = vals.indexOf(Math.min(...vals));
  const showValue = i => !dense || i === 0 || i === items.length - 1 || i === iMax || i === iMin;
  // Axe zéro adapté : base à 0, étendue sous zéro si une valeur est négative
  const rawMax = Math.max(0, ...vals), rawMin = Math.min(0, ...vals);
  const pad = ((rawMax - rawMin) || 1) * 0.15;
  const maxVal = rawMax > 0 ? rawMax + pad : (rawMin < 0 ? pad * 0.4 : 1);
  const minVal = rawMin < 0 ? rawMin - pad : 0;
  const range = maxVal - minVal;
  const padL = 56, padR = 56, padT = 64, padB = 72;
  const gw = cw - padL - padR, gh = ch - padT - padB;
  const gx = cx + padL, gy = cy + padT;
  const yOf = v => gy + gh - ((v - minVal) / range) * gh;
  const y0 = yOf(0);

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
    py: yOf(d.v1),
    d
  }));

  // Gradient area under curve (désactivé en Exécutif sobre : pas d'aplat champagne)
  if (!exec) {
    const grad = ctx.createLinearGradient(0, gy, 0, gy + gh);
    grad.addColorStop(0, T.accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(pts[0].px, y0);
    pts.forEach(p => ctx.lineTo(p.px, p.py));
    ctx.lineTo(pts[pts.length - 1].px, y0);
    ctx.closePath();
    ctx.globalAlpha = 0.20;
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Axe zéro visible quand la série passe sous zéro
  ctx.globalAlpha = 1;
  if (minVal < 0) {
    ctx.strokeStyle = T.ink;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx + gw, y0); ctx.stroke();
  }
  // Trend line
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.px, p.py); else ctx.lineTo(p.px, p.py); });
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = exec ? 2.5 : 5;
  ctx.lineJoin = exec ? 'miter' : 'round';
  ctx.stroke();

  // Nodes & labels
  pts.forEach(({ px, py, d }, i) => {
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
    if (showValue(i)) {
      ctx.fillStyle = T.accent;
      ctx.font = `800 ${dense ? 20 : 22}px Inter, sans-serif`;
      // Point bas d'une série longue : valeur sous le point, pour ne pas couper la courbe
      const below = dense && i === iMin && i !== 0 && i !== items.length - 1;
      ctx.fillText(fmtChartValue(slide, d.v1), px, below ? py + 34 : py - 18);
    }

    ctx.fillStyle = T.ink;
    ctx.font = `700 ${dense ? 16 : 20}px Inter, sans-serif`;
    ctx.fillText(d.label, px, gy + gh + 36, gw / items.length + (dense ? 4 : 14));
  });
  ctx.restore();
}

function drawDonutChart(ctx, x, y, w, h, slide, T, r) {
  const exec = !!T.isExec;
  const st = chartItemsOrPlaceholder(ctx, x, y, w, h, slide, T, r);
  if (!st) return;
  const { cx, cy, cw, ch } = drawChartCard(ctx, x, y, w, h, T, exec ? 0 : r, st.example);
  const items = st.rows.slice(0, 5);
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
    ctx.fillText(slide.chartUnit === '%' ? `${pct} %` : `${pct} % (${fmtChartValue(slide, d.v1)})`, lx + 28, ly + (compact ? 24 : 28), legendW - 28);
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

/** Remise à zéro d'un contexte 2D sans réallouer le tampon (Chrome 99+, Firefox 113+, Safari 17.4+).
 *  Sans ctx.reset() : réaffectation de la largeur, qui efface et remet l'état à zéro (comportement d'origine). */
function resetContext(ctx, w, h) {
  if (typeof ctx?.reset === 'function') { ctx.reset(); return; }
  if (ctx?.canvas) ctx.canvas.width = w;
}
const NON_IMAGE_RENDER_KINDS = new Set(['infographic', 'cycle', 'pillars', 'timeline', 'split', 'quote', 'radar', 'bar', 'line', 'donut', 'typo', 'dots', 'dial', 'units']);

function drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, overPhoto = false) {
  // En-tête de même ton sur toutes les slides d'un support (sur photo comme sur fond uni) — D-07
  ctx.fillStyle = overPhoto ? (T.isExec ? 'rgba(236,232,225,0.72)' : '#ece8e1') : (T.isExec ? (T.secondary || T.muted) : T.ink);
  // Repères lisibles sur téléphone : 24 px en 4:5 (1080 px affichés sur ~390 pt), 20 px en 16:9
  const markPx = W <= 1200 ? 26 : 20;
  ctx.font = T.isExec ? `500 ${markPx}px Inter, sans-serif` : '700 26px Inter, sans-serif';
  ctx.textAlign = 'left';
  // Capitales espacées par l'interlettrage du canvas (texte réel, lisible par la recherche du PDF) ; repli : espaces
  const canSpace = T.isExec && 'letterSpacing' in ctx;
  if (canSpace) ctx.letterSpacing = `${Math.round(markPx * 0.22)}px`;
  const headerLabel = T.isExec
    ? (canSpace ? (meta.author || 'STUDIO EXÉCUTIF').toUpperCase() : (meta.author || 'STUDIO EXÉCUTIF').toUpperCase().split('').join(' '))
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
  if (canSpace) ctx.letterSpacing = '0px';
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
      ctx.fillStyle = overPhoto ? (T.isExec ? T.accent : '#ece8e1') : (T.isExec ? T.accent : T.ink);
      ctx.textAlign = 'right';
      ctx.font = T.isExec ? `500 ${markPx}px Inter, sans-serif` : '700 26px Inter, sans-serif';
      ctx.fillText(`${index + 1} / ${total}`, W - M, 62);
    }
  }
  ctx.textAlign = 'left';
}

function drawImmersivePhotoSlide(ctx, slide, preloadedImg, layout, T0, fontCfg, styleId, meta, W, H, M, index, total) {
  // Sans photo : visuel éditorial génératif plein cadre (même mise en page, jamais de page vide).
  // Texte posé sur une image sombre : l'accent des univers clairs est éclairci pour rester lisible.
  const T = { ...T0, accent: accentOnDark(T0) };
  const isWide = meta.format === '16:9';
  const isCover = slide.kind === 'cover';
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const serif = /serif/i.test(fontCfg.titleFont.split(',')[0]) && !/sans-serif/i.test(fontCfg.titleFont.split(',')[0]);
  const tb = layout.textBox;
  const zoneTop = layout.textZone === 'top';
  const strong = !!layout.strongScrim;

  // Bloc texte : surtitre, titre (2e phrase en accent), conclusion, chiffres
  const maxW = isWide ? Math.min(tb.w, Math.round(W * 0.56)) : W - M * 2;
  const role = slide.hideEyebrow ? '' : String(slide.narrativeRole || (isCover ? 'Couverture' : '')).toUpperCase();
  const num = total > 1 ? pad2(index + 1) : '';
  const startSize = Math.round((isCover ? (isWide ? 96 : 112) : (isWide ? 74 : 84)) * (serif ? 1 : 0.7));
  const ft = fitTitleGroups(ctx, slide.title || '', maxW, isCover ? 4 : (isWide ? 4 : 5), startSize, 34, fontCfg, weight);
  const lh = Math.round(ft.size * (serif ? 1.03 : 1.1));
  const nLines = ft.groups.reduce((a, g) => a + g.length, 0);
  const titleH = Math.round(ft.size * 0.8) + (nLines - 1) * lh;
  const hasCap = !!(slide.caption && !isDuplicateCaption(slide.title, slide.caption));
  const capSize = isWide ? 24 : 28;
  const capLH = Math.round(capSize * 1.45);
  ctx.font = `400 ${capSize}px Inter, sans-serif`;
  const capLines = hasCap ? wrapText(ctx, slide.caption, isWide ? maxW : Math.round(maxW * 0.9), 3) : [];
  const [lH, lS] = String(slide.leftCol || '').split('|').map(t => t.trim());
  const [rH, rS] = String(slide.rightCol || '').split('|').map(t => t.trim());
  // Couverture : colonnes qui ne font que répéter le titre (« Le chatbot | L’agent » sous « Un chatbot répond. Un agent agit. ») masquées
  const coreOf = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/\b(le|la|les|l|un|une|des|du|de|d)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').trim();
  const titleCore = ` ${coreOf(slide.title)} `;
  const echoesTitle = h => !h || coreOf(h).split(/\s+/).filter(Boolean).every(w => titleCore.includes(` ${w} `));
  const hasCols = !!(lH || rH) && !(isCover && !lS && !rS && echoesTitle(lH) && echoesTitle(rH));
  const figSize = isWide ? 58 : 68;
  const colsH = hasCols ? 46 + figSize + (lS || rS ? 38 : 0) : 0;
  const kickerH = 58;
  const blockH = kickerH + titleH + (capLines.length ? 34 + capLines.length * capLH : 0) + colsH;
  const footerReserve = isCover && total > 1 ? (isWide ? 104 : 130) : (isWide ? 72 : 96);
  const blockTop = zoneTop
    ? Math.max(tb.y - 10, 120)
    : Math.max(Math.round(H * (isWide ? 0.3 : 0.38)), H - footerReserve - blockH);

  // Image pleine page, traitement éditorial (voir treatPhoto) ; sans image : visuel génératif
  // composé dans la zone libre de texte (au-dessus du bloc, ou à droite en 16:9).
  if (preloadedImg) {
    drawCoverImage(ctx, preloadedImg, 0, 0, W, H, 0, layout.focal);
    // Titre derrière le sujet : mot géant, puis le sujet détouré redessiné par-dessus
    if (currentDepthMask && slide.depthWord) {
      drawDepthWord(ctx, String(slide.depthWord), W, H, isWide, fontCfg, weight, blockTop);
      drawCoverImage(ctx, cutoutImage(preloadedImg, currentDepthMask), 0, 0, W, H, 0, layout.focal);
    }
  } else {
    const focus = isWide
      ? { x: Math.round(W * 0.56), y: 110, w: Math.round(W * 0.4), h: H - 200 }
      : (zoneTop
        ? { x: 0, y: blockTop + blockH + 20, w: W, h: Math.max(200, H - (blockTop + blockH) - 120) }
        : { x: 0, y: 96, w: W, h: Math.max(220, blockTop - 120) });
    drawGenerativeVisual(ctx, { x: 0, y: 0, w: W, h: H }, planEntryFor(meta.genPlan, slide, index), T0,
      { mode: 'panel', focus, radius: isCover ? 0.36 : 0.3, cover: isCover });
  }

  // Voile haut (lisibilité de l'en-tête) et voile de la zone texte, progressifs
  const topScrim = ctx.createLinearGradient(0, 0, 0, H * 0.24);
  topScrim.addColorStop(0, preloadedImg ? 'rgba(8,8,7,0.66)' : 'rgba(8,8,7,0.3)');
  topScrim.addColorStop(1, 'rgba(8,8,7,0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, H);

  // Voile de la zone texte, calé sur le bloc réel (le titre ne repose jamais sur une zone claire)
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  if (zoneTop) {
    const end = Math.min(H, blockTop + blockH + H * 0.2);
    scrim.addColorStop(0, strong ? 'rgba(8,8,7,0.94)' : 'rgba(8,8,7,0.88)');
    scrim.addColorStop(Math.min(0.9, (blockTop + blockH) / H), strong ? 'rgba(8,8,7,0.78)' : 'rgba(8,8,7,0.62)');
    scrim.addColorStop(Math.min(0.98, end / H), 'rgba(8,8,7,0.04)');
    scrim.addColorStop(1, 'rgba(8,8,7,0.3)');
  } else {
    const start = Math.max(0, blockTop - H * 0.24) / H;
    const solid = Math.min(0.96, Math.max(start + 0.05, (blockTop + 40) / H));
    scrim.addColorStop(0, 'rgba(8,8,7,0)');
    scrim.addColorStop(start, 'rgba(8,8,7,0)');
    scrim.addColorStop(solid, strong ? 'rgba(8,8,7,0.82)' : 'rgba(8,8,7,0.74)');
    scrim.addColorStop(Math.min(0.99, solid + 0.18), 'rgba(8,8,7,0.9)');
    scrim.addColorStop(1, 'rgba(8,8,7,0.95)');
  }
  ctx.fillStyle = scrim;
  // Visuel génératif en 16:9 : le sujet est à droite, le voile vertical ne couvre que la colonne de texte
  if (preloadedImg || !isWide) ctx.fillRect(0, 0, W, H);
  if (isWide && !zoneTop) {
    const side = ctx.createLinearGradient(0, 0, W * (preloadedImg ? 0.72 : 0.56), 0);
    side.addColorStop(0, preloadedImg ? 'rgba(8,8,7,0.6)' : 'rgba(8,8,7,0.82)');
    side.addColorStop(1, 'rgba(8,8,7,0)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, W, H);
  }
  if (isCover) {
    ctx.save();
    ctx.strokeStyle = 'rgba(236,232,225,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(24.5, 24.5, W - 49, H - 49);
    ctx.restore();
  }
  drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, true);

  drawKicker(ctx, M, blockTop + 18, num, role, { ...T, secondary: 'rgba(236,232,225,0.72)' });
  const ink = { ...T, ink: '#ece8e1' };
  tf('title');
  let y = drawTitleGroups(ctx, ft, M, blockTop + kickerH + Math.round(ft.size * 0.8), lh, maxW, ink, fontCfg, weight);
  tfEnd();
  if (capLines.length) {
    ctx.fillStyle = 'rgba(236,232,225,0.78)';
    ctx.font = `400 ${capSize}px Inter, sans-serif`;
    tf('caption');
    capLines.forEach((l, i) => ctx.fillText(l, M, y + 34 + Math.round(capSize * 0.8) + i * capLH, maxW));
    tfEnd();
    y += 34 + capLines.length * capLH;
  }
  if (hasCols) {
    // Chiffres clés en serif, séparés par un filet vertical
    const colW = Math.floor((maxW - 48) / 2);
    const figY = y + 46 + Math.round(figSize * 0.8);
    ctx.font = `${fontCfg.titleWeight || 400} ${serif ? figSize : Math.round(figSize * 0.82)}px ${fontCfg.titleFont}`;
    if (lH) { ctx.fillStyle = '#ece8e1'; tf('leftCol.0'); ctx.fillText(lH, M, figY, colW); tfEnd(); }
    if (rH) { ctx.fillStyle = T.accent; tf('rightCol.0'); ctx.fillText(rH, M + colW + 48, figY, colW); tfEnd(); }
    if (lH && rH) vRule(ctx, M + colW + 24, y + 40, figSize + (lS || rS ? 40 : 4), 'rgba(236,232,225,0.24)');
    ctx.font = '400 21px Inter, sans-serif';
    ctx.fillStyle = 'rgba(236,232,225,0.66)';
    if (lS) { tf('leftCol.1'); ctx.fillText(lS, M, figY + 38, colW); }
    if (rS) { tf('rightCol.1'); ctx.fillText(rS, M + colW + 48, figY + 38, colW); }
    tfEnd();
  }

  if (isCover && total > 1) {
    const fy = H - (isWide ? 66 : 84);
    hRule(ctx, M, fy - 30, W - M * 2, 'rgba(236,232,225,0.22)');
    ctx.fillStyle = 'rgba(236,232,225,0.72)';
    ctx.font = `400 ${isWide ? 22 : 24}px Inter, sans-serif`;
    const theme = String(meta.theme || '').trim();
    const norm = t => String(t || '').toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, ' ').trim();
    const echoesTitle = norm(slide.title).startsWith(norm(theme).slice(0, 28));
    if (theme && !echoesTitle && !(hasCap && isDuplicateCaption(theme, slide.caption))) ctx.fillText(theme, M, fy + 4, (W - M * 2) * 0.6);
    // Même invitation que sur les autres slides (« Glissez pour la suite »), même taille lisible — D-07
    ctx.fillStyle = 'rgba(236,232,225,0.72)';
    ctx.textAlign = 'right';
    ctx.font = `400 ${isWide ? 22 : 26}px Inter, sans-serif`;
    ctx.fillText('Glissez pour la suite', W - M - 52, fy + 4);
    ctx.textAlign = 'left';
    ctx.strokeStyle = T.accent;
    ctx.lineWidth = 1.5;
    const ax = W - M - 2, ay = fy - 3;
    ctx.beginPath(); ctx.moveTo(ax - 34, ay); ctx.lineTo(ax, ay); ctx.moveTo(ax - 9, ay - 8); ctx.lineTo(ax, ay); ctx.lineTo(ax - 9, ay + 8); ctx.stroke();
  }
  drawAttributionFooter(ctx, slide, { ...T, secondary: 'rgba(236,232,225,0.5)' }, W, H, M);
}

function drawSideBySideSlide(ctx, slide, preloadedImg, layout, T, fontCfg, cornerCfg, styleId, meta, W, H, M) {
  // Sans photo : visuel éditorial génératif dans le cadre image (voir drawStyledCoverImage).

  const isWide = meta.format === '16:9';
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const ib = layout.imageBox;
  const tb = layout.textBox;
  const rad = T.isExec ? 0 : cornerCfg.r;

  // Image à gauche (6 à 7 colonnes)
  drawStyledCoverImage(ctx, preloadedImg, ib.x, ib.y, ib.w, ib.h, rad, styleId, T, layout.focal, layout.overlay,
    planEntryFor(meta.genPlan, slide, renderPos.index));

  // Texte à côté de l'image (5 à 6 colonnes) : titre affirmé, conclusion lisible, bloc centré verticalement
  // sur la hauteur de l'image (jamais un petit bloc en haut avec une colonne vide dessous).
  // Respiration côté image : le texte ne colle jamais au cadre.
  const flipped = ib.x > tb.x;
  const pad = Math.round(W * (isWide ? 0.012 : 0.02));
  const tx = flipped ? tb.x : tb.x + pad;
  const tw = tb.w - pad;
  // Titre en deux phrases (règle générale) : la première porte le titre, la seconde devient un chapô
  // en accent. Un titre long reste ainsi lisible dans une colonne étroite au lieu de rétrécir.
  const rawTitle = String(slide.title || '').trim();
  const sentences = rawTitle.length > 48 ? splitTitleSentences(rawTitle) : null;
  const head = sentences ? sentences[0] : rawTitle;
  const lead = sentences ? sentences[1] : '';
  const up = t => (fontCfg.uppercase ? t.toUpperCase() : t);
  const serifTitle = /serif/i.test(fontCfg.titleFont.split(',')[0]) && !/sans-serif/i.test(fontCfg.titleFont.split(',')[0]);
  // Taille plancher lisible (jamais de titre minuscule) : au besoin, une ligne de plus plutôt qu'un corps plus petit
  const minT = Math.round((isWide ? 40 : 44) * titleScaleCur);
  let tSize = Math.round(Math.max(layout.titleSize, isWide ? 72 : 74) * titleScaleCur);
  const maxTL = head.length > 60 ? 6 : 5;
  let tLines;
  for (;;) {
    ctx.font = `${weight} ${tSize}px ${fontCfg.titleFont}`;
    const r = wrapTextInfo(ctx, up(head), tw, maxTL);
    if ((!r.truncated && !r.lines.some(l => ctx.measureText(l).width > tw)) || tSize <= minT) {
      tLines = r.truncated ? wrapTextInfo(ctx, up(head), tw, maxTL + 4).lines : r.lines;
      break;
    }
    tSize = Math.max(minT, tSize - 4);
  }
  const ft = { size: tSize, lines: tLines };
  const tLH = ft.size * layout.lineHeight;
  let leadFit = null;
  if (lead) {
    const leadFont = serifTitle ? `${fontCfg.titleWeight || 400}` : '500';
    const leadFam = serifTitle ? fontCfg.titleFont : 'Inter, sans-serif';
    const start = Math.round(Math.min(ft.size * 0.7, isWide ? 36 : 40));
    leadFit = fitBodyText(ctx, lead, tw, Math.max(160, ib.h * 0.3), Math.max(start, 26), isWide ? 22 : 24, leadFont, leadFam, 1.3);
    leadFit.font = `${leadFont} ${leadFit.size}px ${leadFam}`;
  }
  const titleH = 38 + ft.size + (ft.lines.length - 1) * tLH;
  const leadH = leadFit ? 22 + leadFit.lines.length * leadFit.lineHeight : 0;
  const hasCap = !!(slide.caption && !isDuplicateCaption(slide.title, slide.caption));
  const body = hasCap
    ? fitBodyText(ctx, slide.caption, tw, Math.max(120, ib.h * 0.4 - leadH * 0.5), isWide ? 27 : 30, 18, '400', 'Inter, sans-serif', 1.42)
    : null;
  const colsH = (slide.leftCol || slide.rightCol) ? 140 : 0;
  const blockH = titleH + leadH + (body ? ft.size * (layout.lineHeight - 1) + 34 + body.lines.length * body.lineHeight : 0) + colsH;
  const top0 = Math.max(tb.y, Math.round(ib.y + (ib.h - blockH) / 2));
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tx, top0 + 8.5);
  ctx.lineTo(tx + 48, top0 + 8.5);
  ctx.stroke();

  ctx.fillStyle = T.ink;
  ctx.font = `${weight} ${ft.size}px ${fontCfg.titleFont}`;
  const titleStartY = top0 + 38 + ft.size;
  tf('title');
  ft.lines.forEach((l, i) => ctx.fillText(l, tx, titleStartY + i * tLH, tw));
  let lastY = titleStartY + (ft.lines.length - 1) * tLH;
  if (leadFit) {
    ctx.fillStyle = T.accent;
    ctx.font = leadFit.font;
    const ly = lastY + 22 + leadFit.size * 1.05;
    leadFit.lines.forEach((l, i) => ctx.fillText(l, tx, ly + i * leadFit.lineHeight, tw));
    lastY = ly + (leadFit.lines.length - 1) * leadFit.lineHeight;
  }
  tfEnd();
  let curY = lastY + ft.size * (layout.lineHeight - 1) + 34 + (body ? body.size : 0);

  if (body) {
    ctx.fillStyle = T.muted;
    ctx.font = `400 ${body.size}px Inter, sans-serif`;
    tf('caption');
    body.lines.forEach((l, i) => ctx.fillText(l, tx, curY + i * body.lineHeight, tw));
    tfEnd();
    curY += body.lines.length * body.lineHeight + 20;
  }

  if (slide.leftCol || slide.rightCol) {
    const [lH, lS] = (slide.leftCol || '').split('|').map(s => s.trim());
    const [rH, rS] = (slide.rightCol || '').split('|').map(s => s.trim());
    if (lH) {
      ctx.fillStyle = T.ink;
      ctx.font = '700 26px Inter, sans-serif';
      tf('leftCol.0'); ctx.fillText(lH, tx, curY, tw); tfEnd();
      curY += 32;
      if (lS) {
        ctx.fillStyle = T.muted;
        ctx.font = '400 20px Inter, sans-serif';
        tf('leftCol.1'); ctx.fillText(lS, tx, curY, tw); tfEnd();
        curY += 34;
      }
    }
    if (rH) {
      ctx.fillStyle = T.accent;
      ctx.font = '700 26px Inter, sans-serif';
      tf('rightCol.0'); ctx.fillText(rH, tx, curY, tw); tfEnd();
      curY += 32;
      if (rS) {
        ctx.fillStyle = T.muted;
        ctx.font = '400 20px Inter, sans-serif';
        tf('rightCol.1'); ctx.fillText(rS, tx, curY, tw); tfEnd();
      }
    }
  }
  drawAttributionFooter(ctx, slide, T, W, H, M);
}

// Schéma AntV Infographic (image SVG préparée par app/infographic.js) dessiné dans sa zone.
function drawAntvDiagram(ctx, img, box) {
  if (!img || !img.complete || !img.naturalWidth) return false;
  ctx.drawImage(img, box.x, box.y, box.w, box.h);
  return true;
}

/* ---------- Mise en page des schémas (piliers, cycle, frise) ---------- */

const DIAGRAM_LAYOUT_KINDS = new Set(['pillars', 'cycle', 'timeline']);

// Titre en deux phrases → seconde phrase en accent, sur sa propre ligne (règle générale, quel que soit le texte).
function splitTitleSentences(title) {
  const flat = String(title || '').replace(/\s*\n\s*/g, ' ').trim();
  const parts = flat.split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Ý«"“])/u).map(t => t.trim()).filter(Boolean);
  return parts.length === 2 && parts.every(t => t.length >= 3) ? parts : null;
}

// Légende d'un schéma qui ne fait que répéter ses éléments (ou le titre) : jamais affichée.
function isRedundantDiagramCaption(slide) {
  const cap = String(slide.caption || '').trim();
  if (!cap || isDuplicateCaption(slide.title, cap)) return true;
  const norm = t => String(t).toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, ' ').trim();
  const capNorm = norm(cap);
  const items = slide.kind === 'cycle'
    ? (slide.cycleSteps || slide.analysis?.cycleSteps || slide.pillars || [])
    : (slide.pillars?.length ? slide.pillars : slide.analysis?.enumItems || []);
  const diagNorm = norm(items.map(it => String(it).split('|')[0]).join(' '));
  return diagNorm.length >= 10 && !!capNorm && (diagNorm.includes(capNorm) || capNorm.includes(diagNorm));
}

function fitTitleGroups(ctx, title, maxW, maxLines, startSize, minSize, fontCfg, weight) {
  startSize = Math.round(startSize * titleScaleCur);
  minSize = Math.round(minSize * titleScaleCur);
  const raw = String(title || '').trim();
  const parts = (splitTitleSentences(raw) || [raw]).map(t => fontCfg.uppercase ? t.toUpperCase() : t);
  let size = fontCfg.uppercase ? Math.round(startSize * 0.88) : startSize;
  for (;;) {
    ctx.font = `${weight} ${size}px ${fontCfg.titleFont}`;
    const infos = parts.map(t => wrapTextInfo(ctx, t, maxW, maxLines));
    const n = infos.reduce((a, g) => a + g.lines.length, 0);
    // Un mot plus large que la colonne ferait couper le mot au milieu : la taille baisse d'abord
    const wordTooWide = parts.some(t => t.split(/\s+/).some(w => w && ctx.measureText(w).width > maxW));
    const fits = n <= maxLines && !wordTooWide && !infos.some(g => g.truncated || g.lines.some(l => ctx.measureText(l).width > maxW));
    if (fits) return { size, groups: infos.map((g, i) => balanceTitleLines(ctx, parts[i], maxW, g).lines) };
    if (size <= minSize) return { size, groups: parts.map(t => wrapText(ctx, t, maxW, maxLines + 4)) };
    size = Math.max(minSize, size - 4);
  }
}

// Calcule la grille de la slide (sans rien dessiner) : la zone du schéma est connue avant le
// préchargement AntV, et identique pour la vignette, la slide active et les exports.
function computeDiagramFrame(ctx, slide, isWide, layout, T, fontCfg, W, H, M) {
  const weight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  const serif = /serif/i.test(fontCfg.titleFont.split(',')[0]) && !/sans-serif/i.test(fontCfg.titleFont.split(',')[0]);
  const long = String(slide.title || '').trim().length > 60;
  const capText = isRedundantDiagramCaption(slide) ? '' : String(slide.caption || '').trim();
  const cols = [slide.leftCol, slide.rightCol].map(c => String(c || '').split('|').map(t => t.trim()).filter(Boolean).join(' ')).filter(Boolean);
  const subText = [capText, cols.join(' · ')].filter(Boolean).join('\n');
  const capIsCaption = !!capText && !cols.length;
  const maxW = isWide ? layout.textBox.w : W - M * 2;
  const start = Math.round((isWide ? (serif ? 76 : 58) : (serif ? 96 : 72)) * (long ? 0.78 : 1));
  const title = fitTitleGroups(ctx, slide.title || '', maxW, isWide ? 4 : 3, start, isWide ? 34 : 40, fontCfg, weight);
  const lh = Math.round(title.size * (serif ? 1.04 : 1.1));
  const nLines = title.groups.reduce((a, g) => a + g.length, 0);
  const capSize = isWide ? 27 : 32;
  const capLH = Math.round(capSize * 1.42);
  ctx.font = `400 ${capSize}px Inter, sans-serif`;
  const capLines = subText ? wrapText(ctx, subText, isWide ? maxW : Math.min(maxW, 880), isWide ? 6 : 3) : [];
  const titleH = Math.round(title.size * 0.78) + (nLines - 1) * lh + Math.round(title.size * 0.24);
  const capGap = Math.round(capSize * 1.1);
  const capH = capLines.length ? capGap + Math.round(capSize * 0.78) + (capLines.length - 1) * capLH : 0;

  if (isWide) {
    const b = layout.imageBox;
    const blockH = titleH + capH;
    const top = Math.round(Math.max(150, Math.min(b.y + (b.h - blockH) / 2, H - 90 - blockH)));
    return {
      title, lh, capLines, capSize, capLH, weight, capIsCaption,
      titleTop: top, capTop: top + titleH + capGap, ruleY: top - 34, x: M, maxW,
      box: { x: b.x, y: b.y, w: b.w, h: b.h }, footerY: null
    };
  }
  const titleTop = 150;
  const capTop = titleTop + titleH + capGap;
  const footerY = H - 118;
  const boxTop = Math.round(titleTop + titleH + capH + (capLines.length ? 48 : 60));
  const boxBottom = footerY - 52;
  return {
    title, lh, capLines, capSize, capLH, weight, capIsCaption,
    titleTop, capTop, ruleY: null, x: M, maxW,
    box: { x: M, y: boxTop, w: W - M * 2, h: Math.max(320, boxBottom - boxTop) }, footerY
  };
}

function drawDiagramFrame(ctx, frame, T, fontCfg, W, M, index, total, titleAlign) {
  const { title, lh } = frame;
  const center = titleAlign === 'center' && frame.footerY !== null;
  const tx = center ? W / 2 : frame.x;
  ctx.textAlign = center ? 'center' : 'left';
  if (frame.ruleY !== null) {
    ctx.fillStyle = T.accent;
    ctx.fillRect(frame.x, frame.ruleY, 56, T.isExec ? 1 : 2);
  }
  ctx.font = `${frame.weight} ${title.size}px ${fontCfg.titleFont}`;
  let y = frame.titleTop + Math.round(title.size * 0.78);
  tf('title');
  title.groups.forEach((lines, gi) => {
    ctx.fillStyle = gi === 0 ? T.ink : T.accent;
    hitGroup = gi;
    lines.forEach(l => { ctx.fillText(l, tx, y, frame.maxW); y += lh; });
  });
  hitGroup = 0;
  tfEnd();
  if (frame.capLines.length) {
    ctx.fillStyle = T.muted;
    ctx.font = `400 ${frame.capSize}px Inter, sans-serif`;
    // Légende seule (sans chiffres de colonnes mêlés) : éditable sur la slide
    if (frame.capIsCaption) tf('caption');
    frame.capLines.forEach((l, i) => ctx.fillText(l, tx, frame.capTop + Math.round(frame.capSize * 0.78) + i * frame.capLH, frame.maxW));
    tfEnd();
  }
  ctx.textAlign = 'left';
  if (frame.footerY !== null) {
    ctx.fillStyle = T.isExec ? (T.line || '#2b2a27') : hexAlpha(T.ink, 0.12);
    ctx.fillRect(M, frame.footerY, W - M * 2, 1);
    if (total > 1 && index < total - 1) {
      ctx.fillStyle = T.isExec ? (T.secondary || T.muted) : T.muted;
      ctx.font = '400 22px Inter, sans-serif';
      ctx.fillText('Glissez pour la suite', M, frame.footerY + 46, W - M * 2);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = 1.5;
      const ax = W - M - 2, ay = frame.footerY + 38;
      ctx.beginPath(); ctx.moveTo(ax - 34, ay); ctx.lineTo(ax, ay); ctx.moveTo(ax - 9, ay - 8); ctx.lineTo(ax, ay); ctx.lineTo(ax - 9, ay + 8); ctx.stroke();
    }
  }
}

const fontFallbackListeners = new Set();
/** Abonnement aux échecs de chargement de police pendant un rendu : fn(familles). Renvoie le désabonnement. */
export function onFontFallback(fn) { fontFallbackListeners.add(fn); return () => fontFallbackListeners.delete(fn); }
function notifyFontFallback(settings) {
  const names = typeof failedFontFamilies === 'function' ? failedFontFamilies(settings) : [];
  fontFallbackListeners.forEach(fn => { try { fn(names); } catch { /* ignoré */ } });
}

export async function renderSlideToCanvas(canvas, slideIn, index, total, meta = {}) {
  // Chiffres clés demandés mais pas encore renseignés : un tiret et « à renseigner », jamais une valeur inventée
  const slide = slideIn?.kpiPending && (kpiFieldPending(slideIn.leftCol) || kpiFieldPending(slideIn.rightCol))
    ? {
      ...slideIn,
      leftCol: kpiFieldPending(slideIn.leftCol) ? `— | ${String(slideIn.leftCol || '').split('|')[1]?.trim() || 'Chiffre clé à renseigner'}` : slideIn.leftCol,
      rightCol: kpiFieldPending(slideIn.rightCol) ? `— | ${String(slideIn.rightCol || '').split('|')[1]?.trim() || 'Chiffre clé à renseigner'}` : slideIn.rightCol
    }
    : slideIn;
  const myToken = (canvasRenderTokens.get(canvas) || 0) + 1;
  canvasRenderTokens.set(canvas, myToken);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
    if (canvasRenderTokens.get(canvas) !== myToken) return false;
  }
  // Paire de polices choisie : fichiers chargés avant le dessin (sinon la mesure du texte serait fausse)
  const fontSettings = meta.fontPair || null;
  const fontsR = resolveFonts(fontSettings);
  let fontsOk = true;
  try { fontsOk = (await ensureFontsLoaded(fontSettings)) !== false; } catch { fontsOk = false; }
  if (canvasRenderTokens.get(canvas) !== myToken) return false;
  // Police indisponible : le rendu continue avec la police de repli, mais l'échec est signalé (nom de la police)
  if (!fontsOk) notifyFontFallback(fontSettings);

  const isWide = meta.format === '16:9';
  const needsImg = !NON_IMAGE_RENDER_KINDS.has(slide.kind) && !(isWide && slide.kind === 'closing') && !!slide.image;
  const preloadedImg = needsImg ? await loadImg(slide.image) : null;
  // Le masque ne vaut que pour la photo détourée (une autre photo = pas de titre derrière le sujet)
  const depthOk = slide.depthFor === `${String(slide.image || '').length}:${String(slide.image || '').slice(0, 48)}:${String(slide.image || '').slice(-48)}`;
  const depthMaskImg = preloadedImg && slide.depthWord && slide.depthMask && depthOk ? await loadImg(slide.depthMask) : null;
  if (canvasRenderTokens.get(canvas) !== myToken) return false;
  if (meta.brandLogo && typeof meta.brandLogo === 'string') {
    const brandImg = await loadImg(meta.brandLogo);
    if (canvasRenderTokens.get(canvas) !== myToken) return false;
    meta = { ...meta, _brandImg: brandImg };
  }

  const baseTheme = THEMES[meta.themeId] || THEMES.executif;
  const T = meta.customPalette && meta.customPalette.bg ? { ...baseTheme, ...meta.customPalette } : baseTheme;
  const styleId = meta.visualStyle || 'editorial';
  let fontCfg = FONT_STYLES.find(f => f.id === meta.fontStyle) || (T.isExec ? FONT_STYLES[0] : FONT_STYLES[1]);
  // Paire dont la police de titre est sans sérif : les titres « sérif » prennent ses proportions
  if (!fontsR.displaySerif && /instrument serif|playfair/i.test(fontCfg.titleFont)) {
    fontCfg = { ...fontCfg, titleFont: `"${fontsR.display}", system-ui, sans-serif`, titleWeight: fontsR.displayWeight };
  }
  const cornerCfg = CORNER_STYLES.find(c => c.id === meta.corners) || (T.isExec ? CORNER_STYLES[0] : CORNER_STYLES[1]);
  const titleAlign = meta.titleAlign === 'center' ? 'center' : 'left';
  const W = isWide ? 1600 : 1080;
  const H = isWide ? 900 : 1350;
  const layout = computeSlideLayout(slide, isWide ? '16:9' : '4:5', meta.universeId || (T.isExec ? 'executif' : 'minimaliste'));
  const M = layout.margins.x;
  const scale = typeof meta.scale === 'number' && meta.scale > 0 && meta.scale <= 2 ? meta.scale : 1;

  // Grille des slides schéma (titre, légende, zone du schéma, pied de page) calculée avant le
  // préchargement AntV pour que la zone soit la même partout (vignette, slide active, exports).
  applyFontsToContext(canvas.getContext('2d'), fontSettings);
  titleScaleCur = fontsR.titleScale;
  const diagFrame = DIAGRAM_LAYOUT_KINDS.has(slide.kind)
    ? computeDiagramFrame(canvas.getContext('2d'), slide, isWide, layout, T, fontCfg, W, H, M)
    : null;
  // Préchargement asynchrone du schéma AntV (cycle, frise) ; null → dessin canvas d'origine.
  let antvImg = null;
  if (diagFrame && ANTV_KINDS.has(slide.kind)) {
    try {
      antvImg = await getDiagramImage(slide, T, {
        boxW: diagFrame.box.w, boxH: diagFrame.box.h, wide: isWide, fonts: fontSettings,
        isStale: () => canvasRenderTokens.get(canvas) !== myToken
      });
    } catch {
      antvImg = null;
    }
    if (canvasRenderTokens.get(canvas) !== myToken) return false;
  }
  // Le tampon n'est réalloué que si ses dimensions changent (format, échelle) : sinon le contexte est
  // remis à zéro (état, transformation, pixels) sans réallocation ni nouvelle mise en page du cadre.
  const rw = Math.round(W * scale);
  const rh = Math.round(H * scale);
  let ctx;
  if (canvas.width !== rw || canvas.height !== rh) {
    canvas.width = rw;
    canvas.height = rh;
    ctx = canvas.getContext('2d');
  } else {
    ctx = canvas.getContext('2d');
    resetContext(ctx, rw, rh);
  }
  if (scale !== 1) ctx.scale(scale, scale);
  // Rendu synchrone à partir d'ici : la paire et la taille des titres ne peuvent plus changer en cours
  applyFontsToContext(ctx, fontSettings);
  titleScaleCur = fontsR.titleScale;
  activeTreatment = photoTreatmentFor(meta, T);
  renderPos = { index, total };
  // Zones de texte : enregistrées pour la slide affichée seulement (édition directe), jamais pour les miniatures ni les exports
  hitScale = scale;
  hitField = null;
  if (meta.hitRegions && typeof ctx.getTransform === 'function') {
    hookFillText(ctx);
    hitRec = [];
    hitHide = meta.hideField || null;
  } else {
    hitRec = null;
    hitHide = null;
  }
  if (meta.thread && total > 1) { hookThreadText(ctx); threadRec = []; threadScale = scale; } else threadRec = null;
  imageTreatment = meta.imageTreatment === 'duotone' ? 'duotone' : 'none';
  duoTheme = { dark: T.bg || '#15120f', mid: meta.duoTint || '#9a7a4c' };
  currentDepthMask = depthMaskImg;
  const done = () => {
    if (threadRec) { const boxes = threadRec; threadRec = null; drawThread(ctx, meta, T, W, H, index, total, isWide, boxes); }
    if (hitRec) hitStore.set(canvas, buildHitRegions(hitRec));
    hitRec = null;
    hitField = null;
    hitHide = null;
    return true;
  };

  if (slide.kind === 'infographic') {
    drawInfographicPage(ctx, slide, meta, W, H, M, T, fontCfg, cornerCfg);
    return done();
  }

  // Photographie immersive : image pleine page + voile + texte en surimpression en bas (4:5 et 16:9)
  if (slide.kind === 'photo' || slide.kind === 'cover') {
    drawImmersivePhotoSlide(ctx, slide, preloadedImg, layout, T, fontCfg, styleId, meta, W, H, M, index, total);
    return done();
  }

  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);
  if (!meta.bgTexture || meta.bgTexture === 'solid') drawPaperDepth(ctx, W, H, T);
  let usedDecors = 0;
  if (meta.bgTexture && meta.bgTexture !== 'solid') {
    drawBgTexture(ctx, W, H, T, meta.bgTexture);
    usedDecors++;
  }
  if (!T.isExec) usedDecors = drawVisualStyleDecor(ctx, W, H, M, T, styleId, index, usedDecors);

  drawHeaderBar(ctx, slide, meta, T, styleId, W, M, index, total, false);

  if (DATA_ART_KINDS.includes(slide.kind)) {
    drawDataArtSlide(ctx, slide, layout, T, fontCfg, W, H, M, isWide);
    drawAttributionFooter(ctx, slide, T, W, H, M);
    return done();
  }

  if (slide.kind === 'typo') {
    drawTypoSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors);
    return done();
  }

  if (slide.kind === 'closing') {
    drawClosingSlide(ctx, slide, layout, T, fontCfg, meta, W, H, M, usedDecors);
    return done();
  }

  // Image et texte côte à côte : image 6 à 7 colonnes à gauche, texte à droite (4:5 et 16:9)
  if (slide.kind === 'photo-round') {
    drawSideBySideSlide(ctx, slide, preloadedImg, layout, T, fontCfg, cornerCfg, styleId, meta, W, H, M);
    return done();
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
    tf('title');
    ft.lines.forEach((l, i) => ctx.fillText(l, M, titleY + i * (ft.size * layout.lineHeight), W - M * 2));
    tfEnd();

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
      tf('leftCol.0'); ctx.fillText(lBig, M + boxW * 0.25, figY, colMaxW);
      ctx.fillStyle = T.accent;
      tf('rightCol.0'); ctx.fillText(rBig, M + boxW * 0.75, figY, colMaxW);

      ctx.fillStyle = T.muted;
      ctx.font = `500 ${isWide ? 24 : 26}px Inter, sans-serif`;
      if (lSub) { tf('leftCol.1'); ctx.fillText(lSub, M + boxW * 0.25, figY + 52, colMaxW); }
      if (rSub) { tf('rightCol.1'); ctx.fillText(rSub, M + boxW * 0.75, figY + 52, colMaxW); }
      tfEnd();
    } else {
      const singleBig = lBig || rBig || (slide.analysis?.numbers?.[0] || '—');
      const singleSub = lSub || rSub || '';
      const singleCol = !lBig && rBig ? 'rightCol' : 'leftCol';
      ctx.fillStyle = T.accent;
      ctx.font = `${weight} ${Math.round(figSize * 1.15)}px ${serifFont}`;
      tf(`${singleCol}.0`); ctx.fillText(singleBig, W / 2, figY, boxW - 64);
      if (singleSub) {
        ctx.fillStyle = T.muted;
        ctx.font = `500 ${isWide ? 26 : 28}px Inter, sans-serif`;
        tf(`${!lSub && rSub ? 'rightCol' : singleCol}.1`); ctx.fillText(singleSub, W / 2, figY + 56, boxW - 64);
      }
      tfEnd();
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
      tf('caption');
      wrapText(ctx, slide.caption, boxW, 3).forEach((l, k) => ctx.fillText(l, M, capTop + 16 + k * (isWide ? 44 : 50), boxW));
      tfEnd();
    }
    return done();
  }

  if (diagFrame) {
    drawDiagramFrame(ctx, diagFrame, T, fontCfg, W, M, index, total, titleAlign);
    const b = diagFrame.box;
    const steps = slide.cycleSteps || slide.analysis?.cycleSteps || slide.pillars;
    const items = slide.pillars?.length ? slide.pillars : slide.analysis?.enumItems;
    if (antvImg && drawAntvDiagram(ctx, antvImg, b)) recordAntvTexts(ctx, slide, antvImg, b, T);
    else if (slide.kind === 'cycle') drawCycleDiagram(ctx, b.x, b.y, b.w, b.h, T, steps);
    else if (slide.kind === 'pillars') {
      if (isWide) drawPillarsGrid(ctx, b.x + 8, b.y + 24, b.w - 16, b.h - 48, items, T, fontCfg);
      else drawPillarsGrid(ctx, b.x, b.y, b.w, b.h, items, T, fontCfg);
    } else drawTimeline(ctx, b.x, b.y, b.w, b.h, items, T);
    drawAttributionFooter(ctx, slide, T, W, H, M);
    return done();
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
      wrapText(ctx, slide.caption || 'Répondez en commentaire.', W - M * 2, 2).forEach((l, i) => ctx.fillText(l, M, 550 + i * 48, W - M * 2));
      ctx.fillStyle = T.accentLight;
      ctx.font = '600 24px Inter, sans-serif';
      ctx.fillText(meta.tagline || meta.theme || '', M, H - 64, W - M * 2);
      return done();
    }

    const leftW = layout.textBox.w;
    const titleWeight = fontCfg.titleWeight || (T.isExec ? 400 : 800);
    ctx.fillStyle = T.ink;
    const ft = fitTitle(ctx, slide.title || '', leftW, isLongTitle ? 4 : 3, layout.titleSize, 32, fontCfg.titleFont, fontCfg.uppercase, titleWeight);
    ctx.font = `${titleWeight} ${ft.size}px ${fontCfg.titleFont}`;
    tf('title');
    ft.lines.forEach((l, i) => ctx.fillText(l, M, 188 + i * (ft.size * layout.lineHeight), leftW));
    tfEnd();
    const titleBottom = 188 + ft.lines.length * (ft.size * layout.lineHeight);

    if (slide.caption) {
      ctx.fillStyle = T.muted;
      ctx.font = '400 26px Inter, sans-serif';
      tf('caption');
      wrapText(ctx, slide.caption, leftW, 4).forEach((l, i) => ctx.fillText(l, M, Math.max(390, titleBottom + 32) + i * 38, leftW));
      tfEnd();
    }

    if (slide.leftCol || slide.rightCol) {
      const [lb, ls] = (slide.leftCol || '').split('|').map(s => s.trim());
      const [rb, rs] = (slide.rightCol || '').split('|').map(s => s.trim());
      ctx.fillStyle = T.accent;
      ctx.font = '800 44px Inter, sans-serif';
      if (lb) { tf('leftCol.0'); ctx.fillText(lb, M, 710, Math.floor(leftW * 0.48)); }
      if (rb) { tf('rightCol.0'); ctx.fillText(rb, M + Math.floor(leftW * 0.52), 710, Math.floor(leftW * 0.48)); }
      ctx.fillStyle = T.ink;
      ctx.font = '600 22px Inter, sans-serif';
      if (ls) { tf('leftCol.1'); ctx.fillText(ls, M, 748, Math.floor(leftW * 0.48)); }
      if (rs) { tf('rightCol.1'); ctx.fillText(rs, M + Math.floor(leftW * 0.52), 748, Math.floor(leftW * 0.48)); }
      tfEnd();
    }

    const vx = layout.imageBox.x, vy = layout.imageBox.y, vw = layout.imageBox.w, vh = layout.imageBox.h;
    // Piliers, cycle et frise : voir drawDiagramFrame (retour anticipé plus haut).
    if (slide.kind === 'split') drawSplitCompare(ctx, vx, vy, vw, vh, slide, T);
    else if (slide.kind === 'quote') drawQuoteStage(ctx, vx, vy, vw, vh, slide, T);
    else if (slide.kind === 'radar') drawRadarChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else if (slide.kind === 'bar') drawBarChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else if (slide.kind === 'line') drawLineChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else if (slide.kind === 'donut') drawDonutChart(ctx, vx, vy, vw, vh, slide, T, cornerCfg.r);
    else {
      const img = preloadedImg;
      drawStyledCoverImage(ctx, img, vx, vy, vw, vh, cornerCfg.r, styleId, T, layout.focal, layout.overlay, planEntryFor(meta.genPlan, slide, index));
      if (!img) {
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
    return done();
  }

  // 4:5 LinkedIn Carousel layout
  const titleWeight45 = fontCfg.titleWeight || (T.isExec ? 400 : 800);
  ctx.fillStyle = T.ink;
  const ft = fitTitle(ctx, slide.title || '', W - M * 2, isLongTitle ? 3 : 2, layout.titleSize, 26, fontCfg.titleFont, fontCfg.uppercase, titleWeight45);
  ctx.font = `${titleWeight45} ${ft.size}px ${fontCfg.titleFont}`;
  ctx.textAlign = titleAlign;
  const tx = titleAlign === 'center' ? W / 2 : M;
  tf('title');
  ft.lines.forEach((l, i) => ctx.fillText(l, tx, 162 + i * (ft.size * layout.lineHeight), W - M * 2));
  tfEnd();
  ctx.textAlign = 'left';

  const stageY = slide.kind === 'closing' ? 255 : (isLongTitle ? 372 : 338);
  const stageH = slide.kind === 'closing' ? 855 : (isLongTitle ? 610 : 645);
  // Piliers, cycle et frise : voir drawDiagramFrame (retour anticipé plus haut).
  if (slide.kind === 'split') {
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
    drawStyledCoverImage(ctx, img, padX, stageY, W - padX * 2, stageH, rad, styleId, T, layout.focal, layout.overlay, planEntryFor(meta.genPlan, slide, index));
    if (!img) {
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
    return done();
  }

  const footY = stageY + stageH;
  const hasCols = !!(slide.leftCol || slide.rightCol);

  if (slide.kind === 'metrics' && hasCols) {
    const [lBig, lSub] = (slide.leftCol || '').split('|').map(s => s.trim());
    const [rBig, rSub] = (slide.rightCol || '').split('|').map(s => s.trim());
    ctx.textAlign = 'center';
    ctx.fillStyle = T.accent;
    ctx.font = '800 66px Inter, sans-serif';
    tf('leftCol.0'); ctx.fillText(lBig || '', W * 0.28, footY + 92, 420);
    tf('rightCol.0'); ctx.fillText(rBig || '', W * 0.72, footY + 92, 420);
    ctx.fillStyle = T.ink;
    ctx.font = '700 28px Inter, sans-serif';
    tf('leftCol.1'); ctx.fillText(lSub || '', W * 0.28, footY + 134, 420);
    tf('rightCol.1'); ctx.fillText(rSub || '', W * 0.72, footY + 134, 420);
    tfEnd();
    ctx.textAlign = 'left';
    if (slide.caption) {
      ctx.fillStyle = T.muted;
      ctx.font = '400 32px Inter, sans-serif';
      tf('caption');
      wrapText(ctx, slide.caption, W - M * 2, 2).forEach((l, k) => ctx.fillText(l, M, footY + 218 + k * 42, W - M * 2));
      tfEnd();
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
      wrapText(ctx, slide.caption, W - M * 2, 2).forEach((l, k) => ctx.fillText(l, M, footY + 94 + k * 46, W - M * 2));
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
      if (lH) { tf('leftCol.0'); ctx.fillText(lH, M, nextY, colW); }
      if (rH) { tf('rightCol.0'); ctx.fillText(rH, W / 2 + 16, nextY, colW); }
      ctx.fillStyle = T.muted;
      ctx.font = '500 26px Inter, sans-serif';
      if (lS) { tf('leftCol.1'); ctx.fillText(lS, M, nextY + 38, colW); }
      if (rS) { tf('rightCol.1'); ctx.fillText(rS, W / 2 + 16, nextY + 38, colW); }
      tfEnd();
      nextY += 108;
    }
    if (slide.caption && !isDuplicateCaption(slide.title, slide.caption)) {
      // Légende sous le visuel : Inter 400, couleur douce (charte), jamais en gras blanc.
      ctx.fillStyle = T.muted;
      ctx.font = '400 34px Inter, sans-serif';
      tf('caption');
      wrapText(ctx, slide.caption, W - M * 2, 3).forEach((l, k) => ctx.fillText(l, M, nextY + k * 48, W - M * 2));
      tfEnd();
    }
  } else if (slide.caption) {
    ctx.fillStyle = T.muted;
    ctx.font = '400 32px Inter, sans-serif';
    tf('caption');
    wrapText(ctx, slide.caption, W - M * 2, 2).forEach((l, k) => ctx.fillText(l, M, footY + 96 + k * 44, W - M * 2));
    tfEnd();
  }
  drawAttributionFooter(ctx, slide, T, W, H, M);
  return done();
}

/* ---------- « Le chiffre devient l'image » : points sur 100, cadran, carrés ---------- */
function hashSeed(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function seededOrder(n, seed) {
  const a = Array.from({ length: n }, (_, i) => i);
  let x = seed || 1;
  for (let i = n - 1; i > 0; i--) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; const j = (x >>> 0) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function withAlpha(hex, a) {
  const h = String(hex || '#888').replace('#', '');
  const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6);
  const n = parseInt(f, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function drawDataArtSlide(ctx, slide, layout, T, fontCfg, W, H, M, isWide) {
  const exec = !!T.isExec;
  const serif = exec ? '"Instrument Serif", Georgia, serif' : fontCfg.titleFont;
  const weight = fontCfg.titleWeight || (exec ? 400 : 800);
  const ink = T.ink, accent = T.accent, muted = T.muted, dim = T.line || withAlpha(T.ink, 0.18);
  const d = readDataArt(slide) || { missing: true };
  // Zone du visuel et zone du texte
  const box = isWide ? { x: M, y: 150, w: Math.round(W * 0.5) - M, h: H - 150 - 80 } : { x: M, y: 190, w: W - M * 2, h: 720 };
  const tx = isWide ? Math.round(W * 0.56) : M;
  const tw = isWide ? W - tx - M : W - M * 2;

  ctx.save();
  let bigY = 0;
  if (slide.kind === 'dots') {
    const gridH = box.h - (isWide ? 150 : 170);
    const step = Math.min(box.w, gridH) / 10;
    const r = step * 0.24;
    const gx = box.x + (box.w - step * 10) / 2 + step / 2;
    const gy = box.y + step / 2;
    const order = seededOrder(100, hashSeed(slide.title));
    const on = new Set(d.missing ? [] : order.slice(0, d.filled));
    for (let i = 0; i < 100; i++) {
      const cx = gx + (i % 10) * step, cy = gy + Math.floor(i / 10) * step;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (on.has(i)) { ctx.fillStyle = accent; ctx.fill(); }
      else { ctx.setLineDash([3, 4]); ctx.strokeStyle = dim; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
    }
    bigY = gy + step * 9.5 + (isWide ? 110 : 140);
    ctx.textAlign = 'left';
    ctx.fillStyle = ink;
    ctx.font = `${weight} ${isWide ? 120 : 160}px ${serif}`;
    const big = d.missing ? '—' : (/%/.test(d.big) ? `${Math.round(d.share)}` : d.big);
    tf('leftCol.0'); ctx.fillText(big, box.x, bigY, box.w * 0.5); tfEnd();
    const bw = Math.min(ctx.measureText(big).width, box.w * 0.5);
    ctx.fillStyle = muted;
    ctx.font = `${weight} ${isWide ? 54 : 70}px ${serif}`;
    ctx.fillText(d.missing ? '' : 'sur 100', box.x + bw + 22, bigY, box.w * 0.45);
    ctx.font = `500 ${isWide ? 20 : 24}px Inter, sans-serif`;
    tf('leftCol.1'); ctx.fillText(d.missing ? 'Renseignez « 38 % | libellé » dans Chiffre · colonne 1' : (d.label || ''), box.x + 4, bigY + (isWide ? 36 : 44), box.w); tfEnd();
  } else if (slide.kind === 'dial') {
    const cx = box.x + box.w / 2;
    const R = Math.min(box.w, box.h - (isWide ? 120 : 140)) / 2 - 20;
    const cy = box.y + R + 20;
    const ring = (r, frac, color, lw) => {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = withAlpha(T.ink, 0.06); ctx.lineWidth = lw; ctx.stroke();
      if (frac > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac)); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'butt'; ctx.stroke(); }
    };
    // graduations
    for (let k = 0; k < 60; k++) {
      const a = (k / 60) * Math.PI * 2 - Math.PI / 2;
      const r1 = R + 10, r2 = R + (k % 5 === 0 ? 26 : 18);
      ctx.beginPath(); ctx.moveTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); ctx.lineTo(cx + r2 * Math.cos(a), cy + r2 * Math.sin(a));
      ctx.strokeStyle = k % 5 === 0 ? muted : dim; ctx.lineWidth = 2; ctx.stroke();
    }
    const lw = R * 0.16;
    const max = d.missing ? 1 : d.scale.max;
    if (threadRec) threadRec.push({ x0: cx - R - 30, x1: cx + R + 30, y0: cy - R - 30, y1: cy + R + 30 });
    ring(R - lw / 2, d.missing ? 0 : (d.a || 0) / max, withAlpha(T.muted, 0.55), lw);
    ring(R - lw * 1.9, d.missing ? 0 : (d.b || 0) / max, accent, lw);
    ctx.textAlign = 'center';
    // Au centre : la valeur d'arrivée (la promesse) en champagne ; la valeur de départ en dessous, en retrait
    const hasB = !d.missing && !!d.bText;
    ctx.fillStyle = hasB ? accent : ink;
    ctx.font = `${weight} ${Math.round(R * 0.36)}px ${serif}`;
    if (hasB) { tf('rightCol.0'); ctx.fillText(d.bText, cx, cy + R * 0.1, R * 1.1); tfEnd(); }
    else { tf('leftCol.0'); ctx.fillText(d.missing ? '—' : (d.aText || d.bText), cx, cy + R * 0.1, R * 1.1); tfEnd(); }
    if (hasB && d.aText) {
      ctx.fillStyle = muted; ctx.font = `400 ${isWide ? 22 : 26}px Inter, sans-serif`;
      tf('leftCol.0'); ctx.fillText(`au lieu de ${d.aText}`, cx, cy + R * 0.1 + (isWide ? 40 : 48), R * 1.2); tfEnd();
    }
    // légende
    ctx.textAlign = 'left';
    const ly = cy + R + (isWide ? 62 : 78);
    const items = d.missing ? [['Renseignez « 2 h 40 | aujourd’hui » et « 15 min | demain »', withAlpha(T.muted, 0.55), 'leftCol']]
      : [[`${d.aText}${d.aLabel ? ` · ${d.aLabel}` : ''}`, withAlpha(T.muted, 0.55), 'leftCol'], [`${d.bText}${d.bLabel ? ` · ${d.bLabel}` : ''}`, accent, 'rightCol']].filter(x => x[0].trim());
    let lx = box.x;
    ctx.font = `500 ${isWide ? 20 : 24}px Inter, sans-serif`;
    for (const [txt, col, field] of items) {
      ctx.fillStyle = col; ctx.fillRect(lx, ly - 14, 30, 12);
      ctx.fillStyle = col === accent ? accent : muted;
      tf(`${field}.1`); ctx.fillText(txt, lx + 42, ly, box.w / 2 - 50); tfEnd();
      lx += Math.min(box.w / 2, ctx.measureText(txt).width + 90);
    }
    bigY = ly;
  } else if (slide.kind === 'units') {
    const n = d.missing ? 100 : d.grid;
    const areaH = box.h - (isWide ? 150 : 180);
    let cols = Math.max(5, Math.ceil(Math.sqrt(n * box.w / areaH)));
    const rows = Math.ceil(n / cols);
    const cell = Math.min(box.w / cols, areaH / rows);
    const sz = cell * 0.76;
    const ox = box.x + (box.w - cols * cell) / 2;
    for (let i = 0; i < n; i++) {
      const x = ox + (i % cols) * cell, y = box.y + Math.floor(i / cols) * cell;
      if (!d.missing && i < Math.min(d.ca, d.cb)) { ctx.fillStyle = withAlpha(T.ink, 0.82); ctx.fillRect(x, y, sz, sz); }
      else if (!d.missing && d.cb > d.ca && i < d.cb) { ctx.fillStyle = accent; ctx.fillRect(x, y, sz, sz); }
      else { ctx.strokeStyle = dim; ctx.lineWidth = 1.5; ctx.strokeRect(x + 0.75, y + 0.75, sz - 1.5, sz - 1.5); }
    }
    bigY = box.y + rows * cell + (isWide ? 100 : 130);
    ctx.textAlign = 'left';
    ctx.fillStyle = d.missing ? muted : accent;
    ctx.font = `${weight} ${isWide ? 110 : 150}px ${serif}`;
    const big = d.missing ? '—' : d.deltaText;
    ctx.fillText(big, box.x, bigY, box.w * 0.55);
    ctx.fillStyle = muted;
    ctx.font = `500 ${isWide ? 20 : 24}px Inter, sans-serif`;
    const leg = d.missing ? 'Renseignez la valeur avant (colonne 1) et après (colonne 2)'
      : `${d.aText}${d.aLabel ? ` ${d.aLabel}` : ''} → ${d.bText}${d.bLabel ? ` ${d.bLabel}` : ''}${d.per > 1 ? ` · 1 case = ${d.per}` : ''}`;
    tf('rightCol.1'); ctx.fillText(leg, box.x + 4, bigY + (isWide ? 36 : 46), box.w); tfEnd();
  }
  ctx.restore();

  // Titre et conclusion
  ctx.textAlign = 'left';
  const startY = isWide ? 300 : Math.max(bigY + 110, 1040);
  const ft = fitTitle(ctx, slide.title || '', tw, isWide ? 4 : 2, isWide ? 64 : Math.min(84, layout.titleSize), 30, fontCfg.titleFont, fontCfg.uppercase, weight);
  ctx.fillStyle = ink;
  ctx.font = `${weight} ${ft.size}px ${fontCfg.titleFont}`;
  tf('title');
  ft.lines.forEach((l, i) => ctx.fillText(l, tx, startY + i * ft.size * layout.lineHeight, tw));
  tfEnd();
  if (slide.caption) {
    ctx.fillStyle = muted;
    ctx.font = `400 ${isWide ? 22 : 24}px Inter, sans-serif`;
    tf('caption');
    const cy0 = startY + ft.lines.length * ft.size * layout.lineHeight + (isWide ? 18 : 8);
    wrapText(ctx, slide.caption, tw, isWide ? 4 : 2).forEach((l, i) => ctx.fillText(l, tx, cy0 + i * (isWide ? 32 : 34), tw));
    tfEnd();
  }
}

/* ---------- Fil continu : une ligne traverse tout le carrousel (panorama) ----------
 * Hauteurs fixées aux bords de chaque slide : la ligne d'une slide finit exactement où commence celle de la suivante. */
function threadBoundary(k, total, seed) {
  if (k <= 0) return 0.40;
  if (k >= total) return 0.76;
  let x = (seed + k * 2654435761) >>> 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  const wob = (((x >>> 0) % 1000) / 1000 - 0.5) * 0.14;
  return 0.40 + (k / total) * 0.36 + wob;
}
function drawThread(ctx, meta, T, W, H, index, total, isWide, boxes = []) {
  if (!meta?.thread || !(total > 1) || !(index >= 0)) return;
  const seed = 97;
  const y0 = threadBoundary(index, total, seed) * H;
  const y1 = threadBoundary(index + 1, total, seed) * H;
  const amp = (((index * 7919) % 11) / 11 - 0.5) * H * 0.10;
  const baseY = x => { const t = x / W; const st = t * t * (3 - 2 * t); return y0 + (y1 - y0) * st + Math.sin(Math.PI * t) * amp; };
  // Sur une photo, le fil passe derrière le sujet : il s'efface sur toute la colonne du sujet (tête et corps)
  const softs = boxes.filter(b => b.soft);
  const yAt = baseY;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, W, 0);
  const a0 = 0.35 + 0.55 * (index / Math.max(1, total - 1));
  const a1 = 0.35 + 0.55 * ((index + 1) / Math.max(1, total - 1));
  g.addColorStop(0, withAlpha(T.accent, Math.min(0.95, a0)));
  g.addColorStop(1, withAlpha(T.accent, Math.min(0.95, a1)));
  ctx.strokeStyle = g;
  ctx.lineWidth = isWide ? 3 : 4;
  ctx.lineCap = 'butt';
  // La ligne s'interrompt autour des textes (marge de 16 px) : elle passe derrière les mots sans les barrer
  const pad = 16;
  const hit = (x, y) => boxes.some(b => x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && (b.soft || y <= b.y1 + pad));
  const trace = () => {
    ctx.beginPath();
    let pen = false;
    for (let x = -2; x <= W + 2; x += 3) {
      const y = yAt(Math.max(0, Math.min(W, x)));
      if (hit(x, y)) { pen = false; continue; }
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    }
  };
  // Liseré sombre sous la ligne : lisible sur une photo claire, invisible sur un fond sombre
  const lwMain = ctx.lineWidth;
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = lwMain + 4;
  trace(); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = g;
  ctx.lineWidth = lwMain;
  trace(); ctx.stroke();
  // Repère de la slide : un point sur la ligne (plein sur la dernière)
  // Repère : jamais sur un texte, ni sur le sujet d'une photo (tête et corps : toute la colonne sous le point focal)
  const rMark = isWide ? 30 : 36;
  const onSubject = (x, y) => boxes.some(b => b.soft && x >= b.x0 - rMark && x <= b.x1 + rMark && y >= b.y0 - rMark);
  const nearGap = x => { for (let dx = -60; dx <= 60; dx += 10) { const xx = Math.max(0, Math.min(W, x + dx)); if (hit(xx, yAt(xx))) return true; } return false; };
  const blocked = (x, y) => onSubject(x, y) || nearGap(x) || boxes.some(b => x >= b.x0 - rMark && x <= b.x1 + rMark && y >= b.y0 - rMark && y <= b.y1 + rMark);
  const order = index === total - 1 ? [0.78, 0.86, 0.7, 0.62, 0.9] : [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.12, 0.88];
  const pick = order.find(f => !blocked(W * f, yAt(W * f)));
  if (pick === undefined) { ctx.restore(); return; }
  const mx = W * pick;
  const my = yAt(mx);
  ctx.fillStyle = softs.length ? T.accent : (T.bg || '#000');
  ctx.beginPath(); ctx.arc(mx, my, isWide ? 9 : 11, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = T.accent;
  ctx.beginPath(); ctx.arc(mx, my, isWide ? 9 : 11, 0, Math.PI * 2); ctx.stroke();
  if (index === total - 1) {
    ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(mx, my, isWide ? 5 : 6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(mx, my, isWide ? 22 : 28, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawDepthWord(ctx, word, W, H, isWide, fontCfg, weight, blockTop) {
  const w = word.trim().slice(0, 14);
  if (!w) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const font = fontCfg.titleFont;
  let size = isWide ? 300 : 330;
  try { ctx.letterSpacing = `${-Math.round(size * 0.015)}px`; } catch { /* navigateur ancien */ }
  ctx.font = `${weight} ${size}px ${font}`;
  const maxW = W * 0.9;
  while (ctx.measureText(w).width > maxW && size > 120) { size -= 10; ctx.font = `${weight} ${size}px ${font}`; try { ctx.letterSpacing = `${-Math.round(size * 0.015)}px`; } catch { /* */ } }
  // Au tiers supérieur, au-dessus du bloc de texte
  const base = Math.min(blockTop - 40, Math.round(H * (isWide ? 0.5 : 0.46)));
  ctx.fillStyle = 'rgba(244,236,218,0.96)';
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 24;
  ctx.fillText(w, W / 2, Math.max(size * 0.9 + 110, base));
  ctx.restore();
}
