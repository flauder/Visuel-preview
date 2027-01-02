/* Pure 3-concept creative director engine (EF-06, EF-07, EF-08) — testable in Node without browser. */

import { analyzeSlide, getAudienceProfile, normalizeText, hashSlideText } from './semantic.js';

let METAPHORS_LIST = null;

const FALLBACK_METAPHORS = [
  { id: 'autonomie', notion: 'autonomie', keywords: ['autonomie', 'robot', 'agent'], scene: 'Sleek matte black robot vacuum navigating around a woven beige rug on a sunlit oak floor, no text', visualQuery: 'robot vacuum rug', audiences: ['Dirigeants', 'Grand public'] },
  { id: 'controle', notion: 'contrôle', keywords: ['controle', 'piloter', 'volant'], scene: 'Calm hands holding a leather steering wheel on a clear sunlit road, no text', visualQuery: 'hand steering wheel', audiences: ['Dirigeants', 'Clients'] },
  { id: 'gain_de_temps', notion: 'gain de temps', keywords: ['temps', 'minutes', 'chronometre'], scene: 'Two minimalist analog stopwatches side by side on a warm stone surface, no text', visualQuery: 'analog stopwatch desk', audiences: ['Dirigeants', 'Professionnels'] },
  { id: 'choix_du_chemin', notion: 'choix du chemin', keywords: ['chemin', 'objectif', 'gps'], scene: 'Clean car navigation screen displaying multiple clear route paths, no text', visualQuery: 'gps navigation route', audiences: ['Dirigeants', 'Clients'] }
];

function loadMetaphorsSyncIfNode() {
  if (METAPHORS_LIST) return METAPHORS_LIST;
  if (typeof process !== 'undefined' && process.versions?.node) {
    try {
      const fs = process.getBuiltinModule ? process.getBuiltinModule('node:fs') : null;
      if (fs) {
        const raw = fs.readFileSync(new URL('./metaphors.json', import.meta.url), 'utf8');
        METAPHORS_LIST = JSON.parse(raw);
        return METAPHORS_LIST;
      }
    } catch {}
  }
  METAPHORS_LIST = FALLBACK_METAPHORS;
  return METAPHORS_LIST;
}

export async function preloadMetaphors() {
  if (METAPHORS_LIST && METAPHORS_LIST.length >= 40) return METAPHORS_LIST;
  if (typeof process !== 'undefined' && process.versions?.node) return loadMetaphorsSyncIfNode();
  if (typeof fetch === 'function') {
    try {
      const res = await fetch('./app/engine/metaphors.json');
      if (res.ok) {
        METAPHORS_LIST = await res.json();
        return METAPHORS_LIST;
      }
    } catch {}
  }
  return loadMetaphorsSyncIfNode();
}

export function getMetaphors() {
  return METAPHORS_LIST || loadMetaphorsSyncIfNode();
}

function findBestMetaphor(slide, analysis, context = {}) {
  const list = getMetaphors();
  const hay = normalizeText(`${slide?.title || ''} ${slide?.caption || ''} ${slide?.visualMetaphor || ''} ${context?.theme || ''} ${analysis?.subject || ''} ${analysis?.action || ''}`);
  const aud = getAudienceProfile(context.audience).label;

  let best = list[0];
  let bestScore = -1;
  for (const m of list) {
    let score = 0;
    for (const kw of m.keywords || []) {
      if (hay.includes(normalizeText(kw))) score += 3;
    }
    if (Array.isArray(m.audiences) && m.audiences.includes(aud)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function buildRealSituationScene(slide, analysis, audProfile) {
  const q = analysis.visualQuery || 'minimalist office desk';
  const scenesByAud = {
    'Dirigeants': `Calm executive reviewing ${q} at a minimalist oak boardroom table, warm architectural daylight, 35mm editorial photo, no text`,
    'Professionnels': `Professional focused on ${q} in a sunlit contemporary workspace, candid 50mm documentary photography, no text`,
    'Artisans': `Artisan working hands-on with ${q} in a bright authentic workshop, warm natural window light, 35mm photo, no text`,
    'Clients': `Customer experiencing ${q} effortlessly in a bright everyday setting, warm natural editorial photo, no text`,
    'Équipes internes': `Small team collaborating around ${q} in a sunlit modern room, authentic candid editorial photo, no text`,
    'Étudiants': `Student working with ${q} and an open notebook in a bright library, natural light, 50mm photo, no text`,
    'Collégiens': `Clear friendly everyday object illustrating ${q} on a bright sunlit desk, clean educational illustration style, no text`,
    'Grand public': `Everyday real-life scene illustrating ${q} in warm natural morning light, crisp editorial photography, no text`
  };
  return scenesByAud[audProfile.label] || scenesByAud['Dirigeants'];
}

function pickPedagogicalFamily(slide, analysis) {
  if (slide?.kind === 'infographic') return 'Schéma pédagogique';
  if (analysis.intent === 'Citation') return 'Citation';
  if (analysis.intent === 'Processus' || slide?.kind === 'cycle' || slide?.kind === 'timeline') return 'Processus';
  if (analysis.intent === 'Explication' || slide?.kind === 'pillars') return 'Schéma pédagogique';
  if (analysis.intent === 'Appel à l\'action' || slide?.kind === 'closing') return 'Typographie monumentale';
  if (analysis.intent === 'Comparaison') return 'Typographie monumentale';
  return 'Composition éditoriale';
}

function pickRecommendedConceptIndex(slide, analysis, context = {}) {
  const intent = analysis?.intent || '';
  const role = slide?.narrativeRole || context.narrativeRole || '';
  const aud = getAudienceProfile(context.audience).label;

  // Concept C (Typographique / pédagogique) when structure, quote, CTA, or schematic explanation dominates
  if (['Citation', 'Appel à l\'action', 'Processus'].includes(intent)) return 2;
  if (['pillars', 'cycle', 'timeline', 'quote', 'infographic', 'closing', 'typo'].includes(slide?.kind)) return 2;
  if (intent === 'Explication' && ['Étudiants', 'Professionnels', 'Équipes internes'].includes(aud)) return 2;

  // Concept B (Situation réelle / démonstration / chiffre réel) for data, demonstration, artisans, teams
  if (intent === 'Statistique' || ['radar', 'bar', 'line', 'donut', 'metrics'].includes(slide?.kind)) return 1;
  if (role === 'démonstration' || intent === 'Démonstration' || ['Artisans', 'Équipes internes'].includes(aud)) return 1;

  // Concept A (Métaphore visuelle) for hooks, metaphors, comparisons, high-impact storytelling
  return 0;
}

export function generateConcepts(slide = {}, analysis = null, context = {}) {
  const a = analysis || slide.analysis || analyzeSlide(slide, context);
  const audProfile = getAudienceProfile(context.audience);
  const obj = context.objective || 'expliquer';
  const metaphor = findBestMetaphor(slide, a, context);

  const familyA = a.intent === 'Comparaison' ? 'Comparaison' : 'Photographie immersive';
  const hasUserChartData = slide.dataSource === 'user' && !!(slide.chartData && String(slide.chartData).trim());
  const hasRealData = !!(hasUserChartData || slide.dataSource === 'user' || a.intent === 'Statistique');
  const familyB = hasUserChartData
    ? 'Graphique'
    : (hasRealData ? 'Chiffre clé' : 'Image et texte côte à côte');
  const familyC = pickPedagogicalFamily(slide, a);

  const conceptA = {
    id: 'A',
    approach: 'Métaphore visuelle',
    title: `Métaphore · ${metaphor.notion}`,
    scene: metaphor.scene,
    visualQuery: metaphor.visualQuery,
    imagePrompt: `${metaphor.scene}, refined editorial art direction, natural shadows, high contrast clarity`,
    family: familyA,
    hierarchy: ['Image métaphorique', 'Titre court', 'Conclusion'],
    emotion: 'Impact mémorable et clarté immédiate',
    why: `Approche A (métaphore « ${metaphor.notion} ») en ${familyA} pour rendre « ${a.keyMessage.slice(0, 48)} » immédiatement mémorable auprès du public ${audProfile.label}.`
  };

  const sitScene = buildRealSituationScene(slide, a, audProfile);
  const sitQuery = a.visualQuery || metaphor.visualQuery || 'modern office desk';
  const conceptB = {
    id: 'B',
    approach: 'Situation réelle',
    title: hasRealData ? 'Preuve & données réelles' : 'Mise en situation concrète',
    scene: sitScene,
    visualQuery: sitQuery,
    imagePrompt: `${sitScene}, authentic documentary framing, subtle warm tones`,
    family: familyB,
    hierarchy: hasRealData ? ['Chiffre / Graphique', 'Titre', 'Contexte'] : ['Titre', 'Situation réelle', 'Conclusion'],
    emotion: 'Crédibilité terrain et proximité',
    why: `Approche B (${hasRealData ? 'preuve chiffrée' : 'situation réelle'}) en ${familyB} pour ancrer le propos dans le quotidien du public ${audProfile.label} (objectif : ${obj}).`
  };

  const conceptC = {
    id: 'C',
    approach: 'Composition typographique ou pédagogique',
    title: familyC === 'Typographie monumentale' ? 'Opposition typographique pure' : `Structure · ${familyC}`,
    scene: `Pure typographic and editorial layout (${familyC}) highlighting "${a.keyMessage.slice(0, 60)}" with generous negative space and crisp 1px hairline structure, no photography.`,
    visualQuery: '',
    imagePrompt: '',
    family: familyC,
    hierarchy: ['Étiquette contexte', 'Titre monumental / Schéma', 'Synthèse'],
    emotion: 'Autorité éditoriale et lisibilité absolue',
    why: `Approche C (${familyC}, sans photo) pour maximiser la lisibilité et l’autorité du message sur mobile comme en projection.`
  };

  const concepts = [conceptA, conceptB, conceptC];
  const recommendedIndex = pickRecommendedConceptIndex(slide, a, context);

  return {
    concepts,
    recommendedIndex,
    textHash: hashSlideText(slide)
  };
}

export function mergeGeminiConcepts(localConcepts, geminiConcepts) {
  if (!Array.isArray(geminiConcepts) || !geminiConcepts.length) return localConcepts;
  return localConcepts.map((fallback, idx) => {
    const g = geminiConcepts[idx];
    if (!g || typeof g !== 'object') return fallback;
    const hasCore = typeof g.scene === 'string' && g.scene.trim().length >= 8 && typeof g.family === 'string' && g.family.trim().length >= 3;
    if (!hasCore) return fallback;
    return {
      id: fallback.id,
      approach: typeof g.approach === 'string' && g.approach.trim() ? g.approach.trim() : fallback.approach,
      title: typeof g.title === 'string' && g.title.trim() ? g.title.trim() : fallback.title,
      scene: g.scene.trim(),
      visualQuery: typeof g.visualQuery === 'string' ? g.visualQuery.trim() : fallback.visualQuery,
      imagePrompt: typeof g.imagePrompt === 'string' && g.imagePrompt.trim() ? g.imagePrompt.trim() : fallback.imagePrompt,
      family: g.family.trim(),
      hierarchy: Array.isArray(g.hierarchy) && g.hierarchy.length ? g.hierarchy.map(String) : fallback.hierarchy,
      emotion: typeof g.emotion === 'string' && g.emotion.trim() ? g.emotion.trim() : fallback.emotion,
      why: typeof g.why === 'string' && g.why.trim() ? g.why.trim() : fallback.why
    };
  });
}

export function generateConceptsForDeck(slides = [], context = {}) {
  return (Array.isArray(slides) ? slides : []).map((slide, index) => {
    const textHash = hashSlideText(slide);
    const canReuse = Array.isArray(slide.concepts) && slide.concepts.length === 3 && slide.analysis?.textHash === textHash && !context.force;
    if (canReuse) return slide;

    const { concepts, recommendedIndex } = generateConcepts(slide, slide.analysis, {
      ...context,
      index,
      total: slides.length,
      narrativeRole: slide.narrativeRole
    });

    const preserveUser = slide.conceptChosen && slide.conceptChosen.chosenBy === 'user';
    const conceptChosen = preserveUser
      ? slide.conceptChosen
      : { index: recommendedIndex, chosenBy: 'auto' };

    const activeConcept = concepts[conceptChosen.index] || concepts[0];
    return {
      ...slide,
      concepts,
      conceptChosen,
      why: slide.why || activeConcept.why
    };
  });
}

export const DECK_DIRECTIONS = [
  {
    id: 'metaphor',
    index: 0,
    label: 'Direction 1 — Métaphore',
    shortLabel: 'Métaphore',
    desc: 'Photos pleine page, scènes symboliques, serif éditoriale',
    fontStyle: 'serif-exec',
    visualStyle: 'editorial',
    titleAlign: 'left',
    conceptIndex: 0
  },
  {
    id: 'real',
    index: 1,
    label: 'Direction 2 — Réel',
    shortLabel: 'Réel',
    desc: 'Situations terrain, côte à côte alterné gauche/droite, sérif éditoriale',
    // V8 : sérif éditoriale (Playfair) au lieu d'Inter 800 : la direction se distingue par la mise en page, pas par un rendu « SaaS »
    fontStyle: 'editorial',
    visualStyle: 'editorial',
    titleAlign: 'left',
    conceptIndex: 1
  },
  {
    id: 'typo',
    index: 2,
    label: 'Direction 3 — Typographique',
    shortLabel: 'Typographique',
    desc: 'Titres monumentaux, schémas pleine largeur, sans photo',
    fontStyle: 'serif-exec',
    visualStyle: 'editorial',
    titleAlign: 'center',
    conceptIndex: 2
  }
];

function isMandatoryStructuralKind(kind) {
  // V8 : les chiffres mis en image (cadran, points, carrés) et les chiffres clés gardent leur forme dans les 3 directions
  return ['cycle', 'pillars', 'timeline', 'radar', 'bar', 'line', 'donut', 'quote', 'closing', 'infographic', 'dial', 'dots', 'units', 'metrics'].includes(kind);
}

/**
 * Cause E (19-22): Construit trois decks complets et visuellement distincts (Métaphore, Réel, Typographique)
 * partageant la même palette du brief mais différant par la composition, la typographie, le rythme et les requêtes d'images.
 */
export function buildThreeDirections(baseSlides = [], context = {}, palette = null) {
  const enriched = generateConceptsForDeck(baseSlides, context);
  const lastIdx = enriched.length - 1;

  return DECK_DIRECTIONS.map(dir => {
    let prevKinds = [];
    const slides = enriched.map((s, idx) => {
      const clone = {
        ...s,
        pillars: Array.isArray(s.pillars) ? [...s.pillars] : [],
        cycleSteps: Array.isArray(s.cycleSteps) ? [...s.cycleSteps] : (Array.isArray(s.analysis?.cycleSteps) ? [...s.analysis.cycleSteps] : undefined),
        concepts: Array.isArray(s.concepts) ? s.concepts.map(c => ({ ...c })) : [],
        image: '',
        imageMeta: undefined
      };

      const mandatory = isMandatoryStructuralKind(clone.kind);
      let nextKind = clone.kind;
      let conceptIdx = dir.conceptIndex;
      let sideFlip = false;

      if (dir.id === 'metaphor') {
        if (!mandatory) {
          if (idx === 0) nextKind = 'cover';
          else if (idx === lastIdx && enriched.length > 1) nextKind = 'closing';
          else if (prevKinds.length >= 2 && prevKinds[prevKinds.length - 1] === 'photo' && prevKinds[prevKinds.length - 2] === 'photo') {
            // Rythme : alternance photo pleine page / respiration typographique (jamais 3 identiques consécutives)
            nextKind = 'typo';
            conceptIdx = 2;
          } else {
            nextKind = 'photo';
            conceptIdx = 0;
          }
        }
      } else if (dir.id === 'real') {
        if (!mandatory) {
          if (idx === lastIdx && enriched.length > 1) nextKind = 'closing';
          else {
            nextKind = 'photo-round';
            sideFlip = idx % 2 === 1;
            conceptIdx = 1;
          }
        } else if (clone.kind === 'pillars' && idx % 2 === 1) {
          sideFlip = true;
        }
      } else {
        // Direction 3 — Typographique : aucune photo, titres monumentaux et schémas pleine largeur
        if (!mandatory) {
          nextKind = idx === lastIdx && enriched.length > 1 ? 'closing' : 'typo';
        }
        conceptIdx = 2;
      }

      prevKinds.push(nextKind);
      const chosenConcept = clone.concepts[conceptIdx] || clone.concepts[0];
      return {
        ...clone,
        kind: nextKind,
        sideFlip,
        directionId: dir.id,
        conceptChosen: { index: conceptIdx, chosenBy: 'auto' },
        imagePrompt: dir.id === 'typo' ? '' : (chosenConcept?.imagePrompt || clone.imagePrompt || ''),
        why: chosenConcept?.why || clone.why || ''
      };
    });

    return {
      ...dir,
      palette: palette || null,
      slides
    };
  });
}

