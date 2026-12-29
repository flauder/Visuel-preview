/* Local zero-CDN exports: PDF (jsPDF), PPTX (PptxGenJS), PNG HD, and JSON. */

import { renderSlideToCanvas } from './renderer.js';
import { resolveFonts } from './engine/fontpairs.js';

export function loadScript(src, check) {
  if (check()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => {
      if (check()) resolve();
      else {
        s.remove();
        reject(new Error('Bibliothèque introuvable : ' + src));
      }
    };
    s.onerror = () => {
      s.remove();
      reject(new Error('Impossible de charger ' + src));
    };
    document.head.appendChild(s);
  });
}

export function slugify(s) {
  return String(s || 'studio-executif')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'studio';
}

function safeCanvasDataUrl(cv, type = 'image/jpeg', quality = 0.92) {
  try {
    return cv.toDataURL(type, quality);
  } catch (e) {
    if (e && (e.name === 'SecurityError' || /tainted|cross-origin/i.test(String(e.message)))) {
      throw new Error('Export bloqué par sécurité navigateur (image externe non autorisée). Remplacez l’image par une photo importée ou une image IA.');
    }
    throw e;
  }
}

export function triggerDownload(href, filename, isBlobUrl = false) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (isBlobUrl) {
    setTimeout(() => { try { URL.revokeObjectURL(href); } catch {} }, 5000);
  }
}

export async function exportPdf(slides, meta, customFilename = '') {
  await loadScript('vendor/jspdf.umd.min.js', () => !!window.jspdf?.jsPDF);
  const { jsPDF } = window.jspdf;
  const isWide = meta.format === '16:9';
  const size = isWide ? [297, 167] : [216, 270];
  const orient = isWide ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ orientation: orient, unit: 'mm', format: size, compress: true });
  const cv = document.createElement('canvas');
  try {
    for (let i = 0; i < slides.length; i++) {
      if (i > 0) pdf.addPage(size, orient);
      await renderSlideToCanvas(cv, slides[i], i, slides.length, meta);
      pdf.addImage(safeCanvasDataUrl(cv, 'image/jpeg', 0.92), 'JPEG', 0, 0, size[0], size[1]);
    }
    const name = customFilename || `${slugify(meta.theme || slides[0]?.title)}-${isWide ? 'presentation' : 'linkedin'}.pdf`;
    pdf.save(name);
  } finally {
    cv.width = 0; cv.height = 0;
  }
}

export async function exportPptx(slides, meta) {
  await loadScript('vendor/pptxgen.bundle.js', () => typeof window.PptxGenJS === 'function');
  const ppt = new window.PptxGenJS();
  const isWide = meta.format === '16:9';
  const sw = isWide ? 13.333 : 8.0;
  const sh = isWide ? 7.5 : 10.0;
  ppt.defineLayout({ name: 'STUDIO_DA', width: sw, height: sh });
  ppt.layout = 'STUDIO_DA';
  ppt.author = meta.author || 'Studio Exécutif';
  // Polices du thème PowerPoint = paire choisie (texte ajouté ensuite dans PowerPoint)
  const F = resolveFonts(meta.fontPair);
  ppt.theme = { headFontFace: F.display, bodyFontFace: F.text };
  const cv = document.createElement('canvas');
  try {
    for (let i = 0; i < slides.length; i++) {
      await renderSlideToCanvas(cv, slides[i], i, slides.length, meta);
      const slide = ppt.addSlide();
      slide.addImage({ data: safeCanvasDataUrl(cv, 'image/jpeg', 0.92), x: 0, y: 0, w: sw, h: sh });
    }
    await ppt.writeFile({ fileName: `${slugify(meta.theme || slides[0]?.title)}.pptx` });
  } finally {
    cv.width = 0; cv.height = 0;
  }
}

export function exportPng(canvas, index, theme = '') {
  const prefix = theme ? `${slugify(theme)}-` : '';
  const filename = `${prefix}slide-${index + 1}.png`;
  return new Promise((resolve, reject) => {
    if (canvas && typeof canvas.toBlob === 'function') {
      try {
        canvas.toBlob(blob => {
          if (!blob || blob.size === 0) {
            reject(new Error('Export PNG impossible : image vide générée par le navigateur.'));
            return;
          }
          const u = URL.createObjectURL(blob);
          triggerDownload(u, filename, true);
          resolve(filename);
        }, 'image/png');
      } catch (e) {
        if (e && (e.name === 'SecurityError' || /tainted|cross-origin/i.test(String(e.message)))) {
          reject(new Error('Export PNG bloqué par sécurité navigateur (image externe non autorisée). Remplacez l’image par une photo importée ou une image IA.'));
          return;
        }
        reject(e);
      }
    } else {
      try {
        const dataUrl = safeCanvasDataUrl(canvas, 'image/png');
        triggerDownload(dataUrl, filename, false);
        resolve(filename);
      } catch (e) {
        reject(e);
      }
    }
  });
}

/** Fichier projet : texte JSON compact déjà préparé (poids vérifié par engine/projectfile.js) ou objet. */
export function exportJson(payload, theme = '') {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const blob = new Blob([text], { type: 'application/json' });
  const u = URL.createObjectURL(blob);
  triggerDownload(u, `${slugify((typeof payload === 'object' && payload?.theme) || theme || 'projet')}.json`, true);
  return blob.size;
}
