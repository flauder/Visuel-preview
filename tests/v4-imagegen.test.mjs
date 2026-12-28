import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStyleBible, buildSlideImagePrompt, sanitizeImageText, findQuotedImageText,
  applyRefinement, planProviders, generateCustomImage, buildCompactPrompt, describeColor
} from '../app/engine/imagegen.js';
import { openAISizeForRatio, generateImageWithOpenAI, setOpenAIKey, getOpenAIKey, OPENAI_IMAGE_MODELS } from '../app/openai.js';

const IVORY = { bg: '#FAF7F2', ink: '#0A1130', accent: '#155EEF' };

test('A1 — le prompt contient scène, palette hexadécimale, lumière, matières et interdits', () => {
  const bible = buildStyleBible({ palette: IVORY, directionId: 'metaphor' });
  const slide = { title: 'Un chatbot répond. Un agent agit.' };
  const concept = { scene: 'Two sticky notes on a cream desk, an unchecked list next to a checked list' };
  const p = buildSlideImagePrompt(slide, concept, bible, { aspectRatio: '16:9' });
  assert.match(p, /Two sticky notes/);
  assert.match(p, /#FAF7F2/);
  assert.match(p, /#0A1130/);
  assert.match(p, /#155EEF/);
  assert.match(p, /Lighting:/);
  assert.match(p, /Materials:/);
  assert.match(p, /no logos/);
  assert.match(p, /landscape/);
});

test('A2 — deux slides du même deck partagent la même ligne de style', () => {
  const bible = buildStyleBible({ palette: IVORY, directionId: 'real' });
  const p1 = buildSlideImagePrompt({ title: 'A' }, { scene: 'scene one' }, bible);
  const p2 = buildSlideImagePrompt({ title: 'B' }, { scene: 'scene two' }, bible);
  assert.ok(p1.includes(bible.styleLine) && p2.includes(bible.styleLine));
  assert.notEqual(p1, p2);
});

test('Bible : fond sombre → éclairage low-key ; direction réelle → photo documentaire', () => {
  const dark = buildStyleBible({ palette: { bg: '#0b0b0a', ink: '#ece8e1', accent: '#b9a27a' }, directionId: 'real' });
  assert.equal(dark.dark, true);
  assert.match(dark.styleLine, /low-key/);
  assert.match(dark.styleLine, /documentary/);
  assert.equal(describeColor('#b9a27a'), 'muted champagne gold');
});

test('A3 — texte intégré : 4 mots maximum, jamais de chiffre absent de la slide', () => {
  assert.equal(sanitizeImageText('C’est fait vraiment très vite maintenant', {}), 'C’est fait vraiment très');
  assert.equal(sanitizeImageText('Gagnez 42 minutes', { title: 'Gain de temps' }), '');
  assert.equal(sanitizeImageText('45 min', { leftCol: '45 min | Sans agent' }), '45 min');
  assert.equal(findQuotedImageText({ visualDirective: 'Montre un robot devant une « ZONE INTERDITE »' }, {}), 'ZONE INTERDITE');
  const p = buildSlideImagePrompt({ title: 'Il choisit le chemin', visualDirective: 'robot et « ZONE INTERDITE »' }, { scene: 'robot vacuum' }, buildStyleBible({ palette: IVORY }));
  assert.match(p, /"ZONE INTERDITE"/);
  const none = buildSlideImagePrompt({ title: 'X' }, { scene: 'desk' }, buildStyleBible({ palette: IVORY }));
  assert.match(none, /no readable text at all/);
});

test('A4 — une consigne de retouche modifie le prompt de façon traçable et cumulative', () => {
  const r1 = applyRefinement('Base prompt.', 'plus chaleureux');
  assert.deepEqual(r1.applied, ['warmer golden light and warmer color grading']);
  assert.match(r1.prompt, /Adjustments: warmer golden light/);
  const r2 = applyRefinement(r1.prompt, 'vue de dessus et plus sobre');
  assert.match(r2.prompt, /warmer golden light/);
  assert.match(r2.prompt, /top-down flat lay view/);
  assert.match(r2.prompt, /more minimal/);
  assert.equal((r2.prompt.match(/Adjustments:/g) || []).length, 1);
  const r3 = applyRefinement('Base.', 'mets un chat orange sur le bureau');
  assert.match(r3.prompt, /as requested by the user \(in French\): "mets un chat orange sur le bureau"/);
  assert.equal(applyRefinement('Base.', '   ').prompt, 'Base.');
});

test('Fournisseurs : ordre selon les clés et préférence', () => {
  assert.deepEqual(planProviders({ hasGemini: true, hasOpenAI: true }), ['gemini', 'openai', 'pollinations']);
  assert.deepEqual(planProviders({ hasGemini: true, hasOpenAI: true, preferred: 'openai', allowFree: false }), ['openai', 'gemini']);
  assert.deepEqual(planProviders({}), ['pollinations']);
});

test('A5 — fournisseur en échec → fournisseur suivant ; tous en échec → erreur explicite ; annulation propagée', async () => {
  const ok = 'data:image/png;base64,AAAA';
  const out = await generateCustomImage({
    prompt: 'p', providers: ['gemini', 'openai'],
    impl: { gemini: async () => { throw new Error('Quota Gemini atteint (429)'); }, openai: async () => ok }
  });
  assert.equal(out.provider, 'openai');
  assert.equal(out.dataUrl, ok);
  assert.equal(out.errors.length, 1);
  await assert.rejects(() => generateCustomImage({ prompt: 'p', providers: ['gemini'], impl: { gemini: async () => 'pas une image' } }), /Aucun fournisseur/);
  await assert.rejects(() => generateCustomImage({
    prompt: 'p', providers: ['gemini', 'openai'],
    impl: { gemini: async () => { const e = new Error('stop'); e.name = 'AbortError'; throw e; }, openai: async () => ok }
  }), err => err.name === 'AbortError');
});

test('Prompt compact pour le générateur gratuit : 220 caractères au plus, palette conservée', () => {
  const c = buildCompactPrompt({ title: 'T' }, { scene: 'A very long scene '.repeat(30) }, buildStyleBible({ palette: IVORY }));
  assert.ok(c.length <= 220, `longueur ${c.length}`);
  assert.match(c, /warm ivory/);
  assert.match(c, /no text/);
});

test('OpenAI : taille selon ratio, repli de modèle sur 404, erreurs lisibles', async () => {
  assert.equal(openAISizeForRatio('16:9'), '1536x1024');
  assert.equal(openAISizeForRatio('4:5'), '1024x1536');
  assert.equal(openAISizeForRatio('1:1'), '1024x1024');
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  try {
    await assert.rejects(() => generateImageWithOpenAI('x'), /Clé OpenAI absente/);
    setOpenAIKey('sk-test');
    assert.equal(getOpenAIKey(), 'sk-test');
    const calls = [];
    const fake = async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body.model);
      if (body.model === OPENAI_IMAGE_MODELS[0]) return { ok: false, status: 404, json: async () => ({ error: { message: 'model not found' } }) };
      return { ok: true, status: 200, json: async () => ({ data: [{ b64_json: 'QUJD' }] }) };
    };
    const img = await generateImageWithOpenAI('prompt', '16:9', null, fake);
    assert.equal(img, 'data:image/png;base64,QUJD');
    assert.deepEqual(calls, OPENAI_IMAGE_MODELS.slice(0, 2));
    const unauthorized = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'bad key' } }) });
    await assert.rejects(() => generateImageWithOpenAI('p', '1:1', null, unauthorized), /invalide \(401\)/);
    setOpenAIKey('');
    assert.equal(getOpenAIKey(), '');
  } finally {
    globalThis.localStorage = prev;
  }
});
