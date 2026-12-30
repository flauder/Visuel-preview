/* Barre de commande (Ctrl+K) : fonctions pures, testées sous Node.
 * - filtrage des actions du Studio en tapant (préfixes de mots, mots-clés, sous-chaîne, lettres dans l'ordre) ;
 * - suggestions selon la forme de la slide (ou pour tout le support) ;
 * - ordre final des lignes : l'action reconnue d'abord, sinon le texte part dans le moteur
 *   « Ajouter sur cette slide » (contenu ou consigne), toujours proposé en tapant.
 * Aucune dépendance au DOM : main.js fournit les actions ({ id, label, group, keywords, searchOnly, disabled }). */

/** Minuscules, sans accents, apostrophes et espaces normalisés. */
export function fold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'").replace(/[«»“”"]/g, ' ').replace(/\s+/g, ' ').trim();
}

const words = s => fold(s).split(/[\s'·:,—–/()]+/).filter(Boolean);
const LIST_KINDS = ['pillars', 'timeline', 'cycle'];
const CHART_KINDS = ['bar', 'line', 'donut', 'radar'];
const IMAGE_KINDS = ['photo', 'photo-round', 'cover', 'split', 'metrics', 'closing'];

/** Lettres de q dans l'ordre dans s (recherche approximative) : compacité 0..1, 0 si absent. */
function subsequence(q, s) {
  let i = 0;
  let first = -1;
  let last = -1;
  for (let j = 0; j < s.length && i < q.length; j++) {
    if (s[j] === q[i]) {
      if (first < 0) first = j;
      last = j;
      i++;
    }
  }
  if (i < q.length) return 0;
  return q.length / (last - first + 1);
}

/**
 * Pertinence d'une action pour la saisie (0 : écartée).
 * 1000 libellé exact · 900 libellé qui commence par la saisie · 700 chaque mot tapé commence un mot du libellé ·
 * 500 chaque mot tapé commence un mot du libellé, des mots-clés ou du groupe · 300 sous-chaîne du libellé ·
 * 100-200 lettres dans l'ordre (un seul mot tapé, 3 lettres au moins).
 */
export function scoreCommand(cmd, query) {
  const q = fold(query);
  if (!q) return 1;
  const label = fold(cmd?.label);
  if (!label) return 0;
  if (label === q) return 1000;
  if (q.length >= 2 && label.startsWith(q)) return 900;
  const qw = words(q);
  if (!qw.length) return 0;
  const lw = words(label);
  if (qw.every(w => lw.some(x => x.startsWith(w)))) return 700 - Math.min(lw.length, 40);
  const extra = [...(cmd.keywords || []).flatMap(words), ...words(cmd.group || '')];
  const all = lw.concat(extra);
  if (qw.every(w => all.some(x => x.startsWith(w)))) return 500 - Math.min(lw.length, 40);
  if (q.length >= 3 && label.includes(q)) return 300;
  if (qw.length === 1 && q.length >= 3) {
    const c = subsequence(q.replace(/\s/g, ''), label);
    if (c >= 0.34) return Math.round(100 + 100 * c);
  }
  return 0;
}

/** Actions retenues pour la saisie, de la plus pertinente à la moins pertinente (ordre d'origine à égalité). */
export function filterCommands(commands, query, { limit = 60 } = {}) {
  const q = fold(query);
  const out = [];
  (commands || []).forEach((c, i) => {
    if (!c || c.disabled) return;
    if (!q && c.searchOnly) return;
    const s = scoreCommand(c, q);
    // Réglage déjà en place (univers, police, forme actuels) : après les autres choix
    if (s > 0) out.push({ c, s: q && c.current ? s - 5 : s, i });
  });
  if (q) out.sort((a, b) => b.s - a.s || a.i - b.i);
  return out.slice(0, limit).map(x => ({ ...x.c, score: x.s }));
}

/** Saisie à confier au moteur plutôt qu'à l'action la mieux classée (phrase longue, texte à intégrer). */
export function preferEngine(query, best) {
  const q = fold(query);
  if (!q) return false;
  // Classe « mots du libellé ou mots-clés » (score ≥ 460) au moins
  if (!best || best.score < 450) return true;
  return words(q).length > 3;
}

const pad2 = n => String(n).padStart(2, '0');

/** Libellé de la portée : « Slide 03 · Piliers » ou « Tout le support ». */
export function scopeLabel(scope, index, formLabel) {
  return scope === 'deck' ? 'Tout le support' : `Slide ${pad2((index || 0) + 1)}${formLabel ? ` · ${formLabel}` : ''}`;
}

/**
 * Suggestions contextuelles (6 au plus). Chaque suggestion : { id, label, hint, action } avec action :
 *  { type: 'fill', text }    → texte placé dans le champ, curseur à la fin (à compléter) ;
 *  { type: 'run', text }     → consigne envoyée au moteur telle quelle ;
 *  { type: 'command', id }   → action du Studio ;
 *  { type: 'query', text }   → la saisie devient ce filtre (sous-liste : univers, formes, polices).
 * @param {object} slide slide affichée
 * @param {{ index:number, total:number, format:string, scope:'slide'|'deck', canShortenTitle?:boolean }} ctx
 */
export function paletteSuggestions(slide, ctx = {}) {
  const index = ctx.index || 0;
  const total = ctx.total || 1;
  const n = index + 1;
  const fmt = ctx.format === '16:9' ? '4:5' : '16:9';
  const fmtCmd = { id: 'sg-format', icon: fmt === '16:9' ? 'presentation' : 'layout-grid', label: `Passer en ${fmt}`, hint: fmt === '16:9' ? 'Présentation' : 'Carrousel LinkedIn', action: { type: 'command', id: fmt === '16:9' ? 'format-16-9' : 'format-4-5' } };
  const uni = { id: 'sg-univers', icon: 'palette', label: 'Changer d’univers…', hint: 'Couleurs, matières, titres', action: { type: 'query', text: 'Univers ' } };
  if (ctx.scope === 'deck') {
    return [
      { id: 'sg-replace-all', icon: 'pen-tool', label: 'Remplacer un mot partout…', hint: 'Sur toutes les slides', action: { type: 'fill', text: 'Remplace ' } },
      uni,
      fmtCmd,
      { id: 'sg-police', icon: 'type', label: 'Changer de police…', hint: '8 paires de polices', action: { type: 'query', text: 'Police ' } },
      { id: 'sg-closing', icon: 'plus', label: 'Ajouter une slide de clôture à la fin', hint: `Après la ${total}`, action: { type: 'run', text: `ajoute une slide clôture après la ${total}` } },
      { id: 'sg-present', icon: 'play', label: 'Présenter en plein écran', hint: 'F', action: { type: 'command', id: 'present' } }
    ];
  }
  const kind = slide?.kind || 'photo';
  const out = [];
  if (kind === 'pillars') out.push({ id: 'sg-add', icon: 'plus', label: 'Ajouter un pilier…', hint: 'Titre : explication', action: { type: 'fill', text: 'Ajoute un pilier : ' } });
  else if (kind === 'timeline' || kind === 'cycle') out.push({ id: 'sg-add', icon: 'plus', label: 'Ajouter une étape…', hint: kind === 'cycle' ? 'Au cycle' : 'À la frise', action: { type: 'fill', text: 'Ajoute une étape : ' } });
  else if (CHART_KINDS.includes(kind)) out.push({ id: 'sg-add', icon: 'plus', label: 'Ajouter une donnée…', hint: 'Libellé : valeur', action: { type: 'fill', text: 'Ajoute une donnée : ' } });
  else if (kind === 'metrics') out.push({ id: 'sg-add', icon: 'plus', label: 'Ajouter un chiffre clé…', hint: 'Valeur | libellé', action: { type: 'fill', text: 'Ajoute un chiffre clé : ' } });
  else if (kind === 'quote' || kind === 'infographic') out.push({ id: 'sg-add', icon: 'plus', label: 'Remplacer la citation…', hint: 'La phrase à citer', action: { type: 'fill', text: 'Remplace la citation par ' } });
  else out.push({ id: 'sg-add', icon: 'plus', label: 'Ajouter une conclusion…', hint: 'Une phrase sous le titre', action: { type: 'fill', text: 'Ajoute à la conclusion : ' } });
  out.push(fmtCmd);
  if (kind === 'quote') out.push({ id: 'sg-next', icon: 'plus', label: 'Ajouter une slide chiffres clés après', hint: `Après la ${n}`, action: { type: 'run', text: `ajoute une slide chiffres clés après la ${n}` } });
  else out.push({ id: 'sg-next', icon: 'plus', label: 'Ajouter une slide citation après', hint: `Après la ${n}`, action: { type: 'run', text: `ajoute une slide citation après la ${n}` } });
  if (slide?.image && IMAGE_KINDS.includes(kind)) out.push({ id: 'sg-warm', icon: 'image', label: 'Rendre l’image plus chaleureuse', hint: 'Nouvelle image', action: { type: 'run', text: 'rends l’image de cette slide plus chaleureuse' } });
  const longTitle = ctx.canShortenTitle ?? String(slide?.title || '').replace(/\s+/g, ' ').trim().length > 60;
  if (longTitle) out.push({ id: 'sg-short', icon: 'type', label: 'Raccourcir le titre', hint: 'Sans changer le sens', action: { type: 'run', text: 'raccourcis le titre' } });
  if (LIST_KINDS.includes(kind) || CHART_KINDS.includes(kind)) out.push({ id: 'sg-forme', icon: 'layout-grid', label: 'Changer la forme…', hint: '16 formes', action: { type: 'query', text: 'Forme ' } });
  out.push(uni);
  return out.slice(0, 6);
}

/**
 * Lignes de la palette pour une saisie : sections « Suggestions », « Actions » et la ligne du moteur.
 * @returns {{ sections: {id:string, title:string, rows:object[]}[], rows: object[] }} `rows` : ordre de navigation au clavier
 */
export function paletteRows(query, { commands = [], suggestions = [], scope = 'slide', target = '' } = {}) {
  const q = fold(query);
  const raw = String(query || '').trim();
  const sugg = q ? suggestions.filter(s => scoreCommand(s, q) > 0) : suggestions;
  // Action déjà proposée en suggestion : une seule ligne
  const viaSugg = new Set(sugg.filter(s => s.action?.type === 'command').map(s => s.action.id));
  const cmds = filterCommands(commands, q).filter(c => !viaSugg.has(c.id));
  const sections = [];
  const engine = raw ? [{
    id: 'engine', type: 'engine', text: raw,
    label: scope === 'deck' ? 'Appliquer à tout le support' : `Appliquer à la ${target || 'slide'}`,
    hint: raw.length > 90 ? `${raw.slice(0, 88).replace(/\s+\S*$/, '')}…` : raw
  }] : [];
  const best = cmds[0] && (!sugg[0] || cmds[0].score >= scoreCommand(sugg[0], q)) ? cmds[0] : (sugg[0] ? { ...sugg[0], score: scoreCommand(sugg[0], q) } : null);
  const engineFirst = preferEngine(q, best);
  if (engine.length && engineFirst) sections.push({ id: 'engine', title: 'Texte ou consigne', rows: engine });
  if (sugg.length) sections.push({ id: 'suggestions', title: 'Suggestions', rows: sugg.map(s => ({ ...s, type: 'suggestion' })) });
  if (cmds.length) sections.push({ id: 'actions', title: 'Actions', rows: cmds.map(c => ({ ...c, type: 'command' })) });
  if (engine.length && !engineFirst) sections.push({ id: 'engine', title: 'Texte ou consigne', rows: engine });
  // Saisie retenue d'abord quand elle est reconnue : la meilleure ligne passe en tête de sa section
  if (q && !engineFirst && best) {
    const sec = sections.find(s => s.rows.some(r => r.id === best.id));
    const i = sections.indexOf(sec);
    if (i > 0) { sections.splice(i, 1); sections.unshift(sec); }
  }
  return { sections, rows: sections.flatMap(s => s.rows) };
}
