/* Fichier projet .json : un seul plafond pour l'enregistrement ET la réouverture.
 * Tout projet téléchargé par le Studio est réimportable : le poids est vérifié avant le téléchargement ;
 * au-delà du plafond, les images sont recompressées (copies, jamais l'état en cours) ; si cela ne suffit pas,
 * le téléchargement est refusé avec un message clair plutôt que de produire un fichier impossible à rouvrir. */

export const PROJECT_FORMAT = 2;
/** Plafond commun d'enregistrement et de réouverture (octets). */
export const MAX_PROJECT_BYTES = 48 * 1024 * 1024;

const DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;

/** Poids réel du texte en octets (UTF-8). */
export function byteSize(text) {
  const s = String(text ?? '');
  if (typeof Blob !== 'undefined') return new Blob([s]).size;
  return Buffer.byteLength(s, 'utf8');
}

export function serializeProject(project) {
  return JSON.stringify(project);
}

/** Copie du projet où chaque image (slides, directions, logo) peut être remplacée sans toucher l'original. */
function cloneForImages(project) {
  return {
    ...project,
    slides: (project.slides || []).map(s => ({ ...s })),
    directions: Array.isArray(project.directions)
      ? project.directions.map(d => (d && Array.isArray(d.slides) ? { ...d, slides: d.slides.map(s => ({ ...s })) } : d))
      : project.directions
  };
}

function imageHolders(p) {
  const out = [];
  const add = (obj, key) => { if (obj && typeof obj[key] === 'string' && DATA_IMG_RE.test(obj[key])) out.push({ obj, key }); };
  (p.slides || []).forEach(s => add(s, 'image'));
  (Array.isArray(p.directions) ? p.directions : []).forEach(d => (d?.slides || []).forEach(s => add(s, 'image')));
  add(p, 'brandLogo');
  return out;
}

/**
 * Prépare le fichier projet sous le plafond.
 * @param {object} project contenu à enregistrer (non modifié)
 * @param {{compress?: (dataUrl:string, maxDim:number, quality:number) => Promise<string>, maxBytes?: number}} opts
 * @returns {Promise<{ok:boolean, json:string, bytes:number, recompressed:number, error?:string}>}
 */
export async function fitProjectFile(project, { compress = null, maxBytes = MAX_PROJECT_BYTES } = {}) {
  let json = serializeProject(project);
  let bytes = byteSize(json);
  if (bytes <= maxBytes) return { ok: true, json, bytes, recompressed: 0 };
  if (typeof compress === 'function') {
    for (const [dim, q] of [[1400, 0.8], [1200, 0.72], [1000, 0.65], [800, 0.6]]) {
      const copy = cloneForImages(project);
      let n = 0;
      // Mêmes images, même résultat : une seule compression par image distincte
      const memo = new Map();
      for (const h of imageHolders(copy)) {
        const src = h.obj[h.key];
        if (!memo.has(src)) memo.set(src, await compress(src, dim, q));
        const out = memo.get(src);
        if (out && out !== src && out.length < src.length) { h.obj[h.key] = out; n++; }
      }
      json = serializeProject(copy);
      bytes = byteSize(json);
      if (bytes <= maxBytes) return { ok: true, json, bytes, recompressed: n };
    }
  }
  const mb = v => (v / 1048576).toFixed(1).replace('.', ',');
  return {
    ok: false, json: '', bytes, recompressed: 0,
    error: `Projet trop lourd pour être rouvert (${mb(bytes)} Mo, maximum ${mb(maxBytes)} Mo) : retirez des images ou des pages avant d’enregistrer.`
  };
}

/** Contrôle à l'ouverture : même plafond que l'enregistrement. */
export function checkProjectFileSize(size, maxBytes = MAX_PROJECT_BYTES) {
  if (size > maxBytes) {
    return `Fichier projet trop volumineux (${(size / 1048576).toFixed(1).replace('.', ',')} Mo, maximum ${(maxBytes / 1048576).toFixed(0)} Mo).`;
  }
  return null;
}
