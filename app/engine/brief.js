/* General brief parser (Cause A): separates settings/directives from plan & content,
 * strips designer visual directives into slide.visualDirective, and resolves generic labels vs title-messages.
 */

import { AUDIENCES, normalizeText, isDuplicateCaption } from './semantic.js';

const GENERIC_LABEL_STEMS = [
  'couverture', 'cover', 'accroche', 'page de titre', 'titre', 'ouverture',
  'exemple concret', 'exemple', 'cas concret', 'illustration',
  'conclusion', 'cloture', 'fermeture', 'appel a l action', 'cta',
  'transition', 'schema', 'synthese', 'bilan', 'introduction', 'intro', 'resume'
];

const VISUAL_DIRECTIVE_START_RE = /^(?:repr[eé]sente[rz]?|montre[rz]?|illustre[rz]?|utilise[rz]?|mets|mettez|ajoute[rz]?|fais|faites|visualise[rz]?|sch[eé]matise[rz]?|dessine[rz]?|affiche[rz]?)\b/i;

function mapUniverseFromText(val) {
  const n = normalizeText(val);
  if (n.includes('executif') || n.includes('sobre') || n.includes('champagne') || n.includes('noir')) return 'executif';
  if (n.includes('minimal')) return 'minimaliste';
  if (n.includes('magazine') || n.includes('terracotta')) return 'magazine';
  if (n.includes('cinema') || n.includes('nuit') || n.includes('sombre')) return 'cinematique';
  if (n.includes('humain') || n.includes('chaleureux') || n.includes('sauge')) return 'humain';
  if (n.includes('editorial')) return 'executif';
  return null;
}

function mapToneFromText(val) {
  const n = normalizeText(val);
  if (n.includes('direct')) return 'direct';
  if (n.includes('chaleur')) return 'chaleureux';
  if (n.includes('pedagog')) return 'pédagogique';
  if (n.includes('sobre')) return 'sobre';
  return null;
}

function mapObjectiveFromText(val) {
  const n = normalizeText(val);
  if (n.includes('convainc')) return 'convaincre';
  if (n.includes('vend')) return 'vendre';
  if (n.includes('inspir')) return 'inspirer';
  if (n.includes('expliqu')) return 'expliquer';
  return null;
}

/**
 * Règle générale « Mot-clé : valeur » pour les réglages du brief.
 */
export function tryParseSettingLine(line, settings) {
  const m = String(line || '').match(/^([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ\s'’-]{1,30}?)\s*[:—–]\s*(.+)$/);
  if (!m) return false;
  const key = normalizeText(m[1]).replace(/\s+/g, ' ').trim();
  const val = m[2].trim();
  if (!val) return false;

  if (key === 'signature' || key === 'auteur') {
    settings.author = val;
    return true;
  }
  if (key === 'public' || key === 'public cible' || key === 'audience' || key === 'cible') {
    const found = AUDIENCES.find(a => normalizeText(val).includes(normalizeText(a.id)));
    settings.audience = found ? found.id : val;
    settings.audienceRaw = val;
    return true;
  }
  if (key === 'format') {
    settings.format = /16\s*[:x\/]\s*9|paysage/i.test(val) ? '16:9' : '4:5';
    return true;
  }
  if (key === 'ton' || key === 'tonalite') {
    const t = mapToneFromText(val);
    if (t) settings.tone = t;
    return true;
  }
  if (key === 'objectif' || key === 'but') {
    const o = mapObjectiveFromText(val);
    if (o) settings.objective = o;
    return true;
  }
  if (key === 'direction artistique' || key === 'da' || key === 'univers' || key === 'univers graphique') {
    settings.artDirection = val;
    const u = mapUniverseFromText(val);
    if (u) settings.universeId = u;
    return true;
  }
  if (key === 'style' || key === 'style visuel') {
    settings.style = val;
    const u = mapUniverseFromText(val);
    if (u && !settings.universeId) settings.universeId = u;
    return true;
  }
  if (key === 'couleurs' || key === 'couleur' || key === 'palette' || key === 'theme visuel') {
    settings.colors = val;
    return true;
  }
  if (key === 'pages' || key === 'nombre de pages') {
    const num = val.match(/^(\d{1,2})\b/);
    if (num) settings.pageCount = Number(num[1]);
    return true;
  }
  if (key === 'sujet' || key === 'theme') {
    settings.theme = val;
    return true;
  }
  return false;
}

export function isGenericRoleLabel(label) {
  const raw = normalizeText(label).replace(/[’'`".,;:!?()[\]{}«»—–]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return true;
  const words = raw.split(' ').filter(Boolean);
  if (words.length > 5) return false;
  return GENERIC_LABEL_STEMS.some(stem => {
    if (raw === stem) return true;
    const re = new RegExp(`(?:^|\\s)${stem.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
    return re.test(raw);
  });
}

/**
 * Retire toute phrase impérative adressée au designer (Représente, Montre, Illustre, Utilise, Mets, Ajoute, Fais, Visualise, Schématise)
 * et la renvoie dans visualDirective.
 */
export function extractVisualDirectives(text) {
  const raw = String(text || '').trim();
  if (!raw) return { cleanText: '', visualDirective: '' };
  const sentences = raw.match(/[^.!?]+(?:[.!?]+|$)/g) || [raw];
  const kept = [];
  const directives = [];
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (VISUAL_DIRECTIVE_START_RE.test(trimmed)) {
      directives.push(trimmed);
    } else {
      kept.push(trimmed);
    }
  }
  return {
    cleanText: kept.join(' ').trim(),
    visualDirective: directives.join(' ').trim()
  };
}

function splitFirstSentence(text) {
  const raw = String(text || '').trim();
  if (!raw) return { first: '', rest: '' };
  const m = raw.match(/^(.+?[.!?])(?:\s+([\s\S]+))?$/);
  if (!m) return { first: raw, rest: '' };
  return { first: m[1].trim(), rest: (m[2] || '').trim() };
}

/**
 * Découpe l'en-tête d'une ligne de plan :
 * « Étiquette : contenu », « Étiquette ? contenu » ou « Étiquette. contenu »
 */
function splitPlanHeader(header) {
  const raw = String(header || '').trim();
  if (!raw) return { label: '', inlineContent: '' };

  // 1. « Étiquette : contenu »
  const colonIdx = raw.indexOf(':');
  if (colonIdx > 0 && colonIdx < raw.length - 1) {
    return {
      label: raw.slice(0, colonIdx).trim(),
      inlineContent: raw.slice(colonIdx + 1).trim()
    };
  }

  // 2. « Étiquette ? contenu » (ex: « Comment fonctionne un agent ? Observer, planifier, agir, vérifier. »)
  const qIdx = raw.indexOf('?');
  if (qIdx > 0 && qIdx < raw.length - 1) {
    return {
      label: raw.slice(0, qIdx + 1).trim(),
      inlineContent: raw.slice(qIdx + 1).trim()
    };
  }

  // 3. « Étiquette. contenu » (uniquement si l'étiquette avant le point est courte <= 6 mots)
  const dotIdx = raw.indexOf('.');
  if (dotIdx > 0 && dotIdx < raw.length - 1) {
    const before = raw.slice(0, dotIdx).trim();
    const after = raw.slice(dotIdx + 1).trim();
    if (before.split(/\s+/).length <= 6 && after.length >= 6) {
      return { label: before, inlineContent: after };
    }
  }

  return { label: raw, inlineContent: '' };
}

/**
 * Parse un brief complet et renvoie { settings, plan, contentLines }.
 */
export function parseBrief(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  const settings = {
    pageCount: null,
    audience: null,
    audienceRaw: null,
    universeId: null,
    artDirection: null,
    colors: null,
    style: null,
    format: null,
    tone: null,
    objective: null,
    author: null,
    theme: null
  };

  const contentLines = [];
  const rawPages = [];
  let currentPage = null;

  for (const line of lines) {
    // 1. Ligne de plan : Page N — ... / Slide N : ...
    const pageMatch = line.match(/^(?:page|slide|diapo|vue)\s*(\d{1,2})\s*(?:[—–:\-\.]\s*(.*))?$/i);
    if (pageMatch) {
      currentPage = {
        num: Number(pageMatch[1]),
        header: (pageMatch[2] || '').trim(),
        details: []
      };
      rawPages.push(currentPage);
      continue;
    }

    // 2. Ligne de réglage « Mot-clé : valeur » — interceptée partout
    if (tryParseSettingLine(line, settings)) {
      continue;
    }

    // 3. Première ligne impérative (« Crée… », « Fais… », « Prépare… ») hors plan
    if (!currentPage) {
      if (/^(?:cr[eé]e[rz]?|fais|faites|g[eé]n[eè]re[rz]?|r[eé]dige[rz]?|pr[eé]pare[rz]?|construis)\b/i.test(line)) {
        const numM = line.match(/\b(\d{1,2})\s*(?:pages?|slides?|vues?|diapos?)\b/i);
        if (numM) settings.pageCount = Number(numM[1]);
        if (/16\s*[:x\/]\s*9|paysage|pr[eé]sentation/i.test(line)) settings.format = '16:9';
        else if (/4\s*[:x\/]\s*5|portrait|carrousel|linkedin/i.test(line)) settings.format = '4:5';
        const topicM = line.match(/\bsur\s+(.+?)(?:\s+de\s+\d+\s+pages?|\s+en\s+\d+\s+pages?|$)/i);
        if (topicM && !settings.theme) settings.theme = topicM[1].replace(/[.!?]+$/, '').trim();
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

  // Brief écrit d'un seul bloc (un ou deux paragraphes, sans retours à la ligne) : une idée par phrase,
  // sinon le titre est tronqué et répété sur plusieurs slides. Les fragments courts restent avec la phrase
  // précédente (« Aujourd'hui : 4 h. Demain : 15 min. » reste une seule idée).
  if (!rawPages.length && contentLines.length && contentLines.length <= 2 && contentLines.some(l => l.length > 110 || (l.length > 60 && /[.!?…]\s+\S/.test(l)))) {
    const split = [];
    for (const l of contentLines) {
      // Abréviations protégées (« M. Dupont », « p. ex. », « Dr. ») : jamais de coupure après elles
      const ABBR = /(?:^|\s)(?:M|Mme|Mlle|MM|Dr|Pr|Me|St|Ste|cf|env|etc|ex|p|n°|vol|art|fig|av|apr|J\.-C)\.$/u;
      const raw = l.length > 60 ? l.split(/(?<=[.!?…])\s+(?=[«"“]?[A-ZÀ-ÖØ-Þ0-9])/u) : [l];
      const parts = [];
      for (const r of raw) { if (parts.length && ABBR.test(parts[parts.length - 1])) parts[parts.length - 1] += ` ${r}`; else parts.push(r); }
      for (const part of parts) {
        const t = part.trim();
        if (!t) continue;
        if (split.length && t.length < 35 && split[split.length - 1].length < 35) split[split.length - 1] += ` ${t}`;
        else split.push(t);
      }
    }
    // Phrase très longue (une seule phrase à virgules) : une idée par proposition, d'après les connecteurs
    // (« alors que », « donc », « grâce à », « avec pour objectif »…) ; aucun mot ajouté hors étiquettes de rôle.
    const CONNECT = /,?\s+(alors que|tandis que|donc|grâce à|grâce aux|afin de|avec pour objectif|avec l'objectif|avec l’objectif|pour que|mais|car)\s+/i;
    const LABEL = { 'grâce à': 'Les leviers : ', 'grâce aux': 'Les leviers : ' };
    const cap = t => t.charAt(0).toLocaleUpperCase('fr-FR') + t.slice(1);
    const clauses = [];
    for (const item of split) {
      if (item.length <= 90) { clauses.push(item); continue; }
      let rest = item;
      let label = '';
      for (let guard = 0; guard < 8; guard++) {
        const m = rest.match(CONNECT);
        if (!m || m.index < 25 || rest.length - m.index - m[0].length < 20) { clauses.push(label + cap(rest.replace(/^[,;\s]+/, ''))); break; }
        clauses.push(label + cap(rest.slice(0, m.index).replace(/^[,;\s]+/, '')));
        label = LABEL[m[1].toLowerCase()] || '';
        rest = rest.slice(m.index + m[0].length);
      }
    }
    const finalLines = clauses.map(t => t.replace(/\s*[.;,]\s*$/, t.endsWith('?') ? '?' : '.').replace(/\.\.$/, '.'));
    if (finalLines.length > contentLines.length) contentLines.splice(0, contentLines.length, ...finalLines);
  }

  // Résoudre chaque entrée du plan selon les règles A.2 & A.3
  const plan = rawPages.map((p, idx) => {
    const { label, inlineContent } = splitPlanHeader(p.header);
    const detailLines = [];
    const bullets = [];
    const chartLines = [];
    let leftCol = '';
    let rightCol = '';
    let quote = '';
    const directives = [];

    const ingestText = rawStr => {
      const { cleanText, visualDirective } = extractVisualDirectives(rawStr);
      if (visualDirective) directives.push(visualDirective);
      return cleanText;
    };

    const cleanInline = ingestText(inlineContent);

    for (const dLine of p.details) {
      const cleaned = ingestText(dLine);
      if (!cleaned) continue;

      const leftM = cleaned.match(/^(?:avant|gauche|sans|option\s*a)\s*[:—–-]\s*(.+)$/i);
      if (leftM) { leftCol = leftM[1].trim(); continue; }
      const rightM = cleaned.match(/^(?:apr[eè]s|droite|avec|option\s*b)\s*[:—–-]\s*(.+)$/i);
      if (rightM) { rightCol = rightM[1].trim(); continue; }

      const bulletM = cleaned.match(/^(?:[-•*–—]|\d+[.)])\s+(.+)$/);
      if (bulletM) {
        const item = bulletM[1].trim();
        const chartM = item.match(/^([^:|]{2,24})\s*[:=]\s*(\d+(?:[.,]\d+)?(?:\s*\|\s*\d+(?:[.,]\d+)?)?)\s*%?$/);
        if (chartM) chartLines.push(`${chartM[1].trim()} : ${chartM[2].trim()}`);
        else bullets.push(item);
        continue;
      }

      const chartM = cleaned.match(/^([^:|]{2,24})\s*[:=]\s*(\d+(?:[.,]\d+)?(?:\s*\|\s*\d+(?:[.,]\d+)?)?)\s*%?$/);
      if (chartM) {
        chartLines.push(`${chartM[1].trim()} : ${chartM[2].trim()}`);
        continue;
      }

      if (/^[«"].+[»"]$/.test(cleaned)) {
        quote = cleaned.replace(/^[«"]|[»"]$/g, '').trim();
        continue;
      }

      detailLines.push(cleaned);
    }

    const fullContent = [cleanInline, ...detailLines].filter(Boolean).join(' ').trim();
    const { first: firstSent, rest: restSent } = splitFirstSentence(fullContent);
    const labelIsGeneric = isGenericRoleLabel(label);
    const contentStartsWithQuestion = /\?$/.test(firstSent);
    const firstWordCount = firstSent ? firstSent.split(/\s+/).filter(Boolean).length : 0;

    let title = '';
    let caption = '';
    let roleLabel = labelIsGeneric ? label : '';

    if (labelIsGeneric) {
      // Règle A.2.3 : jamais une étiquette générique comme titre
      if (firstSent) {
        title = firstSent;
        caption = restSent;
      } else if (quote) {
        title = `« ${quote} »`;
        caption = '';
      } else {
        title = bullets[0] || `Page ${p.num || idx + 1}`;
        caption = '';
      }
    } else if (cleanInline && contentStartsWithQuestion && !/\?/.test(label) && firstWordCount <= 14) {
      // Règle A.2.1 : contenu inline commence par une question d'accroche <= 14 mots
      title = firstSent;
      caption = restSent;
    } else {
      // Règle A.2.2 : l'étiquette est un titre-message (« L'IA qui agit », « Les limites »)
      title = label;
      caption = fullContent;
    }

    if (isDuplicateCaption(title, caption)) caption = '';
    // Contenu repris après « Étiquette : » : la légende devient une phrase autonome (majuscule initiale).
    if (caption && /^\p{Ll}/u.test(caption)) caption = caption.charAt(0).toLocaleUpperCase('fr-FR') + caption.slice(1);

    return {
      num: p.num || idx + 1,
      title,
      caption,
      roleLabel,
      visualDirective: directives.join(' ').trim(),
      bullets,
      chartLines,
      leftCol,
      rightCol,
      quote
    };
  });

  return {
    settings,
    params: settings, // compatibilité descendante
    plan,
    pages: plan,      // compatibilité descendante
    contentLines
  };
}
