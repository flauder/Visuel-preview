/* Édition directe du texte sur la slide (Studio).
 * Survol : cadre fin sur la zone éditable, curseur texte. Clic : zone sélectionnée (Entrée pour modifier).
 * Double-clic ou Entrée : zone de saisie posée exactement sur le texte dessiné (même police, taille, couleur,
 * interligne, alignement, à l'échelle d'affichage), texte du canvas masqué dessous, rendu en direct pendant la frappe.
 * Échap annule, Entrée valide (Maj+Entrée : nouvelle ligne), clic ailleurs valide.
 * Les zones viennent du moteur de rendu (getHitRegions) : aucune position n'est devinée. */

import { getHitRegions } from './renderer.js';
import { regionAt, editorGeometry, getFieldValue, setFieldValue, isSingleLine, fieldLabel, editorText, editorValue } from './engine/hitregions.js';

const PLAINTEXT = (() => {
  try { const d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only'; } catch { return false; }
})();

/**
 * @param {object} api
 *   state, canvas, frame
 *   isActive()                    : Studio affiché et slide présente
 *   capture(label)                : état avant modification (historique)
 *   onLive(slide, idx, before)    : contenu modifié pendant la frappe (synchro des directions, panneau, rendu en direct masqué)
 *   onCommit(snap, slide, idx)    : modification validée (historique, miniature, sauvegarde, rendu définitif)
 *   onCancel(slide, idx)          : modification annulée (rendu définitif)
 *   snapshotContent(slide)        : instantané du contenu (pour la synchro des directions)
 *   canGrab(slide)                : la slide a une photo recadrable
 */
export function initDirectEdit(api) {
  const { state, canvas, frame } = api;
  const layer = document.createElement('div');
  layer.className = 'edit-layer';
  layer.setAttribute('aria-hidden', 'false');
  const hover = document.createElement('div');
  hover.className = 'edit-hover hidden';
  const sel = document.createElement('div');
  sel.className = 'edit-select hidden';
  const chip = document.createElement('span');
  chip.className = 'edit-chip';
  sel.append(chip);
  layer.append(hover, sel);
  frame.append(layer);

  let regions = [];
  let selectedId = null;
  let editing = null;

  const slideW = () => (state.format === '16:9' ? 1600 : 1080);
  const slideH = () => (state.format === '16:9' ? 900 : 1350);
  const scaleK = () => (canvas.clientWidth || 1) / slideW();
  const regionByKey = key => regions.find(r => r.key === key) || null;
  const curSlide = () => state.slides[state.active];

  function toSlide(ev) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: ((ev.clientX - r.left) / r.width) * slideW(), y: ((ev.clientY - r.top) / r.height) * slideH() };
  }
  function hitAt(ev) {
    if (!api.isActive()) return null;
    const p = toSlide(ev);
    return p ? regionAt(regions, p.x, p.y, 6) : null;
  }
  function placeBox(el, reg, pad = 6) {
    if (!reg) { el.classList.add('hidden'); return; }
    layer.classList.add('is-on');
    const k = scaleK();
    el.style.left = `${Math.round(reg.x * k - pad)}px`;
    el.style.top = `${Math.round(reg.y * k - pad)}px`;
    el.style.width = `${Math.round(reg.w * k + pad * 2)}px`;
    el.style.height = `${Math.round(reg.h * k + pad * 2)}px`;
    el.classList.remove('hidden');
  }
  function labelOf(id) { return fieldLabel(id, curSlide()?.kind); }
  /** Calque retiré du rendu quand il ne montre rien (ni survol, ni sélection, ni saisie). */
  function settle() {
    if (!editing && hover.classList.contains('hidden') && sel.classList.contains('hidden')) layer.classList.remove('is-on');
  }

  function select(key) {
    selectedId = key;
    const reg = key ? regionByKey(key) : null;
    if (!reg) { selectedId = null; sel.classList.add('hidden'); settle(); return; }
    hover.classList.add('hidden');
    chip.textContent = `${labelOf(reg.id).replace(/^./, c => c.toUpperCase())} · double-clic ou Entrée pour modifier`;
    placeBox(sel, reg, 7);
    sel.classList.toggle('chip-below', reg.y * scaleK() < 40);
  }
  function deselect() { select(null); }

  /* ---------- Zone de saisie ---------- */
  function styleEditor(el, reg) {
    const k = scaleK();
    const g = editorGeometry(reg, k);
    el.style.left = `${g.left}px`;
    el.style.top = `${g.top}px`;
    el.style.width = `${g.width + 1}px`;
    el.style.minHeight = `${Math.max(g.lineHeight, (reg.asc + reg.desc) * scaleK())}px`;
    el.style.font = `${reg.fontStyle === 'italic' ? 'italic ' : ''}${reg.weight} ${g.fontSize}px ${reg.family}`;
    el.style.lineHeight = `${g.lineHeight}px`;
    el.style.letterSpacing = `${g.letterSpacing}px`;
    el.style.color = reg.color;
    el.style.setProperty('--ed-color', reg.color);
    el.style.textAlign = reg.align;
    el.style.textTransform = reg.upper ? 'uppercase' : 'none';
    el.dataset.align = reg.align;
  }
  function readValue(el, id) {
    let v = (el.innerText || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
    if (v.endsWith('\n') && !(el.textContent || '').endsWith('\n')) v = v.slice(0, -1);
    if (editing?.soft) v = editorValue(v, true);
    return isSingleLine(id) ? v.replace(/\n+/g, ' ') : v;
  }

  function start(key) {
    const slide = curSlide();
    const reg = regionByKey(key) || regions.find(r => r.id === key) || null;
    if (!slide || !reg || editing) return false;
    const id = reg.id;
    hover.classList.add('hidden');
    sel.classList.add('hidden');
    const el = document.createElement('div');
    el.className = 'direct-editor';
    el.contentEditable = PLAINTEXT ? 'plaintext-only' : 'true';
    el.spellcheck = true;
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-multiline', String(!isSingleLine(id)));
    el.setAttribute('aria-label', `Modifier : ${labelOf(id)}`);
    const original = getFieldValue(slide, id);
    const shown = editorText(original, reg);
    const cut = shown.text.indexOf('\n');
    const accent = reg.groups > 1 && reg.groupColors?.[1] && reg.groupColors[1] !== reg.groupColors[0] && cut > 0;
    if (accent) {
      // Seconde phrase dans sa couleur, comme sur la slide
      const second = document.createElement('span');
      second.className = 'ed-accent';
      second.style.color = reg.groupColors[1];
      second.textContent = shown.text.slice(cut + 1);
      el.append(document.createTextNode(shown.text.slice(0, cut + 1)), second);
    } else {
      el.textContent = shown.text;
    }
    editing = { id, key: reg.key, slide, idx: state.active, original, soft: shown.soft, el, snap: api.capture(`modification sur la slide (${labelOf(id)})`), region: reg };
    styleEditor(el, reg);
    layer.append(el);
    layer.classList.add('is-editing', 'is-on');
    canvas.classList.add('is-editing');
    // Texte du canvas masqué dessous : la saisie le remplace à l'identique
    api.onLive(slide, editing.idx, null);
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(range);
    el.addEventListener('input', onInput);
    el.addEventListener('keydown', onKey);
    el.addEventListener('focusout', onBlur);
    el.addEventListener('paste', onPaste);
    return true;
  }
  function onInput() {
    if (!editing) return;
    const { slide, id, el, idx } = editing;
    const before = api.snapshotContent(slide);
    if (setFieldValue(slide, id, readValue(el, id))) api.onLive(slide, idx, before);
  }
  function onPaste(e) {
    // Texte brut uniquement (aucune mise en forme collée)
    if (PLAINTEXT) return;
    e.preventDefault();
    const t = e.clipboardData?.getData('text/plain') || '';
    document.execCommand('insertText', false, t);
  }
  function onKey(e) {
    if (!editing) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    // Ctrl Z sans aucune frappe dans la saisie (ex. juste après « Nouvelle slide ») : annule l'action précédente du Studio (U-08)
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z') && readValue(editing.el, editing.id) === editing.original && typeof api.undo === 'function') {
      e.preventDefault(); cancel(); api.undo(); return;
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); return; }
    if (e.key === 'Enter' && e.shiftKey && isSingleLine(editing.id)) { e.preventDefault(); return; }
    if (e.key === 'Tab') { e.preventDefault(); commit(); }
  }
  function onBlur() {
    // Clic ailleurs : la saisie est validée
    if (editing) setTimeout(() => { if (editing && document.activeElement !== editing.el) commit(); }, 0);
  }
  function close() {
    const ed = editing;
    editing = null;
    if (!ed) return null;
    ed.el.removeEventListener('focusout', onBlur);
    ed.el.remove();
    layer.classList.remove('is-editing');
    canvas.classList.remove('is-editing');
    settle();
    return ed;
  }
  function commit() {
    if (!editing) return;
    const ed = editing;
    // Dernière frappe éventuellement non lue (composition)
    const before = api.snapshotContent(ed.slide);
    if (setFieldValue(ed.slide, ed.id, readValue(ed.el, ed.id))) api.onLive(ed.slide, ed.idx, before);
    close();
    const changed = getFieldValue(ed.slide, ed.id) !== ed.original;
    api.onCommit(changed ? ed.snap : null, ed.slide, ed.idx, ed.id);
    selectedIdAfter(ed.key);
  }
  function cancel() {
    if (!editing) return;
    const ed = editing;
    const before = api.snapshotContent(ed.slide);
    const changed = setFieldValue(ed.slide, ed.id, ed.original);
    close();
    api.onCancel(ed.slide, ed.idx, changed ? before : null);
    selectedIdAfter(ed.key);
  }
  function selectedIdAfter(id) {
    // La zone reste sélectionnée après la saisie (Entrée pour la reprendre)
    selectedId = id;
  }

  /** Après chaque rendu de la slide affichée : zones à jour, saisie et cadres repositionnés. */
  function refresh() {
    regions = getHitRegions(canvas);
    if (editing) {
      const reg = regionByKey(editing.key) || regions.find(r => r.id === editing.id);
      if (reg) { editing.region = reg; styleEditor(editing.el, reg); }
    } else if (selectedId) {
      if (regionByKey(selectedId)) select(selectedId); else deselect();
    }
  }

  /* ---------- Pointeur ---------- */
  canvas.addEventListener('pointermove', ev => {
    if (editing || ev.buttons) return;
    const reg = hitAt(ev);
    if (reg && reg.key !== selectedId) placeBox(hover, reg, 5);
    else hover.classList.add('hidden');
    canvas.classList.toggle('cur-text', !!reg);
    canvas.classList.toggle('cur-grab', !reg && !!api.canGrab(curSlide()));
    const tip = reg ? `${labelOf(reg.id).replace(/^./, c => c.toUpperCase())} : double-cliquer pour modifier` : '';
    if (canvas.title !== tip) canvas.title = tip;
    settle();
  });
  canvas.addEventListener('pointerleave', () => { hover.classList.add('hidden'); settle(); });
  // Clic hors de la slide : la zone sélectionnée est désélectionnée
  document.addEventListener('pointerdown', e => {
    if (!editing && selectedId && e.target !== canvas && !layer.contains(e.target)) deselect();
  }, true);
  canvas.addEventListener('click', ev => {
    if (editing) return;
    const reg = hitAt(ev);
    if (reg) select(reg.key); else deselect();
  });
  canvas.addEventListener('dblclick', ev => {
    const reg = hitAt(ev);
    if (!reg) return;
    ev.preventDefault();
    start(reg.key);
  });

  let trackedSlide = null;
  return {
    /** Slide affichée : une saisie sur une autre slide est validée, la sélection est retirée. */
    track(slide) {
      if (editing && editing.slide !== slide) commit();
      if (trackedSlide !== slide) { deselect(); hover.classList.add('hidden'); settle(); }
      trackedSlide = slide;
    },
    hitAt,
    refresh,
    start,
    commit,
    cancel,
    deselect,
    /** Champ masqué pour un rendu de cette slide (saisie en cours). */
    hideFieldFor(slide) { return editing && editing.slide === slide ? editing.id : null; },
    isEditing: () => !!editing,
    selectedId: () => selectedId,
    regions: () => regions,
    /** Entrée sur une zone sélectionnée (hors champ de saisie). */
    editSelected() { return selectedId ? start(selectedId) : false; },
    /** Slide changée, format changé : saisie validée, sélection retirée. */
    reset() { if (editing) commit(); deselect(); hover.classList.add('hidden'); settle(); }
  };
}
