/* Mode présentation plein écran (Studio) : slide à pleine résolution, centrée sur fond noir.
 * → / Espace / Page suivante / clic : slide suivante ; ← / Page précédente : précédente ; Début / Fin ;
 * Échap : sortie. Numéro de slide discret qui s'efface, curseur masqué après inactivité.
 * Le Coach oral n'est pas concerné. */

/**
 * @param {object} api
 *   state, meta()                         : état et réglages de rendu du support
 *   render(canvas, slide, i, total, m)    : moteur de rendu (renderSlideToCanvas)
 *   onClose(index)                        : sortie (la slide présentée devient la slide affichée)
 */
export function initPresent(api) {
  const { state } = api;
  const box = document.createElement('div');
  box.className = 'present hidden';
  box.id = 'present';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Présentation plein écran');
  box.tabIndex = -1;
  const cv = document.createElement('canvas');
  cv.className = 'present-canvas';
  cv.setAttribute('role', 'img');
  const num = document.createElement('div');
  num.className = 'present-num';
  num.setAttribute('aria-live', 'polite');
  const hint = document.createElement('div');
  hint.className = 'present-hint';
  hint.textContent = '← → pour naviguer · Échap pour quitter';
  box.append(cv, num, hint);
  document.body.append(box);

  let open = false;
  let idx = 0;
  let idleTimer = 0;
  let numTimer = 0;
  let token = 0;

  function wake() {
    box.classList.remove('is-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => box.classList.add('is-idle'), 2000);
  }
  function showNum() {
    num.textContent = `${idx + 1} / ${state.slides.length}`;
    num.classList.add('on');
    clearTimeout(numTimer);
    numTimer = setTimeout(() => num.classList.remove('on'), 1600);
  }
  async function draw() {
    const s = state.slides[idx];
    if (!s) return;
    const t = ++token;
    const wide = state.format === '16:9';
    const W = wide ? 1600 : 1080, H = wide ? 900 : 1350;
    // Pleine résolution : au moins la taille native de la slide, davantage sur un grand écran haute densité
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min(window.innerWidth / W, window.innerHeight / H);
    const scale = Math.min(2, Math.max(1, fit * dpr));
    box.classList.toggle('wide', wide);
    const m = { ...api.meta(), scale };
    await api.render(cv, s, idx, state.slides.length, m);
    if (t !== token) return;
    cv.setAttribute('aria-label', `Slide ${idx + 1} sur ${state.slides.length}`);
    // Slide suivante préparée (polices, images) pendant la lecture
    const nx = state.slides[idx + 1];
    if (nx?.image) { const im = new Image(); im.decoding = 'async'; im.src = nx.image; }
  }
  function go(i) {
    const n = state.slides.length;
    const next = Math.max(0, Math.min(n - 1, i));
    if (next === idx && cv.width) return;
    idx = next;
    draw();
    showNum();
  }
  function onKey(e) {
    if (!open) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); close(); return; }
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); go(idx + 1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); go(idx - 1); }
    else if (k === 'Home') { e.preventDefault(); go(0); }
    else if (k === 'End') { e.preventDefault(); go(state.slides.length - 1); }
    else return;
    e.stopPropagation();
    wake();
  }
  box.addEventListener('click', e => { if (e.button === 0) { go(idx + 1); wake(); } });
  box.addEventListener('contextmenu', e => { e.preventDefault(); go(idx - 1); wake(); });
  box.addEventListener('pointermove', wake);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('fullscreenchange', () => {
    if (open && document.fullscreenElement !== box) close();
  });
  window.addEventListener('resize', () => { if (open) draw(); });

  async function start() {
    if (open || !state.slides.length) return false;
    open = true;
    idx = Math.max(0, Math.min(state.slides.length - 1, state.active));
    cv.width = 0;
    box.classList.remove('hidden');
    document.body.classList.add('is-presenting');
    try { if (box.requestFullscreen && !document.fullscreenElement) await box.requestFullscreen({ navigationUI: 'hide' }); } catch { /* plein écran refusé : la présentation occupe la fenêtre */ }
    box.focus({ preventScroll: true });
    await draw();
    showNum();
    wake();
    return true;
  }
  function close() {
    if (!open) return;
    open = false;
    token++;
    clearTimeout(idleTimer);
    clearTimeout(numTimer);
    box.classList.add('hidden');
    box.classList.remove('is-idle');
    document.body.classList.remove('is-presenting');
    if (document.fullscreenElement === box) document.exitFullscreen?.().catch(() => {});
    api.onClose(idx);
  }
  return { open: start, close, isOpen: () => open, index: () => idx };
}
