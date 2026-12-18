/* Pure semantic analysis engine (EF-01, EF-03, EF-04) — testable in Node without browser. */

let LEXICON_MAP = null;

function loadLexiconSyncIfNode() {
  if (LEXICON_MAP) return LEXICON_MAP;
  if (typeof process !== 'undefined' && process.versions?.node) {
    try {
      const fs = process.getBuiltinModule ? process.getBuiltinModule('node:fs') : null;
      if (fs) {
        const raw = fs.readFileSync(new URL('./lexicon.json', import.meta.url), 'utf8');
        LEXICON_MAP = JSON.parse(raw);
        return LEXICON_MAP;
      }
    } catch {}
  }
  LEXICON_MAP = FALLBACK_LEXICON;
  return LEXICON_MAP;
}

export async function preloadLexicon() {
  if (LEXICON_MAP && Object.keys(LEXICON_MAP).length > 100) return LEXICON_MAP;
  if (typeof process !== 'undefined' && process.versions?.node) return loadLexiconSyncIfNode();
  if (typeof fetch === 'function') {
    try {
      const res = await fetch('./app/engine/lexicon.json');
      if (res.ok) {
        LEXICON_MAP = await res.json();
        return LEXICON_MAP;
      }
    } catch {}
  }
  return loadLexiconSyncIfNode();
}

export function getLexicon() {
  return LEXICON_MAP || loadLexiconSyncIfNode();
}

const FALLBACK_LEXICON = {
  agent: 'autonomous robot assistant', chatbot: 'chat interface screen', robot: 'sleek autonomous robot',
  chemin: 'winding pathway', bureau: 'minimalist office desk', chronometre: 'analog stopwatch',
  voiture: 'luxury sedan car', vehicule: 'premium luxury car', boulangerie: 'artisan bakery',
  pain: 'artisan sourdough bread', four: 'artisan bakery oven', equipe: 'team working together',
  ordinateur: 'modern laptop computer', volant: 'luxury car steering wheel', boussole: 'brass compass',
  tableau: 'whiteboard strategy', atelier: 'craftsman workshop', ecole: 'school classroom',
  livre: 'open hardcover book', cafe: 'espresso coffee cup', telephone: 'modern smartphone'
};

export const AUDIENCES = [
  { id: 'Dirigeants', label: 'Dirigeants', vocab: 'Rentabilité, risque, décision', metaphors: 'Pilotage, tableau de bord', density: 'faible', visuals: 'Sobres, chiffres, peu de personnes' },
  { id: 'Professionnels', label: 'Professionnels', vocab: 'Efficacité, méthode', metaphors: 'Outils de travail', density: 'moyenne', visuals: 'Situations de bureau réelles' },
  { id: 'Artisans', label: 'Artisans', vocab: 'Métier, temps, argent', metaphors: 'Atelier, chantier, outil', density: 'faible', visuals: 'Situations métier' },
  { id: 'Clients', label: 'Clients', vocab: 'Bénéfice, simplicité', metaphors: 'Vie quotidienne', density: 'faible', visuals: 'Situations d’usage' },
  { id: 'Équipes internes', label: 'Équipes internes', vocab: 'Rôle, action, étapes', metaphors: 'Travail d’équipe', density: 'moyenne', visuals: 'Personnes, processus' },
  { id: 'Étudiants', label: 'Étudiants', vocab: 'Comprendre, appliquer', metaphors: 'Études, projets', density: 'moyenne', visuals: 'Schémas, exemples' },
  { id: 'Collégiens', label: 'Collégiens', vocab: 'Mots simples, aucun jargon', metaphors: 'Jeux, école, objets familiers', density: 'très faible', visuals: 'Illustrations claires, métaphores fortes' },
  { id: 'Grand public', label: 'Grand public', vocab: 'Concret, sans jargon', metaphors: 'Objets du quotidien', density: 'faible', visuals: 'Métaphores visuelles fortes' },
  { id: 'Personnalisée', label: 'Personnalisée', vocab: 'Saisie libre', metaphors: 'Adaptées au public saisi', density: 'moyenne', visuals: 'Adaptés au sujet' }
];

export const OBJECTIVES = [
  { id: 'expliquer', label: 'Expliquer' },
  { id: 'convaincre', label: 'Convaincre' },
  { id: 'vendre', label: 'Vendre' },
  { id: 'inspirer', label: 'Inspirer' }
];

export const TONES = [
  { id: 'sobre', label: 'Sobre' },
  { id: 'direct', label: 'Direct' },
  { id: 'chaleureux', label: 'Chaleureux' },
  { id: 'pédagogique', label: 'Pédagogique' }
];

const ABSTRACT_NOTIONS = new Set([
  'objectif', 'objectifs', 'controle', 'confiance', 'strategie', 'autonomie', 'risque', 'risques',
  'liberte', 'valeur', 'impact', 'vision', 'avenir', 'futur', 'performance', 'clarte', 'simplicite',
  'efficacite', 'croissance', 'transformation', 'securite', 'choix', 'precision', 'qualite',
  'rentabilite', 'innovation', 'methode', 'equilibre', 'puissance', 'vitesse', 'fiabilite', 'temps'
]);

const DETERMINERS = new Set(['un', 'une', 'le', 'la', 'les', 'des', 'l', 'ce', 'cette', 'mon', 'votre', 'notre']);

export function normalizeText(str) {
  return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function hashSlideText(slide) {
  const s = `${slide?.title || ''}|${slide?.caption || ''}|${slide?.quote || ''}|${slide?.leftCol || ''}|${slide?.rightCol || ''}|${slide?.chartData || ''}|${slide?.visualMetaphor || ''}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function tokenizeNormalized(str) {
  return normalizeText(str)
    .replace(/[’'`".,;:!?()[\]{}«»—–\/\\|]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function extractNumbersWithUnits(text) {
  const raw = String(text || '');
  // Exclude step numbers like "Étape 1", "Phase 2", "1.", "1)", "1/5"
  const cleaned = raw
    .replace(/\b(?:étape|etape|phase|point|page|slide|chapitre|partie)\s*\d+/gi, ' ')
    .replace(/(?:^|\s)\d+\s*[.)\/→-]/g, ' ');
  const unitRe = /(\d+(?:[.,\s]\d+)?)\s*(%|€|eur|euros?|min(?:utes?)?|h|heures?|jours?|semaines?|mois|ans?|x|fois|k€|m€)\b/gi;
  const withUnits = [];
  let m;
  while ((m = unitRe.exec(cleaned)) !== null) {
    withUnits.push({ value: m[1].trim(), unit: m[2].trim(), raw: m[0].trim() });
  }
  const allNums = [];
  const anyNumRe = /\b(\d+(?:[.,]\d+)?)\b/g;
  while ((m = anyNumRe.exec(cleaned)) !== null) {
    allNums.push(m[1]);
  }
  return { withUnits, allNums };
}

function isTwoShortParallelSentences(text) {
  const sentences = String(text || '')
    .replace(/\n+/g, '. ')
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(Boolean);
  if (sentences.length < 2) return false;
  const check = s => {
    const words = tokenizeNormalized(s);
    if (words.length < 2 || words.length > 8) return null;
    if (!DETERMINERS.has(words[0])) return null;
    return words[1];
  };
  const n1 = check(sentences[0]);
  const n2 = check(sentences[1]);
  return !!(n1 && n2 && n1 !== n2);
}

function extractConcreteNouns(slide) {
  const lex = getLexicon();
  const sources = [
    slide?.title || '',
    slide?.caption || '',
    slide?.leftCol || '',
    slide?.rightCol || '',
    slide?.chartData || '',
    slide?.visualMetaphor || ''
  ];
  const foundFr = [];
  const foundEn = [];
  const seen = new Set();
  for (const src of sources) {
    const tokens = tokenizeNormalized(src);
    for (const tok of tokens) {
      if (lex[tok] && !seen.has(tok)) {
        seen.add(tok);
        foundFr.push(tok);
        foundEn.push(lex[tok]);
      }
    }
  }
  return { foundFr, foundEn };
}

function hasAbstractNotion(text) {
  const tokens = tokenizeNormalized(text);
  return tokens.some(t => ABSTRACT_NOTIONS.has(t));
}

function detectChartSubtype(slide, numbers) {
  const txt = normalizeText(`${slide?.title || ''} ${slide?.caption || ''} ${slide?.chartData || ''}`);
  if (/\b(202\d|jan|fev|mar|avr|mai|juin|juil|aout|sep|oct|nov|dec|t1|t2|t3|t4|q1|q2|q3|q4|semaine|mois|annee|evolution|tendance)\b/.test(txt)) {
    return 'line';
  }
  if (numbers.allNums.length >= 3) {
    const vals = numbers.allNums.map(n => parseFloat(n.replace(',', '.'))).filter(Number.isFinite);
    const sum = vals.reduce((a, b) => a + b, 0);
    if (sum >= 95 && sum <= 105 && /%/.test(`${slide?.title || ''} ${slide?.caption || ''} ${slide?.chartData || ''}`)) {
      return 'donut';
    }
  }
  return 'bar';
}

export function getAudienceProfile(audienceLabel) {
  const norm = normalizeText(audienceLabel || 'Dirigeants');
  return AUDIENCES.find(a => norm.includes(normalizeText(a.id))) || AUDIENCES[0];
}

export function buildWhy(analysis, context = {}) {
  const aud = getAudienceProfile(context.audience).label;
  const obj = context.objective || 'expliquer';
  const rolePart = context.narrativeRole ? ` (rôle : ${context.narrativeRole})` : '';
  return `Composition « ${analysis.recommendedFamily} » retenue pour une intention ${analysis.intent.toLowerCase()}${rolePart}, adaptée au public ${aud} avec un objectif « ${obj} ».`;
}

export function analyzeSlide(slide = {}, context = {}) {
  const title = String(slide.title || '').trim();
  const caption = String(slide.caption || '').trim();
  const leftCol = String(slide.leftCol || '').trim();
  const rightCol = String(slide.rightCol || '').trim();
  const chartData = String(slide.chartData || '').trim();
  const titleAndCaption = `${title} ${caption}`.trim();
  const fullText = `${title} ${caption} ${leftCol} ${rightCol} ${chartData}`.trim();
  const normFull = normalizeText(fullText);
  const normTitle = normalizeText(title);
  const index = typeof context.index === 'number' ? context.index : 0;
  const total = typeof context.total === 'number' ? context.total : 1;
  const words = tokenizeNormalized(fullText);
  const numbers = extractNumbersWithUnits(fullText);
  const { foundFr, foundEn } = extractConcreteNouns(slide);
  const abstractFound = hasAbstractNotion(fullText);
  const hasUserChartData = slide.dataSource === 'user' && !!chartData;

  const matches = [];

  // R1: Dernière slide (si deck > 1) ou injonction CTA
  const isLast = total > 1 && index === total - 1;
  const hasCta = /\b(a vous|repondez|contactez|essayez|commentez|passez a l action|demarr\w*)\b/.test(normFull);
  if (isLast || hasCta) {
    matches.push({ rule: 'R1', intent: 'Appel à l\'action', family: 'Typographie monumentale', confidence: 0.9 });
  }

  // R2: Phrase entre guillemets ou champ quote rempli
  const hasQuotes = /[«"][^»"]{4,}[»"]/.test(titleAndCaption) || !!(slide.quote && String(slide.quote).trim());
  if (hasQuotes) {
    matches.push({ rule: 'R2', intent: 'Citation', family: 'Citation', confidence: 0.9 });
  }

  // R3: 3 valeurs chiffrées ou plus AVEC données chartData fournies par l'utilisateur (dataSource === 'user')
  if (hasUserChartData && numbers.allNums.length >= 3) {
    matches.push({
      rule: 'R3',
      intent: 'Statistique',
      family: 'Graphique',
      chartSubtype: detectChartSubtype(slide, numbers),
      confidence: 0.9
    });
  }

  // R4: Nombre(s) avec unité (titre, conclusion, colonnes) sans série graphique utilisateur -> Chiffre clé
  if (numbers.withUnits.length >= 1) {
    matches.push({ rule: 'R4', intent: 'Statistique', family: 'Chiffre clé', confidence: 0.9 });
  }

  // R5: Comparaison explicite ou deux phrases courtes parallèles
  const hasCompareKw = /\b(vs|avant|apres|contre|au lieu de)\b/.test(normFull) || /\bsans\b.*\bavec\b/.test(normFull);
  if (hasCompareKw || isTwoShortParallelSentences(title) || isTwoShortParallelSentences(titleAndCaption)) {
    matches.push({ rule: 'R5', intent: 'Comparaison', family: 'Comparaison', confidence: 0.9 });
  }

  // R6: Processus
  const hasProcess = /\b(etape\w*|puis|d abord|ensuite|enfin|phase\s*\d)\b/.test(normFull) || /(?:^|\s)[1-5]\s*[.)→]/.test(fullText);
  if (hasProcess) {
    matches.push({ rule: 'R6', intent: 'Processus', family: 'Processus', confidence: 0.9 });
  }

  // R7: Explication
  const hasExplain = /\b(comment|pourquoi|fonctionne\w*|repose sur|sous le capot)\b/.test(normFull);
  if (hasExplain) {
    matches.push({ rule: 'R7', intent: 'Explication', family: 'Schéma pédagogique', confidence: 0.9 });
  }

  // R8: Métaphore (nom concret + notion abstraite OU visualMetaphor rempli)
  if ((foundFr.length > 0 && abstractFound) || !!(slide.visualMetaphor && String(slide.visualMetaphor).trim())) {
    matches.push({ rule: 'R8', intent: 'Métaphore', family: 'Photographie immersive', confidence: 0.6 });
  }

  // R9: Démonstration (nom concret sans notion abstraite)
  if (foundFr.length > 0 && !abstractFound) {
    matches.push({ rule: 'R9', intent: 'Démonstration', family: 'Image et texte côte à côte', confidence: 0.6 });
  }

  // R10: Première slide
  if (index === 0) {
    matches.push({ rule: 'R10', intent: 'Accroche', family: 'Photographie immersive', confidence: 0.4 });
  }

  // R11: Aucun signal
  if (!matches.length) {
    matches.push({
      rule: 'R11',
      intent: words.length <= 12 ? 'Accroche' : 'Explication',
      family: 'Composition éditoriale',
      confidence: 0.4
    });
  }

  const primary = matches[0];
  const secondary = matches.find(m => m.intent !== primary.intent) || null;

  // visualQuery: 2 to 3 concrete English nouns taken in order from title, caption, then visualMetaphor
  const enWords = [];
  const seenEn = new Set();
  for (const phrase of foundEn) {
    for (const w of phrase.split(/\s+/)) {
      if (w.length >= 3 && !seenEn.has(w)) {
        seenEn.add(w);
        enWords.push(w);
      }
    }
    if (enWords.length >= 3) break;
  }
  const visualQuery = enWords.slice(0, 3).join(' ');

  const subject = foundFr[0] || tokenizeNormalized(title).find(w => w.length >= 4 && !DETERMINERS.has(w)) || (context.theme ? tokenizeNormalized(context.theme)[0] : 'sujet');
  const actionMatch = normTitle.match(/\b(agit|repond|choisit|fixez|gagn\w*|clarifi\w*|deploy\w*|compar\w*|fonctionne|optimis\w*|amelior\w*|redui\w*|pilote\w*|cree\w*)\b/);
  const action = actionMatch ? actionMatch[1] : (context.objective || 'présenter');

  const audProfile = getAudienceProfile(context.audience);
  const sceneBase = visualQuery || 'clean architectural workspace';
  const scene = `Editorial photograph depicting ${sceneBase}, tailored for ${audProfile.label.toLowerCase()}, natural lighting, sharp focus, no text.`;

  const analysis = {
    rule: primary.rule,
    intent: primary.intent,
    secondaryIntent: secondary ? secondary.intent : null,
    secondaryFamily: secondary ? secondary.family : null,
    confidence: primary.confidence,
    keyMessage: title.replace(/\n+/g, ' ').trim() || caption.slice(0, 90),
    subject,
    action,
    visualQuery,
    scene,
    numbers: numbers.withUnits.length ? numbers.withUnits.map(n => n.raw) : numbers.allNums,
    recommendedFamily: primary.family,
    ...(primary.chartSubtype ? { chartSubtype: primary.chartSubtype } : {}),
    textHash: hashSlideText(slide)
  };

  return analysis;
}
