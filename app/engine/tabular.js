/* Données tabulaires importées (Excel .xlsx, .csv) : détection des tableaux, calculs locaux,
 * choix du graphique, slides et lignes de brief. Fonctions pures, sans réseau ni IA.
 * Rien n'est inventé : chaque chiffre affiché vient d'une cellule ou d'un calcul sur les cellules. */

// Espace insécable classique : présente dans toutes les polices du studio (l'espace fine U+202F ne l'est pas)
const NBSP = '\u00A0';

/* ---------- Lecture CSV ---------- */

/** Séparateur le plus probable (point-virgule en France, virgule, tabulation). */
export function detectDelimiter(text) {
  const sample = String(text || '').split(/\r?\n/).slice(0, 20).filter(Boolean);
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

/** Analyse un texte CSV (guillemets, retours à la ligne entre guillemets) en grille de cellules typées. */
export function parseCsv(text, { maxRows = 5000, maxCols = 60 } = {}) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const d = detectDelimiter(src);
  const rows = [];
  let row = [], cur = '', q = false;
  const pushCell = () => { row.push(cur); cur = ''; };
  const pushRow = () => { pushCell(); rows.push(row); row = []; };
  for (let i = 0; i < src.length && rows.length < maxRows; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) pushCell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; pushRow(); }
    else cur += ch;
  }
  if (cur || row.length) pushRow();
  return rows.map(r => r.slice(0, maxCols).map(typeCsvCell));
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

/** Nombre écrit à la française ou à l'anglaise : « 1 234,5 », « 1,234.5 », « 12 % », « 1 200 € ». */
export function parseLocaleNumber(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  let unit = '';
  if (/%\s*$/.test(s)) unit = '%';
  else if (/(€|eur|euros?)\s*$/i.test(s) || /^€/.test(s)) unit = '€';
  else if (/^\$|\$\s*$/.test(s)) unit = '$';
  s = s.replace(/^[€$]\s*/, '').replace(/\s*(%|€|eur|euros?|\$)\s*$/i, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[\s\u00A0\u202F']/g, '');
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s) * (neg ? -1 : 1);
  return Number.isFinite(n) ? { n, unit } : null;
}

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
    if (num.unit === '%') return { v: num.n / 100, t: 'n', z: '0%' };
    return { v: num.n, t: 'n', z: num.unit === '€' ? '#,##0 "€"' : 'General' };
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
  if (/\[\$\$|^\$|"\$"/.test(f)) return '$';
  return '';
}

function decimalsFromFormat(z = '') {
  const f = String(z || '').replace(/"[^"]*"/g, '').split(';')[0];
  const m = /\.(0+)/.exec(f);
  return m ? m[1].length : (/^general$/i.test(f) || !f ? null : 0);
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
    if (t) tables.push(t);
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
  const columns = headers.map((name, j) => describeColumn(name, dataRows.map(row => row[j])));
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

function describeColumn(name, cells) {
  const kinds = cells.map(cellKind);
  const nonEmpty = kinds.filter(k => k !== 'empty').length || 1;
  const nNum = kinds.filter(k => k === 'num').length;
  const nDate = kinds.filter(k => k === 'date').length;
  const texts = cells.filter((c, i) => kinds[i] === 'text').map(c => String(c.v));
  let type = 'text';
  if (nNum / nonEmpty >= 0.8 && nNum >= 2) type = 'number';
  else if (nDate / nonEmpty >= 0.8) type = 'date';
  const periodShare = texts.length ? texts.filter(isPeriodLabel).length / texts.length : 0;
  const temporal = type === 'date' || (type === 'text' && periodShare >= 0.8);
  const formats = cells.filter((c, i) => kinds[i] === 'num').map(c => c.z || '');
  const fmtUnit = formats.map(unitFromFormat).find(Boolean) || '';
  const fname = fold(name);
  let unit = fmtUnit;
  if (!unit) {
    if (/€|\beur\b|euros?|\bht\b|\bttc\b|chiffre d.affaires|\bca\b|montant|budget|cout|recette|depense/.test(fname)) unit = '€';
    else if (/%|pourcentage|\btaux\b/.test(fname)) unit = '%h'; // pourcentage écrit en valeur (12 = 12 %)
  }
  const decs = formats.map(decimalsFromFormat).filter(d => d != null);
  const values = cells.filter((c, i) => kinds[i] === 'num').map(c => c.v);
  return {
    name,
    type,
    temporal,
    unit,
    decimals: decs.length ? Math.max(...decs) : inferDecimals(values),
    additive: type === 'number' && !NON_ADDITIVE_RE.test(fname) && unit !== '%' && unit !== '%h',
    share: SHARE_RE.test(fname)
  };
}

function inferDecimals(values) {
  let d = 0;
  for (const v of values.slice(0, 200)) {
    const s = String(v);
    const m = /\.(\d+)$/.exec(s);
    if (m) d = Math.max(d, Math.min(2, m[1].length));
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
  if (unit === '%') return `${formatNumberFr(v * 100, Math.max(0, dec - 2))}${NBSP}%`;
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
  if (u === '%') return { factor: 100, unit: '%', decimals: Math.max(0, (column.decimals ?? 0) - 2) };
  if (u === '%h') return { factor: 1, unit: '%', decimals: column.decimals ?? 0 };
  if (maxAbs >= 1e7) return { factor: 1e-6, unit: `M${u}`, decimals: 1 };
  if (maxAbs >= 1e4) return { factor: 1e-3, unit: `k${u}`, decimals: 1 };
  return { factor: 1, unit: u, decimals: column.decimals ?? 0 };
}

/** Lignes « Libellé : valeur » pour le moteur de rendu, avec l'unité d'affichage. */
export function buildChartData(points, column = {}, kind = 'bar', { temporal = false } = {}) {
  let pts = points.slice();
  if (kind === 'bar' && !temporal) pts = pts.slice().sort((a, b) => b.value - a.value).slice(0, 6);
  if (kind === 'bar' && temporal) pts = pts.slice(-6);
  if (kind === 'line') pts = pts.slice(-12);
  if (kind === 'donut' && pts.length > 5) {
    const sorted = pts.slice().sort((a, b) => b.value - a.value);
    const rest = sorted.slice(4).reduce((a, b) => a + b.value, 0);
    pts = [...sorted.slice(0, 4), { label: 'Autres', value: rest }];
  }
  const sc = chartScale(pts, column);
  const short = kind === 'line' && pts.length > 7;
  const lines = pts.map(p => {
    const v = Math.round(p.value * sc.factor * 10 ** sc.decimals) / 10 ** sc.decimals;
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
  const stats = computeStats(points, { additive: col.additive, temporal });
  const chart = chooseChart({ points, column: col, temporal });
  const fmt = v => formatValue(v, col);
  const fmtC = v => formatValue(v, col, { compact: true });
  const what = col.name;
  const by = lc(labelColumn.name || '');
  const rate = col.unit === '%' || col.unit === '%h';
  const evo = rate ? formatPointDelta(stats.delta, col) : formatPct(stats.deltaPct);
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
      lines.push(`${what} : total ${fmt(stats.total)}, moyenne ${fmt(stats.mean)} par ${by || 'ligne'}`);
      facts.push({ value: fmtC(stats.total), label: `${what}, total` });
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

  const { chartData, chartUnit } = buildChartData(points, col, chart, { temporal });
  const ctxTitle = table.title ? table.title : '';
  let chartTitle, chartCaption;
  if (chart === 'donut') {
    chartTitle = by ? `${what} par ${by}` : what;
    chartCaption = `${stats.max.label} en tête : ${facts[0].value}.`;
  } else if (chart === 'line') {
    chartTitle = `${what}, de ${periodWord(stats.first.label)} à ${periodWord(stats.last.label)}`;
    chartCaption = `${evo ? `${rate ? 'Variation' : 'Évolution'} ${evo}. ` : ''}Pic : ${fmt(stats.max.value)} (${periodWord(stats.max.label)}).`;
  } else {
    chartTitle = by ? `${what} par ${by}` : what;
    chartCaption = `${stats.max.label} en tête avec ${fmt(stats.max.value)}${stats.n > 6 ? ` (6 premiers sur ${stats.n})` : ''}.`;
  }
  const chartSlide = {
    kind: chart,
    title: chartTitle,
    caption: chartCaption,
    chartData,
    chartUnit,
    dataSource: 'user',
    imagePrompt: '',
    image: ''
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
        : `Moyenne : ${fmt(stats.mean)} sur ${stats.n} ${by || 'lignes'}.`}`,
      leftCol: `${metric[0].value} | ${metric[0].label}`,
      rightCol: `${metric[1].value} | ${metric[1].label}`,
      dataSource: 'user',
      imagePrompt: '',
      image: ''
    });
  }
  return { stats, chart, slides, briefLines: lines, facts, points, column: col, labelColumn };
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
