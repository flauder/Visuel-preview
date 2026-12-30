/* Rail des pages du Studio : glisser-déposer des miniatures, bouton + entre deux miniatures et en bas,
 * menu (clic droit ou bouton « … » au survol) : Dupliquer, Supprimer, Monter, Descendre ;
 * raccourcis Suppr (annulable), Ctrl+D, Alt+↑ / Alt+↓.
 * Toutes les opérations passent par api.apply(op) (structuralEditAll : les trois directions). */

/**
 * @param {object} api
 *   root            : conteneur des miniatures (#thumbs)
 *   rail            : panneau du rail (repère d'insertion, bouton du bas)
 *   addBottom       : bouton « Nouvelle slide » en bas du rail
 *   count()         : nombre de slides ; active() : index de la slide affichée
 *   apply(op)       : { type: 'move', from, to } | { type: 'insert', at } | { type: 'duplicate', index } | { type: 'delete', index }
 *   isActive()      : Studio affiché
 */
export function initRailOps(api) {
  const { root, rail } = api;
  const indexOf = el => Array.prototype.indexOf.call(root.children, el);

  /* ---------- Glisser-déposer (HTML5) ---------- */
  const marker = document.createElement('div');
  marker.className = 'drop-marker hidden';
  marker.setAttribute('aria-hidden', 'true');
  rail.append(marker);
  let dragFrom = -1;
  let dropAt = -1;
  let scrollRaf = 0;
  let scrollV = 0;

  function insertionIndex(clientY) {
    const kids = root.children;
    for (let i = 0; i < kids.length; i++) {
      const r = kids[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return i;
    }
    return kids.length;
  }
  function placeMarker(at) {
    const kids = root.children;
    if (!kids.length) return;
    const rr = rail.getBoundingClientRect();
    const first = kids[0].getBoundingClientRect();
    let y;
    if (at <= 0) y = first.top - 9;
    else if (at >= kids.length) y = kids[kids.length - 1].getBoundingClientRect().bottom + 9;
    else y = (kids[at - 1].getBoundingClientRect().bottom + kids[at].getBoundingClientRect().top) / 2;
    marker.style.top = `${Math.round(y - rr.top - 1)}px`;
    marker.style.left = `${Math.round(first.left - rr.left - 8)}px`;
    marker.style.width = `${Math.round(first.width + 16)}px`;
    marker.classList.remove('hidden');
  }
  function autoScroll() {
    cancelAnimationFrame(scrollRaf);
    if (!scrollV) return;
    root.scrollTop += scrollV;
    scrollRaf = requestAnimationFrame(autoScroll);
  }
  function endDrag() {
    dragFrom = -1;
    dropAt = -1;
    scrollV = 0;
    cancelAnimationFrame(scrollRaf);
    marker.classList.add('hidden');
    root.classList.remove('is-dragging');
    root.querySelectorAll('.thumb.dragging').forEach(b => b.classList.remove('dragging'));
  }

  root.addEventListener('dragstart', e => {
    const btn = e.target.closest?.('.thumb');
    if (!btn || btn.parentElement !== root || !api.isActive()) return;
    closeMenu();
    dragFrom = indexOf(btn);
    btn.classList.add('dragging');
    root.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(dragFrom + 1)); } catch { /* navigateur restrictif */ }
      const cv = btn.querySelector('canvas');
      if (cv && e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(cv, cv.clientWidth / 2, 24);
    }
  });
  root.addEventListener('dragover', e => {
    if (dragFrom < 0) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    dropAt = insertionIndex(e.clientY);
    // Repère inutile si la miniature reste à sa place
    if (dropAt === dragFrom || dropAt === dragFrom + 1) marker.classList.add('hidden');
    else placeMarker(dropAt);
    // Défilement automatique près des bords du rail
    const r = root.getBoundingClientRect();
    const edge = 56;
    const v = e.clientY < r.top + edge ? -Math.ceil((r.top + edge - e.clientY) / 4) : e.clientY > r.bottom - edge ? Math.ceil((e.clientY - (r.bottom - edge)) / 4) : 0;
    if (v !== scrollV) { scrollV = v; autoScroll(); }
  });
  root.addEventListener('dragleave', e => {
    if (dragFrom >= 0 && !root.contains(e.relatedTarget)) { scrollV = 0; marker.classList.add('hidden'); }
  });
  root.addEventListener('drop', e => {
    if (dragFrom < 0) return;
    e.preventDefault();
    const from = dragFrom;
    const at = dropAt >= 0 ? dropAt : insertionIndex(e.clientY);
    endDrag();
    if (at === from || at === from + 1) return;
    api.apply({ type: 'move', from, to: at > from ? at - 1 : at });
  });
  root.addEventListener('dragend', endDrag);

  /* ---------- Boutons + (entre deux miniatures, en bas) et « … » ---------- */
  root.addEventListener('click', e => {
    const ins = e.target.closest?.('.thumb-insert');
    const more = e.target.closest?.('.thumb-more');
    if (!ins && !more) return;
    const btn = e.target.closest('.thumb');
    const i = indexOf(btn);
    if (i < 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (ins) api.apply({ type: 'insert', at: i + 1 });
    else openMenu(i, more.getBoundingClientRect());
  }, true);
  api.addBottom?.addEventListener('click', () => api.apply({ type: 'insert', at: api.count() }));

  /* ---------- Menu de la miniature ---------- */
  const menu = document.createElement('div');
  menu.className = 'thumb-menu hidden';
  menu.setAttribute('role', 'menu');
  const ITEMS = [
    ['duplicate', 'Dupliquer', 'Ctrl+D', 'copy'],
    ['up', 'Monter', 'Alt+↑', 'arrow-up'],
    ['down', 'Descendre', 'Alt+↓', 'arrow-down'],
    ['insert', 'Nouvelle slide après', '', 'plus'],
    ['delete', 'Supprimer', 'Suppr', 'trash']
  ];
  for (const [act, label, kbd, icon] of ITEMS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `thumb-menu-item${act === 'delete' ? ' is-danger' : ''}`;
    b.dataset.act = act;
    b.dataset.icon = icon;
    b.setAttribute('role', 'menuitem');
    const t = document.createElement('span');
    t.textContent = label;
    b.append(t);
    if (kbd) { const k = document.createElement('kbd'); k.textContent = kbd; b.append(k); }
    menu.append(b);
  }
  document.body.append(menu);
  let menuFor = -1;
  let menuAt = 0;
  function openMenu(i, anchor) {
    menuFor = i;
    menuAt = performance.now();
    const n = api.count();
    menu.querySelector('[data-act="up"]').disabled = i <= 0;
    menu.querySelector('[data-act="down"]').disabled = i >= n - 1;
    menu.querySelector('[data-act="delete"]').disabled = n <= 1;
    menu.classList.remove('hidden');
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    const x = Math.min(window.innerWidth - mw - 8, anchor.right + 6);
    const y = Math.min(window.innerHeight - mh - 8, Math.max(8, anchor.top));
    menu.style.left = `${Math.round(x)}px`;
    menu.style.top = `${Math.round(y)}px`;
    root.children[i]?.classList.add('menu-open');
    menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }
  function closeMenu() {
    if (menuFor < 0) return;
    root.children[menuFor]?.classList.remove('menu-open');
    menuFor = -1;
    menu.classList.add('hidden');
  }
  root.addEventListener('contextmenu', e => {
    const btn = e.target.closest?.('.thumb');
    if (!btn || btn.parentElement !== root) return;
    e.preventDefault();
    // Menu ouvert au clavier (touche Menu, Maj+F10) : posé à côté de la miniature
    const r = btn.getBoundingClientRect();
    const kb = !e.clientX && !e.clientY;
    openMenu(indexOf(btn), kb ? { right: r.right, top: r.top + 8 } : { right: e.clientX - 6, top: e.clientY });
  });
  menu.addEventListener('click', e => {
    const b = e.target.closest('.thumb-menu-item');
    if (!b || b.disabled) return;
    const i = menuFor;
    closeMenu();
    run(b.dataset.act, i);
  });
  menu.addEventListener('keydown', e => {
    const items = [...menu.querySelectorAll('.thumb-menu-item:not(:disabled)')];
    const k = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); const i = menuFor; closeMenu(); root.children[i]?.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(k + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(k - 1 + items.length) % items.length]?.focus(); }
    e.stopPropagation();
  });
  document.addEventListener('pointerdown', e => { if (menuFor >= 0 && !menu.contains(e.target)) closeMenu(); }, true);
  // Défilement du rail par l'utilisateur : menu refermé (pas celui qui suit l'ouverture)
  root.addEventListener('scroll', () => { if (performance.now() - menuAt > 200) closeMenu(); }, { passive: true });
  window.addEventListener('resize', closeMenu);

  function run(act, i) {
    const n = api.count();
    if (i < 0 || i >= n) return false;
    if (act === 'duplicate') return api.apply({ type: 'duplicate', index: i });
    if (act === 'delete') return api.apply({ type: 'delete', index: i });
    if (act === 'insert') return api.apply({ type: 'insert', at: i + 1 });
    if (act === 'up') return i > 0 ? api.apply({ type: 'move', from: i, to: i - 1 }) : false;
    if (act === 'down') return i < n - 1 ? api.apply({ type: 'move', from: i, to: i + 1 }) : false;
    return false;
  }

  return {
    run,
    closeMenu,
    isMenuOpen: () => menuFor >= 0,
    /** Raccourcis du rail (hors champ de saisie) ; true si la touche est traitée. */
    onKey(e) {
      if (!api.isActive()) return false;
      const mod = e.ctrlKey || e.metaKey;
      const i = api.active();
      if (mod && !e.shiftKey && !e.altKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); run('duplicate', i); return true; }
      if (!mod && !e.altKey && (e.key === 'Delete' || (e.key === 'Backspace' && e.target.closest?.('#thumbs')))) { e.preventDefault(); run('delete', i); return true; }
      if (e.altKey && !mod && e.key === 'ArrowUp') { e.preventDefault(); run('up', i); return true; }
      if (e.altKey && !mod && e.key === 'ArrowDown') { e.preventDefault(); run('down', i); return true; }
      return false;
    }
  };
}
