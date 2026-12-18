/* Gemini API client (free Google AI Studio tier) + 100% offline local fallback.
 * Key is stored ONLY in localStorage and sent via x-goog-api-key header (never in URL).
 */

import { normalizeDeckPayload, safeJsonParse, MAX_GENERATED_SLIDES } from './engine/normalize.js';
import { analyzeDeck } from './engine/narrative.js';
import { generateConceptsForDeck, mergeGeminiConcepts } from './engine/creative.js';

const KEY_STORAGE = 'studio.geminiKey';
const LEGACY_KEYS = ['studio.da.geminiKey', 'studio.v4.geminiKey', 'studio-executif-gemini-key'];
const TEXT_MODEL = 'gemini-2.5-flash';
export const IMAGE_MODELS = ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1', 'gemini-2.5-flash-image'];
const CORS_IMAGE_HOSTS = new Set(['api.openverse.org', 'upload.wikimedia.org', 'image.pollinations.ai']);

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

export function getGeminiKey() {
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

export function setGeminiKey(val) {
  try {
    const v = String(val || '').trim();
    if (v) {
      localStorage.setItem(KEY_STORAGE, v);
    } else {
      localStorage.removeItem(KEY_STORAGE);
      for (const old of LEGACY_KEYS) localStorage.removeItem(old);
    }
  } catch {}
}

export async function analyzeWithDA({ idea, audience = 'Dirigeants', objective = 'expliquer', tone = 'sobre', format, pageCount, imageStyle, refineNote = '', currentSlides = [] }) {
  const key = getGeminiKey();
  if (!key) return generateLocalStoryboard({ idea, audience, objective, tone, format, pageCount, imageStyle });

  const styleDesc = STYLE_PROMPTS[imageStyle] || STYLE_PROMPTS.photoreal;
  const isAuto = pageCount === 'auto';
  const isOnePage = Number(pageCount) === 1;
  const ratioLabel = format === '16:9' ? 'Présentation 16:9' : 'Carrousel LinkedIn 4:5';
  const formatInstruction = isAuto
    ? `${ratioLabel} au nombre de pages optimal que TU choisis (1 page si une infographie/visuel fort suffit, sinon 5 à 10 pages)`
    : isOnePage ? `VISUEL UNIQUE 1 PAGE (${format})` : `${ratioLabel} de EXACTEMENT ${pageCount} pages`;

  const pageRules = isOnePage
    ? `- Crée EXACTEMENT 1 seule slide autonome et complète (pas de pagination).
- Si le sujet compare plusieurs options, outils, piliers ou étapes, utilise kind="infographic" avec "columns" (4 objets { "name", "tag", "items": ["Point 1", "Point 2", "Point 3"], "ideal": "Idéal pour : ..." }) et "quote".
- Sinon, utilise kind="photo" ou kind="metrics" (uniquement si l'utilisateur a fourni des chiffres).`
    : `- Si tu crées 1 page : kind="infographic", "photo", ou graphique UNIQUEMENT si l'utilisateur a fourni des chiffres.
- Si tu crées plusieurs pages : Slide 1 DOIT avoir kind="cover", dernière slide DOIT avoir kind="closing" avec title="À vous de jouer." (ou question forte), caption="Répondez en commentaire.".
- INTERDICTION ABSOLUE D'INVENTER DES CHIFFRES : n'utilise "metrics", "radar", "bar", "line", "donut" que si l'utilisateur fournit des données chiffrées. Sinon utilise "photo", "photo-round", "typo", "split", "pillars", "cycle", "timeline", "quote".`;

  const sys = `Tu es un Directeur Artistique éditorial d'exception.
Tu conçois : ${formatInstruction}, pour le public "${audience}", objectif "${objective}", ton "${tone}", style visuel "${imageStyle}".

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
- Français impeccable, concis, très lisible sur mobile et PC.`;

  const userMsg = refineNote
    ? `Sujet initial :\n${idea}\n\nPlan actuel :\n${JSON.stringify(currentSlides.map(s => ({ kind: s.kind, title: s.title, caption: s.caption })))}\n\nAjustement demandé :\n${refineNote}`
    : `Idée de l'utilisateur :\n${idea}`;

  async function fetchWithTimeout(url, options, ms = 35000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetch(url, { ...options, signal: ctrl.signal });
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Délai dépassé : Gemini met trop de temps à répondre.');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sys }] },
      contents: [{ parts: [{ text: userMsg }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
    })
  }, 35000);
  if (!res.ok) {
    if (res.status === 429) throw new Error('Quota gratuit Gemini atteint (429). Patientez une minute et réessayez.');
    if (res.status === 401 || res.status === 403) throw new Error('Clé API Gemini invalide ou refusée (' + res.status + ').');
    throw new Error('Erreur Gemini (' + res.status + ').');
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Format JSON inattendu renvoyé par Gemini.');
  const parsed = safeJsonParse(match[0], 'Réponse DA Gemini');
  const normalized = normalizeDeckPayload(parsed, { maxSlides: MAX_GENERATED_SLIDES, label: 'Réponse DA Gemini' });
  const enrichedSlides = generateConceptsForDeck(
    analyzeDeck(normalized.slides, {
      theme: parsed.theme || idea.slice(0, 48),
      audience,
      objective,
      tone
    }),
    { theme: parsed.theme || idea.slice(0, 48), audience, objective, tone }
  );
  return { ...normalized, slides: enrichedSlides, mode: 'gemini' };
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
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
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

    if (res.status === 404 && i < IMAGE_MODELS.length - 1) {
      lastErr = new Error(`Modèle image indisponible (${model}, 404).`);
      continue;
    }
    if (!res.ok) {
      let detail = '';
      try {
        const errJson = await res.json();
        detail = String(errJson?.error?.message || '').toLowerCase();
      } catch {}
      if (res.status === 429 || detail.includes('quota')) {
        throw new Error('Quota Gemini atteint (429 / quota). Patientez une minute ou utilisez la photothèque gratuite.');
      }
      if (detail.includes('billing') || detail.includes('facturation')) {
        throw new Error('Facturation requise sur ce compte Google AI Studio (billing). Utilisez la photothèque gratuite.');
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error('Clé API Gemini invalide ou refusée (' + res.status + '). Vérifiez votre clé.');
      }
      throw new Error('Erreur image Gemini (' + res.status + ').');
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

async function queryBothPhotoAPIs(q, signal = null) {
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
  const linked = createLinkedAbort(25000, signal);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: `Évalue l'adéquation entre cette image et le texte de slide : "${String(slideText || '').slice(0, 180)}". Réponds UNIQUEMENT en JSON : {"score":0-10,"reason":"...","correctedPrompt":"prompt EN amélioré si score<7","focal":{"fx":0.5,"fy":0.4}}` },
            { inlineData: { mimeType: m[1], data: m[2] } }
          ]
        }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
      }),
      signal: linked.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = safeJsonParse(match[0], 'Vérification visuelle Gemini');
    const score = Math.max(0, Math.min(10, Number(parsed.score)));
    if (!Number.isFinite(score)) return null;
    return {
      score,
      reason: String(parsed.reason || ''),
      correctedPrompt: String(parsed.correctedPrompt || ''),
      focal: parsed.focal && typeof parsed.focal.fx === 'number' && typeof parsed.focal.fy === 'number'
        ? { fx: Math.max(0, Math.min(1, parsed.focal.fx)), fy: Math.max(0, Math.min(1, parsed.focal.fy)) }
        : null
    };
  } catch {
    return null;
  } finally {
    linked.cleanup();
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

/* 100% free local deterministic fallback when no Gemini API key is configured */
export function generateLocalStoryboard({ idea, audience = 'Dirigeants', objective = 'expliquer', tone = 'sobre', pageCount, imageStyle }) {
  const raw = String(idea || '').trim();
  const lines = raw.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const title = (lines[0] || 'Votre idée structurée.').slice(0, 72);
  const points = lines.slice(1);
  const styleDesc = STYLE_PROMPTS[imageStyle] || STYLE_PROMPTS.photoreal;
  const ctx = { theme: title.slice(0, 48), audience, objective, tone };

  if (Number(pageCount) === 1) {
    const rawSlides = [{
      kind: 'infographic',
      title,
      caption: points[0] || 'Comparez chaque levier sur vos usages réels avant de décider.',
      quote: 'La clarté d’exécution fait toujours la différence.',
      columns: [0, 1, 2, 3].map(i => ({
        name: points[i] ? points[i].split(':')[0].slice(0, 26) : `Pilier ${i + 1}`,
        tag: ['Diagnostic', 'Méthode', 'Exécution', 'Résultat'][i],
        items: [points[i] || `Point concret ${i + 1}`, 'Action mesurable', 'Mise en œuvre simple'],
        ideal: 'Idéal pour : ' + audience.toLowerCase() + '.'
      })),
      visualMetaphor: 'Infographie comparative 4 colonnes',
      imagePrompt: ''
    }];
    return {
      mode: 'local',
      theme: title.slice(0, 42),
      summary: 'Mode local actif (sans clé Gemini) : une infographie 1 page prête à personnaliser.',
      spokenReply: 'J’ai préparé une infographie complète sur une seule page en mode local.',
      tips: [
        'Précisez un exemple terrain adapté à votre public (' + audience + ').',
        'Ajoutez vos propres chiffres réels si vous souhaitez intégrer un graphique.',
        'Renseignez votre clé gratuite Gemini (en haut à droite) pour enrichir la rédaction.'
      ],
      slides: analyzeDeck(rawSlides, ctx)
    };
  }

  const target = pageCount === 'auto' ? Math.max(5, Math.min(8, points.length + 3)) : Math.max(3, Number(pageCount) || 6);
  const rawSlides = [{
    kind: 'cover', title, caption: 'Synthèse structurée pour ' + audience,
    leftCol: '', rightCol: '',
    visualMetaphor: 'Scène d’ouverture illustrant le sujet',
    imagePrompt: `${styleDesc}. Visual metaphor for: ${title}`, image: ''
  }];
  const midCount = target - 2;
  // Rule 10: NEVER invent chart/metrics slides when user gave no numbers
  const kindsNoData = ['photo', 'photo-round', 'pillars', 'split', 'timeline', 'cycle', 'quote'];
  for (let i = 0; i < midCount; i++) {
    const txt = points[i] || `Point clé n°${i + 1} : ${title}`;
    const k = kindsNoData[i % kindsNoData.length];
    rawSlides.push({
      kind: k,
      title: txt.split(':')[0].slice(0, 62),
      caption: txt,
      leftCol: k === 'split' ? 'Situation actuelle' : '',
      rightCol: k === 'split' ? 'Approche proposée' : '',
      pillars: (k === 'pillars' || k === 'timeline')
        ? [0, 1, 2, 3].map(j => `${j + 1}. ${points[j] ? points[j].slice(0, 36) : 'Étape ' + (j + 1)}`)
        : [],
      quote: k === 'quote' ? txt : '',
      visualMetaphor: k === 'cycle' ? 'Schéma cycle en 4 étapes' : `Illustration concrète : ${txt.slice(0, 70)}`,
      imagePrompt: (k === 'cycle' || k === 'pillars' || k === 'timeline' || k === 'quote') ? '' : `${styleDesc}. Subject: ${txt.slice(0, 140)}`,
      image: ''
    });
  }
  rawSlides.push({
    kind: 'closing', title: 'À vous de jouer.', caption: 'Répondez en commentaire.',
    visualMetaphor: 'Scène finale engageante invitant à l’action',
    imagePrompt: `${styleDesc}. Minimalist warm architectural composition, clean studio photo`, image: ''
  });

  const enrichedSlides = generateConceptsForDeck(analyzeDeck(rawSlides, ctx), ctx);

  return {
    mode: 'local',
    theme: title.slice(0, 42),
    summary: `Plan local de ${enrichedSlides.length} pages prêt (sans clé API), adapté au public ${audience}.`,
    spokenReply: `J’ai structuré votre idée en ${enrichedSlides.length} pages pour votre public ${audience}.`,
    tips: [
      'Aucun chiffre n’a été inventé : ajoutez vos propres données si vous voulez un graphique.',
      'Adaptez chaque titre en 2 lignes maximum pour une lecture instantanée sur téléphone.',
      'Utilisez le mode Coach vocal (onglet 4) pour répéter votre présentation à voix haute.'
    ],
    slides: enrichedSlides
  };
}

/* EF-08: Single batched Gemini call to propose 3 original concepts per slide with automatic local fallback */
export async function generateDeckConceptsWithGemini(slides, context = {}) {
  const localDeck = generateConceptsForDeck(slides, context);
  const key = getGeminiKey();
  if (!key || !localDeck.length) return localDeck;
  try {
    const prompt = `Pour chaque slide ci-dessous (public: ${context.audience || 'Dirigeants'}, objectif: ${context.objective || 'expliquer'}), renvoie un JSON {"slides":[[conceptA, conceptB, conceptC], ...]} avec 3 approches distinctes : A=Métaphore visuelle, B=Situation réelle, C=Composition typographique ou pédagogique. Chaque concept contient {approach, scene (EN), visualQuery (2-3 noms EN), imagePrompt (EN), family, hierarchy (array), emotion, why (FR)}.\nSlides:\n${JSON.stringify(localDeck.map(s => ({ title: s.title, caption: s.caption, intent: s.analysis?.intent })))}`;
    const linked = createLinkedAbort(30000);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
        }),
        signal: linked.signal
      });
      if (!res.ok) return localDeck;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) return localDeck;
      const parsed = safeJsonParse(match[0], 'Concepts Gemini');
      if (!Array.isArray(parsed.slides)) return localDeck;
      return localDeck.map((slide, idx) => ({
        ...slide,
        concepts: mergeGeminiConcepts(slide.concepts, parsed.slides[idx])
      }));
    } finally {
      linked.cleanup();
    }
  } catch {
    return localDeck;
  }
}
