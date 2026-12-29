/* Lecteur .xlsx minimal, sans dépendance : ZIP (stocké ou deflate) + XML SpreadsheetML.
   La décompression est injectée : DecompressionStream('deflate-raw') du navigateur (Chrome 103+)
   ou zlib côté Node pour les tests. Aucune évaluation de code, aucune requête réseau.
   Garde-fous : taille décompressée plafonnée, nombre de lignes et de colonnes plafonné. */

export const XLSX_LIMITS = { maxEntryBytes: 40 * 1024 * 1024, maxTotalBytes: 80 * 1024 * 1024, maxRows: 5000, maxCols: 60, maxSheets: 30 };

const td = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

/** Erreur levée quand une entrée dépasse le plafond (bombe ZIP ou fichier démesuré). */
function tooBig() { return new Error('Feuille trop volumineuse pour être lue dans le navigateur.'); }

/** Décompression deflate brute via l'API native du navigateur, lue par morceaux :
 *  la taille réelle est cumulée au fil du flux et la lecture est annulée dès que `maxBytes`
 *  est dépassé (jamais de décompression complète en mémoire avant le contrôle). */
export async function inflateRawNative(bytes, { maxBytes = XLSX_LIMITS.maxEntryBytes } = {}) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Décompression indisponible dans ce navigateur.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try { await reader.cancel(); } catch { /* flux déjà fermé */ }
        throw tooBig();
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* déjà libéré */ }
  }
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

/** Table des fichiers d'une archive ZIP (répertoire central). */
export function listZipEntries(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Fichier Excel illisible (archive ZIP introuvable).');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let k = 0; k < count; k++) {
    if (off + 46 > u8.length || dv.getUint32(off, true) !== 0x02014b50) throw new Error('Fichier Excel corrompu (répertoire ZIP).');
    const method = dv.getUint16(off + 10, true);
    const csize = dv.getUint32(off + 20, true);
    const usize = dv.getUint32(off + 24, true);
    const nlen = dv.getUint16(off + 28, true);
    const xlen = dv.getUint16(off + 30, true);
    const clen = dv.getUint16(off + 32, true);
    const local = dv.getUint32(off + 42, true);
    const name = (td ? td.decode(u8.subarray(off + 46, off + 46 + nlen)) : String.fromCharCode(...u8.subarray(off + 46, off + 46 + nlen))).replace(/\\/g, '/');
    entries.set(name.replace(/^\//, ''), { method, csize, usize, local });
    off += 46 + nlen + xlen + clen;
  }
  return { u8, dv, entries };
}

async function readEntry(zip, name, inflateRaw, budget = null) {
  const e = zip.entries.get(name);
  if (!e) return null;
  // usize vient de l'archive (non fiable) : contrôle indicatif, la vraie taille est mesurée au décodage
  if (e.usize > XLSX_LIMITS.maxEntryBytes) throw tooBig();
  const { u8, dv } = zip;
  // Bornes vérifiées avant toute lecture DataView (archive tronquée ou décalages forgés)
  if (!Number.isInteger(e.local) || e.local < 0 || e.local + 30 > u8.length) throw new Error('Fichier Excel corrompu (en-tête ZIP hors du fichier).');
  if (dv.getUint32(e.local, true) !== 0x04034b50) throw new Error('Fichier Excel corrompu (en-tête ZIP).');
  const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
  if (start > u8.length || start + e.csize > u8.length) throw new Error('Fichier Excel corrompu (données ZIP tronquées).');
  const raw = u8.subarray(start, start + e.csize);
  const remaining = budget ? Math.max(0, XLSX_LIMITS.maxTotalBytes - budget.used) : XLSX_LIMITS.maxTotalBytes;
  const maxBytes = Math.min(XLSX_LIMITS.maxEntryBytes, remaining);
  let out;
  if (e.method === 0) out = raw;
  else if (e.method === 8) out = await inflateRaw(raw, { maxBytes });
  else throw new Error(`Compression ZIP non prise en charge (${e.method}).`);
  if (out.length > maxBytes) throw out.length > XLSX_LIMITS.maxEntryBytes ? tooBig() : new Error('Classeur trop volumineux pour être lu dans le navigateur.');
  if (budget) budget.used += out.length;
  return td ? td.decode(out) : Buffer.from(out).toString('utf8');
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function decodeXml(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, g) => {
    if (g[0] === '#') {
      const cp = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : '';
    }
    return ENT[g.toLowerCase()] ?? m;
  });
}

function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m ? decodeXml(m[2] ?? m[3] ?? '') : null;
}

/** Texte d'un nœud <si> ou <is> : concatène les <t> (texte enrichi compris), ignore les annotations phonétiques <rPh>. */
function richText(xml) {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  const re = /<t(?:\s[^>]*?)?\/>|<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(clean))) out += decodeXml(m[1] || '');
  return out;
}

export function parseSharedStrings(xml) {
  if (!xml) return [];
  const out = [];
  const re = /<si\b[^>]*?\/>|<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = re.exec(xml))) out.push(richText(m[1] || ''));
  return out;
}

const BUILTIN_FMT = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
  12: '# ?/?', 13: '# ??/??', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)',
  39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 44: '_("€"* #,##0.00_)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@'
};

/** Formats de nombre par index de style (cellXfs). */
export function parseStyles(xml) {
  if (!xml) return [];
  const custom = {};
  const nf = /<numFmt\b[^>]*\/?>/g;
  let m;
  while ((m = nf.exec(xml))) {
    const id = Number(attr(m[0], 'numFmtId'));
    const code = attr(m[0], 'formatCode');
    if (Number.isFinite(id) && code != null) custom[id] = code;
  }
  const xfsBlock = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] || '';
  const out = [];
  const xf = /<xf\b[^>]*?(?:\/>|>)/g;
  while ((m = xf.exec(xfsBlock))) {
    const id = Number(attr(m[0], 'numFmtId') || 0);
    out.push(custom[id] ?? BUILTIN_FMT[id] ?? 'General');
  }
  return out;
}

/** Un format est-il une date (j, m, a) et pas une durée ou un nombre ? */
export function isDateFormat(code) {
  const c = String(code || '').replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  if (!c || /^general$/i.test(c)) return false;
  return /[dy]/i.test(c) || (/m/i.test(c) && !/[h:s]/i.test(c) && !/[0#]/.test(c));
}

/** Numéro de série Excel vers date ISO (aaaa-mm-jj), système 1900 ou 1904. */
export function excelSerialToIso(serial, date1904 = false) {
  if (!Number.isFinite(serial)) return '';
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const d = new Date(epoch + Math.round(serial * 86400000));
  return d.toISOString().slice(0, 10);
}

export function colIndex(ref) {
  const letters = /^[A-Z]+/i.exec(String(ref || ''))?.[0]?.toUpperCase() || '';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Grille d'une feuille : tableau de lignes, chaque cellule {v, t: 'n'|'s'|'b'|'d'|'e', z: format}. */
export function parseSheet(xml, shared = [], styles = [], { date1904 = false, maxRows = XLSX_LIMITS.maxRows, maxCols = XLSX_LIMITS.maxCols } = {}) {
  const rows = [];
  const data = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(xml)?.[1] || '';
  const rowRe = /<row\b([^>]*?)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm;
  let implicitRow = 0;
  let rowsCut = false, colsCut = false;
  // maxRows compte les lignes de données : la ligne d'en-tête est lue en plus
  const rowLimit = maxRows + 1;
  while ((rm = rowRe.exec(data))) {
    const rAttrs = rm[1] ?? rm[2] ?? '';
    const rAttr = attr(` ${rAttrs}`, 'r');
    const r = rAttr ? Number(rAttr) - 1 : implicitRow;
    implicitRow = r + 1;
    if (r >= rowLimit) {
      // Lignes au-delà du plafond : signalées seulement si elles contiennent une valeur
      if (/<v\b|<is\b/.test(rm[3] || '')) rowsCut = true;
      if (rowsCut) break;
      continue;
    }
    const body = rm[3] || '';
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    let implicitCol = 0;
    const row = [];
    while ((cm = cellRe.exec(body))) {
      const a = ` ${cm[1]}`;
      const ref = attr(a, 'r');
      const c = ref ? colIndex(ref) : implicitCol;
      implicitCol = c + 1;
      if (c >= maxCols) { if (/<v\b|<is\b/.test(cm[2] || '')) colsCut = true; continue; }
      const t = attr(a, 't') || 'n';
      const s = Number(attr(a, 's') || 0);
      const z = styles[s] || 'General';
      const inner = cm[2] || '';
      const vRaw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let cell = null;
      if (t === 's') cell = { v: shared[Number(vRaw)] ?? '', t: 's', z };
      else if (t === 'inlineStr') cell = { v: richText(/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner)?.[1] || ''), t: 's', z };
      else if (t === 'str') cell = { v: decodeXml(vRaw ?? ''), t: 's', z };
      else if (t === 'b') cell = { v: vRaw === '1', t: 'b', z };
      else if (t === 'e') cell = { v: decodeXml(vRaw ?? ''), t: 'e', z };
      else if (vRaw != null && vRaw !== '') {
        const n = Number(vRaw);
        if (Number.isFinite(n)) cell = isDateFormat(z) ? { v: excelSerialToIso(n, date1904), t: 'd', z, serial: n } : { v: n, t: 'n', z };
      }
      if (cell && !(cell.t === 's' && !String(cell.v).trim())) row[c] = cell;
    }
    rows[r] = row;
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  // Lecture partielle signalée (jamais de statistiques présentées comme complètes)
  rows.truncated = rowsCut || colsCut;
  rows.truncatedRows = rowsCut;
  rows.truncatedCols = colsCut;
  rows.maxRows = maxRows;
  rows.maxCols = maxCols;
  return rows;
}

/** Lit un classeur .xlsx : { sheets: [{ name, rows }] }. */
export async function readXlsx(buffer, { inflateRaw = inflateRawNative } = {}) {
  const zip = listZipEntries(buffer);
  let total = 0;
  for (const e of zip.entries.values()) total += e.usize;
  if (total > XLSX_LIMITS.maxTotalBytes) throw new Error('Classeur trop volumineux pour être lu dans le navigateur.');
  // Plafond total mesuré sur les octets réellement décompressés (les tailles déclarées peuvent mentir)
  const budget = { used: 0 };
  const read = name => readEntry(zip, name, inflateRaw, budget);
  const wbXml = await read('xl/workbook.xml');
  if (!wbXml) throw new Error('Ce fichier n’est pas un classeur Excel .xlsx.');
  const relsXml = (await read('xl/_rels/workbook.xml.rels')) || '';
  const rels = {};
  const relRe = /<Relationship\b[^>]*\/?>/g;
  let m;
  while ((m = relRe.exec(relsXml))) {
    const id = attr(m[0], 'Id');
    const target = attr(m[0], 'Target') || '';
    if (id) rels[id] = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const date1904 = /<workbookPr\b[^>]*date1904\s*=\s*"(1|true)"/i.test(wbXml);
  const shared = parseSharedStrings(await read('xl/sharedStrings.xml'));
  const styles = parseStyles(await read('xl/styles.xml'));
  const sheets = [];
  const sheetRe = /<sheet\b[^>]*\/?>/g;
  while ((m = sheetRe.exec(wbXml)) && sheets.length < XLSX_LIMITS.maxSheets) {
    const name = attr(m[0], 'name') || `Feuille ${sheets.length + 1}`;
    const state = attr(m[0], 'state');
    const rid = attr(m[0], 'r:id');
    const path = rels[rid] || `xl/worksheets/sheet${sheets.length + 1}.xml`;
    if (state === 'hidden' || state === 'veryHidden') continue;
    const xml = await read(path);
    if (xml == null) continue;
    sheets.push({ name, rows: parseSheet(xml, shared, styles, { date1904 }) });
  }
  if (!sheets.length) throw new Error('Aucune feuille lisible dans ce classeur.');
  return { sheets };
}
