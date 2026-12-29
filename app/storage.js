/* Local project persistence: localStorage metadata + content-addressed IndexedDB media store (C-01). */

const STORAGE_DB = 'studio-executif-media';
const STORAGE_STORE = 'images';
const STORAGE_STATE_KEY = 'studio.pwa.v5.state';
const STORAGE_IDB_PREFIX = '__idb__:';

function STORAGE_hashContent(str) {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(str.length / 256));
  for (let i = 0; i < str.length; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `img_${(h >>> 0).toString(36)}_${str.length}`;
}

function STORAGE_openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(STORAGE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORAGE_STORE)) db.createObjectStore(STORAGE_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

let STORAGE_writeQueue = Promise.resolve();

function STORAGE_enqueueWrite(task) {
  const next = STORAGE_writeQueue.then(task, task);
  STORAGE_writeQueue = next.catch(() => {});
  return next;
}

function STORAGE_tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORAGE_STORE, mode);
      const store = tx.objectStore(STORAGE_STORE);
      const res = fn(store);
      tx.oncomplete = () => resolve(res && 'result' in res ? res.result : true);
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    } catch (e) {
      reject(e);
    }
  });
}

export async function compressImageDataUrl(dataUrl, maxDim = 1400, quality = 0.85) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl;
  return new Promise(resolve => {
    const im = new Image();
    im.onload = () => {
      try {
        const nw = im.naturalWidth || im.width;
        const nh = im.naturalHeight || im.height;
        if (!nw || !nh) { resolve(dataUrl); return; }
        const scale = Math.min(1, maxDim / Math.max(nw, nh));
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d');
        if (!ctx) { resolve(dataUrl); return; }
        ctx.drawImage(im, 0, 0, w, h);
        const out = cv.toDataURL('image/jpeg', quality);
        cv.width = 0; cv.height = 0;
        resolve(out && out.length < dataUrl.length ? out : (scale < 1 ? out : dataUrl));
      } catch {
        resolve(dataUrl);
      }
    };
    im.onerror = () => resolve(dataUrl);
    im.src = dataUrl;
  });
}

export function clearStoredImages() {
  return STORAGE_enqueueWrite(async () => {
    const db = await STORAGE_openDb();
    if (!db) return;
    try {
      await STORAGE_tx(db, 'readwrite', store => store.clear());
    } catch {} finally {
      try { db.close(); } catch {}
    }
  });
}

/** Nouveau projet : métadonnées du projet (localStorage) et images (IndexedDB) effacées, APRÈS les
 * sauvegardes déjà en file (aucune écriture en cours ne peut faire réapparaître l'ancien projet). */
export function clearProjectState() {
  return STORAGE_enqueueWrite(async () => {
    try {
      localStorage.removeItem(STORAGE_STATE_KEY);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && /^studio\.pwa\.v\d+\.state$/.test(k)) localStorage.removeItem(k);
      }
    } catch { /* stockage indisponible */ }
    const db = await STORAGE_openDb();
    if (!db) return;
    try {
      await STORAGE_tx(db, 'readwrite', store => store.clear());
    } catch {} finally {
      try { db.close(); } catch {}
    }
  });
}

/**
 * Transactional, content-addressed save (C-01):
 * 1. Compute stable hash keys (`img_<hash>_<len>`).
 * 2. Write ONLY new images to IndexedDB (zero writes on text-only edits).
 * 3. Publish metadata referencing committed keys into localStorage.
 * 4. Delete orphaned IndexedDB keys ONLY after localStorage succeeds.
 * On any failure, the previous valid save remains completely intact.
 */
export function saveProjectState(stateSnap) {
  return STORAGE_enqueueWrite(async () => {
    const rawSlides = Array.isArray(stateSnap?.slides) ? stateSnap.slides : [];
    // Images de toutes les directions créatives (chaque direction a ses propres images)
    const rawDirs = Array.isArray(stateSnap?.directions) ? stateSnap.directions : [];
    const desiredImages = new Map();
    const keysOf = list => (Array.isArray(list) ? list : []).map(s => {
      if (typeof s?.image === 'string' && s.image.startsWith('data:image/')) {
        const key = STORAGE_hashContent(s.image);
        desiredImages.set(key, s.image);
        return key;
      }
      return null;
    });
    const slideKeys = keysOf(rawSlides);
    const dirKeys = rawDirs.map(d => (Array.isArray(d?.slides) ? keysOf(d.slides) : null));
    // Images momentanément illisibles (IndexedDB indisponible à la restauration) : leur référence est
    // réécrite telle quelle et la base n'est pas élaguée tant que la restauration reste incomplète.
    const pendingKeys = new Set();
    const pendingOf = s => (!(typeof s?.image === 'string' && s.image.startsWith('data:image/')) && typeof s?.pendingImageRef === 'string' && s.pendingImageRef ? s.pendingImageRef : null);
    [rawSlides, ...rawDirs.map(d => d?.slides)].forEach(list => (Array.isArray(list) ? list : []).forEach(s => { const k = pendingOf(s); if (k) pendingKeys.add(k); }));

    const hasImages = desiredImages.size > 0;
    const db = await STORAGE_openDb();
    let existingKeys = new Set();
    let writtenCount = 0;

    if (db) {
      try {
        const keys = await STORAGE_tx(db, 'readonly', store => store.getAllKeys());
        if (Array.isArray(keys)) existingKeys = new Set(keys.map(String));

        const toWrite = [];
        for (const [key, dataUrl] of desiredImages.entries()) {
          if (!existingKeys.has(key)) toWrite.push([key, dataUrl]);
        }
        if (toWrite.length) {
          await STORAGE_tx(db, 'readwrite', store => {
            for (const [key, dataUrl] of toWrite) store.put(dataUrl, key);
          });
          writtenCount = toWrite.length;
        }
      } catch (e) {
        try { db.close(); } catch {}
        return {
          ok: false,
          idb: false,
          stripped: false,
          writtenImages: 0,
          error: e?.message || 'Erreur IndexedDB lors de la sauvegarde des images.'
        };
      }
    } else if (hasImages) {
      return {
        ok: false,
        idb: false,
        stripped: false,
        writtenImages: 0,
        error: 'Stockage IndexedDB indisponible pour enregistrer les images.'
      };
    }

    const withRefs = (list, keys) => list.map((s, idx) => {
      const copy = { ...s };
      if (keys[idx]) copy.image = STORAGE_IDB_PREFIX + keys[idx];
      else if (pendingOf(s)) copy.image = STORAGE_IDB_PREFIX + s.pendingImageRef;
      delete copy.pendingImageRef;
      return copy;
    });
    const clone = {
      ...stateSnap,
      slides: withRefs(rawSlides, slideKeys)
    };
    if (rawDirs.length) {
      clone.directions = rawDirs.map((d, i) => (dirKeys[i] ? { ...d, slides: withRefs(d.slides, dirKeys[i]) } : d));
    }
    delete clone.restoreIncomplete;

    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(clone));
    } catch (e) {
      if (db) { try { db.close(); } catch {} }
      return {
        ok: false,
        idb: !!db,
        stripped: false,
        writtenImages: writtenCount,
        error: 'Stockage local saturé ou refusé : la sauvegarde précédente est conservée.'
      };
    }

    // Step 4: prune orphaned keys only after localStorage metadata succeeded
    if (db && !pendingKeys.size) {
      try {
        const orphans = [...existingKeys].filter(k => !desiredImages.has(k));
        if (orphans.length) {
          await STORAGE_tx(db, 'readwrite', store => {
            for (const k of orphans) store.delete(k);
          });
        }
      } catch {} finally {
        try { db.close(); } catch {}
      }
    } else if (db) {
      try { db.close(); } catch {}
    }

    return { ok: true, idb: !!db, stripped: false, writtenImages: writtenCount, pendingImages: pendingKeys.size };
  });
}

export async function loadProjectState() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_STATE_KEY) || 'null');
  } catch {
    return null;
  }
  if (!saved || !Array.isArray(saved.slides)) return saved;

  // Toutes les listes de slides : direction active (slides) et autres directions
  const lists = [saved.slides, ...(Array.isArray(saved.directions) ? saved.directions.map(d => (Array.isArray(d?.slides) ? d.slides : null)).filter(Boolean) : [])];
  const allSlides = lists.flat();
  const isRef = s => typeof s?.image === 'string' && s.image.startsWith(STORAGE_IDB_PREFIX);
  const needsIdb = allSlides.some(isRef);
  const hasInline = allSlides.some(s => typeof s?.image === 'string' && s.image.startsWith('data:image/'));

  let pending = 0;
  if (needsIdb) {
    // Une image momentanément illisible n'est jamais remplacée par une chaîne vide définitive :
    // sa référence est gardée (pendingImageRef) et réécrite par les sauvegardes suivantes.
    const markPending = s => { s.pendingImageRef = s.image.slice(STORAGE_IDB_PREFIX.length); s.image = ''; pending++; };
    const db = await STORAGE_openDb();
    if (db) {
      // Références dédupliquées, lues dans une seule transaction (C02)
      const keys = [...new Set(allSlides.filter(isRef).map(s => s.image.slice(STORAGE_IDB_PREFIX.length)))];
      let values = null;
      try {
        values = await new Promise((resolve, reject) => {
          const tx = db.transaction(STORAGE_STORE, 'readonly');
          const store = tx.objectStore(STORAGE_STORE);
          const reqs = keys.map(k => [k, store.get(k)]);
          // Résultats lus à la fin de la transaction (toutes les requêtes ont alors abouti)
          tx.oncomplete = () => resolve(new Map(reqs.map(([k, r]) => [k, r.result])));
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      } catch {
        values = null; // lecture impossible : toutes les références restent en attente
      } finally {
        try { db.close(); } catch {}
      }
      for (const s of allSlides) {
        if (!isRef(s)) continue;
        if (!values) { markPending(s); continue; }
        const val = values.get(s.image.slice(STORAGE_IDB_PREFIX.length));
        s.image = typeof val === 'string' ? val : ''; // clé absente de la base : image réellement manquante
      }
    } else {
      allSlides.forEach(s => { if (isRef(s)) markPending(s); });
    }
  }
  if (pending) saved.restoreIncomplete = pending;

  if (hasInline) {
    saveProjectState(saved).catch(() => {});
  }
  return saved;
}

/** Nouvelle tentative de lecture des images restées en attente (base de nouveau disponible).
 * @returns {Promise<number>} nombre d'images retrouvées */
export async function resolvePendingImages(lists = []) {
  const slides = lists.flatMap(l => (Array.isArray(l) ? l : [])).filter(s => s && !s.image && typeof s.pendingImageRef === 'string');
  if (!slides.length) return 0;
  const db = await STORAGE_openDb();
  if (!db) return 0;
  let n = 0;
  try {
    for (const s of slides) {
      let val;
      try { val = await STORAGE_tx(db, 'readonly', store => store.get(s.pendingImageRef)); } catch { continue; }
      if (typeof val === 'string') { s.image = val; delete s.pendingImageRef; n++; }
      else delete s.pendingImageRef; // absente de la base : rien à attendre
    }
  } finally {
    try { db.close(); } catch {}
  }
  return n;
}
