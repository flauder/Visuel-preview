/* Studio : insertion rapide d'une slide par forme, optimisation de la slide affichée, contrôle de tout le support.
 * Tout s'applique en un clic, avec aperçu au survol et annulation (Ctrl+Z). Aucun style inline (CSP stricte) :
 * seules des propriétés element.style sont posées en JS pour le positionnement. */
import { optimizeSlide, auditDeck } from './engine/slideoptim.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const INSERT_KINDS = [
  ['typo', 'Texte', 'type', 'T'],
  ['photo-round', 'Image et texte', 'image', 'I'],
  ['metrics', 'Chiffres clés', 'gauge', 'C'],
  ['split', 'Avant / après', 'layers', 'A'],
  ['pillars', 'Piliers', 'layout-grid', 'P'],
  ['timeline', 'Étapes', 'route', 'E'],
  ['quote', 'Citation', 'message-circle', 'Q'],
  ['bar', 'Graphique', 'chart-column', 'G'],
  ['duplicate', 'Dupliquer la slide', 'copy', 'D']
];

/**
 * @param {object} o
 *  getSlides(), getActive(), isActive()
 *  renderSmall(canvas, slide, index, total) : aperçu réduit
 *  preview(slide|null) : dessine une variante sur la slide centrale (null = retour à l'état réel)
 *  applySuggestion(index, suggestion) : applique (annulable)
 *  applyKind(index, kind) : change la forme d'une slide (annulable)
 *  applyMany(list) : applique une liste de corrections en une seule annulation
 *  insert(at, kind) : insère une slide de cette forme ('duplicate' = copie de la slide active)
 *  goTo(index)
 */
export function initOptimUI(o) {
  const $ = id => document.getElementById(id);
  const optBtn = $('btn-optimize');
  const optBadge = $('optimize-badge');
  const optPanel = $('optim-panel');
  const auditBtn = $('btn-deck-audit');
  const auditBadge = $('audit-badge');
  const auditPanel = $('audit-panel');
  const picker = $('insert-picker');
  let currentSugs = [];
  let currentAudit = [];
  let pickAt = -1;
  let previewing = false;

  /* ---------- Insertion par forme ---------- */
  picker.innerHTML = `<p class="ip-title">Ajouter une slide</p><div class="ip-grid">${INSERT_KINDS.map(([k, l, ic, key]) => `<button type="button" class="ip-item" data-kind="${k}" data-icon="${ic}" role="menuitem"><span>${esc(l)}</span><kbd>${key}</kbd></button>`).join('')}</div><p class="ip-hint">Entrée : texte · lettre : forme · Échap : fermer</p>`;
  function openPicker(at, rect) {
    pickAt = at;
    picker.classList.remove('hidden');
    const w = picker.offsetWidth || 300;
    const h = picker.offsetHeight || 260;
    const x = Math.min(window.innerWidth - w - 12, Math.max(12, (rect?.right ?? 240) + 8));
    const y = Math.min(window.innerHeight - h - 12, Math.max(12, (rect?.top ?? 200) - 20));
    picker.style.left = `${Math.round(x)}px`;
    picker.style.top = `${Math.round(y)}px`;
    picker.querySelector('.ip-item')?.focus();
  }
  function closePicker() { picker.classList.add('hidden'); pickAt = -1; }
  function pick(kind) {
    const at = pickAt;
    closePicker();
    if (at >= 0) o.insert(at, kind);
  }
  picker.addEventListener('click', e => { const b = e.target.closest('.ip-item'); if (b) pick(b.dataset.kind); });
  picker.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closePicker(); return; }
    const items = [...picker.querySelectorAll('.ip-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); items[(i + 1) % items.length].focus(); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); return; }
    if (e.key === 'Enter') return; // le bouton focalisé s'active seul
    const hit = INSERT_KINDS.find(x => x[3].toLowerCase() === e.key.toLowerCase());
    if (hit && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); pick(hit[0]); }
  });
  document.addEventListener('pointerdown', e => {
    if (!picker.classList.contains('hidden') && !picker.contains(e.target) && !e.target.closest('.thumb-insert, #btn-rail-add')) closePicker();
    if (!optPanel.classList.contains('hidden') && !optPanel.contains(e.target) && !optBtn.contains(e.target)) closeOptim();
    if (!auditPanel.classList.contains('hidden') && !auditPanel.contains(e.target) && !auditBtn.contains(e.target)) closeAudit();
  }, true);

  /* ---------- Bandeau de forme après un ajout (aucun clic de plus pour une slide de texte) ---------- */
  const strip = document.createElement('div');
  strip.className = 'form-strip hidden';
  strip.setAttribute('role', 'toolbar');
  strip.setAttribute('aria-label', 'Forme de la nouvelle slide');
  strip.innerHTML = `<span class="fs-label">Forme</span>${INSERT_KINDS.filter(x => x[0] !== 'duplicate').map(([k, l, ic]) => `<button type="button" class="fs-item" data-kind="${k}" data-icon="${ic}" title="${esc(l)}">${esc(l)}</button>`).join('')}`;
  document.body.append(strip);
  let stripAt = -1;
  let stripTimer = 0;
  function hideStrip() { strip.classList.add('hidden'); stripAt = -1; clearTimeout(stripTimer); }
  function showStrip(at) {
    stripAt = at;
    const thumb = document.querySelectorAll('#thumbs .thumb')[at];
    const r = thumb?.getBoundingClientRect();
    strip.classList.remove('hidden');
    strip.querySelectorAll('.fs-item').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === (o.getSlides()[at]?.kind || 'typo'))));
    strip.style.left = `${Math.round((r?.right ?? 240) + 10)}px`;
    strip.style.top = `${Math.round(Math.min(window.innerHeight - strip.offsetHeight - 12, Math.max(12, (r?.top ?? 200))))}px`;
    clearTimeout(stripTimer);
    stripTimer = setTimeout(hideStrip, 12000);
  }
  strip.addEventListener('pointerdown', e => e.preventDefault()); // garde la saisie du titre active
  strip.addEventListener('click', async e => {
    const b = e.target.closest('.fs-item');
    if (!b || stripAt < 0) return;
    const at = stripAt;
    await o.retype(at, b.dataset.kind);
    showStrip(at);
  });
  document.addEventListener('pointerdown', e => {
    if (!strip.classList.contains('hidden') && !strip.contains(e.target) && !e.target.closest('#slide-canvas, .direct-editor')) hideStrip();
  }, true);

  /* ---------- Optimiser la slide affichée ---------- */
  function computeSugs() {
    const slides = o.getSlides();
    const i = o.getActive();
    currentSugs = slides[i] ? optimizeSlide(slides[i], { index: i, total: slides.length }) : [];
    return currentSugs;
  }
  function renderBadges() {
    if (!o.isActive()) return;
    const n = computeSugs().length;
    optBadge.textContent = n ? String(n) : '';
    optBtn.classList.toggle('has-sugs', n > 0);
    optBtn.title = n ? `${n} amélioration${n > 1 ? 's' : ''} possible${n > 1 ? 's' : ''} sur cette slide (Alt+O)` : 'Cette slide est déjà claire (Alt+O)';
    currentAudit = auditDeck(o.getSlides());
    auditBadge.textContent = currentAudit.length ? String(currentAudit.length) : '';
    auditBtn.classList.toggle('has-sugs', currentAudit.length > 0);
  }
  let badgeTimer = 0;
  function refresh() { clearTimeout(badgeTimer); badgeTimer = setTimeout(() => { renderBadges(); if (!optPanel.classList.contains('hidden')) fillOptim(); if (!auditPanel.classList.contains('hidden')) fillAudit(); }, 120); }

  function endPreview() { if (previewing) { previewing = false; o.preview(null); } }
  function fillOptim() {
    const slides = o.getSlides();
    const i = o.getActive();
    const s = slides[i];
    const sugs = computeSugs();
    optPanel.innerHTML = `<div class="op-head"><strong>Optimiser la slide ${String(i + 1).padStart(2, '0')}</strong><button type="button" class="btn btn-quiet btn-icon btn-sm op-close" data-icon="x" aria-label="Fermer"></button></div>`
      + (sugs.length ? `<div class="op-list">${sugs.map((g, k) => `<div class="op-card" data-k="${k}" tabindex="0">
          <canvas class="op-prev" width="10" height="10"></canvas>
          <div class="op-body"><strong>${esc(g.label)}</strong><p>${esc(g.why)}</p>${g.newSlides?.length ? `<p class="op-note">+ ${g.newSlides.length} slide${g.newSlides.length > 1 ? 's' : ''} créée${g.newSlides.length > 1 ? 's' : ''} juste après</p>` : ''}</div>
          <button type="button" class="btn btn-accent btn-sm op-apply" data-k="${k}">Appliquer</button>
        </div>`).join('')}</div><p class="op-hint">Survolez pour voir le résultat sur la slide · Entrée : appliquer la première · Ctrl+Z : annuler</p>`
        : '<p class="op-empty">Rien à optimiser : titre court, texte léger, forme adaptée.</p>');
    optPanel.querySelectorAll('.op-card').forEach(card => {
      const g = sugs[Number(card.dataset.k)];
      const cv = card.querySelector('canvas');
      if (cv && s) o.renderSmall(cv, { ...s, ...g.patch }, i, slides.length);
    });
  }
  function openOptim() {
    closeAudit();
    fillOptim();
    optPanel.classList.remove('hidden');
    (optPanel.querySelector('.op-apply') || optPanel.querySelector('.op-close'))?.focus();
  }
  function closeOptim() { endPreview(); optPanel.classList.add('hidden'); }
  optBtn.addEventListener('click', () => (optPanel.classList.contains('hidden') ? openOptim() : closeOptim()));
  optPanel.addEventListener('click', e => {
    if (e.target.closest('.op-close')) { closeOptim(); return; }
    const b = e.target.closest('.op-apply');
    if (!b) return;
    const g = currentSugs[Number(b.dataset.k)];
    if (!g) return;
    previewing = false;
    o.applySuggestion(o.getActive(), g);
    refresh();
    setTimeout(() => { fillOptim(); optPanel.querySelector('.op-apply, .op-close')?.focus(); }, 160);
  });
  optPanel.addEventListener('pointerover', e => {
    const card = e.target.closest('.op-card');
    if (!card) return;
    const g = currentSugs[Number(card.dataset.k)];
    const s = o.getSlides()[o.getActive()];
    if (g && s) { previewing = true; o.preview({ ...s, ...g.patch }); }
  });
  optPanel.addEventListener('pointerleave', endPreview);
  optPanel.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeOptim(); optBtn.focus(); }
    if (e.key === 'Enter' && e.target.classList.contains('op-card')) { e.preventDefault(); e.target.querySelector('.op-apply')?.click(); }
  });

  /* ---------- Contrôle de tout le support ---------- */
  function fillAudit() {
    const list = currentAudit = auditDeck(o.getSlides());
    const fixable = list.filter(x => x.fix);
    auditPanel.innerHTML = `<div class="op-head"><strong>Contrôle du support</strong><button type="button" class="btn btn-quiet btn-icon btn-sm op-close" data-icon="x" aria-label="Fermer"></button></div>`
      + (list.length ? `<ul class="au-list">${list.map((x, k) => `<li class="au-row" data-k="${k}">
          <button type="button" class="au-go" data-go="${x.index}" title="Aller à la slide ${x.index + 1}"><span class="au-num">${String(x.index + 1).padStart(2, '0')}</span></button>
          <div class="op-body"><strong>${esc(x.label)}</strong><p>${esc(x.why)}</p></div>
          ${x.fix ? `<button type="button" class="btn btn-ghost btn-sm au-fix" data-k="${k}">Corriger</button>` : `<button type="button" class="btn btn-quiet btn-sm au-go-btn" data-go="${x.index}">Voir</button>`}
        </li>`).join('')}</ul>${fixable.length > 1 ? `<div class="au-foot"><button type="button" class="btn btn-accent btn-sm" id="btn-audit-all" data-icon="sparkles">Tout corriger (${fixable.length})</button><span class="op-hint">Une seule annulation (Ctrl+Z)</span></div>` : ''}`
        : '<p class="op-empty">Support équilibré : couverture, clôture, slides lisibles, aucune répétition.</p>');
  }
  function placeAudit() {
    // Ancré sous le bouton « Contrôle », à droite du rail : ne recouvre ni la barre d'outils ni la slide
    const r = auditBtn.getBoundingClientRect();
    const rail = auditBtn.closest('.rail')?.getBoundingClientRect() || r;
    auditPanel.style.left = `${Math.round(rail.right + 10)}px`;
    auditPanel.style.top = `${Math.round(Math.max(r.bottom + 6, 12))}px`;
  }
  function openAudit() { closeOptim(); fillAudit(); placeAudit(); auditPanel.classList.remove('hidden'); auditPanel.querySelector('.au-fix, #btn-audit-all, .op-close')?.focus(); }
  function closeAudit() { auditPanel.classList.add('hidden'); }
  auditBtn.addEventListener('click', () => (auditPanel.classList.contains('hidden') ? openAudit() : closeAudit()));
  auditPanel.addEventListener('click', e => {
    if (e.target.closest('.op-close')) { closeAudit(); return; }
    const go = e.target.closest('[data-go]');
    if (go) { o.goTo(Number(go.dataset.go)); return; }
    const fx = e.target.closest('.au-fix');
    if (fx) { const it = currentAudit[Number(fx.dataset.k)]; if (it) { o.applyMany([it]); setTimeout(fillAudit, 180); } return; }
    if (e.target.closest('#btn-audit-all')) { o.applyMany(currentAudit.filter(x => x.fix)); setTimeout(fillAudit, 220); }
  });
  auditPanel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeAudit(); auditBtn.focus(); } });

  document.addEventListener('keydown', e => {
    if (!o.isActive()) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'o' || e.key === 'O' || e.code === 'KeyO')) { e.preventDefault(); optPanel.classList.contains('hidden') ? openOptim() : closeOptim(); }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'N' || e.code === 'KeyN') && !e.target.closest?.('textarea, input, [contenteditable="true"], #cmdk')) {
      e.preventDefault();
      const thumb = document.querySelectorAll('#thumbs .thumb')[o.getActive()];
      openPicker(o.getActive() + 1, thumb?.getBoundingClientRect());
    }
  });

  return { showStrip, hideStrip, openPicker, closePicker, openOptim, closeOptim, openAudit, closeAudit, refresh, renderBadges, isPicking: () => pickAt >= 0 };
}
