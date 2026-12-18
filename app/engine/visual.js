/* Pure image relevance scoring, candidate ranking, fallback-to-Concept-C & staleness engine (EF-15 à EF-18). */

import { normalizeText, hashSlideText, getBrands } from './semantic.js';

export const RELEVANCE_THRESHOLD = 0.3;

const CHILD_META_RE = /\b(child|children|kid|kids|baby|babies|toddler|toddlers|girl|girls|boy|boys|infant|enfant|enfants|bebe)\b/i;
const CHILD_CONTEXT_RE = /\b(enfant|enfants|fille|garcon|bebe|collegien|collegiens|eleve|eleves|ecole|child|children|kid|kids|baby|toddler)\b/i;
const ART_RELIGIOUS_META_RE = /\b(stained\s*glass|vitrail|vitraux|church|cathedral|basilica|chapel|mosque|synagogue|temple|abbey|monastery|altar|crucifix|fresco|oil\s+on\s+canvas|painting|sculpture|statue|renaissance|baroque|gothic|eglise|cathedrale|chapelle|peinture|oeuvre\s+d\s*art|museum\s+art)\b/i;
const ART_RELIGIOUS_CONTEXT_RE = /\b(vitrail|vitraux|eglise|cathedrale|chapelle|mosquee|synagogue|temple|abbaye|monastere|art|peinture|sculpture|musee|patrimoine|religieu\w*|church|cathedral|stained\s*glass|museum|painting)\b/i;

const EN_STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'near', 'under',
  'photo', 'photograph', 'photography', 'editorial', 'natural', 'light', 'lighting',
  'clean', 'minimalist', 'modern', 'soft', 'warm', 'text', 'image', 'scene', 'style',
  '35mm', '50mm', 'sharp', 'focus', 'high', 'quality', 'studio'
]);

function extractTerms(str) {
  return [...new Set(
    normalizeText(str)
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !EN_STOP.has(w))
  )];
}

export function computeAspectRatioForBox(imageBox) {
  if (!imageBox || !imageBox.w || !imageBox.h) return '16:9';
  const r = imageBox.w / imageBox.h;
  if (r >= 1.55) return '16:9';
  if (r >= 1.18) return '4:3';
  if (r >= 0.9) return '1:1';
  if (r >= 0.72) return '4:5';
  return '3:4';
}

const GENERIC_MODIFIERS = new Set([
  'robot', 'modern', 'minimalist', 'sleek', 'clean', 'autonomous', 'luxury', 'artisan',
  'professional', 'digital', 'smart', 'executive', 'business', 'corporate', 'simple',
  'natural', 'warm', 'bright', 'dark', 'french', 'european', 'human', 'daily', 'real',
  'work', 'working', 'cleaner', 'assistant', 'interface', 'system', 'device', 'tool',
  'machine', 'concept', 'abstract', 'background', 'analog', 'wooden', 'metal', 'steel',
  'glass', 'leather', 'brass', 'open', 'closed', 'small', 'large', 'fast', 'slow',
  'hand', 'hands', 'person', 'people', 'man', 'woman'
]);

export function extractMainNoun(visualQuery) {
  const terms = extractTerms(visualQuery);
  if (!terms.length) return '';
  const specific = terms.find(t => !GENERIC_MODIFIERS.has(t));
  return specific || terms[terms.length - 1];
}

export function hasDisallowedChild(metaText, analysis = {}, concept = {}) {
  if (!CHILD_META_RE.test(metaText)) return false;
  const aud = normalizeText(analysis?.audience || concept?.audience || '');
  if (aud.includes('collegien')) return false;
  const slideContext = normalizeText(`${analysis?.keyMessage || ''} ${analysis?.subject || ''} ${concept?.scene || ''}`);
  if (CHILD_CONTEXT_RE.test(slideContext)) return false;
  return true;
}

export function hasIdentifiableBrand(metaText, analysis = {}) {
  const brands = getBrands();
  const slideTxt = normalizeText(`${analysis?.keyMessage || ''} ${analysis?.subject || ''}`);
  const paddedMeta = ` ${metaText.replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ')} `;
  for (const rawBrand of brands) {
    const b = normalizeText(rawBrand).trim();
    if (!b) continue;
    if (slideTxt.includes(b)) continue;
    if (paddedMeta.includes(` ${b} `)) return true;
  }
  return false;
}

export function hasDisallowedArtOrReligious(metaText, analysis = {}, concept = {}) {
  if (!ART_RELIGIOUS_META_RE.test(metaText)) return false;
  const slideContext = normalizeText(`${analysis?.keyMessage || ''} ${analysis?.subject || ''} ${concept?.scene || ''}`);
  if (ART_RELIGIOUS_CONTEXT_RE.test(slideContext)) return false;
  return true;
}

const FORBIDDEN_ABSTRACT_QUERY_WORDS = new Set([
  'agent', 'agents', 'ia', 'ai', 'intelligence', 'artificielle', 'artificial',
  'mission', 'valeur', 'value', 'apport', 'benefit', 'limite', 'limit', 'limits',
  'decision', 'decisions', 'donnee', 'donnees', 'data', 'tache', 'taches', 'task', 'tasks',
  'confiance', 'trust', 'sujet', 'subject', 'topic', 'objectif', 'goal', 'strategy', 'strategie'
]);

export function hasConcreteQueryTerm(rawQuery) {
  const terms = extractTerms(rawQuery);
  return terms.some(t => !FORBIDDEN_ABSTRACT_QUERY_WORDS.has(t));
}

/**
 * EF-16.2: Estimated metadata relevance score (0..1) based on visualQuery, subject, action & scene,
 * excluding child photos, identifiable brands, stained glass/artworks/religious buildings,
 * and abstract-only queries; requiring the main concrete noun in candidate metadata.
 */
export function scoreCandidate(candidate, concept = {}, analysis = {}, layout = null) {
  if (!candidate || typeof candidate !== 'object') return 0;
  const rawQuery = String(concept?.visualQuery || analysis?.visualQuery || '').trim();
  if (!hasConcreteQueryTerm(rawQuery)) return 0;

  const queryTerms = extractTerms([
    rawQuery,
    analysis?.subject || '',
    analysis?.action || '',
    concept?.scene || ''
  ].join(' '));

  if (!queryTerms.length) return 0;

  const metaText = normalizeText([
    candidate.title || '',
    Array.isArray(candidate.tags) ? candidate.tags.join(' ') : (candidate.tags || ''),
    candidate.description || ''
  ].join(' '));

  // Exclure les photos d'enfants (sauf audience Collégiens ou texte parlant d'enfants)
  if (hasDisallowedChild(metaText, analysis, concept)) {
    return 0;
  }

  // Exclure les photos comportant une marque identifiable
  if (hasIdentifiableBrand(metaText, analysis)) {
    return 0;
  }

  // Exclure vitraux, œuvres d'art et édifices religieux (sauf si le texte en parle)
  if (hasDisallowedArtOrReligious(metaText, analysis, concept)) {
    return 0;
  }

  // Le nom concret principal de la requête (ex: "vacuum" pour "robot vacuum cleaner") doit figurer dans les métadonnées
  const mainNoun = extractMainNoun(rawQuery);
  if (mainNoun && !metaText.includes(mainNoun)) {
    return 0;
  }

  let matched = 0;
  for (const term of queryTerms) {
    if (metaText.includes(term)) matched++;
  }

  let score = matched / Math.min(queryTerms.length, 6);

  // Bonus: width >= 1080px
  if (Number(candidate.width || 0) >= 1080) score += 0.12;

  // Bonus: orientation matches imageBox
  if (layout?.imageBox?.w && layout?.imageBox?.h && candidate.width && candidate.height) {
    const boxLandscape = layout.imageBox.w >= layout.imageBox.h;
    const imgLandscape = candidate.width >= candidate.height;
    if (boxLandscape === imgLandscape) score += 0.1;
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(3))));
}

export function rankImageCandidates(candidates = [], concept = {}, analysis = {}, layout = null) {
  return (Array.isArray(candidates) ? candidates : [])
    .map(c => ({
      ...c,
      score: scoreCandidate(c, concept, analysis, layout),
      verified: false
    }))
    .sort((a, b) => b.score - a.score);
}

/**
 * EF-15 / EF-16 / EF-18: Select best image strictly from concept.visualQuery & concept.scene.
 * Tries top 3 ranked candidates above threshold (excluding usedUrls); below threshold returns fallbackConceptC=true.
 */
export async function selectBestImage(concept = {}, analysis = {}, layout = null, opts = {}) {
  const {
    fetchCandidates,
    downloadSafe,
    verifyWithGemini = null,
    threshold = RELEVANCE_THRESHOLD,
    usedUrls = null
  } = opts;

  const query = String(concept?.visualQuery || analysis?.visualQuery || '').trim();
  if (!query || typeof fetchCandidates !== 'function') {
    return {
      ok: false,
      fallbackConceptC: true,
      message: 'Aucune photo assez fidèle à votre texte : composition sans photo proposée.'
    };
  }

  const rawCandidates = await fetchCandidates(query);
  const filtered = usedUrls instanceof Set
    ? (Array.isArray(rawCandidates) ? rawCandidates : []).filter(c => {
        const u1 = String(c?.url || '').trim();
        const u2 = String(c?.sourceUrl || '').trim();
        return (!u1 || !usedUrls.has(u1)) && (!u2 || !usedUrls.has(u2));
      })
    : rawCandidates;
  const ranked = rankImageCandidates(filtered, concept, analysis, layout);
  const eligible = ranked.filter(c => c.score >= threshold).slice(0, 3);

  for (const cand of eligible) {
    const dataUrl = typeof downloadSafe === 'function'
      ? await downloadSafe(cand.url, cand.thumb || '')
      : cand.url;
    if (!dataUrl) continue;

    let verified = false;
    let focal = layout?.focal || null;
    let finalScore = cand.score;

    if (typeof verifyWithGemini === 'function') {
      try {
        const check = await verifyWithGemini(dataUrl, analysis?.keyMessage || concept?.scene || '');
        if (check && typeof check.score === 'number') {
          verified = true;
          finalScore = Number((check.score / 10).toFixed(2));
          if (check.focal && typeof check.focal.fx === 'number' && typeof check.focal.fy === 'number') {
            focal = check.focal;
          }
          if (check.hasBrand || check.hasChild || check.contradictsText || check.score < 7) continue;
        }
      } catch {
        // EF-17: on 429 or error, keep image with verified: false
        verified = false;
      }
    }

    if (usedUrls instanceof Set) {
      if (cand.url) usedUrls.add(String(cand.url).trim());
      if (cand.sourceUrl) usedUrls.add(String(cand.sourceUrl).trim());
    }

    return {
      ok: true,
      dataUrl,
      focal,
      imageMeta: {
        source: cand.source || 'stock',
        creator: cand.creator || '',
        license: cand.license || 'CC',
        sourceUrl: cand.sourceUrl || cand.url || '',
        score: finalScore,
        verified,
        chosenBy: 'auto'
      }
    };
  }

  return {
    ok: false,
    fallbackConceptC: true,
    message: 'Aucune photo assez fidèle à votre texte : composition sans photo proposée.'
  };
}

/**
 * EF-18.4: Detect when slide text changed after an image was attached.
 */
export function isImageStale(slide) {
  if (!slide || !slide.image || !slide.imageMeta?.textHash) return false;
  return slide.imageMeta.textHash !== hashSlideText(slide);
}
