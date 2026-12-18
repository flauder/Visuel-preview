/* Pure image relevance scoring, candidate ranking, fallback-to-Concept-C & staleness engine (EF-15 à EF-18). */

import { normalizeText, hashSlideText } from './semantic.js';

export const RELEVANCE_THRESHOLD = 0.3;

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

/**
 * EF-16.2: Estimated metadata relevance score (0..1) based on visualQuery, subject, action & scene,
 * with resolution (>= 1080px) and orientation match bonuses.
 */
export function scoreCandidate(candidate, concept = {}, analysis = {}, layout = null) {
  if (!candidate || typeof candidate !== 'object') return 0;
  const queryTerms = extractTerms([
    concept?.visualQuery || '',
    analysis?.visualQuery || '',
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
 * Tries top 3 ranked candidates above threshold; below threshold returns fallbackConceptC=true.
 */
export async function selectBestImage(concept = {}, analysis = {}, layout = null, opts = {}) {
  const {
    fetchCandidates,
    downloadSafe,
    verifyWithGemini = null,
    threshold = RELEVANCE_THRESHOLD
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
  const ranked = rankImageCandidates(rawCandidates, concept, analysis, layout);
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
          if (check.score < 7) continue;
        }
      } catch {
        // EF-17: on 429 or error, keep image with verified: false
        verified = false;
      }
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
