/* Coach expert (local, instantané) : verdict franc, grille de dirigeant, preuves et corrections.
 * Tout est déduit des slides et de la transcription réelle : aucune mesure ni citation inventée.
 */
import { checkCoverage, keyTerms } from './coachinsight.js';

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
const stem = w => (w.length > 5 ? w.slice(0, 5) : w);

const HOOK = /\b(pourquoi|imaginez|combien|et si|saviez|savez-vous|question|aujourd hui|chaque jour|chaque annee|probleme|enjeu|vous perdez|vous gagnez|\d+)\b/;
const TRANSITION = /\b(passons|maintenant|ensuite|voyons|donc|c est pourquoi|resultat|concretement|deuxieme|troisieme|enfin|premier|d abord|autrement dit|ce qui nous amene|venons|regardons|pour finir|en conclusion|alors)\b/;
const DECISION = /\b(je vous propose|propose|decid|valid|prochaine etape|prochaines etapes|je vous demande|nous demandons|lancer|lancons|feu vert|accord|engag|budget|d ici|avant le|pilote|go)\b/;
const FILLER_START = /^(euh|alors|donc|bon|en fait|du coup|voila|ok|bah|ben)\b/;

export function firstWords(text, n = 20) {
  return words(text).slice(0, n).join(' ');
}

/** Phrase modèle d'une slide : la conclusion d'abord, puis la preuve. Uniquement le texte de la slide. */
export function modelSentence(slide = {}) {
  const title = String(slide.title || '').replace(/\s+/g, ' ').trim().replace(/[.:;]+$/, '');
  const cap = String(slide.caption || '').replace(/\s+/g, ' ').trim();
  const proof = cap ? cap.split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, '') : '';
  let cols = '';
  if (!proof && (slide.leftCol || slide.rightCol)) {
    const part = c => String(c || '').split('|').map(x => x.trim()).filter(Boolean).join(' ');
    cols = [part(slide.leftCol), part(slide.rightCol)].filter(Boolean).join(' contre ');
  }
  const support = proof || cols;
  if (!title) return support ? `${support}.` : '';
  return support ? `${title} : ${support.charAt(0).toLowerCase()}${support.slice(1)}.` : `${title}.`;
}

function messageFirst(slide, transcript) {
  const head = norm(firstWords(transcript, 20));
  const terms = keyTerms(slide.title || '', 6);
  if (!terms.length) return true;
  const hits = terms.filter(t => head.includes(stem(t))).length;
  return hits >= (terms.length <= 3 ? 1 : 2);
}

const clamp = v => Math.max(0, Math.min(10, Math.round(v)));

/**
 * Analyse experte d'un compte rendu (sortie de buildCoachReport) avec les slides d'origine.
 * Renvoie null si l'essai ne contient pas assez de parole pour juger.
 */
export function buildExpertReview(report, slides = []) {
  const rs = Array.isArray(report?.slides) ? report.slides : [];
  const spoken = rs.filter(s => words(s.transcript).length >= 12);
  if (!spoken.length) return null;
  const slideOf = s => slides[s.index] || { title: s.title };
  const criteria = [];
  const fixes = [];

  // 1. Le message d'abord
  const mf = spoken.map(s => ({ s, ok: messageFirst(slideOf(s), s.transcript) }));
  const mfBad = mf.filter(x => !x.ok);
  criteria.push({
    id: 'message', label: 'Le message d’abord',
    score: clamp(10 * (mf.length - mfBad.length) / mf.length),
    evidence: mfBad.length
      ? `Sur ${mfBad.length} slide${mfBad.length > 1 ? 's' : ''} sur ${mf.length}, votre première phrase ne dit pas la conclusion du titre (slide${mfBad.length > 1 ? 's' : ''} ${mfBad.map(x => x.s.index + 1).join(', ')}).`
      : 'Chaque slide commence par sa conclusion : l’auditoire sait tout de suite où vous allez.',
    advice: 'Ouvrez chaque slide par la phrase du titre, puis prouvez-la. Un dirigeant décroche si la conclusion arrive en dernier.'
  });
  for (const x of mfBad) {
    fixes.push({ slide: x.s.index, fault: 'La conclusion n’arrive pas en premier', said: firstWords(x.s.transcript, 18), model: modelSentence(slideOf(x.s)) });
  }

  // 2. Les preuves (chiffres de la slide prononcés)
  const withFig = spoken.map(s => ({ s, c: checkCoverage(slideOf(s), s.transcript) })).filter(x => x.c.figures.length);
  if (withFig.length) {
    const total = withFig.reduce((a, x) => a + x.c.figures.length, 0);
    const said = withFig.reduce((a, x) => a + x.c.figuresSaid.length, 0);
    const missed = withFig.filter(x => x.c.figuresMissed.length);
    criteria.push({
      id: 'proof', label: 'Les preuves chiffrées',
      score: clamp(10 * said / total),
      evidence: missed.length
        ? `${total - said} chiffre${total - said > 1 ? 's' : ''} sur ${total} jamais prononcé${total - said > 1 ? 's' : ''} : ${missed.slice(0, 3).map(x => `${x.c.figuresMissed.join(', ')} (slide ${x.s.index + 1})`).join(' ; ')}.`
        : `Les ${total} chiffres affichés ont été cités.`,
      advice: 'Un chiffre affiché mais non dit ne compte pas : annoncez-le, puis marquez une seconde de silence.'
    });
    for (const x of missed) {
      if (!fixes.some(f => f.slide === x.s.index)) fixes.push({ slide: x.s.index, fault: `Chiffre non cité : ${x.c.figuresMissed.join(', ')}`, said: firstWords(x.s.transcript, 18), model: modelSentence(slideOf(x.s)) });
    }
  }

  // 3. L'accroche (première slide parlée)
  const first = spoken[0];
  const head = norm(firstWords(first.transcript, 25));
  const hookOk = HOOK.test(head) && !FILLER_START.test(head);
  criteria.push({
    id: 'hook', label: 'L’accroche',
    score: hookOk ? 9 : FILLER_START.test(head) ? 2 : 4,
    evidence: hookOk
      ? 'Vous ouvrez sur un enjeu, un chiffre ou une question : l’attention est captée.'
      : `Vous commencez par « ${firstWords(first.transcript, 10)}… » : aucun enjeu, aucun chiffre, aucune question.`,
    advice: 'Les 15 premières secondes décident de l’écoute : ouvrez sur le problème coûteux ou le chiffre le plus fort, jamais sur « alors » ou « bonjour, je vais vous présenter ».'
  });

  // 4. Les transitions
  if (spoken.length >= 2) {
    const nexts = spoken.slice(1);
    const okT = nexts.filter(s => TRANSITION.test(norm(firstWords(s.transcript, 12))));
    criteria.push({
      id: 'transitions', label: 'Les transitions',
      score: clamp(10 * okT.length / nexts.length),
      evidence: okT.length === nexts.length
        ? 'Chaque slide est reliée à la précédente : le fil est facile à suivre.'
        : `${nexts.length - okT.length} changement${nexts.length - okT.length > 1 ? 's' : ''} de slide sans lien avec la précédente (slide${nexts.length - okT.length > 1 ? 's' : ''} ${nexts.filter(s => !okT.includes(s)).map(s => s.index + 1).join(', ')}).`,
      advice: 'Reliez chaque slide par une phrase de passage : « Ce délai a un coût. Voyons lequel. » Sans transition, vous récitez une liste.'
    });
  }

  // 5. La conclusion (dernière slide parlée)
  const last = spoken[spoken.length - 1];
  const decOk = DECISION.test(norm(last.transcript));
  criteria.push({
    id: 'close', label: 'La conclusion et la demande',
    score: decOk ? 9 : 3,
    evidence: decOk
      ? 'Vous terminez sur une demande ou une prochaine étape claire.'
      : `Votre dernière slide (${last.index + 1}) se termine sans demande : « …${words(last.transcript).slice(-10).join(' ')} ».`,
    advice: 'Terminez toujours par ce que vous attendez de l’auditoire : une décision, un budget, une date. Une présentation sans demande ne produit rien.'
  });

  // 6. Concision et rythme
  const timed = spoken.filter(s => s.wpm !== null);
  const issues = [];
  const longS = spoken.filter(s => s.durationStatus === 'long');
  const fastS = timed.filter(s => s.wpmStatus === 'fast');
  const slowS = timed.filter(s => s.wpmStatus === 'slow');
  const fillers = spoken.reduce((a, s) => a + (s.fillers || 0), 0);
  if (longS.length) issues.push(`${longS.length} slide${longS.length > 1 ? 's' : ''} trop longue${longS.length > 1 ? 's' : ''} (${longS.map(s => s.index + 1).join(', ')})`);
  if (fastS.length) issues.push(`débit trop rapide sur ${fastS.map(s => s.index + 1).join(', ')}`);
  if (slowS.length) issues.push(`débit trop lent sur ${slowS.map(s => s.index + 1).join(', ')}`);
  if (fillers > 2) issues.push(`${fillers} mots de remplissage`);
  criteria.push({
    id: 'pace', label: 'Concision et rythme',
    score: clamp(10 - 2 * longS.length - 1.5 * (fastS.length + slowS.length) - Math.max(0, fillers - 2)),
    evidence: issues.length ? `${issues.join(', ')}.` : 'Durées et débit maîtrisés.',
    advice: 'Une slide, une idée, 30 à 45 secondes. Coupez les explications que personne n’a demandées.'
  });

  const avg = criteria.reduce((a, c) => a + c.score, 0) / criteria.length;
  const weakest = [...criteria].sort((a, b) => a.score - b.score)[0];
  const untouched = rs.filter(s => !s.visited).length;
  let level = avg >= 8 && criteria.every(c => c.score >= 6) && untouched === 0 ? 'ready' : avg >= 6 ? 'almost' : 'not';
  if (untouched > 0 && level === 'ready') level = 'almost';
  const verdict = level === 'ready' ? 'Prêt à présenter' : level === 'almost' ? 'Presque prêt' : 'Pas prêt';
  const headline = level === 'ready'
    ? 'Vous pouvez présenter. Refaites un essai complet la veille pour garder le rythme.'
    : `Votre point le plus faible : ${weakest.label.toLowerCase()}. ${weakest.evidence}`;
  return {
    level, verdict, headline, score: Math.round(avg * 10),
    criteria, fixes: fixes.sort((a, b) => a.slide - b.slide).slice(0, 6),
    untouched
  };
}
