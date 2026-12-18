import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { parseBrief, isGenericRoleLabel, extractVisualDirectives } from '../app/engine/brief.js';
import { analyzeSlide, extractCycleVerbs, extractEnumerationItems, isDuplicateCaption, preloadLexicon } from '../app/engine/semantic.js';
import { resolvePalette, computeSlideLayout, familyToKind } from '../app/engine/layout.js';
import { buildThreeDirections, preloadMetaphors } from '../app/engine/creative.js';
import { scoreCandidate, rankImageCandidates, hasDisallowedArtOrReligious, hasConcreteQueryTerm, selectBestImage } from '../app/engine/visual.js';
import { generateLocalStoryboard } from '../app/gemini.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURE_REF = fs.readFileSync(path.join(ROOT, 'tests/fixtures/brief-robot-aspirateur.txt'), 'utf8');

await Promise.all([preloadLexicon(), preloadMetaphors()]);

/* =========================================================================
 * CAUSE A — Parseur de brief général (exemples DIFFÉRENTS du brief de référence)
 * ========================================================================= */
test('Cause A: parseBrief sépare consignes, ligne impérative et plan sur un brief logistique', () => {
  const brief = `Prépare une présentation 16:9 de 4 pages.
Sujet : optimiser la chaîne du froid en restauration collective.
Public : responsables achats et directeurs d'exploitation.
Format : 16:9
Ton : direct
Objectif : convaincre
Direction artistique : fond crème, marine et vert émeraude.
Auteur : Claire Moreau
Page 1 — Accroche : Comment diviser par deux les pertes alimentaires dès ce trimestre ?
Page 2 — Le constat : Les ruptures de température coûtent 12 % de marge chaque mois.
Page 3 — Exemple concret : Une cantine scolaire réduit son gaspillage en contrôlant ses capteurs.
Page 4 — Conclusion : Prêt à auditer vos chambres froides cette semaine ?`;

  const parsed = parseBrief(brief);
  assert.equal(parsed.settings.format, '16:9');
  assert.equal(parsed.settings.pageCount, 4);
  assert.equal(parsed.settings.author, 'Claire Moreau');
  assert.equal(parsed.settings.tone, 'direct');
  assert.equal(parsed.settings.objective, 'convaincre');
  assert.equal(parsed.plan.length, 4);

  // Page 1 : étiquette générique « Accroche » -> jamais titre ; titre = question du contenu
  assert.equal(isGenericRoleLabel('Accroche'), true);
  assert.equal(parsed.plan[0].title, 'Comment diviser par deux les pertes alimentaires dès ce trimestre ?');
  // Page 2 : titre-message conservé
  assert.equal(parsed.plan[1].title, 'Le constat');
  // Page 3 : étiquette générique « Exemple concret » -> titre = première phrase du contenu
  assert.equal(isGenericRoleLabel('Exemple concret'), true);
  assert.ok(parsed.plan[2].title.startsWith('Une cantine scolaire'));
  // Aucune consigne dans les slides
  const allText = parsed.plan.map(p => `${p.title} ${p.caption}`).join(' ');
  assert.doesNotMatch(allText, /\b(Prépare|Public|Direction artistique|Auteur|Claire Moreau|Sujet)\b/);
});

test('Cause A: extractVisualDirectives retire les consignes designer et les place dans visualDirective', () => {
  const res = extractVisualDirectives('Mesurer, ajuster, valider, livrer. Schématise cette boucle simplement.');
  assert.equal(res.cleanText, 'Mesurer, ajuster, valider, livrer.');
  assert.match(res.visualDirective, /Schématise cette boucle/i);
});

/* =========================================================================
 * CAUSE B — La forme suit le contenu (exemples DIFFÉRENTS du brief de référence)
 * ========================================================================= */
test('Cause B: énumération de 3-4 éléments -> Schéma pédagogique avec piliers', () => {
  const slide = {
    title: 'Les bénéfices d’un audit énergétique',
    caption: 'Factures réduites, confort thermique amélioré, empreinte carbone allégée.'
  };
  const items = extractEnumerationItems(slide.caption);
  assert.equal(items.length, 3);
  const a = analyzeSlide(slide, { index: 3, total: 6, audience: 'Dirigeants' });
  assert.equal(a.recommendedFamily, 'Schéma pédagogique');
  assert.equal(a.enumItems.length, 3);
});

test('Cause B: 3-4 verbes d’action successifs ou consigne boucle -> Processus avec les verbes du texte', () => {
  const slide = {
    title: 'La méthode qualité en atelier',
    caption: 'Écouter, diagnostiquer, réparer, contrôler.',
    visualDirective: 'Visualise ce cycle en quatre temps.'
  };
  const verbs = extractCycleVerbs(slide.caption);
  assert.deepEqual(verbs, ['Écouter', 'Diagnostiquer', 'Réparer', 'Contrôler']);
  const a = analyzeSlide(slide, { index: 2, total: 6, audience: 'Artisans' });
  assert.equal(a.intent, 'Processus');
  assert.equal(a.recommendedFamily, 'Processus');
  assert.deepEqual(a.cycleSteps, ['Écouter', 'Diagnostiquer', 'Réparer', 'Contrôler']);
});

/* =========================================================================
 * CAUSE C — Photos hors sujet, noms abstraits, vitraux/religieux, marques, enfants
 * ========================================================================= */
test('Cause C: noms abstraits interdits seuls et filtre vitraux/édifices religieux', () => {
  assert.equal(hasConcreteQueryTerm('agent mission value'), false);
  assert.equal(hasConcreteQueryTerm('artificial intelligence limit trust'), false);
  assert.equal(hasConcreteQueryTerm('baker bread oven'), true);

  assert.equal(hasDisallowedArtOrReligious('stained glass window in cathedral church glass', {}), true);
  assert.equal(hasDisallowedArtOrReligious('artisan baker kneading dough bakery bread', {}), false);
});

test('Cause C: selectBestImage rejette une requête purement abstraite et une photo sans nom concret principal', async () => {
  const abstractRes = await selectBestImage(
    { visualQuery: 'agent intelligence mission', family: 'Photographie immersive' },
    { visualQuery: 'agent intelligence mission', subject: 'mission', keyMessage: 'Comprendre la mission' },
    { imageBox: { w: 1000, h: 1200 } },
    {
      fetchCandidates: async () => [{ url: 'https://example.com/a.jpg', title: 'Random tech', tags: 'abstract', width: 1200, height: 900 }],
      downloadSafe: async () => 'data:image/png;base64,AAA'
    }
  );
  assert.equal(abstractRes.ok, false);
  assert.equal(abstractRes.fallbackConceptC, true);

  // Photo contenant une marque ou un enfant -> score 0
  const brandScore = scoreCandidate(
    { title: 'Tesla steering wheel on highway', tags: 'car, tesla', width: 1400, height: 1000 },
    { visualQuery: 'steering wheel dashboard' },
    { audience: 'Dirigeants', keyMessage: 'Garder le contrôle', subject: 'contrôle' },
    { imageBox: { w: 1000, h: 1000 } }
  );
  assert.equal(brandScore, 0);

  const childScore = scoreCandidate(
    { title: 'Young boy holding steering wheel', tags: 'child, boy, car', width: 1400, height: 1000 },
    { visualQuery: 'steering wheel dashboard' },
    { audience: 'Dirigeants', keyMessage: 'Garder le contrôle', subject: 'contrôle' },
    { imageBox: { w: 1000, h: 1000 } }
  );
  assert.equal(childScore, 0);
});

/* =========================================================================
 * CAUSE D — Direction artistique du brief prime sur l'univers par défaut
 * ========================================================================= */
test('Cause D: resolvePalette résout les couleurs nommées en français (exemple différent)', () => {
  const pal = resolvePalette({ colors: 'fond blanc, anthracite et vert émeraude' });
  assert.equal(pal.fromBrief, true);
  assert.equal(pal.bg, '#FFFFFF');
  assert.equal(pal.ink, '#1C1E21');
  assert.equal(pal.accent, '#15803D');
});

/* =========================================================================
 * CAUSE E — 3 directions complètes distinctes partageant la palette du brief
 * ========================================================================= */
test('Cause E: buildThreeDirections produit 3 directions distinctes partageant la même palette sur un brief médical', () => {
  const res = generateLocalStoryboard({
    idea: `Crée un carrousel LinkedIn de 6 pages.
Sujet : réduire le temps d'attente en cabinet médical.
Public : médecins libéraux.
Direction artistique : ivoire, bleu nuit et bleu électrique.
Signature : Dr Alice Martin
Page 1 — Couverture : Comment libérer 20 minutes par consultation sans perdre en écoute ?
Page 2 — Le blocage : Les tâches administratives grignotent la journée.
Page 3 — La méthode : Préparer, accueillir, synthétiser, transmettre. Représente cette boucle.
Page 4 — Un exemple concret : Un cabinet de trois praticiens automatise ses comptes rendus.
Page 5 — Les gains : Moins de paperasse, dossiers plus complets, patients mieux accompagnés.
Page 6 — Appel à l'action : L'enjeu est de protéger le temps médical. Quelle tâche aimeriez-vous alléger ?`,
    format: '4:5'
  });

  assert.equal(res.directions.length, 3);
  assert.equal(res.palette.bg, '#FAF7F2');
  assert.equal(res.palette.ink, '#0A1130');
  assert.equal(res.palette.accent, '#155EEF');

  const [d1, d2, d3] = res.directions;
  assert.equal(d1.slides.length, 6);
  assert.equal(d2.slides.length, 6);
  assert.equal(d3.slides.length, 6);
  assert.notEqual(d1.fontStyle, d2.fontStyle);
  assert.notEqual(d1.titleAlign, d3.titleAlign);

  let diffCount = 0;
  for (let i = 0; i < 6; i++) {
    const sig1 = `${d1.slides[i].kind}|${d1.titleAlign}|${d1.slides[i].sideFlip ? 1 : 0}`;
    const sig2 = `${d2.slides[i].kind}|${d2.titleAlign}|${d2.slides[i].sideFlip ? 1 : 0}`;
    const sig3 = `${d3.slides[i].kind}|${d3.titleAlign}|${d3.slides[i].sideFlip ? 1 : 0}`;
    if (new Set([sig1, sig2, sig3]).size >= 2) diffCount++;
  }
  assert.ok(diffCount >= 5, `Expected >= 5/6 differing slides across directions, got ${diffCount}`);
});

/* =========================================================================
 * TEST DE BOUT EN BOUT — Brief de référence (25 critères)
 * ========================================================================= */
test('E2E Brief de référence (robot aspirateur): respecte tous les critères structurels 1–25', () => {
  const res = generateLocalStoryboard({ idea: FIXTURE_REF, format: '4:5' });

  // Critère 1 : 8 slides dans l'ordre
  assert.equal(res.slides.length, 8);
  assert.equal(res.directions.length, 3);
  assert.equal(res.directions[0].slides.length, 8);
  assert.equal(res.directions[1].slides.length, 8);
  assert.equal(res.directions[2].slides.length, 8);

  // Critère 10 : Auteur Xavier Flauder
  assert.equal(res.parsedParams.author, 'Xavier Flauder');

  // Critère 11 : Palette ivoire #FAF7F2, bleu nuit #0A1130, bleu électrique #155EEF (zéro orange/terracotta)
  assert.equal(res.palette.fromBrief, true);
  assert.equal(res.palette.bg, '#FAF7F2');
  assert.equal(res.palette.ink, '#0A1130');
  assert.equal(res.palette.accent, '#155EEF');
  assert.doesNotMatch(JSON.stringify(res.palette), /#d97757|#f97316|#ea580c|terracotta|orange/i);

  // Critère 2 : aucune consigne ni étiquette générique dans aucune slide des 3 directions
  const forbidden = /\b(Crée|Public\s*:|Direction artistique|Signature|Sujet\s*:|Représente|Une couverture percutante|Un exemple concret|Appel à l['’]action)\b/i;
  for (const dir of res.directions) {
    for (const s of dir.slides) {
      const txt = `${s.title} ${s.caption} ${(s.pillars || []).join(' ')}`;
      assert.doesNotMatch(txt, forbidden, `Forbidden text in ${dir.id} slide: "${txt}"`);
      // Critère 16 : aucun titre répété en sous-titre
      if (s.caption) {
        assert.equal(isDuplicateCaption(s.title, s.caption), false, `Duplicate caption on "${s.title}"`);
      }
      // Critère 14 : aucun texte de remplissage
      assert.doesNotMatch(txt, /Photographie immersive pleine page|Image 6-7 col\.|Visuel \/ Chiffre clé/i);
    }
  }

  // Critère 3 : Titre de la page 1 exact
  assert.equal(res.slides[0].title, 'Et si votre robot aspirateur vous aidait à comprendre les agents IA ?');

  // Critère 4 : Page 1 requête photo contient "robot vacuum cleaner"
  assert.match(res.slides[0].analysis.visualQuery, /robot vacuum cleaner/i);

  // Critère 5 & 6 : Page 4 -> famille Processus (cycle), 4 étapes Observer / Planifier / Agir / Vérifier, aucune photo
  const p4 = res.slides[3];
  assert.equal(p4.kind, 'cycle');
  assert.deepEqual(p4.cycleSteps, ['Observer', 'Planifier', 'Agir', 'Vérifier']);
  assert.equal(p4.image || '', '');

  // Critère 7 : Page 6 -> famille Schéma pédagogique (pillars), 3 piliers reprenant les 3 bénéfices
  const p6 = res.slides[5];
  assert.equal(p6.kind, 'pillars');
  assert.equal(p6.pillars.length, 3);
  assert.match(p6.pillars.join(' | '), /tâches répétitives/i);
  assert.match(p6.pillars.join(' | '), /décisions mieux documentées/i);
  assert.match(p6.pillars.join(' | '), /temps disponible/i);

  // Critère 9 : Page 8 contient la question finale dans caption (rendue en élément principal par drawClosingSlide)
  const p8 = res.slides[7];
  assert.equal(p8.kind, 'closing');
  assert.match(p8.caption, /Quelle tâche aimeriez-vous déléguer \?/);

  // Critère 19 : au moins 4 familles différentes dans le deck et jamais 3 identiques consécutives
  const d1Kinds = res.directions[0].slides.map(s => s.kind);
  assert.ok(new Set(d1Kinds).size >= 4, `Expected >= 4 distinct kinds in D1, got: ${d1Kinds.join(', ')}`);
  for (let i = 2; i < d1Kinds.length; i++) {
    assert.ok(!(d1Kinds[i] === d1Kinds[i - 1] && d1Kinds[i] === d1Kinds[i - 2]), `3 identical kinds in a row at index ${i}: ${d1Kinds.join(', ')}`);
  }

  // Critère 23 : pour au moins 6 slides sur 8, la famille ou la position du titre diffère entre les 3 directions
  const [d1, d2, d3] = res.directions;
  let diffAcrossDirs = 0;
  for (let i = 0; i < 8; i++) {
    const s1 = `${d1.slides[i].kind}|${d1.titleAlign}|${d1.fontStyle}`;
    const s2 = `${d2.slides[i].kind}|${d2.titleAlign}|${d2.fontStyle}`;
    const s3 = `${d3.slides[i].kind}|${d3.titleAlign}|${d3.fontStyle}`;
    if (new Set([s1, s2, s3]).size === 3) diffAcrossDirs++;
  }
  assert.ok(diffAcrossDirs >= 6, `Expected >= 6/8 slides differing across all 3 directions, got ${diffAcrossDirs}`);

  // Critère 25 : les 3 cartes de direction existent dans index.html et le bouton Brief de référence dans demos.html
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const demosHtml = fs.readFileSync(path.join(ROOT, 'demos.html'), 'utf8');
  assert.ok(indexHtml.includes('id="direction-cards"'), 'index.html must include #direction-cards');
  assert.ok(demosHtml.includes('id="btn-run-ref-brief"'), 'demos.html must include #btn-run-ref-brief');
});
