/* Adaptive 12-column grid layout engine, 10 composition families, 5 graphic universes & focal framing (EF-09 à EF-14). */

export const FAMILIES = [
  { id: 1, name: 'Photographie immersive', kinds: ['photo', 'cover'], defaultKind: 'photo', usesGrid: true },
  { id: 2, name: 'Image et texte côte à côte', kinds: ['photo-round'], defaultKind: 'photo-round', usesGrid: true },
  { id: 3, name: 'Typographie monumentale', kinds: ['typo'], defaultKind: 'typo', usesGrid: true },
  { id: 4, name: 'Comparaison', kinds: ['split'], defaultKind: 'split', usesGrid: false },
  { id: 5, name: 'Chiffre clé', kinds: ['metrics', 'dots', 'dial', 'units'], defaultKind: 'metrics', usesGrid: true },
  { id: 6, name: 'Graphique', kinds: ['bar', 'line', 'donut', 'radar'], defaultKind: 'bar', usesGrid: false },
  { id: 7, name: 'Processus', kinds: ['timeline', 'cycle'], defaultKind: 'timeline', usesGrid: false },
  { id: 8, name: 'Schéma pédagogique', kinds: ['pillars', 'infographic'], defaultKind: 'pillars', usesGrid: false },
  { id: 9, name: 'Citation', kinds: ['quote'], defaultKind: 'quote', usesGrid: false },
  { id: 10, name: 'Composition éditoriale', kinds: ['closing'], defaultKind: 'closing', usesGrid: true }
];

export const EXECUTIF_TOKENS = {
  bg: '#0b0b0a',
  ink: '#ece8e1',
  muted: '#b9b5ae',
  secondary: '#86827b',
  line: '#2b2a27',
  accent: '#b9a27a',
  accentAlt: '#a9b4c2',
  titleFont: '"Instrument Serif", Georgia, serif',
  titleWeight: 400,
  bodyFont: 'Inter, system-ui, sans-serif',
  corners: 0,
  margins1280: { x: 80, top: 56, bottom: 44 }
};

export const UNIVERSES = [
  {
    id: 'executif',
    label: 'Exécutif sobre',
    desc: 'Noir chaud, champagne, filets 1 px',
    themeId: 'executif',
    visualStyle: 'editorial',
    fontStyle: 'serif-exec',
    bgTexture: 'solid',
    corners: 'sharp',
    titleAlign: 'left',
    overlay: 'subtle'
  },
  {
    id: 'minimaliste',
    label: 'Minimaliste',
    desc: 'Blanc pur, espaces maîtrisés',
    themeId: 'pure',
    visualStyle: 'editorial',
    fontStyle: 'modern',
    bgTexture: 'solid',
    corners: 'sharp',
    titleAlign: 'left',
    overlay: 'none'
  },
  {
    id: 'magazine',
    label: 'Magazine éditorial',
    desc: 'Photo forte, typo affirmée',
    themeId: 'terracotta',
    visualStyle: 'magazine',
    fontStyle: 'editorial',
    bgTexture: 'solid',
    corners: 'sharp',
    titleAlign: 'left',
    overlay: 'none'
  },
  {
    id: 'cinematique',
    label: 'Cinématique',
    desc: 'Immersif, contrastes profonds',
    themeId: 'night',
    visualStyle: 'editorial',
    fontStyle: 'modern',
    bgTexture: 'solid',
    corners: 'sharp',
    titleAlign: 'left',
    overlay: 'scrim'
  },
  {
    id: 'humain',
    label: 'Humain',
    desc: 'Chaleureux, situations réelles',
    themeId: 'sage',
    visualStyle: 'glass',
    fontStyle: 'modern',
    bgTexture: 'solid',
    corners: 'balanced',
    titleAlign: 'left',
    overlay: 'none'
  }
];

export function getUniverse(id) {
  return UNIVERSES.find(u => u.id === id) || UNIVERSES[0];
}

export function kindToFamily(kind) {
  const f = FAMILIES.find(fam => fam.kinds.includes(kind));
  return f ? f.name : 'Composition éditoriale';
}

export function resolvePalette(settings = {}) {
  const raw = String(`${settings?.colors || ''} ${settings?.artDirection || ''} ${settings?.style || ''}`)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const has = kw => raw.includes(kw);

  // Résolution des couleurs nommées en français (la DA du brief prime sur l'univers par défaut)
  let bg = null;
  let ink = null;
  let accent = null;
  let themeId = null;

  if (has('ivoire') || has('creme') || has('beige')) bg = '#FAF7F2';
  else if (has('blanc')) bg = '#FFFFFF';
  else if (has('sable')) bg = '#FBF6EE';
  else if (has('noir') || has('carbone') || has('anthracite')) bg = '#0b0b0a';

  if (has('bleu nuit') || has('marine')) ink = '#0A1130';
  else if ((has('anthracite') || has('gris fonce')) && bg && bg !== '#0b0b0a') ink = '#1C1E21';
  else if (has('noir') && bg && bg !== '#0b0b0a') ink = '#0b0b0a';

  if (has('bleu electrique') || has('bleu vif') || has('cobalt')) accent = '#155EEF';
  else if (has('champagne') || has('dore')) accent = '#b9a27a';
  else if (has('terracotta') || has('orange')) accent = '#C2410C';
  else if (has('vert') || has('emeraude') || has('sauge')) accent = '#15803D';
  else if (has('bordeaux') || has('grenat')) accent = '#9F1239';
  else if (has('lavande') || has('violet')) accent = '#6D28D9';
  else if (has('corail') || has('rouge')) accent = '#E11D48';
  else if (has('bleu') && !has('bleu nuit')) accent = '#155EEF';

  if (bg || ink || accent) {
    // Cas précis ivoire + bleu nuit + bleu électrique -> thème ivory exact (zéro terracotta/orange)
    if (bg === '#FAF7F2' && (!ink || ink === '#0A1130') && (!accent || accent === '#155EEF')) {
      themeId = 'ivory';
    } else if (bg === '#FFFFFF' && (!accent || accent === '#155EEF')) {
      themeId = 'pure';
    } else if (bg === '#0b0b0a' && (!accent || accent === '#b9a27a')) {
      themeId = 'executif';
    }
    const isDark = bg === '#0b0b0a';
    const finalBg = bg || (isDark ? '#0b0b0a' : '#FAF7F2');
    const finalInk = ink || (isDark ? '#ece8e1' : '#0A1130');
    const finalAccent = accent || (isDark ? '#b9a27a' : '#155EEF');
    return {
      fromBrief: true,
      themeId: themeId || (isDark ? 'executif' : 'ivory'),
      bg: finalBg,
      surface: isDark ? '#121210' : '#FFFFFF',
      soft: isDark ? '#161614' : '#F1ECE2',
      ink: finalInk,
      muted: isDark ? '#b9b5ae' : '#5B647A',
      secondary: isDark ? '#86827b' : '#64748B',
      line: isDark ? '#2b2a27' : '#E5DEC9',
      accent: finalAccent,
      accentLight: isDark ? finalAccent : '#60A5FA',
      darkBar: isDark ? '#0b0b0a' : finalInk,
      darkText: isDark ? '#ece8e1' : '#FFFFFF',
      pastels: isDark
        ? ['#141412', '#141412', '#141412', '#141412']
        : ['#FFFFFF', '#F3F6FD', '#F6F3EC', '#EEF2FA'],
      pills: isDark
        ? ['#1f1e1b', '#1f1e1b', '#1f1e1b', '#1f1e1b']
        : ['#DBEAFE', '#E8EEF9', '#ECE6D8', '#E0E7FF'],
      isExec: isDark && finalAccent === '#b9a27a'
    };
  }

  // Repli sur l'univers choisi
  const u = getUniverse(settings?.universeId || 'executif');
  return { fromBrief: false, themeId: u.themeId };
}

export function hasCycleSteps(slide = {}) {
  if (Array.isArray(slide?.cycleSteps) && slide.cycleSteps.length >= 3) return true;
  if (Array.isArray(slide?.analysis?.cycleSteps) && slide.analysis.cycleSteps.length >= 3) return true;
  const txt = String(`${slide.title || ''} ${slide.caption || ''} ${slide.visualDirective || ''} ${(slide.pillars || []).join(' ')}`)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\b(cycle|boucle)\b/.test(txt)) return true;
  const hits = ['observ', 'planifi', 'agi', 'verifi', 'corrig', 'adapt'].filter(k => txt.includes(k));
  return hits.length >= 2;
}

export function familyToKind(familyName, slide = {}) {
  const norm = String(familyName || '').toLowerCase();
  if (norm.includes('photographie immersive')) return slide.kind === 'cover' ? 'cover' : 'photo';
  if (norm.includes('côte à côte') || norm.includes('cote a cote')) return 'photo-round';
  if (norm.includes('typographie monumentale')) return 'typo';
  if (norm.includes('comparaison')) return 'split';
  if (norm.includes('chiffre')) return 'metrics';
  if (norm.includes('graphique')) {
    const hasUserChart = slide.dataSource === 'user' && !!(slide.chartData && String(slide.chartData).trim());
    if (!hasUserChart) return 'metrics';
    if (['radar', 'bar', 'line', 'donut'].includes(slide.kind)) return slide.kind;
    return slide.analysis?.chartSubtype || 'bar';
  }
  if (norm.includes('processus')) return (slide.kind === 'cycle' && hasCycleSteps(slide)) || hasCycleSteps(slide) ? 'cycle' : 'timeline';
  if (norm.includes('schéma') || norm.includes('schema')) return slide.kind === 'infographic' ? 'infographic' : 'pillars';
  if (norm.includes('citation')) return 'quote';
  if (norm.includes('éditoriale') || norm.includes('editoriale')) return slide.kind === 'closing' ? 'closing' : 'typo';
  return slide.kind || 'photo';
}

export function computeDefaultFocal(slide = {}) {
  if (slide?.layout?.focal && typeof slide.layout.focal.fx === 'number' && typeof slide.layout.focal.fy === 'number') {
    return {
      fx: Math.max(0, Math.min(1, slide.layout.focal.fx)),
      fy: Math.max(0, Math.min(1, slide.layout.focal.fy))
    };
  }
  const text = `${slide.title || ''} ${slide.imagePrompt || ''} ${slide.analysis?.scene || ''} ${slide.analysis?.visualQuery || ''}`.toLowerCase();
  const isPeople = /\b(person|people|portrait|team|executive|baker|artisan|student|customer|advisor|handshake|humain|equipe|dirigeant|client)\b/.test(text);
  return { fx: 0.5, fy: isPeople ? 0.33 : 0.5 };
}

/**
 * Compute adaptive 12-column composition object for any slide and format (EF-09, EF-11, EF-12).
 */
export function computeSlideLayout(slide = {}, format = '4:5', universeId = 'executif') {
  const isWide = format === '16:9';
  const W = isWide ? 1600 : 1080;
  const H = isWide ? 900 : 1350;
  const scaleX = W / 1280;
  const scaleY = H / 720;

  const isExec = universeId === 'executif';
  const marginX = Math.round((isExec ? 80 : 64) * scaleX);
  const marginTop = Math.round((isExec ? 56 : 48) * (isWide ? scaleY : scaleX));
  const marginBottom = Math.round((isExec ? 44 : 44) * (isWide ? scaleY : scaleX));
  const gutter = Math.round(24 * scaleX);
  const cols = 12;
  const usableW = W - marginX * 2;
  const colW = (usableW - gutter * (cols - 1)) / cols;

  const colX = startCol => marginX + startCol * (colW + gutter);
  const colSpanW = span => span * colW + Math.max(0, span - 1) * gutter;

  const title = String(slide.title || '').trim();
  const isLongTitle = title.length > 60;
  const isVeryLongTitle = title.length > 85;
  const kind = slide.kind || 'photo';
  const family = kindToFamily(kind);

  // Adaptive title size (EF-11: lower size and widen textBox for titles > 60 chars)
  let baseTitleSize = isWide
    ? (kind === 'cover' ? 76 : kind === 'typo' ? 74 : kind === 'photo-round' ? 52 : 54)
    : (kind === 'cover' ? 74 : kind === 'typo' ? 82 : kind === 'photo-round' ? 50 : 64);
  if (isLongTitle) baseTitleSize = Math.round(baseTitleSize * 0.8);
  if (isVeryLongTitle) baseTitleSize = Math.round(baseTitleSize * 0.85);
  const titleSize = Math.max(30, baseTitleSize);

  const universe = getUniverse(universeId);
  const focal = computeDefaultFocal(slide);

  let textBox;
  let imageBox = null;
  let overlay = universe.overlay || 'none';
  let textZone = 'bottom';
  let strongScrim = false;

  if (kind === 'typo' || kind === 'closing') {
    textBox = {
      startCol: 0,
      spanCols: 12,
      x: colX(0),
      y: isWide ? Math.round(H * 0.28) : Math.round(H * 0.26),
      w: colSpanW(12),
      h: Math.round(H * 0.46)
    };
    imageBox = null;
  } else if (kind === 'photo' || kind === 'cover') {
    // Photographie immersive : image pleine page (0,0,W,H), texte placé dans la zone la plus calme à l'opposé du point focal
    const placeTop = focal.fy > 0.55;
    textZone = placeTop ? 'top' : 'bottom';
    strongScrim = focal.fy >= 0.42 && focal.fy <= 0.58;
    const overlayY = placeTop
      ? (marginTop + 56)
      : Math.round(H * (isWide ? 0.52 : 0.56));
    const boxH = placeTop
      ? Math.round(H * (isWide ? 0.38 : 0.36))
      : (H - overlayY - marginBottom);
    imageBox = {
      startCol: 0,
      spanCols: 12,
      x: 0,
      y: 0,
      w: W,
      h: H,
      share: 100
    };
    textBox = {
      startCol: 0,
      spanCols: isWide ? 9 : 12,
      x: colX(0),
      y: overlayY,
      w: colSpanW(isWide ? 9 : 12),
      h: boxH
    };
    overlay = 'scrim';
  } else if (kind === 'photo-round') {
    // Image et texte côte à côte : image 6 à 7 colonnes à gauche (ou à droite si sideFlip) en 4:5 et 16:9
    const imgCols = isWide ? (isLongTitle ? 6 : 7) : 6;
    const textCols = 12 - imgCols;
    const flipped = !!(slide.sideFlip || slide.layout?.sideFlip);
    imageBox = {
      startCol: flipped ? textCols : 0,
      spanCols: imgCols,
      x: colX(flipped ? textCols : 0),
      y: marginTop + 56,
      w: colSpanW(imgCols),
      h: H - marginTop - marginBottom - 76,
      share: Math.round((imgCols / 12) * 100)
    };
    textBox = {
      startCol: flipped ? 0 : imgCols,
      spanCols: textCols,
      x: colX(flipped ? 0 : imgCols),
      y: marginTop + 88,
      w: colSpanW(textCols),
      h: H - marginTop - marginBottom - 110
    };
  } else if (isWide) {
    const textCols = isLongTitle ? 6 : 5;
    const imgCols = 12 - textCols;
    textBox = {
      startCol: 0,
      spanCols: textCols,
      x: colX(0),
      y: marginTop + 90,
      w: colSpanW(textCols),
      h: H - marginTop - marginBottom - 110
    };
    imageBox = {
      startCol: textCols,
      spanCols: imgCols,
      x: colX(textCols),
      y: marginTop + 44,
      w: colSpanW(imgCols),
      h: H - marginTop - marginBottom - 64,
      share: Math.round((imgCols / 12) * 100)
    };
  } else {
    // 4:5 portrait pour schémas, graphiques, comparaison, chiffre clé
    const textY = marginTop + 82;
    const imgY = isLongTitle ? Math.round(H * 0.28) : Math.round(H * 0.25);
    const imgH = kind === 'metrics' ? Math.round(H * 0.44) : Math.round(H * 0.48);
    textBox = {
      startCol: 0,
      spanCols: 12,
      x: colX(0),
      y: textY,
      w: colSpanW(12),
      h: imgY - textY - 18
    };
    imageBox = {
      startCol: 0,
      spanCols: 12,
      x: colX(0),
      y: imgY,
      w: colSpanW(12),
      h: imgH,
      share: Math.round((imgH / H) * 100)
    };
  }

  return {
    grid: { cols, gutter, colW, W, H },
    textBox,
    imageBox,
    textZone,
    strongScrim,
    titleSize,
    titleWeight: isExec ? 400 : 800,
    lineHeight: isLongTitle ? 1.18 : 1.12,
    margins: { x: marginX, top: marginTop, bottom: marginBottom },
    spacing: isExec ? 'aéré' : 'normal',
    align: universe.titleAlign || 'left',
    focal,
    overlay,
    safeZone: { top: marginTop, bottom: H - marginBottom, left: marginX, right: W - marginX },
    family,
    kind,
    chosenBy: slide?.layout?.chosenBy || 'auto'
  };
}
