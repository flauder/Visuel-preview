/* Gemini API client (free Google AI Studio tier) + 100% offline local fallback.
 * Key is stored ONLY in localStorage and sent via x-goog-api-key header (never in URL).
 */

import { normalizeDeckPayload, safeJsonParse, MAX_GENERATED_SLIDES } from './engine/normalize.js';
import { buildCoachPayload, buildCoachPrompt } from './engine/coachprompt.js';
import { isDuplicateCaption } from './engine/semantic.js';
import { parseBrief } from './engine/brief.js';
import { parseDuration } from './engine/dataart.js';
import { analyzeDeck } from './engine/narrative.js';
import { generateConceptsForDeck, mergeGeminiConcepts, buildThreeDirections } from './engine/creative.js';
import { familyToKind, hasCycleSteps, resolvePalette } from './engine/layout.js';

const KEY_STORAGE = 'studio.geminiKey';
const LEGACY_KEYS = ['studio.da.geminiKey', 'studio.v4.geminiKey', 'studio-executif-gemini-key'];
/* Modèles vérifiés le 29/12/2026 dans la documentation officielle (ai.google.dev/gemini-api/docs/models
 * et /deprecations). Éteints, donc jamais utilisés : gemini-2.0-flash, gemini-3.1-flash-image-preview.
 * gemini-2.5-flash-image n'est gardé qu'en dernier secours (arrêt au plus tôt le 15/03/2027). */
export const TEXT_MODELS = ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
export const IMAGE_MODELS = ['gemini-3.1-flash-image', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image'];
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

/** Erreur Gemini typée : kind = auth (401/403), quota (429), bad_request (400), model (404), server, network, timeout, aborted, format. */
export class GeminiError extends Error {
  constructor(kind, status, message, detail = '') {
    super(message);
    this.name = kind === 'aborted' ? 'AbortError' : 'GeminiError';
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

async function readErrorDetail(res) {
  try {
    const j = await res.json();
    return String(j?.error?.message || j?.error?.status || '').slice(0, 240);
  } catch { return ''; }
}

/** Erreur HTTP Gemini vers message clair, avec le vrai code renvoyé. */
export function geminiHttpError(status, detail = '', what = 'Gemini') {
  const low = String(detail || '').toLowerCase();
  if (status === 401 || status === 403 || /api key not valid|api_key_invalid|permission/.test(low)) {
    return new GeminiError('auth', status, `Clé API ${what} invalide ou refusée (${status}). Vérifiez votre clé dans « Clés IA ».`, detail);
  }
  if (status === 429 || /quota|resource_exhausted/.test(low)) {
    return new GeminiError('quota', status, `Quota ${what} atteint (${status}). Patientez une minute et réessayez.`, detail);
  }
  if (/billing|facturation/.test(low)) {
    return new GeminiError('quota', status, `Facturation requise sur ce compte Google AI Studio (${status}).`, detail);
  }
  if (status === 404) return new GeminiError('model', status, `Modèle ${what} indisponible (${status}).`, detail);
  if (status === 400) return new GeminiError('bad_request', status, `Requête refusée par ${what} (${status})${detail ? ` : ${detail}` : ''}.`, detail);
  return new GeminiError('server', status, `Erreur ${what} (${status}).`, detail);
}

/** Modèle absent ou retiré : on passe au suivant de la liste (404, ou 400 qui parle du modèle). */
function isModelIssue(status, detail) {
  return status === 404 || (status === 400 && /model|not found|not supported|unsupported/i.test(String(detail || '')));
}

/** Appel generateContent sur la chaîne de modèles texte, erreurs typées (jamais null silencieux). */
export async function geminiGenerate(body, { signal = null, timeoutMs = 30000, models = TEXT_MODELS, fetchImpl = null, key = null } = {}) {
  const apiKey = key || getGeminiKey();
  if (!apiKey) throw new GeminiError('auth', 0, 'Ajoutez votre clé Gemini dans « Clés IA ».');
  const doFetch = fetchImpl || globalThis.fetch;
  let lastErr = null;
  for (let i = 0; i < models.length; i++) {
    const linked = createLinkedAbort(timeoutMs, signal);
    let res;
    try {
      res = await doFetch(`${GEMINI_BASE}${models[i]}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: linked.signal
      });
    } catch (e) {
      if (linked.isExternalAbort()) throw new GeminiError('aborted', 0, 'Requête annulée.');
      if (e?.name === 'AbortError') throw new GeminiError('timeout', 0, `Délai dépassé (${Math.round(timeoutMs / 1000)} s) : Gemini met trop de temps à répondre.`);
      throw new GeminiError('network', 0, 'Réseau indisponible : Gemini injoignable.');
    } finally {
      linked.cleanup();
    }
    if (!res.ok) {
      const detail = await readErrorDetail(res);
      const err = geminiHttpError(res.status, detail);
      if (isModelIssue(res.status, detail) && err.kind !== 'auth' && i < models.length - 1) { lastErr = err; continue; }
      throw err;
    }
    let data;
    try { data = await res.json(); } catch { throw new GeminiError('format', res.status, 'Réponse Gemini illisible.'); }
    return data;
  }
  throw lastErr || new GeminiError('model', 404, 'Aucun modèle Gemini disponible.');
}

function geminiText(data) {
  return data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
}
const CORS_IMAGE_HOSTS = new Set(['images.pexels.com', 'api.openverse.org', 'upload.wikimedia.org', 'image.pollinations.ai']);

function createLinkedAbort(ms, externalSignal) {
  const ctrl = new AbortController();
  const onExt = () => ctrl.abort(externalSignal?.reason || new DOMException('Aborted', 'AbortError'));
  if (externalSignal) {
    if (externalSignal.aborted) onExt();
    else externalSignal.addEventListener('abort', onExt, { once: true });
  }
  const timer = setTimeout(() => {
    try {
      ctrl.abort(typeof DOMException !== 'undefined' ? new DOMException('Timeout réseau', 'AbortError') : undefined);
    } catch {
      ctrl.abort();
    }
  }, ms);
  return {
    signal: ctrl.signal,
    cleanup() {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExt);
    },
    isExternalAbort: () => !!externalSignal?.aborted
  };
}

export const STYLE_PROMPTS = {
  photoreal: 'Ultra photorealistic editorial photograph, natural warm daylight, 35mm lens, shallow depth of field, clean minimalist visual metaphor, warm ivory and deep navy tones, no random text',
  '3d': 'Minimalist 3D studio render on a warm ivory surface (#FAF7F2) with soft natural shadows, tactile matte materials, deep navy (#0A1130) and electric blue (#155EEF) accents, clean visual metaphor, no random text',
  people: 'Ultra photorealistic candid editorial photograph of real professionals in a sunlit modern workspace, 35mm lens, authentic natural light, shallow depth of field, warm ivory and navy tones, no text',
  mixed: 'Editorial magazine visual metaphor matching a warm ivory (#FAF7F2), deep navy (#0A1130), and electric blue (#155EEF) aesthetic, ultra clean studio lighting, sharp focus, no random text'
};

let geminiKeyMem = null;
let pexelsKeyMem = null;
export function getGeminiKey() {
  if (geminiKeyMem !== null) return geminiKeyMem;
  try {
    let k = (localStorage.getItem(KEY_STORAGE) || '').trim();
    if (!k) {
      for (const old of LEGACY_KEYS) {
        const v = (localStorage.getItem(old) || '').trim();
        if (v) { localStorage.setItem(KEY_STORAGE, v); k = v; break; }
      }
    }
    return k;
  } catch { return ''; }
}

/** Enregistre la clé ; renvoie false si le stockage a refusé (la clé reste utilisable pendant la session). */
export function setGeminiKey(val) {
  const v = String(val || '').trim();
  try {
    if (v) {
      localStorage.setItem(KEY_STORAGE, v);
    } else {
      localStorage.removeItem(KEY_STORAGE);
      for (const old of LEGACY_KEYS) localStorage.removeItem(old);
    }
    geminiKeyMem = null;
    return true;
  } catch { geminiKeyMem = v; return false; }
}

export async function analyzeWithDA({ idea, audience = 'Dirigeants', objective = 'expliquer', tone = 'sobre', format, pageCount, imageStyle, refineNote = '', currentSlides = [], signal = null }) {
  const key = getGeminiKey();
  if (!key) return generateLocalStoryboard({ idea, audience, objective, tone, format, pageCount, imageStyle });

  const brief = parseBrief(idea);
  const s = brief.settings || {};
  const effAudience = s.audience || audience;
  const effObjective = s.objective || objective;
  const effTone = s.tone || tone;
  const effFormat = s.format || format;
  const userPages = explicitPageCount(pageCount);
  if (userPages && brief.plan.length > userPages) brief.plan = fitPlanToCount(brief.plan, userPages);
  const effPageCount = userPages || (brief.plan.length ? brief.plan.length : (s.pageCount || pageCount || 'auto'));
  const palette = resolvePalette(s);

  const styleDesc = STYLE_PROMPTS[imageStyle] || STYLE_PROMPTS.photoreal;
  const isAuto = effPageCount === 'auto';
  const isOnePage = Number(effPageCount) === 1;
  const ratioLabel = effFormat === '16:9' ? 'Présentation 16:9' : 'Carrousel LinkedIn 4:5';
  const formatInstruction = isAuto
    ? `${ratioLabel} au nombre de pages optimal que TU choisis (1 page si une infographie/visuel fort suffit, sinon 5 à 10 pages)`
    : isOnePage ? `VISUEL UNIQUE 1 PAGE (${effFormat})` : `${ratioLabel} de EXACTEMENT ${effPageCount} pages`;

  const pageRules = isOnePage
    ? `- Crée EXACTEMENT 1 seule slide autonome et complète (pas de pagination).
- Si le sujet compare plusieurs options, outils, piliers ou étapes, utilise kind="infographic" avec "columns" (4 objets { "name", "tag", "items": ["Point 1", "Point 2", "Point 3"], "ideal": "Idéal pour : ..." }) et "quote".
- Sinon, utilise kind="photo" ou kind="metrics" (uniquement si l'utilisateur a fourni des chiffres).`
    : `- Si tu crées 1 page : kind="infographic", "photo", ou graphique UNIQUEMENT si l'utilisateur a fourni des chiffres.
- Si tu crées plusieurs pages : Slide 1 DOIT avoir kind="cover", dernière slide DOIT avoir kind="closing" avec title="À vous de jouer." (ou question forte), caption="Répondez en commentaire.".
- INTERDICTION ABSOLUE D'INVENTER DES CHIFFRES : n'utilise "metrics", "radar", "bar", "line", "donut" que si l'utilisateur fournit des données chiffrées. Sinon utilise "photo", "photo-round", "typo", "split", "pillars", "cycle", "timeline", "quote".`;

  const sys = `Tu es un Directeur Artistique éditorial d'exception.
Tu conçois : ${formatInstruction}, pour le public "${effAudience}", objectif "${effObjective}", ton "${effTone}", style visuel "${imageStyle}".

Renvoie UNIQUEMENT un objet JSON valide (sans markdown) :
{
  "summary": "1 phrase directe et encourageante sur le potentiel du sujet.",
  "spokenReply": "2 phrases naturelles à lire à voix haute à l'utilisateur pour lui expliquer ton choix de structure et ce qui peut encore renforcer le message.",
  "tips": ["Conseil concret 1.", "Conseil concret 2.", "Conseil concret 3."],
  "theme": "Sous-titre court (3 à 6 mots)",
  "slides": [
    {
      "kind": "cover | photo | photo-round | typo | metrics | radar | bar | line | donut | split | cycle | timeline | pillars | quote | infographic | closing",
      "title": "Titre percutant en 2 lignes max (6 à 10 mots)",
      "caption": "Conclusion courte en bas de slide (1 à 2 lignes)",
      "intent": "Accroche | Comparaison | Explication | Statistique | Processus | Citation | Métaphore | Démonstration | Appel à l'action",
      "secondaryIntent": "Intention secondaire ou null",
      "keyMessage": "Message essentiel en 1 phrase",
      "subject": "Sujet principal",
      "action": "Verbe d'action",
      "visualQuery": "2 à 3 noms concrets en anglais",
      "scene": "Une phrase en anglais décrivant précisément la scène visuelle",
      "narrativeRole": "accroche | problème | explication | illustration | démonstration | preuve | respiration | synthèse | appel à l'action",
      "why": "1 phrase justifiant le choix graphique au regard du message, du public et de l'objectif",
      "leftCol": "Optionnel",
      "rightCol": "Optionnel",
      "chartData": "Optionnel UNIQUEMENT si l'utilisateur a fourni des chiffres",
      "pillars": ["Optionnel si kind in [pillars,timeline] : 4 points 'Titre | explication'"],
      "columns": [{"name":"Option","tag":"Sous-titre","items":["Point 1","Point 2","Point 3"],"ideal":"Idéal pour : ..."}],
      "quote": "Optionnel si kind in [quote,infographic]",
      "visualMetaphor": "Métaphore visuelle concrète en français",
      "imagePrompt": "Prompt ANGLAIS soigné (horizontal), métaphore concrète, cohérent avec : ${styleDesc}"
    }
  ]
}
Règles strictes :
${pageRules}
- Ne jamais inclure de consignes (Public, Direction artistique, Signature, Sujet, Représente…) ni d'étiquettes génériques dans le texte des slides.
- Français impeccable, concis, très lisible sur mobile et PC.`;

  const userMsg = refineNote
    ? `Sujet initial :\n${idea}\n\nPlan actuel :\n${JSON.stringify(currentSlides.map(s => ({ kind: s.kind, title: s.title, caption: s.caption })))}\n\nAjustement demandé :\n${refineNote}`
    : `Idée de l'utilisateur :\n${idea}`;

  const data = await geminiGenerate({
    systemInstruction: { parts: [{ text: sys }] },
    contents: [{ parts: [{ text: userMsg }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
  }, { timeoutMs: 35000, key, signal });
  const text = geminiText(data);
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Format JSON inattendu renvoyé par Gemini.');
  const parsed = safeJsonParse(match[0], 'Réponse DA Gemini');
  const normalized = normalizeDeckPayload(parsed, { maxSlides: MAX_GENERATED_SLIDES, label: 'Réponse DA Gemini' });
  const ctx = {
    theme: s.subject || parsed.theme || idea.slice(0, 48),
    audience: effAudience,
    objective: effObjective,
    tone: effTone
  };
  const enrichedSlides = generateConceptsForDeck(analyzeDeck(normalized.slides, ctx), ctx);
  const directions = buildThreeDirections(enrichedSlides, ctx, palette);
  return {
    ...normalized,
    parsedParams: s,
    palette,
    directions,
    slides: directions[0]?.slides || enrichedSlides,
    mode: 'gemini'
  };
}

export async function generateImageWithGemini(prompt, signal = null, aspectRatio = '16:9') {
  const key = getGeminiKey();
  if (!key) throw new Error('Ajoutez votre clé gratuite Gemini pour générer des images automatiquement.');

  const safeRatio = /^(1:1|3:2|2:3|3:4|4:3|4:5|5:4|9:16|16:9|21:9)$/.test(String(aspectRatio || '')) ? aspectRatio : '16:9';
  let lastErr = null;
  for (let i = 0; i < IMAGE_MODELS.length; i++) {
    const model = IMAGE_MODELS[i];
    const linked = createLinkedAbort(60000, signal);
    let res;
    try {
      const generationConfig = model === 'gemini-2.5-flash-image'
        ? { responseModalities: ['IMAGE'] }
        : { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio: safeRatio } };
      res = await fetch(`${GEMINI_BASE}${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig
        }),
        signal: linked.signal
      });
    } catch (e) {
      if (linked.isExternalAbort()) {
        const err = new Error('Génération annulée.');
        err.name = 'AbortError';
        throw err;
      }
      if (e?.name === 'AbortError') throw new Error('Délai dépassé (60 s) lors de la génération d’image.');
      throw e;
    } finally {
      linked.cleanup();
    }

    if (!res.ok) {
      const detail = await readErrorDetail(res);
      const err = geminiHttpError(res.status, detail, 'image Gemini');
      // Modèle retiré ou inconnu : modèle suivant (le message garde le vrai code HTTP)
      if (isModelIssue(res.status, detail) && err.kind !== 'auth' && i < IMAGE_MODELS.length - 1) {
        lastErr = new GeminiError('model', res.status, `Modèle image indisponible (${model}, ${res.status}).`, detail);
        continue;
      }
      throw err;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find(p => p.inlineData?.data);
    if (!imgPart) throw new Error('Aucune image renvoyée par Gemini pour cette slide.');
    const mime = imgPart.inlineData.mimeType || 'image/png';
    return `data:${mime};base64,${imgPart.inlineData.data}`;
  }
  throw lastErr || new Error('Aucun modèle image Gemini disponible.');
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Lecture image impossible'));
    r.readAsDataURL(blob);
  });
}

export const IMAGE_PRESETS = [
  { id: 'photo',        label: 'Photo 35mm',    style: 'editorial 35mm photography, natural window light, shallow depth of field, ultra realistic, magazine quality, no text, no watermark' },
  { id: '3d',           label: '3D Studio',     style: 'minimalist 3D studio render, matte tactile materials, soft global illumination, clean architectural surface, Behance featured, no text' },
  { id: 'portrait',     label: 'Humain / Équipe', style: 'authentic candid editorial photo of professionals in a sunlit modern European office, 50mm lens, warm natural lighting, realistic, no text' },
  { id: 'flatlay',      label: 'Bureau / Objets', style: 'clean top-down editorial flatlay on warm natural desk, minimalist executive objects, crisp morning sunlight shadows, no text' },
  { id: 'illustration', label: 'Illustration DA', style: 'refined modern editorial illustration, subtle gouache texture, bold clean geometric composition, magazine cover art, no text' },
  { id: 'abstract',     label: 'Abstrait Luxe', style: 'sculptural minimalist architectural shapes, soft diffused studio lighting, stone and glass textures, luxury brand visual, no text' }
];

const FR_EN_VISUAL = [
  [/\bagents?\s+ia\b|\bia\b|\bintelligence\s+artificielle\b/gi, 'artificial intelligence'],
  [/\bchatbots?\b|\brobots?\b|\bautomatis\w*\b/gi, 'robot'],
  [/\bdirigeants?\b|\bpdg\b|\bdecideurs?\b|\bmanager\w*\b/gi, 'business executive'],
  [/\breunion\b|\bequipe\b|\bcollaborateurs?\b|\bhumain\w*\b/gi, 'team meeting'],
  [/\bbureau\b|\btravail\b|\bposte\b/gi, 'office desk'],
  [/\bstrategie\b|\bcroissance\b|\bperformance\b|\bobjectif\w*\b/gi, 'strategy architecture'],
  [/\bchemin\b|\bparcours\b|\betape\w*\b/gi, 'pathway modern'],
  [/\bclient[es]?\b|\bclientes?\b|\bprospects?\b|\bvente\w*\b/gi, 'business meeting'],
  [/\be-?mails?\b|\bmails?\b|\bmessages?\b|\bcommentaire\w*\b/gi, 'laptop workspace'],
  [/\btemps\b|\bchronometre\b|\bminutes?\b|\brapporte\b|\bgagn\w*\b/gi, 'watch time'],
  [/\btechnologie\b|\bdigital\b|\bnumerique\b|\blogiciel\w*\b/gi, 'technology laptop'],
  [/\bfinance\b|\bbudget\b|\bcout\w*\b|\beuro\w*\b/gi, 'finance office'],
  [/\binnovation\b|\bfutur\b|\bidee\w*\b/gi, 'modern architecture'],
  [/\bformation\b|\bpresentation\b|\bconference\b/gi, 'conference presentation'],
  [/\bprojet\w*\b|\bplan\w*\b|\bstructure\w*\b/gi, 'notebook desk'],
  [/\bjouer\b|\baction\b|\bdemarr\w*\b|\bcommenc\w*\b/gi, 'workspace coffee']
];

const GENERIC_VISUAL_WORDS = new Set(['team', 'meeting', 'office', 'desk', 'modern', 'business', 'workspace', 'executive', 'strategy', 'notebook', 'agents', 'agent']);

const STOP_WORDS = new Set([
  'un','une','des','le','la','les','du','de','au','aux','et','ou','en','dans','sur','sous','pour','par','avec','sans',
  'vous','nous','ils','elles','il','elle','on','qui','que','quoi','dont','est','sont','fait','faire','agit','repond',
  'votre','vos','notre','nos','mon','ma','mes','son','sa','ses','ce','cet','cette','ces','tout','tous','toute','plus',
  'pas','ne','se','sa','comment','fonctionne','fixez','choisit','verifie','adapte','capot','ici','tres','bien','etre',
  'the','and','for','with','from','that','this','your','our','are','was','has','have','can','not','but','you','all'
]);

const FALLBACK_QUERIES = [
  'minimalist office desk',
  'modern architecture light',
  'business team meeting',
  'laptop coffee workspace',
  'modern glass building',
  'minimalist notebook pen',
  'conference room modern',
  'clean technology desk'
];

export function frToEnVisualQuery(raw) {
  let q = String(raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  for (const [re, rep] of FR_EN_VISUAL) q = q.replace(re, rep);
  return q.replace(/\s+/g, ' ').trim();
}

export function extractVisualKeywords(raw) {
  const translated = frToEnVisualQuery(raw)
    .toLowerCase()
    .replace(/[’'`".,;:!?()[\]{}«»—–\-\/\n\r]/g, ' ');
  const words = translated.split(/\s+/).filter(w => w.length >= 3 && !STOP_WORDS.has(w));
  const unique = [...new Set(words)];
  const specific = unique.filter(w => !GENERIC_VISUAL_WORDS.has(w));
  const generic = unique.filter(w => GENERIC_VISUAL_WORDS.has(w));
  return [...specific, ...generic].slice(0, 3).join(' ');
}

export function buildFreeVisualPrompt(rawPrompt, presetId = 'photo', variantIdx = 0) {
  const preset = IMAGE_PRESETS.find(p => p.id === presetId) || IMAGE_PRESETS[0];
  const base = String(rawPrompt || 'modern executive workspace').replace(/\s+/g, ' ').trim().slice(0, 220);
  const angles = [
    'balanced editorial composition',
    'dramatic natural side lighting, close-up detail',
    'wide architectural perspective, clean negative space',
    'warm golden hour atmosphere, refined minimalist framing'
  ];
  return `${base}, ${preset.style}, ${angles[variantIdx % angles.length]}`.slice(0, 380);
}

let lastPollinationsAt = 0;

export function getPollinationsCooldownSec() {
  const diff = Math.ceil((46000 - (Date.now() - lastPollinationsAt)) / 1000);
  return diff > 0 ? diff : 0;
}

/* 100% free AI image generation with NO API key (Pollinations Flux — strictly 1 request / 45s to avoid rate-limit placeholder) */
export async function generateFreeImagePollinations(prompt, seed = Math.floor(Math.random() * 999999), presetId = 'photo', variantIdx = 0, signal = null) {
  if (presetId && typeof presetId === 'object' && 'aborted' in presetId) {
    signal = presetId;
    presetId = 'photo';
    variantIdx = 0;
  }
  const wait = getPollinationsCooldownSec();
  if (wait > 0) throw new Error(`Pollinations gratuit limite à 1 image toutes les 45 s (patientez ${wait} s, ou utilisez la photothèque gratuite / votre clé gratuite Gemini).`);
  const clean = buildFreeVisualPrompt(prompt, presetId, variantIdx);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(clean)}?width=1080&height=720&nologo=true&model=flux&seed=${seed}`;
  const linked = createLinkedAbort(45000, signal);
  try {
    const res = await fetch(url, { mode: 'cors', signal: linked.signal });
    if (res.status === 429) throw new Error('Limite gratuite Pollinations atteinte (1 image / 45 s). Utilisez la photothèque gratuite ou votre clé Gemini.');
    if (!res.ok) throw new Error('Service image gratuit occupé (' + res.status + '). Réessayez dans 45 s.');
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) throw new Error('Réponse image invalide du générateur gratuit. Réessayez ou utilisez la photothèque.');
    const dataUrl = await blobToDataUrl(await res.blob());
    lastPollinationsAt = Date.now();
    return dataUrl;
  } catch (e) {
    if (linked.isExternalAbort()) {
      const err = new Error('Génération annulée.');
      err.name = 'AbortError';
      throw err;
    }
    if (e?.name === 'AbortError') throw new Error('Délai dépassé sur le générateur gratuit.');
    throw e;
  } finally {
    linked.cleanup();
  }
}

/* 100% free commercial-use stock photo search with NO API key (Openverse photographs only, EF-16.1) */
export async function searchOpenversePhotos(query, signal = null) {
  const q = String(query || '').trim().slice(0, 80);
  if (!q) return [];
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=12&license_type=commercial&category=photograph&mature=false`;
  const linked = createLinkedAbort(12000, signal);
  try {
    const res = await fetch(url, { signal: linked.signal });
    if (!res.ok) throw new Error('Photothèque Openverse indisponible (' + res.status + ').');
    const data = await res.json();
    return (data?.results || []).filter(r => r && (r.thumbnail || r.url)).map(r => ({
      source: 'openverse',
      thumb: r.thumbnail || r.url,
      url: r.url || r.thumbnail,
      sourceUrl: r.foreign_landing_url || r.url || '',
      title: String(r.title || ''),
      tags: Array.isArray(r.tags) ? r.tags.map(t => t?.name || String(t || '')).filter(Boolean) : [],
      description: String(r.attribution || r.title || ''),
      width: Number(r.width || 0),
      height: Number(r.height || 0),
      creator: r.creator || 'Openverse',
      license: (r.license || 'CC').toUpperCase()
    }));
  } catch (e) {
    if (linked.isExternalAbort()) { const err = new Error('Recherche annulée.'); err.name = 'AbortError'; throw err; }
    if (e?.name === 'AbortError') throw new Error('Délai dépassé sur Openverse.');
    throw e;
  } finally {
    linked.cleanup();
  }
}

/* 100% free Wikimedia Commons real-photo search (no API key, CORS origin=*, EF-16.1) */
export async function searchWikimediaPhotos(query, signal = null) {
  const q = String(query || '').trim().slice(0, 80);
  if (!q) return [];
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1080&format=json&origin=*`;
  const linked = createLinkedAbort(12000, signal);
  try {
    const res = await fetch(url, { signal: linked.signal });
    if (!res.ok) throw new Error('Wikimedia Commons indisponible (' + res.status + ').');
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    return pages
      .map(p => ({ page: p, info: p.imageinfo?.[0] }))
      .filter(({ info }) => info && /^image\/(jpeg|webp|png)$/i.test(info.mime || '') && (info.width || 0) >= 500 && (info.thumburl || info.url))
      .map(({ page, info }) => {
        const ext = info.extmetadata || {};
        const stripHtml = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const lic = stripHtml(ext.LicenseShortName?.value || 'CC-BY-SA');
        const artist = stripHtml(ext.Artist?.value || 'Wikimedia Commons').slice(0, 60);
        const desc = stripHtml(ext.ImageDescription?.value || page.title || '').slice(0, 220);
        return {
          source: 'wikimedia',
          thumb: info.thumburl || info.url,
          url: info.thumburl || info.url,
          sourceUrl: info.descriptionurl || info.url || '',
          title: String(page.title || '').replace(/^File:/i, ''),
          tags: stripHtml(ext.Categories?.value || '').split('|').filter(Boolean),
          description: desc,
          width: Number(info.width || 0),
          height: Number(info.height || 0),
          creator: artist || 'Wikimedia Commons',
          license: lic || 'CC-BY-SA'
        };
      });
  } catch (e) {
    if (linked.isExternalAbort()) { const err = new Error('Recherche annulée.'); err.name = 'AbortError'; throw err; }
    if (e?.name === 'AbortError') throw new Error('Délai dépassé sur Wikimedia Commons.');
    throw e;
  } finally {
    linked.cleanup();
  }
}


/* Banque d'images Pexels (clé gratuite sur pexels.com/api, stockée dans ce navigateur) */
const PEXELS_KEY = 'studio.pexelsKey';
export function getPexelsKey() { if (pexelsKeyMem !== null) return pexelsKeyMem; try { return (localStorage.getItem(PEXELS_KEY) || '').trim(); } catch { return ''; } }
export function setPexelsKey(v) { const k = String(v || '').trim(); try { if (k) localStorage.setItem(PEXELS_KEY, k); else localStorage.removeItem(PEXELS_KEY); pexelsKeyMem = null; return true; } catch { pexelsKeyMem = k; return false; } }

let pexelsOrientation = 'portrait';
export function setPexelsOrientation(format) { pexelsOrientation = format === '16:9' ? 'landscape' : 'portrait'; }

export async function searchPexelsPhotos(query, signal = null, orientation = pexelsOrientation) {
  const key = getPexelsKey();
  const q = String(query || '').trim().slice(0, 80);
  if (!key || !q) return [];
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=15&orientation=${orientation}`;
  const linked = createLinkedAbort(12000, signal);
  try {
    const res = await fetch(url, { headers: { Authorization: key }, signal: linked.signal });
    if (res.status === 401 || res.status === 403) throw new Error('Clé Pexels refusée : vérifiez-la dans « Clés IA ».');
    if (res.status === 429) throw new Error('Quota Pexels atteint pour ce mois.');
    if (!res.ok) throw new Error('Banque Pexels indisponible (' + res.status + ').');
    const data = await res.json();
    return (data?.photos || []).filter(p => p?.src).map(p => ({
      source: 'pexels',
      thumb: p.src.medium || p.src.large,
      url: p.src.large2x || p.src.large || p.src.original,
      sourceUrl: p.url || '',
      title: String(p.alt || ''),
      tags: String(p.alt || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2),
      description: String(p.alt || ''),
      width: Number(p.width || 0),
      height: Number(p.height || 0),
      creator: p.photographer || 'Pexels',
      license: 'PEXELS'
    }));
  } catch (e) {
    if (linked.isExternalAbort()) { const err = new Error('Recherche annulée.'); err.name = 'AbortError'; throw err; }
    if (e?.name === 'AbortError') throw new Error('Délai dépassé sur Pexels.');
    throw e;
  } finally {
    linked.cleanup();
  }
}

async function queryBothPhotoAPIs(q, signal = null) {
  // Banque principale : Pexels (si clé), meilleure qualité éditoriale ; Openverse et Wikimedia en secours
  if (getPexelsKey()) {
    try {
      const px = await searchPexelsPhotos(q, signal);
      if (px.length) return { items: px, allFailed: false, err: null };
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
    }
  }
  const [ov, wm] = await Promise.allSettled([searchOpenversePhotos(q, signal), searchWikimediaPhotos(q, signal)]);
  const out = [];
  if (ov.status === 'fulfilled') out.push(...ov.value);
  if (wm.status === 'fulfilled') out.push(...wm.value);
  return { items: out, allFailed: ov.status === 'rejected' && wm.status === 'rejected', err: ov.reason || wm.reason };
}

/* EF-15 / EF-16: Photo search strictly from concept visualQuery (no generic FALLBACK_QUERIES) */
export async function searchFreePhotosMulti(rawQuery, _unusedIdx = 0, signal = null) {
  const kw = extractVisualKeywords(rawQuery);
  const candidates = [];
  if (kw) candidates.push(kw);
  const firstWord = kw.split(' ')[0];
  if (firstWord && firstWord !== kw) candidates.push(firstWord);

  let lastErr = null;
  for (const q of candidates) {
    if (signal?.aborted) { const err = new Error('Recherche annulée.'); err.name = 'AbortError'; throw err; }
    const res = await queryBothPhotoAPIs(q, signal);
    if (res.items.length) return res.items.slice(0, 12);
    if (res.allFailed) lastErr = res.err;
  }
  if (lastErr) throw lastErr;
  return [];
}

/* EF-17: Visual verification with Gemini (returns { score: 0-10, reason, correctedPrompt, focal }) */
export async function verifyImageWithGemini(imageDataUrl, slideText, signal = null) {
  const key = getGeminiKey();
  if (!key || !String(imageDataUrl || '').startsWith('data:image/')) return null;
  const m = String(imageDataUrl).match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
  if (!m) return null;
  try {
    const data = await geminiGenerate({
      contents: [{
        parts: [
          { text: `Évalue l'adéquation entre cette image et le texte de slide : "${String(slideText || '').slice(0, 180)}". Vérifie aussi : marque ou logo visible ? enfant visible ? le sens de l'image contredit-il le texte ? Réponds UNIQUEMENT en JSON : {"score":0-10,"hasBrand":false,"hasChild":false,"contradictsText":false,"reason":"...","correctedPrompt":"prompt EN amélioré si rejeté","focal":{"fx":0.5,"fy":0.4}}` },
          { inlineData: { mimeType: m[1], data: m[2] } }
        ]
      }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
    }, { signal, timeoutMs: 25000, key });
    const text = geminiText(data);
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = safeJsonParse(match[0], 'Vérification visuelle Gemini');
    const score = Math.max(0, Math.min(10, Number(parsed.score)));
    if (!Number.isFinite(score)) return null;
    return {
      score,
      hasBrand: !!parsed.hasBrand,
      hasChild: !!parsed.hasChild,
      contradictsText: !!parsed.contradictsText,
      reason: String(parsed.reason || ''),
      correctedPrompt: String(parsed.correctedPrompt || ''),
      focal: parsed.focal && typeof parsed.focal.fx === 'number' && typeof parsed.focal.fy === 'number'
        ? { fx: Math.max(0, Math.min(1, parsed.focal.fx)), fy: Math.max(0, Math.min(1, parsed.focal.fy)) }
        : null
    };
  } catch {
    // Vérification facultative : en cas d'échec (clé, quota, réseau), l'image n'est simplement pas notée
    return null;
  }
}

async function fetchCorsImageDataUrl(url, signal = null) {
  const linked = createLinkedAbort(15000, signal);
  try {
    const res = await fetch(url, { mode: 'cors', signal: linked.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || !blob.size) return null;
    return await blobToDataUrl(blob);
  } catch {
    return null;
  } finally {
    linked.cleanup();
  }
}

function loadCorsImageToDataUrl(url, signal = null) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    if (signal?.aborted) { resolve(null); return; }
    let settled = false;
    const done = val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(val);
    };
    const onAbort = () => done(null);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => done(null), 12000);
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const nw = im.naturalWidth || im.width;
        const nh = im.naturalHeight || im.height;
        if (!nw || !nh) { done(null); return; }
        const scale = Math.min(1, 1400 / Math.max(nw, nh));
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d');
        if (!ctx) { done(null); return; }
        ctx.drawImage(im, 0, 0, w, h);
        const out = cv.toDataURL('image/jpeg', 0.85);
        cv.width = 0; cv.height = 0;
        done(out || null);
      } catch {
        done(null);
      }
    };
    im.onerror = () => done(null);
    im.src = url;
  });
}

function isAllowedCorsHost(url) {
  try {
    return CORS_IMAGE_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export async function urlToSafeDataUrl(url, fallbackThumb = '', signal = null) {
  if (!url) return null;
  if (typeof url === 'string' && url.startsWith('data:image/')) return url;

  // Niveau 1 : hôtes autorisés par CSP connect-src
  if (isAllowedCorsHost(url)) {
    const res = await fetchCorsImageDataUrl(url, signal);
    if (res) return res;
  } else {
    // Niveau 2 : Image CORS + dessin canvas <= 1400px
    const res = await loadCorsImageToDataUrl(url, signal);
    if (res) return res;
  }

  // Niveau 3 : fallback sur la miniature si différente
  if (fallbackThumb && fallbackThumb !== url) {
    if (isAllowedCorsHost(fallbackThumb)) {
      const res = await fetchCorsImageDataUrl(fallbackThumb, signal);
      if (res) return res;
    } else {
      const res = await loadCorsImageToDataUrl(fallbackThumb, signal);
      if (res) return res;
    }
  }

  // Niveau 4 : ne jamais renvoyer l'URL brute (évite taint canvas à l'export)
  return null;
}


/* Nombre de pages choisi par l'utilisateur : il prime sur le découpage du texte.
   Trop d'idées → les idées voisines sont regroupées (rien n'est perdu) ; pas assez → aucune page de remplissage. */
export function explicitPageCount(pageCount) {
  const n = Number(pageCount);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : 0;
}

export function fitPlanToCount(plan, count) {
  const n = explicitPageCount(count);
  if (!n || !Array.isArray(plan) || plan.length <= n || n < 3) return plan;
  const first = plan[0];
  const last = plan[plan.length - 1];
  const middle = plan.slice(1, -1);
  const slots = n - 2;
  const groups = Array.from({ length: slots }, () => []);
  middle.forEach((it, i) => groups[Math.floor(i * slots / middle.length)].push(it));
  const merged = groups.filter(g => g.length).map(g => {
    if (g.length === 1) return g[0];
    // Une slide de données ou une citation garde sa forme : les autres idées passent en piliers
    const lead = g.find(it => (it.chartLines?.length >= 2) || it.quote) || null;
    if (lead) return lead;
    return {
      title: g[0].title,
      caption: '',
      bullets: g.map(it => [it.title, it.caption].filter(Boolean).join(' | ')).slice(0, 6)
    };
  });
  return [first, ...merged, last];
}

function buildSlideFromPlanItem(item, idx, total) {
  const hasUserChart = Array.isArray(item.chartLines) && item.chartLines.length >= 2;
  const pillars = Array.isArray(item.bullets) ? item.bullets.slice(0, 6) : [];
  let initialKind = 'photo';
  if (idx === 0) initialKind = 'cover';
  else if (idx === total - 1 && total > 1) initialKind = 'closing';
  else if (hasUserChart) initialKind = 'bar';
  else if (item.quote) initialKind = 'quote';
  else if (item.leftCol && item.rightCol) initialKind = 'split';
  else if (pillars.length >= 2) initialKind = 'pillars';

  return {
    kind: initialKind,
    title: item.title,
    caption: isDuplicateCaption(item.title, item.caption) ? '' : item.caption,
    leftCol: item.leftCol || '',
    rightCol: item.rightCol || '',
    pillars,
    quote: item.quote || '',
    chartData: hasUserChart ? item.chartLines.join('\n') : '',
    ...(hasUserChart ? { dataSource: 'user' } : {}),
    visualDirective: item.visualDirective || '',
    visualMetaphor: '',
    imagePrompt: '',
    image: ''
  };
}

/* 100% free local deterministic pipeline (brief.js -> analyzeDeck -> generateConceptsForDeck -> resolvePalette -> buildThreeDirections) */
/* Deux durées du brief sur deux pages (« rappel en 4 heures » puis « passer à 15 minutes ») : la seconde
 * devient un cadran qui compare les deux (chiffres du brief uniquement, jamais inventés). */
const DUR_RX = /\d+(?:[.,]\d+)?\s*(?:h(?:eures?)?|min(?:utes?)?|jours?|semaines?)\b/gi;
function pairDurations(slides) {
  const one = s => { const m = `${s.title || ''} ${s.caption || ''}`.match(DUR_RX) || []; return m.length === 1 && parseDuration(m[0]) !== null ? m[0].trim() : null; };
  for (let i = 0; i < slides.length - 1; i++) {
    const a = one(slides[i]);
    if (!a || ['closing', 'dial'].includes(slides[i].kind)) continue;
    for (let j = i + 1; j < Math.min(slides.length - 1, i + 3); j++) {
      const b = one(slides[j]);
      if (!b || parseDuration(b) === parseDuration(a) || !/passer|réduire|descendre|objectif|viser|demain|ramener/i.test(`${slides[j].title} ${slides[j].caption}`)) continue;
      slides[j] = { ...slides[j], kind: 'dial', leftCol: `${a} | Aujourd’hui`, rightCol: `${b} | Objectif` };
      return;
    }
  }
}

/** Titre trop long : coupé à la fin d'un mot, sans « … » ; la suite passe dans la légende (aucun texte perdu). */
function splitLongTitle(t, max) {
  const s = String(t || '').trim();
  if (s.length <= max) return [s, ''];
  // Coupure de préférence à une ponctuation (virgule, deux-points), sinon au dernier mot qui tient
  const cut = s.slice(0, max);
  const punct = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf(' : '), cut.lastIndexOf(' – '), cut.lastIndexOf(' — '));
  const sp = punct > max * 0.45 ? punct : cut.lastIndexOf(' ');
  const at = sp > max * 0.4 ? sp : max;
  const head = s.slice(0, at).replace(/[\s,;:–—-]+$/, '');
  const tail = s.slice(at).replace(/^[\s,;:–—-]+/, '');
  return [head, tail ? tail.charAt(0).toLocaleUpperCase('fr-FR') + tail.slice(1) : ''];
}
function cutAtWord(t, max) { return splitLongTitle(t, max)[0]; }

export function generateLocalStoryboard({ idea, audience = 'Dirigeants', objective = 'expliquer', tone = 'sobre', pageCount, imageStyle }) {
  const parsed = parseBrief(idea);
  const settings = parsed.settings;
  const effAudience = settings.audience || audience || 'Dirigeants';
  const effObjective = settings.objective || objective || 'expliquer';
  const effTone = settings.tone || tone || 'sobre';
  const userPages = explicitPageCount(pageCount);
  if (userPages && parsed.plan.length > userPages) parsed.plan = fitPlanToCount(parsed.plan, userPages);
  const effPages = userPages || (parsed.plan.length ? parsed.plan.length : (settings.pageCount || pageCount));
  const styleDesc = STYLE_PROMPTS[imageStyle] || STYLE_PROMPTS.photoreal;
  const palette = resolvePalette(settings);

  const firstTitle = settings.theme
    || parsed.plan[0]?.title
    || parsed.contentLines[0]
    || 'Votre idée structurée.';
  const theme = String(firstTitle).slice(0, 60);
  const ctx = { theme, audience: effAudience, objective: effObjective, tone: effTone };

  let rawSlides = [];

  if (parsed.plan.length > 0) {
    // Plan explicite « Page 1 — … », « Page 2 — … » : aucune page perdue
    rawSlides = parsed.plan.map((p, i) => buildSlideFromPlanItem(p, i, parsed.plan.length));
  } else if (Number(effPages) === 1) {
    const title = cutAtWord(parsed.contentLines[0] || theme, 80);
    const points = parsed.contentLines.slice(1);
    const cap = points[0] && !isDuplicateCaption(title, points[0]) ? points[0] : '';
    rawSlides = [{
      kind: 'infographic',
      title,
      caption: cap,
      quote: 'La clarté d’exécution fait toujours la différence.',
      columns: [0, 1, 2, 3].map(i => ({
        name: points[i] ? points[i].split(':')[0].slice(0, 26) : `Pilier ${i + 1}`,
        tag: ['Diagnostic', 'Méthode', 'Exécution', 'Résultat'][i],
        items: [points[i] || `Point concret ${i + 1}`, 'Action mesurable', 'Mise en œuvre simple'],
        ideal: 'Idéal pour : ' + effAudience.toLowerCase() + '.'
      })),
      visualMetaphor: 'Infographie comparative 4 colonnes',
      imagePrompt: '',
      image: ''
    }];
  } else {
    const [title, coverRest] = splitLongTitle(parsed.contentLines[0] || theme, 80);
    let points = parsed.contentLines.slice(1);
    // Une question en dernière ligne est l'appel à l'action de l'auteur : elle devient la clôture
    // (au lieu d'un « À vous de jouer. » générique).
    let closingQuestion = '';
    if (points.length >= 2 && /\?\s*$/.test(points[points.length - 1]) && points[points.length - 1].length <= 140) {
      closingQuestion = points[points.length - 1].trim();
      points = points.slice(0, -1);
    }
    const target = effPages === 'auto' || !effPages
      ? Math.max(5, Math.min(8, points.length + 2))
      : Math.max(3, Number(effPages) || 6);

    rawSlides.push({
      kind: 'cover',
      title,
      caption: coverRest,
      leftCol: '',
      rightCol: '',
      visualMetaphor: '',
      imagePrompt: `${styleDesc}. Visual metaphor for: ${title}`,
      image: ''
    });

    // Jamais de page de remplissage : on s'arrête aux idées réellement présentes ;
    // s'il y a plus d'idées que de pages, les idées voisines sont regroupées en piliers.
    const midCount = Math.max(1, Math.min(target - 2, points.length || 1));
    if (points.length > midCount) {
      const grouped = Array.from({ length: midCount }, () => []);
      points.forEach((pt, i) => grouped[Math.floor(i * midCount / points.length)].push(pt));
      points = grouped.map(g => g.length === 1 ? g[0] : g);
    }
    for (let i = 0; i < midCount; i++) {
      if (Array.isArray(points[i])) {
        const parts = points[i].map(t => {
          const c = t.indexOf(':');
          return c > 3 && c < 60 ? [t.slice(0, c).trim(), t.slice(c + 1).trim()] : [t.trim(), ''];
        });
        const rest = parts.slice(1, 7).map(([h, d]) => [h, d].filter(Boolean).join(' | '));
        rawSlides.push({
          kind: rest.length >= 2 ? 'pillars' : 'photo',
          title: splitLongTitle(parts[0][0], 80)[0],
          caption: [splitLongTitle(parts[0][0], 80)[1], rest.length >= 2 ? parts[0][1] : [parts[0][1], ...rest].filter(Boolean).join(' ')].filter(Boolean).join(' '),
          pillars: rest.length >= 2 ? rest : [],
          visualMetaphor: '',
          imagePrompt: '',
          image: ''
        });
        continue;
      }
      const txt = points[i] || title;
      const colonIdx = txt.indexOf(':');
      let sTitle = txt;
      let sCaption = '';
      if (colonIdx > 3 && colonIdx < 60 && txt.length > colonIdx + 4) {
        sTitle = txt.slice(0, colonIdx).trim();
        sCaption = txt.slice(colonIdx + 1).trim();
        // « Exemple : un boulanger… » → la légende est une phrase autonome (majuscule initiale).
        if (/^\p{Ll}/u.test(sCaption)) sCaption = sCaption.charAt(0).toLocaleUpperCase('fr-FR') + sCaption.slice(1);
      }
      if (isDuplicateCaption(sTitle, sCaption)) sCaption = '';
      rawSlides.push({
        kind: 'photo',
        title: sTitle,
        caption: sCaption,
        leftCol: '',
        rightCol: '',
        pillars: [],
        quote: '',
        visualMetaphor: '',
        imagePrompt: `${styleDesc}. Subject: ${txt.slice(0, 140)}`,
        image: ''
      });
    }

    // Plus de pages demandées que d'idées : pages de structure tirées du texte lui-même
    // (sommaire après la couverture, essentiel à retenir avant la clôture), jamais de contenu inventé.
    const headOf = t => { const c = t.indexOf(':'); return (c > 3 && c < 60 ? t.slice(0, c) : t).trim().slice(0, 70); };
    const flatPoints = points.flat().filter(Boolean);
    const want = target - 2;
    let have = rawSlides.length - 1;
    // Sommaire seulement s'il annonce au moins 4 idées (avec 2 ou 3, il répète mot pour mot les pages suivantes — B11)
    if (have < want && flatPoints.length >= 4) {
      rawSlides.splice(1, 0, { kind: 'pillars', title: 'Au programme', caption: '', pillars: flatPoints.slice(0, 6).map(headOf), visualMetaphor: '', imagePrompt: '', image: '' });
      have++;
    }
    if (have < want && flatPoints.length >= 3) {
      rawSlides.push({ kind: 'pillars', title: 'L’essentiel à retenir', caption: '', pillars: flatPoints.slice(0, 6).map(headOf), visualMetaphor: '', imagePrompt: '', image: '' });
      have++;
    }

    rawSlides.push({
      kind: 'closing',
      title: closingQuestion || 'À vous de jouer.',
      caption: 'Répondez en commentaire.',
      visualMetaphor: '',
      imagePrompt: '',
      image: ''
    });
  }

  // Pipeline V3 complet : analyse sémantique & narrative -> 3 concepts créatifs -> famille recommandée réelle
  const analyzed = analyzeDeck(rawSlides, ctx);
  const concepted = generateConceptsForDeck(analyzed, ctx);
  const enrichedSlides = concepted.map((s, idx) => {
    const chosen = s.concepts?.[s.conceptChosen?.index ?? 0];
    const cycleSteps = s.analysis?.cycleSteps || [];
    const enumItems = s.analysis?.enumItems || [];
    const pillars = s.pillars?.length ? s.pillars : enumItems;
    let resolvedKind = s.kind;
    if (s.kind !== 'infographic') {
      const recFamily = s.analysis?.recommendedFamily || chosen?.family || '';
      const mapped = chosen ? familyToKind(s.analysis?.rule === 'R0' || s.analysis?.rule === 'R7b' || cycleSteps.length >= 3 ? recFamily : chosen.family, { ...s, pillars, cycleSteps }) : s.kind;
      // La première page construite comme couverture le reste, même si son titre contient un chiffre
      if (idx === 0 && (s.kind === 'cover' || mapped === 'photo' || mapped === 'photo-round')) resolvedKind = 'cover';
      else if (idx === concepted.length - 1 && concepted.length > 1 && (s.kind === 'closing' || mapped === 'typo')) resolvedKind = 'closing';
      else if (mapped === 'cycle' && !hasCycleSteps({ ...s, cycleSteps })) resolvedKind = pillars.length ? 'timeline' : 'typo';
      else if (mapped === 'pillars' && !pillars.length) resolvedKind = 'typo';
      else if (mapped === 'timeline' && !pillars.length) resolvedKind = 'typo';
      else resolvedKind = mapped;
    }
    let cleanCaption = isDuplicateCaption(s.title, s.caption) ? '' : s.caption;
    // Légende qui ne fait qu'énumérer les piliers affichés : retirée (texte dit deux fois)
    const low = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (resolvedKind === 'pillars' && pillars.length >= 2 && cleanCaption && pillars.every(p => low(cleanCaption).includes(low(String(p).split('|')[0])))) cleanCaption = '';
    return {
      ...s,
      kind: resolvedKind,
      pillars,
      ...(cycleSteps.length >= 3 ? { cycleSteps } : {}),
      caption: cleanCaption,
      imagePrompt: chosen?.imagePrompt || s.imagePrompt || ''
    };
  });

  pairDurations(enrichedSlides);

  // Cause E: 3 directions complètes du deck (Métaphore, Réel, Typographique) partageant la palette du brief
  const directions = buildThreeDirections(enrichedSlides, ctx, palette);

  return {
    mode: 'local',
    theme: theme.slice(0, 48),
    parsedParams: settings,
    palette,
    directions,
    summary: `Plan de ${enrichedSlides.length} page${enrichedSlides.length > 1 ? 's' : ''} prêt (${effAudience}), 3 directions complètes générées.`,
    spokenReply: `J’ai structuré votre brief en ${enrichedSlides.length} pages et préparé 3 directions visuelles pour votre public ${effAudience}.`,
    tips: [
      'Basculez entre les 3 directions (Métaphore, Réel, Typographique) en haut du Studio.',
      /\d/.test(idea || '') ? 'Les chiffres de votre brief sont repris tels quels ; aucun n’est ajouté.' : 'Aucun chiffre n’a été inventé : ajoutez vos propres données si vous voulez un graphique.',
      'Renseignez votre clé gratuite Gemini (en haut à droite) pour générer des visuels sur mesure.'
    ],
    slides: directions[0].slides
  };
}

/* EF-08: Single batched Gemini call to propose 3 original concepts per slide with automatic local fallback */
export async function generateDeckConceptsWithGemini(slides, context = {}) {
  const localDeck = generateConceptsForDeck(slides, context);
  const key = getGeminiKey();
  if (!key || !localDeck.length) return localDeck;
  try {
    const prompt = `Pour chaque slide ci-dessous (public: ${context.audience || 'Dirigeants'}, objectif: ${context.objective || 'expliquer'}), renvoie un JSON {"slides":[[conceptA, conceptB, conceptC], ...]} avec 3 approches distinctes : A=Métaphore visuelle, B=Situation réelle, C=Composition typographique ou pédagogique. Chaque concept contient {approach, scene (EN), visualQuery (2-3 noms EN), imagePrompt (EN), family, hierarchy (array), emotion, why (FR)}.\nSlides:\n${JSON.stringify(localDeck.map(s => ({ title: s.title, caption: s.caption, intent: s.analysis?.intent })))}`;
    const data = await geminiGenerate({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
    }, { timeoutMs: 30000, key });
    const text = geminiText(data);
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return localDeck;
    const parsed = safeJsonParse(match[0], 'Concepts Gemini');
    if (!Array.isArray(parsed.slides)) return localDeck;
    return localDeck.map((slide, idx) => ({
      ...slide,
      concepts: mergeGeminiConcepts(slide.concepts, parsed.slides[idx])
    }));
  } catch {
    return localDeck;
  }
}

/* ---------- V4 : appels texte JSON génériques (post LinkedIn, retouche en langage naturel) ----------
 * Les échecs remontent en GeminiError typée (auth 401/403, quota 429, bad_request 400 avec le vrai code,
 * network, timeout) : l'interface affiche le vrai motif au lieu d'accuser le contenu. Sans clé : null. */
export async function geminiJson(prompt, { timeoutMs = 30000, temperature = 0.6, fetchImpl = null, signal = null } = {}) {
  const key = getGeminiKey();
  if (!key) return null;
  const data = await geminiGenerate({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature } }, { timeoutMs, fetchImpl, signal, key });
  const match = geminiText(data).match(/\{[\s\S]*\}/);
  if (!match) throw new GeminiError('format', 200, 'Réponse Gemini vide ou hors format JSON.');
  try {
    return safeJsonParse(match[0], 'Réponse Gemini');
  } catch {
    throw new GeminiError('format', 200, 'Réponse Gemini illisible (JSON invalide).');
  }
}

export async function generatePostWithGemini(slides, { tone = 'sobre', audience = 'Dirigeants', fetchImpl = null } = {}) {
  const deck = (slides || []).map((s, i) => ({ n: i + 1, title: s.title, caption: s.caption, left: s.leftCol, right: s.rightCol }));
  return geminiJson(`Tu es un copywriter LinkedIn francophone haut de gamme. Écris le texte du post qui accompagne ce carrousel, pour le public « ${audience} », ton « ${tone} ».
Règles : accroche d'une ou deux lignes qui donne envie d'ouvrir le carrousel ; 3 à 6 lignes de corps courtes ; une question finale qui invite au commentaire ; 3 à 5 hashtags. N'utilise AUCUN chiffre qui n'apparaît pas dans le carrousel. Pas d'emoji. Français impeccable.
Renvoie uniquement {"hook": "...", "body": ["..."], "cta": "...", "hashtags": ["#..."]}.
Carrousel : ${JSON.stringify(deck)}`, { fetchImpl });
}

export async function interpretEditWithGemini(instruction, deckSummary, { fetchImpl = null } = {}) {
  return geminiJson(`Traduis la demande de retouche de l'utilisateur en une liste d'actions pour un éditeur de présentations.
Actions possibles (JSON) : {"type":"setTitle","slide":N,"value":"..."} ; {"type":"setCaption","slide":N,"value":"..."} ; {"type":"setKind","slide":N,"kind":"photo|photo-round|typo|metrics|split|cycle|timeline|pillars|quote|bar|line|donut|radar|closing|cover"} ; {"type":"refineImage","slide":N,"instruction":"..."} ; {"type":"addSlide","after":N,"kind":"...","title":"...","caption":"..."} ; {"type":"deleteSlide","slide":N} ; {"type":"moveSlide","from":N,"to":M} ; {"type":"direction","index":1|2|3} ; {"type":"universe","id":"executif|minimaliste|magazine|cinematique|humain"} ; {"type":"tone","value":"sobre|drôle|chaleureux|direct|pédagogique"}.
Les numéros de slide commencent à 1. N'invente aucun chiffre. Renvoie uniquement {"actions":[...]}.
Deck : ${JSON.stringify(deckSummary)}
Demande : ${JSON.stringify(String(instruction || '').slice(0, 500))}`, { temperature: 0.2, fetchImpl });
}

/** « Ajouter sur cette slide » : Gemini réécrit UNE slide en intégrant le texte saisi (contenu ou consigne).
 * La réponse est contrôlée par validateSlideRewrite (champs, longueurs, aucun chiffre absent du texte ou du deck). */
export async function rewriteSlideWithGemini(slide, text, { mode = 'content', deckTitles = [], signal = null, fetchImpl = null } = {}) {
  const s = slide || {};
  const cur = {
    kind: s.kind, title: s.title || '', caption: s.caption || '', quote: s.quote || '', leftCol: s.leftCol || '', rightCol: s.rightCol || '',
    chartData: s.chartData || '', pillars: Array.isArray(s.pillars) ? s.pillars : [], cycleSteps: Array.isArray(s.cycleSteps) ? s.cycleSteps : []
  };
  const what = mode === 'instruction'
    ? `Applique cette consigne à la slide : ${JSON.stringify(String(text || '').slice(0, 800))}.`
    : `Intègre ce texte à la slide, à la place la plus naturelle selon sa forme (pilier « Titre | description », étape, ligne de graphique « Libellé : valeur », chiffre clé « valeur | libellé », citation, conclusion) : ${JSON.stringify(String(text || '').slice(0, 1200))}.`;
  return geminiJson(`Tu es le directeur artistique d'une présentation exécutive en français. ${what}
Règles : garde la forme de la slide (${JSON.stringify(s.kind || 'photo')}) ; titre court (160 caractères au plus) ; conclusion de 220 caractères au plus ; 6 éléments de liste au plus ; n'utilise AUCUN chiffre qui n'apparaît ni dans le texte saisi ni dans la slide ; français impeccable, sans emoji.
Renvoie uniquement les champs modifiés, en JSON : {"title"?: "...", "caption"?: "...", "quote"?: "...", "leftCol"?: "valeur | libellé", "rightCol"?: "...", "chartData"?: "Libellé : valeur\\n…", "pillars"?: ["Titre | description"], "cycleSteps"?: ["..."]}.
Slide actuelle : ${JSON.stringify(cur)}
Autres pages du support : ${JSON.stringify((deckTitles || []).slice(0, 50))}`, { temperature: 0.3, fetchImpl, signal });
}

/** Coach oral (étape 04) : conseils détaillés optionnels, uniquement sur clic explicite. */
export async function generateCoachAdviceWithGemini(report, { audience = 'Dirigeants', objective = 'expliquer', tone = 'sobre', signal = null, fetchImpl = null, slidesContent = null, localReview = null } = {}) {
  const payload = buildCoachPayload(report, { slidesContent: slidesContent || [], audience, objective, tone, localReview });
  return geminiJson(buildCoachPrompt(payload), { temperature: 0.35, fetchImpl, signal, timeoutMs: 60000 });
}

/** Simulation de comité : 3 questions difficiles tirées du contenu réel des slides (sur clic uniquement). */
export async function generateQaQuestionsWithGemini(slides = [], { audience = 'Dirigeants', objective = 'expliquer', signal = null, fetchImpl = null } = {}) {
  const deck = (slides || []).slice(0, 30).map((s, i) => ({ n: i + 1, title: String(s.title || '').slice(0, 140), caption: String(s.caption || '').slice(0, 300) }));
  return geminiJson(`Tu joues un comité de direction exigeant (public « ${audience} », objectif de l'orateur « ${objective} »).
À partir UNIQUEMENT du contenu de cette présentation, pose 3 questions difficiles mais justes qu'un dirigeant poserait juste après : une sur les chiffres ou les preuves, une sur les risques ou le coût, une sur la décision ou la suite.
Règles : questions courtes (25 mots max), en français, sans emoji, sans inventer de chiffre absent des slides.
Renvoie uniquement ce JSON : {"questions":["...","...","..."]}
Présentation : ${JSON.stringify(deck)}`, { temperature: 0.6, fetchImpl, signal });
}

/** Évaluation des réponses de l'orateur aux questions du comité (sur clic uniquement). */
export async function evaluateQaAnswersWithGemini(slides = [], questions = [], answers = [], { audience = 'Dirigeants', signal = null, fetchImpl = null } = {}) {
  const deck = (slides || []).slice(0, 30).map((s, i) => ({ n: i + 1, title: String(s.title || '').slice(0, 140), caption: String(s.caption || '').slice(0, 300) }));
  const qa = questions.map((q, i) => ({ question: String(q).slice(0, 240), answer: String(answers[i] || '').slice(0, 1500) }));
  return geminiJson(`Tu es un coach de prise de parole pour dirigeants. Évalue chaque réponse orale (transcrite) à une question de comité de direction (public « ${audience} »).
Critères : répond-elle directement à la question dès la première phrase, s'appuie-t-elle sur un fait de la présentation, est-elle concise, se termine-t-elle par une conclusion claire ?
Règles : n'invente aucun chiffre absent de la présentation ou de la réponse ; si la réponse est vide, score 0 et dis-le ; français, sans emoji.
Renvoie uniquement ce JSON : {"summary":"1 phrase","items":[{"score":0-10,"feedback":"Ce qui marche et ce qui manque, 2 phrases max.","better":"Une version plus percutante de la réponse, 3 phrases max, fidèle à la présentation."}]}
Présentation : ${JSON.stringify(deck)}
Questions et réponses : ${JSON.stringify(qa)}`, { temperature: 0.4, fetchImpl, signal });
}
