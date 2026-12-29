/* Interface d'import (écran Brief) et galerie d'images (Studio).
 * Tout est extrait localement (app/imports.js) : aucun envoi, aucune IA. */

import { processFile, listImports, saveImport, deleteImport, clearImportsStore, galleryOf, kindOfFile, ACCEPT_ATTR, MAX_IMPORTS } from './imports.js';
import { analyzeColumn, dataBlockHeader, buildDataBlock, upsertBlock, splitDataBlocks, insertDataSlides } from './engine/tabular.js';
import { assignPhotos } from './engine/photo.js';
import { MAX_IMPORTED_SLIDES } from './engine/normalize.js';

const TYPE_LABEL = { image: 'Photo', heic: 'Photo', pdf: 'PDF', xlsx: 'Excel', csv: 'CSV', xls: 'Excel', other: 'Fichier' };
const TYPE_ICON = { image: 'image', heic: 'image', pdf: 'file-text', xlsx: 'file-spreadsheet', csv: 'file-spreadsheet', xls: 'file-spreadsheet', other: 'file-up' };
const CHART_LABEL = { line: 'Courbe', bar: 'Barres', donut: 'Anneau' };

let D = null;           // dépendances fournies par main.js
let records = [];       // fichiers importés (persistés dans IndexedDB)
const pending = new Map(); // id provisoire → nom, pendant la lecture
let importEpoch = 0;     // incrémenté par « Nouveau projet » : une lecture en cours est alors abandonnée

const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const el = id => document.getElementById(id);

/* ---------- Tableaux : sélection et analyses ---------- */

function currentTable(rec) {
  const sel = rec.table.selection;
  const sheet = rec.table.sheets[sel.sheet] || rec.table.sheets[0];
  return sheet?.tables[sel.table] || sheet?.tables[0] || null;
}

/** Analyses des colonnes choisies : slides et lignes de brief, recalculées à chaque changement. */
export function tableAnalyses(rec) {
  const t = currentTable(rec);
  if (!t) return [];
  const sel = rec.table.selection;
  return (sel.valueCols || []).map(vc => analyzeColumn(t, { labelCol: sel.labelCol, valueCol: vc })).filter(Boolean);
}

function tableBlock(rec) {
  const t = currentTable(rec);
  const analyses = tableAnalyses(rec);
  if (!t || !analyses.length) return { header: '', block: '' };
  const header = dataBlockHeader(rec.name, t);
  return { header, block: buildDataBlock(header, analyses.flatMap(a => a.briefLines)) };
}

/** Met à jour le bloc « Données importées » du brief (remplace l'ancien, sans toucher au reste). */
function syncTableBrief(rec) {
  const brief = D.getIdea();
  const { header, block } = rec.table.useInDeck ? tableBlock(rec) : { header: '', block: '' };
  const old = rec.table.header || '';
  // Remplacement sur place : l'ordre des blocs dans le brief (et donc des slides) ne bouge pas
  const hasOld = old && brief.split('\n').some(l => l.trim() === old);
  D.setIdea(hasOld ? upsertBlock(brief, old, block) : (header ? upsertBlock(brief, header, block) : brief));
  rec.table.header = header;
}

/* ---------- PDF : brief ---------- */

function insertPdfBrief(rec) {
  const text = rec.pdf?.brief || '';
  if (!text) return;
  const cur = D.getIdea().trim();
  if (cur.includes(text)) return;
  // Brief vide : le texte du PDF le remplace ; sinon il s'ajoute à la suite
  const { text: free } = splitDataBlocks(cur);
  if (!free) D.setIdea(cur ? `${text}\n\n${cur}` : text);
  else D.setIdea(`${cur}\n\n${text}`);
}

/* ---------- Liste des fichiers (écran Brief) ---------- */

function chip(text, cls = '') { return `<span class="src-chip ${cls}">${esc(text)}</span>`; }

function cardBody(rec) {
  if (rec.status === 'error') return `<p class="src-error">${esc(rec.error)}</p>`;
  if (rec.type === 'image' || rec.type === 'heic') {
    const im = rec.image;
    const sw = (im.colors || []).map(c => `<span class="src-swatch" data-color="${esc(c)}" title="${esc(c)}"></span>`).join('');
    const flags = [im.blurry ? chip('Floue', 'warn') : chip('Nette', 'ok'), im.textLikely ? chip('Texte probable') : ''].join('');
    return `<p class="src-sum">${esc(rec.summary)}</p><div class="src-row">${sw ? `<span class="src-swatches" aria-label="Couleurs dominantes">${sw}</span>` : ''}${flags}</div>`;
  }
  if (rec.type === 'pdf') {
    const p = rec.pdf;
    const figs = (p.figures || []).slice(0, 5).map(f => `<span class="src-fig" title="${esc(f.label)}"><b>${esc(f.value)}</b></span>`).join('');
    const imgs = (p.images || []).length ? ` · ${p.images.length} image${p.images.length > 1 ? 's' : ''} dans la galerie` : '';
    // Lecture limitée aux premières pages : dit explicitement ce qui n'a pas été lu
    const cut = p.readPages && p.pages > p.readPages
      ? `<p class="src-warn" role="alert">${esc(`${p.readPages} pages analysées sur ${p.pages} : les pages ${p.readPages + 1} à ${p.pages} (dont une éventuelle conclusion) ne sont pas lues. Pour les analyser, enregistrez ces pages dans un PDF séparé et importez-le.`)}</p>` : '';
    const skipped = p.skippedImages ? `<p class="src-warn">${esc(`${p.skippedImages} image${p.skippedImages > 1 ? 's' : ''} trop grande${p.skippedImages > 1 ? 's' : ''} ignorée${p.skippedImages > 1 ? 's' : ''} (mémoire du navigateur préservée).`)}</p>` : '';
    return `<p class="src-sum">${esc(rec.summary)}</p>${cut}${skipped}
      ${p.title ? `<p class="src-title">« ${esc(p.title)} »</p>` : ''}
      ${figs ? `<div class="src-row src-figs">${figs}</div>` : ''}
      <div class="src-actions"><button type="button" class="src-link" data-act="pdf-brief" data-id="${esc(rec.id)}">Remettre le résumé dans le brief</button><span class="src-hint">${p.scanned ? 'Texte rare : PDF scanné, aucune lecture d’image (OCR) n’est faite.' : `Brief construit à partir du texte du PDF${imgs}.`}</span></div>`;
  }
  if (rec.type === 'xlsx' || rec.type === 'csv') {
    const tb = rec.table;
    const sel = tb.selection;
    const t = currentTable(rec);
    const sheetOpts = tb.sheets.map((s, i) => `<option value="${i}"${i === sel.sheet ? ' selected' : ''}>${esc(s.name || 'Feuille')}</option>`).join('');
    const tables = tb.sheets[sel.sheet]?.tables || [];
    const tableOpts = tables.map((x, i) => `<option value="${i}"${i === sel.table ? ' selected' : ''}>${esc(x.title || `Tableau ${i + 1}`)} · ${x.rows.length} lignes</option>`).join('');
    const cols = (t?.columns || []).map((c, i) => (c.type === 'number' && i !== sel.labelCol
      ? `<button type="button" class="src-col" data-act="col" data-id="${esc(rec.id)}" data-col="${i}" aria-pressed="${sel.valueCols.includes(i)}">${esc(c.name)}</button>` : '')).join('');
    const analyses = tableAnalyses(rec);
    const facts = analyses.flatMap(a => a.facts.slice(0, 2).map(f => `<span class="src-fig" title="${esc(f.label)}"><b>${esc(f.value)}</b><small>${esc(f.label)}</small></span>`)).slice(0, 4).join('');
    const charts = analyses.map(a => `${CHART_LABEL[a.chart]} · ${esc(a.column.name)}`).join(' · ');
    const nSlides = analyses.reduce((n, a) => n + a.slides.length, 0);
    // Avertissements visibles avant toute exploitation : lecture tronquée, unités mêlées
    const warns = [...new Set([
      ...(t?.truncated ? [t.truncatedRows && t.maxRows ? `Fichier tronqué : seules les ${Number(t.maxRows).toLocaleString('fr-FR')} premières lignes ont été lues. Totaux et moyennes sont partiels.` : 'Fichier tronqué : colonnes au-delà de la limite non lues.'] : []),
      ...analyses.flatMap(a => a.warnings || []).filter(w => !/^Fichier tronqué/.test(w))
    ])];
    const warnHtml = warns.map(w => `<p class="src-warn" role="alert">${esc(w)}</p>`).join('');
    return `<p class="src-sum">${esc(rec.summary)}</p>${warnHtml}
      <div class="src-selects">
        ${tb.sheets.length > 1 || rec.type === 'xlsx' ? `<label class="src-sel"><span>Feuille</span><select class="txt select-compact" data-act="sheet" data-id="${esc(rec.id)}">${sheetOpts}</select></label>` : ''}
        ${tables.length > 1 ? `<label class="src-sel"><span>Tableau</span><select class="txt select-compact" data-act="table" data-id="${esc(rec.id)}">${tableOpts}</select></label>` : ''}
      </div>
      ${cols ? `<div class="src-cols" role="group" aria-label="Colonnes à présenter">${cols}</div>` : ''}
      ${facts ? `<div class="src-row src-figs">${facts}</div>` : ''}
      <div class="src-actions">
        <label class="src-check"><input type="checkbox" data-act="use" data-id="${esc(rec.id)}"${tb.useInDeck ? ' checked' : ''}> Ajouter ${nSlides} slide${nSlides > 1 ? 's' : ''} au support${charts ? ` <span class="src-hint">(${charts})</span>` : ''}</label>
        ${D.hasDeck() && nSlides ? `<button type="button" class="src-link" data-act="insert" data-id="${esc(rec.id)}">Insérer maintenant dans le support</button>` : ''}
      </div>`;
  }
  return '';
}

function thumbOf(rec) {
  const src = rec.type === 'image' || rec.type === 'heic' ? rec.image?.thumb : rec.thumb;
  if (src && /^data:image\//.test(src)) return `<img src="${src}" alt="">`;
  return `<span class="src-ico" data-icon="${TYPE_ICON[rec.type] || 'file-up'}" aria-hidden="true"></span>`;
}

export function renderSourceList() {
  const list = el('src-list');
  if (!list) return;
  const items = records.map(rec => `
    <li class="src-item${rec.status === 'error' ? ' is-error' : ''}${(rec.type === 'image' || rec.type === 'heic') && rec.status === 'ok' ? ' is-photo' : ''}" data-id="${esc(rec.id)}">
      <div class="src-thumb${rec.type === 'pdf' && rec.thumb ? ' is-page' : ''}">${thumbOf(rec)}</div>
      <div class="src-main">
        <div class="src-head"><strong class="src-name" title="${esc(rec.name)}">${esc(rec.name)}</strong><span class="src-type">${TYPE_LABEL[rec.type] || 'Fichier'}</span></div>
        ${cardBody(rec)}
      </div>
      <button type="button" class="src-del" data-act="del" data-id="${esc(rec.id)}" aria-label="Retirer ${esc(rec.name)}" title="Retirer" data-icon="x"></button>
    </li>`);
  for (const [id, name] of pending) {
    items.push(`<li class="src-item is-busy" data-id="${esc(id)}"><div class="src-thumb"><span class="src-spin" aria-hidden="true"></span></div><div class="src-main"><div class="src-head"><strong class="src-name">${esc(name)}</strong></div><p class="src-sum" data-progress="${esc(id)}">Lecture locale…</p></div></li>`);
  }
  list.innerHTML = items.join('');
  list.classList.toggle('hidden', !items.length);
  list.querySelectorAll('.src-swatch').forEach(s => { s.style.background = s.dataset.color; });
  el('sources')?.classList.toggle('has-files', items.length > 0);
  el('src-foot')?.classList.toggle('hidden', !records.length);
}

/* ---------- Ajout de fichiers ---------- */

async function addFiles(fileList) {
  let files = [...(fileList || [])];
  if (!files.length) return;
  // Plafond du nombre de fichiers conservés : les suivants sont refusés avec un message clair
  const room = Math.max(0, MAX_IMPORTS - records.length - pending.size);
  const refused = files.length - room;
  if (refused > 0) {
    files = files.slice(0, room);
    D.setStatus('stage1-status', `${MAX_IMPORTS} fichiers au maximum : ${refused} fichier${refused > 1 ? 's' : ''} non ajouté${refused > 1 ? 's' : ''}. Retirez-en d’abord (« Tout retirer »).`, 'err');
    if (!files.length) return;
  }
  const jobs = files.map(f => ({ f, tmp: `tmp_${Math.random().toString(36).slice(2)}` }));
  jobs.forEach(j => pending.set(j.tmp, j.f.name));
  renderSourceList();
  let briefChanged = false;
  const epoch = importEpoch;
  // Lecture une par une : le navigateur reste fluide, l'ordre d'ajout est conservé
  for (const { f, tmp } of jobs) {
    const rec = await processFile(f, {
      onProgress: msg => { const p = document.querySelector(`[data-progress="${tmp}"]`); if (p) p.textContent = msg; }
    });
    pending.delete(tmp);
    // Projet remis à zéro pendant la lecture : le fichier n'est ni gardé ni enregistré
    if (epoch !== importEpoch) return;
    records.push(rec);
    if (rec.status === 'ok') {
      if (rec.type === 'pdf' && !rec.pdf.scanned) { insertPdfBrief(rec); briefChanged = true; }
      if (rec.table) { syncTableBrief(rec); briefChanged = true; }
    }
    await saveImport(rec);
    if (epoch !== importEpoch) { await deleteImport(rec.id); return; }
    renderSourceList();
  }
  renderGallery();
  const ok = records.filter(r => r.status === 'ok').length;
  if (refused > 0) return;
  D.setStatus('stage1-status', briefChanged ? 'Fichiers lus sur votre ordinateur. Relisez le brief, puis lancez l’analyse.' : (ok ? 'Fichiers lus sur votre ordinateur.' : ''), briefChanged ? 'ok' : '');
}

async function removeRecord(id) {
  const rec = records.find(r => r.id === id);
  if (!rec) return;
  if (rec.table?.header) D.setIdea(upsertBlock(D.getIdea(), rec.table.header, ''));
  records = records.filter(r => r.id !== id);
  await deleteImport(id);
  renderSourceList();
  renderGallery();
}

/** Nouveau projet : liste, galerie, lectures en cours et base IndexedDB vidées, sans toucher au brief ni au statut. */
export async function resetImports() {
  importEpoch++;
  records = [];
  pending.clear();
  await clearImportsStore();
  renderSourceList();
  renderGallery();
}

/** Retire tous les fichiers importés (liste, galerie, IndexedDB, blocs de données du brief). */
export async function clearAllImports() {
  let brief = D.getIdea();
  for (const rec of records) if (rec.table?.header) brief = upsertBlock(brief, rec.table.header, '');
  if (brief !== D.getIdea()) D.setIdea(brief);
  const ids = records.map(r => r.id);
  records = [];
  for (const id of ids) await deleteImport(id);
  renderSourceList();
  renderGallery();
  D.setStatus('stage1-status', ids.length ? `${ids.length} fichier${ids.length > 1 ? 's' : ''} retiré${ids.length > 1 ? 's' : ''}.` : '', 'ok');
}

async function onListAction(e) {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const rec = records.find(r => r.id === t.dataset.id);
  if (!rec) return;
  const act = t.dataset.act;
  if (act === 'del') { await removeRecord(rec.id); return; }
  if (act === 'pdf-brief') { insertPdfBrief(rec); D.setStatus('stage1-status', 'Résumé du PDF ajouté au brief.', 'ok'); return; }
  if (!rec.table) return;
  const sel = rec.table.selection;
  if (act === 'col' && e.type === 'click') {
    const c = Number(t.dataset.col);
    sel.valueCols = sel.valueCols.includes(c) ? sel.valueCols.filter(x => x !== c) : [...sel.valueCols, c].sort((a, b) => a - b);
  } else if (act === 'sheet' && e.type === 'change') {
    sel.sheet = Number(t.value); sel.table = 0; resetColumns(rec);
  } else if (act === 'table' && e.type === 'change') {
    sel.table = Number(t.value); resetColumns(rec);
  } else if (act === 'use' && e.type === 'change') {
    rec.table.useInDeck = t.checked;
  } else if (act === 'insert' && e.type === 'click') {
    const slides = tableAnalyses(rec).flatMap(a => a.slides);
    const n = D.insertSlidesNow(slides);
    const left = slides.length - n;
    D.setStatus('stage1-status', `${n} slide${n > 1 ? 's' : ''} de données insérée${n > 1 ? 's' : ''} dans les trois directions.${left > 0 ? ` ${left} non insérée${left > 1 ? 's' : ''} : limite de ${MAX_IMPORTED_SLIDES} pages.` : ''}`, left > 0 ? 'err' : 'ok');
    return;
  } else return;
  syncTableBrief(rec);
  await saveImport(rec);
  renderSourceList();
}

function resetColumns(rec) {
  const t = currentTable(rec);
  const cols = t?.columns || [];
  let labelCol = cols.findIndex(c => c.temporal);
  if (labelCol < 0) labelCol = cols.findIndex(c => c.type !== 'number');
  const first = cols.findIndex((c, i) => c.type === 'number' && i !== labelCol);
  rec.table.selection.labelCol = labelCol;
  rec.table.selection.valueCols = first >= 0 ? [first] : [];
}

/* ---------- Analyse : données et photos ---------- */

/** Texte à analyser (sans les blocs de données) et slides de données correspondantes. */
export function prepareAnalysis(idea) {
  const { text, headers } = splitDataBlocks(idea);
  const dataSlides = [];
  const titles = [];
  for (const h of headers) {
    const rec = records.find(r => r.table?.header === h && r.table.useInDeck);
    if (!rec) continue;
    const analyses = tableAnalyses(rec);
    analyses.forEach(a => dataSlides.push(...a.slides));
    const t = currentTable(rec);
    if (t?.title) titles.push(t.title);
    else if (analyses[0]) titles.push(analyses[0].slides[0].title);
  }
  // Brief composé uniquement de données : un sujet minimal tiré des fichiers (aucun chiffre inventé)
  const fallback = !text && dataSlides.length ? titles.filter(Boolean).join('\n') || 'Vos données' : '';
  return { text: text || fallback, dataSlides };
}

export function withDataSlides(slides, dataSlides, normalize, directionId = '', max = MAX_IMPORTED_SLIDES) {
  if (!dataSlides.length) return slides;
  // Limite commune de pages : un deck plus long ne pourrait plus être rouvert
  const room = Math.max(0, max - (slides?.length || 0));
  const prepared = dataSlides.slice(0, room).map(s => normalize({ ...s, ...(directionId ? { directionId } : {}) }));
  return insertDataSlides(slides, prepared);
}

/** Place les photos importées sur les slides photo (direction active), sans IA.
 * Les images choisies par l'utilisateur sont conservées ; une photo déjà posée n'est pas reprise. */
export function placePhotos(slides, { format = '4:5' } = {}) {
  const used = new Set(slides.map(s => s?.imageMeta?.importId).filter(Boolean));
  const photos = galleryOf(records).filter(p => p.from === 'photo' && !used.has(p.id));
  if (!photos.length) return 0;
  const plan = assignPhotos(slides, photos.map(p => ({ id: p.id, name: p.name, width: p.width, height: p.height, blurry: p.blurry, order: p.order })), { format, lexicon: D.getLexicon() });
  for (const { slideIndex, photoId } of plan) applyImage(slides[slideIndex], photos.find(x => x.id === photoId));
  return plan.length;
}

function applyImage(slide, p) {
  slide.image = p.dataUrl;
  slide.imageMeta = { source: 'upload', creator: '', license: 'Personnel', sourceUrl: '', score: 1, verified: true, chosenBy: 'user', importId: p.id };
  if (p.focal) slide.layout = { ...(slide.layout || {}), focal: { fx: p.focal.fx, fy: p.focal.fy }, chosenBy: 'auto' };
}

/* ---------- Galerie (Studio › Image) ---------- */

export function renderGallery() {
  const wrap = el('gallery-wrap');
  const grid = el('gallery');
  if (!wrap || !grid) return;
  const items = galleryOf(records);
  wrap.classList.toggle('hidden', !items.length);
  const activeId = D.activeSlide()?.imageMeta?.importId || '';
  grid.innerHTML = items.map(p => `
    <button type="button" class="gal-item${p.id === activeId ? ' is-on' : ''}" data-gal="${esc(p.id)}" title="${esc(p.name)} · ${p.width} × ${p.height}${p.blurry ? ' · floue' : ''}${p.textLikely ? ' · texte probable' : ''}" aria-label="Placer ${esc(p.name)} sur la slide active">
      <img src="${p.thumb}" alt="">
      <span class="gal-flags">${p.blurry ? '<i class="gal-flag warn">Floue</i>' : ''}${p.textLikely ? '<i class="gal-flag">Texte</i>' : ''}${p.from === 'pdf' ? '<i class="gal-flag">PDF</i>' : ''}</span>
    </button>`).join('');
  const nPhotos = items.filter(p => p.from === 'photo').length;
  const btn = el('btn-place-photos');
  if (btn) btn.disabled = !nPhotos;
}

async function onGalleryClick(e) {
  const b = e.target.closest('[data-gal]');
  if (!b) return;
  const p = galleryOf(records).find(x => x.id === b.dataset.gal);
  const slide = D.activeSlide();
  if (!p || !slide) return;
  if (!D.ensureImageKind(slide)) return;
  applyImage(slide, p);
  await D.afterImageChange([D.activeIndex()]);
  renderGallery();
  D.setStatus('stage3-status', `${p.name} placée sur la slide ${D.activeIndex() + 1}.`, 'ok');
}

async function onPlacePhotos() {
  const slides = D.slides();
  const before = slides.map(s => s.image);
  const n = placePhotos(slides, { format: D.format() });
  const changed = slides.map((s, i) => (s.image !== before[i] ? i : -1)).filter(i => i >= 0);
  await D.afterImageChange(changed);
  renderGallery();
  D.setStatus('stage3-status', n ? `${n} photo${n > 1 ? 's' : ''} répartie${n > 1 ? 's' : ''} sur les slides photo (sens du nom de fichier, cadre, netteté).` : 'Aucune slide photo libre : vos images restent dans la galerie.', n ? 'ok' : '');
}

/* ---------- Initialisation ---------- */

export async function initImports(deps) {
  D = deps;
  const input = el('file-sources');
  if (input) input.setAttribute('accept', ACCEPT_ATTR);
  el('btn-add-files')?.addEventListener('click', () => input?.click());
  input?.addEventListener('change', () => { const f = input.files; addFiles(f).finally(() => { input.value = ''; }); });
  const zone = el('dropzone');
  const page = el('stage-1');
  let depth = 0;
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  page?.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); depth++; zone?.classList.add('is-over'); });
  page?.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  page?.addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) zone?.classList.remove('is-over'); });
  page?.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; zone?.classList.remove('is-over');
    addFiles(e.dataTransfer.files);
  });
  const list = el('src-list');
  list?.addEventListener('click', onListAction);
  list?.addEventListener('change', onListAction);
  el('gallery')?.addEventListener('click', onGalleryClick);
  el('btn-place-photos')?.addEventListener('click', onPlacePhotos);
  el('btn-src-clear')?.addEventListener('click', () => {
    if (!records.length) return;
    if (typeof confirm === 'function' && !confirm(`Retirer les ${records.length} fichiers importés ?`)) return;
    clearAllImports();
  });
  // Au démarrage, au plus MAX_IMPORTS fichiers (les plus récents) sont gardés en mémoire
  const all = await listImports();
  records = all.slice(-MAX_IMPORTS);
  renderSourceList();
  renderGallery();
}

export { kindOfFile };
