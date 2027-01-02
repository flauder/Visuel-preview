/* « Le chiffre devient l'image » : lecture des données (pur, testable) pour trois formes.
 *  dots  : X sur 100 (une valeur en % ou « X sur Y »)
 *  dial  : cadran de durées (aujourd'hui / demain)
 *  units : carrés comptés (avant → après), l'écart ressort
 * Uniquement les chiffres saisis sur la slide (colonnes « valeur | libellé », sinon titre et texte). */

export const DATA_ART_KINDS = ['dots', 'dial', 'units'];
const flat = s => String(s || '').replace(/\s+/g, ' ').trim();
const num = s => Number(String(s).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
const split = col => { const [a, ...b] = String(col || '').split('|'); return { big: flat(a), label: flat(b.join(' ')) }; };

/** Durée en minutes : « 2 h 40 », « 2h40 », « 15 min », « 3 jours », « 45 s », « 1,5 heure ». null si illisible. */
export function parseDuration(text) {
  const t = flat(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:h|heures?)\s*(\d{1,2})?(?:\s*(?:min|mn))?/);
  if (m) return num(m[1]) * 60 + (m[2] ? Number(m[2]) : 0);
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:min|mn|minutes?)\b/);
  if (m) return num(m[1]);
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:j|jours?)\b/);
  if (m) return num(m[1]) * 1440;
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:semaines?)\b/);
  if (m) return num(m[1]) * 10080;
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:s|sec|secondes?)\b/);
  if (m) return num(m[1]) / 60;
  return null;
}

/** Cadran adapté à la plus grande durée (60 min, 3 h, 12 h, 24 h, 7 jours, 4 semaines). */
export function dialScale(maxMin) {
  for (const [lim, label] of [[60, '1 heure'], [180, '3 heures'], [240, '4 heures'], [360, '6 heures'], [720, '12 heures'], [1440, '24 heures'], [10080, '7 jours'], [40320, '4 semaines']]) if (maxMin <= lim) return { max: lim, label };
  return { max: Math.ceil(maxMin / 40320) * 40320, label: '' };
}

/** Valeur sur 100 : « 38 % », « 38 sur 100 », « 3 sur 10 » (ramené sur 100). */
export function parseShare(text) {
  const t = flat(text);
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (m) return Math.max(0, Math.min(100, num(m[1])));
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:sur|\/)\s*(\d+)/i);
  if (m && num(m[2]) > 0) return Math.max(0, Math.min(100, (num(m[1]) / num(m[2])) * 100));
  return null;
}

function firstFigureText(slide) {
  return [slide.leftCol, slide.rightCol].map(c => split(c).big).find(x => /\d/.test(x)) || '';
}

/**
 * Données prêtes à dessiner (ou { missing: true } : la slide affiche « à renseigner », jamais une valeur inventée).
 */
export function readDataArt(slide = {}) {
  const L = split(slide.leftCol);
  const R = split(slide.rightCol);
  const kind = slide.kind;
  if (kind === 'dots') {
    const src = L.big || R.big || firstFigureText(slide) || flat(`${slide.title} ${slide.caption}`);
    const share = parseShare(src);
    if (share === null) return { kind, missing: true, label: L.label || R.label };
    const big = (L.big && /\d/.test(L.big)) ? L.big : `${Math.round(share)} %`;
    return { kind, share, filled: Math.round(share), big, label: (L.big ? L.label : '') || R.label || '' };
  }
  if (kind === 'dial') {
    const a = parseDuration(L.big);
    const b = parseDuration(R.big);
    if (a === null && b === null) return { kind, missing: true };
    const sc = dialScale(Math.max(a || 0, b || 0));
    return { kind, a, b, aText: L.big, bText: R.big, aLabel: L.label, bLabel: R.label, scale: sc };
  }
  if (kind === 'units') {
    const a = L.big ? num((L.big.match(/\d+(?:[\s\u00a0\u202f]\d{3})*(?:[.,]\d+)?/) || [''])[0]) : NaN;
    const b = R.big ? num((R.big.match(/\d+(?:[\s\u00a0\u202f]\d{3})*(?:[.,]\d+)?/) || [''])[0]) : NaN;
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return { kind, missing: true };
    const pct = /%/.test(L.big) && /%/.test(R.big);
    // Une case par unité, ou regroupée pour rester lisible (400 cases au plus)
    const hi = Math.max(a, b);
    let per = 1;
    if (!pct) for (const p of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 10000]) { per = p; if (hi / p <= 400) break; }
    const ca = pct ? Math.round(a) : Math.round(a / per);
    const cb = pct ? Math.round(b) : Math.round(b / per);
    const diff = Math.round((b - a) * 10) / 10;
    const unit = pct ? (Math.abs(diff) > 1 ? ' points' : ' point') : '';
    const deltaText = `${diff >= 0 ? '+' : '−'}${String(Math.abs(diff)).replace('.', ',')}${unit}`;
    return { kind, a, b, ca, cb, per, pct, grid: pct ? 100 : Math.max(ca, cb), deltaText, aText: L.big, bText: R.big, aLabel: L.label, bLabel: R.label };
  }
  return null;
}
