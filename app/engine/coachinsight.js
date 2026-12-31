/* Coach oral — analyses locales du fond et de la voix (zéro DOM, zéro réseau, testable sous Node).
 * 1. Contrôle du message : ce qui a été dit est comparé au contenu réel de la slide.
 * 2. Analyse de la voix : à partir du volume mesuré par le micro (aucune transcription nécessaire).
 * 3. Fiche orateur, plan de répétition ciblée et comparaison avant / après.
 * Aucun chiffre inventé : tout vient de la slide, de la transcription ou des mesures du micro.
 */

const STOP = new Set(('alors aussi autre autres avant avec avoir bien cela celle celles celui cette ceux chaque comme comment dans depuis donc elle elles encore entre être fait faire font leur leurs lorsque mais même moins notre nous ont parce pendant peut plus pour pourquoi quand quel quelle quelles quels sans selon sont sous tout toute toutes tous très vers votre vous était étaient sera seront cest quil quils quelles cela ceci voici voilà afin ainsi assez beaucoup chez ici juste lors puis rien sinon tant tellement toujours trop vraiment déjà etc').split(' '));

const NUM_WORDS = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40,
  cinquante: 50, soixante: 60, cent: 100, mille: 1000
};

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');
}

function stem(w) { return w.length > 5 ? w.slice(0, 5) : w; }

/** Texte de contenu d'une slide (titre, conclusion, colonnes, piliers, étapes, citation). */
export function slideContentText(slide = {}) {
  const parts = [slide.title, slide.caption, slide.quote, slide.leftCol, slide.rightCol];
  for (const k of ['pillars', 'cycleSteps', 'timeline', 'steps']) {
    if (Array.isArray(slide[k])) parts.push(...slide[k].map(x => (typeof x === 'string' ? x : [x?.title, x?.label, x?.desc, x?.text].filter(Boolean).join(' '))));
  }
  return parts.filter(Boolean).map(String).join(' \n ').replace(/\s*\|\s*/g, ' ');
}

/** Chiffres réellement présents sur la slide, avec leur unité. */
export function extractFigures(text) {
  const out = [];
  const seen = new Set();
  const re = /([+−-]?\d{1,3}(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?|[+−-]?\d+(?:[.,]\d+)?)\s*(%|k€|m€|md€|€|\$|£|min(?:utes?)?|h(?:eures?)?|jours?|semaines?|mois|ans?|x|pts?|points?)?/gi;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const raw = m[0].trim();
    const value = Number(m[1].replace(/[ \u00a0\u202f]/g, '').replace('−', '-').replace(',', '.'));
    if (!Number.isFinite(value)) continue;
    // Les années seules (1900–2100) et les numéros d'ordre très courts sans unité restent des chiffres à citer
    const key = `${Math.abs(value)}|${(m[2] || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ raw, value: Math.abs(value), unit: (m[2] || '').toLowerCase() });
  }
  return out.slice(0, 6);
}

/** Nombres prononcés dans une transcription (chiffres écrits ou mots simples). */
export function spokenNumbers(transcript) {
  const t = norm(transcript);
  const nums = new Set();
  for (const m of t.matchAll(/\d+(?:[ ,.]\d+)*/g)) {
    const compact = m[0].replace(/ (?=\d{3}\b)/g, '');
    const v = Number(compact.replace(/ /g, '').replace(',', '.'));
    if (Number.isFinite(v)) nums.add(Math.abs(v));
    // « 1,5 » peut être transcrit « 1 virgule 5 » : on garde aussi la partie entière
    const intPart = Number(compact.split(/[ ,.]/)[0]);
    if (Number.isFinite(intPart)) nums.add(intPart);
  }
  const words = t.split(/[^a-z]+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w in NUM_WORDS) {
      let v = NUM_WORDS[w];
      const next = words[i + 1];
      if (v >= 20 && v < 100 && next in NUM_WORDS && NUM_WORDS[next] < 10) v += NUM_WORDS[next];
      if (next === 'cent' && v < 10) v *= 100;
      if (next === 'mille' && v < 1000) v *= 1000;
      nums.add(v);
    }
  }
  return nums;
}

/** Mots porteurs du message (titre et conclusion), sans mots outils. */
export function keyTerms(text, max = 8) {
  const words = norm(text).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));
  const seen = new Set();
  const out = [];
  for (const w of words) {
    const s = stem(w);
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(w);
    if (out.length >= max) break;
  }
  return out;
}

/** Contrôle du message d'une slide : chiffres cités, mots clés repris, message passé ou non. */
export function checkCoverage(slide = {}, transcript = '') {
  const said = norm(transcript);
  // On ne juge le message que sur un vrai passage (12 mots) : en dessous, pas de verdict
  const hasSpeech = said.trim().split(/\s+/).filter(Boolean).length >= 12;
  const figures = extractFigures([slide.title, slide.caption, slide.leftCol, slide.rightCol, ...(Array.isArray(slide.pillars) ? slide.pillars : [])].filter(Boolean).join(' '));
  const nums = spokenNumbers(transcript);
  const figuresSaid = figures.filter(f => nums.has(f.value));
  const figuresMissed = figures.filter(f => !nums.has(f.value));
  const titleTerms = keyTerms(slide.title || '', 6);
  const allTerms = keyTerms(slideContentText(slide), 10);
  const hit = w => said.includes(stem(w));
  const titleHit = titleTerms.filter(hit);
  const termsSaid = allTerms.filter(hit);
  const termsMissed = allTerms.filter(w => !hit(w));
  // Tolérant aux reformulations et aux erreurs de transcription : 1 mot clé du titre suffit sur un titre court
  const need = titleTerms.length <= 3 ? 1 : Math.ceil(titleTerms.length * 0.4);
  const messageCovered = !hasSpeech ? false : titleTerms.length === 0 ? true : titleHit.length >= need;
  const parts = [];
  if (titleTerms.length) parts.push(titleHit.length / titleTerms.length);
  if (allTerms.length) parts.push(termsSaid.length / allTerms.length);
  if (figures.length) parts.push(figuresSaid.length / figures.length);
  const coverage = !hasSpeech ? 0 : parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : 100;
  return {
    hasSpeech, coverage, messageCovered,
    figures: figures.map(f => f.raw), figuresSaid: figuresSaid.map(f => f.raw), figuresMissed: figuresMissed.map(f => f.raw),
    termsSaid, termsMissed: termsMissed.slice(0, 5)
  };
}

/* ---------- Voix (volume mesuré par le micro) ---------- */

export const VOICE_FPS = 20;

/** Analyse du volume (RMS 0–1 échantillonné à fps images/s). null si trop peu de mesures. */
export function analyzeVoice(frames = [], fps = VOICE_FPS) {
  const rms = (Array.isArray(frames) ? frames : []).map(Number).filter(v => Number.isFinite(v) && v >= 0);
  if (rms.length < fps * 2) return null;
  const db = rms.map(v => 20 * Math.log10(v + 1e-6));
  const sorted = [...db].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.1)];
  const thr = Math.max(Math.min(noise + 9, -35), -55);
  const speech = db.map(v => v > thr);
  const speechFrames = speech.filter(Boolean).length;
  if (speechFrames < fps) return { speechSec: Math.round(speechFrames / fps), pauses: 0, longPauses: 0, longestSilenceSec: 0, pausesPerMin: 0, variationDb: null, levelDb: null, expressiveness: 'none', level: 'none' };
  const first = speech.indexOf(true);
  const last = speech.lastIndexOf(true);
  let pauses = 0, longPauses = 0, longest = 0, run = 0;
  for (let i = first; i <= last; i++) {
    if (!speech[i]) { run++; continue; }
    if (run > 0) {
      const sec = run / fps;
      if (sec >= 0.5) pauses++;
      if (sec >= 2) longPauses++;
      if (sec > longest) longest = sec;
      run = 0;
    }
  }
  const sDb = db.filter((_, i) => speech[i]);
  const mean = sDb.reduce((a, b) => a + b, 0) / sDb.length;
  const sd = Math.sqrt(sDb.reduce((a, b) => a + (b - mean) ** 2, 0) / sDb.length);
  const speechSec = speechFrames / fps;
  const spanMin = Math.max((last - first + 1) / fps / 60, 1 / 60);
  const variationDb = Math.round(sd * 10) / 10;
  return {
    speechSec: Math.round(speechSec),
    pauses, longPauses,
    longestSilenceSec: Math.round(longest * 10) / 10,
    pausesPerMin: Math.round(pauses / spanMin),
    variationDb,
    levelDb: Math.round(mean),
    expressiveness: variationDb < 3 ? 'flat' : variationDb > 6 ? 'lively' : 'ok',
    level: mean < -42 ? 'low' : 'ok'
  };
}

export function voiceLabel(v) {
  if (!v || v.expressiveness === 'none') return 'Voix non mesurée';
  const e = v.expressiveness === 'flat' ? 'voix monotone' : v.expressiveness === 'lively' ? 'voix vivante' : 'voix posée';
  return `${v.pauses} pause${v.pauses > 1 ? 's' : ''} · ${e}`;
}

/** Fusionne les mesures de voix de plusieurs slides (global de la répétition). */
export function analyzeVoiceAll(framesBySlide = [], fps = VOICE_FPS) {
  return analyzeVoice(framesBySlide.flat(), fps);
}

/* ---------- Fiche orateur ---------- */

export function buildSpeakerNotes(slide = {}, bounds = { min: 15, max: 55 }) {
  const points = [];
  if (Array.isArray(slide.pillars)) points.push(...slide.pillars.map(p => String(p).split('|')[0].trim()).filter(Boolean));
  if (Array.isArray(slide.cycleSteps)) points.push(...slide.cycleSteps.map(p => String(p).split('|')[0].trim()).filter(Boolean));
  if (!points.length) {
    for (const col of [slide.leftCol, slide.rightCol]) {
      const txt = String(col || '').split('|').map(x => x.trim()).filter(Boolean).join(' · ');
      if (txt) points.push(txt);
    }
  }
  const caption = String(slide.caption || '').trim();
  return {
    message: String(slide.title || '').replace(/\s+/g, ' ').trim(),
    support: caption ? caption.split(/(?<=[.!?])\s/)[0].slice(0, 180) : '',
    points: points.slice(0, 5),
    figures: extractFigures([slide.title, slide.caption, slide.leftCol, slide.rightCol, ...(Array.isArray(slide.pillars) ? slide.pillars : [])].filter(Boolean).join(' ')).map(f => f.raw),
    target: `${bounds.min}–${bounds.max} s`
  };
}

/* ---------- Répétition ciblée ---------- */

/** Slides à refaire en priorité (message non passé, chiffre oublié, durée hors repère, score faible). */
export function buildRetryPlan(report, max = 3) {
  // Plan du coach expert (trié par gravité) en priorité
  if (Array.isArray(report?.retryPlan) && !report.targeted) return report.retryPlan.slice(0, max).map(x => ({ index: x.index, w: 1, why: x.why })).sort((a, b) => a.index - b.index);
  let slides = Array.isArray(report?.slides) ? report.slides : [];
  if (Array.isArray(report?.targets) && report.targets.length) slides = slides.filter(s => report.targets.includes(s.index));
  const scored = slides.map(s => {
    let w = 0;
    const why = [];
    if (s.coverage && s.coverage.hasSpeech && !s.coverage.messageCovered) { w += 4; why.push('message non passé'); }
    if (s.coverage?.hasSpeech && s.coverage.figuresMissed?.length) { w += 3; why.push(`chiffre oublié (${s.coverage.figuresMissed[0]})`); }
    if (s.durationStatus === 'long') { w += 2; why.push('trop longue'); }
    if (s.durationStatus === 'short') { w += 1; why.push('trop courte'); }
    return { index: s.index, w, why };
  }).filter(x => x.w > 0).sort((a, b) => b.w - a.w || a.index - b.index).slice(0, max);
  return scored.sort((a, b) => a.index - b.index);
}

/** Comparaison avant / après sur les slides répétées. */
export function compareRuns(before, after, indices = null) {
  if (!before || !after) return [];
  const idx = Array.isArray(indices) && indices.length ? indices : after.slides.filter(s => s.visited).map(s => s.index);
  return idx.map(i => {
    const a = before.slides?.[i];
    const b = after.slides?.[i];
    if (!a || !b) return null;
    const d = (x, y) => (typeof x === 'number' && typeof y === 'number' ? y - x : null);
    return {
      index: i, title: b.title,
      before: { sec: a.elapsedSec, wpm: a.wpm, score: a.score, coverage: a.coverage?.coverage ?? null },
      after: { sec: b.elapsedSec, wpm: b.wpm, score: b.score, coverage: b.coverage?.coverage ?? null },
      delta: { sec: d(a.elapsedSec, b.elapsedSec), score: d(a.score, b.score), coverage: d(a.coverage?.coverage, b.coverage?.coverage) }
    };
  }).filter(Boolean);
}

/* ---------- Questions-réponses (validation des réponses Gemini) ---------- */

export function validateQaQuestions(raw) {
  const list = Array.isArray(raw?.questions) ? raw.questions : [];
  const out = list.map(q => String(typeof q === 'string' ? q : q?.question || '').replace(/\s+/g, ' ').trim().slice(0, 240)).filter(q => q.length > 10);
  return out.length ? out.slice(0, 3) : null;
}

export function validateQaEvaluation(raw, count) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
  const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const items = raw.items.slice(0, count).map(it => ({
    score: Math.max(0, Math.min(10, Math.round(Number(it?.score)))),
    feedback: clean(it?.feedback, 320),
    better: clean(it?.better, 420)
  })).filter(it => Number.isFinite(it.score) && it.feedback);
  if (!items.length) return null;
  return { summary: clean(raw.summary, 360), items };
}
