/* Données des graphiques (« Libellé : valeur » ou « Libellé : valeur | référence ») et contrôles de fidélité.
 * Fonctions pures, partagées par le moteur de rendu, l'éditeur et les exports.
 * Règle : aucun chiffre n'est inventé. Moins de deux valeurs exploitables → slide « données à compléter »,
 * jamais de données d'exemple substituées en silence. */

export const CHART_DATA_KINDS = ['radar', 'bar', 'line', 'donut'];

/** Exemple affiché comme indication de saisie (placeholder). Il n'est plus injecté dans les slides. */
export function getDefaultChartData(kind) {
  if (kind === 'radar') return 'Vitesse : 92 | 45\nQualité : 88 | 62\nCoût : 82 | 48\nAutonomie : 90 | 35\nContrôle : 95 | 72';
  if (kind === 'bar') return 'E-mails : 85\nSynthèse : 78\nVeille : 68\nReporting : 92';
  if (kind === 'line') return 'Sem. 1 : 22\nSem. 2 : 39\nSem. 3 : 58\nSem. 4 : 76\nSem. 5 : 94';
  if (kind === 'donut') return 'Gain direct : 45\nQualité : 25\nRéactivité : 18\nVeille : 12';
  return 'Axe 1 : 85\nAxe 2 : 72\nAxe 3 : 90\nAxe 4 : 65';
}

/** Nombre signé d'une saisie libre : « −25 », « -1 500 », « 1.500 € », « (25) », « 42,5 % ». */
export function parseChartNumber(raw) {
  let s = String(raw ?? '').trim().replace(/[\u2212\u2013\u2012]/g, '-');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[^\d.,+-]/g, '');
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

/** Lignes exploitables (valeurs signées conservées), 12 au plus. */
export function parseChartRows(raw) {
  return String(raw || '').split(/\n+/).map(line => {
    const clean = line.trim();
    if (!clean) return null;
    const sep = clean.includes(':') ? ':' : (clean.includes('=') ? '=' : '|');
    const idx = clean.indexOf(sep);
    if (idx === -1) return null;
    const label = clean.slice(0, idx).trim().slice(0, 22);
    const valPart = clean.slice(idx + 1).trim();
    const nums = valPart.split('|').map(parseChartNumber).filter(n => !Number.isNaN(n));
    if (!label || !nums.length) return null;
    return { label, v1: nums[0], v2: nums.length > 1 ? nums[1] : null };
  }).filter(Boolean).slice(0, 12);
}

export function isExampleChartData(slide) {
  const cur = String(slide?.chartData || '').trim();
  return !!cur && cur === getDefaultChartData(slide?.kind).trim();
}

/**
 * État des données d'un graphique.
 * @returns {{ok:boolean, rows:Array, reason:''|'empty'|'insufficient'|'negative', example:boolean, message:string}}
 */
export function chartDataStatus(slide) {
  const raw = String(slide?.chartData || '').trim();
  const rows = parseChartRows(raw);
  const example = isExampleChartData(slide);
  const kind = slide?.kind;
  if (!raw) return { ok: false, rows, reason: 'empty', example, message: 'Données à compléter : saisissez au moins deux lignes « Libellé : valeur ».' };
  if (rows.length < 2) return { ok: false, rows, reason: 'insufficient', example, message: `Données à compléter : ${rows.length} valeur exploitable sur 2 minimum (format « Libellé : valeur »).` };
  if ((kind === 'donut' || kind === 'radar') && rows.some(r => r.v1 < 0 || (r.v2 != null && r.v2 < 0))) {
    return { ok: false, rows, reason: 'negative', example, message: `Valeurs négatives : ${kind === 'donut' ? 'un anneau' : 'un radar'} ne peut pas les représenter. Choisissez Barres ou Courbe.` };
  }
  return { ok: true, rows, reason: '', example, message: example ? 'Données d’exemple : remplacez-les par vos chiffres.' : '' };
}

/* ---------- Chiffres clés (leftCol / rightCol) ---------- */

/** Champ « chiffre | libellé » vide ou sans chiffre renseigné. */
export function kpiFieldPending(v) {
  const head = String(v || '').split('|')[0].trim();
  return !head;
}

/* ---------- Contrôles avant export ---------- */

/**
 * Problèmes de fidélité d'une slide, à afficher dans l'éditeur et à confirmer avant export.
 * @returns {Array<{code:string, message:string}>}
 */
export function slideDataIssues(slide) {
  const out = [];
  if (!slide || typeof slide !== 'object') return out;
  if (CHART_DATA_KINDS.includes(slide.kind)) {
    const st = chartDataStatus(slide);
    if (!st.ok) out.push({ code: 'chart-incomplete', message: st.message });
    else if (st.example) out.push({ code: 'chart-example', message: st.message });
  }
  if (slide.kpiPending && (kpiFieldPending(slide.leftCol) || kpiFieldPending(slide.rightCol))) {
    out.push({ code: 'kpi-incomplete', message: 'Chiffres clés à renseigner (aucune valeur n’est pré-remplie).' });
  }
  if (typeof slide.dataWarning === 'string' && slide.dataWarning) {
    out.push({ code: 'data-warning', message: slide.dataWarning });
  }
  return out;
}

/** Slides du deck qui posent problème : [{ index, issues }]. */
export function deckDataIssues(slides = []) {
  return (Array.isArray(slides) ? slides : []).map((s, index) => ({ index, issues: slideDataIssues(s) })).filter(x => x.issues.length);
}

/** Message de confirmation d'export (vide si rien à signaler). */
export function exportIssuesMessage(slides = []) {
  const list = deckDataIssues(slides);
  if (!list.length) return '';
  const lines = list.slice(0, 8).map(x => `Page ${x.index + 1} : ${x.issues.map(i => i.message).join(' ')}`);
  if (list.length > 8) lines.push(`… et ${list.length - 8} autre(s) page(s).`);
  return `Données à vérifier avant diffusion :\n${lines.join('\n')}\n\nExporter quand même ?`;
}
