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
    .replace(/\b(?:étape|etape|phase|point|page|slide|chapitre|partie|numéro|numero)\s*(?:n°\s*)?\d+/gi, ' ')
    .replace(/\bn°\s*\d+/gi, ' ')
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

export function getBrands() {
  const lex = getLexicon();
  return Array.isArray(lex?._brands) ? lex._brands : [
    'audi', 'bmw', 'mercedes', 'porsche', 'ferrari', 'tesla', 'toyota', 'honda', 'ford',
    'volkswagen', 'renault', 'peugeot', 'citroen', 'volvo', 'apple', 'iphone', 'macbook',
    'google', 'microsoft', 'amazon', 'samsung', 'nike', 'adidas', 'coca cola', 'starbucks', 'mcdonalds', 'ikea', 'rolex'
  ];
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
  const compoundKeys = Object.keys(lex)
    .filter(k => typeof lex[k] === 'string' && k.includes(' '))
    .sort((a, b) => b.length - a.length);

  const foundFr = [];
  const foundEn = [];
  const seen = new Set();

  for (const src of sources) {
    let norm = normalizeText(src).replace(/[’'`".,;:!?()[\]{}«»—–\/\\|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!norm) continue;
    // 1. Traiter les noms composés en priorité avant les mots seuls
    for (const ck of compoundKeys) {
      const padded = ` ${norm} `;
      const target = ` ${ck} `;
      if (padded.includes(target)) {
        if (!seen.has(ck)) {
          seen.add(ck);
          foundFr.push(ck);
          foundEn.push(lex[ck]);
        }
        norm = padded.split(target).join(' ').replace(/\s+/g, ' ').trim();
      }
    }
    // 2. Ensuite les mots seuls restants
    const tokens = norm.split(/\s+/).filter(Boolean);
    for (const tok of tokens) {
      if (typeof lex[tok] === 'string' && !seen.has(tok)) {
        seen.add(tok);
        foundFr.push(tok);
        foundEn.push(lex[tok]);
      }
    }
  }
  return { foundFr, foundEn };
}

export function isDuplicateCaption(title, caption) {
  const nt = normalizeText(title).replace(/[^a-z0-9]/g, '');
  const nc = normalizeText(caption).replace(/[^a-z0-9]/g, '');
  if (!nc) return true;
  if (!nt) return false;
  return nt === nc || nt.includes(nc);
}

/**
 * Règle générale « Mot-clé : valeur » : toute ligne de consigne règle un paramètre
 * et n’apparaît jamais dans le texte d’une slide, quelle que soit sa position dans le brief.
 */
function tryParseDirective(line, params) {
  const m = String(line || '').match(/^([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ\s'’-]{1,30}?)\s*[:—–]\s*(.+)$/);
  if (!m) return false;
  const key = normalizeText(m[1]).replace(/\s+/g, ' ').trim();
  const val = m[2].trim();
  if (!val) return false;

  const mapUniverse = v => {
    const n = normalizeText(v);
    if (n.includes('executif') || n.includes('sobre') || n.includes('champagne') || n.includes('noir')) return 'executif';
    if (n.includes('minimal')) return 'minimaliste';
    if (n.includes('magazine') || n.includes('terracotta')) return 'magazine';
    if (n.includes('cinema') || n.includes('nuit') || n.includes('sombre')) return 'cinematique';
    if (n.includes('humain') || n.includes('chaleureux') || n.includes('sauge')) return 'humain';
    if (n.includes('editorial')) return 'executif';
    return null;
  };
  const mapTone = v => {
    const n = normalizeText(v);
    if (n.includes('direct')) return 'direct';
    if (n.includes('chaleur')) return 'chaleureux';
    if (n.includes('pedagog')) return 'pédagogique';
    if (n.includes('sobre')) return 'sobre';
    return null;
  };
  const mapObjective = v => {
    const n = normalizeText(v);
    if (n.includes('convainc')) return 'convaincre';
    if (n.includes('vend')) return 'vendre';
    if (n.includes('inspir')) return 'inspirer';
    if (n.includes('expliqu')) return 'expliquer';
    return null;
  };

  if (key === 'signature' || key === 'auteur') {
    params.author = val;
    return true;
  }
  if (key === 'public' || key === 'public cible' || key === 'audience' || key === 'cible') {
    const found = AUDIENCES.find(a => normalizeText(val).includes(normalizeText(a.id)));
    params.audience = found ? found.id : val;
    return true;
  }
  if (key === 'format') {
    params.format = /16\s*[:x\/]\s*9|paysage/i.test(val) ? '16:9' : '4:5';
    return true;
  }
  if (key === 'ton' || key === 'tonalite') {
    const t = mapTone(val);
    if (t) params.tone = t;
    return true;
  }
  if (key === 'direction artistique' || key === 'da' || key === 'univers' || key === 'univers graphique' || key === 'palette' || key === 'theme visuel') {
    const u = mapUniverse(val);
    if (u) params.universeId = u;
    return true;
  }
  if (key === 'style' || key === 'style visuel') {
    const u = mapUniverse(val);
    if (u) params.universeId = u;
    params.style = val;
    return true;
  }
  if (key === 'pages' || key === 'nombre de pages') {
    const num = val.match(/^(\d{1,2})\b/);
    if (num) params.pageCount = Number(num[1]);
    return true;
  }
  if (key === 'objectif' || key === 'but') {
    const o = mapObjective(val);
    if (o) params.objective = o;
    return true;
  }
  if (key === 'sujet' || key === 'theme') {
    params.theme = val;
    return true;
  }
  return false;
}

/**
 * Sépare les consignes (Signature, Auteur, Public, Format, Ton, Direction artistique, Style, Pages, Objectif)
 * du contenu réel (plan « Page N — ... » ou lignes de contenu) avant toute structuration.
 */
export function parseBrief(rawText) {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  const params = {
    pageCount: null,
    audience: null,
    universeId: null,
    style: null,
    format: null,
    tone: null,
    objective: null,
    author: null,
    theme: null
  };
  const contentLines = [];
  const pages = [];
  let currentPage = null;

  for (const line of lines) {
    // 1. Plan explicite : Page N — Titre / Slide N : Titre
    const pageMatch = line.match(/^(?:page|slide|diapo|vue)\s*(\d{1,2})\s*(?:[—–:\-\.]\s*(.*))?$/i);
    if (pageMatch) {
      currentPage = {
        num: Number(pageMatch[1]),
        header: (pageMatch[2] || '').trim(),
        details: []
      };
      pages.push(currentPage);
      continue;
    }

    // 2. Règle générale « Mot-clé : valeur » — interceptée partout (en tête, au milieu ou après Page N)
    if (tryParseDirective(line, params)) {
      continue;
    }

    // 3. Phrase de commande globale en tête de brief (ex: « Crée un carrousel LinkedIn de 8 pages... »)
    if (!currentPage) {
      const cmdMatch = line.match(/^(?:cr[eé]e[rz]?|fais|g[eé]n[eè]re[rz]?|r[eé]dige[rz]?|pr[eé]pare[rz]?|construis)\b/i);
      if (cmdMatch) {
        const numM = line.match(/\b(\d{1,2})\s*(?:pages?|slides?|vues?|diapos?)\b/i);
        if (numM) params.pageCount = Number(numM[1]);
        if (/16\s*[:x\/]\s*9|paysage|pr[eé]sentation/i.test(line)) params.format = '16:9';
        else if (/4\s*[:x\/]\s*5|portrait|carrousel|linkedin/i.test(line)) params.format = '4:5';
        const topicM = line.match(/\bsur\s+(.+?)(?:\s+de\s+\d+\s+pages?|\s+en\s+\d+\s+pages?|$)/i);
        if (topicM && !params.theme) params.theme = topicM[1].replace(/[.!?]+$/, '').trim();
        continue;
      }

      if (/^(?:plan(?:\s+d[eé]taill[eé])?|contenu|consignes?|structure)\s*[:—–-]?$/i.test(line)) {
        continue;
      }

      contentLines.push(line);
    } else {
      currentPage.details.push(line);
    }
  }

  return { params, pages, contentLines };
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

function capitalizeFirst(s) {
  const t = String(s || '').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

/**
 * Cause B.6: Détecte 3 ou 4 verbes d'action successifs à l'infinitif (ex: « Observer, planifier, agir, vérifier. »)
 */
export function extractCycleVerbs(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const sentences = raw.split(/[.!?;\n]+/).map(s => s.trim()).filter(Boolean);
  for (const sent of sentences) {
    const parts = sent.split(/\s*,\s*|\s+et\s+|\s*→\s*|\s*>\s*/i).map(p => p.trim()).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) continue;
    const isInfVerb = p => {
      const words = p.split(/\s+/).filter(Boolean);
      if (words.length < 1 || words.length > 2) return false;
      const n = normalizeText(words[0]).replace(/[^a-z]/g, '');
      return n.length >= 4 && /(er|ir|re|oir)$/.test(n);
    };
    if (parts.every(isInfVerb)) {
      return parts.map(capitalizeFirst);
    }
  }
  return [];
}

/**
 * Cause B.5: Détecte une énumération de 3 ou 4 éléments (séparés par virgules, « et » ou retours à la ligne)
 */
export function extractEnumerationItems(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  if (extractCycleVerbs(raw).length >= 3) return [];
  const cleaned = raw.replace(/[.!?]+$/, '').trim();
  // Préfère le découpage par lignes si 3-4 lignes, sinon par virgules / « et »
  const byLine = cleaned.split(/\n+/).map(s => s.replace(/^[-•*–—\d.)\s]+/, '').trim()).filter(Boolean);
  let items = byLine.length >= 3 && byLine.length <= 4
    ? byLine
    : cleaned.split(/\s*,\s*|\s+et\s+/i).map(s => s.trim()).filter(Boolean);
  if (items.length < 3 || items.length > 4) return [];
  // Une phrase qui commence par une subordonnée (« Comme un robot aspirateur, un agent reçoit… ») n'est pas une liste
  if (/^(comme|si|quand|lorsque|parce|car|alors|puis|ainsi|pour|afin|grace|avec|sans|en|des|dès|depuis)\b/i.test(items[0])) return [];
  // Chaque élément doit être un syntagme de 2 à 12 mots (pas une phrase complexe multi-propositions)
  const valid = items.every(it => {
    const wc = it.split(/\s+/).filter(Boolean).length;
    return wc >= 2 && wc <= 12 && !/[.!?]/.test(it);
  });
  return valid ? items.map(capitalizeFirst) : [];
}

function resolveDirectiveRule(visualDirective) {
  const n = normalizeText(visualDirective || '');
  if (!n) return null;
  if (/\b(boucle|cycle|etape\w*|processus|frise)\b/.test(n)) {
    return { rule: 'R0', intent: 'Processus', family: 'Processus', confidence: 0.95 };
  }
  if (/\b(schema|pilier\w*|colonne\w*|diagramme)\b/.test(n)) {
    return { rule: 'R0', intent: 'Explication', family: 'Schéma pédagogique', confidence: 0.95 };
  }
  if (/\b(compar\w*|avant|apres|diptyque)\b/.test(n)) {
    return { rule: 'R0', intent: 'Comparaison', family: 'Comparaison', confidence: 0.95 };
  }
  if (/\b(citation|quote)\b/.test(n)) {
    return { rule: 'R0', intent: 'Citation', family: 'Citation', confidence: 0.95 };
  }
  if (/\b(photo\w*|image|scene|visuel)\b/.test(n)) {
    return { rule: 'R0', intent: 'Métaphore', family: 'Photographie immersive', confidence: 0.95 };
  }
  return null;
}

export function analyzeSlide(slide = {}, context = {}) {
  const title = String(slide.title || '').trim();
  const caption = String(slide.caption || '').trim();
  const leftCol = String(slide.leftCol || '').trim();
  const rightCol = String(slide.rightCol || '').trim();
  const chartData = String(slide.chartData || '').trim();
  const visualDirective = String(slide.visualDirective || '').trim();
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
  const cycleSteps = Array.isArray(slide.cycleSteps) && slide.cycleSteps.length >= 3
    ? slide.cycleSteps
    : extractCycleVerbs(caption || title);
  const enumItems = Array.isArray(slide.pillars) && slide.pillars.length >= 3 && slide.pillars.length <= 4
    ? slide.pillars
    : extractEnumerationItems(caption);

  const matches = [];

  // R0 (Cause B.8): La consigne visuelle prime sur tout autre signal
  const dirRule = resolveDirectiveRule(visualDirective);
  if (dirRule) {
    matches.push(dirRule);
  }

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

  // R6 (Cause B.6): Processus (3-4 verbes d'action successifs, boucle/cycle, ou étapes numérotées)
  const hasProcess = cycleSteps.length >= 3
    || /\b(etape\s*\d|etapes|puis|d abord|ensuite|enfin|phase\s*\d|boucle|cycle)\b/.test(normFull)
    || /(?:^|\s)[1-5]\s*[.)→]/.test(fullText);
  if (hasProcess) {
    matches.push({ rule: 'R6', intent: 'Processus', family: 'Processus', confidence: 0.9 });
  }

  // R7b (Cause B.5): Énumération de 3 ou 4 éléments -> Schéma pédagogique (piliers)
  if (enumItems.length >= 3 && enumItems.length <= 4) {
    matches.push({ rule: 'R7b', intent: 'Explication', family: 'Schéma pédagogique', confidence: 0.9 });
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
    audience: audProfile.label,
    keyMessage: title.replace(/\n+/g, ' ').trim() || caption.slice(0, 90),
    subject,
    action,
    visualQuery,
    scene,
    numbers: numbers.withUnits.length ? numbers.withUnits.map(n => n.raw) : numbers.allNums,
    recommendedFamily: primary.family,
    ...(cycleSteps.length >= 3 ? { cycleSteps } : {}),
    ...(enumItems.length >= 3 ? { enumItems } : {}),
    ...(visualDirective ? { visualDirective } : {}),
    ...(primary.chartSubtype ? { chartSubtype: primary.chartSubtype } : {}),
    textHash: hashSlideText(slide)
  };

  return analysis;
}
