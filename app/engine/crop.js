/* Zone utile d'une image : retire les bandes (letterbox noires ou blanches) et les fins cadres
 * que certains générateurs ajoutent sur les bords, pour que le recadrage « cover » remplisse
 * toujours le cadre avec l'image elle-même (jamais de bandes noires dans la mise en page).
 * Fonction pure : reçoit les pixels RGBA d'une version réduite de l'image.
 */

const MAX_TRIM = 0.22;   // jamais plus de 22 % retirés par côté
const EDGE_SCAN = 0.05;  // zone de recherche des fins cadres : 5 % de chaque bord
const SAFE_INSET = 0.012; // marge de sécurité invisible (1,2 %) contre les liserés résiduels

function lineStats(data, w, h, horizontal, idx) {
  const n = horizontal ? w : h;
  let sum = 0;
  let sum2 = 0;
  for (let k = 0; k < n; k++) {
    const x = horizontal ? k : idx;
    const y = horizontal ? idx : k;
    const o = (y * w + x) * 4;
    const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    sum += l;
    sum2 += l * l;
  }
  const mean = sum / n;
  return { mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
}

function median(arr) {
  const a = arr.slice().sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : 0;
}

/** Nombre de lignes (ou colonnes) à retirer depuis un bord. */
function trimFromEdge(stats, interiorStd, interiorMean) {
  const n = stats.length;
  const maxBar = Math.floor(n * MAX_TRIM);
  // 1. Bande uniforme (letterbox) : faible variation et très sombre ou très claire
  let bar = 0;
  while (bar < maxBar) {
    const s = stats[bar];
    const uniform = s.std < Math.max(6, interiorStd * 0.25);
    const extreme = s.mean < 40 || s.mean > 228;
    // …et distincte de l'intérieur (une photo de nuit uniformément sombre n'est pas une bande)
    const distinct = Math.abs(s.mean - interiorMean) > 20;
    if (!(uniform && extreme && distinct)) break;
    bar++;
  }
  // 2. Fin cadre près du bord : ligne nettement différente de l'intérieur ET peu texturée
  const scan = Math.max(2, Math.ceil(n * EDGE_SCAN));
  let frame = 0;
  for (let i = bar; i < Math.min(n, bar + scan); i++) {
    const s = stats[i];
    const odd = Math.abs(s.mean - interiorMean) > 28 && s.std < interiorStd * 0.6;
    if (odd) frame = i + 1;
  }
  return Math.max(bar, frame);
}

/**
 * @param {{width:number, height:number, data:Uint8ClampedArray|number[]}} img pixels RGBA réduits
 * @returns {{x:number, y:number, w:number, h:number}} rectangle utile en fractions (0..1)
 */
export function findContentBox(img) {
  const w = img?.width | 0;
  const h = img?.height | 0;
  const data = img?.data;
  if (!w || !h || !data || data.length < w * h * 4) return { x: 0, y: 0, w: 1, h: 1 };
  const rows = Array.from({ length: h }, (_, y) => lineStats(data, w, h, true, y));
  const cols = Array.from({ length: w }, (_, x) => lineStats(data, w, h, false, x));
  const inner = (list) => list.slice(Math.floor(list.length * 0.25), Math.ceil(list.length * 0.75));
  const rStd = median(inner(rows).map(s => s.std));
  const rMean = median(inner(rows).map(s => s.mean));
  const cStd = median(inner(cols).map(s => s.std));
  const cMean = median(inner(cols).map(s => s.mean));
  const top = trimFromEdge(rows, rStd, rMean);
  const bottom = trimFromEdge(rows.slice().reverse(), rStd, rMean);
  const left = trimFromEdge(cols, cStd, cMean);
  const right = trimFromEdge(cols.slice().reverse(), cStd, cMean);
  let x0 = left / w + SAFE_INSET;
  let x1 = 1 - right / w - SAFE_INSET;
  let y0 = top / h + SAFE_INSET;
  let y1 = 1 - bottom / h - SAFE_INSET;
  // Image presque uniforme (ou recadrage aberrant) : on garde l'image entière
  if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return { x: SAFE_INSET, y: SAFE_INSET, w: 1 - 2 * SAFE_INSET, h: 1 - 2 * SAFE_INSET };
  const r = v => Math.round(v * 10000) / 10000;
  return { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) };
}
