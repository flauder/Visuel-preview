/* Données tabulaires importées (Excel .xlsx, .csv) : détection des tableaux, calculs locaux,
 * choix du graphique, slides et lignes de brief. Fonctions pures, sans réseau ni IA.
 * Rien n'est inventé : chaque chiffre affiché vient d'une cellule ou d'un calcul sur les cellules. */

// Espace insécable classique : présente dans toutes les polices du studio (l'espace fine U+202F ne l'est pas)
const NBSP = '\u00A0';

/* ---------- Lecture CSV ---------- */

/** Séparateur le plus probable (point-virgule en France, virgule, tabulation).
 * Seul le début du texte est examiné (20 lignes au plus) : aucun découpage du fichier entier. */
export function detectDelimiter(text) {
  const head = String(text || '').slice(0, 64 * 1024);
  const sample = head.split(/\r?\n/, 21).slice(0, 20).filter(Boolean);
  let best = ',', bestScore = -1;
  for (const d of [';', ',', '\t', '|']) {
    const counts = sample.map(l => splitCsvLine(l, d).length);
    if (!counts.length) continue;
    const mode = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)];
    const consistent = counts.filter(c => c === mode).length;
    const score = mode > 1 ? consistent * mode : 0;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

function splitCsvLine(line, d) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Plafonds CSV : lignes de DONNÉES (l'en-tête n'est pas compté), colonnes et longueur d'une cellule. */
export const CSV_LIMITS = { maxRows: 5000, maxCols: 60, maxCellChars: 4000 };

/**
 * Analyse un texte CSV (guillemets, retours à la ligne entre guillemets) en grille de cellules typées.
 * Les limites s'appliquent pendant la lecture (aucune ligne ni colonne au-delà n'est allouée).
 * Le tableau renvoyé porte `truncated` (lignes ou colonnes non lues) et `truncatedRows` / `truncatedCols`.
 * `maxRows` compte les lignes de données : une ligne d'en-tête est lue en plus.
 */
export function parseCsv(text, { maxRows = CSV_LIMITS.maxRows, maxCols = CSV_LIMITS.maxCols, maxCellChars = CSV_LIMITS.maxCellChars } = {}) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const d = detectDelimiter(src);
  const rows = [];
  const limit = maxRows + 1; // + en-tête
  let row = [], cur = '', q = false, colsCut = false, i = 0;
  const pushCell = () => {
    if (row.length < maxCols) row.push(cur.length > maxCellChars ? cur.slice(0, maxCellChars) : cur);
    else colsCut = true;
    cur = '';
  };
  const pushRow = () => { pushCell(); rows.push(row); row = []; };
  for (; i < src.length && rows.length < limit; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { if (cur.length < maxCellChars) cur += '"'; i++; } else q = false; }
      else if (cur.length < maxCellChars) cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) pushCell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; pushRow(); }
    else if (cur.length < maxCellChars) cur += ch;
  }
  if (rows.length < limit && (cur || row.length)) pushRow();
  const rowsCut = rows.length >= limit && /\S/.test(src.slice(i, i + 65536));
  const out = rows.map(r => r.map(typeCsvCell));
  out.truncated = rowsCut || colsCut;
  out.truncatedRows = rowsCut;
  out.truncatedCols = colsCut;
  out.maxRows = maxRows;
  out.maxCols = maxCols;
  return out;
}

const MONTHS = [
  ['janvier', 'janv', 'jan', 'january'], ['fevrier', 'fevr', 'fev', 'feb', 'february'], ['mars', 'mar', 'march'],
  ['avril', 'avr', 'apr', 'april'], ['mai', 'may'], ['juin', 'jun', 'june'], ['juillet', 'juil', 'jul', 'july'],
  ['aout', 'aou', 'aug', 'august'], ['septembre', 'sept', 'sep', 'september'], ['octobre', 'oct', 'october'],
  ['novembre', 'nov', 'november'], ['decembre', 'dec', 'december']
];
export const MONTH_SHORT = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
const MONTH_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const fold = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/* Devises reconnues : symbole ou code, avant ou après le nombre. L'unité détectée est conservée telle quelle. */
const CURRENCY_SUFFIX = [
  [/(€|eur|euros?)$/i, '€'], [/(\$|usd|dollars?)$/i, '$'], [/(£|gbp)$/i, '£'],
  [/chf$/i, 'CHF'], [/(¥|jpy)$/i, '¥'], [/cad$/i, 'CAD']
];
const CURRENCY_PREFIX = [[/^€/, '€'], [/^(us)?\$/i, '$'], [/^£/, '£'], [/^¥/, '¥'], [/^chf\s*/i, 'CHF']];

/** Nombre écrit à la française ou à l'anglaise : « 1 234,5 », « 1,234.5 », « 12 % », « 1 200 € », « $100 », « −25 ».
 * Renvoie { n, unit, decimals } : `decimals` = chiffres après la virgule tels qu'écrits (précision conservée). */
export function parseLocaleNumber(raw) {
  let s = String(raw ?? '').trim().replace(/[\u2212\u2013]/g, '-');
  if (!s) return null;
  let unit = '';
  if (/%\s*$/.test(s)) { unit = '%'; s = s.replace(/\s*%\s*$/, ''); }
  else {
    for (const [re, u] of CURRENCY_SUFFIX) if (re.test(s)) { unit = u; s = s.replace(re, '').trim(); break; }
    if (!unit) {
      // Signe avant le symbole : « -$25 », « −€ 12 »
      const sign = /^[+-]/.test(s) ? s[0] : '';
      const body = sign ? s.slice(1).trim() : s;
      for (const [re, u] of CURRENCY_PREFIX) if (re.test(body)) { unit = u; s = sign + body.replace(re, '').trim(); break; }
    }
  }
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[\s\u00A0\u202F']/g, '');
  let decimals = 0;
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) { decimals = (/,(\d+)$/.exec(s)?.[1] || '').length; s = s.replace(/\./g, '').replace(',', '.'); }
  else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) { decimals = (/\.(\d+)$/.exec(s)?.[1] || '').length; s = s.replace(/,/g, ''); }
  else { s = s.replace(',', '.'); decimals = (/\.(\d+)$/.exec(s)?.[1] || '').length; }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s) * (neg ? -1 : 1);
  return Number.isFinite(n) ? { n, unit, decimals } : null;
}

const CURRENCY_FORMAT = { '€': '#,##0 "€"', '$': '"$"#,##0', '£': '"£"#,##0', CHF: '#,##0 "CHF"', '¥': '"¥"#,##0', CAD: '#,##0 "CAD"' };
const withDecimals = (fmt, d) => (d > 0 ? fmt.replace('#,##0', `#,##0.${'0'.repeat(Math.min(6, d))}`) : fmt);

function parseDateString(s) {
  const t = String(s || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

function typeCsvCell(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  const iso = parseDateString(s);
  if (iso) return { v: iso, t: 'd' };
  const num = parseLocaleNumber(s);
  if (num) {
    // Précision d'origine conservée : « 0,4 % » → format 0.0 % ; devise conservée : « $100 » → format "$"
    if (num.unit === '%') return { v: num.n / 100, t: 'n', z: num.decimals ? `0.${'0'.repeat(Math.min(6, num.decimals))}%` : '0%' };
    if (CURRENCY_FORMAT[num.unit]) return { v: num.n, t: 'n', z: withDecimals(CURRENCY_FORMAT[num.unit], num.decimals) };
    return { v: num.n, t: 'n', z: num.decimals ? `0.${'0'.repeat(Math.min(6, num.decimals))}` : 'General' };
  }
  return { v: s, t: 's' };
}

/* ---------- Périodes ---------- */

/** Index de mois (0-11) d'un libellé, ou -1. */
export function monthIndex(label) {
  const f = fold(label).replace(/\.$/, '');
  const word = f.split(/[\s\-/]+/)[0];
  for (let i = 0; i < 12; i++) if (MONTHS[i].includes(word)) return i;
  return -1;
}

/** Un libellé désigne-t-il une période (mois, trimestre, semestre, semaine, année, date) ? */
export function isPeriodLabel(label) {
  const f = fold(label);
  if (!f) return false;
  if (monthIndex(f) >= 0) return true;
  if (/^(t|q)[1-4](\s*[-/]?\s*(19|20)\d{2})?$/.test(f)) return true;
  if (/^(s|h)[12](\s*[-/]?\s*(19|20)\d{2})?$/.test(f)) return true;
  if (/^(sem(aine)?|week|wk|s)\.?\s*\d{1,2}$/.test(f)) return true;
  if (/^(mois|month|jour|day|annee|year)\s*\d{1,4}$/.test(f)) return true;
  if (/^(19|20)\d{2}$/.test(f)) return true;
  if (/^(19|20)\d{2}[-/](0?[1-9]|1[0-2])$/.test(f)) return true;
  if (/^(0?[1-9]|1[0-2])[-/](19|20)\d{2}$/.test(f)) return true;
  if (parseDateString(f)) return true;
  if (/^(trimestre|semestre)\s*\d/.test(f)) return true;
  return false;
}

/** Libellé court lisible sur un axe : « Janvier » → « Janv. », « 2026-03-01 » → « Mars 2026 ». */
export function shortPeriodLabel(label, { short = false } = {}) {
  const s = String(label ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) {
    const mi = Number(iso[2]) - 1;
    return iso[3] === '01' ? `${short ? MONTH_SHORT[mi] : MONTH_LONG[mi].replace(/^./, c => c.toUpperCase())} ${short ? iso[1].slice(2) : iso[1]}` : `${iso[3]}/${iso[2]}/${iso[1].slice(2)}`;
  }
  if (short) {
    const mi = monthIndex(s);
    if (mi >= 0 && fold(s).split(/\s+/).length === 1) return MONTH_SHORT[mi];
  }
  return s;
}

/* ---------- Détection des tableaux ---------- */

const cellKind = c => (!c ? 'empty' : c.t === 'n' ? 'num' : c.t === 'd' ? 'date' : c.t === 'b' ? 'text' : c.t === 'e' ? 'empty' : (String(c.v).trim() ? 'text' : 'empty'));
const filled = row => (row || []).filter(c => cellKind(c) !== 'empty').length;

function unitFromFormat(z = '') {
  const f = String(z || '');
  if (/%/.test(f.replace(/"[^"]*"/g, ''))) return '%';
  if (/€|\[\$€|EUR/i.test(f)) return '€';
  if (/£|\[\$£|GBP/i.test(f)) return '£';
  if (/¥|\[\$¥|JPY/i.test(f)) return '¥';
  if (/"CHF"|\[\$CHF/i.test(f)) return 'CHF';
  if (/"CAD"|\[\$CAD/i.test(f)) return 'CAD';
  if (/\[\$\$|^\$|"\$"|USD/.test(f)) return '$';
  return '';
}

/** Décimales affichées par un format Excel (pour un pourcentage : décimales du pourcentage, 0.0 % → 1). */
function decimalsFromFormat(z = '') {
  const f = String(z || '').replace(/"[^"]*"/g, '').split(';')[0];
  const m = /\.(0+)/.exec(f);
  return m ? m[1].length : (/^general$/i.test(f) || !f ? null : 0);
}

/** Unité explicite donnée par l'en-tête de colonne (« Budget ($) », « CA en USD », « Taux (%) »). */
function unitFromName(fname) {
  if (/%|pourcentage/.test(fname)) return '%h';
  if (/\$|\busd\b|dollar/.test(fname)) return '$';
  if (/£|\bgbp\b|sterling/.test(fname)) return '£';
  if (/\bchf\b|franc suisse/.test(fname)) return 'CHF';
  if (/€|\beur\b|euros?\b/.test(fname)) return '€';
  return '';
}

const YEAR_NAME_RE = /\b(annee|annees|an|ans|year|years|exercice|millesime|fy)\b/;

/** Colonne d'années (2022, 2023…) : à proposer comme axe temporel, jamais comme mesure. */
function isYearColumn(fname, values, index) {
  if (values.length < 2) return false;
  if (!values.every(v => Number.isInteger(v) && v >= 1900 && v <= 2100)) return false;
  if (YEAR_NAME_RE.test(fname)) return true;
  // Sans nom explicite : première colonne, années consécutives (croissantes ou décroissantes)
  if (index !== 0) return false;
  const step = values[1] - values[0];
  return Math.abs(step) === 1 && values.every((v, i) => i === 0 || v - values[i - 1] === step);
}

const NON_ADDITIVE_RE = /\b(moyen|moyenne|moy|taux|note|prix|panier|ratio|score|indice|part|pourcentage|marge|delai|duree moyenne|satisfaction|age|temperature|cours)\b/;
const SHARE_RE = /\b(part|parts|repartition|ventilation|mix|poids|proportion)\b/;

/**
 * Tableaux d'une grille : blocs de lignes contiguës, ligne d'en-tête, colonnes typées.
 * @param {Array<Array<{v:any,t:string,z?:string}|undefined>>} rows
 * @returns {Array<{id:string,title:string,headerRow:number,firstRow:number,lastRow:number,colStart:number,columns:Array,rows:Array}>}
 */
export function detectTables(rows, { sheetName = '' } = {}) {
  const grid = Array.isArray(rows) ? rows : [];
  const tables = [];
  let r = 0;
  let pendingTitle = '';
  while (r < grid.length) {
    if (!filled(grid[r])) { r++; continue; }
    // Bloc de lignes non vides
    let end = r;
    while (end + 1 < grid.length && filled(grid[end + 1])) end++;
    const block = [];
    for (let k = r; k <= end; k++) block.push(k);
    // Un bloc d'une seule ligne avec une seule cellule texte : titre du tableau suivant
    if (block.length === 1 && filled(grid[r]) === 1) {
      const c = (grid[r] || []).find(x => cellKind(x) === 'text');
      if (c) pendingTitle = String(c.v).trim();
      r = end + 1;
      continue;
    }
    // Titre en tête de bloc (ligne d'une seule cellule texte suivie d'autres lignes)
    let start = r;
    let title = pendingTitle;
    while (start < end && filled(grid[start]) === 1 && cellKind((grid[start] || []).find(c => cellKind(c) !== 'empty')) === 'text') {
      title = String((grid[start] || []).find(c => cellKind(c) === 'text').v).trim();
      start++;
    }
    pendingTitle = '';
    const t = buildTable(grid, start, end, title, sheetName, tables.length);
    if (t) {
      // Lecture interrompue par un plafond (lignes ou colonnes) : le tableau qui touche la fin est partiel
      if (grid.truncated && (end >= grid.length - 1 || grid.truncatedCols)) {
        t.truncated = true;
        t.truncatedRows = !!grid.truncatedRows && end >= grid.length - 1;
        t.truncatedCols = !!grid.truncatedCols;
        t.maxRows = grid.maxRows || null;
      }
      tables.push(t);
    }
    r = end + 1;
  }
  return tables;
}

function buildTable(grid, start, end, title, sheetName, idx) {
  // Colonnes occupées
  let c0 = Infinity, c1 = -1;
  for (let k = start; k <= end; k++) (grid[k] || []).forEach((c, ci) => { if (cellKind(c) !== 'empty') { c0 = Math.min(c0, ci); c1 = Math.max(c1, ci); } });
  if (c1 < 0 || c1 - c0 < 1) return null; // une seule colonne : pas un tableau exploitable
  // En-tête : première ligne majoritairement texte suivie d'au moins une ligne contenant des nombres
  let headerRow = -1;
  for (let k = start; k < Math.min(end, start + 5); k++) {
    const cells = (grid[k] || []).slice(c0, c1 + 1);
    const nText = cells.filter(c => cellKind(c) === 'text').length;
    const nNum = cells.filter(c => cellKind(c) === 'num').length;
    const next = (grid[k + 1] || []).slice(c0, c1 + 1);
    if (nText >= 2 && nNum === 0 && next.some(c => cellKind(c) === 'num')) { headerRow = k; break; }
  }
  const firstRow = headerRow >= 0 ? headerRow + 1 : start;
  if (end - firstRow + 1 < 2) return null;
  const width = c1 - c0 + 1;
  const headers = Array.from({ length: width }, (_, j) => {
    const h = headerRow >= 0 ? (grid[headerRow] || [])[c0 + j] : null;
    return h && cellKind(h) !== 'empty' ? String(h.v).trim() : `Colonne ${j + 1}`;
  });
  const dataRows = [];
  for (let k = firstRow; k <= end; k++) dataRows.push((grid[k] || []).slice(c0, c1 + 1));
  const columns = headers.map((name, j) => describeColumn(name, dataRows.map(row => row[j]), j));
  if (!columns.some(c => c.type === 'number')) return null;
  return {
    id: `${sheetName || 'csv'}#${idx}`,
    sheet: sheetName,
    title: title || '',
    headerRow,
    firstRow,
    lastRow: end,
    colStart: c0,
    columns,
    rows: dataRows.map(row => row.map(c => (cellKind(c) === 'empty' ? null : c.v)))
  };
}

function describeColumn(name, cells, index = -1) {
  const kinds = cells.map(cellKind);
  const nonEmpty = kinds.filter(k => k !== 'empty').length || 1;
  const nNum = kinds.filter(k => k === 'num').length;
  const nDate = kinds.filter(k => k === 'date').length;
  const texts = cells.filter((c, i) => kinds[i] === 'text').map(c => String(c.v));
  const fname = fold(name);
  const values = cells.filter((c, i) => kinds[i] === 'num').map(c => c.v);
  let type = 'text';
  if (nNum / nonEmpty >= 0.8 && nNum >= 2) type = 'number';
  else if (nDate / nonEmpty >= 0.8) type = 'date';
  // Années numériques (2022, 2023, 2024) : axe temporel, pas une mesure à additionner
  if (type === 'number' && nNum === nonEmpty && isYearColumn(fname, values, index)) {
    return { name, type: 'period', temporal: true, unit: '', decimals: 0, additive: false, share: false, years: true };
  }
  const periodShare = texts.length ? texts.filter(isPeriodLabel).length / texts.length : 0;
  const temporal = type === 'date' || (type === 'text' && periodShare >= 0.8);
  const formats = cells.filter((c, i) => kinds[i] === 'num').map(c => c.z || '');
  // Unités des cellules : la devise ou le % écrits dans les cellules priment ; plusieurs unités → aucune (signalé)
  const fmtUnits = [...new Set(formats.map(unitFromFormat).filter(Boolean))];
  const mixedUnits = fmtUnits.length > 1;
  let unit = mixedUnits ? '' : (fmtUnits[0] || '');
  if (!unit && !mixedUnits) {
    unit = unitFromName(fname);
    if (!unit && /\bht\b|\bttc\b|chiffre d.affaires|\bca\b|montant|budget|cout|recette|depense/.test(fname)) unit = '€';
    else if (!unit && /\btaux\b/.test(fname)) unit = '%h'; // pourcentage écrit en valeur (12 = 12 %)
  }
  const decs = formats.map(decimalsFromFormat).filter(d => d != null);
  // Décimales : celles du format (Excel) ou de la saisie (CSV) ; sinon déduites des valeurs (pourcentages : ×100)
  const inferred = inferDecimals(unit === '%' ? values.map(v => v * 100) : values);
  return {
    name,
    type,
    temporal,
    unit,
    mixedUnits,
    decimals: decs.length ? Math.max(...decs) : inferred,
    additive: type === 'number' && !NON_ADDITIVE_RE.test(fname) && unit !== '%' && unit !== '%h',
    share: SHARE_RE.test(fname)
  };
}

function inferDecimals(values) {
  let d = 0;
  for (const v of values.slice(0, 500)) {
    if (!Number.isFinite(v)) continue;
    // Représentation courte (évite 0.30000000000000004)
    const str = String(Number(v.toPrecision(12)));
    const m = /\.(\d+)$/.exec(str);
    if (m) d = Math.max(d, Math.min(4, m[1].length));
  }
  return d;
}

/** Colonne de libellés (période en priorité) et colonnes numériques proposées. */
export function defaultSelection(table) {
  const cols = table?.columns || [];
  let labelCol = cols.findIndex(c => c.temporal);
  if (labelCol < 0) labelCol = cols.findIndex(c => c.type === 'text');
  if (labelCol < 0) labelCol = cols.findIndex(c => c.type !== 'number');
  const valueCols = cols.map((c, i) => (c.type === 'number' && i !== labelCol ? i : -1)).filter(i => i >= 0);
  return { labelCol, valueCol: valueCols[0] ?? -1, valueCols };
}

/* ---------- Calculs ---------- */

const TOTAL_ROW_RE = /^(total|totaux|sous[- ]total|ensemble|somme|cumul|grand total)\b/;

/** Séries (libellé, valeur) d'une colonne ; les lignes « Total » sont écartées des calculs. */
export function extractSeries(table, labelCol, valueCol) {
  const out = [];
  let totalRow = null;
  for (const row of table?.rows || []) {
    const v = row[valueCol];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const rawLabel = labelCol >= 0 ? row[labelCol] : null;
    const label = rawLabel == null ? `Ligne ${out.length + 1}` : String(rawLabel).trim();
    if (TOTAL_ROW_RE.test(fold(label))) { totalRow = { label, value: v }; continue; }
    out.push({ label, value: v });
  }
  return { points: out, totalRow };
}

/**
 * Statistiques d'une série : total (si additif), moyenne, début/fin, évolution, extrêmes, top 5, tendance.
 * @param {{label:string,value:number}[]} points
 */
export function computeStats(points, { additive = true, temporal = false } = {}) {
  const vals = points.map(p => p.value);
  const n = vals.length;
  if (!n) return null;
  const sum = vals.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  let maxI = 0, minI = 0;
  vals.forEach((v, i) => { if (v > vals[maxI]) maxI = i; if (v < vals[minI]) minI = i; });
  const first = points[0], last = points[n - 1];
  const delta = last.value - first.value;
  const deltaPct = first.value !== 0 ? (delta / Math.abs(first.value)) * 100 : null;
  // Pente de la régression linéaire rapportée à la moyenne, sur toute la période
  let trend = 'stable', slopeRel = 0;
  if (n >= 3) {
    const xm = (n - 1) / 2;
    let num = 0, den = 0;
    vals.forEach((v, i) => { num += (i - xm) * (v - mean); den += (i - xm) ** 2; });
    const slope = den ? num / den : 0;
    slopeRel = mean !== 0 ? (slope * (n - 1)) / Math.abs(mean) : 0;
    if (slopeRel > 0.05) trend = 'hausse';
    else if (slopeRel < -0.05) trend = 'baisse';
  } else if (n === 2 && deltaPct != null) {
    trend = deltaPct > 5 ? 'hausse' : deltaPct < -5 ? 'baisse' : 'stable';
  }
  const top5 = points.map((p, i) => ({ ...p, i })).sort((a, b) => b.value - a.value || a.i - b.i).slice(0, 5).map(({ label, value }) => ({ label, value }));
  return {
    n,
    total: additive ? sum : null,
    sum,
    mean,
    first,
    last,
    delta,
    deltaPct,
    max: points[maxI],
    min: points[minI],
    top5,
    trend,
    slopeRel,
    temporal
  };
}

/** Les valeurs forment-elles les parts d'un tout (≈ 100 % ou ≈ 1) ? */
export function isPartsOfWhole(points, column = {}) {
  const vals = points.map(p => p.value);
  if (vals.length < 2 || vals.length > 8 || vals.some(v => v < 0)) return false;
  const sum = vals.reduce((a, b) => a + b, 0);
  if (column.unit === '%' && Math.abs(sum - 1) <= 0.02) return true;
  if ((column.unit === '%h' || /%/.test(column.name || '')) && Math.abs(sum - 100) <= 2) return true;
  if (column.share && column.additive !== false) return true;
  return false;
}

/** Graphique adapté : anneau pour des parts d'un tout, courbe pour une série temporelle, barres sinon. */
export function chooseChart({ points = [], column = {}, temporal = false } = {}) {
  if (isPartsOfWhole(points, column)) return 'donut';
  if (temporal && points.length >= 3) return 'line';
  return 'bar';
}

/* ---------- Formats ---------- */

/** Nombre à la française : espace fine insécable pour les milliers, virgule décimale. */
export function formatNumberFr(v, decimals = 0) {
  if (!Number.isFinite(v)) return '';
  const s = Math.abs(v).toFixed(decimals);
  const [int, dec] = s.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${v < 0 && Number(s) !== 0 ? '−' : ''}${grouped}${dec ? ',' + dec : ''}`;
}

/** Valeur avec son unité, arrondie selon le format de la cellule. compact : 2,59 M€ / 268,7 k€. */
export function formatValue(v, column = {}, { compact = false } = {}) {
  if (!Number.isFinite(v)) return '';
  const unit = column.unit || '';
  const dec = Number.isFinite(column.decimals) ? column.decimals : 0;
  if (unit === '%') return `${formatNumberFr(v * 100, dec)}${NBSP}%`;
  if (unit === '%h') return `${formatNumberFr(v, dec)}${NBSP}%`;
  const abs = Math.abs(v);
  if (compact && abs >= 1e6) return `${formatNumberFr(v / 1e6, abs >= 1e8 ? 0 : abs >= 1e7 ? 1 : 2)}${NBSP}M${unit || ''}`.trim();
  if (compact && abs >= 1e4) return `${formatNumberFr(v / 1e3, abs >= 1e6 ? 0 : 1)}${NBSP}k${unit || ''}`.trim();
  const s = formatNumberFr(v, dec);
  return unit ? `${s}${NBSP}${unit}` : s;
}

/** Variation en % signée : « +47,3 % ». */
export function formatPct(p) {
  if (p == null || !Number.isFinite(p)) return '';
  const r = Math.round(p * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${formatNumberFr(Math.abs(r), Math.abs(r) % 1 ? 1 : 0)}${NBSP}%`;
}

/** Variation d'un taux (points de pourcentage). */
function formatPointDelta(delta, column) {
  const pts = column.unit === '%' ? delta * 100 : delta;
  const r = Math.round(pts * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${formatNumberFr(Math.abs(r), Math.abs(r) % 1 ? 1 : 0)}${NBSP}pt${Math.abs(r) >= 2 ? 's' : ''}`;
}

/* ---------- Données du graphique (format « Libellé : valeur » du moteur de rendu) ---------- */

const cleanLabel = s => String(s ?? '').replace(/[:|=\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 22);

/** Échelle d'affichage commune à toute la série (k€, M€) pour des étiquettes courtes. */
export function chartScale(points, column = {}) {
  const maxAbs = Math.max(0, ...points.map(p => Math.abs(p.value)));
  const u = column.unit || '';
  if (u === '%') return { factor: 100, unit: '%', decimals: column.decimals ?? 0 };
  if (u === '%h') return { factor: 1, unit: '%', decimals: column.decimals ?? 0 };
  if (maxAbs >= 1e7) return { factor: 1e-6, unit: `M${u}`, decimals: 1 };
  if (maxAbs >= 1e4) return { factor: 1e-3, unit: `k${u}`, decimals: 1 };
  return { factor: 1, unit: u, decimals: column.decimals ?? 0 };
}

/** Points effectivement représentés par le graphique (même fenêtre que le rendu). */
export function chartWindow(points, kind = 'bar', { temporal = false } = {}) {
  let pts = points.slice();
  if (kind === 'bar' && !temporal) pts = pts.slice().sort((a, b) => b.value - a.value).slice(0, 6);
  if (kind === 'bar' && temporal) pts = pts.slice(-6);
  if (kind === 'line') pts = pts.slice(-12);
  if (kind === 'donut' && pts.length > 5) {
    const sorted = pts.slice().sort((a, b) => b.value - a.value);
    const rest = sorted.slice(4).reduce((a, b) => a + b.value, 0);
    pts = [...sorted.slice(0, 4), { label: 'Autres', value: rest }];
  }
  return pts;
}

/** Lignes « Libellé : valeur » pour le moteur de rendu, avec l'unité d'affichage. */
export function buildChartData(points, column = {}, kind = 'bar', { temporal = false } = {}) {
  const pts = chartWindow(points, kind, { temporal });
  const sc = chartScale(pts, column);
  // Précision suffisante : une valeur non nulle n'est jamais arrondie à 0 (ex. 0,04 % avec un format 0 %)
  let dec = sc.decimals;
  const roundsToZero = d => pts.some(p => p.value !== 0 && Math.round(p.value * sc.factor * 10 ** d) === 0);
  while (dec < 4 && roundsToZero(dec)) dec++;
  const short = kind === 'line' && pts.length > 7;
  const lines = pts.map(p => {
    const v = Math.round(p.value * sc.factor * 10 ** dec) / 10 ** dec;
    return `${cleanLabel(shortPeriodLabel(p.label, { short })) || '—'} : ${v}`;
  });
  return { chartData: lines.join('\n'), chartUnit: sc.unit, count: pts.length };
}

/* ---------- Slides et brief ---------- */

const lc = s => String(s || '').replace(/^./, c => c.toLocaleLowerCase('fr-FR'));
const periodWord = label => {
  const mi = monthIndex(label);
  if (mi >= 0 && fold(label).split(/\s+/).length === 1) return MONTH_LONG[mi];
  return shortPeriodLabel(label);
};

/**
 * Analyse complète d'une colonne : statistiques, graphique choisi, slides et lignes de brief.
 * @returns {null|{stats, chart, slides, briefLines, headline}}
 */
export function analyzeColumn(table, { labelCol, valueCol } = {}) {
  const col = table?.columns?.[valueCol];
  if (!col || col.type !== 'number') return null;
  const labelColumn = table.columns[labelCol] || { name: 'Libellé', temporal: false };
  const temporal = !!labelColumn.temporal;
  const { points, totalRow } = extractSeries(table, labelCol, valueCol);
  if (points.length < 2) return null;
  // Fichier tronqué par un plafond de lecture : aucun total ni comptage présenté comme complet
  const partial = !!table.truncated;
  const partialNote = partial
    ? `Fichier tronqué : ${table.truncatedRows && table.maxRows ? `seules les ${formatNumberFr(table.maxRows)} premières lignes ont été lues` : 'colonnes au-delà de la limite non lues'} ; chiffres partiels.`
    : '';
  const warnings = [];
  if (partialNote) warnings.push(partialNote);
  if (col.mixedUnits) warnings.push(`Unités différentes dans la colonne « ${col.name} » : valeurs affichées sans unité.`);
  const stats = computeStats(points, { additive: col.additive, temporal });
  const chart = chooseChart({ points, column: col, temporal });
  const fmt = v => formatValue(v, col);
  const fmtC = v => formatValue(v, col, { compact: true });
  const what = col.name;
  const by = lc(labelColumn.name || '');
  const rate = col.unit === '%' || col.unit === '%h';
  const evo = rate ? formatPointDelta(stats.delta, col) : formatPct(stats.deltaPct);
  const totalWord = partial ? `total partiel (${formatNumberFr(stats.n)} lignes lues)` : 'total';
  const lines = [];
  const facts = [];
  if (chart === 'donut') {
    const top = stats.max;
    const sum = stats.sum || 1;
    const share = col.unit === '%' || col.unit === '%h' ? fmt(top.value) : formatPct((top.value / sum) * 100).replace(/^\+/, '');
    facts.push({ value: share, label: `${top.label}, première part` });
    lines.push(`${what} : ${points.map(p => `${p.label} ${col.unit === '%' || col.unit === '%h' ? fmt(p.value) : formatPct((p.value / sum) * 100).replace(/^\+/, '')}`).join(', ')}`);
    lines.push(`Première part : ${top.label} (${share})`);
  } else {
    if (stats.total != null) {
      lines.push(`${what} : ${totalWord} ${fmt(stats.total)}, moyenne ${fmt(stats.mean)} par ${by || 'ligne'}`);
      facts.push({ value: fmtC(stats.total), label: `${what}, ${partial ? 'total partiel' : 'total'}` });
    } else {
      lines.push(`${what} : moyenne ${fmt(stats.mean)}`);
      facts.push({ value: fmt(stats.mean), label: `${what}, moyenne` });
    }
    if (temporal) {
      lines.push(`Évolution : de ${fmt(stats.first.value)} (${stats.first.label}) à ${fmt(stats.last.value)} (${stats.last.label}), soit ${evo}`);
      if (evo) facts.push({ value: evo, label: `${shortPeriodLabel(stats.first.label)} → ${shortPeriodLabel(stats.last.label)}` });
    }
    lines.push(`Maximum : ${fmt(stats.max.value)} (${stats.max.label}) ; minimum : ${fmt(stats.min.value)} (${stats.min.label})`);
    if (!temporal || stats.n > 5) lines.push(`Top ${Math.min(5, stats.n)} : ${stats.top5.map(p => p.label).join(', ')}`);
    if (temporal && stats.n >= 3) lines.push(`Tendance : ${stats.trend}`);
    if (!temporal) facts.push({ value: fmtC(stats.max.value), label: `${stats.max.label}, en tête` });
  }
  if (partialNote) lines.push(partialNote);

  const { chartData, chartUnit } = buildChartData(points, col, chart, { temporal });
  // Indicateurs du graphique calculés sur la fenêtre effectivement représentée (ex. 12 dernières périodes)
  const shown = chartWindow(points, chart, { temporal });
  const windowed = temporal && chart !== 'donut' && shown.length < points.length;
  const ws = windowed ? computeStats(shown, { additive: col.additive, temporal }) : stats;
  const wEvo = windowed ? (rate ? formatPointDelta(ws.delta, col) : formatPct(ws.deltaPct)) : evo;
  const windowNote = windowed ? ` ${shown.length} dernières périodes sur ${points.length}.` : '';
  const ctxTitle = table.title ? table.title : '';
  let chartTitle, chartCaption;
  if (chart === 'donut') {
    chartTitle = by ? `${what} par ${by}` : what;
    chartCaption = `${stats.max.label} en tête : ${facts[0].value}.`;
  } else if (chart === 'line') {
    chartTitle = `${what}, de ${periodWord(ws.first.label)} à ${periodWord(ws.last.label)}`;
    chartCaption = `${wEvo ? `${rate ? 'Variation' : 'Évolution'} ${wEvo}. ` : ''}Pic : ${fmt(ws.max.value)} (${periodWord(ws.max.label)}).${windowNote}`;
  } else if (windowed) {
    chartTitle = `${what}, de ${periodWord(ws.first.label)} à ${periodWord(ws.last.label)}`;
    chartCaption = `${ws.max.label} en tête avec ${fmt(ws.max.value)}.${windowNote}`;
  } else {
    chartTitle = by ? `${what} par ${by}` : what;
    chartCaption = `${stats.max.label} en tête avec ${fmt(stats.max.value)}${stats.n > 6 ? ` (6 premiers sur ${stats.n})` : ''}.`;
  }
  if (partial) chartCaption += ' Données partielles (fichier tronqué).';
  const dataWarning = warnings.join(' ');
  const chartSlide = {
    kind: chart,
    title: chartTitle,
    caption: chartCaption,
    chartData,
    chartUnit,
    dataSource: 'user',
    imagePrompt: '',
    image: '',
    ...(dataWarning ? { dataWarning } : {})
  };
  const slides = [chartSlide];
  if (chart !== 'donut' && facts.length >= 2) {
    const metric = facts.slice(0, 2);
    slides.push({
      kind: 'metrics',
      title: temporal && evo
        ? `${what} : ${evo} de ${periodWord(stats.first.label)} à ${periodWord(stats.last.label)}`
        : `${what} : ${stats.max.label} en tête`,
      caption: `${ctxTitle ? `${ctxTitle.replace(/[.\s]+$/, '')}. ` : ''}${temporal
        ? `Point haut : ${fmt(stats.max.value)} (${periodWord(stats.max.label)}). Point bas : ${fmt(stats.min.value)} (${periodWord(stats.min.label)}).`
        : `Moyenne : ${fmt(stats.mean)} sur ${stats.n} ${by || 'lignes'}.`}${partial ? ' Données partielles (fichier tronqué).' : ''}`,
      leftCol: `${metric[0].value} | ${metric[0].label}`,
      rightCol: `${metric[1].value} | ${metric[1].label}`,
      dataSource: 'user',
      imagePrompt: '',
      image: '',
      ...(dataWarning ? { dataWarning } : {})
    });
  }
  return { stats, chart, slides, briefLines: lines, facts, points, column: col, labelColumn, warnings, partial };
}

/* ---------- Blocs de données dans le brief ---------- */

export const DATA_BLOCK_PREFIX = 'Données importées —';

export function dataBlockHeader(fileName, table) {
  const where = [table?.sheet, table?.title].filter(Boolean).join(' · ');
  return `${DATA_BLOCK_PREFIX} ${fileName}${where ? ` · ${where}` : ''}`;
}

export function buildDataBlock(header, briefLines) {
  return [header, ...briefLines.map(l => `- ${l}`)].join('\n');
}

/**
 * Sépare le brief en texte à analyser et blocs de données importées (en-tête + lignes « - »).
 * @returns {{text:string, headers:string[]}}
 */
export function splitDataBlocks(brief) {
  const lines = String(brief || '').replace(/\r\n?/g, '\n').split('\n');
  const keep = [];
  const headers = [];
  let inBlock = false;
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith(DATA_BLOCK_PREFIX)) { inBlock = true; headers.push(t); continue; }
    if (inBlock) {
      if (/^[-•]\s/.test(t)) continue;
      inBlock = false;
    }
    keep.push(line);
  }
  return { text: keep.join('\n').replace(/\n{3,}/g, '\n\n').trim(), headers };
}

/** Remplace le bloc d'en-tête `header` (ou l'ajoute à la fin) sans toucher au reste du texte.
 * `block` vide : le bloc est retiré. `newHeaderBlock` peut porter un autre en-tête (changement de tableau). */
export function upsertBlock(brief, header, block) {
  const src = String(brief || '');
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const i = header ? lines.findIndex(l => l.trim() === header) : -1;
  if (i < 0) {
    if (!block) return src;
    return src.trim() ? `${src.replace(/\s+$/, '')}\n\n${block}` : block;
  }
  let j = i + 1;
  while (j < lines.length && /^[-•]\s/.test(lines[j].trim())) j++;
  const out = [...lines.slice(0, i), ...(block ? block.split('\n') : []), ...lines.slice(j)];
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Insère des slides de données avant la clôture (ou à la fin). */
export function insertDataSlides(slides, dataSlides) {
  const list = Array.isArray(slides) ? slides.slice() : [];
  if (!dataSlides?.length) return list;
  let at = list.length;
  if (list.length && list[list.length - 1]?.kind === 'closing') at = list.length - 1;
  list.splice(at, 0, ...dataSlides);
  return list;
}
