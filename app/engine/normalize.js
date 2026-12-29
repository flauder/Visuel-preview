/* Pure data normalization & validation for Gemini responses, JSON imports, and local persistence. */

export const VALID_KINDS = new Set([
  'cover', 'photo', 'photo-round', 'typo', 'split', 'metrics',
  'radar', 'bar', 'line', 'donut',
  'cycle', 'timeline', 'pillars', 'quote', 'infographic', 'closing'
]);

export const MAX_GENERATED_SLIDES = 15;
export const MAX_IMPORTED_SLIDES = 50;

const SAFE_DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;

export function safeJsonParse(text, contextLabel = 'JSON') {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`${contextLabel} vide ou illisible.`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${contextLabel} invalide : syntaxe JSON incorrecte.`);
  }
}

function toStringArray(val, maxItems = 12) {
  if (Array.isArray(val)) {
    return val
      .map(item => (typeof item === 'string' ? item : item && typeof item === 'object' ? String(item.text || item.title || item.name || '') : String(item ?? '')))
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(/\r?\n|;|•/)
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

function normalizeColumns(rawCols) {
  if (!Array.isArray(rawCols)) return undefined;
  const cols = rawCols
    .filter(c => c && typeof c === 'object')
    .slice(0, 4)
    .map(c => ({
      name: String(c.name || '').trim(),
      tag: String(c.tag || c.tagline || '').trim(),
      tagline: String(c.tagline || c.tag || '').trim(),
      items: toStringArray(c.items, 6),
      ideal: String(c.ideal || '').trim()
    }));
  return cols.length ? cols : undefined;
}

export function normalizeSlide(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const kind = VALID_KINDS.has(s.kind) ? s.kind : 'photo';
  const rawImg = typeof s.image === 'string' ? s.image.trim() : '';
  const safeImg = SAFE_DATA_IMG_RE.test(rawImg) ? rawImg : '';
  const columns = normalizeColumns(s.columns);

  const out = {
    kind,
    title: String(s.title || '').trim(),
    caption: String(s.caption || '').trim(),
    leftCol: String(s.leftCol || '').trim(),
    rightCol: String(s.rightCol || '').trim(),
    visualMetaphor: String(s.visualMetaphor || '').trim(),
    imagePrompt: String(s.imagePrompt || '').trim(),
    quote: typeof s.quote === 'string' ? s.quote.trim() : '',
    chartData: typeof s.chartData === 'string' ? s.chartData.trim() : '',
    pillars: toStringArray(s.pillars, 8),
    image: safeImg,
    loading: false
  };

  if (columns) out.columns = columns;

  // Preserve optional V3 director-level fields when present and well-typed
  if (s.analysis && typeof s.analysis === 'object') out.analysis = s.analysis;
  if (typeof s.narrativeRole === 'string' && s.narrativeRole.trim()) out.narrativeRole = s.narrativeRole.trim();
  if (Array.isArray(s.concepts)) out.concepts = s.concepts;
  if (s.conceptChosen && typeof s.conceptChosen === 'object') out.conceptChosen = s.conceptChosen;
  if (s.layout && typeof s.layout === 'object') out.layout = s.layout;
  if (s.imageMeta && typeof s.imageMeta === 'object') out.imageMeta = s.imageMeta;
  if (s.dataSource === 'user' || s.dataSource === 'ai' || s.dataSource === 'example') out.dataSource = s.dataSource;
  if (typeof s.why === 'string' && s.why.trim()) out.why = s.why.trim();
  if (s.quality && typeof s.quality === 'object') out.quality = s.quality;
  if (typeof s.visualDirective === 'string' && s.visualDirective.trim()) out.visualDirective = s.visualDirective.trim();
  if (Array.isArray(s.cycleSteps) && s.cycleSteps.length) out.cycleSteps = s.cycleSteps.map(String);
  if (typeof s.sideFlip === 'boolean') out.sideFlip = s.sideFlip;
  if (typeof s.directionId === 'string' && s.directionId.trim()) out.directionId = s.directionId.trim();
  // Unité d'affichage des graphiques issus d'un fichier importé (k€, %, …)
  if (typeof s.chartUnit === 'string' && s.chartUnit.length <= 8) out.chartUnit = s.chartUnit;

  return out;
}

export function normalizeDiagnostic(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
  const spokenReply = typeof raw.spokenReply === 'string' ? raw.spokenReply.trim() : '';
  const tips = toStringArray(raw.tips, 6);
  if (!summary && !spokenReply && !tips.length) return null;
  return {
    summary: summary || 'Plan éditorial prêt.',
    spokenReply: spokenReply || summary || 'Votre plan est prêt.',
    tips
  };
}

export function normalizeDeckPayload(raw, { maxSlides = MAX_IMPORTED_SLIDES, label = 'Projet' } = {}) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.slides) || !raw.slides.length) {
    throw new Error(`${label} invalide : aucune slide trouvée.`);
  }
  if (raw.slides.length > maxSlides) {
    throw new Error(`${label} refusé : ${raw.slides.length} slides reçues (limite maximale : ${maxSlides} slides).`);
  }
  const slides = raw.slides.map(normalizeSlide);
  const diagnostic = normalizeDiagnostic(raw.diagnostic || (raw.summary || raw.tips ? raw : null));
  return {
    ...raw,
    slides,
    diagnostic
  };
}
