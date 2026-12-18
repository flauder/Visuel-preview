/* Pure narrative deck analyzer (EF-05) — assigns narrative roles, prevents 3 consecutive identical families, never invents data. */

import { analyzeSlide, buildWhy, hashSlideText } from './semantic.js';

const BASE_ARC = [
  'accroche',
  'problème',
  'explication',
  'illustration',
  'démonstration',
  'preuve',
  'respiration',
  'synthèse',
  'appel à l\'action'
];

// Removal priority for decks shorter than 9 pages (EF-05)
const REMOVE_ORDER = ['respiration', 'illustration', 'démonstration', 'synthèse', 'problème', 'preuve', 'explication'];

const ALTERNATE_FAMILIES = [
  'Image et texte côte à côte',
  'Composition éditoriale',
  'Schéma pédagogique',
  'Typographie monumentale',
  'Photographie immersive'
];

export function computeNarrativeArc(count) {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  if (n === 1) return ['synthèse'];
  if (n === 2) return ['accroche', 'appel à l\'action'];
  if (n === 9) return [...BASE_ARC];

  if (n < 9) {
    let arc = [...BASE_ARC];
    const toRemove = 9 - n;
    for (let i = 0; i < toRemove && i < REMOVE_ORDER.length; i++) {
      const idx = arc.indexOf(REMOVE_ORDER[i]);
      if (idx !== -1) arc.splice(idx, 1);
    }
    return arc.slice(0, n);
  }

  // More than 9 pages: repeat 'explication' and 'démonstration' before 'preuve'
  const extra = n - 9;
  const head = ['accroche', 'problème', 'explication', 'illustration', 'démonstration'];
  const tail = ['preuve', 'respiration', 'synthèse', 'appel à l\'action'];
  const mid = [];
  for (let i = 0; i < extra; i++) {
    mid.push(i % 2 === 0 ? 'explication' : 'démonstration');
  }
  return [...head, ...mid, ...tail];
}

function hasRealUserNumbers(slide, analysis) {
  if (slide?.dataSource === 'user') return true;
  if (slide?.chartData && String(slide.chartData).trim()) return true;
  const nums = analysis?.numbers || [];
  if (nums.length >= 3) return true;
  if (nums.some(n => /[%€a-z]/i.test(String(n)))) return true;
  if (/\d+\s*(?:%|€|min|h\b|jours?|x\b|k€|m€)/i.test(`${slide?.leftCol || ''} ${slide?.rightCol || ''}`)) return true;
  return false;
}

export function analyzeDeck(slides = [], context = {}) {
  const list = Array.isArray(slides) ? slides : [];
  const total = list.length;
  if (!total) return [];

  const arc = computeNarrativeArc(total);
  const chosenFamilies = [];

  return list.map((slide, index) => {
    const textHash = hashSlideText(slide);
    const canReuse = slide?.analysis && slide.analysis.textHash === textHash && !context.force;

    const baseAnalysis = canReuse
      ? { ...slide.analysis }
      : analyzeSlide(slide, {
          ...context,
          index,
          total,
          prev: index > 0 ? list[index - 1] : null,
          next: index < total - 1 ? list[index + 1] : null
        });

    let narrativeRole = arc[index] || 'explication';

    // EF-05: never invent data — a 'preuve' slide with no user numbers becomes 'démonstration'
    if (narrativeRole === 'preuve' && !hasRealUserNumbers(slide, baseAnalysis)) {
      narrativeRole = 'démonstration';
    }

    // EF-05: never 3 consecutive slides of the same family
    let family = baseAnalysis.recommendedFamily;
    if (index >= 2 && chosenFamilies[index - 1] === family && chosenFamilies[index - 2] === family) {
      if (baseAnalysis.secondaryFamily && baseAnalysis.secondaryFamily !== family) {
        family = baseAnalysis.secondaryFamily;
      } else {
        family = ALTERNATE_FAMILIES.find(f => f !== family) || 'Composition éditoriale';
      }
      baseAnalysis.recommendedFamily = family;
    }
    chosenFamilies.push(family);

    const dataSource = slide.dataSource || (hasRealUserNumbers(slide, baseAnalysis) ? 'user' : undefined);
    const why = slide.why && canReuse ? slide.why : buildWhy(baseAnalysis, { ...context, narrativeRole });

    return {
      ...slide,
      analysis: baseAnalysis,
      narrativeRole,
      ...(dataSource ? { dataSource } : {}),
      why
    };
  });
}
