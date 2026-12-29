/* Animations (F7, F8) côté navigateur : frames rendues par le vrai moteur, export vidéo (MediaRecorder) et GIF (gifenc, local). */

import { renderSlideToCanvas, THEMES } from './renderer.js';
import { buildFramePlan, buildHumorPlan, slideAtCount, outputSize, pickVideoMime } from './engine/animate.js';

const GIF_MAX_BYTES = 8 * 1024 * 1024;

function themeBg(meta = {}) {
  return meta.customPalette?.bg || THEMES[meta.themeId]?.bg || '#0b0b0a';
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Libère la mémoire d'un canvas temporaire (Chrome garde sinon son tampon jusqu'au ramasse-miettes). */
function release(...canvases) {
  for (const c of canvases.flat()) if (c) { c.width = 0; c.height = 0; }
}

/** Format vidéo réellement produit par ce navigateur : 'MP4', 'WebM' ou '' si aucun. */
export function videoFormatLabel() {
  if (typeof MediaRecorder === 'undefined') return '';
  const mime = pickVideoMime(t => MediaRecorder.isTypeSupported(t));
  if (!mime) return '';
  return mime.startsWith('video/mp4') ? 'MP4' : 'WebM';
}

function drawScaled(ctx, src, w, h, { alpha = 1, offsetY = 0, scale = 1, shakeX = 0 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2 + shakeX, h / 2 + offsetY);
  ctx.scale(scale, scale);
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/**
 * Produit les frames d'une slide animée. onFrame(canvas, i, n) est appelé pour chaque frame (le canvas est réutilisé).
 */
export async function renderSlideAnimation({ slide, index = 0, total = 1, meta = {}, preset = 'complet', durationSec = 4, fps = 15, forGif = false, onFrame }) {
  const plan = buildFramePlan({ preset, durationSec, fps });
  const { width, height } = outputSize(meta.format, forGif);
  const out = makeCanvas(width, height);
  const octx = out.getContext('2d');
  const base = makeCanvas(width, height);
  const scale = width / (meta.format === '16:9' ? 1600 : 1080);
  let lastKey = null;
  try {
    for (let i = 0; i < plan.frames.length; i++) {
      const f = plan.frames[i];
      const key = Math.round(f.countT * 40);
      if (key !== lastKey) {
        await renderSlideToCanvas(base, slideAtCount(slide, key / 40), index, total, { ...meta, scale });
        lastKey = key;
      }
      octx.fillStyle = themeBg(meta);
      octx.fillRect(0, 0, width, height);
      drawScaled(octx, base, width, height, { alpha: f.alpha, offsetY: f.offsetY * (width / 1080), scale: f.scale });
      await onFrame(out, i, plan.frames.length);
    }
  } finally {
    release(out, base);
  }
  return { fps: plan.fps, delayMs: plan.delayMs, frames: plan.frames.length, width, height };
}

/** GIF humoristique en trois temps : chaque temps est une slide typographique rendue par le moteur. */
export async function renderHumorAnimation({ beats = [], meta = {}, fps = 12, forGif = true, image = '', onFrame }) {
  const { width, height } = outputSize(meta.format, forGif);
  const scale = width / (meta.format === '16:9' ? 1600 : 1080);
  const plan = buildHumorPlan(beats.length, fps);
  const bases = [];
  let out = null;
  try {
    for (let b = 0; b < beats.length; b++) {
      const c = makeCanvas(width, height);
      bases.push(c);
      const slide = image && b === 0
        ? { kind: 'photo', title: beats[b], caption: '', image }
        : { kind: 'typo', title: beats[b], caption: '', narrativeRole: '', hideEyebrow: true };
      await renderSlideToCanvas(c, slide, b, 1, { ...meta, theme: '', tagline: '', scale });
    }
    out = makeCanvas(width, height);
    const octx = out.getContext('2d');
    for (let i = 0; i < plan.frames.length; i++) {
      const f = plan.frames[i];
      octx.fillStyle = themeBg(meta);
      octx.fillRect(0, 0, width, height);
      drawScaled(octx, bases[f.beat], width, height, { shakeX: f.shakeX * (width / 1080), scale: f.zoom });
      if (f.mix > 0 && bases[f.next]) drawScaled(octx, bases[f.next], width, height, { alpha: f.mix });
      await onFrame(out, i, plan.frames.length);
    }
  } finally {
    release(out, bases);
  }
  return { fps: plan.fps, delayMs: plan.delayMs, frames: plan.frames.length, width, height };
}

/** Encode en GIF en boucle. renderer : (onFrame) => Promise<{delayMs}>. */
export async function encodeGif(renderer, { delayMs = 80, onProgress = () => {} } = {}) {
  const { GIFEncoder, quantize, applyPalette } = await import('../vendor/gifenc.esm.js');
  const gif = GIFEncoder();
  const delay = delayMs;
  const info = await renderer(async (canvas, i, n) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const palette = quantize(data, 256, { format: 'rgb444' });
    const indexed = applyPalette(data, palette, 'rgb444');
    gif.writeFrame(indexed, width, height, { palette, delay, repeat: 0 });
    onProgress((i + 1) / n);
    if (i % 4 === 3) await new Promise(r => setTimeout(r, 0));
  });
  gif.finish();
  const blob = new Blob([gif.bytes()], { type: 'image/gif' });
  if (blob.size > GIF_MAX_BYTES) {
    const err = new Error(`GIF trop lourd (${(blob.size / 1048576).toFixed(1)} Mo) : réduisez la durée ou choisissez la vidéo.`);
    err.blob = blob;
    throw err;
  }
  return { blob, ...info };
}

/** Encode en vidéo (MP4 si le navigateur sait, sinon WebM). L'enregistrement dure le temps réel de l'animation. */
export async function encodeVideo(renderer, { delayMs = 66, onProgress = () => {} } = {}) {
  if (typeof MediaRecorder === 'undefined') throw new Error('Ce navigateur ne sait pas enregistrer de vidéo : utilisez le GIF.');
  const mime = pickVideoMime(t => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error('Aucun format vidéo disponible dans ce navigateur : utilisez le GIF.');
  let recorder = null;
  let stream = null;
  let recCanvas = null;
  let rctx = null;
  const chunks = [];
  const delay = delayMs;
  let t0 = 0;
  let info;
  try {
    info = await renderer(async (canvas, i, n) => {
      if (!recorder) {
        recCanvas = makeCanvas(canvas.width, canvas.height);
        rctx = recCanvas.getContext('2d');
        rctx.drawImage(canvas, 0, 0);
        stream = recCanvas.captureStream(30);
        recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
        recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        recorder.start(200);
        t0 = performance.now();
      }
      rctx.drawImage(canvas, 0, 0);
      onProgress((i + 1) / n);
      const wait = t0 + (i + 1) * delay - performance.now();
      await new Promise(r => setTimeout(r, Math.max(0, wait)));
    });
    if (!recorder) throw new Error('Aucune image produite pour la vidéo.');
    await new Promise(r => setTimeout(r, 400));
    await new Promise(resolve => { recorder.onstop = resolve; recorder.stop(); });
  } finally {
    stream?.getTracks().forEach(t => t.stop());
    release(recCanvas);
  }
  const type = mime.split(';')[0];
  return { blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm', ...info };
}
