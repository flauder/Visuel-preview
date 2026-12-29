/* Texte d'un PDF → structure (titres, intertitres, paragraphes, puces) → brief clair.
 * Heuristiques locales uniquement : taille de police pour la hiérarchie, motifs pour les puces
 * et les chiffres. Rien n'est inventé : chaque phrase et chaque chiffre du brief vient du PDF. */

const BULLET_RE = /^\s*(?:[•·▪◦‣●○■□►▸✓✔➢➤→]|[-–—*](?=\s)|\(?\d{1,2}[.)](?=\s)|[a-z]\)(?=\s))\s*/;
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Regroupe les fragments de texte en lignes.
 * @param {{str:string,x:number,y:number,size:number,bold?:boolean,w?:number}[]} items y croissant vers le bas
 */
export function groupLines(items) {
  const list = (items || []).filter(it => it && typeof it.str === 'string' && it.str.length && Number.isFinite(it.y));
  list.sort((a, b) => (Math.abs(a.y - b.y) <= Math.max(a.size, b.size) * 0.45 ? a.x - b.x : a.y - b.y));
  const lines = [];
  for (const it of list) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(last.size, it.size) * 0.45) {
      const gap = it.x - last.xEnd;
      const needSpace = gap > it.size * 0.12 && !/\s$/.test(last.text) && !/^\s/.test(it.str);
      last.text += (needSpace ? ' ' : '') + it.str;
      last.xEnd = it.x + (it.w || it.str.length * it.size * 0.5);
      last.chars.push([it.str.trim().length, it.size, !!it.bold]);
    } else {
      lines.push({ text: it.str, x: it.x, y: it.y, xEnd: it.x + (it.w || it.str.length * it.size * 0.5), size: it.size, chars: [[it.str.trim().length, it.size, !!it.bold]] });
    }
  }
  return lines.map(l => {
    const total = l.chars.reduce((a, c) => a + c[0], 0) || 1;
    const size = l.chars.reduce((a, c) => a + c[0] * c[1], 0) / total;
    const boldShare = l.chars.reduce((a, c) => a + (c[2] ? c[0] : 0), 0) / total;
    return { text: l.text.replace(/\s+/g, ' ').trim(), x: l.x, y: l.y, size: Math.round(size * 10) / 10, bold: boldShare > 0.6 };
  }).filter(l => l.text);
}

/** Taille du corps de texte : médiane pondérée par le nombre de caractères. */
export function bodySize(lines) {
  const arr = [];
  for (const l of lines) arr.push([l.size, l.text.length]);
  arr.sort((a, b) => a[0] - b[0]);
  const total = arr.reduce((a, b) => a + b[1], 0);
  let acc = 0;
  for (const [s, n] of arr) { acc += n; if (acc >= total / 2) return s; }
  return arr.length ? arr[arr.length - 1][0] : 11;
}

function isHeadingLine(l, body) {
  const t = l.text;
  if (t.length > 110 || t.length < 2) return false;
  if (/^\d+$/.test(t)) return false; // numéro de page
  if (BULLET_RE.test(t) && !/^\d{1,2}[.)]\s+\p{Lu}/u.test(t)) return false;
  if (l.size >= body * 1.25) return true;
  if (l.bold && l.size >= body * 1.02 && !/[.;,]$/.test(t) && t.length <= 90) return true;
  return false;
}

/**
 * Structure d'un document : titre, sections (intertitre + blocs), puces.
 * @param {{lines?:Array, items?:Array}[]} pages
 */
export function structurePdf(pages, { metaTitle = '' } = {}) {
  const pageLines = pages.map(p => (p.lines ? p.lines : groupLines(p.items || [])));
  // Lignes répétées en haut ou en bas de plusieurs pages : en-têtes et pieds de page
  const counts = new Map();
  pageLines.forEach(lines => new Set(lines.map(l => fold(l.text).replace(/\d+/g, '#'))).forEach(k => counts.set(k, (counts.get(k) || 0) + 1)));
  const repeated = k => pages.length >= 3 && (counts.get(k) || 0) >= Math.ceil(pages.length * 0.6);
  const all = pageLines.flatMap((lines, pi) => lines.filter(l => !repeated(fold(l.text).replace(/\d+/g, '#'))).map(l => ({ ...l, page: pi })));
  const body = bodySize(all);
  const sizes = all.filter(l => isHeadingLine(l, body)).map(l => l.size);
  const maxSize = sizes.length ? Math.max(...sizes) : 0;

  let title = '';
  const sections = [];
  let cur = { heading: '', level: 0, blocks: [], page: 0 };
  let para = null;
  let prev = null;
  const flushPara = () => { if (para && para.text.trim()) cur.blocks.push(para); para = null; };
  const pushSection = () => { flushPara(); if (cur.heading || cur.blocks.length) sections.push(cur); };

  for (const l of all) {
    if (isHeadingLine(l, body)) {
      // Titre du document : la plus grande ligne de la première page où il apparaît
      if (!title && l.size >= maxSize - 0.5 && l.page <= 1) {
        if (prev && prev.kind === 'title' && Math.abs(prev.size - l.size) < 0.6 && l.y - prev.y < l.size * 1.8) {
          title += ` ${l.text}`;
        } else if (!sections.length && !cur.blocks.length && !cur.heading) {
          title = l.text;
          prev = { kind: 'title', size: l.size, y: l.y, page: l.page };
          continue;
        }
        if (prev?.kind === 'title') { prev.y = l.y; continue; }
      }
      // Intertitre sur deux lignes
      if (prev && prev.kind === 'heading' && prev.page === l.page && Math.abs(prev.size - l.size) < 0.6 && l.y - prev.y < l.size * 1.8) {
        cur.heading += ` ${l.text}`;
        prev.y = l.y;
        continue;
      }
      pushSection();
      cur = { heading: l.text, level: l.size >= body * 1.6 ? 1 : 2, blocks: [], page: l.page };
      prev = { kind: 'heading', size: l.size, y: l.y, page: l.page };
      continue;
    }
    const bullet = BULLET_RE.test(l.text);
    const lineGap = prev && prev.page === l.page ? l.y - prev.y : Infinity;
    const newPara = !para || bullet || lineGap > l.size * 1.9 || prev?.kind !== 'text' || l.page !== prev.page && /[.!?:]$/.test(para.text);
    if (newPara) {
      flushPara();
      para = { type: bullet ? 'bullet' : 'para', text: bullet ? l.text.replace(BULLET_RE, '') : l.text };
    } else if (/[a-zà-ÿ]-$/.test(para.text) && /^\p{Ll}/u.test(l.text)) {
      para.text = para.text.slice(0, -1) + l.text; // césure
    } else {
      para.text += ` ${l.text}`;
    }
    prev = { kind: 'text', size: l.size, y: l.y, page: l.page };
  }
  pushSection();
  if (!title) title = String(metaTitle || '').trim() || sections.find(s => s.heading)?.heading || '';
  return { title: title.trim(), sections, bodySize: body };
}

/* ---------- Phrases et chiffres ---------- */

export function splitSentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])\s+(?=[«"“]?\p{Lu}|\d)/u)
    .map(s => s.trim())
    .filter(s => s.length > 1);
}

const NUM = String.raw`[+\-−]?\d{1,3}(?:[\s\u00A0\u202F.]\d{3})*(?:[.,]\d+)?|[+\-−]?\d+(?:[.,]\d+)?`;
const FIGURE_RES = [
  { kind: 'pourcentage', re: new RegExp(String.raw`(?:${NUM})\s?%`, 'g') },
  { kind: 'montant', re: new RegExp(String.raw`(?:${NUM})\s?(?:k€|M€|Md€|€|euros?\b|millions? d['’]euros|milliards? d['’]euros|K€)`, 'gi') },
  { kind: 'montant', re: new RegExp(String.raw`€\s?(?:${NUM})`, 'g') },
  { kind: 'évolution', re: new RegExp(String.raw`(?:multipli[ée]e?s? par|divis[ée]e?s? par|x)\s?\d+(?:[.,]\d+)?\b`, 'gi') },
  { kind: 'durée', re: new RegExp(String.raw`(?:${NUM})\s?(?:minutes?|min\b|heures?|h\b|jours?|semaines?|mois|ans?|années?)`, 'gi') },
  { kind: 'date', re: /\b\d{1,2}(?:er)?\s+(?:janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)\s+(?:19|20)\d{2}\b/gi },
  { kind: 'date', re: /\b(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+(?:19|20)\d{2}\b/gi },
  { kind: 'date', re: /\b\d{1,2}\/\d{1,2}\/(?:19|20)\d{2}\b/g },
  { kind: 'nombre', re: new RegExp(String.raw`(?<![\w,.])(?:${NUM})\s(?:clients?|entreprises?|PME|personnes?|salariés?|collaborateurs?|utilisateurs?|sites?|projets?|agents?|commandes?|ventes?|leads?|dossiers?|e-mails?|emails?|appels?)\b`, 'gi') }
];

/** Chiffres d'une phrase avec leur nature (%, €, durée, date, évolution, effectif). */
export function findFigures(sentence) {
  const out = [];
  const taken = [];
  for (const { kind, re } of FIGURE_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(sentence))) {
      const a = m.index, b = a + m[0].length;
      if (taken.some(([x, y]) => a < y && b > x)) continue;
      taken.push([a, b]);
      out.push({ value: m[0].replace(/\s+/g, ' ').trim(), kind, index: a });
    }
  }
  return out.sort((x, y) => x.index - y.index);
}

/** Proposition (entre virgules ou points-virgules) qui porte le chiffre, pour un libellé court et fidèle. */
function clauseAround(sentence, index) {
  const parts = [];
  let start = 0;
  const re = /[;:]\s|,\s(?=(?:et|mais|soit|contre|alors|tandis)\b)/g;
  let m;
  while ((m = re.exec(sentence))) { parts.push([start, m.index]); start = m.index + m[0].length; }
  parts.push([start, sentence.length]);
  const [a, b] = parts.find(([x, y]) => index >= x && index < y) || [0, sentence.length];
  let c = sentence.slice(a, b).trim().replace(/[.;,:]$/, '');
  if (c.length < 18) c = sentence.replace(/[.;]$/, '');
  return c.charAt(0).toLocaleUpperCase('fr-FR') + c.slice(1);
}

const STRONG_WORDS = /\b(permet|permettent|reduit|reduisent|augmente|augmentent|gagne|gagnent|atteint|atteignent|double|divise|essentiel|cle|cles|prioritaire|doit|doivent|obligatoire|resultat|retour sur investissement|economis|ameliore|accelere|libere|transforme|recommand|objectif|enjeu|impact)/;

/** Score d'une phrase « forte » : chiffre, verbe d'action, longueur lisible. */
export function scoreSentence(s, { first = false } = {}) {
  const len = s.length;
  let score = 0;
  if (findFigures(s).length) score += 2;
  if (STRONG_WORDS.test(fold(s))) score += 1;
  if (len >= 40 && len <= 190) score += 1;
  if (len > 260) score -= 2;
  if (len < 25) score -= 1;
  if (first) score += 0.5;
  if (/^(voir|source|figure|tableau|page)\b/i.test(s)) score -= 3;
  if (/\?$/.test(s)) score -= 0.5;
  return score;
}

const CONCLUSION_RE = /\b(conclusion|en resume|resume|synthese|a retenir|pour conclure|en bref|cles a retenir|recommandations?|perspectives)\b/;

/**
 * Brief clair et vérifiable : titre, 5 à 8 idées clés, chiffres présents avec leur libellé, conclusion.
 * Format « Page N — … » compris par le moteur local.
 */
export function buildPdfBrief(doc, { fileName = '' } = {}) {
  const sections = (doc?.sections || []).map(sec => {
    const sentences = [];
    sec.blocks.forEach((b, bi) => {
      if (b.type === 'bullet') sentences.push({ text: b.text.replace(/\s+/g, ' ').trim(), bullet: true, first: bi === 0 });
      else splitSentences(b.text).forEach((t, k) => sentences.push({ text: t, bullet: false, first: bi === 0 && k === 0 }));
    });
    return { heading: sec.heading, sentences, bullets: sec.blocks.filter(b => b.type === 'bullet').map(b => b.text.trim()) };
  });
  const title = (doc?.title || fileName.replace(/\.pdf$/i, '') || 'Document importé').replace(/\s+/g, ' ').trim();

  // Conclusion : section dédiée, sinon dernière phrase forte du document
  let conclusionIdx = -1;
  for (let i = sections.length - 1; i >= 0; i--) if (CONCLUSION_RE.test(fold(sections[i].heading))) { conclusionIdx = i; break; }
  const best = list => list.map(s => ({ ...s, score: scoreSentence(s.text, s) })).sort((a, b) => b.score - a.score)[0];

  // Idées : la meilleure phrase de chaque section (dans l'ordre du document)
  const ideas = [];
  const used = new Set();
  sections.forEach((sec, i) => {
    if (i === conclusionIdx) return;
    const cand = best(sec.sentences.filter(s => !s.bullet || sec.bullets.length < 2));
    if (sec.bullets.length >= 2) {
      // Section à puces : les puces sont l'idée ; la phrase d'introduction (si elle les précède) sert de chapô
      const intro = cand && cand.first && !cand.bullet ? cand.text : '';
      ideas.push({ heading: sec.heading, text: intro, bullets: sec.bullets.slice(0, 5), score: 2 + (intro ? 0.5 : 0), order: i });
      sec.bullets.forEach(b => used.add(b));
      if (intro) used.add(intro);
      return;
    }
    if (cand && cand.score >= 0) {
      ideas.push({ heading: sec.heading, text: cand.text, bullets: [], score: cand.score, order: i });
      used.add(cand.text);
    }
  });
  // Pas assez de sections : phrases fortes supplémentaires
  if (ideas.length < 5) {
    const pool = [];
    sections.forEach((sec, i) => { if (i !== conclusionIdx) sec.sentences.forEach((s, k) => { if (!used.has(s.text) && !s.bullet) pool.push({ ...s, order: i + k / 100, heading: '' }); }); });
    pool.map(s => ({ ...s, score: scoreSentence(s.text, s) })).filter(s => s.score >= 2).sort((a, b) => b.score - a.score)
      .slice(0, 5 - ideas.length).forEach(s => { ideas.push({ heading: '', text: s.text, bullets: [], score: s.score, order: s.order }); used.add(s.text); });
  }
  // Trop d'idées : on garde les 8 plus fortes, dans l'ordre du document
  const kept = ideas.sort((a, b) => b.score - a.score).slice(0, 8).sort((a, b) => a.order - b.order);

  // Chiffres présents dans le document, avec leur libellé
  const figures = [];
  const seen = new Set();
  sections.forEach(sec => sec.sentences.forEach(s => {
    for (const f of findFigures(s.text)) {
      if (f.kind === 'date' && figures.filter(x => x.kind === 'date').length >= 2) continue;
      const key = `${f.value}|${fold(s.text).slice(0, 40)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      figures.push({ value: f.value, kind: f.kind, label: clauseAround(s.text, f.index), sentence: s.text });
    }
  }));
  const rank = { pourcentage: 0, montant: 0, évolution: 1, durée: 2, nombre: 3, date: 4 };
  const topFigures = figures.map((f, i) => ({ ...f, i })).sort((a, b) => rank[a.kind] - rank[b.kind] || a.i - b.i).slice(0, 8).sort((a, b) => a.i - b.i);

  let conclusion = '';
  if (conclusionIdx >= 0) conclusion = best(sections[conclusionIdx].sentences)?.text || '';
  if (!conclusion) {
    const tail = sections.slice(-2).flatMap(s => s.sentences).filter(s => !used.has(s.text));
    conclusion = tail.length ? best(tail)?.text || '' : '';
  }

  // Introduction : la première idée sert de chapô à la couverture si elle n'a pas d'intertitre
  const lines = [`Sujet : ${title}`];
  let n = 1;
  const intro = kept.length && !kept[0].heading ? kept.shift() : null;
  lines.push(`Page ${n++} — ${planHeading(title)}`);
  if (intro) lines.push(intro.text);
  for (const idea of kept) {
    const head = planHeading(idea.heading || shortHead(idea.text));
    lines.push(`Page ${n++} — ${head}`);
    const bare = t => fold(t).replace(/[.!?…\s]+$/, '');
    if (idea.text && bare(idea.text) !== bare(head)) lines.push(idea.text);
    idea.bullets.forEach(b => lines.push(`- ${b}`));
  }
  if (topFigures.length >= 2) {
    lines.push(`Page ${n++} — Les chiffres clés`);
    topFigures.slice(0, 6).forEach(f => lines.push(`- ${f.value} | ${f.label}`));
  }
  if (conclusion) {
    lines.push(`Page ${n++} — Conclusion`);
    lines.push(conclusion);
  }
  return {
    text: lines.join('\n'),
    title,
    ideas: kept.length + (intro ? 1 : 0),
    figures: topFigures,
    allFigures: figures,
    conclusion,
    sections: sections.length
  };
}

/** Intertitre sûr pour la grammaire « Page N — … » : sans numérotation ; « : » devient une virgule (sinon le moteur coupe le titre). */
function planHeading(h) {
  return String(h || '').replace(/^\s*(?:\d+(?:\.\d+)*[.)]?|[IVX]+\.)\s+/, '').replace(/\s*:\s*/g, ', ').replace(/\s+/g, ' ').trim();
}

function shortHead(text) {
  const words = String(text).replace(/[.!?…]+$/, '').split(/\s+/);
  return words.length <= 9 ? words.join(' ') : `${words.slice(0, 8).join(' ')}…`;
}
