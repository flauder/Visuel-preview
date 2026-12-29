/* Plaquette A4 recto-verso (F9) générée depuis le deck, dans la palette et la typographie du support. */

import { THEMES } from './renderer.js';
import { loadScript, slugify } from './exports.js';
import { ensureFontsLoaded, applyFontsToContext } from './fonts.js';

export const A4 = { w: 1240, h: 1754 };

function loadImage(src) {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

function wrap(ctx, text, maxW, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > maxW) last = last.replace(/\s*\S+$/, '');
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

function fitText(ctx, text, maxW, maxLines, start, min, fontFn) {
  for (let size = start; size >= min; size -= 2) {
    ctx.font = fontFn(size);
    const lines = wrap(ctx, text, maxW, maxLines + 1);
    if (lines.length <= maxLines && !lines.some(l => l.endsWith('…'))) return { size, lines };
  }
  ctx.font = fontFn(min);
  return { size: min, lines: wrap(ctx, text, maxW, maxLines) };
}

function cover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function clean(s) { return String(s || '').replace(/\s*\n\s*/g, ' ').trim(); }

/** Contenu de la plaquette à partir des slides : accroche, points clés, preuves, appel à l'action. */
export function planBrochure(slides = []) {
  const list = slides.filter(s => s && (s.title || s.caption));
  const first = list[0] || {};
  const last = list.length > 1 ? list[list.length - 1] : {};
  const middle = list.slice(1, list.length > 1 ? -1 : undefined);
  const hasFigures = s => /\d/.test(`${s.leftCol || ''}${s.rightCol || ''}`);
  const metrics = middle.find(s => s.kind === 'metrics' && hasFigures(s)) || middle.find(hasFigures);
  const rest = middle.filter(s => s !== metrics);
  const points = rest.slice(0, 3).map(s => ({ title: clean(s.title), text: clean(s.caption) }));
  const details = rest.slice(0, 6).map(s => ({ title: clean(s.title), text: clean(s.caption), image: s.image || '' }));
  const heroImage = (list.find(s => s.image) || {}).image || '';
  return {
    title: clean(first.title),
    subtitle: clean(first.caption),
    heroImage,
    points,
    details,
    metrics: metrics ? [metrics.leftCol, metrics.rightCol].filter(Boolean).map(v => { const [big, sub] = String(v).split('|').map(x => x.trim()); return { big, sub: sub || '' }; }) : [],
    metricsCaption: metrics ? clean(metrics.caption) : '',
    cta: clean(last.title),
    ctaSub: clean(last.caption)
  };
}

function paletteOf(meta) {
  const base = THEMES[meta.themeId] || THEMES.executif;
  return meta.customPalette && meta.customPalette.bg ? { ...base, ...meta.customPalette } : base;
}

export async function renderBrochurePage(canvas, slides, meta = {}, page = 0) {
  const T = paletteOf(meta);
  const plan = planBrochure(slides);
  const { w: W, h: H } = A4;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready;
  // Paire de polices choisie dans le Studio (titres et texte), comme sur les slides
  try { await ensureFontsLoaded(meta.fontPair); } catch { /* polices de repli */ }
  const fonts = applyFontsToContext(ctx, meta.fontPair);
  // Titres : police de titre de la paire choisie, quel que soit l'univers. « Instrument Serif » est le
  // marqueur remplacé par mapCanvasFont (famille et graisse de la paire) ; « Inter » donnerait le texte.
  const serif = '"Instrument Serif", Georgia, serif';
  const titleWeight = fonts?.displayWeight || 400;
  const M = 90;
  const line = T.line || T.soft;
  ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);

  const header = () => {
    ctx.fillStyle = T.isExec ? (T.secondary || T.muted) : T.ink;
    ctx.font = '600 20px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(meta.author || 'Studio Exécutif').toUpperCase(), M, 70);
    ctx.textAlign = 'right';
    ctx.fillText(page === 0 ? 'PLAQUETTE' : 'EN DÉTAIL', W - M, 70);
    ctx.textAlign = 'left';
    ctx.strokeStyle = line; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(M, 92); ctx.lineTo(W - M, 92); ctx.stroke();
  };
  header();

  if (page === 0) {
    const heroY = 120;
    const heroH = 640;
    const img = await loadImage(plan.heroImage);
    let y;
    if (img) {
      cover(ctx, img, M, heroY, W - M * 2, heroH);
      y = heroY + heroH + 90;
      ctx.fillStyle = T.ink;
      const ft = fitText(ctx, plan.title || 'Votre message clé', W - M * 2, 3, 76, 44, s => `${titleWeight} ${s}px ${serif}`);
      ft.lines.forEach((l, i) => ctx.fillText(l, M, y + i * ft.size * 1.1));
      y += ft.lines.length * ft.size * 1.1 + 20;
    } else {
      ctx.fillStyle = T.accent;
      ctx.fillRect(M, heroY + 120, 120, 6);
      ctx.fillStyle = T.ink;
      const ft = fitText(ctx, plan.title || 'Votre message clé', W - M * 2, 4, 128, 64, s => `${titleWeight} ${s}px ${serif}`);
      ft.lines.forEach((l, i) => ctx.fillText(l, M, heroY + 120 + 60 + ft.size + i * ft.size * 1.06));
      y = heroY + 120 + 60 + ft.size + ft.lines.length * ft.size * 1.06 + 30;
    }
    if (plan.subtitle) {
      ctx.fillStyle = T.muted;
      ctx.font = '400 32px Inter, sans-serif';
      wrap(ctx, plan.subtitle, W - M * 2, 2).forEach((l, i) => ctx.fillText(l, M, y + i * 44));
      y += 100;
    }
    const cols = Math.max(1, plan.points.length);
    const gap = 30;
    const cw = (W - M * 2 - gap * (cols - 1)) / cols;
    const top = Math.max(y + 20, H - 470);
    plan.points.forEach((p, i) => {
      const x = M + i * (cw + gap);
      ctx.strokeStyle = line; ctx.lineWidth = 1.5; ctx.strokeRect(x, top, cw, 300);
      ctx.fillStyle = T.accent; ctx.font = '700 26px Inter, sans-serif';
      ctx.fillText(String(i + 1).padStart(2, '0'), x + 28, top + 50);
      ctx.fillStyle = T.ink;
      const pt = fitText(ctx, p.title, cw - 56, 3, 30, 22, s => `700 ${s}px Inter, sans-serif`);
      pt.lines.forEach((l, k) => ctx.fillText(l, x + 28, top + 100 + k * pt.size * 1.2));
      ctx.fillStyle = T.muted; ctx.font = '400 21px Inter, sans-serif';
      wrap(ctx, p.text, cw - 56, 3).forEach((l, k) => ctx.fillText(l, x + 28, top + 110 + pt.lines.length * pt.size * 1.2 + k * 29));
    });
    ctx.fillStyle = T.muted; ctx.font = '500 20px Inter, sans-serif';
    ctx.fillText([meta.author, meta.tagline].filter(Boolean).join(' · '), M, H - 70);
    ctx.textAlign = 'right'; ctx.fillStyle = T.accent;
    ctx.fillText('Suite au verso →', W - M, H - 70);
    ctx.textAlign = 'left';
    return canvas;
  }

  // Verso : détails en 2 colonnes, preuves chiffrées, appel à l'action
  let y = 140;
  const colW = (W - M * 2 - 40) / 2;
  const blocks = plan.details.slice(0, 6);
  const rows = Math.max(1, Math.ceil(blocks.length / 2));
  const reserved = (plan.metrics.length ? 340 : 0) + 340;
  const rowH = Math.min(440, Math.floor((H - y - reserved) / rows));
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const x = M + (i % 2) * (colW + 40);
    const by = y + Math.floor(i / 2) * rowH;
    const img = await loadImage(b.image);
    const imgH = img ? Math.min(190, rowH - 170) : 0;
    let ty = by;
    if (img && imgH > 80) { cover(ctx, img, x, by, colW, imgH); ty = by + imgH + 36; }
    else { ctx.fillStyle = T.accent; ctx.fillRect(x, by, 60, 4); ty = by + 54; }
    ctx.fillStyle = T.ink;
    const bt = fitText(ctx, b.title, colW, 2, 36, 24, s => `${titleWeight} ${s}px ${serif}`);
    bt.lines.forEach((l, k) => ctx.fillText(l, x, ty + k * bt.size * 1.15));
    ctx.fillStyle = T.muted; ctx.font = '400 23px Inter, sans-serif';
    const room = Math.max(1, Math.floor((by + rowH - 30 - (ty + bt.lines.length * bt.size * 1.15 + 14)) / 32));
    wrap(ctx, b.text, colW, Math.min(5, room)).forEach((l, k) => ctx.fillText(l, x, ty + bt.lines.length * bt.size * 1.15 + 14 + k * 32));
  }
  y += rows * rowH + 10;

  if (plan.metrics.length) {
    ctx.strokeStyle = line; ctx.lineWidth = 1.5;
    const mh = 230;
    ctx.strokeRect(M, y, W - M * 2, mh);
    const mw = (W - M * 2) / plan.metrics.length;
    plan.metrics.forEach((m, i) => {
      const cx = M + mw * i + mw / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = i === plan.metrics.length - 1 ? T.accent : T.ink;
      ctx.font = `${titleWeight} 84px ${serif}`;
      ctx.fillText(m.big, cx, y + 115, mw - 40);
      ctx.fillStyle = T.muted; ctx.font = '500 22px Inter, sans-serif';
      ctx.fillText(m.sub, cx, y + 160, mw - 40);
    });
    ctx.textAlign = 'left';
    if (plan.metricsCaption) {
      ctx.fillStyle = T.ink; ctx.font = `italic 400 24px ${serif}`;
      ctx.fillText(plan.metricsCaption, M, y + mh + 44, W - M * 2);
    }
    y += mh + 80;
  }

  const ctaH = 260;
  const ctaY = H - ctaH - 60;
  ctx.fillStyle = T.isExec ? T.surface || T.bg : T.darkBar || T.ink;
  ctx.fillRect(M, ctaY, W - M * 2, ctaH);
  if (T.isExec) { ctx.strokeStyle = T.accent; ctx.lineWidth = 1.5; ctx.strokeRect(M, ctaY, W - M * 2, ctaH); }
  ctx.fillStyle = T.isExec ? T.ink : (T.darkText || '#FFFFFF');
  const ct = fitText(ctx, plan.cta || 'Parlons de votre projet.', W - M * 2 - 120, 2, 52, 32, s => `${titleWeight} ${s}px ${serif}`);
  ct.lines.forEach((l, k) => ctx.fillText(l, M + 60, ctaY + 90 + k * ct.size * 1.1));
  if (plan.ctaSub) {
    ctx.font = '400 24px Inter, sans-serif';
    ctx.fillStyle = T.isExec ? T.muted : (T.darkText || '#FFFFFF');
    wrap(ctx, plan.ctaSub, W - M * 2 - 120, 2).forEach((l, k) => ctx.fillText(l, M + 60, ctaY + 110 + ct.lines.length * ct.size * 1.1 + k * 32));
  }
  ctx.fillStyle = T.muted; ctx.font = '500 20px Inter, sans-serif';
  ctx.fillText([meta.author, meta.tagline].filter(Boolean).join(' · '), M, H - 24);
  return canvas;
}

export async function exportBrochurePdf(slides, meta = {}) {
  await loadScript('vendor/jspdf.umd.min.js', () => !!window.jspdf?.jsPDF);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const cv = document.createElement('canvas');
  try {
    for (let p = 0; p < 2; p++) {
      if (p > 0) pdf.addPage('a4', 'portrait');
      await renderBrochurePage(cv, slides, meta, p);
      pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
    }
    pdf.save(`${slugify(meta.theme || slides[0]?.title)}-plaquette.pdf`);
  } finally {
    cv.width = 0; cv.height = 0;
  }
}
