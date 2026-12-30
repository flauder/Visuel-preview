/* Barre de commande du Studio (Ctrl+K / Cmd+K) : palette centrée au-dessus de la slide.
 * Champ unique (texte, consigne ou nom d'action), portée « Slide 03 · Piliers » / « Tout le support »,
 * suggestions selon la forme de la slide, actions filtrées en tapant, navigation au clavier.
 * Accessibilité : role="dialog" (aria-modal), champ role="combobox" relié à la liste (role="listbox",
 * aria-activedescendant), Tab et Maj+Tab restent dans la palette, Échap ferme et rend le focus à la slide.
 * Le texte qui n'est pas une action passe par le moteur existant (onEngine). */

import { paletteRows } from './engine/palette.js';

export function initPalette(o) {
  const { root, input, list, scrim, slideScope, deckScope, label } = o;
  let open = false;
  let scope = 'slide';
  let rows = [];
  let sel = 0;
  let lastQuery = null;
  let opener = null;

  const ctx = () => o.context();

  function focusables() {
    return [...root.querySelectorAll('button:not(:disabled), textarea, input, [tabindex]:not([tabindex="-1"])')]
      .filter(el => el.offsetParent !== null || el === input);
  }

  function syncScope() {
    const c = ctx();
    slideScope.textContent = c.slideLabel;
    slideScope.setAttribute('aria-pressed', String(scope === 'slide'));
    deckScope.setAttribute('aria-pressed', String(scope === 'deck'));
    root.dataset.scope = scope;
    if (label) label.textContent = scope === 'deck' ? 'Ajouter ou demander pour tout le support' : 'Ajouter sur cette slide';
    input.placeholder = scope === 'deck' ? 'Une consigne pour tout le support, ou une action…' : c.placeholder;
  }

  function rowHtml(r, i) {
    const el = document.createElement('div');
    el.className = 'cmdk-row';
    el.id = `cmdk-opt-${i}`;
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', String(i === sel));
    el.dataset.i = String(i);
    const ico = document.createElement('span');
    ico.className = 'cmdk-ico';
    ico.setAttribute('aria-hidden', 'true');
    ico.dataset.icon = r.icon || (r.type === 'engine' ? 'corner-down-left' : r.action?.type === 'fill' ? 'plus' : r.action?.type === 'query' ? 'chevron-right' : 'sparkles');
    const lab = document.createElement('span');
    lab.className = 'cmdk-label';
    lab.textContent = r.label;
    el.append(ico, lab);
    if (r.hint) {
      const h = document.createElement('span');
      h.className = r.type === 'engine' ? 'cmdk-quote' : 'cmdk-hint';
      h.textContent = r.type === 'engine' ? `« ${r.hint} »` : r.hint;
      el.append(h);
    }
    if (r.shortcut) {
      const k = document.createElement('kbd');
      k.className = 'cmdk-kbd';
      k.textContent = r.shortcut;
      el.append(k);
    }
    if (r.current) el.classList.add('is-current');
    return el;
  }

  function render(force = false) {
    const q = input.value;
    if (!force && q === lastQuery) return;
    const keepSel = q === lastQuery;
    lastQuery = q;
    const c = ctx();
    const res = paletteRows(q, { commands: o.commands(), suggestions: o.suggestions(scope), scope, target: c.target });
    rows = res.rows;
    if (!keepSel) sel = 0;
    sel = Math.max(0, Math.min(sel, rows.length - 1));
    const frag = document.createDocumentFragment();
    let i = 0;
    for (const s of res.sections) {
      const g = document.createElement('div');
      g.className = 'cmdk-group';
      g.setAttribute('role', 'group');
      const t = document.createElement('div');
      t.className = 'cmdk-group-title';
      t.id = `cmdk-g-${s.id}`;
      t.setAttribute('role', 'presentation');
      t.textContent = s.title;
      g.setAttribute('aria-labelledby', t.id);
      g.append(t);
      for (const r of s.rows) g.append(rowHtml(r, i++));
      frag.append(g);
    }
    if (!rows.length) {
      const e = document.createElement('p');
      e.className = 'cmdk-empty';
      e.textContent = 'Aucune action ne correspond. Entrée envoie le texte à la slide.';
      frag.append(e);
    }
    list.replaceChildren(frag);
    input.setAttribute('aria-expanded', String(rows.length > 0));
    markSel(false);
  }

  function markSel(scroll = true) {
    list.querySelectorAll('.cmdk-row').forEach(el => {
      const on = Number(el.dataset.i) === sel;
      el.setAttribute('aria-selected', String(on));
      el.classList.toggle('is-sel', on);
      if (on && scroll) el.scrollIntoView({ block: 'nearest' });
    });
    if (rows[sel]) input.setAttribute('aria-activedescendant', `cmdk-opt-${sel}`);
    else input.removeAttribute('aria-activedescendant');
    const r = rows[sel];
    root.dataset.selType = r ? r.type : '';
    o.onSelect?.(r || null);
  }

  function move(d) {
    if (!rows.length) return;
    sel = (sel + d + rows.length) % rows.length;
    markSel();
  }

  function setText(text, { run = false } = {}) {
    input.value = text;
    o.onInput?.();
    render(true);
    input.focus({ preventScroll: true });
    const end = input.value.length;
    input.setSelectionRange(end, end);
    if (run) o.onEngine(text, scope);
  }

  /** Active la ligne choisie (Entrée, clic, bouton Appliquer). */
  async function activate(i = sel) {
    const r = rows[i];
    const text = input.value.trim();
    if (!r) { if (text) return o.onEngine(text, scope); return undefined; }
    if (r.type === 'engine') return o.onEngine(r.text, scope);
    const a = r.type === 'suggestion' ? r.action : { type: 'command', id: r.id };
    if (a.type === 'fill') return setText(a.text);
    if (a.type === 'query') return setText(a.text);
    if (a.type === 'run') return setText(a.text, { run: true });
    if (a.type === 'command') return o.onCommand(a.id, r);
    return undefined;
  }

  function show({ scope: sc = 'slide', text = null } = {}) {
    if (!open) opener = document.activeElement;
    scope = sc === 'deck' ? 'deck' : 'slide';
    if (text !== null) input.value = text;
    syncScope();
    root.classList.remove('hidden');
    scrim?.classList.remove('hidden');
    open = true;
    document.body.classList.add('cmdk-open');
    o.onOpen?.();
    render(true);
    input.focus({ preventScroll: true });
    if (text === null && input.value) input.select();
    o.onInput?.();
  }

  function hide({ restoreFocus = true } = {}) {
    if (!open) return;
    open = false;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    root.classList.add('hidden');
    scrim?.classList.add('hidden');
    document.body.classList.remove('cmdk-open');
    o.onClose?.();
    if (restoreFocus) o.focusSlide?.();
    opener = null;
  }

  function setScope(sc) {
    if (sc === scope) return;
    scope = sc;
    syncScope();
    render(true);
    input.focus({ preventScroll: true });
  }

  input.addEventListener('input', () => render());
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const multi = input.value.includes('\n');
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !multi && !e.altKey) {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1);
    }
  });
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('pointermove', e => {
    const el = e.target.closest?.('.cmdk-row');
    if (!el) return;
    const i = Number(el.dataset.i);
    if (i !== sel) { sel = i; markSel(false); }
  });
  list.addEventListener('click', e => {
    const el = e.target.closest?.('.cmdk-row');
    if (el) activate(Number(el.dataset.i));
  });
  slideScope.addEventListener('click', () => setScope('slide'));
  deckScope.addEventListener('click', () => setScope('deck'));

  // Tab / Maj+Tab : le focus reste dans la palette ; Échap ferme
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hide();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    e.preventDefault();
    const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i < 0 || i >= f.length - 1 ? 0 : i + 1);
    f[next].focus();
  });
  // Clic hors de la palette : elle se ferme et le clic agit normalement (miniature, slide, panneau)
  document.addEventListener('pointerdown', e => {
    if (!open || root.contains(e.target)) return;
    if (o.keepOpenOn?.(e.target)) return;
    hide({ restoreFocus: false });
  }, true);
  // Focus sorti de la palette par un autre moyen (dialogue, programme) : ramené dans le champ
  root.addEventListener('focusout', e => {
    if (!open) return;
    const to = e.relatedTarget;
    if (to && !root.contains(to) && !o.keepOpenOn?.(to)) {
      // Une autre fenêtre (dialogue modal) prend la main : la palette se ferme sans voler le focus
      if (to.closest?.('dialog')) hide({ restoreFocus: false });
      else queueMicrotask(() => { if (open) input.focus({ preventScroll: true }); });
    }
  });

  return {
    open: show,
    close: hide,
    toggle(opts) { if (open) hide(); else show(opts); },
    isOpen: () => open,
    scope: () => scope,
    setScope,
    activate,
    refresh() { if (open) { syncScope(); render(true); } },
    syncScope() { if (open) syncScope(); },
    selected: () => rows[sel] || null,
    rows: () => rows.slice(),
    opener: () => opener
  };
}
