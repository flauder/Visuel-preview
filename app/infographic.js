/* Schémas haut de gamme via AntV Infographic (MIT, vendor/antv-infographic.esm.js).
 *
 * Principe : on construit la syntaxe déclarative AntV à partir des données de la slide
 * (piliers, étapes de cycle, frise), on rend le SVG dans une scène hors écran, on
 * l'exporte avec les polices du dépôt embarquées en base64, puis on renvoie une
 * HTMLImageElement (data URL, donc canvas non « tainted ») que renderer.js dessine
 * dans la zone du schéma. En cas d'échec (bibliothèque absente, syntaxe refusée,
 * délai dépassé), la fonction renvoie null et le renderer garde son dessin canvas.
 *
 * Ce module est importable sous Node (tests) : aucune API du DOM n'est touchée à l'import.
 */

import { pickIcons, iconSvgMarkup } from './engine/icons.js';
import { resolveFonts, getFontPair, normalizeFontSettings, fontFilesFor } from './engine/fontpairs.js';

// Les piliers restent en canvas natif (grammaire éditoriale + icônes Lucide, plus sobre que
// les cartes AntV) ; AntV sert les schémas difficiles à dessiner à la main.
export const ANTV_KINDS = new Set(['cycle', 'timeline']);

export const DEFAULT_ITEMS = {
  pillars: [
    'Clarté | Un message par page',
    'Preuve | Un chiffre ou un exemple',
    'Contraste | Avant / Après immédiat',
    'Action | Une question ouverte'
  ],
  cycle: ['Planifier', 'Agir', 'Vérifier', 'Corriger'],
  timeline: [
    'Étape 1 | Clarifier l’objectif',
    'Étape 2 | Structurer les preuves',
    'Étape 3 | Déployer simplement',
    'Étape 4 | Mesurer l’impact'
  ]
};

const MAX_ITEMS = 6;
const LABEL_MAX = 48;
const DESC_MAX = 120;

/* ---------- Textes ---------- */

// Une valeur de la syntaxe tient sur une ligne : on retire retours à la ligne, caractères
// de contrôle et séparateurs de début (« : » ou « = » seraient lus comme séparateur clé/valeur).
export function sanitizeText(raw, max = 120) {
  let s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[:=\-#/\s]+/, '')
    .trim();
  if (s.length > max) {
    const cut = s.slice(0, max - 1);
    const sp = cut.lastIndexOf(' ');
    s = (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–-]+$/, '') + '…';
  }
  return s;
}

export function parseItems(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(raw => {
      const parts = String(raw ?? '').split('|');
      const label = sanitizeText(parts[0], LABEL_MAX);
      const desc = sanitizeText(parts.slice(1).join(' '), DESC_MAX);
      return { label, desc };
    })
    .filter(it => it.label)
    .slice(0, MAX_ITEMS);
}

export function getDiagramItems(slide) {
  if (!slide) return [];
  if (slide.kind === 'cycle') {
    const steps = slide.cycleSteps || slide.analysis?.cycleSteps || slide.pillars;
    // Même règle que le dessin canvas : moins de 3 étapes → cycle par défaut.
    const items = parseItems(Array.isArray(steps) && steps.length >= 3 ? steps : DEFAULT_ITEMS.cycle);
    return items.length >= 3 ? items : [];
  }
  // Liste vide → exemple par défaut (comme le canvas) ; un seul élément → pas de schéma AntV
  // (le canvas garde la main plutôt que d'inventer des piliers).
  const src = slide.pillars?.length ? slide.pillars : slide.analysis?.enumItems;
  const items = parseItems(src && src.length ? src : DEFAULT_ITEMS[slide.kind] || []);
  return items.length >= 2 ? items : [];
}

/* ---------- Pictogrammes : Lucide, choisis selon le sens (app/engine/icons.js) ---------- */

function luminance(hexColor) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hexColor || ''));
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

// Les pastilles d'icônes AntV sont remplies de la couleur d'accent : trait sombre sur accent clair.
export function iconColorOn(accent) {
  return luminance(accent) > 0.35 ? '#14130f' : '#ffffff';
}

/* ---------- Choix du modèle AntV ---------- */

// Noms vérifiés dans le registre de @antv/infographic 0.2.20 (getTemplates()).
// structure : remplace la structure du modèle (même type, options de colonnes).
export function chooseTemplate(kind, count, wide, opts = {}) {
  const n = Math.max(2, Math.min(MAX_ITEMS, count | 0));
  if (kind === 'cycle') {
    // Anneau fin et large : l'anneau occupe la scène (et non les libellés), ce qui laisse au
    // centre la place d'un libellé court. Distance des libellés calculée pour ne jamais
    // chevaucher les pastilles : rayon + pastille + demi-largeur du libellé + marge.
    const ring = { outerRadius: 175, innerRadius: 166, iconBgRadius: 30, iconRadius: 27, iconSize: 25 };
    // Largeur des libellés ajustée au plus long quand il n'y a pas de description : des libellés
    // courts (« Agir ») ne réservent plus 200 unités de part et d'autre, l'anneau grandit d'autant.
    const items = Array.isArray(opts.items) ? opts.items : [];
    const charW = opts.serif ? 11.5 : 16;
    const longest = items.reduce((m, it) => Math.max(m, String(it.label || '').length), 0);
    const itemWidth = items.length && items.every(it => !it.desc)
      ? Math.max(110, Math.min(200, Math.ceil(longest * charW) + 14))
      : 200;
    return {
      template: 'sequence-circular-underline-text',
      dataKey: 'sequences',
      structure: { type: 'sequence-circular', ...ring, gapAngle: 4, itemDistance: ring.outerRadius + ring.iconBgRadius + itemWidth / 2 + 14 },
      itemType: 'underline-text',
      itemWidth,
      ring,
      fontSizes: { label: 26, desc: 16 }
    };
  }
  if (kind === 'timeline') {
    // Frise verticale sobre dans les deux formats (les variantes 3D / zigzag sont trop voyantes).
    // Les pictogrammes sont posés sur le fond : trait en couleur d'accent.
    // Éléments élargis (440 au lieu de la largeur par défaut) : descriptions sur une ligne et frise
    // qui occupe la zone au lieu d'une colonne étroite au centre.
    return {
      template: 'sequence-timeline-simple', dataKey: 'sequences', iconOn: 'background',
      structure: { type: 'sequence-timeline', gap: 26, showStepLabels: false },
      itemType: 'simple', itemWidth: 440, itemProps: { positionV: 'middle' },
      fontSizes: { label: 24, desc: 17 }
    };
  }
  // Piliers (non branché par défaut, voir ANTV_KINDS) : grille 2 colonnes.
  const columns = wide || n === 4 ? 2 : Math.min(3, n);
  return { template: 'list-grid-badge-card', dataKey: 'lists', structure: { type: 'list-grid', columns, gap: 28 }, itemType: 'badge-card', itemWidth: wide ? 300 : 330 };
}

/* ---------- Thème ---------- */

const HEX = /^#[0-9a-fA-F]{6}$/;
function hex(v, fallback) { return HEX.test(String(v || '')) ? String(v) : fallback; }

export function buildThemeSpec(T = {}, fontSettings = null) {
  const exec = !!T.isExec;
  // Paire de polices choisie (titres en Instrument Serif / texte en Inter par défaut)
  const F = resolveFonts(fontSettings);
  const bg = hex(T.bg, exec ? '#0b0b0a' : '#FFFFFF');
  const accent = hex(T.accent, exec ? '#b9a27a' : '#155EEF');
  return {
    colorBg: bg,
    colorPrimary: accent,
    palette: [accent],
    textFont: F.text,
    labelFont: exec ? F.display : F.text,
    labelWeight: exec ? String(F.displayWeight) : '700',
    labelSerif: exec && F.displaySerif,
    inkColor: hex(T.ink, exec ? '#ece8e1' : '#0A1130'),
    descColor: hex(T.muted, exec ? '#b9b5ae' : '#5B647A')
  };
}

/* ---------- Syntaxe ---------- */

export function buildInfographicSyntax(slide, T, opts = {}) {
  if (!slide || !['pillars', 'cycle', 'timeline'].includes(slide.kind)) return null;
  const items = getDiagramItems(slide);
  if (items.length < 2) return null;
  const theme = buildThemeSpec(T, opts.fonts || null);
  const choice = chooseTemplate(slide.kind, items.length, !!opts.wide, { items, serif: theme.labelSerif });
  const icons = pickIcons(items);
  const iconColor = choice.iconOn === 'background' ? theme.colorPrimary : iconColorOn(theme.colorPrimary);
  const lines = [`infographic ${choice.template}`];
  if (choice.structure || choice.itemWidth) {
    lines.push('design');
    if (choice.structure) {
      lines.push('  structure');
      for (const [k, v] of Object.entries(choice.structure)) lines.push(`    ${k} ${v}`);
    }
    if (choice.itemWidth && choice.itemType) {
      lines.push('  items');
      lines.push(`    - ${choice.itemType}`);
      lines.push(`      width ${choice.itemWidth}`);
      for (const [k, v] of Object.entries(choice.itemProps || {})) lines.push(`      ${k} ${v}`);
    }
  }
  lines.push('data', `  ${choice.dataKey}`);
  items.forEach((it, i) => {
    lines.push(`    - label ${it.label}`);
    if (it.desc) lines.push(`      desc ${it.desc}`);
    // Icône toujours fournie en ligne : sinon AntV interroge un service d'icônes distant.
    lines.push(`      icon ${iconSvgMarkup(icons[i], iconColor, 1.6)}`);
  });
  lines.push(
    'theme',
    `  colorBg ${theme.colorBg}`,
    `  colorPrimary ${theme.colorPrimary}`,
    `  palette ${theme.palette.join(' ')}`,
    '  base',
    '    text',
    `      font-family ${theme.textFont}`,
    '  item',
    '    label',
    `      font-family ${theme.labelFont}`,
    `      font-weight ${theme.labelWeight}`
  );
  if (choice.fontSizes?.label) lines.push(`      font-size ${choice.fontSizes.label}`);
  lines.push('    desc', `      fill ${theme.descColor}`);
  if (choice.fontSizes?.desc) lines.push(`      font-size ${choice.fontSizes.desc}`);
  const centerLabel = slide.kind === 'cycle' ? cycleCenterLabel(slide) : '';
  return { syntax: lines.join('\n') + '\n', template: choice.template, items, icons, theme, ring: choice.ring || null, centerLabel };
}

/* ---------- Libellé central du cycle ---------- */

// Libellé court tiré du texte de la slide (jamais inventé) : champ explicite centerLabel, sinon
// complément final du titre introduit par « en » / « par » (« Il fonctionne en boucle » → « En boucle »).
// Rien si le texte ne s'y prête pas.
export function cycleCenterLabel(slide) {
  const clean = v => sanitizeText(v, 40).replace(/[.!?…:;,]+$/, '').trim();
  const explicit = clean(slide?.centerLabel);
  if (explicit) return explicit.length <= 22 ? explicit : '';
  const title = String(slide?.title || '').replace(/\s+/g, ' ').trim();
  const m = /(?:^|\s)((?:en|par)\s+[\p{L}’'-]+(?:\s+[\p{L}’'-]+)?)\s*[.!?…]*$/iu.exec(title);
  if (!m) return '';
  const label = clean(m[1]);
  if (!label || label.length > 18 || label.length === title.replace(/[.!?…]+$/, '').length) return '';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/* ---------- Cadrage : rapport de la zone, échelle maximale ---------- */

// Agrandit la viewBox (sans jamais rogner) pour épouser le rapport de la zone et plafonner
// l'agrandissement : le texte AntV (14 px) ne dépasse pas ~14 × maxScale px sur la slide.
export function fitViewBox(vb, boxW, boxH, maxScale = 2.2) {
  let { x, y, w, h } = vb;
  if (!(w > 0 && h > 0 && boxW > 0 && boxH > 0)) return vb;
  const minW = boxW / maxScale, minH = boxH / maxScale;
  if (w < minW) { x -= (minW - w) / 2; w = minW; }
  if (h < minH) { y -= (minH - h) / 2; h = minH; }
  const target = boxW / boxH;
  if (w / h > target) { const nh = w / target; y -= (nh - h) / 2; h = nh; }
  else { const nw = h * target; x -= (nw - w) / 2; w = nw; }
  return { x, y, w, h };
}

/* ---------- Rendu navigateur ---------- */

const hasDom = () => typeof document !== 'undefined' && typeof window !== 'undefined' && typeof Image !== 'undefined';
const VENDOR_URL = new URL('../vendor/antv-infographic.esm.js', import.meta.url).href;
// Fichiers latins de la paire choisie (titres à la graisse retenue + texte 400/500/700)
function svgFontFiles(fontSettings) {
  const s = normalizeFontSettings(fontSettings);
  const pair = getFontPair(s.id);
  const dw = pair.display.levels[s.weight] || pair.display.levels.normal;
  const files = [...fontFilesFor(pair.display, [dw], ['latin']), ...fontFilesFor(pair.text, [400, 500, 700], ['latin'])];
  const seen = new Set();
  return files.filter(f => (seen.has(f.file) ? false : (seen.add(f.file), true))).map(f => [f.family, f.weight, f.file]);
}
const RENDER_TIMEOUT_MS = 6000;
// Chaque entrée garde une image SVG décodée à densité 2 (plusieurs Mo une fois rastérisée) : 16 suffisent
// pour un deck complet en 4:5 et 16:9 sans faire gonfler la mémoire.
const CACHE_MAX = 16;
const cache = new Map();
let libPromise = null;
let libFailed = false;
const fontCssPromises = new Map();
let queue = Promise.resolve();

function loadLib() {
  if (libFailed) return Promise.resolve(null);
  if (!libPromise) {
    libPromise = import(VENDOR_URL).catch(err => {
      libFailed = true;
      console.warn('[infographic] bibliothèque AntV indisponible, dessin canvas conservé.', err?.message || err);
      return null;
    });
  }
  return libPromise;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

// @font-face embarquées en base64 : une SVG affichée comme image ne charge aucune ressource externe.
function loadFontCss(fontSettings) {
  const files = svgFontFiles(fontSettings);
  const key = files.map(f => f[2]).join('|');
  if (!fontCssPromises.has(key)) {
    fontCssPromises.set(key, Promise.all(files.map(async ([family, weight, file]) => {
      try {
        const res = await fetch(new URL(`../fonts/${file}`, import.meta.url).href);
        if (!res.ok) return '';
        const url = await blobToDataUrl(await res.blob());
        return `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};src:url(${url}) format('woff2')}`;
      } catch { return ''; }
    })).then(parts => parts.join('')));
  }
  return fontCssPromises.get(key);
}

function getStage() {
  let stage = document.querySelector('.antv-stage');
  if (!stage) {
    stage = document.createElement('div');
    stage.className = 'antv-stage';
    stage.setAttribute('aria-hidden', 'true');
    document.body.appendChild(stage);
  }
  return stage;
}

function keyOf(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(36)}_${str.length}`;
}

function withTimeout(promise, ms) {
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(null), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

let measureCtx = null;
function measureText(text, font) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  return measureCtx.measureText(String(text || '')).width;
}

// Points d'un chemin SVG « M x y L x y A r r rot large sweep x y … » situés sur l'arc de plus grand rayon.
function arcPoints(d) {
  const nums = String(d || '').match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  const pts = [];
  let i = 0, cur = null, maxR = 0;
  while (i < nums.length) {
    const c = nums[i++];
    if (c === 'M' || c === 'L') { cur = [+nums[i], +nums[i + 1]]; i += 2; }
    else if (c === 'A') {
      const r = +nums[i];
      const end = [+nums[i + 5], +nums[i + 6]];
      i += 7;
      if (r >= maxR) {
        if (r > maxR) { pts.length = 0; maxR = r; }
        if (cur) pts.push(cur);
        pts.push(end);
      }
      cur = end;
    } else if (c === 'Z' || c === 'z') { /* fin */ }
    else i++;
  }
  return { pts, r: maxR };
}

function circumcenter(p) {
  for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) for (let c = b + 1; c < p.length; c++) {
    const [ax, ay] = p[a], [bx, by] = p[b], [cx, cy] = p[c];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-3) continue;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    return [(a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d];
  }
  return null;
}

// Retouches de l'SVG exporté, indépendantes du texte : soulignement à la largeur réelle du libellé
// et aligné comme lui, libellés en couleur d'encre (accent réservé aux traits), liseré blanc des
// pastilles remplacé par le fond, libellé central dans l'anneau du cycle.
async function polishSvg(svg, built) {
  const theme = built.theme;
  try { await document.fonts?.load?.(`${theme.labelWeight} 24px "${theme.labelFont}"`); } catch { /* repli */ }
  const accentRgb = (() => { const n = parseInt(theme.colorPrimary.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; })();
  svg.querySelectorAll('foreignObject').forEach(fo => {
    const span = fo.querySelector('span');
    const holder = fo.parentNode;
    const rect = holder && holder.nextElementSibling;
    if (!span) return;
    // Libellés en accent → encre ; descriptions (couleur douce) inchangées.
    if (span.style.color.replace(/\s+/g, '') === accentRgb.replace(/\s+/g, '')) span.style.color = theme.inkColor;
    if (!rect || rect.tagName.toLowerCase() !== 'rect') return;
    const foX = parseFloat(fo.getAttribute('x')) || 0;
    const foY = parseFloat(fo.getAttribute('y')) || 0;
    const foW = parseFloat(fo.getAttribute('width')) || 0;
    const foH = parseFloat(fo.getAttribute('height')) || 0;
    const size = parseFloat(span.style.fontSize) || 24;
    const font = `${span.style.fontWeight || 400} ${size}px ${span.style.fontFamily || 'Inter'}`;
    const textW = Math.max(size, Math.min(foW, measureText(span.textContent, font)));
    const right = /right/.test(span.style.textAlign || '');
    const center = /center/.test(span.style.textAlign || '');
    rect.setAttribute('x', String(right ? foX + foW - textW : center ? foX + (foW - textW) / 2 : foX));
    rect.setAttribute('width', String(textW));
    rect.setAttribute('y', String(foY + foH + 2));
    rect.setAttribute('height', '1.5');
  });
  svg.querySelectorAll('ellipse').forEach(el => {
    if (/^#fff(fff)?$/i.test(el.getAttribute('fill') || '')) el.setAttribute('fill', theme.colorBg);
  });
  if (built.centerLabel && built.ring) {
    const ringPath = Array.from(svg.querySelectorAll('path')).find(p => / A /.test(p.getAttribute('d') || ''));
    if (ringPath) {
      const group = ringPath.parentNode;
      const all = [];
      group.querySelectorAll('path').forEach(p => { const { pts, r } = arcPoints(p.getAttribute('d')); if (r >= built.ring.outerRadius - 0.5) all.push(...pts); });
      const c = circumcenter(all);
      if (c) {
        const maxW = built.ring.innerRadius * 1.45;
        let size = 34;
        const fam = theme.labelFont;
        while (size > 16 && measureText(built.centerLabel, `${theme.labelWeight} ${size}px "${fam}"`) > maxW) size -= 2;
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', String(c[0]));
        t.setAttribute('y', String(c[1]));
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('dominant-baseline', 'central');
        t.setAttribute('font-family', fam);
        t.setAttribute('font-weight', theme.labelWeight);
        t.setAttribute('font-size', String(size));
        t.setAttribute('fill', theme.inkColor);
        t.textContent = built.centerLabel;
        group.appendChild(t);
      }
    }
  }
}

async function renderOnce(lib, built, boxW, boxH, density) {
  const parsed = lib.parseSyntax(built.syntax);
  if (parsed.errors?.length) throw new Error('syntaxe AntV refusée : ' + parsed.errors.map(e => e.message).join(' ; '));
  if (!lib.getTemplate(built.template)) throw new Error('modèle AntV inconnu : ' + built.template);
  const stage = getStage();
  const host = document.createElement('div');
  host.className = 'antv-stage-host';
  stage.appendChild(host);
  const ig = new lib.Infographic({ container: host, width: 1200, height: 900, padding: 16, editable: false });
  try {
    const loaded = new Promise((resolve, reject) => {
      ig.on('loaded', resolve);
      ig.on('error', err => reject(err instanceof Error ? err : new Error('rendu AntV en erreur')));
    });
    ig.render(built.syntax);
    await withTimeoutStrict(loaded, RENDER_TIMEOUT_MS);
    const live = host.querySelector('svg');
    if (!live) throw new Error('aucun SVG produit');
    // Position réelle de chaque texte (édition directe sur la slide) : mesurée sur la SVG rendue
    const texts = collectTexts(live);
    const svg = await lib.exportToSVG(live, { removeBackground: true, embedResources: false });
    let vb = String(svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || vb.some(v => !Number.isFinite(v)) || vb[2] <= 0 || vb[3] <= 0) throw new Error('viewBox invalide');
    // Cadrage sur l'emprise réelle du dessin (la viewBox AntV réserve une zone de titre vide) :
    // le schéma est centré pour de bon et grandit d'autant dans la zone.
    try {
      const bb = live.getBBox();
      if (bb && bb.width > 40 && bb.height > 40) vb = [bb.x, bb.y, bb.width, bb.height];
    } catch { /* viewBox AntV conservée */ }
    await polishSvg(svg, built);
    // Couleurs finales (libellés passés de l'accent à l'encre par polishSvg)
    const spans = Array.from(svg.querySelectorAll('foreignObject')).map(fo => fo.querySelector('span'));
    texts.forEach(t => { const sp = spans[t.order]; if (sp?.style?.color) t.color = sp.style.color; });
    // Marge de 8 unités : le soulignement abaissé et les jambages ne touchent jamais le bord.
    const fit = fitViewBox({ x: vb[0] - 8, y: vb[1] - 8, w: vb[2] + 16, h: vb[3] + 16 }, boxW, boxH);
    svg.setAttribute('viewBox', `${fit.x} ${fit.y} ${fit.w} ${fit.h}`);
    svg.setAttribute('width', String(Math.round(boxW * density)));
    svg.setAttribute('height', String(Math.round(boxH * density)));
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.removeAttribute('style');
    const css = await loadFontCss(built.fonts);
    if (css) {
      const fontFaces = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      fontFaces.textContent = css;
      svg.insertBefore(fontFaces, svg.firstChild);
    }
    const xml = new XMLSerializer().serializeToString(svg);
    // data URL (et non blob:) : Chrome « contamine » le canvas avec une SVG blob: contenant
    // des foreignObject, ce qui bloquerait les exports PNG/PDF/GIF/MP4.
    const img = new Image();
    img.decoding = 'async';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    await img.decode();
    img.dataset.antvTemplate = built.template;
    img.__texts = texts;
    img.__fit = fit;
    return img;
  } finally {
    try { ig.destroy(); } catch { /* rien */ }
    host.remove();
  }
}

/* Textes de la SVG rendue (libellés et descriptions des éléments) : boîte, lignes, police et couleur,
 * en unités de la viewBox. Sert à poser la zone de saisie de l'édition directe exactement sur le texte. */
function collectTexts(live) {
  const out = [];
  let rootCtm;
  try { rootCtm = live.getScreenCTM(); } catch { return out; }
  if (!rootCtm || !rootCtm.a) return out;
  const inv = rootCtm.inverse();
  const pt = (x, y) => new DOMPoint(x, y).matrixTransform(inv);
  Array.from(live.querySelectorAll('foreignObject')).forEach((fo, order) => {
    const span = fo.querySelector('span');
    const text = span ? span.textContent.trim() : '';
    if (!span || !text) return;
    const cs = getComputedStyle(span);
    const range = document.createRange();
    range.selectNodeContents(span);
    const rects = Array.from(range.getClientRects()).filter(r => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) return;
    const rows = [];
    for (const r of rects) {
      const row = rows.find(l => Math.abs(l.top - r.top) < 2);
      if (row) { row.left = Math.min(row.left, r.left); row.right = Math.max(row.right, r.right); row.bottom = Math.max(row.bottom, r.bottom); }
      else rows.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
    rows.sort((a, b) => a.top - b.top);
    const lines = rows.map(l => {
      const a = pt(l.left, l.top), b = pt(l.right, l.bottom);
      return { top: a.y, bottom: b.y, left: a.x, right: b.x };
    });
    const fr = fo.getBoundingClientRect();
    const a = pt(fr.left, fr.top), b = pt(fr.right, fr.bottom);
    const foCtm = fo.getScreenCTM();
    const k = foCtm && foCtm.a ? foCtm.a / rootCtm.a : 1;
    const size = (parseFloat(cs.fontSize) || 16) * k;
    out.push({
      order, text, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, lines,
      size, family: cs.fontFamily, weight: cs.fontWeight, fontStyle: cs.fontStyle,
      color: span.style.color || cs.color, align: cs.textAlign,
      lineHeight: (parseFloat(cs.lineHeight) || size * 1.2 / k) * k
    });
  });
  return out;
}

function withTimeoutStrict(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('délai AntV dépassé')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

// Demandeurs d'un rendu en attente : si tous sont devenus obsolètes (slide changée, deck changé,
// frappe suivante) avant que la file n'arrive à ce rendu, il est abandonné sans coût.
const waiters = new Map();

/**
 * Renvoie une HTMLImageElement prête à dessiner dans une zone boxW × boxH (unités de la slide),
 * ou null (pas de DOM, type non concerné, bibliothèque indisponible, rendu en échec ou abandonné).
 * isStale (facultatif) : () => true quand le demandeur n'a plus besoin du résultat.
 */
export function getDiagramImage(slide, T, { boxW, boxH, wide = false, density = 2, isStale = null, fonts = null } = {}) {
  if (!hasDom() || !slide || !ANTV_KINDS.has(slide.kind) || !(boxW > 0 && boxH > 0)) return Promise.resolve(null);
  const built = buildInfographicSyntax(slide, T, { wide, fonts });
  if (!built) return Promise.resolve(null);
  built.fonts = fonts;
  const key = keyOf(`${built.syntax}|${built.centerLabel}|${Math.round(boxW)}x${Math.round(boxH)}@${density}`);
  const checks = waiters.get(key);
  if (checks) checks.push(isStale);
  if (cache.has(key)) {
    const val = cache.get(key);
    cache.delete(key);
    cache.set(key, val);
    return val;
  }
  waiters.set(key, [isStale]);
  const run = async () => {
    const list = waiters.get(key) || [];
    if (list.length && list.every(fn => typeof fn === 'function' && fn())) return null;
    const lib = await loadLib();
    if (!lib) return null;
    try {
      return await renderOnce(lib, built, boxW, boxH, density);
    } catch (err) {
      console.warn('[infographic] repli sur le dessin canvas :', err?.message || err);
      return null;
    }
  };
  // Délai compté à partir du début du rendu (pas de l'attente dans la file) ; la file avance sur
  // cette version bornée : un rendu bloqué (décodage, export) ne peut plus geler les suivants.
  const guarded = queue.then(() => withTimeout(run(), RENDER_TIMEOUT_MS * 2)).then(img => {
    waiters.delete(key);
    // Échec, délai ou abandon : rien n'est mémorisé, la prochaine demande retentera.
    if (!img && cache.get(key) === guarded) cache.delete(key);
    return img;
  });
  queue = guarded.catch(() => null);
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, guarded);
  return guarded;
}

export function clearDiagramCache() { cache.clear(); }
