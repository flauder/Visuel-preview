/* Interface claire (défaut) ou sombre : interrupteur discret dans la barre supérieure, choix mémorisé.
   Ne concerne que l'interface : le rendu des slides et des exports ne change pas. Chargé en <head>
   (script classique) pour poser data-ui avant le premier affichage, sans flash. */
(function () {
  var KEY = 'studio.ui';
  var root = document.documentElement;

  function stored() {
    try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }

  function apply(mode) {
    root.setAttribute('data-ui', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#0b0b0a' : '#f7f4ee');
    var btn = document.getElementById('btn-ui-theme');
    if (!btn) return;
    var dark = mode === 'dark';
    btn.setAttribute('data-icon', dark ? 'sun' : 'moon');
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('aria-label', dark ? 'Passer en interface claire' : 'Passer en interface sombre');
    btn.title = dark ? 'Interface claire' : 'Interface sombre';
  }

  function mount() {
    var bar = document.querySelector('.topbar .top-actions');
    if (!bar || document.getElementById('btn-ui-theme')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btn-ui-theme';
    btn.className = 'chip-btn ui-toggle';
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-ui') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, next); } catch (e) { /* navigation privée : choix non mémorisé */ }
      apply(next);
    });
    bar.insertBefore(btn, bar.firstChild);
    apply(root.getAttribute('data-ui') || stored());
  }

  apply(stored());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
