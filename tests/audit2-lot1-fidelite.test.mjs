/* Audit externe n° 2 — LOT 1 : fidélité des chiffres.
 * Chaque test vérifie le TEXTE EFFECTIVEMENT DESSINÉ (contexte canvas instrumenté qui enregistre fillText),
 * à partir d'un import CSV réel (parseCsv → detectTables → analyzeColumn → renderSlideToCanvas). */
import test from 'node:test';
import assert from 'node:assert/strict';

import { renderSlideToCanvas } from '../app/renderer.js';
import { parseCsv, detectTables, defaultSelection, analyzeColumn, formatValue, parseLocaleNumber } from '../app/engine/tabular.js';
import { chartDataStatus, slideDataIssues, exportIssuesMessage, parseChartNumber } from '../app/engine/chartdata.js';
import { postNumbersAreGrounded, validateGeminiPost } from '../app/engine/post.js';
import { readFileSync } from 'node:fs';

const NB = '\u00A0';

function mockCanvas() {
  const texts = [];
  const noop = () => {};
  const ctx = {
    save: noop, restore: noop, scale: noop, fillRect: noop, strokeRect: noop, rect: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, arcTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop, fill: noop, stroke: noop,
    clip: noop, drawImage: noop, setLineDash: noop, translate: noop, rotate: noop, ellipse: noop,
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }),
    measureText: t => ({ width: String(t || '').length * 14 }),
    fillText(t, x, y, maxW) { texts.push({ t: String(t ?? ''), x, y, maxW }); },
    strokeText: noop
  };
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, texts };
}

async function drawn(slide, meta = {}) {
  const prev = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  try {
    const { canvas, texts } = mockCanvas();
    const ok = await renderSlideToCanvas(canvas, slide, 0, 3, { format: '4:5', themeId: 'executif', universeId: 'executif', ...meta });
    assert.equal(ok, true);
    return texts.map(x => x.t);
  } finally { globalThis.document = prev; }
}

/** Import CSV réel → première analyse proposée par défaut. */
function importCsv(csv) {
  const rows = parseCsv(csv);
  const [t] = detectTables(rows);
  assert.ok(t, 'tableau détecté');
  const sel = defaultSelection(t);
  return { table: t, sel, a: analyzeColumn(t, { labelCol: sel.labelCol, valueCol: sel.valueCol }), rows };
}

/* ---------- Tableau 3.1 du rapport : les 7 scénarios ---------- */

test('3.1 n°1 (A01) — Marge Nord −25 : la valeur dessinée est −25, jamais 0 (barres)', async () => {
  const { a } = importCsv('Région;Marge\nNord;-25\nSud;10\nEst;15\n');
  const chart = a.slides[0];
  assert.equal(chart.kind, 'bar');
  const t = await drawn(chart);
  assert.ok(t.some(x => /^\u221225(\u00A0|$)/.test(x)), `−25 attendu dans ${JSON.stringify(t)}`);
  assert.ok(!t.includes('0'), 'aucune valeur ramenée à 0');
});

test('A01 — courbe : valeurs négatives conservées et axe zéro adapté', async () => {
  const t = await drawn({ kind: 'line', title: 'Résultat', chartData: 'T1 : -40\nT2 : -10\nT3 : 20\nT4 : 35' });
  for (const v of ['\u221240', '\u221210', '20', '35']) assert.ok(t.includes(v), `${v} attendu dans ${JSON.stringify(t)}`);
  assert.equal(parseChartNumber('−1 500'), -1500);
  assert.equal(parseChartNumber('(25)'), -25);
});

test('3.1 n°2 (A03) — Budget $100 : « 100 $ » dessiné, jamais « 100 € »', async () => {
  const { a, table } = importCsv('Poste;Budget\nA;$100\nB;$200\nC;$300\n');
  assert.equal(table.columns[1].unit, '$');
  const t = await drawn(a.slides[0]);
  assert.ok(t.includes(`100${NB}$`), JSON.stringify(t));
  assert.ok(!t.some(x => x.includes('€')), 'aucun euro inventé');
  // Unité explicite de l'en-tête prioritaire sur la règle « budget → € »
  const b = importCsv('Poste;Budget (USD)\nA;100\nB;200\n');
  assert.equal(b.table.columns[1].unit, '$');
  // Livres sterling et format Excel en dollars
  assert.deepEqual(parseLocaleNumber('£1,200.50'), { n: 1200.5, unit: '£', decimals: 2 });
  const [xt] = detectTables([
    [{ v: 'Poste', t: 's' }, { v: 'Budget', t: 's' }],
    [{ v: 'A', t: 's' }, { v: 100, t: 'n', z: '"$"#,##0' }],
    [{ v: 'B', t: 's' }, { v: 200, t: 'n', z: '"$"#,##0' }]
  ]);
  assert.equal(xt.columns[1].unit, '$');
});

test('3.1 n°3 (A04) — Taux 0,4 % : « 0,4 % » dessiné (précision CSV et format Excel conservés)', async () => {
  const { a } = importCsv('Mois;Taux de clic\nJanvier;0,4%\nFévrier;0,2%\nMars;0,3%\n');
  const t = await drawn(a.slides[0]);
  assert.ok(t.some(x => /^0,4\u00A0%/.test(x)), `0,4 % attendu dans ${JSON.stringify(t)}`);
  assert.ok(!t.some(x => /^0\u00A0%$/.test(x)), 'aucun 0 % fictif');
  // Excel : format 0.0 % déclaré → 1 décimale
  assert.equal(formatValue(0.004, { unit: '%', decimals: 1 }), `0,4${NB}%`);
  const [xt] = detectTables([
    [{ v: 'Mois', t: 's' }, { v: 'Taux', t: 's' }],
    [{ v: 'Janvier', t: 's' }, { v: 0.004, t: 'n', z: '0.0%' }],
    [{ v: 'Février', t: 's' }, { v: 0.002, t: 'n', z: '0.0%' }]
  ]);
  assert.equal(xt.columns[1].decimals, 1);
  // Format 0 % mais valeurs non nulles : le graphique ne les arrondit jamais à 0
  const [yt] = detectTables([
    [{ v: 'Mois', t: 's' }, { v: 'Taux', t: 's' }],
    [{ v: 'Janvier', t: 's' }, { v: 0.004, t: 'n', z: '0%' }],
    [{ v: 'Février', t: 's' }, { v: 0.002, t: 'n', z: '0%' }],
    [{ v: 'Mars', t: 's' }, { v: 0.003, t: 'n', z: '0%' }]
  ]);
  const ya = analyzeColumn(yt, { labelCol: 0, valueCol: 1 });
  assert.ok(!/: 0$/m.test(ya.slides[0].chartData), ya.slides[0].chartData);
});

test('3.1 n°4 (A02) — une seule donnée « Nord : 42 » : « Données à compléter », aucun chiffre d’exemple, export signalé', async () => {
  const slide = { kind: 'bar', title: 'Ventes', chartData: 'Nord : 42' };
  const t = await drawn(slide);
  assert.ok(t.includes('Données à compléter'), JSON.stringify(t));
  for (const fake of ['E-mails', 'Synthèse', '85', '78', '92', '42']) assert.ok(!t.includes(fake), `${fake} ne doit pas être dessiné`);
  assert.equal(chartDataStatus(slide).ok, false);
  assert.equal(slideDataIssues(slide)[0].code, 'chart-incomplete');
  assert.match(exportIssuesMessage([{ kind: 'cover', title: 'A' }, slide]), /Page 2 : Données à compléter/);
  // Anneau avec valeur négative : forme refusée explicitement, rien d'inventé
  const t2 = await drawn({ kind: 'donut', title: 'Parts', chartData: 'A : -5\nB : 10' });
  assert.ok(t2.includes('Forme à changer'));
  // Les exemples restent explicites : badge « Exemple » et signalés à l'export
  const ex = { kind: 'bar', title: 'Démo', chartData: 'E-mails : 85\nSynthèse : 78\nVeille : 68\nReporting : 92' };
  assert.ok((await drawn(ex)).includes('Exemple'));
  assert.equal(slideDataIssues(ex)[0].code, 'chart-example');
});

test('3.1 n°5 (A05) — 5 000 ventes de 1 : total 5 000 ; 5 001 ventes : troncature signalée, total partiel', () => {
  const body = Array.from({ length: 5000 }, (_, i) => `Vente ${i + 1};1`).join('\n');
  const { a, rows } = importCsv(`Vente;Montant\n${body}\n`);
  assert.equal(rows.truncated, false);
  assert.equal(a.stats.total, 5000);
  assert.ok(a.briefLines[0].includes(`total 5${NB}000`), a.briefLines[0]);
  const big = importCsv(`Vente;Montant\n${body}\nVente 5001;1\n`);
  assert.equal(big.rows.truncated, true);
  assert.equal(big.table.truncated, true);
  assert.ok(big.a.briefLines[0].includes('total partiel'), big.a.briefLines[0]);
  assert.ok(big.a.warnings.some(w => /Fichier tronqué/.test(w)));
  assert.ok(big.a.facts[0].label.includes('total partiel'));
  assert.ok(big.a.slides.every(s => /tronqué/.test(s.dataWarning || '')));
  assert.equal(slideDataIssues(big.a.slides[0]).some(i => i.code === 'data-warning'), true);
  // Colonnes au-delà du plafond : signalées aussi (limite appliquée pendant la lecture)
  const wide = parseCsv(`${Array.from({ length: 70 }, (_, i) => `C${i}`).join(';')}\n${Array.from({ length: 70 }, () => '1').join(';')}\n`);
  assert.equal(wide[0].length, 60);
  assert.equal(wide.truncatedCols, true);
});

test('3.1 n°6 (B06) — colonne Année 2022/2023/2024 : axe temporel, pas un total de 6 069', async () => {
  const { a, table, sel } = importCsv('Année;Ventes\n2022;120\n2023;150\n2024;180\n');
  assert.equal(table.columns[0].temporal, true);
  assert.notEqual(table.columns[0].type, 'number');
  assert.equal(sel.labelCol, 0);
  assert.equal(sel.valueCol, 1);
  assert.equal(a.stats.total, 450);
  const t = await drawn(a.slides[0]);
  assert.ok(t.includes('2022') && t.includes('2024'));
  assert.ok(!t.some(x => /6\u00A0?069/.test(x)));
});

test('3.1 n°7 (B08) — post « +25 % » sur une source « −25 % » : rejeté (signe, unité, sens)', () => {
  const deck = [{ title: 'Ventes −25 %', caption: 'Recul net sur le trimestre.' }, { title: 'Et maintenant ?' }];
  assert.equal(postNumbersAreGrounded('Ventes +25 %', deck), false);
  assert.equal(validateGeminiPost({ hook: 'Ventes +25 % ce trimestre', body: ['À suivre.'], cta: 'Et vous ?' }, deck), null);
  assert.equal(postNumbersAreGrounded('Les ventes progressent de 25 %', deck), false);
  assert.equal(postNumbersAreGrounded('25 € de ventes', deck), false);
  assert.equal(postNumbersAreGrounded('Les ventes reculent de 25 %', deck), true);
  assert.equal(postNumbersAreGrounded('Ventes −25 %', deck), true);
  // Données des graphiques incluses dans les sources autorisées
  const charts = [{ kind: 'bar', title: 'Marge', chartData: 'Nord : 42\nSud : 10', chartUnit: '%' }];
  assert.equal(postNumbersAreGrounded('Nord à 42 %', charts), true);
  assert.equal(postNumbersAreGrounded('Nord à 42 €', charts), false);
  // Une plage d'années n'est pas un nombre négatif
  assert.equal(postNumbersAreGrounded('De 2022-2024', [{ title: 'Période 2022 à 2024' }]), true);
});

/* ---------- Autres anomalies du lot 1 ---------- */

test('A06 — 13 années (100 puis 1 à 12) : le commentaire ne cite pas un pic absent du graphique, période précisée', async () => {
  const lines = ['Année;Ventes', '2010;100', ...Array.from({ length: 12 }, (_, i) => `${2011 + i};${i + 1}`)];
  const { a } = importCsv(lines.join('\n'));
  const chart = a.slides[0];
  assert.equal(chart.kind, 'line');
  assert.match(chart.caption, /Pic : 12 \(2022\)/);
  assert.ok(!/Pic : 100/.test(chart.caption), chart.caption);
  assert.match(chart.caption, /12 dernières périodes sur 13/);
  assert.match(chart.title, /2011 à 2022/);
  const t = await drawn(chart);
  assert.ok(!t.includes('100'), 'le pic hors fenêtre n’est ni dessiné ni annoncé');
  // La slide de chiffres clés reste sur toute la série et le dit (période complète dans le titre)
  assert.match(a.slides[1].title, /2010 à 2022/);
});

test('B16 — chiffres clés à renseigner : rien de pré-rempli, tiret dessiné, export signalé', async () => {
  const s = { kind: 'metrics', title: 'Résultats', leftCol: '', rightCol: '', kpiPending: true };
  const t = await drawn(s);
  assert.ok(t.includes('—'), JSON.stringify(t));
  assert.ok(!t.some(x => /45|15 min/.test(x)));
  assert.equal(slideDataIssues(s)[0].code, 'kpi-incomplete');
  assert.equal(slideDataIssues({ ...s, leftCol: '12 % | Marge', rightCol: '3 | Sites' }).length, 0);
  const main = readFileSync(new URL('../app/main.js', import.meta.url), 'utf8');
  assert.ok(!main.includes("'45 min | Avant'") && !main.includes("'15 min | Après'"), 'plus de valeurs arbitraires injectées');
  assert.ok(!/s\.chartData = getDefaultChartData/.test(main), 'plus de données d’exemple injectées dans une slide');
});

test('B09 — mot de 80 caractères sans espace : découpé à la largeur de la colonne, largeur max sur fillText', async () => {
  const prev = globalThis.document;
  globalThis.document = { fonts: { ready: Promise.resolve() } };
  try {
    const long = 'https://exemple.fr/' + 'x'.repeat(61);
    const { canvas, texts } = mockCanvas();
    await renderSlideToCanvas(canvas, { kind: 'split', title: 'Avant / Après', leftCol: `${long} | ${long}`, rightCol: 'Après | Simple' }, 0, 3, { format: '4:5', themeId: 'executif' });
    const parts = texts.filter(x => /xxxx|https/.test(x.t));
    assert.ok(parts.length >= 2, 'le mot est découpé sur plusieurs lignes');
    for (const p of parts) {
      assert.ok(Number.isFinite(p.maxW), `largeur max absente pour « ${p.t.slice(0, 20)}… »`);
      assert.ok(p.t.length * 14 <= p.maxW + 0.5, `ligne plus large que sa colonne (${p.t.length * 14} > ${p.maxW})`);
    }
  } finally { globalThis.document = prev; }
});

test('A05 — Excel : lignes au-delà du plafond signalées (l’en-tête n’est pas compté)', async () => {
  const { parseSheet } = await import('../app/engine/xlsx.js');
  const row = (r, a, b) => `<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>${a}</t></is></c><c r="B${r}"><v>${b}</v></c></row>`;
  const xml = n => `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Vente</t></is></c><c r="B1" t="inlineStr"><is><t>Montant</t></is></c></row>${Array.from({ length: n }, (_, i) => row(i + 2, `V${i}`, 1)).join('')}</sheetData></worksheet>`;
  const exact = parseSheet(xml(3), [], [], { maxRows: 3 });
  assert.equal(exact.truncated, false);
  assert.equal(exact.filter(r => r.length).length, 4, 'en-tête + 3 lignes de données');
  const cut = parseSheet(xml(4), [], [], { maxRows: 3 });
  assert.equal(cut.truncated, true);
  const [t] = detectTables(cut);
  assert.equal(t.truncated, true);
  assert.match(analyzeColumn(t, { labelCol: 0, valueCol: 1 }).briefLines[0], /total partiel/);
});
