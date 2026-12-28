/* Pictogrammes Lucide (ISC) choisis selon le sens du libellé.
 * Données : vendor/lucide-icons.esm.js (sous-ensemble extrait du paquet lucide, sans modification).
 * Utilisé par le dessin canvas natif (Path2D) et par les schémas AntV (SVG inline).
 */
import ICONS from '../../vendor/lucide-icons.esm.js';

export { ICONS };

// Familles de mots (texte sans accents) → icône. Un radical de 4 lettres ou plus couvre le
// début des mots (« mesur » → mesure, mesurer) ; un radical court exige le mot exact.
// Ordre = priorité. Règles génériques : aucune ne vise un texte précis.
export const ICON_LEXICON = [
  ['bot', ['agent', 'agents', 'robot', 'assistant', 'chatbot', 'automat', 'copilot']],
  ['brain', ['modele', 'modeles', 'ia', 'intelligen', 'raisonn', 'cerveau', 'percev', 'reflechi', 'llm', 'gpt']],
  ['target', ['objectif', 'but', 'cible', 'mission', 'vision', 'ambition', 'visee']],
  ['layers', ['contexte', 'couche', 'socle', 'architectur', 'plateforme', 'fondation']],
  ['database', ['donnee', 'donnees', 'data', 'base', 'memoire', 'historique', 'stock', 'crm']],
  ['wrench', ['outil', 'outils', 'logiciel', 'technique', 'maintenance', 'reparat']],
  ['workflow', ['process', 'processus', 'methode', 'flux', 'procedure', 'chaine', 'workflow', 'planifi', 'decoup']],
  ['zap', ['agir', 'action', 'actions', 'execut', 'rapid', 'vitesse', 'energie', 'instant', 'reactiv']],
  ['shield-check', ['securit', 'control', 'conform', 'fiab', 'confiance', 'risque', 'garant', 'protec', 'preuve', 'regle', 'regles', 'gouvernance', 'limite', 'limites', 'vigilan']],
  ['users', ['client', 'clients', 'equipe', 'equipes', 'humain', 'humains', 'collabor', 'talent', 'partenaire', 'utilisateur', 'public', 'communaut', 'collectif']],
  ['user', ['personne', 'manager', 'individu', 'profil', 'vous', 'moi', 'dirigeant']],
  ['chart-column', ['mesur', 'resultat', 'kpi', 'chiffre', 'indicateur', 'analys', 'statist', 'reporting']],
  ['trending-up', ['croissance', 'progres', 'tendance', 'evolution', 'hausse', 'gain', 'gains', 'rentab', 'roi']],
  ['search', ['recherch', 'explor', 'identifi', 'diagnost', 'audit', 'observ', 'decouv', 'enquete']],
  ['circle-check', ['verifi', 'valid', 'termin', 'fait', 'qualite', 'approuv', 'relecture', 'relire']],
  ['refresh-cw', ['corrig', 'ajust', 'adapt', 'iter', 'boucle', 'amelior', 'recommenc', 'apprend', 'apprendre', 'optimis']],
  ['clock', ['temps', 'delai', 'minute', 'minutes', 'heure', 'heures', 'duree', 'attente', 'ponctu']],
  ['calendar', ['planning', 'calendrier', 'agenda', 'date', 'jour', 'jours', 'semaine', 'mois', 'rendez']],
  ['lightbulb', ['idee', 'idees', 'clarte', 'innov', 'creati', 'inspir', 'insight', 'sens', 'simpl', 'comprendre']],
  ['message-circle', ['question', 'questions', 'dialogu', 'convers', 'echange', 'communi', 'reponse', 'feedback', 'message', 'avis', 'commentaire']],
  ['mail', ['mail', 'mails', 'email', 'courriel', 'newsletter', 'inbox']],
  ['file-text', ['document', 'contrat', 'rapport', 'contenu', 'texte', 'redig', 'note', 'dossier']],
  ['rocket', ['lanc', 'deploi', 'deploy', 'demarr', 'acceler', 'propuls', 'lancement']],
  ['compass', ['strateg', 'orient', 'direction', 'cap', 'boussole', 'trajectoire']],
  ['handshake', ['partenariat', 'accord', 'negoci', 'relation', 'vente', 'ventes', 'commercial', 'deal']],
  ['euro', ['cout', 'couts', 'prix', 'budget', 'euro', 'euros', 'marge', 'financ', 'tarif', 'economi', 'argent']],
  ['lock', ['confidential', 'acces', 'secret', 'rgpd', 'privee', 'chiffrement']],
  ['settings', ['param', 'configur', 'reglage', 'reglages', 'option', 'options']],
  ['puzzle', ['integr', 'compatib', 'assembl', 'brique', 'briques', 'module']],
  ['plug', ['connect', 'api', 'branch', 'connecteur', 'interface']],
  ['eye', ['visib', 'transparen', 'suivi', 'surveill', 'vue', 'voir', 'regard']],
  ['heart', ['satisfaction', 'emotion', 'fidel', 'engagement', 'passion', 'bien']],
  ['star', ['excellence', 'premium', 'reussi', 'reussite', 'priorit', 'essentiel']],
  ['award', ['certif', 'recompens', 'expert', 'expertise', 'label', 'trophee']],
  ['graduation-cap', ['format', 'competen', 'enseign', 'ecole', 'etudi', 'monter']],
  ['book-open', ['savoir', 'connaissance', 'guide', 'lecture', 'manuel', 'apprentissage']],
  ['megaphone', ['marketing', 'campagne', 'annonce', 'promo', 'diffus', 'linkedin']],
  ['shopping-cart', ['achat', 'achats', 'commande', 'ecommerce', 'panier', 'boutique']],
  ['car', ['vehicule', 'voiture', 'auto', 'automobile', 'mobilit', 'atelier', 'concession']],
  ['building', ['entreprise', 'societe', 'groupe', 'organisation', 'siege', 'agence', 'pme']],
  ['globe', ['international', 'monde', 'mondial', 'marche', 'global', 'web', 'internet']],
  ['map', ['territoire', 'carte', 'region', 'parcours', 'local', 'site', 'sites']],
  ['flag', ['jalon', 'decision', 'decid', 'etape', 'depart', 'arrivee', 'victoire']],
  ['scale', ['equilibre', 'arbitr', 'compar', 'juste', 'ethique', 'juridique', 'droit']],
  ['gauge', ['pilot', 'pilotage', 'efficac', 'performance', 'tableau', 'productiv', 'mesur', 'suivi', 'suivre']],
  ['list-checks', ['liste', 'checklist', 'tache', 'taches', 'priorite', 'todo']],
  ['pen-tool', ['design', 'creation', 'ecrire', 'graphi', 'visuel', 'maquette']],
  ['cpu', ['calcul', 'puissance', 'traitement', 'machine', 'serveur', 'informatique']],
  ['cloud', ['cloud', 'nuage', 'heberg', 'saas', 'distant']],
  ['smartphone', ['mobile', 'telephone', 'appli', 'application', 'sms']],
  ['headphones', ['support', 'service', 'assistance', 'sav', 'ecoute', 'appel', 'appels']],
  ['package', ['produit', 'produits', 'offre', 'livr', 'colis', 'livraison']],
  ['network', ['reseau', 'reseaux', 'ecosysteme', 'maillage']],
  ['route', ['chemin', 'itineraire', 'route', 'voie', 'feuille']],
  ['sparkles', ['magie', 'nouveau', 'nouveaute', 'unique', 'generati', 'waouh']]
];

// Repli sans faux sens : formes géométriques neutres, pas une icône « au hasard ».
export const NEUTRAL_ICONS = ['circle-dot', 'diamond', 'hexagon', 'square', 'triangle', 'octagon'];

export function foldWords(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function stemMatches(word, stem) {
  return stem.length >= 4 ? word.startsWith(stem) : word === stem;
}

/** Icône pour un libellé (prioritaire) puis sa description ; évite les doublons de `used`. */
export function pickIcon(label, desc = '', used = new Set()) {
  for (const words of [foldWords(label), foldWords(desc)]) {
    if (!words.length) continue;
    for (const [name, stems] of ICON_LEXICON) {
      if (used.has(name) || !ICONS[name]) continue;
      if (words.some(w => stems.some(st => stemMatches(w, st)))) return name;
    }
  }
  return NEUTRAL_ICONS.find(n => !used.has(n)) || NEUTRAL_ICONS[0];
}

/** Choix d'icônes distinctes pour une liste [{label, desc}] (ordre conservé). */
export function pickIcons(items) {
  const used = new Set();
  return (items || []).map(it => {
    const name = pickIcon(it?.label, it?.desc, used);
    used.add(name);
    return name;
  });
}

const pathCache = new Map();

/** Nœuds Lucide → Path2D (repère 24×24). Navigateur uniquement. */
export function iconPath(name) {
  if (typeof Path2D === 'undefined') return null;
  if (pathCache.has(name)) return pathCache.get(name);
  const nodes = ICONS[name];
  if (!nodes) return null;
  const p = new Path2D();
  for (const [tag, a] of nodes) {
    if (tag === 'path') p.addPath(new Path2D(a.d));
    else if (tag === 'circle') { p.moveTo(+a.cx + +a.r, +a.cy); p.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2); }
    else if (tag === 'ellipse') { p.moveTo(+a.cx + +a.rx, +a.cy); p.ellipse(+a.cx, +a.cy, +a.rx, +a.ry, 0, 0, Math.PI * 2); }
    else if (tag === 'rect') { const q = new Path2D(); q.roundRect(+a.x || 0, +a.y || 0, +a.width, +a.height, +(a.rx || 0)); p.addPath(q); }
    else if (tag === 'line') { p.moveTo(+a.x1, +a.y1); p.lineTo(+a.x2, +a.y2); }
    else if (tag === 'polyline' || tag === 'polygon') {
      const n = String(a.points).trim().split(/[\s,]+/).map(Number);
      p.moveTo(n[0], n[1]);
      for (let i = 2; i < n.length; i += 2) p.lineTo(n[i], n[i + 1]);
      if (tag === 'polygon') p.closePath();
    }
  }
  pathCache.set(name, p);
  return p;
}

/** Dessine l'icône en trait fin (style « luxe » : 1,25 sur la grille 24). */
export function drawIcon(ctx, name, x, y, size, color, stroke = 1.25) {
  const p = iconPath(name);
  if (!p) return false;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = stroke;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(p);
  ctx.restore();
  return true;
}

const ATTR_OK = /^[a-z][a-z0-9-]*$/i;
const VALUE_OK = /^[0-9a-zA-Z .,\-]*$/;

/** SVG autonome d'une ligne (pour la syntaxe AntV) : trait explicite, aucun remplissage. */
export function iconSvgMarkup(name, color = '#000000', stroke = 1.5) {
  const nodes = ICONS[name] || ICONS[NEUTRAL_ICONS[0]];
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(String(color)) ? color : '#000000';
  const body = nodes.map(([tag, a]) => {
    const attrs = Object.entries(a)
      .filter(([k, v]) => ATTR_OK.test(k) && VALUE_OK.test(String(v)))
      .map(([k, v]) => `${k}="${v}"`).join(' ');
    return `<${tag} ${attrs}/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="none" stroke="${safeColor}" stroke-width="${Number(stroke) || 1.5}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
}
