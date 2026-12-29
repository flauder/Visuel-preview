/* Import de fichiers (photos, PDF, Excel, CSV) : lecture et extraction 100 % locales dans le navigateur.
 * Aucun appel réseau, aucune IA : pdf.js (worker local), lecteur .xlsx maison, mesures de pixels.
 * Persistance : base IndexedDB dédiée « studio-executif-imports ». */

import { readXlsx } from './engine/xlsx.js';
import { parseCsv, detectTables, defaultSelection } from './engine/tabular.js';
import { structurePdf, buildPdfBrief } from './engine/pdftext.js';
import { toGray, sharpnessOf, orientationOf, energyFocal, textLikelihood, parseExifDate } from './engine/photo.js';
import { extractDominantColors } from './engine/brand.js';
import { checkImageLimits, MAX_IMAGE_BYTES } from './engine/imgheader.js';

export const MAX_FILE_BYTES = 60 * 1024 * 1024;
export const MAX_PDF_PAGES = 60;
/** Nombre maximal de fichiers conservés (mémoire et IndexedDB) : au-delà, l'ajout est refusé. */
export const MAX_IMPORTS = 40;
const PDF_MIN_IMAGE = 220;
/** Budget mémoire des images extraites d'un PDF : pixels par image et pour tout le document,
 * contrôlés AVANT toute allocation (canvas, createImageData). */
export const PDF_IMAGE_LIMITS = { maxPixels: 16e6, maxTotalPixels: 64e6, maxSide: 12000 };

/** L'image (w × h) peut-elle être convertie sans dépasser le budget ? used = pixels déjà alloués. */
export function pdfImageFits(w, h, used = 0, limits = PDF_IMAGE_LIMITS) {
  const px = w * h;
  if (!(w > 0 && h > 0)) return false;
  if (w > limits.maxSide || h > limits.maxSide) return false;
  if (px > limits.maxPixels) return false;
  return used + px <= limits.maxTotalPixels;
}

/** Résumé d'un PDF : pages lues sur pages totales quand le document dépasse la limite. */
export function pdfPagesLabel(total, read) {
  return read < total ? `${read} pages analysées sur ${total}` : `${total} page${total > 1 ? 's' : ''}`;
}

/* ---------- Types de fichiers ---------- */

export function kindOfFile(file) {
  const name = String(file?.name || '').toLowerCase();
  const type = String(file?.type || '').toLowerCase();
  if (/\.(jpe?g|png|webp)$/.test(name) || /^image\/(jpeg|png|webp)$/.test(type)) return 'image';
  if (/\.(heic|heif)$/.test(name) || /image\/hei[cf]/.test(type)) return 'heic';
  if (/\.pdf$/.test(name) || type === 'application/pdf') return 'pdf';
  if (/\.xlsx$/.test(name) || type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  if (/\.(csv|tsv)$/.test(name) || type === 'text/csv') return 'csv';
  if (/\.xls$/.test(name) || type === 'application/vnd.ms-excel') return 'xls';
  return 'other';
}

export const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,.xlsx,.csv,.tsv,.xls,image/jpeg,image/png,image/webp,application/pdf,text/csv';

const uid = () => `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/* ---------- IndexedDB ---------- */

const DB_NAME = 'studio-executif-imports';
const STORE = 'items';

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  if (!db) return null;
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const res = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(res && 'result' in res ? res.result : true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { try { db.close(); } catch { /* ignoré */ } }
}

export async function listImports() {
  try {
    const all = (await withStore('readonly', s => s.getAll())) || [];
    return all.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
  } catch { return []; }
}
export const saveImport = rec => withStore('readwrite', s => s.put(rec)).catch(() => null);
export const deleteImport = id => withStore('readwrite', s => s.delete(id)).catch(() => null);
/** Base des fichiers importés vidée entièrement (Nouveau projet). */
export const clearImportsStore = () => withStore('readwrite', s => s.clear()).catch(() => null);

/* ---------- Outils canvas ---------- */

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function scaled(src, sw, sh, maxDim) {
  const k = Math.min(1, maxDim / Math.max(sw, sh));
  const c = canvasOf(sw * k, sh * k);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

let smartcropPromise = null;
function loadSmartcrop() {
  if (!smartcropPromise) {
    smartcropPromise = import('../vendor/smartcrop.js').then(() => globalThis.smartcrop || null).catch(() => null);
  }
  return smartcropPromise;
}

/** Zone d'intérêt : smartcrop.js (MIT, local) sur une miniature, repli sur l'énergie des contours. */
async function focalOf(imageData) {
  const sc = await loadSmartcrop();
  const { width: w, height: h } = imageData;
  if (sc && w > 8 && h > 8) {
    try {
      const iop = {
        open: img => Promise.resolve(img),
        resample: img => Promise.resolve(img),
        getData: img => Promise.resolve(new sc.ImgData(img.width, img.height, img.data))
      };
      const img = { width: w, height: h, data: imageData.data };
      const a = await sc.crop(img, { width: Math.round(w * 0.55), height: h, imageOperations: iop, prescale: false });
      const b = await sc.crop(img, { width: w, height: Math.round(h * 0.55), imageOperations: iop, prescale: false });
      const r = v => Math.round(Math.max(0.1, Math.min(0.9, v)) * 1000) / 1000;
      return { fx: r((a.topCrop.x + a.topCrop.width / 2) / w), fy: r((b.topCrop.y + b.topCrop.height / 2) / h), method: 'smartcrop' };
    } catch { /* repli ci-dessous */ }
  }
  return { ...energyFocal(imageData.data, w, h), method: 'contours' };
}

/** Mesures d'une image déjà décodée (bitmap, canvas, image). */
async function measureImage(src, w, h) {
  const big = scaled(src, w, h, 1600);
  const dataUrl = big.toDataURL('image/jpeg', 0.86);
  const thumb = scaled(src, w, h, 240).toDataURL('image/jpeg', 0.8);
  const mid = scaled(src, w, h, 512);
  const id = mid.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, mid.width, mid.height);
  const gray = toGray(id.data, mid.width, mid.height);
  const sharp = sharpnessOf(gray, mid.width, mid.height);
  const text = textLikelihood(gray, mid.width, mid.height);
  const small = scaled(src, w, h, 256);
  const sd = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small.width, small.height);
  const colors = extractDominantColors(sd.data, { max: 3 });
  const focal = await focalOf(sd);
  [big, mid, small].forEach(c => { c.width = 0; c.height = 0; });
  return {
    dataUrl, thumb, width: w, height: h,
    orientation: orientationOf(w, h),
    colors,
    sharpness: sharp.score, sharpVariance: sharp.variance, blurry: sharp.blurry,
    textLines: text.lines, textLikely: text.likely,
    focal: { fx: focal.fx, fy: focal.fy }, focalMethod: focal.method
  };
}

/* ---------- Photos ---------- */

async function importImage(file) {
  if (file.size > MAX_IMAGE_BYTES) throw new Error(checkImageLimits(null, file.size));
  const buf = await file.arrayBuffer();
  // Dimensions lues dans l'en-tête avant tout décodage : une image géante n'est jamais décodée
  const tooBig = checkImageLimits(buf, file.size);
  if (tooBig) throw new Error(tooBig);
  let bmp;
  try {
    bmp = await createImageBitmap(new Blob([buf], { type: file.type || 'image/jpeg' }));
  } catch {
    throw new Error('Image illisible par le navigateur.');
  }
  const m = await measureImage(bmp, bmp.width, bmp.height);
  bmp.close?.();
  const exifDate = /\.jpe?g$/i.test(file.name) || file.type === 'image/jpeg' ? parseExifDate(buf) : null;
  return { kind: 'image', image: { id: uid(), name: file.name, ...m, exifDate }, summary: imageSummary(m, exifDate) };
}

function imageSummary(m, exifDate) {
  const parts = [`${m.width} × ${m.height}`, m.orientation];
  if (exifDate) parts.push(`prise le ${exifDate.slice(8, 10)}/${exifDate.slice(5, 7)}/${exifDate.slice(0, 4)}`);
  return parts.join(' · ');
}

/* ---------- PDF ---------- */

let pdfjsPromise = null;
function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('../vendor/pdfjs/pdf.min.mjs').then(lib => {
      lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return lib;
    });
    pdfjsPromise.catch(() => { pdfjsPromise = null; });
  }
  return pdfjsPromise;
}

function objOf(page, name) {
  const store = name.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(null), 4000);
    try { store.get(name, v => { clearTimeout(t); resolve(v); }); } catch { clearTimeout(t); resolve(null); }
  });
}

function pdfImageToCanvas(img) {
  if (!img) return null;
  const w = img.width || img.bitmap?.width, h = img.height || img.bitmap?.height;
  if (!w || !h) return null;
  // Image déjà décodée par pdf.js : dessinée directement à la taille réduite (pas de canvas pleine taille)
  if (img.bitmap) { return scaled(img.bitmap, w, h, 1600); }
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d');
  if (!img.data) return null;
  const out = ctx.createImageData(w, h);
  const d = img.data, o = out.data;
  if (img.kind === 3 && d.length >= w * h * 4) o.set(d.subarray(0, w * h * 4));
  else if (img.kind === 2 && d.length >= w * h * 3) for (let i = 0, j = 0; i < w * h; i++, j += 3) { o[i * 4] = d[j]; o[i * 4 + 1] = d[j + 1]; o[i * 4 + 2] = d[j + 2]; o[i * 4 + 3] = 255; }
  else if (img.kind === 1) {
    const rowBytes = (w + 7) >> 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const bit = (d[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1; const v = bit ? 255 : 0; const p = (y * w + x) * 4; o[p] = o[p + 1] = o[p + 2] = v; o[p + 3] = 255; }
  } else return null;
  ctx.putImageData(out, 0, 0);
  return c;
}

async function importPdf(file, onProgress) {
  const lib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({
    data,
    isEvalSupported: false,
    useWasm: false,
    useSystemFonts: false,
    disableFontFace: true,
    enableXfa: false,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: false
  });
  const doc = await task.promise;
  try {
    let metaTitle = '';
    try { metaTitle = (await doc.getMetadata())?.info?.Title || ''; } catch { /* ignoré */ }
    const pages = [];
    const images = [];
    const seen = new Set();
    let pixelsUsed = 0;
    let skippedImages = 0;
    const n = Math.min(doc.numPages, MAX_PDF_PAGES);
    let thumb = '';
    for (let p = 1; p <= n; p++) {
      onProgress?.(`Lecture de la page ${p} sur ${n}…`);
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const ops = await page.getOperatorList();
      const tc = await page.getTextContent();
      const bold = new Map();
      const items = [];
      for (const it of tc.items) {
        if (!it.str) continue;
        if (!bold.has(it.fontName)) {
          let isBold = /bold|black|heavy|semibold|demi/i.test(tc.styles?.[it.fontName]?.fontFamily || '');
          try {
            const f = page.commonObjs.has(it.fontName) ? page.commonObjs.get(it.fontName) : null;
            if (f && /bold|black|heavy|semibold|demi/i.test(`${f.name || ''} ${f.fallbackName || ''}`)) isBold = true;
            if (f?.bold) isBold = true;
          } catch { /* ignoré */ }
          bold.set(it.fontName, isBold);
        }
        const [a, b, c, d, e, f] = it.transform;
        const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height || 10;
        items.push({ str: it.str, x: e, y: vp.height - f, size, w: it.width, bold: bold.get(it.fontName) });
      }
      pages.push({ items });
      // Images de taille suffisante
      for (let i = 0; i < ops.fnArray.length && images.length < 24; i++) {
        const fn = ops.fnArray[i];
        if (fn !== lib.OPS.paintImageXObject && fn !== lib.OPS.paintImageXObjectRepeat) continue;
        const name = ops.argsArray[i]?.[0];
        if (typeof name !== 'string' || seen.has(name)) continue;
        seen.add(name);
        const obj = await objOf(page, name);
        const w = obj?.width || obj?.bitmap?.width || 0, h = obj?.height || obj?.bitmap?.height || 0;
        if (w < PDF_MIN_IMAGE || h < PDF_MIN_IMAGE * 0.7) continue;
        // Budget de pixels vérifié avant toute allocation : une numérisation géante est ignorée
        if (!pdfImageFits(w, h, pixelsUsed)) { skippedImages++; continue; }
        pixelsUsed += w * h;
        const cv = pdfImageToCanvas(obj);
        if (!cv) continue;
        const m = await measureImage(cv, cv.width, cv.height);
        cv.width = 0; cv.height = 0;
        images.push({ id: uid(), name: `${file.name.replace(/\.pdf$/i, '')} · page ${p}`, page: p, ...m });
      }
      if (p === 1) {
        try {
          const k = 180 / vp.width;
          const v2 = page.getViewport({ scale: k });
          const c = canvasOf(v2.width, v2.height);
          await page.render({ canvasContext: c.getContext('2d'), viewport: v2, background: '#ffffff' }).promise;
          thumb = c.toDataURL('image/jpeg', 0.82);
          c.width = 0; c.height = 0;
        } catch { thumb = ''; }
      }
      page.cleanup();
    }
    const structure = structurePdf(pages, { metaTitle });
    const brief = buildPdfBrief(structure, { fileName: file.name });
    const textChars = pages.reduce((a, pg) => a + pg.items.reduce((x, it) => x + it.str.length, 0), 0);
    const scanned = textChars < 40 * n;
    return {
      kind: 'pdf',
      thumb,
      pdf: {
        pages: doc.numPages,
        readPages: n,
        skippedImages,
        title: brief.title,
        brief: brief.text,
        ideas: brief.ideas,
        figures: brief.figures.map(f => ({ value: f.value, label: f.label, kind: f.kind })),
        conclusion: brief.conclusion,
        scanned,
        images
      },
      summary: pdfSummary(doc.numPages, brief, images.length, scanned, n)
    };
  } finally {
    try { await task.destroy(); } catch { /* ignoré */ }
  }
}

function plural(n, one, many = `${one}s`) { return `${n} ${n > 1 ? many : one}`; }

function pdfSummary(pages, brief, nImages, scanned, read = pages) {
  const label = pdfPagesLabel(pages, read);
  if (scanned) return `${label} · peu de texte lisible (PDF scanné ?)`;
  return [label, plural(brief.ideas, 'idée clé', 'idées clés'), plural(brief.figures.length, 'chiffre'), nImages ? plural(nImages, 'image') : ''].filter(Boolean).join(' · ');
}

/* ---------- Excel et CSV ---------- */

function decodeText(buf) {
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (!utf8.includes('\uFFFD')) return utf8;
  try { return new TextDecoder('windows-1252').decode(buf); } catch { return utf8; }
}

async function importTable(file, kind) {
  const buf = await file.arrayBuffer();
  let sheets;
  if (kind === 'csv') {
    sheets = [{ name: file.name.replace(/\.(csv|tsv)$/i, ''), rows: parseCsv(decodeText(buf)) }];
  } else {
    sheets = (await readXlsx(buf)).sheets;
  }
  const out = sheets.map(s => ({ name: s.name, tables: detectTables(s.rows, { sheetName: kind === 'csv' ? '' : s.name }) })).filter(s => s.tables.length);
  if (!out.length) throw new Error('Aucun tableau de chiffres détecté (une ligne d’en-tête suivie de lignes de valeurs).');
  const first = out[0].tables[0];
  const sel = defaultSelection(first);
  const nTables = out.reduce((a, s) => a + s.tables.length, 0);
  const cut = out.some(s => s.tables.some(t => t.truncated));
  return {
    kind,
    table: {
      sheets: out,
      selection: { sheet: 0, table: 0, labelCol: sel.labelCol, valueCols: sel.valueCol >= 0 ? [sel.valueCol] : [] },
      useInDeck: true
    },
    summary: `${plural(out.length, 'feuille')} · ${plural(nTables, 'tableau', 'tableaux')} · ${plural(first.rows.length, 'ligne')}${cut ? ' lues (fichier tronqué)' : ''}`
  };
}

/* ---------- Point d'entrée ---------- */

/**
 * Lit et analyse un fichier, entièrement dans le navigateur.
 * @returns {Promise<object>} enregistrement prêt à être stocké
 */
export async function processFile(file, { onProgress } = {}) {
  const kind = kindOfFile(file);
  const base = { id: uid(), name: file.name, size: file.size, type: kind, addedAt: Date.now() };
  if (file.size > MAX_FILE_BYTES) return { ...base, status: 'error', error: 'Fichier trop volumineux (plus de 60 Mo).' };
  try {
    if (kind === 'heic') {
      // Chrome ne décode pas le HEIC : on essaie quand même, au cas où le système le permettrait
      try { return { ...base, status: 'ok', ...(await importImage(file)) }; } catch {
        return { ...base, status: 'error', error: 'Format HEIC (iPhone) non lisible par Chrome. Exportez la photo en JPEG, ou sur iPhone : Réglages › Appareil photo › Formats › « Le plus compatible ».' };
      }
    }
    if (kind === 'xls') return { ...base, status: 'error', error: 'Ancien format Excel .xls non pris en charge : dans Excel, Fichier › Enregistrer sous › Classeur Excel (.xlsx).' };
    if (kind === 'other') return { ...base, status: 'error', error: 'Type de fichier non pris en charge (photos JPEG, PNG, WebP, PDF, Excel .xlsx ou CSV).' };
    if (kind === 'image') return { ...base, status: 'ok', ...(await importImage(file)) };
    if (kind === 'pdf') return { ...base, status: 'ok', ...(await importPdf(file, onProgress)) };
    return { ...base, status: 'ok', ...(await importTable(file, kind)) };
  } catch (e) {
    const msg = /password/i.test(e?.name || e?.message || '') ? 'PDF protégé par mot de passe : impossible de le lire.' : (e?.message || 'Lecture impossible.');
    return { ...base, status: 'error', error: msg };
  }
}

/** Toutes les images disponibles pour la galerie (photos importées puis images extraites des PDF). */
export function galleryOf(records) {
  const out = [];
  for (const r of records || []) {
    if (r.status !== 'ok') continue;
    if (r.type === 'image' || r.type === 'heic') out.push({ ...r.image, from: 'photo', order: out.length });
    else if (r.type === 'pdf') (r.pdf?.images || []).forEach(im => out.push({ ...im, from: 'pdf', order: out.length }));
  }
  return out;
}
