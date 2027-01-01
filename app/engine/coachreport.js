/* Compte rendu du Coach oral — calculs purs (zéro DOM, testable sous Node).
 * Aucun chiffre inventé : tout vient des durées et transcriptions réelles.
 */
import { analyzePitch, extractFillers } from '../coach.js';
import { checkCoverage, analyzeVoice, analyzeVoiceAll, voiceLabel, VOICE_FPS } from './coachinsight.js';

export const SLIDE_DURATION_MIN = 15;
export const FILLER_CAPTURE_NOTE = 'Les hésitations brèves (« euh ») ne sont pas toujours captées par la reconnaissance vocale du navigateur : ce compteur peut sous-estimer.';
/* Repères de durée selon le type de slide : une couverture ou une clôture se dit en quelques secondes. */
const SHORT_KINDS = new Set(['cover', 'closing', 'quote', 'typo']);
export const MIN_WORDS_RELIABLE = 12;
export const MIN_SEC_RELIABLE = 8;

export function durationBoundsFor(kind) {
  return SHORT_KINDS.has(kind) ? { min: 5, max: 30 } : { min: SLIDE_DURATION_MIN, max: SLIDE_DURATION_MAX };
}
export const SLIDE_DURATION_MAX = 55;
export const WPM_MIN = 110;
export const WPM_MAX = 165;
export const WPM_IDEAL_MIN = 125;
export const WPM_IDEAL_MAX = 155;

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

function shortTitle(title, max = 44) {
  const t = String(title || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return 'Sans titre';
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : t;
}

function slideListLabel(slides, max = 4) {
  const shown = slides.slice(0, max).map(s => `slide ${s.index + 1}`);
  if (slides.length > max) shown.push(`+${slides.length - max}`);
  return shown.join(', ');
}

function buildStrengths(report) {
  const { totalWords, totalSec, avgWpm, totalFillers, totalSlides, visitedSlides, spokenSlides, slides } = report;
  if (totalWords === 0) {
    return ['Aucune parole enregistrée sur cet essai : activez le micro et présentez vos slides à voix haute pour mesurer vos points forts.'];
  }
  const out = [];
  const spoken = slides.filter(s => s.words > 0);
  const visited = slides.filter(s => s.visited);
  if (report.spokenWithContent > 0 && report.messagesPassed === report.spokenWithContent) {
    out.push(`Message clé transmis sur ${report.spokenWithContent > 1 ? `les ${report.spokenWithContent} slides parlées` : 'la slide parlée'} : vos mots reprennent ceux de vos titres.`);
  }
  if (report.figuresTotal > 0 && report.figuresMissed.length === 0) {
    out.push(`Tous les chiffres de vos slides ont été cités à l’oral (${report.figuresTotal}).`);
  }
  if (report.voice && report.voice.pausesPerMin >= 4 && report.voice.pausesPerMin <= 14) out.push(`Pauses bien dosées : ${report.voice.pauses} pause${report.voice.pauses > 1 ? 's' : ''} marquée${report.voice.pauses > 1 ? 's' : ''}, l’auditoire a le temps d’absorber.`);
  const okDur = visited.filter(s => s.durationStatus === 'ok');
  const longDur = visited.filter(s => s.durationStatus === 'long');
  const shortDur = visited.filter(s => s.durationStatus === 'short');
  const wpmList = spoken.map(s => s.wpm).filter(v => typeof v === 'number');
  const minWpm = wpmList.length ? Math.min(...wpmList) : null;
  const maxWpm = wpmList.length ? Math.max(...wpmList) : null;

  if (avgWpm !== null && avgWpm >= WPM_IDEAL_MIN && avgWpm <= WPM_IDEAL_MAX) {
    out.push(`Débit moyen dans la zone idéale (${avgWpm} mots/min, cible ${WPM_IDEAL_MIN}–${WPM_IDEAL_MAX}) : clair et fluide.`);
  } else if (avgWpm !== null && avgWpm >= WPM_MIN && avgWpm <= WPM_MAX) {
    out.push(`Débit moyen maîtrisé (${avgWpm} mots/min), facile à suivre pour votre auditoire.`);
  }
  if (totalFillers === 0) {
    out.push(`Aucun mot de remplissage détecté (« du coup », « en fait »…) sur les ${totalWords} mots transcrits.`);
  } else if (totalFillers / Math.max(1, totalWords) <= 0.015) {
    out.push(`Mots de remplissage rares (${totalFillers} détecté${totalFillers > 1 ? 's' : ''} pour ${totalWords} mots transcrits).`);
  }
  if (visitedSlides > 0 && longDur.length === 0 && shortDur.length === 0) {
    const secs = visited.map(s => s.elapsedSec);
    out.push(visitedSlides === 1
      ? `Durée maîtrisée sur la slide répétée (${formatDuration(secs[0])}, repère ${visited[0].minSec}–${visited[0].maxSec} s).`
      : `Durée équilibrée sur les ${visitedSlides} slides répétées (de ${formatDuration(Math.min(...secs))} à ${formatDuration(Math.max(...secs))} par page).`);
  } else if (okDur.length >= 1) {
    out.push(`Durée bien dosée sur ${okDur.length} slide${okDur.length > 1 ? 's' : ''} sur ${visitedSlides} : ${okDur.slice(0, 3).map(s => `slide ${s.index + 1} (${formatDuration(s.elapsedSec)})`).join(', ')}.`);
  }
  if (spokenSlides === totalSlides && totalSlides > 1) {
    out.push(`Enchaînement complet du support : les ${totalSlides} slides ont toutes été présentées en ${formatDuration(totalSec)}.`);
  }
  if (wpmList.length >= 2 && (maxWpm - minWpm) <= 30) {
    out.push(`Rythme régulier d’une slide à l’autre (écart contenu à ${maxWpm - minWpm} mots/min).`);
  }
  const best = spoken.filter(s => typeof s.score === 'number').sort((a, b) => b.score - a.score || a.index - b.index)[0];
  if (best && best.score >= 75) {
    out.push(`Slide ${best.index + 1} (« ${shortTitle(best.title, 34)} ») particulièrement solide : score ${best.score}/100 (${formatDuration(best.elapsedSec)}, ${best.wpm} mots/min).`);
  }
  if (totalFillers > 0) {
    const cleanSlides = spoken.filter(s => s.fillers === 0);
    if (cleanSlides.length >= 1) {
      out.push(`Aucun mot de remplissage détecté sur ${cleanSlides.length} slide${cleanSlides.length > 1 ? 's' : ''} (${slideListLabel(cleanSlides)}).`);
    }
  }
  if (!out.length) {
    out.push(`Prise de parole mesurée sur ${spokenSlides} slide${spokenSlides > 1 ? 's' : ''} (${totalWords} mots en ${formatDuration(totalSec)}) : une base concrète pour progresser.`);
  }
  return out.slice(0, 4);
}

function buildImprovements(report) {
  const { totalWords, totalSec, avgWpm, totalFillers, fillerSummary, slides } = report;
  if (totalWords === 0) {
    return [totalSec > 0
      ? `Vérifier le microphone : ${formatDuration(totalSec)} chronométrées mais aucun mot transcrit.`
      : 'Présentez au moins une slide à voix haute pour mesurer votre débit et détecter vos mots de remplissage.'];
  }
  const out = [];
  const notPassed = slides.filter(s => s.coverage?.hasSpeech && !s.coverage.messageCovered);
  if (notPassed.length) {
    const s0 = notPassed[0];
    const words = (s0.coverage.termsMissed || []).slice(0, 3).map(w => `« ${w} »`).join(', ');
    out.push(`Message clé non transmis sur ${notPassed.length > 1 ? `${notPassed.length} slides (${slideListLabel(notPassed)})` : `la slide ${s0.index + 1}`} : dites explicitement l’idée du titre${words ? `, avec ${words}` : ''}.`);
  }
  if (report.figuresMissed?.length) {
    const list = report.figuresMissed.slice(0, 3).map(f => `${f.figure} (slide ${f.slide})`).join(', ');
    out.push(`Chiffre${report.figuresMissed.length > 1 ? 's' : ''} affiché${report.figuresMissed.length > 1 ? 's' : ''} mais jamais dit${report.figuresMissed.length > 1 ? 's' : ''} : ${list}. Un chiffre non prononcé passe inaperçu.`);
  }
  if (report.voice && report.voice.speechSec >= 20 && report.voice.pausesPerMin < 3) out.push(`Presque aucune pause (${report.voice.pauses} en ${formatDuration(report.voice.speechSec)} de parole) : marquez un silence d’une seconde après chaque idée.`);
  if (report.voice?.longPauses >= 3) out.push(`${report.voice.longPauses} silences de plus de 2 secondes (le plus long : ${report.voice.longestSilenceSec} s) : préparez vos transitions entre slides.`);
  const spoken = slides.filter(s => s.words > 0);
  const longSlides = slides.filter(s => s.durationStatus === 'long');
  const shortSlides = slides.filter(s => s.durationStatus === 'short');
  const skippedSlides = slides.filter(s => s.durationStatus === 'skipped');
  const fastSlides = spoken.filter(s => s.wpmStatus === 'fast');
  const slowSlides = spoken.filter(s => s.wpmStatus === 'slow');
  const wpmList = spoken.map(s => s.wpm).filter(v => typeof v === 'number');
  const minWpm = wpmList.length ? Math.min(...wpmList) : null;
  const maxWpm = wpmList.length ? Math.max(...wpmList) : null;

  if (totalFillers > 0) {
    const terms = fillerSummary.slice(0, 3).map(f => `« ${f.term} » ×${f.count}`).join(', ');
    const where = spoken.filter(s => s.fillers > 0).sort((a, b) => b.fillers - a.fillers || a.index - b.index)
      .slice(0, 3).map(s => `slide ${s.index + 1} (${s.fillers})`).join(', ');
    out.push(`Réduire les ${totalFillers} mot${totalFillers > 1 ? 's' : ''} de remplissage (${terms}), concentrés sur ${where} : remplacez-les par une pause silencieuse.`);
  }
  if (longSlides.length > 0) {
    const list = longSlides.slice(0, 3).map(s => `slide ${s.index + 1} (${formatDuration(s.elapsedSec)})`).join(', ');
    out.push(`Raccourcir ${longSlides.length > 1 ? `les ${longSlides.length} slides trop longues` : 'la slide trop longue'} (au-delà du repère de leur type) : ${list}. Visez 30 à 45 s pour une slide de contenu, moins de 30 s pour une couverture ou une clôture.`);
  }
  if (avgWpm !== null && avgWpm > WPM_MAX) {
    out.push(`Ralentir le débit moyen (${avgWpm} mots/min, cible ${WPM_IDEAL_MIN}–${WPM_IDEAL_MAX}) en marquant un temps d’arrêt après chaque idée clé.`);
  } else if (fastSlides.length > 0) {
    out.push(`Modérer le débit sur ${fastSlides.length > 1 ? `les ${fastSlides.length} slides rapides` : 'la slide rapide'} (> ${WPM_MAX} mots/min) : ${fastSlides.slice(0, 3).map(s => `slide ${s.index + 1} (${s.wpm} mots/min)`).join(', ')}.`);
  }
  if (avgWpm !== null && avgWpm < WPM_MIN) {
    out.push(`Dynamiser le débit moyen (${avgWpm} mots/min, cible ${WPM_IDEAL_MIN}–${WPM_IDEAL_MAX}) pour soutenir l’attention.`);
  } else if (slowSlides.length > 0) {
    out.push(`Dynamiser ${slowSlides.length > 1 ? `les ${slowSlides.length} slides lentes` : 'la slide lente'} (< ${WPM_MIN} mots/min) : ${slowSlides.slice(0, 3).map(s => `slide ${s.index + 1} (${s.wpm} mots/min)`).join(', ')}.`);
  }
  if (shortSlides.length > 0) {
    out.push(`Développer ${shortSlides.length > 1 ? `les ${shortSlides.length} slides trop courtes` : 'la slide trop courte'} (sous le repère de leur type) : ${shortSlides.slice(0, 3).map(s => `slide ${s.index + 1} (${formatDuration(s.elapsedSec)})`).join(', ')}.`);
  }
  if (skippedSlides.length > 0) {
    out.push(`Répéter ${skippedSlides.length > 1 ? `les ${skippedSlides.length} slides non abordées` : 'la slide non abordée'} (${slideListLabel(skippedSlides)}) pour vérifier la durée complète.`);
  }
  if (wpmList.length >= 2 && (maxWpm - minWpm) > 45) {
    out.push(`Harmoniser le débit entre les slides : écart mesuré de ${maxWpm - minWpm} mots/min (de ${minWpm} à ${maxWpm} mots/min).`);
  }
  if (out.length < 3 && avgWpm !== null && avgWpm >= WPM_MIN && avgWpm <= WPM_MAX && (avgWpm < WPM_IDEAL_MIN || avgWpm > WPM_IDEAL_MAX)) {
    out.push(`Recentrer légèrement le débit moyen (${avgWpm} mots/min) vers le cœur de cible ${WPM_IDEAL_MIN}–${WPM_IDEAL_MAX} mots/min.`);
  }
  if (out.length < 3 && spoken.length >= 2) {
    const longest = spoken.slice().sort((a, b) => b.elapsedSec - a.elapsedSec)[0];
    if (longest && longest.elapsedSec > longest.maxSec - 10 && longest.elapsedSec <= longest.maxSec) {
      out.push(`Surveiller la durée de la slide ${longest.index + 1} (${formatDuration(longest.elapsedSec)}), proche du repère de ${longest.maxSec} s.`);
    }
  }
  if (!out.length) {
    out.push('Aucun point faible majeur mesuré sur cet essai : enchaînez une nouvelle répétition pour confirmer cette régularité.');
  }
  return out.slice(0, 4);
}

export function buildCoachReport({ slides = [], segments = [], projectTitle = '', date = '' } = {}) {
  const deck = Array.isArray(slides) ? slides : [];
  const segs = Array.isArray(segments) ? segments : [];
  const fillerMap = new Map();

  const slideReports = deck.map((s, index) => {
    const seg = segs[index] || {};
    const transcript = Array.isArray(seg.transcripts)
      ? seg.transcripts.map(t => String(t || '').trim()).filter(Boolean).join(' ')
      : String(seg.transcript || '').trim();
    const rawSec = Math.max(0, Number(seg.rawSec) || 0);
    const extracted = extractFillers(transcript);
    const wordsCount = transcript ? transcript.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length : 0;
    const elapsedSec = wordsCount > 0 ? Math.max(1, Math.round(rawSec)) : Math.round(rawSec);
    const visited = !!seg.visited || elapsedSec > 0 || wordsCount > 0;

    let wpm = null;
    let score = null;
    // Débit et score seulement sur un passage assez long pour être fiable (sinon 2 s = « 330 mots/min »)
    if (wordsCount >= MIN_WORDS_RELIABLE && elapsedSec >= MIN_SEC_RELIABLE) {
      const pitch = analyzePitch(transcript, elapsedSec, { slide: s || null });
      wpm = pitch.wpm;
      score = pitch.score;
    }

    for (const [term, count] of Object.entries(extracted.counts)) {
      const cur = fillerMap.get(term) || { term, count: 0, slides: [] };
      cur.count += count;
      cur.slides.push(index + 1);
      fillerMap.set(term, cur);
    }

    const bounds = durationBoundsFor(s?.kind);
    let durationStatus = 'ok';
    let durationLabel = 'Maîtrisée';
    if (!visited) { durationStatus = 'skipped'; durationLabel = 'Non répétée'; }
    else if (elapsedSec > bounds.max) { durationStatus = 'long'; durationLabel = `Trop longue (> ${bounds.max} s)`; }
    else if (elapsedSec < bounds.min) { durationStatus = 'short'; durationLabel = `Trop courte (< ${bounds.min} s)`; }

    let wpmStatus = 'none';
    let wpmLabel = '—';
    if (wpm !== null) {
      if (wpm > WPM_MAX) { wpmStatus = 'fast'; wpmLabel = 'Rapide'; }
      else if (wpm < WPM_MIN) { wpmStatus = 'slow'; wpmLabel = 'Lent'; }
      else { wpmStatus = 'ok'; wpmLabel = 'Fluide'; }
    }

    const coverage = checkCoverage(s || {}, transcript);
    const voice = analyzeVoice(seg.voiceFrames || [], seg.fps || VOICE_FPS);
    return {
      coverage, voice, voiceText: voiceLabel(voice),
      index,
      title: String(s?.title || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim() || `Slide ${index + 1}`,
      elapsedSec, words: wordsCount, wpm, fillers: extracted.total, fillerCounts: extracted.counts,
      score, durationStatus, durationLabel, minSec: bounds.min, maxSec: bounds.max, wpmStatus, wpmLabel, transcript, visited
    };
  });

  const totalSec = slideReports.reduce((a, s) => a + s.elapsedSec, 0);
  const totalWords = slideReports.reduce((a, s) => a + s.words, 0);
  const totalFillers = slideReports.reduce((a, s) => a + s.fillers, 0);
  const visitedSlides = slideReports.filter(s => s.visited).length;
  const spoken = slideReports.filter(s => s.words > 0);
  const avgWpm = totalWords > 0 && totalSec > 0 ? Math.round(totalWords / (totalSec / 60)) : null;
  const scored = spoken.filter(s => typeof s.score === 'number');
  const globalScore = scored.length ? Math.round(scored.reduce((a, s) => a + s.score, 0) / scored.length) : null;
  const voiceRaw = analyzeVoiceAll(segs.map(g => g?.voiceFrames || []), VOICE_FPS);
  const voice = voiceRaw && voiceRaw.speechSec >= 20 ? voiceRaw : null;
  const spokenCov = slideReports.filter(sr => sr.coverage.hasSpeech);
  const coverageAvg = spokenCov.length ? Math.round(spokenCov.reduce((a, sr) => a + sr.coverage.coverage, 0) / spokenCov.length) : null;
  const messagesPassed = spokenCov.filter(sr => sr.coverage.messageCovered).length;
  const figuresMissed = spokenCov.flatMap(sr => sr.coverage.figuresMissed.map(f => ({ slide: sr.index + 1, figure: f })));
  const figuresTotal = spokenCov.reduce((a, sr) => a + sr.coverage.figures.length, 0);
  const fillerSummary = [...fillerMap.values()].sort((a, b) => b.count - a.count || a.term.localeCompare(b.term, 'fr'));

  const base = {
    id: `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    date: date || new Date().toISOString(),
    projectTitle: String(projectTitle || deck[0]?.title || 'Présentation').replace(/\s*\n\s*/g, ' ').trim().slice(0, 120),
    totalSec, totalWords, avgWpm, totalFillers, globalScore,
    totalSlides: slideReports.length, visitedSlides, spokenSlides: spoken.length,
    slides: slideReports, fillerSummary,
    voice, coverageAvg, messagesPassed, spokenWithContent: spokenCov.length, figuresMissed, figuresTotal
  };
  return { ...base, strengths: buildStrengths(base), improvements: buildImprovements(base) };
}

export function computeScoreProgression(history = [], report = null) {
  if (!report || typeof report.globalScore !== 'number') {
    return { previousScore: null, delta: null, trend: 'none', label: 'Aucun score mesuré' };
  }
  const list = Array.isArray(history) ? history : [];
  const idx = list.findIndex(item => item && item.id === report.id);
  const prev = (idx >= 0 ? list.slice(idx + 1) : list).find(item => item && typeof item.globalScore === 'number');
  if (!prev) return { previousScore: null, delta: null, trend: 'first', label: 'Premier essai noté' };
  const delta = report.globalScore - prev.globalScore;
  if (delta > 0) return { previousScore: prev.globalScore, delta, trend: 'up', label: `+${delta} pt${delta > 1 ? 's' : ''} vs essai précédent (${prev.globalScore}/100)` };
  if (delta < 0) return { previousScore: prev.globalScore, delta, trend: 'down', label: `−${Math.abs(delta)} pt${Math.abs(delta) > 1 ? 's' : ''} vs essai précédent (${prev.globalScore}/100)` };
  return { previousScore: prev.globalScore, delta: 0, trend: 'flat', label: `Score stable (${prev.globalScore}/100)` };
}

export function formatReportText(report, { progression = null, geminiAdvice = null } = {}) {
  if (!report) return '';
  let dateStr = String(report.date || '');
  try { dateStr = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(report.date)); } catch {}
  const lines = [
    'COMPTE RENDU — COACH ORAL', `${report.projectTitle}`, `Date : ${dateStr}`, '',
    'MESURES GLOBALES',
    `- Score global : ${report.globalScore !== null ? `${report.globalScore} / 100` : '—'}${progression?.label ? ` (${progression.label})` : ''}`,
    `- Durée totale : ${formatDuration(report.totalSec)} (${report.visitedSlides} / ${report.totalSlides} slides répétées)`,
    `- Débit moyen : ${report.avgWpm !== null ? `${report.avgWpm} mots/min` : '—'} (${report.totalWords} mots)`,
    `- Message transmis : ${report.spokenWithContent ? `${report.messagesPassed} / ${report.spokenWithContent} slides parlées (couverture ${report.coverageAvg} %)` : '—'}`,
    `- Chiffres oubliés : ${report.figuresMissed?.length ? report.figuresMissed.map(f => `${f.figure} (slide ${f.slide})`).join(', ') : 'aucun'}`,
    `- Pauses : ${report.voice ? `${report.voice.pauses} pauses, plus long silence ${report.voice.longestSilenceSec} s` : 'non mesurées'}`,
    `- Mots de remplissage détectés : ${report.totalFillers}`, `  (${FILLER_CAPTURE_NOTE})`, '',
    'POINTS FORTS', ...(report.strengths || []).map((t, i) => `${i + 1}. ${t}`), '',
    'AXES D’AMÉLIORATION', ...(report.improvements || []).map((t, i) => `${i + 1}. ${t}`), '',
    'DÉTAIL PAR SLIDE',
    ...(report.slides || []).map(s => {
      const fl = s.fillers > 0 ? `${s.fillers} (${Object.entries(s.fillerCounts || {}).map(([k, v]) => `${k} ×${v}`).join(', ')})` : '0';
      return `- Slide ${String(s.index + 1).padStart(2, '0')} — ${s.title} : ${formatDuration(s.elapsedSec)} [${s.durationLabel}] · Débit ${s.wpm !== null ? `${s.wpm} mots/min` : '—'} · Remplissage ${fl} · Score ${s.score !== null ? `${s.score}/100` : '—'}`;
    })
  ];
  if (report.fillerSummary?.length) {
    lines.push('', 'MOTS DE REMPLISSAGE DÉTECTÉS', ...report.fillerSummary.map(f => `- « ${f.term} » : ${f.count}× (slide${f.slides.length > 1 ? 's' : ''} ${f.slides.join(', ')})`));
  }
  if (geminiAdvice) {
    lines.push('', 'CONSEILS DÉTAILLÉS (GEMINI)');
    if (geminiAdvice.verdict) lines.push(`Verdict : ${geminiAdvice.verdict}`);
    if (geminiAdvice.summary) lines.push(geminiAdvice.summary);
    if (geminiAdvice.faults?.length) lines.push('Fautes principales :', ...geminiAdvice.faults.map(f => `- ${f.slide ? `Slide ${f.slide} : ` : ''}${f.problem}${f.quote ? ` (« ${f.quote} »)` : ''}${f.rewrite ? ` -> À dire : « ${f.rewrite} »` : ''}`));
    if (geminiAdvice.exercises?.length) lines.push('Exercices :', ...geminiAdvice.exercises.map(d => `- ${d}`));
    if (geminiAdvice.delivery?.length) lines.push('Voix et rythme :', ...geminiAdvice.delivery.map(d => `- ${d}`));
    if (geminiAdvice.structure?.length) lines.push('Propos et transitions :', ...geminiAdvice.structure.map(d => `- ${d}`));
    if (geminiAdvice.slideNotes?.length) lines.push('Notes par slide :', ...geminiAdvice.slideNotes.map(n => `- Slide ${n.slide} : ${n.advice}`));
  }
  lines.push('', 'TRANSCRIPTION COMPLÈTE PAR SLIDE');
  for (const s of report.slides || []) {
    lines.push(`Slide ${String(s.index + 1).padStart(2, '0')} — ${s.title} (${formatDuration(s.elapsedSec)}${s.wpm !== null ? `, ${s.wpm} mots/min` : ''})`);
    lines.push(s.transcript || '(Aucune parole enregistrée sur cette slide.)', '');
  }
  return lines.join('\n').trim();
}

export function validateGeminiCoachAdvice(raw, slideCount = 50) {
  if (!raw || typeof raw !== 'object') return null;
  const cleanStr = (v, max = 260) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const cleanArr = (arr, maxItems = 4) => (Array.isArray(arr) ? arr : []).map(v => cleanStr(v, 240)).filter(Boolean).slice(0, maxItems);
  const summary = cleanStr(raw.summary, 420);
  const delivery = cleanArr(raw.delivery, 4);
  const structure = cleanArr(raw.structure, 4);
  const slideNotes = (Array.isArray(raw.slideNotes) ? raw.slideNotes : [])
    .filter(n => n && typeof n === 'object')
    .map(n => ({ slide: Number(n.slide), advice: cleanStr(n.advice, 240) }))
    .filter(n => Number.isInteger(n.slide) && n.slide >= 1 && n.slide <= Math.max(1, slideCount) && n.advice)
    .slice(0, 5);
  const verdict = cleanStr(raw.verdict, 160);
  const faults = (Array.isArray(raw.faults) ? raw.faults : [])
    .filter(f => f && typeof f === 'object')
    .map(f => ({ slide: Number.isInteger(Number(f.slide)) && Number(f.slide) >= 1 && Number(f.slide) <= Math.max(1, slideCount) ? Number(f.slide) : null,
      problem: cleanStr(f.problem, 200), quote: cleanStr(f.quote, 240), why: cleanStr(f.why, 300), rewrite: cleanStr(f.rewrite, 400) }))
    .filter(f => f.problem)
    .slice(0, 5);
  const exercises = cleanArr(raw.exercises, 3);
  const level = ['not', 'almost', 'ready'].includes(raw.level) ? raw.level : '';
  const opening = cleanStr(raw.opening, 420);
  const closing = cleanStr(raw.closing, 420);
  return (!summary && !verdict && !faults.length && !delivery.length && !structure.length && !slideNotes.length) ? null : { level, verdict, summary, faults, opening, closing, exercises, delivery, structure, slideNotes };
}
