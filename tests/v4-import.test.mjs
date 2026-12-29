import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { readXlsx } from '../app/engine/xlsx.js';
import {
  parseLocaleNumber, parseCsv, detectTables, defaultSelection, extractSeries, computeStats, chooseChart,
  isPartsOfWhole, buildChartData, analyzeColumn, formatValue, formatPct, splitDataBlocks, upsertBlock,
  insertDataSlides, dataBlockHeader, buildDataBlock, isPeriodLabel, DATA_BLOCK_PREFIX
} from '../app/engine/tabular.js';
import { groupLines, structurePdf, buildPdfBrief, findFigures, splitSentences } from '../app/engine/pdftext.js';
import { toGray, sharpnessOf, orientationOf, textLikelihood, parseExifDate, assignPhotos, frameAspect, fileNameWords, textMatchScore } from '../app/engine/photo.js';
import { normalizeSlide } from '../app/engine/normalize.js';

const nb = s => String(s).replace(/[\u00A0\u202F]/g, ' ');
const inflateRaw = b => zlib.inflateRawSync(b);
const fixture = name => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

/* ---------- Tableaux ---------- */

test('Import — nombres à la française et à l’anglaise', () => {
  // Audit 2 (A04) : le résultat porte aussi `decimals` (précision écrite conservée) ; valeurs et unités inchangées.
  assert.deepEqual(parseLocaleNumber('1 234,5'), { n: 1234.5, unit: '', decimals: 1 });
  assert.deepEqual(parseLocaleNumber('1,234.5'), { n: 1234.5, unit: '', decimals: 1 });
  assert.deepEqual(parseLocaleNumber('12 %'), { n: 12, unit: '%', decimals: 0 });
  assert.deepEqual(parseLocaleNumber('1 200 €'), { n: 1200, unit: '€', decimals: 0 });
  assert.deepEqual(parseLocaleNumber('(450)'), { n: -450, unit: '', decimals: 0 });
  assert.equal(parseLocaleNumber('T1 2026'), null);
  assert.equal(parseLocaleNumber('abc'), null);
});

test('Import — CSV français : séparateur, virgule décimale, en-tête, colonne de périodes', () => {
  const rows = parseCsv(fixture('satisfaction.csv').toString('utf8'));
  const [t] = detectTables(rows);
  assert.ok(t, 'un tableau détecté');
  assert.deepEqual(t.columns.map(c => c.name), ['Trimestre', 'Note de satisfaction', 'Avis reçus']);
  assert.deepEqual(t.columns.map(c => c.type), ['text', 'number', 'number']);
  assert.equal(t.columns[0].temporal, true, 'T1 2026… est une période');
  assert.equal(t.columns[1].additive, false, 'une note ne s’additionne pas');
  assert.equal(t.columns[2].additive, true);
  assert.deepEqual(t.rows.map(r => r[1]), [4.2, 4.4, 4.5, 4.7]);
});

test('Import — Excel : deux feuilles, titre au-dessus du tableau, formats € et %', async () => {
  const wb = await readXlsx(fixture('ventes-2026.xlsx'), { inflateRaw });
  assert.deepEqual(wb.sheets.map(s => s.name), ['Ventes 2026', 'Canaux']);
  const [t] = detectTables(wb.sheets[0].rows, { sheetName: 'Ventes 2026' });
  assert.equal(t.title, 'Ventes mensuelles 2026 - Site de Stains');
  assert.deepEqual(t.columns.map(c => c.name), ['Mois', 'Chiffre d\'affaires', 'Commandes', 'Panier moyen']);
  assert.equal(t.rows.length, 12);
  assert.equal(t.columns[0].temporal, true);
  assert.equal(t.columns[1].unit, '€');
  assert.equal(t.columns[3].decimals, 2);
  assert.equal(t.columns[3].additive, false, 'un panier moyen ne s’additionne pas');
  const sel = defaultSelection(t);
  assert.equal(sel.labelCol, 0);
  assert.deepEqual(sel.valueCols, [1, 2, 3]);
  const [c] = detectTables(wb.sheets[1].rows, { sheetName: 'Canaux' });
  assert.equal(c.columns[1].unit, '%');
  assert.deepEqual(c.rows.map(r => r[1]), [0.46, 0.27, 0.18, 0.09]);
});

test('Import — deux tableaux séparés par une ligne vide, une colonne isolée ignorée', () => {
  const S = v => ({ v, t: 's' }), N = v => ({ v, t: 'n' });
  const rows = [
    [S('Région'), S('Ventes')], [S('Nord'), N(10)], [S('Sud'), N(30)],
    [],
    [S('Notes')],
    [],
    [S('Produit'), S('Stock')], [S('A'), N(5)], [S('B'), N(7)], [S('Total'), N(12)]
  ];
  const tables = detectTables(rows);
  assert.equal(tables.length, 2);
  assert.equal(tables[1].title, 'Notes');
  const { points, totalRow } = extractSeries(tables[1], 0, 1);
  assert.deepEqual(points.map(p => p.label), ['A', 'B'], 'la ligne Total est écartée des calculs');
  assert.deepEqual(totalRow, { label: 'Total', value: 12 });
});

test('Import — calculs exacts : total, moyenne, évolution, extrêmes, top 5, tendance', async () => {
  const wb = await readXlsx(fixture('ventes-2026.xlsx'), { inflateRaw });
  const [t] = detectTables(wb.sheets[0].rows, { sheetName: 'Ventes 2026' });
  const { points } = extractSeries(t, 0, 1);
  const st = computeStats(points, { additive: true, temporal: true });
  const ca = [182400, 175900, 204300, 198750, 221600, 236200, 214800, 168300, 229400, 241900, 252300, 268700];
  const sum = ca.reduce((a, b) => a + b, 0);
  assert.equal(st.total, sum);
  assert.equal(st.mean, sum / 12);
  assert.equal(st.first.label, 'Janvier');
  assert.equal(st.last.value, 268700);
  assert.equal(Math.round(st.deltaPct * 10) / 10, 47.3);
  assert.deepEqual(st.max, { label: 'Décembre', value: 268700 });
  assert.deepEqual(st.min, { label: 'Août', value: 168300 });
  assert.deepEqual(st.top5.map(p => p.label), ['Décembre', 'Novembre', 'Octobre', 'Juin', 'Septembre']);
  assert.equal(st.trend, 'hausse');
  const flat = computeStats([{ label: 'a', value: 10 }, { label: 'b', value: 10.1 }, { label: 'c', value: 9.9 }], { additive: false });
  assert.equal(flat.trend, 'stable');
  assert.equal(flat.total, null, 'pas de total pour une grandeur non additive');
  const down = computeStats([{ label: 'a', value: 30 }, { label: 'b', value: 20 }, { label: 'c', value: 12 }]);
  assert.equal(down.trend, 'baisse');
});

test('Import — choix du graphique : anneau pour des parts, courbe pour le temps, barres sinon', () => {
  const parts = [0.46, 0.27, 0.18, 0.09].map((value, i) => ({ label: `C${i}`, value }));
  assert.equal(isPartsOfWhole(parts, { unit: '%' }), true);
  assert.equal(chooseChart({ points: parts, column: { unit: '%' } }), 'donut');
  const months = ['Janvier', 'Février', 'Mars', 'Avril'].map((label, i) => ({ label, value: 10 + i }));
  assert.equal(chooseChart({ points: months, column: { unit: '€' }, temporal: true }), 'line');
  const regions = ['Nord', 'Sud', 'Est'].map((label, i) => ({ label, value: 10 + i }));
  assert.equal(chooseChart({ points: regions, column: { unit: '€', additive: true } }), 'bar');
  assert.equal(chooseChart({ points: [{ label: 'a', value: 40 }, { label: 'b', value: 30 }], column: { unit: '%h', name: 'Taux' } }), 'bar', 'des taux qui ne font pas 100 % ne sont pas des parts');
  assert.ok(isPeriodLabel('T3 2026') && isPeriodLabel('2026-03') && isPeriodLabel('Sem. 12') && !isPeriodLabel('Nord'));
});

test('Import — données du graphique : échelle k€, 12 mois abrégés, barres triées et limitées à 6', () => {
  const ca = [182400, 175900, 204300, 198750, 221600, 236200, 214800, 168300, 229400, 241900, 252300, 268700];
  const months = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const pts = ca.map((value, i) => ({ label: months[i], value }));
  const line = buildChartData(pts, { unit: '€', decimals: 0 }, 'line', { temporal: true });
  assert.equal(line.chartUnit, 'k€');
  assert.equal(line.count, 12);
  assert.ok(line.chartData.startsWith('Janv. : 182.4\nFévr. : 175.9'));
  assert.ok(line.chartData.endsWith('Déc. : 268.7'));
  const cats = 'ABCDEFGH'.split('').map((label, i) => ({ label, value: (i * 37) % 11 }));
  const bar = buildChartData(cats, { unit: '' }, 'bar');
  assert.equal(bar.count, 6);
  const vals = bar.chartData.split('\n').map(l => Number(l.split(' : ')[1]));
  assert.deepEqual(vals, vals.slice().sort((a, b) => b - a));
  assert.equal(nb(formatValue(2594550, { unit: '€' }, { compact: true })), '2,59 M€');
  assert.equal(nb(formatValue(455.392, { unit: '€', decimals: 2 })), '455,39 €');
  assert.equal(nb(formatValue(0.46, { unit: '%', decimals: 0 })), '46 %');
  assert.equal(nb(formatPct(47.3125)), '+47,3 %');
  assert.equal(nb(formatPct(-5)), '−5 %');
});

test('Import — slides de données : vraies valeurs, rien d’inventé, slide normalisée avec son unité', async () => {
  const wb = await readXlsx(fixture('ventes-2026.xlsx'), { inflateRaw });
  const [t] = detectTables(wb.sheets[0].rows, { sheetName: 'Ventes 2026' });
  const a = analyzeColumn(t, { labelCol: 0, valueCol: 1 });
  assert.equal(a.chart, 'line');
  const [chart, metrics] = a.slides;
  assert.equal(chart.kind, 'line');
  assert.equal(chart.chartUnit, 'k€');
  assert.equal(chart.dataSource, 'user');
  assert.equal(metrics.kind, 'metrics');
  assert.equal(nb(metrics.leftCol), '2,59 M€ | Chiffre d\'affaires, total');
  assert.equal(nb(metrics.rightCol), '+47,3 % | Janvier → Décembre');
  assert.ok(nb(a.briefLines[0]).includes('total 2 594 550 €'));
  assert.ok(nb(a.briefLines[1]).includes('de 182 400 € (Janvier) à 268 700 € (Décembre), soit +47,3 %'));
  const n = normalizeSlide({ ...chart, image: '' });
  assert.equal(n.chartUnit, 'k€');
  assert.equal(normalizeSlide({ kind: 'bar' }).chartUnit, undefined, 'les slides existantes ne changent pas');
  // Parts : anneau, aucune slide de chiffres clés inventée
  const [c] = detectTables(wb.sheets[1].rows, { sheetName: 'Canaux' });
  const d = analyzeColumn(c, { labelCol: 0, valueCol: 1 });
  assert.equal(d.chart, 'donut');
  assert.equal(d.slides.length, 1);
  assert.equal(d.slides[0].chartData, 'Showroom : 46\nSite web : 27\nTéléphone : 18\nSalons : 9');
});

test('Import — blocs de données dans le brief : ajout, remplacement sur place, retrait avant analyse', () => {
  const h1 = dataBlockHeader('ventes.xlsx', { sheet: 'Ventes', title: 'CA' });
  assert.ok(h1.startsWith(DATA_BLOCK_PREFIX));
  let brief = 'Mon sujet.';
  brief = upsertBlock(brief, h1, buildDataBlock(h1, ['CA : total 10 €']));
  const h2 = dataBlockHeader('notes.csv', null);
  brief = upsertBlock(brief, h2, buildDataBlock(h2, ['Note : moyenne 4']));
  brief = upsertBlock(brief, h1, buildDataBlock(h1, ['CA : total 12 €', 'Tendance : hausse']));
  assert.ok(brief.indexOf('ventes.xlsx') < brief.indexOf('notes.csv'), 'remplacé sur place, ordre conservé');
  assert.ok(brief.includes('- CA : total 12 €') && !brief.includes('total 10 €'));
  const { text, headers } = splitDataBlocks(`${brief}\n\nConclusion libre.`);
  assert.equal(text, 'Mon sujet.\n\nConclusion libre.');
  assert.deepEqual(headers, [h1, h2]);
  assert.equal(upsertBlock(brief, h2, ''), upsertBlock(brief, h2, '').trim());
  assert.ok(!upsertBlock(brief, h2, '').includes('notes.csv'));
  const deck = [{ kind: 'cover' }, { kind: 'photo' }, { kind: 'closing' }];
  assert.deepEqual(insertDataSlides(deck, [{ kind: 'line' }]).map(s => s.kind), ['cover', 'photo', 'line', 'closing']);
});

/* ---------- PDF ---------- */

function pdfItems() {
  // Page A4 simulée : y vers le bas, tailles de police réelles
  const it = (str, y, size = 11, x = 57, bold = false) => ({ str, x, y, size, bold, w: str.length * size * 0.5 });
  const p1 = [
    it('Agents IA en PME : bilan 2026', 85, 24, 57, true),
    it('Ce rapport synthétise six mois de déploiement d’agents IA dans 42 PME. Les dirigeants cherchaient à', 120, 12),
    it('réduire le temps passé sur les e-mails.', 137, 12),
    it('Résultats principaux', 175, 16, 57, true),
    it('Les équipes gagnent en moyenne 34 minutes par jour. Le taux d’adoption atteint 71 % après trois', 200),
    it('mois. Le coût mensuel moyen reste de 180 euros.', 216),
    it('Rapport interne', 820, 8), it('1', 820, 8, 540)
  ];
  const p2 = [
    it('Les trois étapes', 85, 16, 57, true),
    it('•', 110, 11, 62), it('Cartographier les tâches répétitives', 110, 11, 80),
    it('•', 128, 11, 62), it('Automatiser la plus fréquente', 128, 11, 80),
    it('•', 146, 11, 62), it('Mesurer le gain chaque se-', 146, 11, 80),
    it('maine', 162, 11, 80),
    it('Rapport interne', 820, 8), it('2', 820, 8, 540)
  ];
  const p3 = [
    it('Conclusion', 85, 16, 57, true),
    it('L’agent IA ne remplace pas le jugement : il libère du temps pour la relation client.', 110),
    it('Rapport interne', 820, 8), it('3', 820, 8, 540)
  ];
  return [{ items: p1 }, { items: p2 }, { items: p3 }];
}

test('PDF — lignes, titre, intertitres par taille de police, puces, césure, pieds de page retirés', () => {
  const lines = groupLines([{ str: '•', x: 62, y: 110, size: 11 }, { str: 'Point', x: 80, y: 110.4, size: 11 }]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, '• Point');
  const doc = structurePdf(pdfItems());
  assert.equal(doc.title, 'Agents IA en PME : bilan 2026');
  assert.deepEqual(doc.sections.map(s => s.heading), ['', 'Résultats principaux', 'Les trois étapes', 'Conclusion']);
  const steps = doc.sections[2].blocks;
  assert.deepEqual(steps.map(b => b.type), ['bullet', 'bullet', 'bullet']);
  assert.equal(steps[2].text, 'Mesurer le gain chaque semaine', 'césure recollée');
  assert.ok(!JSON.stringify(doc).includes('Rapport interne'), 'pied de page répété retiré');
});

test('PDF — brief : titre, idées, puces, chiffres avec libellé, conclusion, rien d’inventé', () => {
  const pages = pdfItems();
  const doc = structurePdf(pages);
  const b = buildPdfBrief(doc);
  const lines = b.text.split('\n');
  assert.equal(lines[0], 'Sujet : Agents IA en PME : bilan 2026');
  assert.equal(lines[1], 'Page 1 — Agents IA en PME, bilan 2026', 'le « : » ne coupe pas le titre dans la grammaire du plan');
  assert.ok(b.text.includes('Page 2 — Résultats principaux\nLes équipes gagnent en moyenne 34 minutes par jour.'));
  assert.match(b.text, /Page \d — Les trois étapes\n- Cartographier les tâches répétitives\n- Automatiser la plus fréquente\n- Mesurer le gain chaque semaine/);
  assert.ok(b.text.includes('- 71 % | Le taux d’adoption atteint 71 % après trois mois'));
  assert.ok(b.text.includes('- 180 euros | Le coût mensuel moyen reste de 180 euros'));
  assert.match(b.text, /Page \d — Conclusion\nL’agent IA ne remplace pas le jugement : il libère du temps pour la relation client\.$/);
  assert.ok(!/Page \d — (.+)\n\1\.?\n/.test(b.text), 'pas de phrase répétée sous son propre intertitre');
  assert.ok(b.ideas >= 5 && b.ideas <= 8, `5 à 8 idées (${b.ideas})`);
  // Chaque phrase du brief vient du PDF (hors étiquettes de plan)
  const source = doc.sections.flatMap(s => s.blocks.map(x => x.text)).join(' ').replace(/\s+/g, ' ');
  for (const l of lines.slice(1)) {
    const body = l.replace(/^Page \d+ — .*$/, '').replace(/^- /, '').split(' | ').pop().trim();
    if (body) assert.ok(source.includes(body.replace(/[.]$/, '')), `inventé : ${body}`);
  }
  const values = b.figures.map(f => f.value);
  for (const v of values) assert.ok(source.includes(v), `chiffre absent du PDF : ${v}`);
});

test('PDF — chiffres repérés avec leur nature', () => {
  const f = findFigures('Le budget est de 4 500 € pour 42 PME, en hausse de +12 % ; présenté le 12 mars 2026, 9 semaines de retour.');
  const byKind = Object.fromEntries(f.map(x => [x.value, x.kind]));
  assert.equal(byKind['4 500 €'], 'montant');
  assert.equal(byKind['42 PME'], 'nombre');
  assert.equal(byKind['+12 %'], 'pourcentage');
  assert.equal(byKind['12 mars 2026'], 'date');
  assert.equal(byKind['9 semaines'], 'durée');
  assert.deepEqual(splitSentences('Première phrase. Deuxième ! 3 points restent.'), ['Première phrase.', 'Deuxième !', '3 points restent.']);
});

/* ---------- Photos ---------- */

function image(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = fn(x, y); const p = (y * w + x) * 4; data[p] = data[p + 1] = data[p + 2] = v; data[p + 3] = 255; }
  return data;
}
function boxBlur(data, w, h, r) {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy)); s += data[(yy * w + xx) * 4]; n++; }
    const p = (y * w + x) * 4; out[p] = out[p + 1] = out[p + 2] = s / n; out[p + 3] = 255;
  }
  return out;
}

test('Photos — netteté : variance du laplacien, photo floue écartée', () => {
  const w = 160, h = 120;
  const sharp = image(w, h, (x, y) => ((Math.floor(x / 6) + Math.floor(y / 6)) % 2 ? 210 : 40));
  const blurred = boxBlur(sharp, w, h, 5);
  const s1 = sharpnessOf(toGray(sharp, w, h), w, h);
  const s2 = sharpnessOf(toGray(blurred, w, h), w, h);
  assert.equal(s1.blurry, false);
  assert.equal(s2.blurry, true);
  assert.ok(s1.score > s2.score);
  assert.equal(orientationOf(1600, 900), 'paysage');
  assert.equal(orientationOf(554, 724), 'portrait');
  assert.equal(orientationOf(1000, 1000), 'carré');
});

test('Photos — texte probable : lignes de petits glyphes alignés, pas sur un dégradé', () => {
  const w = 480, h = 360; // miniature d'analyse : le texte fait moins de 6 % de la hauteur
  // Trois lignes de « H » de 6 × 12 px espacés de 5 px (traits de 2 px), encre sombre sur papier clair
  const text = image(w, h, (x, y) => {
    const line = [40, 70, 100].find(ty => y >= ty && y < ty + 12);
    if (line == null || x <= 20 || x >= 220) return 235;
    const col = (x - 21) % 11;
    const stem = col < 2 || (col >= 4 && col < 6);
    const bar = col < 6 && y >= line + 5 && y < line + 7;
    return stem || bar ? 30 : 235;
  });
  assert.equal(textLikelihood(toGray(text, w, h), w, h).likely, true);
  const grad = image(w, h, x => 60 + x * 0.6);
  assert.equal(textLikelihood(toGray(grad, w, h), w, h).likely, false);
});

function jpegWithExif({ date, gps = true }) {
  // JPEG minimal : SOI + APP1 Exif (TIFF little-endian, IFD0 → ExifIFD DateTimeOriginal, + bloc GPS) + EOI
  const ascii = s => [...s].map(c => c.charCodeAt(0)).concat(0);
  const tiff = [];
  const u16 = v => [v & 255, v >> 8];
  const u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
  const ifd0Off = 8;
  const ifd0Count = gps ? 2 : 1;
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const exifOff = ifd0Off + ifd0Size;
  const exifSize = 2 + 12 + 4;
  const dateOff = exifOff + exifSize;
  const gpsOff = dateOff + 20;
  tiff.push(0x49, 0x49, ...u16(42), ...u32(ifd0Off));
  tiff.push(...u16(ifd0Count), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifOff));
  if (gps) tiff.push(...u16(0x8825), ...u16(4), ...u32(1), ...u32(gpsOff));
  tiff.push(...u32(0));
  tiff.push(...u16(1), ...u16(0x9003), ...u16(2), ...u32(20), ...u32(dateOff), ...u32(0));
  tiff.push(...ascii(date));
  if (gps) tiff.push(...u16(1), ...u16(2), ...u16(5), ...u32(3), ...u32(0), ...u32(0));
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, ...[(app1.length + 2) >> 8, (app1.length + 2) & 255], ...app1, 0xFF, 0xD9]);
}

test('Photos — date EXIF lue, géolocalisation jamais exploitée', () => {
  assert.equal(parseExifDate(jpegWithExif({ date: '2026:03:12 09:30:00' })), '2026-03-12 09:30');
  assert.equal(parseExifDate(jpegWithExif({ date: '0000:00:00 00:00:00', gps: false })), null);
  assert.equal(parseExifDate(new Uint8Array([0x89, 0x50, 0x4E, 0x47])), null, 'PNG : pas d’EXIF lu');
  const src = fs.readFileSync(new URL('../app/engine/photo.js', import.meta.url), 'utf8');
  assert.ok(!/0x8825\)/.test(src.replace(/\/\/.*$/gm, '')), 'le bloc GPS (0x8825) n’est jamais parcouru');
});

test('Photos — affectation sans IA : sens du nom de fichier, cadre, floues en dernier, choix utilisateur respecté', () => {
  const slides = [
    { kind: 'cover', title: 'Agents IA en PME' },
    { kind: 'photo', title: 'La boulangerie du quartier passe au numérique' },
    { kind: 'pillars', title: 'Trois étapes' },
    { kind: 'photo-round', title: 'Un exemple concret' },
    { kind: 'photo', title: 'Mon choix', image: 'data:image/jpeg;base64,AA', imageMeta: { chosenBy: 'user' } },
    { kind: 'photo', title: 'Dernière page photo' }
  ];
  const photos = [
    { id: 'flou', name: 'IMG_2041.jpg', width: 1600, height: 900, blurry: true },
    { id: 'paysage', name: 'DSC_0001.jpg', width: 1600, height: 900, blurry: false },
    { id: 'boul', name: 'boulangerie-facade.jpg', width: 1600, height: 1000, blurry: false },
    { id: 'portrait', name: 'IMG_7788.jpg', width: 600, height: 900, blurry: false }
  ];
  const plan = assignPhotos(slides, photos, { format: '4:5' });
  const at = Object.fromEntries(plan.map(p => [p.slideIndex, p.photoId]));
  assert.equal(at[1], 'boul', 'correspondance de sens par le nom de fichier');
  assert.equal(at[3], 'portrait', 'cadre vertical : photo portrait');
  assert.equal(at[4], undefined, 'image choisie par l’utilisateur jamais remplacée');
  assert.equal(at[2], undefined, 'slide sans photo ignorée');
  assert.equal(at[5], 'flou', 'la photo floue part en dernier');
  assert.equal(at[0], 'paysage');
  assert.equal(new Set(plan.map(p => p.photoId)).size, plan.length, 'une photo par slide');
  assert.ok(frameAspect('photo-round', '4:5') < 1 && frameAspect('photo', '16:9') > 1);
  assert.deepEqual(fileNameWords('IMG_2041.jpg'), []);
  assert.deepEqual(fileNameWords('boite-de-reception.jpg'), ['boite', 'reception']);
  const lex = { 'boite de reception': 'email inbox', 'e-mails': 'email inbox' };
  assert.ok(textMatchScore('boite de reception', 'Trier les e-mails du matin', lex) > 0, 'rapprochement par le lexique local');
});

test('Import — intégration : local uniquement, bibliothèques déclarées, service worker à jour', () => {
  const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const imports = read('../app/imports.js');
  const ui = read('../app/importui.js');
  for (const src of [imports, ui]) {
    assert.ok(!/fetch\(|XMLHttpRequest|gemini|https?:\/\//i.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'aucun appel réseau ni IA dans l’import');
  }
  assert.match(imports, /isEvalSupported: false/);
  assert.match(imports, /useWasm: false/);
  assert.match(imports, /import\('\.\.\/vendor\/pdfjs\/pdf\.min\.mjs'\)/, 'pdf.js chargé à la demande');
  assert.match(imports, /import\('\.\.\/vendor\/smartcrop\.js'\)/, 'smartcrop chargé à la demande');
  assert.match(read('../vendor/pdfjs/pdf.min.mjs').slice(0, 200), /Apache-2\.0/);
  assert.match(read('../vendor/smartcrop.js').slice(0, 300), /MIT/);
  const sw = read('../sw.js');
  for (const f of ['./app/imports.js', './app/importui.js', './app/engine/xlsx.js', './app/engine/tabular.js', './app/engine/pdftext.js', './app/engine/photo.js']) {
    assert.ok(/const CORE=\[[\s\S]*?\];/.exec(sw)[0].includes(`'${f}'`), `CORE : ${f}`);
  }
  for (const f of ['./vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs', './vendor/smartcrop.js']) {
    assert.ok(/const OPTIONAL=\[[\s\S]*?\];/.exec(sw)[0].includes(`'${f}'`), `OPTIONAL : ${f}`);
  }
  const html = read('../index.html');
  assert.match(html, /id="dropzone"/);
  // Audit 2 (B15) : la mention distingue désormais l'extraction locale des fichiers et l'envoi du brief lors de
  // l'analyse IA (ancienne mention « Traitement local, aucun envoi » jugée trompeuse), avec l'option d'analyse locale.
  assert.match(html, /Extraction locale des fichiers, aucun envoi/);
  assert.match(html, /le texte du brief \(résumés de fichiers compris\) est envoyé à Gemini/);
  assert.match(html, /id="local-only-analysis"/);
  assert.ok(!/unsafe-(inline|eval)|wasm-unsafe-eval/.test(/Content-Security-Policy" content="([^"]+)"/.exec(html)[1]), 'CSP inchangée et stricte');
});
