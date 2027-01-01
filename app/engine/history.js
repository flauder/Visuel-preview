/* Historique global du Studio : Annuler / Rétablir (fonctions pures, testables sous Node).
 * Un état = les slides des trois directions (objets d'origine réutilisés, images jamais copiées :
 * les chaînes data: sont partagées par référence) + les réglages visuels du support
 * (univers, palette, habillage, paire de polices, taille des titres, format, direction active, slide active).
 * La proposition A/B/C et la forme sont portées par chaque slide (conceptChosen, kind). */

import { restoreDeckLists, createHistory } from './slideadd.js';

/** Réglages du support enregistrés avec chaque état. */
export const SETTINGS_KEYS = Object.freeze([
  'universeId', 'themeId', 'customPalette', 'visualStyle', 'fontStyle', 'bgTexture', 'corners', 'titleAlign', 'thread', 'imageTreatment',
  'fontPair', 'format', 'imagePreset'
]);

const copyVal = v => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

/** Listes de slides par direction (la direction active est `state.slides`). */
export function deckLists(state) {
  const dirs = Array.isArray(state?.directions) ? state.directions : [];
  if (!dirs.length) return [Array.isArray(state?.slides) ? state.slides : []];
  return dirs.map((d, i) => (i === state.activeDirection ? state.slides : (Array.isArray(d?.slides) ? d.slides : [])));
}

/* Copie légère d'une slide pour l'historique : propriétés recopiées, listes copiées, objets imbriqués partagés.
 * Le code du Studio ne modifie jamais un objet imbriqué en place (il le remplace : layout, imageMeta,
 * conceptChosen, analysis…) ; l'image (data URL) reste une référence partagée. Prise d'état en ~0,1 ms. */
function lightCopy(s) {
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const k of Object.keys(s)) {
    if (k === 'loading') continue;
    const v = s[k];
    out[k] = Array.isArray(v) ? v.slice() : v;
  }
  return out;
}

/** État complet du Studio (avant une action), avec son libellé (« changement d'univers »). */
export function captureState(state, label = '') {
  const lists = deckLists(state);
  const deck = { label, active: state.active, activeDirection: state.activeDirection, lists: lists.map(l => l.map(lightCopy)), refs: lists.map(l => l.slice()) };
  const settings = {};
  for (const k of SETTINGS_KEYS) if (state[k] !== undefined) settings[k] = copyVal(state[k]);
  return { ...deck, settings };
}

/**
 * Remet le Studio dans un état enregistré (mutation de `state`). Les objets slides d'origine sont réutilisés,
 * une image obtenue depuis l'état enregistré est conservée dans sa direction.
 * @returns {{ directionChanged: boolean, formatChanged: boolean, settingsChanged: string[] }}
 */
export function restoreState(state, snap) {
  const lists = restoreDeckLists(snap, deckLists(state));
  const prevDir = state.activeDirection;
  const prevFormat = state.format;
  const dirs = Array.isArray(state.directions) ? state.directions : [];
  if (dirs.length && lists.length === dirs.length) {
    dirs.forEach((d, i) => { if (d) d.slides = lists[i]; });
    const ad = Math.max(0, Math.min(dirs.length - 1, snap.activeDirection | 0));
    state.activeDirection = ad;
    state.slides = dirs[ad].slides;
  } else {
    state.slides = lists[0] || [];
    if (dirs[state.activeDirection]) dirs[state.activeDirection].slides = state.slides;
  }
  const changed = [];
  for (const [k, v] of Object.entries(snap.settings || {})) {
    if (JSON.stringify(state[k] ?? null) !== JSON.stringify(v ?? null)) changed.push(k);
    state[k] = copyVal(v);
  }
  state.active = Math.max(0, Math.min(state.slides.length - 1, snap.active | 0));
  return { directionChanged: prevDir !== state.activeDirection, formatChanged: prevFormat !== state.format, settingsChanged: changed };
}

/**
 * Piles Annuler / Rétablir plafonnées (40 états par défaut).
 * record(snap) : nouvel état avant une action (vide la pile Rétablir) ; drop() : l'action n'a rien changé.
 * undo(current) / redo(current) : renvoient l'état à restaurer ; `current` est l'état actuel, empilé de l'autre côté.
 */
export function createUndoRedo(limit = 40) {
  const undo = createHistory(limit);
  const redo = createHistory(limit);
  let clearedRedo = null;
  return {
    record(snap) {
      clearedRedo = [];
      let r;
      while ((r = redo.pop())) clearedRedo.unshift(r);
      return undo.push(snap);
    },
    drop() {
      const s = undo.pop();
      if (clearedRedo) { for (const r of clearedRedo) redo.push(r); clearedRedo = null; }
      return s;
    },
    undo(current) {
      const snap = undo.pop();
      if (!snap) return null;
      clearedRedo = null;
      if (current) redo.push({ ...current, label: snap.label });
      return snap;
    },
    redo(current) {
      const snap = redo.pop();
      if (!snap) return null;
      clearedRedo = null;
      if (current) undo.push({ ...current, label: snap.label });
      return snap;
    },
    peekUndo: () => undo.peek(),
    peekRedo: () => redo.peek(),
    clear() { undo.clear(); redo.clear(); clearedRedo = null; },
    get size() { return undo.size; },
    get redoSize() { return redo.size; }
  };
}
