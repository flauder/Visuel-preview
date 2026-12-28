/* Animation (F7, F8) — calculs purs : plan de frames, comptage des chiffres, séquence humoristique en trois temps. */

export const ANIMATION_PRESETS = [
  { id: 'complet', label: 'Apparition + comptage + zoom' },
  { id: 'comptage', label: 'Comptage des chiffres' },
  { id: 'apparition', label: 'Apparition douce' },
  { id: 'zoom', label: 'Zoom lent' }
];

const STATIC_LABEL_KINDS = new Set(['cycle', 'timeline']);

export const easeOutCubic = t => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
export const easeInOut = t => { const x = Math.min(1, Math.max(0, t)); return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2; };

const NUM_RE = /\d+(?:[.,]\d+)?/g;

function formatLike(original, value) {
  const sep = original.includes(',') ? ',' : '.';
  const decimals = (original.split(/[.,]/)[1] || '').length;
  const s = decimals ? value.toFixed(decimals) : String(Math.round(value));
  return sep === ',' ? s.replace('.', ',') : s;
}

/** Remplace chaque nombre d'un texte par sa valeur à l'avancement t (0 → 1). Les années (1900–2100) restent fixes. */
export function countUpText(text, t) {
  const e = easeOutCubic(t);
  return String(text ?? '').replace(NUM_RE, m => {
    const v = parseFloat(m.replace(',', '.'));
    if (!Number.isFinite(v)) return m;
    if (/^\d{4}$/.test(m) && v >= 1900 && v <= 2100) return m;
    return formatLike(m, v * e);
  });
}

/** Copie de la slide avec tous les chiffres visibles à l'avancement t. */
export function slideAtCount(slide = {}, t = 1) {
  if (t >= 1) return slide;
  const out = { ...slide };
  for (const k of ['title', 'caption', 'leftCol', 'rightCol', 'quote', 'chartData']) {
    if (typeof out[k] === 'string') out[k] = countUpText(out[k], t);
  }
  // Cycle et frise sont rendus par AntV (un rendu SVG par texte distinct) : leurs étiquettes restent
  // fixes, sinon chaque palier du comptage relancerait un rendu complet et viderait le cache.
  if (Array.isArray(out.pillars) && !STATIC_LABEL_KINDS.has(out.kind)) out.pillars = out.pillars.map(p => countUpText(p, t));
  return out;
}

export function slideHasNumbers(slide = {}) {
  return ['title', 'caption', 'leftCol', 'rightCol', 'chartData'].some(k => /\d/.test(String(slide[k] || '')));
}

/**
 * Plan de frames d'une slide animée.
 * @returns {{fps:number, frames:Array<{alpha:number, offsetY:number, scale:number, countT:number}>, delayMs:number}}
 */
export function buildFramePlan({ preset = 'complet', durationSec = 4, fps = 15 } = {}) {
  const total = Math.max(2, Math.round(Math.min(8, Math.max(2, durationSec)) * fps));
  const holdFrames = Math.round(fps * 1.2);
  const moving = Math.max(1, total - holdFrames);
  const frames = [];
  for (let i = 0; i < total; i++) {
    const p = Math.min(1, i / moving);
    const intro = Math.min(1, p / 0.35);
    const f = { alpha: 1, offsetY: 0, scale: 1, countT: 1 };
    if (preset === 'apparition' || preset === 'complet') {
      f.alpha = easeOutCubic(intro);
      f.offsetY = Math.round((1 - easeOutCubic(intro)) * 40);
    }
    if (preset === 'comptage' || preset === 'complet') {
      f.countT = Math.min(1, Math.max(0, (p - 0.15) / 0.7));
    }
    if (preset === 'zoom' || preset === 'complet') {
      f.scale = 1 + 0.06 * easeInOut(i / (total - 1));
    }
    frames.push(f);
  }
  return { fps, frames, delayMs: Math.round(1000 / fps) };
}

/** Nettoie les trois temps d'un GIF humoristique. */
export function normalizeHumorBeats({ setup = '', twist = '', punch = '' } = {}) {
  const c = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const beats = [c(setup), c(twist), c(punch)];
  if (beats.filter(Boolean).length < 2) return null;
  return beats.filter(Boolean);
}

/**
 * Séquence en trois temps : situation, rebondissement (léger tremblement), chute (tenue plus longue).
 * @returns {{fps:number, frames:Array<{beat:number, next:number, mix:number, shakeX:number, zoom:number}>}}
 */
export function buildHumorPlan(beatCount = 3, fps = 12) {
  const beatSec = [1.4, 1.2, 2.0];
  const fadeSec = 0.3;
  const frames = [];
  for (let b = 0; b < beatCount; b++) {
    const dur = beatSec[Math.min(b, beatSec.length - 1)];
    const n = Math.round(dur * fps);
    const fadeN = b < beatCount - 1 ? Math.round(fadeSec * fps) : 0;
    for (let i = 0; i < n; i++) {
      const isTwist = b === 1 && beatCount === 3;
      const shakeX = isTwist && i < Math.round(0.5 * fps) ? Math.round(Math.sin(i * 2.4) * 10 * (1 - i / (0.5 * fps))) : 0;
      const zoom = b === beatCount - 1 ? 1 + 0.08 * easeOutCubic(i / n) : 1;
      const mix = fadeN && i >= n - fadeN ? (i - (n - fadeN) + 1) / (fadeN + 1) : 0;
      frames.push({ beat: b, next: mix ? b + 1 : b, mix, shakeX, zoom });
    }
  }
  return { fps, frames, delayMs: Math.round(1000 / fps) };
}

/** Taille de sortie : 4:5 → 1080x1350, 16:9 → 1600x900, réduite pour le GIF. */
export function outputSize(format = '4:5', forGif = false) {
  const base = format === '16:9' ? [1600, 900] : format === '1:1' ? [1080, 1080] : [1080, 1350];
  const k = forGif ? (format === '16:9' ? 0.45 : 0.5) : 1;
  return { width: Math.round(base[0] * k), height: Math.round(base[1] * k) };
}

/** Choix du conteneur vidéo selon ce que le navigateur sait enregistrer. */
export function pickVideoMime(isTypeSupported = () => false) {
  const order = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return order.find(t => { try { return isTypeSupported(t); } catch { return false; } }) || '';
}
