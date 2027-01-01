/* « Titre derrière le sujet » : détourage local du sujet d'une photo, dans une page isolée (segment.html). */
let frame = null;
let readyP = null;
let seq = 0;
const waiting = new Map();

function ensureFrame() {
  if (readyP) return readyP;
  readyP = new Promise((resolve, reject) => {
    frame = document.createElement('iframe');
    frame.src = './segment.html';
    frame.title = 'Détourage local';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.className = 'seg-frame';
    const to = setTimeout(() => reject(new Error('Le module de détourage ne répond pas.')), 20000);
    window.addEventListener('message', e => {
      if (e.origin !== location.origin || !e.data) return;
      if (e.data.type === 'segment-ready') { clearTimeout(to); resolve(); }
      if (e.data.type === 'segment-result' && waiting.has(e.data.id)) { waiting.get(e.data.id)(e.data); waiting.delete(e.data.id); }
    });
    document.body.append(frame);
  });
  return readyP;
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Image illisible pour le détourage (source protégée).'));
    im.src = src;
  });
}

/**
 * Détoure le sujet principal de l'image. Renvoie { mask (data URL PNG), coverage } ou lève une erreur explicite.
 * Le modèle est fait pour les personnes ; un objet ou une scène chargée peuvent échouer.
 */
export async function detectSubject(src) {
  if (!src) throw new Error('Cette slide n’a pas de photo.');
  await ensureFrame();
  const im = await loadImg(src);
  const w = im.naturalWidth, h = im.naturalHeight;
  const s = Math.min(1, 1024 / Math.max(w, h));
  const bitmap = await createImageBitmap(im, { resizeWidth: Math.round(w * s), resizeHeight: Math.round(h * s) });
  const id = ++seq;
  const res = await new Promise((resolve, reject) => {
    waiting.set(id, resolve);
    frame.contentWindow.postMessage({ type: 'segment', id, bitmap, width: bitmap.width, height: bitmap.height }, location.origin, [bitmap]);
    setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); reject(new Error('Détourage trop long : réessayez.')); } }, 30000);
  });
  if (res.error) throw new Error(`Détourage impossible : ${res.error}`);
  if (res.coverage < 0.03) throw new Error('Aucun sujet net trouvé sur cette photo (le détourage marche surtout avec des personnes).');
  if (res.coverage > 0.85) throw new Error('Le sujet occupe toute la photo : le titre ne pourrait pas passer derrière.');
  return res;
}

/** Mot géant proposé par défaut : le mot le plus fort du titre (le plus long, hors mots outils). */
export function suggestDepthWord(title) {
  const stop = new Set(['dans', 'pour', 'avec', 'votre', 'vous', 'nous', 'leur', 'cette', 'comment', 'pourquoi', 'quand', 'plus', 'moins', 'sans', 'sont', 'fait', 'faire']);
  const words = String(title || '').replace(/[.,;:!?«»"()]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !stop.has(w.toLowerCase()) && !/\d/.test(w));
  const best = words.sort((a, b) => b.length - a.length)[0] || '';
  return best ? best.charAt(0).toUpperCase() + best.slice(1).toLowerCase() : '';
}
