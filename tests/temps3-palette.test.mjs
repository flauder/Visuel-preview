/* Temps 3 : barre de commande (Ctrl+K) — filtrage des actions, suggestions selon la forme, ordre des lignes,
 * et branchements statiques (palette accessible, identifiants conservés, ancienne barre retirée). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fold, scoreCommand, filterCommands, preferEngine, paletteSuggestions, paletteRows, scopeLabel } from '../app/engine/palette.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const CMDS = [
  { id: 'slide-new', group: 'Slide', label: 'Nouvelle slide après celle-ci', keywords: ['ajouter', 'page'] },
  { id: 'slide-dup', group: 'Slide', label: 'Dupliquer la slide', keywords: ['copier'] },
  { id: 'slide-del', group: 'Slide', label: 'Supprimer la slide', keywords: ['effacer'] },
  { id: 'format-16-9', group: 'Support', label: 'Passer en 16:9', keywords: ['format', 'paysage'] },
  { id: 'format-4-5', group: 'Support', label: 'Passer en 4:5', keywords: ['format', 'carrousel'], disabled: true },
  { id: 'present', group: 'Support', label: 'Présenter en plein écran', keywords: ['diaporama'] },
  { id: 'undo', group: 'Support', label: 'Annuler', keywords: ['retour'] },
  { id: 'export-pdf', group: 'Exporter', label: 'Exporter en PDF', keywords: ['telecharger', 'pdf'] },
  { id: 'export-pptx', group: 'Exporter', label: 'Exporter en PPTX', keywords: ['powerpoint'] },
  { id: 'export-png', group: 'Exporter', label: 'Exporter la slide en PNG', keywords: ['image'] },
  { id: 'new-project', group: 'Projet', label: 'Nouveau projet…', keywords: ['reset', 'remise a zero'] },
  { id: 'univers-executif', group: 'Univers', label: 'Univers : Exécutif sobre', keywords: ['univers', 'theme'], searchOnly: true, current: true },
  { id: 'univers-magazine', group: 'Univers', label: 'Univers : Magazine éditorial', keywords: ['univers', 'theme'], searchOnly: true },
  { id: 'univers-humain', group: 'Univers', label: 'Univers : Humain', keywords: ['univers', 'theme'], searchOnly: true },
  { id: 'police-garamond', group: 'Police', label: 'Police : Garamond', keywords: ['police', 'typo'], searchOnly: true },
  { id: 'dir-2', group: 'Direction', label: 'Direction 2 — Réel', keywords: ['direction', '2'], searchOnly: true },
  { id: 'goto-5', group: 'Aller à', label: 'Aller à la slide 05', keywords: ['aller', 'slide', '5'], searchOnly: true }
];
const ids = list => list.map(c => c.id);

test('fold : minuscules, sans accents, apostrophes et guillemets normalisés', () => {
  assert.equal(fold('  Présenter  l’Écran « vite » '), "presenter l'ecran vite");
  assert.equal(fold(null), '');
});

test('scoreCommand : exact > début de libellé > mots > mots-clés > sous-chaîne > lettres dans l’ordre', () => {
  const c = { label: 'Exporter en PDF', keywords: ['telecharger'], group: 'Exporter' };
  assert.equal(scoreCommand(c, 'exporter en pdf'), 1000);
  assert.equal(scoreCommand(c, 'Expo'), 900);
  assert.ok(scoreCommand(c, 'pdf') >= 600 && scoreCommand(c, 'pdf') < 900);
  assert.ok(scoreCommand(c, 'télécharger pdf') >= 400 && scoreCommand(c, 'télécharger pdf') < 600);
  assert.equal(scoreCommand(c, 'rter en'), 300);
  assert.ok(scoreCommand(c, 'xprtpdf') > 0 && scoreCommand(c, 'xprtpdf') < 300, 'lettres dans l’ordre');
  assert.equal(scoreCommand(c, 'zzz'), 0);
  assert.equal(scoreCommand(c, ''), 1, 'saisie vide : tout passe');
});

test('filterCommands : actions filtrées en tapant, désactivées écartées, « recherche seule » cachées sans saisie', () => {
  const empty = ids(filterCommands(CMDS, ''));
  assert.ok(empty.includes('export-pdf') && empty.includes('slide-new'));
  assert.ok(!empty.includes('format-4-5'), 'désactivée');
  assert.ok(!empty.some(i => i.startsWith('univers-') || i.startsWith('goto-')), 'univers et « aller à » seulement en tapant');
  assert.deepEqual(ids(filterCommands(CMDS, 'export')), ['export-pdf', 'export-pptx', 'export-png']);
  assert.equal(filterCommands(CMDS, 'pptx')[0].id, 'export-pptx');
  assert.equal(filterCommands(CMDS, '16:9')[0].id, 'format-16-9');
  assert.equal(filterCommands(CMDS, 'présenter')[0].id, 'present');
  assert.equal(filterCommands(CMDS, 'presenter')[0].id, 'present', 'sans accent');
  assert.equal(filterCommands(CMDS, 'dupl')[0].id, 'slide-dup');
  assert.equal(filterCommands(CMDS, 'supprimer')[0].id, 'slide-del');
  assert.equal(filterCommands(CMDS, 'annuler')[0].id, 'undo');
  assert.equal(filterCommands(CMDS, 'nouveau projet')[0].id, 'new-project');
  assert.equal(filterCommands(CMDS, 'reset')[0].id, 'new-project', 'mot-clé');
  assert.equal(filterCommands(CMDS, 'magazine')[0].id, 'univers-magazine');
  assert.equal(filterCommands(CMDS, 'garamond')[0].id, 'police-garamond');
  assert.equal(filterCommands(CMDS, 'direction 2')[0].id, 'dir-2');
  assert.equal(filterCommands(CMDS, 'slide 5')[0].id, 'goto-5');
  // Univers : ordre d'origine, le réglage actuel en dernier
  assert.deepEqual(ids(filterCommands(CMDS, 'univers')), ['univers-magazine', 'univers-humain', 'univers-executif']);
  assert.deepEqual(filterCommands(CMDS, 'qwxz'), []);
});

test('preferEngine : phrase longue, texte à intégrer ou rien de reconnu → moteur', () => {
  const best = q => filterCommands(CMDS, q)[0];
  assert.equal(preferEngine('export', best('export')), false);
  assert.equal(preferEngine('16:9', best('16:9')), false);
  assert.equal(preferEngine('Sécurité : données hébergées en France', best('Sécurité : données hébergées en France')), true);
  assert.equal(preferEngine('supprime la slide 3', best('supprime la slide 3')), true);
  assert.equal(preferEngine('raccourcis la conclusion', best('raccourcis la conclusion')), true);
  assert.equal(preferEngine('passe en chiffres clés', best('passe en chiffres clés')), true);
  assert.equal(preferEngine('slide 5', best('slide 5')), false, 'mot-clé : aller à la slide 5');
  assert.equal(preferEngine('', null), false);
});

test('paletteSuggestions : suggestions selon la forme de la slide', () => {
  const lab = (slide, ctx = {}) => paletteSuggestions(slide, { index: 2, total: 7, format: '4:5', ...ctx }).map(s => s.label);
  const pil = lab({ kind: 'pillars', title: 'Qu’y a-t-il sous le capot ?' }, { canShortenTitle: true });
  assert.equal(pil[0], 'Ajouter un pilier…');
  assert.ok(pil.includes('Passer en 16:9'));
  assert.ok(pil.includes('Ajouter une slide citation après'));
  assert.ok(pil.includes('Raccourcir le titre'));
  assert.ok(pil.includes('Changer d’univers…'));
  assert.ok(pil.length <= 6);
  assert.equal(lab({ kind: 'timeline' })[0], 'Ajouter une étape…');
  assert.equal(lab({ kind: 'cycle' })[0], 'Ajouter une étape…');
  assert.equal(lab({ kind: 'bar' })[0], 'Ajouter une donnée…');
  assert.equal(lab({ kind: 'metrics' })[0], 'Ajouter un chiffre clé…');
  assert.equal(lab({ kind: 'quote' })[0], 'Remplacer la citation…');
  assert.ok(lab({ kind: 'quote' }).includes('Ajouter une slide chiffres clés après'), 'pas de citation après une citation');
  const photo = lab({ kind: 'photo', image: 'data:image/png;base64,AAAA', title: 'Un agent agit sans attendre, il vérifie, il corrige et il apprend de chaque boucle' });
  assert.equal(photo[0], 'Ajouter une conclusion…');
  assert.ok(photo.includes('Rendre l’image plus chaleureuse'));
  assert.ok(!lab({ kind: 'photo', title: 'Court' }).includes('Rendre l’image plus chaleureuse'), 'sans image');
  assert.ok(!lab({ kind: 'photo', title: 'Court' }).includes('Raccourcir le titre'), 'titre déjà court');
  assert.ok(!lab({ kind: 'photo', title: 'Long titre' }, { canShortenTitle: false }).includes('Raccourcir le titre'), 'le moteur ne saurait pas le raccourcir');
  assert.ok(lab({ kind: 'photo' }, { format: '16:9' }).includes('Passer en 4:5'));
  // Actions associées : texte à compléter, consigne envoyée au moteur, action du Studio, sous-liste
  const sg = paletteSuggestions({ kind: 'pillars', title: 'Qu’y a-t-il sous le capot ?' }, { index: 2, total: 7 });
  assert.deepEqual(sg.find(s => s.id === 'sg-add').action, { type: 'fill', text: 'Ajoute un pilier : ' });
  assert.deepEqual(sg.find(s => s.id === 'sg-next').action, { type: 'run', text: 'ajoute une slide citation après la 3' });
  assert.deepEqual(sg.find(s => s.id === 'sg-format').action, { type: 'command', id: 'format-16-9' });
  assert.deepEqual(sg.find(s => s.id === 'sg-univers').action, { type: 'query', text: 'Univers ' });
  // Tout le support
  const deck = lab({ kind: 'pillars' }, { scope: 'deck' });
  assert.equal(deck[0], 'Remplacer un mot partout…');
  assert.ok(deck.includes('Ajouter une slide de clôture à la fin') && deck.includes('Présenter en plein écran'));
});

test('Suggestions : les textes proposés sont compris par le moteur existant', async () => {
  const { classifySlideText, applyLocalInstruction } = await import('../app/engine/slideadd.js');
  const { parseEditCommand } = await import('../app/engine/edit.js');
  const ctx = { slideCount: 7, active: 2 };
  const pil = { kind: 'pillars', title: 'Qu’y a-t-il sous le capot ?', pillars: ['A | a', 'B | b'] };
  const r = applyLocalInstruction(pil, 'Ajoute un pilier : Sécurité : données hébergées en France', ctx);
  assert.ok(r.handled && r.ok && r.patch.pillars.at(-1) === 'Sécurité | Données hébergées en France');
  const q = applyLocalInstruction({ kind: 'quote', quote: 'Ancienne' }, 'Remplace la citation par Une phrase neuve', ctx);
  assert.equal(q.patch.quote, 'Une phrase neuve');
  const c = applyLocalInstruction({ kind: 'photo', caption: '' }, 'Ajoute à la conclusion : Écrivez-nous.', ctx);
  assert.ok(c.handled && /Écrivez-nous/.test(c.patch.caption));
  assert.equal(classifySlideText('ajoute une slide citation après la 3', ctx), 'instruction');
  assert.deepEqual(parseEditCommand('ajoute une slide citation après la 3', ctx).actions[0].kind, 'quote');
  assert.equal(classifySlideText('rends l’image de cette slide plus chaleureuse', ctx), 'instruction');
  assert.equal(parseEditCommand('rends l’image de cette slide plus chaleureuse', ctx).actions[0].type, 'refineImage');
  assert.equal(classifySlideText('raccourcis le titre', ctx), 'instruction');
  const { canShorten } = await import('../app/engine/slideadd.js');
  assert.equal(canShorten('Qu’y a-t-il sous le capot ?'), false);
  assert.equal(canShorten('Un agent agit, il vérifie et il corrige ses erreurs'), true);
  const sh = applyLocalInstruction({ kind: 'photo', title: 'Un agent agit, il vérifie et il corrige ses erreurs' }, 'raccourcis le titre', ctx);
  assert.equal(sh.patch.title, 'Un agent agit.');
  assert.equal(parseEditCommand('ajoute une slide clôture après la 7', ctx).actions[0].kind, 'closing');
});

test('paletteRows : sections, ligne du moteur, ordre selon la saisie', () => {
  const sugg = paletteSuggestions({ kind: 'pillars', title: 'Qu’y a-t-il sous le capot ?' }, { index: 2, total: 7 });
  const base = { commands: CMDS, suggestions: sugg, target: 'slide 03' };
  const empty = paletteRows('', base);
  assert.deepEqual(empty.sections.map(s => s.id), ['suggestions', 'actions']);
  assert.ok(!empty.rows.some(r => r.type === 'engine'), 'pas de moteur sans saisie');
  assert.ok(!empty.rows.some(r => r.type === 'command' && r.id === 'format-16-9'), 'action déjà en suggestion : une seule ligne');
  const text = paletteRows('Sécurité : données hébergées en France', base);
  assert.equal(text.rows[0].type, 'engine');
  assert.equal(text.rows[0].label, 'Appliquer à la slide 03');
  assert.equal(text.rows[0].text, 'Sécurité : données hébergées en France');
  const exp = paletteRows('export', base);
  assert.equal(exp.rows[0].id, 'export-pdf');
  assert.equal(exp.rows.at(-1).type, 'engine', 'le texte reste applicable en dernier choix');
  const fmt = paletteRows('16:9', base);
  assert.equal(fmt.rows[0].id, 'sg-format', 'suggestion reconnue en tête');
  const uni = paletteRows('univers', base);
  assert.equal(uni.rows[0].id, 'univers-magazine');
  const deck = paletteRows('remplace agent par assistant', { ...base, scope: 'deck' });
  assert.equal(deck.rows[0].label, 'Appliquer à tout le support');
  const long = 'x'.repeat(200);
  assert.ok(paletteRows(long, base).rows[0].hint.length <= 91);
  assert.equal(scopeLabel('slide', 2, 'Piliers'), 'Slide 03 · Piliers');
  assert.equal(scopeLabel('deck', 2, 'Piliers'), 'Tout le support');
});

test('Interface : palette accessible, identifiants conservés, ancienne barre retirée, scène agrandie', () => {
  const html = read('index.html');
  const main = read('app/main.js');
  const cmdk = read('app/cmdk.js');
  const css = read('app/styles.css');
  assert.doesNotMatch(html, /id="add-bar"/, 'plus de barre sous la slide');
  assert.match(html, /id="btn-open-cmdk"[^>]*aria-haspopup="dialog"/);
  assert.match(html, /<kbd class="cmdk-trigger-kbd">Ctrl K<\/kbd>/);
  assert.match(html, /id="cmdk" class="cmdk hidden" role="dialog" aria-modal="true"/);
  assert.match(html, /<textarea id="edit-command"[^>]*role="combobox"[^>]*aria-controls="cmdk-list"/);
  assert.match(html, /id="cmdk-list" class="cmdk-list" role="listbox"/);
  for (const id of ['edit-command', 'btn-apply-edit', 'btn-mic-edit', 'edit-feedback', 'add-scope', 'cmdk-scope-deck', 'btn-undo', 'btn-redo'])
    assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, id);
  // Ctrl+K et Cmd+K, « / » hors champ ; la palette garde ses touches
  assert.match(main, /\(mod && !e\.altKey && \(e\.key === 'k' \|\| e\.key === 'K'\)\)/);
  assert.match(main, /if \(palette\?\.isOpen\(\)\) return;/);
  // Focus piégé (Tab / Maj+Tab), Échap ferme, focus rendu à la slide, combobox reliée
  assert.match(cmdk, /e\.key !== 'Tab'/);
  assert.match(cmdk, /e\.key === 'Escape'/);
  assert.match(cmdk, /aria-activedescendant/);
  assert.match(main, /focusSlide: \(\) => \$\('studio-frame'\)\?\.focus/);
  assert.match(html, /id="studio-frame" tabindex="-1"/);
  // Moteur existant : texte et consignes, historique Annuler/Rétablir
  assert.match(main, /onEngine: \(\) => runEditCommand\(\)/);
  assert.match(main, /pushUndo\(kind === 'instruction'/);
  // Bouton + des miniatures : palette sur cette slide
  assert.match(main, /function focusAddField\(\) \{\n  openPalette\(\{ scope: 'slide' \}\);/);
  assert.match(css, /\.studio-toast\{bottom:52px/);
});
