/* Plan du Studio annoncé dans la note du DA (Brief) : ce que le Studio va faire du texte,
 * calculé localement à partir des slides. Aucun chiffre inventé : seules les formes
 * « chiffre en image » déjà détectées par l'optimiseur sont annoncées. */
import { optimizeSlide } from './slideoptim.js';

const DATA_ART = { 'to-dial': 'cadran', 'to-dots': '100 points', 'to-units': 'carrés comparés' };
const PHOTO_KINDS_EXCLUDED = new Set(['cycle', 'pillars', 'timeline', 'split', 'quote', 'infographic', 'typo', 'closing', 'radar', 'bar', 'line', 'donut', 'dots', 'dial', 'units']);

/**
 * @param {object[]} slides
 * @param {{format?:string, imageTreatment?:string, thread?:string, hasPhotoKey?:boolean}} opts
 * @returns {{tips:string[], conversions:{index:number, suggestion:object}[], photoSlides:number[]}}
 */
export function studioPlan(slides = [], { format = '4:5', imageTreatment = 'duotone', thread = 'off', hasPhotoKey = false, nonImageKinds = null } = {}) {
  const list = Array.isArray(slides) ? slides : [];
  const n = list.length;
  const conversions = [];
  list.forEach((s, i) => {
    if (!s || s.kind === 'cover' || s.kind === 'closing') return;
    const sug = optimizeSlide(s, { index: i, total: n }).find(x => DATA_ART[x.id]);
    if (sug) conversions.push({ index: i, suggestion: sug });
  });
  const converted = new Set(conversions.map(c => c.index));
  const photoSlides = list.map((s, i) => i).filter(i => !converted.has(i) && !(nonImageKinds ? new Set(nonImageKinds) : PHOTO_KINDS_EXCLUDED).has(list[i]?.kind) && !list[i]?.image);

  const tips = [];
  for (const c of conversions.slice(0, 2)) {
    tips.push(`Slide ${c.index + 1} : votre chiffre devient l’image (${DATA_ART[c.suggestion.id]}).`);
  }
  if (conversions.length > 2) tips.push(`${conversions.length - 2} autre${conversions.length - 2 > 1 ? 's' : ''} chiffre${conversions.length - 2 > 1 ? 's' : ''} mis en image.`);
  if (photoSlides.length) {
    const pages = photoSlides.slice(0, 4).map(i => i + 1).join(', ');
    const src = hasPhotoKey ? 'photos' : 'photos libres, crédit de l’auteur inclus';
    tips.push(`Pages ${pages}${photoSlides.length > 4 ? '…' : ''} : ${src}${imageTreatment === 'duotone' ? ', traitées en bichromie noir et champagne' : ''}. Sans photo pertinente, un visuel dessiné prend le relais.`);
  } else if (imageTreatment === 'duotone') {
    tips.push('Bichromie noir et champagne appliquée aux visuels.');
  }
  if (format === '4:5') {
    tips.push(thread === 'on'
      ? 'Carrousel : le fil continu relie vos slides d’un bord à l’autre.'
      : 'Carrousel : activez le fil continu (onglet Univers) pour relier vos slides.');
  }
  return { tips, conversions, photoSlides };
}
