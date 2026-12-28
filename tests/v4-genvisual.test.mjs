import test from 'node:test';
import assert from 'node:assert/strict';
import { motifsFor, pickGenerativeVisual, planGenerativeVisuals, planEntryFor, bankThreshold, fallbackStrategy, FREE_BANK_MIN_SCORE, GEN_MOTIFS } from '../app/engine/genvisual.js';
import { mentionsPerson, forbiddenForSlide, buildStyleBible, buildSlideImagePrompt } from '../app/engine/imagegen.js';
import { findContentBox } from '../app/engine/crop.js';
import { planProviders } from '../app/engine/imagegen.js';

/* ---------- Règle visages (prompts IA avec clé) ---------- */

test('Visages : interdits par défaut, autorisés seulement si le texte parle d’une personne ou d’un métier', () => {
  const bible = buildStyleBible({ palette: { bg: '#0B1120', ink: '#F8FAFC', accent: '#38BDF8' } });
  const abstract = { title: 'Un assistant classique répond à vos questions', caption: 'Vous gardez la main sur chaque étape.' };
  const metier = { title: 'Exemple', caption: 'Un boulanger souhaite anticiper ses ventes du samedi.' };
  const people = { title: 'Plus de temps pour les clients' };
  assert.equal(mentionsPerson(abstract.title + ' ' + abstract.caption), false);
  assert.equal(mentionsPerson(metier.caption), true);
  assert.equal(mentionsPerson('Nos équipes commerciales'), true);
  assert.equal(mentionsPerson('Le médecin et l’infirmière'), true);
  assert.equal(mentionsPerson('Un agent analyse les ventes passées'), false, '« agent » logiciel n’est pas une personne');
  const fa = forbiddenForSlide(abstract, bible);
  assert.ok(fa.includes('no human faces') && fa.some(f => /portrait/.test(f)), 'gros plans interdits sans personne dans le texte');
  assert.ok(!forbiddenForSlide(metier, bible).includes('no human faces'));
  assert.ok(!forbiddenForSlide(people, bible).includes('no human faces'));
  // Les interdits de la bible restent présents dans tous les cas
  assert.ok(forbiddenForSlide(metier, bible).includes('no logos'));
  const pA = buildSlideImagePrompt(abstract, {}, bible, { aspectRatio: '4:5' });
  const pM = buildSlideImagePrompt(metier, {}, bible, { aspectRatio: '4:5' });
  assert.match(pA, /Avoid:[^.]*no human faces[^.]*no close-up portraits/);
  assert.doesNotMatch(pM, /no human faces/);
});

/* ---------- Choix du visuel génératif ---------- */

test('Sans clé : repli génératif (jamais l’IA gratuite automatique) ; avec clé : image sur mesure', () => {
  assert.equal(fallbackStrategy({ hasAiKey: false }), 'generative');
  assert.equal(fallbackStrategy({ hasAiKey: true }), 'ai');
  // Les flux automatiques demandent les fournisseurs sans le gratuit
  assert.deepEqual(planProviders({ hasGemini: true, allowFree: false }), ['gemini']);
  assert.deepEqual(planProviders({ allowFree: false }), []);
});

test('Banques libres sans clé : seuil de pertinence élevé ; Pexels : seuil habituel', () => {
  assert.equal(bankThreshold({ hasPexels: false }), FREE_BANK_MIN_SCORE);
  assert.ok(FREE_BANK_MIN_SCORE >= 0.75);
  assert.ok(bankThreshold({ hasPexels: true }) < FREE_BANK_MIN_SCORE);
});

test('Motif et icône portent le sens de la slide (règles générales par familles de mots)', () => {
  assert.equal(motifsFor({ title: 'Il fonctionne en boucle' })[0], 'loop');
  assert.equal(motifsFor({ title: 'Les limites', caption: 'Une mauvaise donnée peut entraîner une mauvaise décision.' })[0], 'guard');
  assert.equal(motifsFor({ title: 'Anticiper la demande de demain' })[0], 'horizon');
  assert.equal(motifsFor({ title: 'Nos données clients', caption: '' })[0], 'network');
  assert.ok(motifsFor({ title: 'Quelle tâche aimeriez-vous confier ?' }).includes('echo'));
  const v = pickGenerativeVisual({ title: 'Les limites', caption: 'Une mauvaise donnée peut entraîner une mauvaise décision.' }, 3);
  assert.equal(v.source, 'generative');
  assert.equal(v.icon, 'shield-check');
  assert.ok(GEN_MOTIFS.includes(v.motif));
  // « vous » ne donne pas une silhouette : le sens vient des noms (questions → bulle)
  const w = pickGenerativeVisual({ title: 'Un assistant classique répond à vos questions.' }, 1, { icons: new Set(['bot']), motifs: new Set() });
  assert.equal(w.icon, 'message-circle');
  // Couverture sans mot-clé : orbite (composition forte)
  assert.equal(pickGenerativeVisual({ kind: 'cover', title: 'Bilan 2026' }, 0).motif, 'orbit');
});

test('Plan du deck : icônes distinctes d’une slide à l’autre, déterministe, et invalidé si le texte change', () => {
  const slides = [
    { kind: 'cover', title: 'Et si votre robot aspirateur vous aidait à comprendre les agents IA ?' },
    { kind: 'photo', title: 'Un assistant classique répond à vos questions.' },
    { kind: 'photo', title: 'Un agent, lui, agit.', caption: 'Il reçoit une mission et adapte ses actions.' },
    { kind: 'photo', title: 'Les limites', caption: 'Les actions sensibles doivent être validées.' }
  ];
  const plan = planGenerativeVisuals(slides);
  const icons = plan.map(p => p.icon).filter(Boolean);
  assert.equal(new Set(icons).size, icons.length, `icônes en double : ${icons.join(', ')}`);
  assert.deepEqual(planGenerativeVisuals(slides), plan, 'même texte → même plan');
  assert.equal(planEntryFor(plan, slides[2], 2), plan[2]);
  const edited = { ...slides[2], title: 'Une boucle continue' };
  assert.equal(planEntryFor(plan, edited, 2).motif, 'loop', 'texte modifié → visuel recalculé');
});

/* ---------- Image qui remplit toujours son cadre ---------- */

function synth(w, h, { bar = 0, frame = 0 } = {}) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let v = 90 + ((x * 7 + y * 13) % 90); // contenu texturé
      if (y < bar || y >= h - bar) v = 0; // letterbox noir
      else if (frame && (y === bar || y === h - bar - 1)) v = 235; // liseré clair
      data[o] = v; data[o + 1] = Math.round(v * 0.8); data[o + 2] = Math.round(v * 0.6); data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

test('Zone utile : bandes noires (letterbox) et liserés retirés, image normale quasi entière', () => {
  const plain = findContentBox(synth(64, 48));
  assert.ok(plain.w > 0.95 && plain.h > 0.95, JSON.stringify(plain));
  const lb = findContentBox(synth(64, 48, { bar: 5, frame: 1 }));
  assert.ok(lb.y >= 6 / 48 - 0.001, `haut retiré : ${lb.y}`);
  assert.ok(lb.y + lb.h <= 1 - 6 / 48 + 0.001, `bas retiré : ${lb.y + lb.h}`);
  assert.ok(lb.w > 0.95, 'largeur conservée');
  // image très sombre et uniforme (nuit) : jamais rognée au point de disparaître
  const dark = findContentBox({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(10) });
  assert.ok(dark.w > 0.9 && dark.h > 0.9);
});
