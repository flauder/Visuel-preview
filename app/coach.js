/* Presentation Voice Coach (100% free local analysis).
 * Measures elapsed time per slide, speaking pace (words/min), and French filler words.
 */

const FILLERS = /(?:^|[^\p{L}\p{N}_])(euh+|du coup|en fait|voil[àa]|genre|ben|bah|donc euh|truc|machin)(?![\p{L}\p{N}_])/giu;

export function analyzePitch(transcript, elapsedSec) {
  const clean = String(transcript || '').trim();
  const words = clean ? clean.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)) : [];
  const count = words.length;
  const minutes = Math.max(elapsedSec / 60, 1 / 60);
  const wpm = count > 0 ? Math.round(count / minutes) : 0;
  const matches = [];
  let m;
  FILLERS.lastIndex = 0;
  while ((m = FILLERS.exec(clean)) !== null) {
    if (m[1]) matches.push(m[1]);
  }
  const fillers = matches.length;

  const tips = [];
  if (count === 0) {
    tips.push('Parlez à voix haute comme devant votre auditoire pour obtenir votre analyse.');
  } else {
    if (wpm < 110) tips.push(`Rythme posé (${wpm} mots/min) : dynamisez légèrement pour capter l’attention (cible : 125–155).`);
    else if (wpm > 165) tips.push(`Débit rapide (${wpm} mots/min) : marquez une courte pause après chaque chiffre clé.`);
    else tips.push(`Excellent rythme (${wpm} mots/min) : clair, fluide et facile à suivre.`);

    if (elapsedSec > 55) tips.push(`Slide longue (${Math.round(elapsedSec)} s) : visez 30 à 45 secondes par page.`);
    else if (elapsedSec >= 15) tips.push(`Durée maîtrisée (${Math.round(elapsedSec)} s) pour cette slide.`);

    if (fillers === 0) tips.push('Aucun tic de langage détecté : prise de parole très propre.');
    else tips.push(`${fillers} tic(s) de langage détecté(s) (${[...new Set(matches.map(m => m.toLowerCase()))].slice(0, 3).join(', ')}) : remplacez-les par une pause silencieuse.`);
  }

  let score = 100;
  if (count === 0) score = 0;
  else {
    if (wpm < 100 || wpm > 175) score -= 18;
    else if (wpm < 115 || wpm > 160) score -= 8;
    if (elapsedSec > 60) score -= 15;
    score -= Math.min(30, fillers * 7);
    score = Math.max(40, score);
  }

  return { words: count, wpm, fillers, elapsedSec: Math.round(elapsedSec), score, tips };
}
