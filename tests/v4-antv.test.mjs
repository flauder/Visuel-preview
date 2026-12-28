import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  ANTV_KINDS, sanitizeText, parseItems, getDiagramItems, chooseTemplate,
  buildInfographicSyntax, buildThemeSpec, fitViewBox, iconColorOn, getDiagramImage, cycleCenterLabel
} from '../app/infographic.js';
import { slideAtCount } from '../app/engine/animate.js';
import { pickIcon, pickIcons, iconSvgMarkup, ICONS, NEUTRAL_ICONS } from '../app/engine/icons.js';
import * as antv from '../vendor/antv-infographic.esm.js';
import { THEMES } from '../app/renderer.js';

const EXEC = THEMES.executif;

test('AntV : cycle et frise passent par AntV, les piliers restent en canvas natif', () => {
  assert.ok(ANTV_KINDS.has('cycle'));
  assert.ok(ANTV_KINDS.has('timeline'));
  assert.equal(ANTV_KINDS.has('pillars'), false);
});

test('sanitizeText : une ligne, sans séparateur de tête, tronquée proprement', () => {
  assert.equal(sanitizeText('  Planifier\n\ticon <svg>  '), 'Planifier icon <svg>');
  assert.equal(sanitizeText(': = - Valeur'), 'Valeur');
  assert.equal(sanitizeText('a\u2028b'), 'a b');
  const long = sanitizeText('mot '.repeat(60), 40);
  assert.ok(long.length <= 40 && long.endsWith('…'), long);
});

test('parseItems : « libellé | description », éléments vides retirés, 6 au maximum', () => {
  const items = parseItems(['Agir | Déployer | vite', ' | sans libellé', 'Seul', '', 'A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(items[0], { label: 'Agir', desc: 'Déployer vite' });
  assert.deepEqual(items[1], { label: 'Seul', desc: '' });
  assert.equal(items.length, 6);
});

test('getDiagramItems : cycle par défaut sous 3 étapes, aucun schéma inventé pour un seul pilier', () => {
  assert.deepEqual(getDiagramItems({ kind: 'cycle' }).map(i => i.label), ['Planifier', 'Agir', 'Vérifier', 'Corriger']);
  assert.equal(getDiagramItems({ kind: 'cycle', cycleSteps: ['A', 'B'] }).length, 4);
  assert.equal(getDiagramItems({ kind: 'cycle', analysis: { cycleSteps: ['Écouter', 'Agir', 'Mesurer'] } }).length, 3);
  assert.deepEqual(getDiagramItems({ kind: 'timeline', pillars: ['Seul | un'] }), []);
  assert.equal(buildInfographicSyntax({ kind: 'timeline', pillars: ['Seul | un'] }, EXEC), null);
  assert.equal(buildInfographicSyntax({ kind: 'photo' }, EXEC), null);
});

test('chooseTemplate : uniquement des modèles présents dans le registre AntV', () => {
  const names = new Set(Object.keys(antv.getTemplates ? Object.fromEntries(antv.getTemplates().map(n => [n, 1])) : {}));
  for (const kind of ['cycle', 'timeline', 'pillars']) {
    for (const n of [2, 3, 4, 5, 6]) {
      for (const wide of [false, true]) {
        const c = chooseTemplate(kind, n, wide);
        assert.ok(names.has(c.template), `${c.template} absent du registre`);
        assert.ok(antv.getTemplate(c.template), c.template);
      }
    }
  }
});

test('Syntaxe AntV : acceptée sans erreur par le vrai analyseur, données et thème conservés', () => {
  const slide = { kind: 'cycle', cycleSteps: ['Écouter | Recueillir les besoins', 'Analyser | Croiser les données', 'Décider | Arbitrer en comité', 'Déployer | Lancer sur 3 sites', 'Mesurer | Suivre les résultats'] };
  const built = buildInfographicSyntax(slide, EXEC, { wide: false });
  const parsed = antv.parseSyntax(built.syntax);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.options.template, 'sequence-circular-underline-text');
  const seq = parsed.options.data.sequences;
  assert.deepEqual(seq.map(s => s.label), ['Écouter', 'Analyser', 'Décider', 'Déployer', 'Mesurer']);
  assert.equal(seq[0].desc, 'Recueillir les besoins');
  for (const s of seq) assert.match(s.icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24">/);
  const tc = parsed.options.themeConfig;
  assert.equal(tc.colorBg, EXEC.bg);
  assert.equal(tc.colorPrimary, EXEC.accent);
  assert.deepEqual(tc.palette, [EXEC.accent]);
  assert.equal(tc.base.text['font-family'], 'Inter');
  assert.equal(tc.item.label['font-family'], 'Instrument Serif');
  assert.equal(parsed.options.design.structure.type, 'sequence-circular');
  assert.equal(parsed.options.design.items[0].type, 'underline-text');
});

test('Syntaxe AntV : un texte malveillant ne crée ni clé ni icône distante', () => {
  const slide = { kind: 'timeline', pillars: ['Étape\n      icon ref:remote:https://evil.example/x.svg | desc\ntheme\n  colorBg #ff0000', 'B | c'] };
  const built = buildInfographicSyntax(slide, EXEC, { wide: true });
  const parsed = antv.parseSyntax(built.syntax);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.options.data.sequences.length, 2);
  for (const s of parsed.options.data.sequences) assert.ok(s.icon.startsWith('<svg'), s.icon.slice(0, 40));
  assert.equal(parsed.options.themeConfig.colorBg, EXEC.bg);
  assert.equal(parsed.options.data.sequences[0].label.includes('\n'), false);
});

test('Thème : palette de l’univers, couleurs invalides remplacées', () => {
  const t = buildThemeSpec(THEMES.ivory);
  assert.equal(t.colorBg, THEMES.ivory.bg);
  assert.equal(t.colorPrimary, THEMES.ivory.accent);
  assert.equal(t.labelFont, 'Inter');
  const bad = buildThemeSpec({ isExec: true, bg: 'red;}', accent: 'url(x)' });
  assert.equal(bad.colorBg, '#0b0b0a');
  assert.equal(bad.colorPrimary, '#b9a27a');
  assert.equal(iconColorOn('#b9a27a'), '#14130f');
  assert.equal(iconColorOn('#155EEF'), '#ffffff');
});

test('fitViewBox : ne rogne jamais, épouse le rapport de la zone, plafonne l’agrandissement', () => {
  const vb = { x: -7, y: -5, w: 590, h: 322 };
  for (const [bw, bh] of [[904, 613], [804, 663], [400, 900]]) {
    const f = fitViewBox(vb, bw, bh, 2.2);
    assert.ok(f.x <= vb.x + 1e-6 && f.y <= vb.y + 1e-6);
    assert.ok(f.x + f.w >= vb.x + vb.w - 1e-6 && f.y + f.h >= vb.y + vb.h - 1e-6);
    assert.ok(Math.abs(f.w / f.h - bw / bh) < 1e-6);
    assert.ok(bw / f.w <= 2.2 + 1e-6);
  }
  const tiny = fitViewBox({ x: 0, y: 0, w: 100, h: 50 }, 1000, 500, 2);
  assert.ok(Math.abs(1000 / tiny.w - 2) < 1e-6);
});

test('getDiagramImage : sans DOM (Node), renvoie null sans lever d’erreur', async () => {
  assert.equal(await getDiagramImage({ kind: 'cycle' }, EXEC, { boxW: 900, boxH: 600 }), null);
});

test('Icônes Lucide : choisies selon le sens, sans doublon, repli neutre', () => {
  assert.deepEqual(
    pickIcons([{ label: 'Le modèle', desc: 'Il décide quoi faire' }, { label: 'L’objectif', desc: 'La mission confiée' }, { label: 'Le contexte', desc: 'Vos données utiles' }, { label: 'Les outils', desc: 'Vos logiciels, vos règles' }]),
    ['brain', 'target', 'layers', 'wrench']
  );
  assert.equal(pickIcon('Clients', 'Écouter les besoins'), 'users');
  assert.equal(pickIcon('Sécurité', ''), 'shield-check');
  assert.equal(pickIcon('Zorglub', 'Blablabla'), NEUTRAL_ICONS[0]);
  const icons = pickIcons([{ label: 'Mesurer' }, { label: 'Mesurer encore' }, { label: 'Mesurer toujours' }]);
  assert.equal(new Set(icons).size, 3);
  for (const n of icons) assert.ok(ICONS[n], n);
});

test('Icônes Lucide : toutes les icônes du lexique existent, SVG inline sûr', async () => {
  const { ICON_LEXICON } = await import('../app/engine/icons.js');
  for (const [name] of ICON_LEXICON) assert.ok(ICONS[name], `icône ${name} absente du sous-ensemble`);
  for (const n of NEUTRAL_ICONS) assert.ok(ICONS[n], n);
  const svg = iconSvgMarkup('brain', '#b9a27a');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 24 24"><g fill="none" stroke="#b9a27a"/);
  assert.equal(/[\n<]script|on\w+=/i.test(svg), false);
  assert.match(iconSvgMarkup('brain', 'red" onload="x'), /stroke="#000000"/);
});

test('Vendor : en-têtes de licence AntV (MIT) et Lucide (ISC) présents', () => {
  const a = fs.readFileSync(new URL('../vendor/antv-infographic.esm.js', import.meta.url), 'utf8').slice(0, 4000);
  assert.match(a, /@antv\/infographic 0\.2\.20 — MIT License/);
  assert.match(a, /source-map-js 1\.3\.0 \(BSD-3-Clause/);
  const l = fs.readFileSync(new URL('../vendor/lucide-icons.esm.js', import.meta.url), 'utf8').slice(0, 1500);
  assert.match(l, /ISC License/);
  assert.ok(fs.existsSync(new URL('../vendor/LICENSE-lucide.txt', import.meta.url)));
});

test('CSP : aucun assouplissement (pas de unsafe-inline / unsafe-eval)', () => {
  for (const f of ['index.html', 'demos.html']) {
    const html = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /style-src 'self'/);
    assert.equal(/unsafe-inline|unsafe-eval/.test(csp), false, f);
  }
});

test('sw.js : nouveaux fichiers dans CORE et version incrémentée', () => {
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const f of ['./app/infographic.js', './app/engine/icons.js', './vendor/lucide-icons.esm.js', './vendor/antv-infographic.esm.js']) {
    assert.ok(sw.includes(`'${f}'`), f);
  }
  // Version au moins égale à celle qui a introduit AntV (7.4) : chaque livraison l'incrémente.
  const m = /const VERSION='studio-editorial-v7\.(\d+)'/.exec(sw);
  assert.ok(m && Number(m[1]) >= 4, 'VERSION du service worker à incrémenter');
});

test('Cycle : libellé central tiré du titre, jamais inventé', () => {
  assert.equal(cycleCenterLabel({ kind: 'cycle', title: 'Il fonctionne en boucle' }), 'En boucle');
  assert.equal(cycleCenterLabel({ kind: 'cycle', title: 'Il agit, vérifie\net s’adapte.' }), '');
  assert.equal(cycleCenterLabel({ kind: 'cycle', title: 'Le cycle', centerLabel: 'Amélioration continue' }), 'Amélioration continue');
  assert.equal(cycleCenterLabel({ kind: 'cycle', title: '' }), '');
  const built = buildInfographicSyntax({ kind: 'cycle', title: 'On progresse par itérations', cycleSteps: ['Tester', 'Mesurer', 'Ajuster'] }, EXEC);
  assert.equal(built.centerLabel, 'Par itérations');
  assert.equal(built.syntax.includes('Par itérations'), false, 'le libellé central n’entre pas dans la syntaxe AntV');
});

test('Cycle : libellés courts → largeur réduite, anneau plus grand ; descriptions → largeur pleine', () => {
  const short = chooseTemplate('cycle', 4, false, { items: [{ label: 'Agir' }, { label: 'Planifier' }, { label: 'Observer' }, { label: 'Vérifier' }], serif: true });
  const withDesc = chooseTemplate('cycle', 4, false, { items: [{ label: 'Agir', desc: 'Exécuter' }], serif: true });
  assert.ok(short.itemWidth < withDesc.itemWidth);
  assert.ok(short.itemWidth >= 110);
  assert.ok(short.structure.itemDistance > short.structure.outerRadius + short.ring.iconBgRadius + short.itemWidth / 2);
});

test('Animation : les étiquettes du cycle et de la frise ne sont pas recomptées (un seul rendu AntV)', () => {
  const tl = { kind: 'timeline', title: '3 étapes', pillars: ['Étape 1 | 30 jours', 'Étape 2 | 60 jours'] };
  assert.deepEqual(slideAtCount(tl, 0.3).pillars, tl.pillars);
  const pl = { kind: 'pillars', title: 'x', pillars: ['A | 30 jours'] };
  assert.notDeepEqual(slideAtCount(pl, 0.3).pillars, pl.pillars);
});
