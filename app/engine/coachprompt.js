/* Coach expert Gemini : construction du prompt (pur, testable) et vérification anti-invention de la réponse. */

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'\-]/g, ' ').replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Données envoyées à Gemini : contenu complet des slides, transcription, mesures et pré-diagnostic local. */
export function buildCoachPayload(report, { slidesContent = [], audience = 'Dirigeants', objective = 'expliquer', tone = 'sobre', localReview = null } = {}) {
  return {
    project: clip(report?.projectTitle, 120),
    audience, objective, tone,
    totals: { seconds: report?.totalSec ?? 0, words: report?.totalWords ?? 0, wordsPerMinute: report?.avgWpm ?? null, fillers: report?.totalFillers ?? 0 },
    localPrediagnosis: localReview ? {
      verdict: localReview.verdict,
      criteria: localReview.criteria.map(c => ({ name: c.label, score: c.score, evidence: c.evidence }))
    } : null,
    slides: (report?.slides || []).slice(0, 30).map(s => {
      const c = slidesContent?.[s.index] || {};
      return {
        n: s.index + 1, kind: c.kind || '',
        onScreen: {
          title: clip(c.title || s.title, 160), caption: clip(c.caption, 300),
          left: clip(c.leftCol, 120), right: clip(c.rightCol, 120),
          items: [...(c.pillars || []), ...(c.cycleSteps || [])].map(x => clip(x, 90)).slice(0, 8),
          chart: clip(c.chartData, 300)
        },
        seconds: s.elapsedSec,
        said: clip(s.transcript, 2200)
      };
    })
  };
}

export function buildCoachPrompt(payload) {
  return `Tu es un coach expert de prise de parole pour dirigeants (comités de direction, conseils d'administration) avec 20 ans d'expérience. Tu juges une répétition RÉELLE : pour chaque slide, tu as ce qui est affiché (onScreen), le temps passé (seconds) et ce que l'orateur a dit (said, transcription brute de la reconnaissance vocale : minuscules, sans ponctuation, quelques mots mal reconnus à ne jamais reprocher).
Public « ${payload.audience} », objectif « ${payload.objective} », ton « ${payload.tone} ».

Ta mission : dire franchement si l'orateur est prêt, ce qui lui coûte le plus, et lui donner exactement quoi dire à la place. Pas de compliment vide, pas de conseil générique, pas de ménagement.

Grille (dans cet ordre d'importance) :
1. La demande finale : une décision attendue, un périmètre et une échéance. Une fin polie ou implicite (« si vous êtes d'accord on pourrait regarder ») n'est PAS une demande.
2. Le message d'abord : chaque slide commence par sa conclusion. Lire l'écran mot à mot est une faute ; lire le titre puis développer avec ses mots n'en est pas une.
3. Les preuves : les chiffres affichés sont-ils dits, et dits JUSTES ? Signale tout chiffre prononcé qui contredit la slide (ex. « 2 heures » au lieu de « 2 h 40 »).
4. La conviction : un exemple, une conséquence concrète pour l'auditoire. Trop sec (quelques secondes par slide, sans explication) ne convainc pas un comité.
5. Le fil : transitions, digressions, perte du fil. Une seule courte digression chez un bon orateur est mineure.
6. L'assurance et le rythme : prudence excessive, tics, débit, durée.

Le champ localPrediagnosis est l'avis d'un outil automatique par règles : vérifie-le, contredis-le quand il se trompe, ne le recopie pas. Ses mesures (durées, débit, tics) sont fiables ; ses jugements de fond ne le sont pas toujours.

Calibrage du verdict :
- ready : demande claire, chiffres justes, message en tête sur la plupart des slides ; seuls des défauts mineurs restent (une digression courte, une transition plate, un tic).
- almost : un seul défaut majeur (conclusions tardives, chiffres oubliés, accroche faible, trop sec, trop long) mais une demande présente.
- not : pas de demande ou une demande implicite, OU chiffres faux, OU lecture des slides, OU perte du fil, OU au moins deux défauts majeurs.

Ne reproche jamais à l'orateur ce que la slide elle-même lui fait dire : si la slide de clôture affiche une consigne (ex. « Répondez en commentaire »), la reprendre est correct. Si une demande orale contredit la slide de clôture (sites, dates, périmètre différents), c'est une faute majeure.

Règles strictes :
- quote : copie EXACTE d'un passage de « said » (25 mots max). Jamais de citation inventée.
- rewrite, opening, closing : ce qu'il fallait dire, à l'oral, 2 phrases max, avec UNIQUEMENT les faits affichés sur les slides ou dits par l'orateur. Chaque rewrite doit corriger EXACTEMENT le problème décrit (si tu reproches l'absence d'un critère de succès, le rewrite en contient un tiré des slides ; si tu reproches un chiffre faux, le rewrite donne le bon). Garde le projet, les preuves justes et les mots de l'orateur quand ils sont bons.
- closing : à la voix active et à la première personne (« je vous demande… », « je reviens devant vous en mai avec… »), jamais au passif ; adapté à CE projet, pas une formule générique.
- delivery : 1 ou 2 conseils de voix et de rythme fondés sur seconds et wordsPerMinute (slide trop longue ou expédiée, débit, tics). Ne le laisse vide que si tout est maîtrisé.
- level : "ready" seulement si tu laisserais cet orateur passer devant le comité demain.
- 3 à 5 fautes, de la plus coûteuse à la moins coûteuse. Si l'orateur est prêt, donne quand même les 2 réglages qui le feraient passer d'un bon à un excellent passage.
- Français impeccable, direct, sans emoji.

Renvoie uniquement ce JSON :
{"level":"not|almost|ready","verdict":"Pas prêt | Presque prêt | Prêt à présenter, puis une phrase qui dit pourquoi","summary":"Diagnostic en 2 phrases.","faults":[{"slide":1,"problem":"La faute en une phrase","quote":"passage exact dit","why":"Ce que cela coûte devant des dirigeants","rewrite":"Ce qu'il fallait dire"}],"opening":"Les deux premières phrases idéales de la présentation","closing":"Les deux dernières phrases idéales, avec la demande","exercises":["2 à 3 exercices concrets pour le prochain essai"],"delivery":[],"structure":[],"slideNotes":[]}

Répétition : ${JSON.stringify(payload)}`;
}

/** Retire toute citation qui n'apparaît pas réellement dans la transcription (anti-invention). */
export function verifyQuotes(advice, report) {
  if (!advice?.faults?.length) return advice;
  const all = (report?.slides || []).map(s => norm(s.transcript));
  advice.faults = advice.faults.map(f => {
    if (!f.quote) return f;
    const q = norm(f.quote);
    const pool = f.slide && all[f.slide - 1] ? [all[f.slide - 1]] : all;
    const ok = q.length >= 3 && pool.some(t => t.includes(q));
    return ok ? f : { ...f, quote: '', quoteRemoved: true };
  });
  return advice;
}
