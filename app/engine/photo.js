/* Photos importées : mesures locales sans IA (netteté, orientation, zone d'intérêt, texte probable,
 * date EXIF) et affectation aux slides photo. Fonctions pures sur des pixels RGBA réduits.
 * La géolocalisation EXIF n'est jamais lue. */

/** Niveaux de gris (luminance Rec. 709) d'une image RGBA. */
export function toGray(data, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
  return g;
}

/**
 * Netteté : variance du laplacien (noyau 4 voisins) sur une miniature de taille fixe.
 * Une photo floue a peu de transitions franches : variance faible.
 */
export function laplacianVariance(gray, w, h) {
  if (w < 3 || h < 3) return 0;
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
      sum += v; sum2 += v * v; n++;
    }
  }
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

/** Seuil de flou, étalonné sur des miniatures de 512 px de grand côté. */
export const BLUR_THRESHOLD = 40;

/** Score de netteté 0..100 (échelle logarithmique) et verdict. */
export function sharpnessOf(gray, w, h) {
  const variance = laplacianVariance(gray, w, h);
  const score = Math.max(0, Math.min(100, Math.round((Math.log10(1 + variance) / 3.5) * 100)));
  return { variance: Math.round(variance * 10) / 10, score, blurry: variance < BLUR_THRESHOLD };
}

export function orientationOf(w, h) {
  if (!w || !h) return 'inconnue';
  const r = w / h;
  if (r > 1.1) return 'paysage';
  if (r < 0.9) return 'portrait';
  return 'carré';
}

/**
 * Zone d'intérêt sans bibliothèque : énergie des contours et saturation, pondérées vers le centre.
 * Sert de repli si smartcrop n'est pas disponible.
 * @returns {{fx:number, fy:number}}
 */
export function energyFocal(data, w, h) {
  if (!w || !h) return { fx: 0.5, fy: 0.5 };
  const gray = toGray(data, w, h);
  let sx = 0, sy = 0, st = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = gray[i + 1] - gray[i - 1];
      const gy = gray[i + w] - gray[i - w];
      const p = i * 4;
      const mx = Math.max(data[p], data[p + 1], data[p + 2]);
      const mn = Math.min(data[p], data[p + 1], data[p + 2]);
      const sat = mx ? (mx - mn) / mx : 0;
      const dx = x / w - 0.5, dy = y / h - 0.5;
      const centre = 1 - Math.min(1, Math.hypot(dx, dy) * 1.2);
      const e = (Math.abs(gx) + Math.abs(gy)) * (0.6 + sat) * (0.35 + centre);
      sx += e * x; sy += e * y; st += e;
    }
  }
  if (!st) return { fx: 0.5, fy: 0.5 };
  const r = v => Math.round(Math.max(0.15, Math.min(0.85, v)) * 1000) / 1000;
  return { fx: r(sx / st / w), fy: r(sy / st / h) };
}

/**
 * Texte probable dans l'image (sans le lire) : petits traits sombres de hauteur régulière,
 * alignés horizontalement sur au moins deux lignes, sur un fond local plus clair.
 * Heuristique : signale « texte probable », ne remplace pas un OCR.
 */
export function textLikelihood(gray, w, h) {
  if (w < 32 || h < 32) return { lines: 0, likely: false };
  // Seuil adaptatif : moyenne locale (image intégrale) sur une fenêtre de 15 px
  const W1 = w + 1;
  const integ = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += gray[y * w + x]; integ[(y + 1) * W1 + x + 1] = integ[y * W1 + x + 1] + row; }
  }
  const R = 7;
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const s = integ[y1 * W1 + x1] - integ[y0 * W1 + x1] - integ[y1 * W1 + x0] + integ[y0 * W1 + x0];
      const mean = s / ((y1 - y0) * (x1 - x0));
      if (gray[y * w + x] < mean - 28 && mean > 90) ink[y * w + x] = 1;
    }
  }
  // Composantes connexes (4-voisinage) par parcours en largeur
  const label = new Int32Array(w * h).fill(-1);
  const comps = [];
  const queue = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!ink[i] || label[i] >= 0) continue;
    let qh = 0, qt = 0;
    queue[qt++] = i; label[i] = comps.length;
    let minX = w, maxX = 0, minY = h, maxY = 0, n = 0;
    while (qh < qt) {
      const j = queue[qh++];
      const x = j % w, y = (j / w) | 0;
      n++;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
      for (const k of nb) if (k >= 0 && ink[k] && label[k] < 0) { label[k] = comps.length; queue[qt++] = k; }
      if (qt > 4000) break;
    }
    comps.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, n });
  }
  const maxH = Math.max(6, h * 0.06);
  const glyphs = comps.filter(c => c.h >= 4 && c.h <= maxH && c.w >= 1 && c.w <= c.h * 3 && c.n / (c.w * c.h) >= 0.12 && c.n / (c.w * c.h) <= 0.85);
  // Lignes de texte : au moins 4 glyphes voisins, centres alignés, hauteurs proches
  glyphs.sort((a, b) => a.x - b.x);
  const used = new Uint8Array(glyphs.length);
  let lines = 0;
  for (let a = 0; a < glyphs.length; a++) {
    if (used[a]) continue;
    let chain = [a];
    let last = glyphs[a];
    for (let b = a + 1; b < glyphs.length; b++) {
      if (used[b]) continue;
      const g = glyphs[b];
      const gap = g.x - (last.x + last.w);
      if (gap > last.h * 1.6) continue;
      if (gap < -last.w * 0.5) continue;
      const cy1 = last.y + last.h / 2, cy2 = g.y + g.h / 2;
      if (Math.abs(cy1 - cy2) > Math.max(last.h, g.h) * 0.45) continue;
      if (Math.max(last.h, g.h) / Math.min(last.h, g.h) > 2.2) continue;
      chain.push(b); last = g;
    }
    if (chain.length >= 4) { chain.forEach(k => { used[k] = 1; }); lines++; }
  }
  return { lines, likely: lines >= 3 };
}

/* ---------- EXIF : date de prise de vue uniquement ---------- */

/**
 * Date de prise de vue d'un JPEG (DateTimeOriginal, sinon DateTime). Ne lit jamais le bloc GPS.
 * @param {ArrayBuffer|Uint8Array} buf
 * @returns {string|null} « AAAA-MM-JJ HH:MM »
 */
export function parseExifDate(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf || new ArrayBuffer(0));
  if (u8.length < 12 || u8[0] !== 0xFF || u8[1] !== 0xD8) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let off = 2;
  while (off + 4 < u8.length && off < 256 * 1024) {
    if (u8[off] !== 0xFF) return null;
    const marker = u8[off + 1];
    const len = dv.getUint16(off + 2);
    if (marker === 0xE1 && u8[off + 4] === 0x45 && u8[off + 5] === 0x78 && u8[off + 6] === 0x69 && u8[off + 7] === 0x66) {
      return readTiffDate(dv, off + 10, Math.min(u8.length, off + 2 + len));
    }
    if (marker === 0xDA || marker === 0xD9) return null;
    off += 2 + len;
  }
  return null;
}

function readTiffDate(dv, tiff, end) {
  if (tiff + 8 > end) return null;
  const le = dv.getUint16(tiff) === 0x4949;
  const u16 = o => dv.getUint16(o, le);
  const u32 = o => dv.getUint32(o, le);
  const readAscii = (o, n) => {
    let s = '';
    for (let i = 0; i < n && o + i < end; i++) { const c = dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };
  const scan = ifd => {
    const out = {};
    if (ifd + 2 > end) return out;
    const n = Math.min(u16(ifd), 200);
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12;
      if (e + 12 > end) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      if (tag === 0x8769) out.exifIfd = tiff + u32(e + 8);
      else if ((tag === 0x9003 || tag === 0x0132) && type === 2 && count >= 19) out[tag] = readAscii(tiff + u32(e + 8), count);
      // 0x8825 (GPS) volontairement ignoré
    }
    return out;
  };
  try {
    const ifd0 = scan(tiff + u32(tiff + 4));
    const exif = ifd0.exifIfd ? scan(ifd0.exifIfd) : {};
    const raw = exif[0x9003] || ifd0[0x0132] || '';
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(raw);
    return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : null;
  } catch {
    return null;
  }
}

/* ---------- Affectation aux slides ---------- */

const PHOTO_KINDS = new Set(['cover', 'photo', 'photo-round']);
const GENERIC_FILE_WORDS = new Set(['img', 'image', 'photo', 'photos', 'dsc', 'dscn', 'pxl', 'screenshot', 'capture', 'ecran', 'whatsapp', 'jpeg', 'jpg', 'png', 'webp', 'heic', 'copie', 'copy', 'final', 'edit', 'scan', 'sans', 'titre', 'untitled', 'export', 'pdf', 'page']);
const STOP = new Set(['les', 'des', 'une', 'pour', 'avec', 'dans', 'sur', 'par', 'est', 'sont', 'qui', 'que', 'aux', 'du', 'de', 'la', 'le', 'un', 'et', 'en', 'au', 'ce', 'ces', 'son', 'ses', 'leur', 'leurs', 'vos', 'votre', 'nos', 'notre', 'plus', 'pas', 'the', 'and', 'for', 'with', 'tout', 'tous', 'cette', 'mais', 'comme', 'fait', 'faire']);

const foldStr = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function wordsOf(text) {
  return foldStr(text).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** Mots utiles d'un nom de fichier (sans extension ni mots génériques d'appareil photo). */
export function fileNameWords(name) {
  return wordsOf(String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_\-.]+/g, ' ')).filter(w => !GENERIC_FILE_WORDS.has(w));
}

/** Enrichit des mots avec les traductions du lexique local (« boîte de réception » → inbox, email…). */
function expand(words, text, lexicon) {
  const set = new Set(words);
  if (lexicon && typeof lexicon === 'object') {
    const f = ` ${foldStr(text).replace(/[^a-z0-9]+/g, ' ')} `;
    for (const [k, v] of Object.entries(lexicon)) {
      if (k.startsWith('_') || typeof v !== 'string') continue;
      if (f.includes(` ${foldStr(k).replace(/[^a-z0-9]+/g, ' ').trim()} `)) wordsOf(v).forEach(w => set.add(w));
    }
  }
  return set;
}

const stem = w => (w.length > 6 ? w.slice(0, 6) : w);

/** Proximité de sens : mots communs (racines de 6 lettres), traductions du lexique comprises. */
export function textMatchScore(photoText, slideText, lexicon = null) {
  const a = expand(wordsOf(photoText), photoText, lexicon);
  const b = expand(wordsOf(slideText), slideText, lexicon);
  if (!a.size || !b.size) return 0;
  const bs = new Set([...b].map(stem));
  let hit = 0;
  for (const w of a) if (bs.has(stem(w))) hit++;
  return hit;
}

/** Rapport largeur/hauteur du cadre photo d'une slide. */
export function frameAspect(kind, format = '4:5') {
  const wide = format === '16:9';
  if (kind === 'photo-round') return wide ? 0.95 : 0.62;
  return wide ? 16 / 9 : 4 / 5;
}

/**
 * Affecte des photos aux slides photo sans IA.
 * Ordre de priorité : correspondance de sens (nom de fichier, texte connu) → orientation adaptée au cadre
 * → photos nettes avant les floues → ordre d'ajout. Les slides déjà choisies par l'utilisateur sont laissées.
 * @param {Array} slides
 * @param {{id:string,name:string,width:number,height:number,blurry?:boolean,sharpness?:number,text?:string,order?:number}[]} photos
 * @returns {{slideIndex:number, photoId:string, reason:string}[]}
 */
export function assignPhotos(slides, photos, { format = '4:5', lexicon = null } = {}) {
  const targets = (slides || []).map((s, i) => ({ s, i })).filter(({ s }) => PHOTO_KINDS.has(s?.kind) && s?.imageMeta?.chosenBy !== 'user');
  const pool = (photos || []).map((p, k) => ({ ...p, order: p.order ?? k, words: `${fileNameWords(p.name).join(' ')} ${p.text || ''}` }));
  if (!targets.length || !pool.length) return [];
  const result = [];
  const usedPhotos = new Set();
  const usedSlides = new Set();
  const orientationFit = (p, slide) => {
    const frame = frameAspect(slide.kind, format);
    const r = p.width && p.height ? p.width / p.height : 1;
    return Math.round((1 - Math.min(1, Math.abs(Math.log(r / frame)) / Math.log(3))) * 10) / 10;
  };
  // 1. Correspondances de sens, les plus fortes d'abord
  const pairs = [];
  for (const t of targets) {
    const slideText = [t.s.title, t.s.caption, t.s.visualMetaphor].filter(Boolean).join(' ');
    for (const p of pool) {
      const m = textMatchScore(p.words, slideText, lexicon);
      if (m > 0) pairs.push({ t, p, m });
    }
  }
  pairs.sort((x, y) => y.m - x.m || (x.p.blurry ? 1 : 0) - (y.p.blurry ? 1 : 0) || orientationFit(y.p, y.t.s) - orientationFit(x.p, x.t.s) || x.p.order - y.p.order);
  for (const { t, p } of pairs) {
    if (usedPhotos.has(p.id) || usedSlides.has(t.i)) continue;
    usedPhotos.add(p.id); usedSlides.add(t.i);
    result.push({ slideIndex: t.i, photoId: p.id, reason: 'sens' });
  }
  // 2. Le reste : appariement global — photos nettes d'abord, meilleur accord avec le cadre,
  //    puis ordre des slides et ordre d'ajout des photos
  const rest = [];
  for (const t of targets) {
    if (usedSlides.has(t.i)) continue;
    for (const p of pool) if (!usedPhotos.has(p.id)) rest.push({ t, p, fit: orientationFit(p, t.s) });
  }
  rest.sort((x, y) => (x.p.blurry ? 1 : 0) - (y.p.blurry ? 1 : 0) || y.fit - x.fit || x.t.i - y.t.i || x.p.order - y.p.order);
  for (const { t, p } of rest) {
    if (usedPhotos.has(p.id) || usedSlides.has(t.i)) continue;
    usedPhotos.add(p.id); usedSlides.add(t.i);
    result.push({ slideIndex: t.i, photoId: p.id, reason: p.blurry ? 'floue' : 'cadre' });
  }
  return result.sort((a, b) => a.slideIndex - b.slideIndex);
}
