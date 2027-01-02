/* Studio Exécutif PWA — Main controller (Mobile + PC, 3 free Voice Modes, Gemini DA + Local Fallback). */

import { isVoiceSupported, createDictation, speak, stopSpeaking, detectVoiceCommand } from './voice.js';
import { generateQaQuestionsWithGemini, evaluateQaAnswersWithGemini, generateCoachAdviceWithGemini, generatePostWithGemini, interpretEditWithGemini, rewriteSlideWithGemini, getGeminiKey, setGeminiKey, getPexelsKey, setPexelsKey, setPexelsOrientation, analyzeWithDA, generateLocalStoryboard, generateImageWithGemini, verifyImageWithGemini, generateFreeImagePollinations, searchFreePhotosMulti, urlToSafeDataUrl, STYLE_PROMPTS } from './gemini.js';
import { renderSlideToCanvas, clearImgCache, THEMES, VISUAL_STYLES, FONT_STYLES, BG_TEXTURES, CORNER_STYLES, SLIDE_KINDS, getDefaultChartData, onFontFallback } from './renderer.js';
import { analyzePitch } from './coach.js';
import { buildCoachReport, computeScoreProgression, formatReportText, validateGeminiCoachAdvice, durationBoundsFor } from './engine/coachreport.js';
import { buildSpeakerNotes, compareRuns, validateQaQuestions, validateQaEvaluation } from './engine/coachinsight.js';
import { createVoiceRecorder } from './coachaudio.js';
import { applyExpertReview, buildExpertReview } from './engine/coachexpert.js';
import { verifyQuotes } from './engine/coachprompt.js';
import { loadCoachHistory, saveCoachRun, clearCoachHistory, renderProgressionChart, renderCoachReport, renderGeminiAdvice, exportCoachReportPdf, syncCoachGeminiVisibility, renderCompare, renderCoachClips, renderQaQuestions, renderQaEvaluation } from './coachreport.js';
import { exportPdf, exportPptx, exportPng, exportJson } from './exports.js';
import { fitProjectFile, checkProjectFileSize, PROJECT_FORMAT } from './engine/projectfile.js';
import { saveProjectState, loadProjectState, compressImageDataUrl, resolvePendingImages, clearProjectState } from './storage.js';
import { normalizeSlide, normalizeDiagnostic, normalizeDeckPayload, normalizeProject, normalizePalette, safeJsonParse, MAX_IMPORTED_SLIDES, VALID_KINDS } from './engine/normalize.js';
import { applyToAllDirections, syncTextAcross, contentSnapshot, contentDiff, CONTENT_FIELDS } from './engine/dirsync.js';
import { blankSlideOf, auditDeck } from './engine/slideoptim.js';
import { studioPlan } from './engine/briefplan.js';
import { initOptimUI } from './optimui.js';
import { detectSubject, suggestDepthWord } from './depth.js';
import { checkImageLimits, checkDataUrlLimits, MAX_IMAGE_BYTES } from './engine/imgheader.js';
import { preloadLexicon, hashSlideText, getLexicon } from './engine/semantic.js';
import { initImports, prepareAnalysis, withDataSlides, placePhotos, renderGallery, renderSourceList, resetImports } from './importui.js';
import { analyzeDeck } from './engine/narrative.js';
import { preloadMetaphors, generateConceptsForDeck, buildThreeDirections } from './engine/creative.js';
import { getUniverse, familyToKind, computeSlideLayout, resolvePalette } from './engine/layout.js';
import { selectBestImage, isImageStale, computeAspectRatioForBox } from './engine/visual.js';
import { planGenerativeVisuals, bankThreshold, fallbackStrategy, lockGenerative } from './engine/genvisual.js';
import { imageVerdict, buildStyleBible, buildSlideImagePrompt, buildCompactPrompt, applyRefinement, planProviders, generateCustomImage, PROVIDER_LABELS } from './engine/imagegen.js';
import { getOpenAIKey, setOpenAIKey, generateImageWithOpenAI } from './openai.js';
import { buildLinkedInPost, validateGeminiPost } from './engine/post.js';
import { slideDataIssues, exportIssuesMessage } from './engine/chartdata.js';
import { parseEditCommand, sanitizeActions } from './engine/edit.js';
import { listOf, classifySlideText, isDeckLevel, integrateContent, applyLocalInstruction, meaningShift, validateSlideRewrite, snapshotDeck, restoreDeckLists, createHistory, formHint, splitLongText, canShorten } from './engine/slideadd.js';
import { paletteSuggestions, scopeLabel } from './engine/palette.js';
import { initPalette } from './cmdk.js';
import { clearDiagramCache } from './infographic.js';
import { normalizeHumorBeats } from './engine/animate.js';
import { extractDominantColors, buildBrandPalette, brandToThemePalette } from './engine/brand.js';
import { imageConceptsForDirection, collectUsedUrls, missingImageIndices, packDirections, migrateProject } from './engine/dirimages.js';
import { FONT_PAIRS, getFontPair, normalizeFontSettings, availableWeightLevels } from './engine/fontpairs.js';
import { ensureFontsLoaded, loadPreviewFonts, failedFontFamilies } from './fonts.js';
import { captureState, restoreState, createUndoRedo } from './engine/history.js';
import { initDirectEdit } from './directedit.js';
import { initRailOps } from './railops.js';
import { initPresent } from './present.js';

preloadLexicon().catch(() => {});
preloadMetaphors().catch(() => {});

const CHART_KINDS = ['radar', 'bar', 'line', 'donut'];
const LIST_KINDS = ['pillars', 'timeline', 'cycle'];
/** Étapes affichées par un cycle (même règle que le moteur : moins de 3 étapes → les 4 étapes par défaut). */
const cycleStepsOf = s => listOf({ ...s, kind: 'cycle' }).items;
const QUOTE_KINDS = ['quote', 'infographic'];
const NON_IMAGE_KINDS = ['cycle', 'pillars', 'timeline', 'split', 'quote', 'infographic', 'typo', 'closing', 'dots', 'dial', 'units', ...CHART_KINDS];
// Barre de commande : ce que la saisie ajoute selon la forme de la slide (texte d'exemple du champ)
const ADD_NOUNS = { pillars: 'un pilier', timeline: 'une étape', cycle: 'une étape', bar: 'une donnée', line: 'une donnée', donut: 'une donnée', radar: 'une donnée', metrics: 'un chiffre clé', quote: 'une citation', infographic: 'une citation', cover: 'un sous-titre' };
const $ = id => document.getElementById(id);
const escapeHtml = s => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

let deckVersion = 0;
let userMutatedState = false;
function bumpDeckVersion() {
  deckVersion++;
  userMutatedState = true;
  // Nouveau deck : le préchargement des autres directions s'arrête tout de suite (aucune requête orpheline)
  bgStopRequested = true;
  bgAbort?.abort();
}
function markUserMutated() { userMutatedState = true; }

function ensureImageKindForSlide(slide) {
  if (!slide || !NON_IMAGE_KINDS.includes(slide.kind)) return true;
  if (typeof confirm !== 'function' || confirm('Cette slide est en mode graphique/texte. La convertir en « Photo + Texte » pour afficher votre image ?')) {
    slide.kind = 'photo-round';
    return true;
  }
  return false;
}

const state = {
  step: 1,
  idea: '',
  audience: 'Dirigeants',
  customAudience: '',
  objective: 'expliquer',
  tone: 'sobre',
  format: '4:5',
  pageCount: 'auto',
  imageStyle: 'photoreal',
  universeId: 'executif',
  themeId: 'executif',
  customPalette: null,
  visualStyle: 'editorial',
  fontStyle: 'serif-exec',
  // Paire de polices (titres + texte), taille des titres et graisse : appliquées à tout le support
  fontPair: { id: 'signature', titleScale: 1, weight: 'normal' },
  bgTexture: 'solid',
  // Fil continu : une ligne traverse toutes les slides du carrousel (panorama)
  thread: 'off',
  // Traitement des photos : naturel ou bichromie noir et champagne
  imageTreatment: 'duotone',
  corners: 'sharp',
  titleAlign: 'left',
  imagePreset: 'photo',
  author: '',
  // Accroche du pied de la dernière slide : vide par défaut (le sujet du support s'affiche à la place)
  tagline: '',
  theme: '',
  voiceReadout: true,
  diagnostic: null,
  directions: [],
  activeDirection: 0,
  slides: [],
  active: 0,
  generating: false,
  exporting: false,
  stopRequested: false
};
// Temps 2 (manipulation directe) : présentation plein écran, opérations du rail, aperçu au survol
let present = null;
let railOps = null;
// Temps 3 : barre de commande (Ctrl+K)
let palette = null;
let previewState = null;
let formatShown = '';
// Valeurs d'un projet vierge (« Nouveau projet ») : copie prise avant toute restauration
const INITIAL_STATE = JSON.parse(JSON.stringify(state));
// Vrai pendant « Nouveau projet » : aucune sauvegarde n'est alors écrite
let resetting = false;

// Appelée à chaque changement d'état (chargement d'une slide, génération, export, rendu des miniatures),
// regroupée sur la prochaine image : plus de scrutation du DOM 5 fois par seconde au repos.
let busyRaf = 0;
function busyChanged() {
  if (busyRaf) return;
  const run = () => { busyRaf = 0; syncBusyUI(); };
  busyRaf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 16);
}

function clampActive() {
  if (!state.slides.length) { state.active = 0; return; }
  if (state.active >= state.slides.length) state.active = state.slides.length - 1;
  if (state.active < 0) state.active = 0;
}

function hasAnySlideImage() {
  const has = list => (Array.isArray(list) ? list : []).some(s => typeof s?.image === 'string' && s.image.length > 0);
  return has(state.slides) || (state.directions || []).some(d => has(d?.slides));
}

function confirmOverwriteIfImages(actionLabel = 'remplacer le projet actuel') {
  if (!hasAnySlideImage()) return true;
  return window.confirm(`Certaines slides contiennent déjà des images. Voulez-vous vraiment ${actionLabel} ?`);
}

function hidePhotoPicker() {
  $('ov-grid')?.classList.add('hidden');
  $('ov-msg')?.classList.add('hidden');
}

function updateKindBadge(kind) {
  const badge = $('active-kind-badge');
  if (!badge) return;
  badge.textContent = SLIDE_KINDS.find(k => k.id === kind)?.label || kind;
}

/* Plan des visuels génératifs mémoïsé sur une signature des textes du deck : il n'est recalculé que si
 * un titre, une conclusion, une forme ou une direction change (pas à chaque rendu ni au glisser du cadrage). */
const genPlanCache = new Map();
function genPlanFor(slides) {
  const list = Array.isArray(slides) ? slides : [];
  const sig = list.map(s => `${s?.title || ''}\u0001${s?.caption || ''}\u0001${s?.analysis?.keyMessage || ''}\u0001${s?.kind || ''}\u0001${s?.directionId || ''}`).join('\u0002');
  let plan = genPlanCache.get(sig);
  if (!plan) {
    plan = planGenerativeVisuals(list);
    if (genPlanCache.size >= 8) genPlanCache.delete(genPlanCache.keys().next().value);
    genPlanCache.set(sig, plan);
  }
  return plan;
}

const meta = (slides = state.slides) => ({
  format: state.format,
  author: state.author,
  theme: state.theme,
  tagline: state.tagline,
  universeId: state.universeId,
  themeId: state.themeId,
  customPalette: state.customPalette,
  visualStyle: state.visualStyle,
  fontStyle: state.fontStyle,
  bgTexture: state.bgTexture,
  thread: state.thread === 'on',
  imageTreatment: state.imageTreatment === 'duotone' ? 'duotone' : 'none',
  corners: state.corners,
  titleAlign: state.titleAlign,
  brandLogo: state.universeId === 'marque' ? (state.brandLogo || '') : '',
  fontPair: state.fontPair,
  // Visuels génératifs (sans photo) : icônes et motifs répartis sur tout le deck, famille de la direction
  genPlan: genPlanFor(slides)
});

const statusTimers = {};
function setStatus(id, msg, type = '') {
  const el = $(id);
  if (!el) return;
  clearTimeout(statusTimers[id]);
  if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.textContent = msg;
  if (id === 'stage3-status') el.title = msg;
  el.className = 'status-banner' + (type ? ' ' + type : '');
  // Studio : le message s'efface de lui-même (sauf erreur), pour ne pas masquer la slide
  if (id === 'stage3-status' && type !== 'err') {
    statusTimers[id] = setTimeout(() => el.classList.add('hidden'), 6500);
  }
}

function updateKeyBadge() {
  const g = !!getGeminiKey();
  const o = !!getOpenAIKey();
  $('key-dot').classList.toggle('ok', g || o);
  $('key-label').textContent = g && o ? 'Gemini + OpenAI' : g ? 'Gemini prêt' : o ? 'OpenAI prêt' : 'Clés IA';
  updateNoKeyBanner();
  updateSourceToggle();
  syncCoachGeminiUI();
}

function updateVoiceToggle() {
  const b = $('btn-voice-out');
  b.setAttribute('aria-pressed', String(state.voiceReadout));
  b.textContent = state.voiceReadout ? 'Voix du DA' : 'Voix coupée';
  b.dataset.icon = state.voiceReadout ? 'volume-2' : 'volume-x';
}

function syncThemePills() {
  if (!THEMES[state.themeId]) state.themeId = 'executif';
  $('theme-pills')?.querySelectorAll('.theme-btn').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.theme === state.themeId));
  });
}

function syncVStylePills() {
  if (!VISUAL_STYLES.some(v => v.id === state.visualStyle)) state.visualStyle = 'editorial';
  $('vstyle-pills')?.querySelectorAll('.shape-pill').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.vstyle === state.visualStyle));
  });
}

function syncUniverseCards() {
  $('universe-cards')?.querySelectorAll('.ver-card').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.universe === state.universeId));
  });
}

function renderConceptCards(slide) {
  const box = $('concept-cards');
  if (!box) return;
  const list = Array.isArray(slide?.concepts) ? slide.concepts : [];
  if (!list.length) { box.innerHTML = ''; return; }
  const activeIdx = slide.conceptChosen?.index ?? 0;
  box.innerHTML = list.map((c, idx) => `
    <button type="button" class="concept-card" data-cidx="${idx}" aria-pressed="${idx === activeIdx}">
      <strong>${escapeHtml(c.id || String.fromCharCode(65 + idx))} · ${escapeHtml(c.approach || '')}</strong>
      <small>${escapeHtml(c.family || '')}</small>
    </button>
  `).join('');
}

function renderMissingBox(s) {
  const box = $('missing-box');
  const title = $('missing-title');
  const actions = $('missing-actions');
  if (!box || !actions || !s) return;
  const missing = [];
  if (isImageStale(s)) {
    missing.push({ act: 'add-photo', label: 'Image à mettre à jour' });
  }
  if (!s.image && !NON_IMAGE_KINDS.includes(s.kind)) {
    missing.push({ act: 'add-photo', label: '+ Choisir une photo' });
    // Couverture : pas de radar ni de graphique proposés (U-15)
    if (s.kind !== 'cover') {
      missing.push({ act: 'to-radar', label: '+ Mettre un radar' });
      missing.push({ act: 'to-bar', label: '+ Mettre un graphique' });
    }
  }
  if (!(s.caption || '').trim()) {
    missing.push({ act: 'add-caption', label: s.kind === 'cover' ? '+ Ajouter un sous-titre' : '+ Ajouter une conclusion' });
  }
  if (!s.kpiPending && !(s.leftCol || '').trim() && !(s.rightCol || '').trim() && !['closing', 'infographic', 'quote', 'pillars', 'typo'].includes(s.kind)) {
    missing.push({ act: 'add-kpis', label: '+ Ajouter 2 chiffres clés' });
  }
  // Fidélité des chiffres : données à compléter, exemple ou import partiel, signalés dans l'éditeur
  for (const issue of slideDataIssues(s)) {
    const act = issue.code === 'kpi-incomplete' ? 'fill-kpis' : (issue.code.startsWith('chart') ? 'fill-chart' : 'data-warning');
    missing.unshift({ act, label: issue.message, issue: true });
  }
  if (missing.length) {
    box.classList.remove('complete');
    setTextIfChanged(title, `${missing.length} élément${missing.length > 1 ? 's' : ''} à compléter`);
    setHtmlIfChanged(actions, missing.map(m => `<button type="button" class="shape-pill${m.issue ? ' data-issue' : ''}" data-missing="${m.act}">${escapeHtml(m.label)}</button>`).join(''));
  } else {
    box.classList.add('complete');
    setTextIfChanged(title, 'Slide complète · variantes possibles');
    setHtmlIfChanged(actions, `
      <button type="button" class="shape-pill" data-missing="add-photo">Changer la photo</button>
      <button type="button" class="shape-pill" data-missing="to-radar">Passer en radar</button>
      <button type="button" class="shape-pill" data-missing="to-bar">Passer en barres</button>
    `);
  }
}
/* Mises à jour DOM sans effet quand rien ne change (frappe : pas de nouvelle mise en page du panneau à chaque touche) */
function setTextIfChanged(el, txt) { if (el.textContent !== txt) el.textContent = txt; }
const lastHtml = new WeakMap();
function setHtmlIfChanged(el, html) { if (lastHtml.get(el) !== html) { lastHtml.set(el, html); el.innerHTML = html; } }

function syncDesignPills() {
  $('font-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.font === state.fontStyle)));
  $('texture-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.texture === state.bgTexture)));
  $('corner-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.corner === state.corners)));
  $('align-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.align === state.titleAlign)));
  $('imgtreat-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.imgtreat === (state.imageTreatment === 'duotone' ? 'duotone' : 'none'))));
  $('pills-imgtreat')?.querySelectorAll('.pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === (state.imageTreatment === 'none' ? 'none' : 'duotone'))));
  $('thread-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.thread === (state.thread === 'on' ? 'on' : 'off'))));
  syncUniverseCards();
}

function syncPresetPills() {
  $('preset-pills')?.querySelectorAll('.shape-pill').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.preset === state.imagePreset));
  });
}

function syncShapePills(kind) {
  for (const id of ['shape-pills', 'shape-quick']) {
    $(id)?.querySelectorAll('.shape-pill[data-kind]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    });
  }
}

/* Formes qui ne dessinent jamais « Chiffre · colonne 1 / 2 » (vérifié sur le moteur de rendu, 4:5 et 16:9) ;
 * la citation ne les montre qu'en 16:9. Les valeurs déjà saisies sont conservées, seuls les champs sont masqués. */
const COLS_UNUSED_KINDS = ['typo', 'infographic', 'closing'];
function kindUsesCols(kind, format = state.format) {
  if (COLS_UNUSED_KINDS.includes(kind)) return false;
  if (kind === 'quote' && format !== '16:9') return false;
  return true;
}

function effectiveAudience() {
  if (state.audience === 'Personnalisée' && (state.customAudience || '').trim()) {
    return state.customAudience.trim();
  }
  return state.audience || 'Dirigeants';
}

function syncControlsFromState() {
  $('idea-input').value = state.idea || '';
  $('author-input').value = state.author || '';
  $('pages-select').value = String(state.pageCount || 'auto');
  const syncGroup = (id, val) => {
    $(id)?.querySelectorAll('.pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === val)));
  };
  syncGroup('pills-format', state.format);
  syncGroup('pills-audience', state.audience);
  syncGroup('pills-objective', state.objective);
  syncGroup('pills-tone', state.tone);
  syncGroup('pills-style', state.imageStyle);
  syncGroup('pills-imgtreat', state.imageTreatment === 'none' ? 'none' : 'duotone');
  if ($('audience-custom')) {
    $('audience-custom').value = state.customAudience || '';
    $('audience-custom').classList.toggle('hidden', state.audience !== 'Personnalisée');
  }
  syncThemePills();
  syncVStylePills();
  syncDesignPills();
  syncPresetPills();
  syncFontControls();
  updateVoiceToggle();
}

let saveTimer = null;
function setSaveIndicator(text, isWarn = false) {
  const el = $('save-indicator');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('warn', isWarn);
}

/** Listes de slides de toutes les directions (la direction active est `state.slides`). */
function allSlideLists() {
  return [state.slides, ...(state.directions || []).map((d, i) => (i === state.activeDirection ? null : d?.slides)).filter(Array.isArray)];
}
function hasPendingImages() {
  return allSlideLists().some(l => l.some(s => s && !s.image && s.pendingImageRef));
}
/** Images restées illisibles à la restauration : nouvelle lecture dès que la base répond. */
async function retryPendingImages() {
  if (!hasPendingImages()) return 0;
  const n = await resolvePendingImages(allSlideLists());
  if (n) {
    clearImgCache();
    if (state.step === 3) await renderStudio(true);
    setSaveIndicator(`${n} image${n > 1 ? 's' : ''} retrouvée${n > 1 ? 's' : ''} dans ce navigateur`, false);
  }
  return n;
}

function saveLocal(immediate = false) {
  try { optimUI?.refresh(); } catch { /* initialisation en cours */ }
  // Remise à zéro en cours : aucune écriture ne doit faire réapparaître l'ancien projet
  if (resetting) return;
  markUserMutated();
  const write = async () => {
    try { await retryPendingImages(); } catch { /* nouvelle tentative à la prochaine sauvegarde */ }
    // La direction active est dans `slides` : elle n'est pas écrite une seconde fois dans `directions`
    const snap = { ...state, directions: packDirections(state.directions, state.activeDirection), generating: false, exporting: false, stopRequested: false };
    const res = await saveProjectState(snap);
    if (!res.ok) {
      setSaveIndicator(res.error || 'Sauvegarde locale indisponible', true);
    } else if (res.pendingImages) {
      setSaveIndicator(`Enregistré · ${res.pendingImages} image${res.pendingImages > 1 ? 's' : ''} en attente de relecture (conservée${res.pendingImages > 1 ? 's' : ''})`, true);
    } else if (res.stripped) {
      setSaveIndicator('Projet sauvé sans les images (stockage saturé)', true);
    } else {
      setSaveIndicator('Enregistré dans ce navigateur', false);
    }
  };
  clearTimeout(saveTimer);
  saveTimer = null;
  pendingSave = null;
  if (immediate) write();
  else { pendingSave = write; saveTimer = setTimeout(() => { saveTimer = null; pendingSave = null; write(); }, 400); }
}
/** Sauvegarde différée encore en attente : écrite tout de suite (onglet masqué ou fermé). */
let pendingSave = null;
function flushPendingSave() {
  if (!pendingSave) return;
  const w = pendingSave;
  clearTimeout(saveTimer);
  saveTimer = null;
  pendingSave = null;
  w();
}
window.addEventListener('pagehide', flushPendingSave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPendingSave(); });

/* ---------- Voice Coordination (zero TTS/mic conflict) ---------- */
let coachTimer = null;
let coachStart = 0;
let coachTranscript = '';
let lastCmdAt = 0;
let coachSession = null;
let lastInterruptedCoachSession = null;
let activeCoachReport = null;
let activeCoachGeminiAdvice = null;
let coachFinishing = false;
let coachGeminiAbort = null;
// Coach V6 : capture locale de la voix, extraits audio par slide, répétition ciblée, questions-réponses
let coachVoice = null;
const coachClipsByReport = new Map(); // id du compte rendu -> Map(index de slide -> URL d'objet[])
let activeCompare = null; // { id, rows }
let coachQa = { questions: [], abort: null, listening: -1 };

function coachOrder() {
  return coachSession?.active && Array.isArray(coachSession.targets) && coachSession.targets.length ? coachSession.targets : null;
}
/** Slide suivante / précédente de la répétition : index, -1 = fin de l'essai, null = bloqué. */
function coachStepTarget(delta) {
  const order = coachOrder();
  if (!order) {
    const n = state.active + delta;
    if (n >= state.slides.length) return -1;
    return n < 0 ? null : n;
  }
  const pos = order.indexOf(state.active);
  const np = pos < 0 ? (delta > 0 ? 0 : -1) : pos + delta;
  if (np >= order.length) return -1;
  return np < 0 ? null : order[np];
}
function coachAtLast() {
  const order = coachOrder();
  return order ? order.indexOf(state.active) >= order.length - 1 : state.active >= state.slides.length - 1;
}
function rememberClips(reportId, rec) {
  if (!reportId || !rec) return;
  const map = new Map();
  for (const i of rec.slides()) {
    const urls = rec.clipsFor(i).map(b => URL.createObjectURL(b));
    if (urls.length) map.set(i, urls);
  }
  coachClipsByReport.set(reportId, map);
  // Mémoire : on ne garde les extraits que des 3 derniers comptes rendus
  while (coachClipsByReport.size > 3) {
    const [oldId, oldMap] = coachClipsByReport.entries().next().value;
    for (const urls of oldMap.values()) urls.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* ignoré */ } });
    coachClipsByReport.delete(oldId);
  }
  if (activeCoachReport?.id === reportId && isCoachReportOpen()) renderCoachClips(map);
}

function canUseCoachGemini() { return !!getGeminiKey() && !localAnalysisOnly(); }
function syncCoachGeminiUI() { syncCoachGeminiVisibility(canUseCoachGemini); }

function stripTrailingVoiceCmd(text) {
  return String(text || '')
    .replace(/(?:^|\s)(?:slide|page)\s+(?:suivante|pr[ée]c[ée]dente)\s*[.!?]*$/i, '')
    .replace(/(?:^|\s)(?:terminer|arr[êe]ter|finir)(?:\s+la\s+r[ée]p[ée]tition|\s+l['’]essai)?\s*[.!?]*$/i, '')
    .replace(/(?:^|\s)(?:voir\s+le\s+)?compte\s+rendu\s*[.!?]*$/i, '').trim();
}

function isCoachReportOpen() { return !!($('coach-report') && !$('coach-report').classList.contains('hidden')); }

function updateOpenReportButton() {
  const btn = $('btn-coach-open-report');
  if (!btn) return;
  const hasAny = !!activeCoachReport || !!lastInterruptedCoachSession || loadCoachHistory().length > 0;
  btn.classList.toggle('hidden', !hasAny || !!coachSession?.active);
}

function updateCoachNavButtons() {
  const prev = $('btn-coach-prev'), next = $('btn-coach-next');
  if (!prev || !next) return;
  const atLast = coachSession?.active ? coachAtLast() : state.active >= state.slides.length - 1;
  prev.disabled = coachSession?.active ? coachStepTarget(-1) === null : state.active <= 0;
  if (coachSession?.active && atLast) {
    next.disabled = false;
    next.dataset.icon = 'check';
    next.setAttribute('aria-label', 'Terminer la répétition et voir le compte rendu');
    next.title = 'Dernière slide : terminer et voir le compte rendu';
  } else {
    next.disabled = atLast;
    next.dataset.icon = 'chevron-right';
    next.setAttribute('aria-label', 'Slide suivante');
    next.title = '';
  }
}

function commitCurrentCoachSlide(stripCmd = false) {
  if (!coachSession?.active) return;
  const entry = coachSession.slides[state.active];
  if (!entry) return;
  entry.visited = true;
  entry.rawSec += coachStart ? Math.max(0, (Date.now() - coachStart) / 1000) : 0;
  const spoken = stripCmd ? stripTrailingVoiceCmd(coachTranscript) : String(coachTranscript || '').trim();
  if (spoken) entry.transcripts.push(spoken);
  coachVoice?.cut(state.active);
  coachTranscript = '';
  coachStart = Date.now();
}

function showCoachLive() {
  $('stage-4')?.classList.remove('is-report');
  $('coach-live')?.classList.remove('hidden');
  $('coach-report')?.classList.add('hidden');
  updateOpenReportButton();
}

function openCoachReport(report, history = loadCoachHistory()) {
  if (!report) return;
  activeCoachReport = report;
  activeCoachGeminiAdvice = null;
  coachGeminiAbort?.abort();
  $('stage-4')?.classList.add('is-report');
  $('coach-live')?.classList.add('hidden');
  $('coach-report')?.classList.remove('hidden');
  setStatus('cr-status', '');
  setStatus('cr-gemini-status', '');
  renderGeminiAdvice(null);
  renderCoachReport(report, history, { canUseGemini: canUseCoachGemini, slides: state.slides });
  renderCoachClips(coachClipsByReport.get(report.id) || new Map());
  renderCompare(activeCompare?.id === report.id ? activeCompare.rows : null);
  coachQa.abort?.abort(); coachQa = { questions: [], abort: null, listening: -1 };
  stopQaDictation();
  renderQaQuestions([]); renderQaEvaluation([], [], null);
  setStatus('cr-qa-status', '');
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function finishCoachSession({ stripCmd = false } = {}) {
  if (!coachSession?.active && !lastInterruptedCoachSession) return;
  coachFinishing = true;
  try {
    let source = coachSession;
    if (coachSession?.active) {
      commitCurrentCoachSlide(stripCmd);
      coachSession.active = false;
      coachDictation.stop();
      clearInterval(coachTimer); coachTimer = null; coachStart = 0;
    } else {
      source = lastInterruptedCoachSession;
    }
    lastInterruptedCoachSession = null;
    const rec = coachVoice; coachVoice = null;
    const segments = (source?.slides || []).map((g, i) => ({ ...g, voiceFrames: rec ? rec.framesFor(i) : [] }));
    const report = buildCoachReport({
      slides: state.slides,
      segments,
      projectTitle: state.theme || state.slides[0]?.title || 'Présentation'
    });
    const targets = Array.isArray(source?.targets) && source.targets.length ? source.targets : null;
    if (!targets) applyExpertReview(report, state.slides); // un seul score, points forts et axes alignés sur le verdict
    let history;
    if (targets) {
      // Essai ciblé : comparé à l'essai de référence, non ajouté à l'historique (il fausserait la progression)
      report.targeted = true;
      report.targets = targets;
      report.baseline = source.baseline || null;
      report.improvements = (report.improvements || []).filter(t => !/non abordée/.test(t));
      if (!report.improvements.length) report.improvements = ['Slides ciblées bien reprises : relancez une répétition complète pour confirmer.'];
      activeCompare = { id: report.id, rows: compareRuns(source.baseline, report, targets) };
      history = loadCoachHistory();
    } else {
      activeCompare = null;
      history = (report.totalSec > 0 || report.totalWords > 0) ? saveCoachRun(report) : loadCoachHistory();
    }
    if (rec) rec.stop().then(() => rememberClips(report.id, rec)).catch(() => {});
    $('coach-target-banner')?.classList.add('hidden');
    updateCoachNavButtons();
    updateOpenReportButton();
    openCoachReport(report, history);
    // Analyse experte automatique : seulement si l'utilisateur l'a activée lui-même (consentement explicite)
    if (!targets && coachGeminiAutoEnabled() && canUseCoachGemini() && report.totalWords >= 25) setTimeout(() => $('btn-coach-gemini')?.click(), 50);
    if (report.globalScore !== null) speak(`Répétition terminée. Score global : ${report.globalScore} sur 100.`, state.voiceReadout);
  } finally {
    coachFinishing = false;
  }
}

function stopAllVoice(except = null) {
  stopSpeaking();
  if (except !== 'brief') briefDictation.stop();
  if (except !== 'refine') refineDictation.stop();
  if (except !== 'qa') stopQaDictation();
  if (except !== 'edit') {
    editDictation.stop();
    $('btn-mic-edit')?.classList.remove('listening');
    $('btn-mic-edit')?.setAttribute('aria-pressed', 'false');
  }
  if (except !== 'coach') {
    if (coachSession?.active && !coachFinishing) {
      commitCurrentCoachSlide();
      coachSession.active = false;
      lastInterruptedCoachSession = coachSession;
    }
    coachFinishing = true;
    try { coachDictation.stop(); } finally { coachFinishing = false; }
    clearInterval(coachTimer); coachTimer = null; coachStart = 0;
    coachVoice?.stop().catch(() => {});
  }
}


const briefDictation = createDictation({
  onState: listening => {
    $('btn-mic-brief').classList.toggle('listening', listening);
    $('btn-mic-brief').setAttribute('aria-pressed', String(listening));
    $('mic-brief-title').textContent = listening ? 'Écoute en cours… cliquez pour arrêter' : 'Dicter votre brief à la voix';
    $('mic-brief-sub').textContent = listening ? 'Parlez naturellement, vos idées s’écrivent en direct.' : (isVoiceSupported() ? 'Gratuit · 100 % navigateur' : 'Dictée indisponible sur ce navigateur : saisissez au clavier.');
  },
  onTranscript: combined => {
    $('idea-input').value = combined;
    state.idea = combined;
  },
  onError: msg => setStatus('stage1-status', msg, 'err')
});

// Dictée de la barre de retouche (Studio) : arrêtée par stopAllVoice comme les autres micros
const editDictation = createDictation({
  continuous: false,
  onState: listening => {
    $('btn-mic-edit')?.classList.toggle('listening', listening);
    $('btn-mic-edit')?.setAttribute('aria-pressed', String(listening));
  },
  onTranscript: (_c, spoken, isFinal) => {
    $('edit-command').value = spoken;
    // Barre de commande : la dictée choisit comme la saisie (action reconnue, sinon texte ou consigne)
    palette?.refresh();
    if (isFinal) { if (palette?.isOpen()) palette.activate(); else runEditCommand(); }
  },
  onError: msg => editFeedback(msg, true)
});

const refineDictation = createDictation({
  continuous: false,
  onState: listening => {
    $('btn-mic-refine').classList.toggle('listening', listening);
    $('btn-mic-refine').textContent = listening ? 'Arrêter' : 'Parler au DA';
    $('btn-mic-refine').dataset.icon = listening ? 'square-stop' : 'mic';
  },
  onTranscript: (_combined, spoken) => {
    $('da-refine-input').value = spoken;
  },
  onError: msg => setStatus('stage1-status', msg, 'err')
});

function resetCoachForSlide() {
  coachDictation?.resetSegment();
  coachTranscript = '';
  coachStart = coachDictation.isActive() ? Date.now() : 0;
  const prev = coachSession?.active ? coachSession.slides[state.active] : null;
  if (prev) prev.visited = true;
  if (coachSession?.active) coachVoice?.begin(state.active);
  const prior = prev?.transcripts?.length ? prev.transcripts.join(' ') : '';
  $('coach-transcript').textContent = prior || (coachDictation.isActive()
    ? 'Je vous écoute… présentez cette slide à voix haute.'
    : 'Appuyez sur « Démarrer la répétition » et présentez cette page.');
}

// Dernière erreur de micro de la répétition en cours (accès refusé, pas de micro)
let coachMicError = '';
const coachDictation = createDictation({
  continuous: true,
  onState: listening => {
    $('coach-panel')?.classList.toggle('is-recording', listening);
    $('btn-coach-rec').classList.toggle('listening', listening);
    $('btn-coach-rec').textContent = listening ? 'Terminer l’essai' : 'Démarrer la répétition';
    $('btn-coach-rec').dataset.icon = listening ? 'square-stop' : 'mic';
    if (!listening) {
      if (coachTimer) { clearInterval(coachTimer); coachTimer = null; }
      if (coachSession?.active && !coachFinishing) {
        commitCurrentCoachSlide();
        coachSession.active = false;
        coachStart = 0;
        coachVoice?.stop().catch(() => {});
        // Micro refusé ou absent (arrêt immédiat, rien d'entendu) : pas de compte rendu vide présenté comme une répétition (U-09)
        const heard = coachSession.slides.some(x => (x.transcripts || []).some(t => String(t).trim()));
        if (coachMicError || (!heard && Date.now() - (coachSession.startedAt || 0) < 3000)) {
          coachSession = null;
          lastInterruptedCoachSession = null;
          setStatus('coach-status', coachMicError || 'Micro non disponible : autorisez-le avec l’icône à gauche de l’adresse dans Chrome, puis relancez la répétition.', 'err');
        } else {
          lastInterruptedCoachSession = coachSession;
          setStatus('coach-status', 'Écoute interrompue par le navigateur : vos mesures sont conservées. Cliquez sur « Voir le compte rendu ».', '');
        }
        coachMicError = '';
      }
      updateCoachNavButtons(); updateOpenReportButton(); updateCoachMetrics();
    } else {
      updateCoachNavButtons(); updateOpenReportButton();
    }
  },
  onTranscript: (_combined, spoken, isFinal) => {
    coachTranscript = spoken;
    const prev = coachSession?.active ? coachSession.slides[state.active] : null;
    $('coach-transcript').textContent = [...(prev?.transcripts || []), spoken].filter(Boolean).join(' ') || 'En attente de votre voix…';
    if (isFinal && Date.now() - lastCmdAt > 1500) {
      const cmd = detectVoiceCommand(spoken.split(/\s+/).slice(-4).join(' '));
      if (cmd === 'next') {
        lastCmdAt = Date.now();
        const t = coachStepTarget(1);
        if (t === -1) { finishCoachSession({ stripCmd: true }); return; }
        if (t !== null) { commitCurrentCoachSlide(true); state.active = t; resetCoachForSlide(); renderCoachView(); }
      } else if (cmd === 'prev' && coachStepTarget(-1) !== null) {
        lastCmdAt = Date.now(); commitCurrentCoachSlide(true); state.active = coachStepTarget(-1); resetCoachForSlide(); renderCoachView();
      } else if (cmd === 'finish') {
        lastCmdAt = Date.now(); finishCoachSession({ stripCmd: true }); return;
      } else if (cmd === 'generate_images') {
        lastCmdAt = Date.now(); setStatus('coach-status', 'Commande vocale : génération des visuels manquants…', 'ok'); generateAllMissingImages();
      } else if (cmd === 'export_pdf') {
        lastCmdAt = Date.now(); setStatus('coach-status', 'Commande vocale : export PDF en cours…', 'ok'); $('btn-export-pdf')?.click();
      }
    }
    updateCoachMetrics();
  },
  onError: msg => { if (/micro/i.test(msg) && /refus|autoris/i.test(msg)) coachMicError = msg; setStatus('coach-status', msg, 'err'); }
});

function updateCoachMetrics() {
  const prev = coachSession?.active ? coachSession.slides[state.active] : null;
  const elapsed = (prev ? prev.rawSec : 0) + (coachStart ? (Date.now() - coachStart) / 1000 : 0);
  const fullTranscript = [...(prev?.transcripts || []), coachTranscript].filter(Boolean).join(' ');
  const res = analyzePitch(fullTranscript, elapsed, { slide: state.slides[state.active] || null });
  $('kpi-time').textContent = `${res.elapsedSec} s`;
  $('kpi-wpm').textContent = res.wpm ? `${res.wpm}` : '—';
  $('kpi-fillers').textContent = String(res.fillers);
  if ($('kpi-score')) $('kpi-score').textContent = res.words ? `${res.score}/100` : '—';
  $('kpi-box-wpm').className = 'kpi-box' + (res.wpm >= 115 && res.wpm <= 160 ? ' good' : res.wpm ? ' warn' : '');
  $('kpi-box-fillers').className = 'kpi-box' + (res.words && res.fillers === 0 ? ' good' : res.fillers > 2 ? ' warn' : '');
  if ($('kpi-box-score')) $('kpi-box-score').className = 'kpi-box' + (res.words ? (res.score >= 80 ? ' good' : res.score < 65 ? ' warn' : '') : '');
  $('coach-tips').innerHTML = res.tips.map(t => `<li>${escapeHtml(t)}</li>`).join('');
  // Signal en direct (visible pendant l'essai) : hors sujet ou message pas encore dit
  const alertEl = $('coach-live-alert');
  if (alertEl) {
    const txt = !coachSession?.active || !res.words ? '' : res.offTopic ? res.tips[0] : res.messageCovered === false ? res.tips[0] : res.messageCovered ? 'Message passé' : '';
    alertEl.textContent = txt;
    alertEl.className = `coach-live-alert${txt ? '' : ' hidden'}${res.offTopic ? ' is-off' : res.messageCovered ? ' is-ok' : ''}`;
  }
  const lvl = coachVoice?.active() ? coachVoice.level() : 0;
  if ($('coach-voice-fill')) $('coach-voice-fill').style.width = `${Math.min(100, Math.round(Math.sqrt(lvl) * 260))}%`;
  if ($('coach-voice-state')) $('coach-voice-state').textContent = !coachSession?.active ? 'Micro inactif' : !coachVoice?.active() ? 'Transcription seule' : lvl < 0.004 ? 'Silence' : lvl < 0.02 ? 'Voix faible' : 'Voix captée';
  $('coach-voice-meter')?.classList.toggle('hidden', !(coachSession?.active && coachVoice));
  return res;
}

async function renderCoachView() {
  if (!state.slides.length) return;
  clampActive();
  const s = state.slides[state.active];
  $('coach-frame').classList.toggle('wide', state.format === '16:9');
  $('coach-counter').textContent = `Slide ${state.active + 1} / ${state.slides.length}`;
  if (coachSession?.active && coachSession.slides[state.active]) coachSession.slides[state.active].visited = true;
  updateCoachNavButtons();
  updateOpenReportButton();
  renderSpeakerNotes(s);
  const order = coachOrder();
  const banner = $('coach-target-banner');
  if (banner) {
    banner.classList.toggle('hidden', !order);
    if (order) banner.textContent = `Répétition ciblée : slides ${order.map(i => i + 1).join(' et ')} (${Math.max(1, order.indexOf(state.active) + 1)} / ${order.length}). Comparaison avant / après à la fin.`;
  }
  await renderSlideToCanvas($('coach-canvas'), s, state.active, state.slides.length, meta());
  updateCoachMetrics();
}

function renderSpeakerNotes(s) {
  if (!$('coach-notes') || !s) return;
  const notes = buildSpeakerNotes(s, durationBoundsFor(s.kind));
  $('coach-notes-msg').textContent = notes.message || 'Slide sans titre : annoncez l’idée en une phrase.';
  $('coach-notes-support').textContent = notes.support;
  $('coach-notes-target').textContent = `Durée cible ${notes.target}`;
  $('coach-notes-points').innerHTML = notes.points.map(p => `<li>${escapeHtml(p)}</li>`).join('');
  $('coach-notes-figs').textContent = notes.figures.length ? `À citer : ${notes.figures.join(' · ')}` : '';
  const model = coachSession?.active && coachSession.models ? coachSession.models[state.active] : '';
  $('coach-notes-model')?.classList.toggle('hidden', !model);
  if ($('coach-notes-model')) $('coach-notes-model').textContent = model ? `Commencez par : « ${model} »` : '';
}

let autoGenDeck = '';
/* Aucun appel réseau sans action explicite : la génération automatique n'est armée que par une analyse
 * lancée par l'utilisateur (Analyser, nombre de pages, affiner, exemple) ou un clic de génération.
 * L'ouverture d'un .json et le rechargement d'une session la désarment. */
let autoImagesArmed = false;
function armAutoImages(on) { autoImagesArmed = !!on; if (!on) autoGenDeck = ''; }
function maybeAutoGenerateImages() {
  if (!autoImagesArmed || state.generating || !state.slides.length) return;
  const missing = missingImageIndices(state.slides, NON_IMAGE_KINDS, { skipGenerative: true }).length > 0;
  if (!missing) { preloadOtherDirections(); return; }
  // Une fois par deck et par direction : changer de direction lance les images de la nouvelle
  const key = `${deckVersion}|${state.activeDirection}`;
  if (autoGenDeck === key) return;
  autoGenDeck = key;
  if (!hasAnyAiKey()) setStatus('stage3-status', getPexelsKey() ? 'Recherche de photos Pexels en cours…' : 'Préparation des visuels éditoriaux…', '');
  generateAllMissingImages();
}

/* Onglets de navigation (barre du haut et barre mobile) : seuls éléments porteurs de data-step.
 * L'étape affichée est portée par <body data-active-step> (jamais data-step : un clic n'importe où
 * dans la page remontait jusqu'au body et relançait toute la reconstruction de l'écran). */
const NAV_STEP_SELECTOR = '.desktop-tabs [data-step], .mobile-nav [data-step]';
const navButtons = step => document.querySelectorAll(step ? `.desktop-tabs [data-step="${step}"], .mobile-nav [data-step="${step}"]` : NAV_STEP_SELECTOR);

/** Change d'étape. Sur l'étape déjà affichée : aucun effet, sauf `force` (projet ouvert ou exemple chargé
 *  pendant que l'étape est affichée : tout est reconstruit). */
function goStep(n, { force = false } = {}) {
  if (String(n) === document.body.dataset.activeStep && !force) return;
  stopAllVoice();
  // Sortie du Studio : saisie sur la slide validée, aperçu au survol retiré
  if (n !== 3) { directEdit?.reset(); cancelPreview(false); palette?.close({ restoreFocus: false }); }
  state.step = n;
  document.body.dataset.activeStep = String(n);
  [1, 2, 3, 4].forEach(i => {
    $('stage-' + i).classList.toggle('hidden', i !== n);
    navButtons(i).forEach(b => b.classList.toggle('active', i === n));
  });
  updateTabAvailability();
  if (n === 2) renderStoryboard();
  if (n === 3) { renderStudio(true).then(() => maybeAutoGenerateImages()); }
  if (n !== 4) coachGeminiAbort?.abort();
  if (n === 4) { showCoachLive(); renderCoachView(); }
  updateNewProjectButtons();
  window.scrollTo({ top: 0, behavior: n >= 3 ? 'auto' : 'smooth' });
}

/* ---------- DA Box & Storyboard ---------- */
function updateTabAvailability() {
  const hasSlides = state.slides.length > 0;
  navButtons().forEach(b => { if (b.dataset.step !== '1') b.disabled = !hasSlides; });
}

function renderDaBox() {
  updateTabAvailability();
  if (!state.diagnostic) { $('da-box').classList.add('hidden'); return; }
  $('da-box').classList.remove('hidden');
  $('da-count').textContent = `${state.slides.length} page${state.slides.length > 1 ? 's' : ''} · ${state.format}`;
  $('da-summary').textContent = state.diagnostic.summary || '';
  // Ce que le Studio va faire du texte (chiffres en image, photos, bichromie, fil), puis les conseils du DA
  const plan = studioPlan(state.slides, { format: state.format, imageTreatment: state.imageTreatment, thread: state.thread, hasPhotoKey: !!getPexelsKey() || hasAnyAiKey(), nonImageKinds: NON_IMAGE_KINDS });
  const daTips = (state.diagnostic.tips || []).filter(t => !/Basculez entre les 3 directions/.test(t));
  $('da-tips').innerHTML = [...plan.tips, ...daTips].slice(0, 6).map(t => `<li>${escapeHtml(t)}</li>`).join('');
}

function renderStoryboard() {
  $('sb-list').innerHTML = state.slides.map((s, i) => `
    <div class="sb-card" data-idx="${i}">
      <div class="sb-card-top">
        <span class="sb-num">Page ${String(i + 1).padStart(2, '0')} / ${String(state.slides.length).padStart(2, '0')}${s.narrativeRole ? ` · ${escapeHtml(s.narrativeRole)}` : ''}</span>
        <button type="button" class="btn btn-quiet btn-sm sb-del" data-idx="${i}" data-icon="x" title="Supprimer la page" aria-label="Supprimer la page ${i + 1}"></button>
      </div>
      <select class="txt select-mini sb-kind" data-idx="${i}" aria-label="Forme de la page ${i + 1}">
        ${SLIDE_KINDS.map(k => `<option value="${k.id}" ${s.kind === k.id ? 'selected' : ''}>${escapeHtml(k.label)}</option>`).join('')}
      </select>
      <textarea class="txt sb-title" data-idx="${i}" rows="2" placeholder="Titre court">${escapeHtml(s.title)}</textarea>
      <textarea class="txt sb-caption" data-idx="${i}" rows="2" placeholder="Conclusion">${escapeHtml(s.caption || '')}</textarea>
      <div class="sb-meta">
        <strong>Métaphore visuelle</strong>
        ${escapeHtml(s.visualMetaphor || 'Visuel éditorial gratuit (IA ou photothèque)')}
      </div>
    </div>
  `).join('');
}

/* Police indisponible pendant un rendu : signalée une fois par police (nom affiché), la police de repli est utilisée */
const fontFallbackShown = new Set();
onFontFallback(names => {
  const key = names.join('|') || '?';
  if (fontFallbackShown.has(key) || typeof document === 'undefined') return;
  fontFallbackShown.add(key);
  setStatus(state.step === 3 ? 'stage3-status' : 'stage1-status', `Police indisponible : ${names.join(', ') || 'police du thème'}. Une police de remplacement est utilisée ; l’export vous proposera de réessayer.`, 'err');
});

/* ---------- Studio View : slide centrale d'abord, rail mis à jour en place et en arrière-plan ---------- */
let studioRenderToken = 0;
let genAbort = null;

/** Miniatures du rail : rendues à échelle réduite (assez pour un écran haute densité, 9 à 11 fois moins de pixels). */
const THUMB_SCALE = 0.3;

/* Planificateur d'arrière-plan : une tâche courte par créneau libre (requestIdleCallback, sinon une par frame),
 * jamais avant que la slide centrale soit peinte. */
const idle = typeof requestIdleCallback === 'function'
  ? fn => requestIdleCallback(fn, { timeout: 160 })
  : fn => setTimeout(fn, 16);
const thumbQueue = new Set();
let thumbPumping = false;
function pumpThumbs() {
  if (thumbPumping) return;
  thumbPumping = true;
  idle(async () => {
    try {
      const it = thumbQueue.values().next();
      if (it.done) return;
      thumbQueue.delete(it.value);
      await drawThumb(it.value);
    } catch { /* miniature redessinée au prochain changement */ } finally {
      thumbPumping = false;
      if (thumbQueue.size) pumpThumbs();
      else busyChanged();
    }
  });
}

/** Redessine une miniature dans son propre canvas (aucun encodage JPEG, aucun nœud recréé). */
async function drawThumb(idx) {
  const btn = $('thumbs').children[idx];
  const s = state.slides[idx];
  if (!btn || !s) return;
  const cv = btn.querySelector('canvas');
  if (!cv) return;
  await renderSlideToCanvas(cv, s, idx, state.slides.length, { ...meta(), scale: THUMB_SCALE });
}

/** Miniatures à redessiner en arrière-plan (toutes si `indices` est absent), la slide active en premier. */
function queueThumbs(indices = null) {
  const list = indices || state.slides.map((_, i) => i);
  if (!indices) thumbQueue.clear();
  if (list.includes(state.active)) thumbQueue.add(state.active);
  for (const i of list) thumbQueue.add(i);
  pumpThumbs();
}

/** Une seule miniature, après la fin du geste (frappe, curseur) : un seul rendu pour toute une salve. */
const thumbDebounce = new Map();
function queueThumbLater(idx, delay = 250) {
  clearTimeout(thumbDebounce.get(idx));
  thumbDebounce.set(idx, setTimeout(() => { thumbDebounce.delete(idx); queueThumbs([idx]); requestDirectionCardsRefresh(); }, delay));
}

/** Compatibilité : miniature d'une slide redessinée aussitôt (après une image, une forme, une retouche). */
async function updateSingleThumb(idx) {
  thumbQueue.delete(idx);
  try { await drawThumb(idx); } catch { /* ignorée */ }
}

let lastSelectedThumb = -1;
function syncThumbSelection() {
  const kids = $('thumbs').children;
  for (let i = 0; i < kids.length; i++) {
    const on = i === state.active;
    if (kids[i].classList.contains('active') !== on) kids[i].classList.toggle('active', on);
    kids[i].setAttribute('aria-current', on ? 'true' : 'false');
  }
  // Miniature active visible dans le rail (sans déplacer le rail si elle l'est déjà)
  if (state.active !== lastSelectedThumb) {
    lastSelectedThumb = state.active;
    const cur = kids[state.active];
    const rail = $('thumbs');
    if (cur && rail.clientHeight) {
      const r = cur.getBoundingClientRect();
      const rr = rail.getBoundingClientRect();
      if (r.top < rr.top || r.bottom > rr.bottom || r.left < rr.left || r.right > rr.right) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
}

function makeThumbButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'thumb';
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  const sp = document.createElement('span');
  sp.className = 'thumb-num';
  // Raccourci au survol : sélectionne la slide et place le curseur dans « Ajouter sur cette slide »
  const plus = document.createElement('span');
  plus.className = 'thumb-add';
  // Pictogramme « texte » : le + rond entre deux miniatures sert à ajouter une slide
  plus.dataset.icon = 'type';
  plus.title = 'Ajouter un texte ou une consigne sur cette slide';
  plus.setAttribute('aria-hidden', 'true');
  // Menu de la miniature (Dupliquer, Supprimer, Monter, Descendre) et nouvelle slide juste après
  const more = document.createElement('span');
  more.className = 'thumb-more';
  more.dataset.icon = 'ellipsis';
  more.title = 'Actions de la slide (clic droit)';
  more.setAttribute('aria-hidden', 'true');
  const ins = document.createElement('span');
  ins.className = 'thumb-insert';
  ins.dataset.icon = 'plus';
  ins.title = 'Nouvelle slide ici';
  ins.setAttribute('aria-hidden', 'true');
  btn.draggable = true;
  btn.title = 'Glisser pour déplacer · clic droit : dupliquer, supprimer';
  btn.append(cv, sp, plus, more, ins);
  return btn;
}

/** Structure du rail alignée sur le deck : boutons ajoutés ou retirés en fin de liste seulement. */
function syncThumbsStructure() {
  const root = $('thumbs');
  const n = state.slides.length;
  const isWide = state.format === '16:9';
  while (root.children.length > n) root.lastElementChild.remove();
  while (root.children.length < n) root.append(makeThumbButton());
  for (let i = 0; i < n; i++) {
    const b = root.children[i];
    if (b.classList.contains('wide') !== isWide) b.classList.toggle('wide', isWide);
    const num = String(i + 1);
    const sp = b.querySelector('.thumb-num');
    if (sp && sp.textContent !== num) sp.textContent = num;
    if (b.getAttribute('aria-label') !== `Slide ${num}`) b.setAttribute('aria-label', `Slide ${num}`);
  }
}

/** Rail complet : structure en place puis miniatures redessinées une à une, en arrière-plan. */
function renderThumbs() {
  syncThumbsStructure();
  syncThumbSelection();
  queueThumbs();
}

// Clic sur une miniature (délégation : un seul écouteur, valable pour les boutons ajoutés ensuite)
$('thumbs')?.addEventListener('click', e => {
  const btn = e.target.closest?.('.thumb');
  if (!btn || btn.parentElement !== $('thumbs')) return;
  const i = Array.prototype.indexOf.call($('thumbs').children, btn);
  if (i < 0 || !state.slides[i]) return;
  const add = !!e.target.closest('.thumb-add');
  if (i !== state.active) { state.active = i; hidePhotoPicker(); renderStudio(false); }
  if (add) focusAddField();
});

function syncSlideEditors(s) {
  const kind = s.kind || 'photo';
  const isChart = CHART_KINDS.includes(kind);
  const isList = LIST_KINDS.includes(kind);
  const isQuote = QUOTE_KINDS.includes(kind);
  $('chart-data-wrap')?.classList.toggle('hidden', !isChart);
  if (isChart && $('edit-chart')) {
    // Aucune donnée d'exemple injectée : l'exemple reste une indication de saisie (placeholder)
    $('edit-chart').placeholder = `Exemple de saisie :\n${getDefaultChartData(kind)}`;
    $('edit-chart').value = s.chartData || '';
  }
  $('list-data-wrap')?.classList.toggle('hidden', !isList);
  if (isList && $('edit-list')) {
    const isCycle = kind === 'cycle';
    const lbl = $('edit-list-label');
    if (lbl) lbl.textContent = isCycle ? 'Étapes du cycle (une par ligne)' : 'Éléments (un par ligne : titre | explication)';
    $('edit-list').placeholder = isCycle ? 'Observer\nPlanifier\nAgir\nVérifier' : 'Étape 1 | Clarifier l’objectif\nÉtape 2 | Structurer les preuves\nÉtape 3 | Déployer simplement\nÉtape 4 | Mesurer l’impact';
    const items = isCycle ? cycleStepsOf(s) : (Array.isArray(s.pillars) ? s.pillars : []);
    $('edit-list').value = items.join('\n');
  }
  $('cols-wrap')?.classList.toggle('hidden', !kindUsesCols(kind));
  // Libellés selon la forme (I-04) : la couverture a un sous-titre et deux colonnes, pas une « conclusion » ni des « chiffres »
  const lab = (id, t) => { const el = document.querySelector(`label[for="${id}"]`); if (el && el.textContent !== t) el.textContent = t; };
  const DATA = ['metrics', 'dial', 'dots', 'units', 'split'];
  lab('edit-caption', kind === 'cover' ? 'Sous-titre' : kind === 'closing' ? 'Appel à l’action' : 'Texte sous le titre');
  lab('edit-left', DATA.includes(kind) ? (kind === 'dial' ? 'Durée de départ · libellé' : 'Chiffre 1 · libellé') : 'Colonne gauche');
  lab('edit-right', DATA.includes(kind) ? (kind === 'dial' ? 'Durée d’arrivée · libellé' : 'Chiffre 2 · libellé') : 'Colonne droite');
  $('quote-data-wrap')?.classList.toggle('hidden', !isQuote);
  if (isQuote && $('edit-quote')) {
    $('edit-quote').value = s.quote || '';
  }
  syncDepthPanel(s);
}

/* ---- Titre derrière le sujet (photo pleine page ou couverture avec photo) ---- */
const depthKey = src => `${String(src || '').length}:${String(src || '').slice(0, 48)}:${String(src || '').slice(-48)}`;
function depthEligible(s) { return !!(s && s.image && (s.kind === 'photo' || s.kind === 'cover')); }
function syncDepthPanel(s) {
  const ok = depthEligible(s);
  $('depth-wrap')?.classList.toggle('hidden', !ok);
  if (!ok) return;
  const has = !!(s.depthMask && s.depthFor === depthKey(s.image));
  if (document.activeElement !== $('edit-depth-word')) $('edit-depth-word').value = s.depthWord || '';
  $('btn-depth-off')?.classList.toggle('hidden', !has);
  $('btn-depth').textContent = has ? 'Détourer à nouveau' : 'Détourer';
}
$('edit-depth-word')?.addEventListener('input', () => {
  const s = state.slides[state.active]; if (!s) return;
  noteTypingBurst(`${state.active}:depth`, 'saisie du mot géant');
  s.depthWord = $('edit-depth-word').value.trim().slice(0, 14);
  paintSlideLive(); queueThumbLater(state.active, 250); saveLocal();
});
$('edit-depth-word')?.addEventListener('focusout', closeTypingBurst);
$('btn-depth')?.addEventListener('click', async () => {
  const idx = state.active; const s = state.slides[idx];
  if (!depthEligible(s)) return;
  const btn = $('btn-depth'); if (btn.disabled) return;
  btn.disabled = true;
  setStatus('depth-status', 'Détourage du sujet en cours (local, quelques secondes)…');
  try {
    const res = await detectSubject(s.image);
    if (state.slides[idx] !== s) return;
    pushUndo('titre derrière le sujet');
    if (!s.depthWord) s.depthWord = suggestDepthWord(s.title) || 'Titre';
    s.depthMask = res.mask;
    s.depthFor = depthKey(s.image);
    // La slide a pu changer pendant le détourage : on ne peint la scène que si elle est toujours affichée
    if (state.active === idx) {
      syncDepthPanel(s);
      await paintMain(s, idx, state.slides.length, meta());
    }
    queueThumbs([idx]); saveLocal();
    setStatus('depth-status', `Sujet détouré : « ${s.depthWord} » passe derrière. Modifiez le mot si besoin.`, 'ok');
  } catch (e) {
    setStatus('depth-status', e?.message || 'Détourage impossible sur cette photo.', 'err');
  } finally { btn.disabled = false; }
});
$('btn-depth-off')?.addEventListener('click', async () => {
  const s = state.slides[state.active]; if (!s) return;
  pushUndo('retrait du titre derrière le sujet');
  delete s.depthMask; delete s.depthFor; delete s.depthWord;
  syncDepthPanel(s);
  setStatus('depth-status', '');
  await paintMain(s, state.active, state.slides.length, meta()); queueThumbs([state.active]); saveLocal();
});

/* ---------- Cartes des 3 directions : recalculées seulement si leur contenu change ET si elles sont visibles ---------- */
let dirCardsToken = 0;
let dirCardsDirty = true;
let dirCardsVisible = false;

function syncDirectionCardsState() {
  $('direction-cards')?.querySelectorAll('.direction-card').forEach((b, i) => {
    b.setAttribute('aria-pressed', String(i === state.activeDirection));
  });
}

/** Empreinte d'un aperçu : tout ce que le moteur dessine (contenu, réglages, position), images par empreinte courte. */
function previewSig(slide, idx, total, m) {
  const sl = {};
  for (const k of Object.keys(slide || {})) {
    if (k === 'loading') continue;
    const v = slide[k];
    sl[k] = k === 'image' && typeof v === 'string' ? `${v.length}:${v.slice(0, 40)}:${v.slice(-40)}` : v;
  }
  const { _brandImg, brandLogo, ...rest } = m;
  return JSON.stringify([idx, total, rest, (brandLogo || '').length, sl]);
}

/** Demande de rafraîchissement : immédiat si les cartes sont à l'écran, sinon à leur prochaine apparition. */
function requestDirectionCardsRefresh() {
  dirCardsDirty = true;
  if (dirCardsVisible && state.step === 3) renderDirectionCards();
}

function renderDirectionCards() {
  const wrap = $('direction-cards-wrap');
  const box = $('direction-cards');
  if (!wrap || !box) return;
  dirCardsDirty = false;
  const dirs = Array.isArray(state.directions) ? state.directions : [];
  if (dirs.length < 2) {
    wrap.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  wrap.classList.remove('hidden');
  const badge = $('direction-palette-badge');
  if (badge) {
    badge.textContent = state.customPalette?.fromBrief
      ? `Palette du brief (${state.customPalette.bg} · ${state.customPalette.ink} · ${state.customPalette.accent})`
      : `Palette partagée · ${THEMES[state.themeId]?.label || state.themeId}`;
  }
  const token = ++dirCardsToken;
  const isWide = state.format === '16:9';
  // Structure créée une fois (nombre de directions inchangé : textes mis à jour en place)
  if (box.children.length !== dirs.length) {
    box.innerHTML = dirs.map((d, idx) => `
      <button type="button" class="direction-card" data-dir="${idx}" aria-pressed="${idx === state.activeDirection}">
        <strong></strong>
        <small></small>
        <div class="direction-thumbs" data-dir-thumbs="${idx}"></div>
      </button>
    `).join('');
  }
  const jobs = [];
  dirs.forEach((d, di) => {
    const card = box.children[di];
    const label = d.label || `Direction ${di + 1}`;
    if (card.querySelector('strong').textContent !== label) card.querySelector('strong').textContent = label;
    if (card.querySelector('small').textContent !== (d.desc || '')) card.querySelector('small').textContent = d.desc || '';
    card.setAttribute('aria-pressed', String(di === state.activeDirection));
    const dSlides = Array.isArray(d.slides) ? d.slides : [];
    // Aperçu : la première page puis des pages à image de CETTE direction (ses propres visuels)
    const imgIdx = dSlides.map((sl, i) => i).filter(i => i > 0 && !NON_IMAGE_KINDS.includes(dSlides[i]?.kind));
    const sampleIndices = [0, ...imgIdx, Math.min(2, Math.max(0, dSlides.length - 1)), Math.max(0, dSlides.length - 1)]
      .filter((v, i, a) => a.indexOf(v) === i)
      .slice(0, 3)
      .filter(si => dSlides[si]);
    const dMeta = {
      ...meta(dSlides),
      fontStyle: d.fontStyle || state.fontStyle,
      visualStyle: d.visualStyle || state.visualStyle,
      titleAlign: d.titleAlign || state.titleAlign,
      scale: 0.22
    };
    const holder = card.querySelector('.direction-thumbs');
    while (holder.children.length > sampleIndices.length) holder.lastElementChild.remove();
    sampleIndices.forEach((si, k) => {
      let cv = holder.children[k];
      if (!cv) {
        cv = document.createElement('canvas');
        cv.setAttribute('role', 'img');
        holder.append(cv);
      }
      cv.className = 'direction-thumb' + (isWide ? ' wide' : '');
      cv.setAttribute('aria-label', `${d.shortLabel || 'Direction'} — Page ${si + 1}`);
      const sig = previewSig(dSlides[si], si, dSlides.length, dMeta);
      if (cv.__sig !== sig) jobs.push({ cv, slide: dSlides[si], si, total: dSlides.length, dMeta, sig });
    });
  });
  // Aperçus modifiés seulement, un par créneau libre
  const next = () => {
    if (token !== dirCardsToken || !jobs.length) return;
    idle(async () => {
      if (token !== dirCardsToken) return;
      const j = jobs.shift();
      try {
        if (await renderSlideToCanvas(j.cv, j.slide, j.si, j.total, j.dMeta) !== false) j.cv.__sig = j.sig;
      } catch { /* aperçu redessiné au prochain changement */ }
      next();
    });
  };
  next();
}

// Cartes visibles (onglet Direction ouvert et panneau à l'écran) : rafraîchies seulement à ce moment-là
if (typeof IntersectionObserver === 'function' && $('sec-direction')) {
  new IntersectionObserver(entries => {
    for (const e of entries) {
      dirCardsVisible = e.isIntersecting;
      if (dirCardsVisible && dirCardsDirty && state.step === 3) renderDirectionCards();
    }
  }).observe($('sec-direction'));
} else {
  dirCardsVisible = true;
}

async function switchDirection(idx) {
  const dirs = Array.isArray(state.directions) ? state.directions : [];
  if (idx < 0 || idx >= dirs.length) return;
  // Bascule immédiate : la génération en cours s'arrête, les images déjà obtenues restent dans leur direction
  if (state.generating) {
    state.stopRequested = true;
    genAbort?.abort();
    // Génération interrompue par la bascule : elle reprendra au retour sur cette direction
    autoGenDeck = '';
  }
  await stopBackgroundImages();
  // Attendre la fin réelle de la génération arrêtée (sinon la nouvelle direction ne lançait pas ses images)
  if (fgRunning) { try { await fgRunning; } catch { /* arrêt */ } }
  if (state.directions[state.activeDirection]) {
    state.directions[state.activeDirection].slides = state.slides;
  }
  state.activeDirection = idx;
  const d = dirs[idx];
  state.slides = Array.isArray(d.slides) ? d.slides : state.slides;
  if (d.fontStyle) state.fontStyle = d.fontStyle;
  if (d.visualStyle) state.visualStyle = d.visualStyle;
  if (d.titleAlign) state.titleAlign = d.titleAlign;
  clampActive();
  syncDirectionCardsState();
  syncVStylePills();
  syncDesignPills();
  saveLocal();
  await renderStudio(true);
  setStatus('stage3-status', `${d.label} appliquée sur tout le deck (avec ses propres images).`, 'ok');
  if (state.step === 3) maybeAutoGenerateImages();
}

/* Slide affichée : rendue avec ses zones de texte (édition directe) ; le champ en cours de saisie est masqué
 * (la zone de saisie le remplace). Miniatures, aperçus et exports ne passent jamais par ici. */
let directEdit = null;
function paintMain(slide, idx, total, m) {
  return renderSlideToCanvas($('slide-canvas'), slide, idx, total, { ...m, hitRegions: true, hideField: directEdit?.hideFieldFor(slide) || null })
    .then(r => { if (r !== false) directEdit?.refresh(); return r; });
}

async function renderStudio(rebuildThumbs = false) {
  updateNoKeyBanner();
  if (!state.slides.length) return;
  clampActive();
  const tok = ++studioRenderToken;
  const activeIdx = state.active;
  const s = state.slides[activeIdx];
  $('studio-frame').classList.toggle('wide', state.format === '16:9');
  $('slide-counter').textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(state.slides.length).padStart(2, '0')}`;
  const projTitle = state.theme || String(state.slides[0]?.title || 'Sans titre').replace(/\n/g, ' ');
  const cut = !!(state.idea && state.theme && state.idea.length > state.theme.length && state.idea.startsWith(state.theme));
  $('studio-project-title').textContent = cut ? `${projTitle.trim()}…` : projTitle;
  $('rail-count').textContent = String(state.slides.length);
  $('btn-prev').disabled = activeIdx <= 0;
  $('btn-next').disabled = activeIdx >= state.slides.length - 1;

  const kind = s.kind || 'photo';
  // Autre slide affichée : saisie en cours validée, sélection retirée
  directEdit?.track(s);
  syncFormatToggle();
  updateKindBadge(kind);
  syncAddScope(activeIdx, kind);
  syncShapePills(kind);
  syncThemePills();
  syncVStylePills();
  syncDesignPills();
  syncPresetPills();
  syncSlideEditors(s);
  $('edit-title').value = s.title || '';
  $('edit-caption').value = s.caption || '';
  $('edit-left').value = s.leftCol || '';
  $('edit-right').value = s.rightCol || '';
  $('edit-prompt').value = s.imagePrompt || '';
  // Justification interne du concept (« Approche A… ») : jamais affichée à l'utilisateur (jargon)
  if ($('slide-why')) $('slide-why').textContent = '';
  renderConceptCards(s);
  renderMissingBox(s);

  // Rail : structure et sélection mises à jour en place, avant même le dessin (retour visuel immédiat)
  if (rebuildThumbs || $('thumbs').children.length !== state.slides.length) railRefreshPending = true;
  syncThumbsStructure();
  syncThumbSelection();
  syncDirectionCardsState();

  // 1. La slide centrale d'abord, à la résolution de l'écran (peinte dès la frame suivante)…
  // Largeur affichée mesurée ici (le cadre vient peut-être de changer de format)
  slideCssWidth = $('slide-canvas').clientWidth || slideCssWidth;
  const ls = liveScale();
  const progressive = ls < 0.85;
  await paintMain(s, activeIdx, state.slides.length, progressive ? { ...meta(), scale: ls } : meta());
  if (tok !== studioRenderToken) return;
  // … puis en pleine définition dès que l'interface est calme (aucun travail pendant une navigation rapide)
  clearTimeout(fullDefTimer);
  if (progressive) {
    fullDefTimer = setTimeout(() => {
      if (tok !== studioRenderToken || state.active !== activeIdx || state.slides[activeIdx] !== s || state.step !== 3) return;
      paintMain(s, activeIdx, state.slides.length, meta());
    }, 120);
  }
  if (lastPainted.idx !== -1 && (lastPainted.idx !== activeIdx || lastPainted.slides !== state.slides)) frameTransition();
  lastPainted.idx = activeIdx;
  lastPainted.slides = state.slides;
  // 2. … puis, en arrière-plan, les miniatures et les aperçus des directions
  if (railRefreshPending) {
    railRefreshPending = false;
    queueThumbs();
    requestDirectionCardsRefresh();
  }
  renderGallery();
  busyChanged();
  try { optimUI?.refresh(); } catch { /* initialisation en cours */ }
}

let railRefreshPending = false;
let fullDefTimer = 0;
const lastPainted = { idx: -1, slides: null };
const reducedMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** Micro-transition sobre (fondu de 110 ms) au changement de slide ou de direction ; aucune si l'utilisateur réduit les animations. */
function frameTransition() {
  if (reducedMotion?.matches) return;
  const cv = $('slide-canvas');
  if (!cv?.animate) return;
  cv.getAnimations?.().forEach(a => a.cancel());
  cv.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 110, easing: 'cubic-bezier(.2,.7,.2,1)' });
}

/* Gestes continus (frappe, curseur, recadrage) : la slide centrale est dessinée à sa résolution d'affichage
 * (pixels écran × densité, au moins 30 %) à chaque frame, puis en pleine définition 250 ms après la fin du geste.
 * Moins de pixels à rastériser par frame ; le rendu définitif (et tout ce qui le lit) reste identique. */
let slideCssWidth = 0;
if (typeof ResizeObserver === 'function' && $('slide-canvas')) {
  new ResizeObserver(entries => {
    for (const e of entries) slideCssWidth = e.contentRect.width;
    // Zones et saisie repositionnées à la nouvelle taille d'affichage
    directEdit?.refresh();
  }).observe($('slide-canvas'));
}
function liveScale() {
  const W = state.format === '16:9' ? 1600 : 1080;
  const px = Math.ceil((slideCssWidth || W) * (window.devicePixelRatio || 1));
  return Math.min(1, Math.max(0.3, px / W));
}
let liveRaf = 0;
let livePaintTimer = 0;
/** Slide active redessinée à la prochaine frame (aperçu en direct), définition pleine après la fin du geste. */
function paintSlideLive() {
  const idx = state.active;
  const slide = state.slides[idx];
  if (!slide || state.step !== 3) return;
  cancelAnimationFrame(liveRaf);
  liveRaf = requestAnimationFrame(() => {
    if (state.slides[idx] !== slide || state.active !== idx) return;
    paintMain(slide, idx, state.slides.length, { ...meta(), scale: liveScale() });
  });
  clearTimeout(livePaintTimer);
  livePaintTimer = setTimeout(() => {
    cancelAnimationFrame(liveRaf);
    if (state.slides[idx] !== slide || state.active !== idx || state.step !== 3) return;
    paintMain(slide, idx, state.slides.length, meta());
  }, 250);
}

function setProjectSwitchLocked(locked) {
  ['btn-demo', 'btn-load-json', 'btn-analyze', 'btn-refine'].forEach(id => {
    const el = $(id);
    if (el) el.disabled = locked;
  });
}


/* ---------- Images sur mesure (V4) ---------- */
function currentPaletteHex() {
  const base = THEMES[state.themeId] || THEMES.executif;
  const p = state.customPalette && state.customPalette.bg ? { ...base, ...state.customPalette } : base;
  return { bg: p.bg, ink: p.ink, accent: p.accent };
}

function currentDirectionId() {
  return state.directions?.[state.activeDirection]?.id || 'metaphor';
}

function currentStyleBible() {
  return buildStyleBible({ palette: currentPaletteHex(), directionId: currentDirectionId(), audience: effectiveAudience() });
}

function activeConceptOf(s) {
  return Array.isArray(s?.concepts) ? (s.concepts[s.conceptChosen?.index ?? 0] || s.concepts[0]) : null;
}

function hasAnyAiKey() {
  return !!(getGeminiKey() || getOpenAIKey());
}

/* Source d'images : la banque d'abord ; l'utilisateur passe en images Gemini s'il n'est pas satisfait */
const SOURCE_KEY = 'studio.imageSource';
/** Générations IA (payantes) des directions non affichées : désactivées par défaut (réglage « Clés IA »). */
const BG_AI_KEY = 'studio.bgAiAllowed';
function bgAiAllowed() { try { return localStorage.getItem(BG_AI_KEY) === '1'; } catch { return false; } }
function setBgAiAllowed(v) { try { if (v) localStorage.setItem(BG_AI_KEY, '1'); else localStorage.removeItem(BG_AI_KEY); } catch { /* ignoré */ } }
/** Analyse du brief exclusivement locale (aucun envoi à une IA, même avec une clé). */
const LOCAL_ONLY_KEY = 'studio.localAnalysisOnly';
// Choix de la session gardé en mémoire : si le stockage est plein, la case cochée reste respectée (A14)
let localOnlyMem = null;
function localAnalysisOnly() { if (localOnlyMem !== null) return localOnlyMem; try { return localStorage.getItem(LOCAL_ONLY_KEY) === '1'; } catch { return false; } }
function setLocalAnalysisOnly(v) { localOnlyMem = !!v; try { if (v) localStorage.setItem(LOCAL_ONLY_KEY, '1'); else localStorage.removeItem(LOCAL_ONLY_KEY); return true; } catch { return false; } }
function getImageSource() { try { return localStorage.getItem(SOURCE_KEY) === 'ia' ? 'ia' : 'banque'; } catch { return 'banque'; } }
function setImageSource(v) { try { localStorage.setItem(SOURCE_KEY, v === 'ia' ? 'ia' : 'banque'); } catch { /* ignoré */ } updateSourceToggle(); }
/** Fournisseur d'images IA réellement utilisé (même ordre que planProviders : Gemini puis OpenAI). */
function aiProviderName() {
  if (getGeminiKey()) return 'Gemini';
  if (getOpenAIKey()) return 'OpenAI';
  return 'Gemini';
}
function updateSourceToggle() {
  const b = $('btn-source-toggle');
  if (!b) return;
  b.textContent = getImageSource() === 'ia' ? 'Revenir à la banque d’images' : `Passer en images IA (${aiProviderName()})`;
}

function imageProviderImpl(slide, concept, bible) {
  return {
    gemini: (p, r, sig) => generateImageWithGemini(p, sig, r),
    openai: (p, r, sig) => generateImageWithOpenAI(p, r, sig),
    pollinations: (_p, _r, sig) => generateFreeImagePollinations(buildCompactPrompt(slide, concept || {}, bible), Math.floor(Math.random() * 999999), 'photo', 0, sig)
  };
}

/* Génération des images : direction active au premier plan, autres directions en arrière-plan.
 * Chaque direction a ses propres images (requêtes et style différents, aucune URL en double). */
let bgAbort = null;
let bgRunning = null;
let bgStopRequested = false;
let dirCardsTimer = 0;
function scheduleDirectionCardsRefresh() {
  clearTimeout(dirCardsTimer);
  dirCardsTimer = setTimeout(() => { if (state.step === 3) requestDirectionCardsRefresh(); }, 500);
}

// Une seule génération au premier plan à la fois (le clic « Générer » et le lancement automatique
// pouvaient tous deux passer le test pendant l'arrêt du préchargement et lancer deux boucles).
let fgRunning = null;
function generateAllMissingImages() {
  // Demande explicite de génération : les directions suivantes pourront préparer leurs images
  armAutoImages(true);
  if (state.generating || fgRunning) return fgRunning || Promise.resolve();
  fgRunning = (async () => {
    await stopBackgroundImages();
    if (state.generating) return;
    await runImageGeneration(state.activeDirection, { background: false });
  })().finally(() => { fgRunning = null; });
  return fgRunning;
}

function canPreloadDirections() {
  return !!getPexelsKey() || hasAnyAiKey();
}

/** Images des autres directions, une à la fois, sans bloquer l'interface (clé Pexels ou IA requise). */
function preloadOtherDirections() {
  if (!autoImagesArmed || !canPreloadDirections() || state.generating || bgRunning) return bgRunning;
  const dirs = Array.isArray(state.directions) ? state.directions : [];
  if (dirs.length < 2) return null;
  const myDeck = deckVersion;
  bgStopRequested = false;
  bgRunning = (async () => {
    for (let k = 0; k < dirs.length; k++) {
      if (k === state.activeDirection || bgStopRequested || state.generating || deckVersion !== myDeck) continue;
      const d = state.directions[k];
      if (!d || !missingImageIndices(d.slides, NON_IMAGE_KINDS, { skipGenerative: true }).length) continue;
      await runImageGeneration(k, { background: true });
    }
  })().catch(() => {}).finally(() => { bgRunning = null; scheduleDirectionCardsRefresh(); });
  return bgRunning;
}

async function stopBackgroundImages() {
  if (!bgRunning) return;
  bgStopRequested = true;
  bgAbort?.abort();
  try { await bgRunning; } catch { /* arrêt */ }
  bgStopRequested = false;
}

async function runImageGeneration(dirIdx, { background = false } = {}) {
  const dir = state.directions?.[dirIdx] || null;
  const slides = background ? (dir?.slides || []) : state.slides;
  const dirId = dir?.id || slides.find(sl => sl?.directionId)?.directionId || 'metaphor';
  const isForeground = () => !background && state.slides === slides;
  const targetIdx = background
    ? missingImageIndices(slides, NON_IMAGE_KINDS, { skipGenerative: true })
    : slides.map((s, i) => i).filter(i => !slides[i].image && !NON_IMAGE_KINDS.includes(slides[i].kind) && slides[i].imageMeta?.chosenBy !== 'user');
  const targets = targetIdx.map(i => ({ s: slides[i], i }));
  if (!targets.length) {
    if (background) return;
    const withImg = slides.filter(s => s.image).length;
    const hasGenerative = slides.some(s => s.imageMeta?.source === 'generative');
    setStatus('stage3-status', withImg || hasGenerative
      ? 'Toutes les images sont déjà prêtes !'
      : 'Cette direction est typographique : titres et schémas, sans photo. Choisissez « Direction 1 — Métaphore » ou « Direction 2 — Réel » pour avoir des photos, ou dites « passe la slide 2 en photo » dans la barre de retouche.', withImg || hasGenerative ? 'ok' : '');
    preloadOtherDirections();
    return;
  }
  // Arrière-plan (directions non affichées) : aucune génération IA payante sans réglage explicite ;
  // la banque d'images et les visuels génératifs restent autorisés
  const aiAllowedHere = !background || bgAiAllowed();
  const useAI = hasAnyAiKey() && getImageSource() === 'ia' && aiAllowedHere;
  const providerLabel = useAI ? 'Images IA sur mesure' : (getPexelsKey() ? 'Banque d’images Pexels' : 'Banque d’images libres');
  setPexelsOrientation(state.format);
  // Style et requêtes propres à la direction (Métaphore : symbole ; Réel : scène concrète)
  const bible = buildStyleBible({ palette: currentPaletteHex(), directionId: dirId, audience: effectiveAudience() });
  const concepts = imageConceptsForDirection(slides, dirId, NON_IMAGE_KINDS);
  const myDeckVersion = deckVersion;
  const ctl = new AbortController();
  const stopped = () => (background ? bgStopRequested : state.stopRequested) || ctl.signal.aborted || deckVersion !== myDeckVersion;
  const stillOurs = (s, i) => deckVersion === myDeckVersion && slides[i] === s && (background ? state.directions?.[dirIdx]?.slides === slides : state.slides === slides);

  if (background) {
    bgAbort = ctl;
  } else {
    state.generating = true; busyChanged();
    state.stopRequested = false;
    genAbort = ctl;
    setProjectSwitchLocked(true);
    $('gen-progress-card').classList.remove('hidden');
    setStatus('stage3-status', '');
  }
  const progress = (txt, ratio) => {
    if (background) return;
    $('gen-progress-text').textContent = txt;
    if (typeof ratio === 'number') $('gen-progress-fill').style.width = `${Math.round(ratio * 100)}%`;
  };
  const refresh = async (s, i) => {
    if (background) { scheduleDirectionCardsRefresh(); return; }
    if (state.active === i && isForeground()) await paintMain(s, i, slides.length, meta());
    if (isForeground()) await updateSingleThumb(i);
  };

  let done = 0;
  let nPhotos = 0;
  let nGenerative = 0;
  let nRejected = 0;
  let aborted = false;
  const usedUrls = collectUsedUrls(state.slides, state.directions);
  // Image posée par l'utilisateur pendant la recherche (import, banque, IA) : jamais écrasée
  const userTook = s => s.imageMeta?.chosenBy === 'user';
  const skipUser = async (s, i) => { s.loading = false; busyChanged(); done++; await refresh(s, i); };
  try {
    for (const { s, i } of targets) {
      if (stopped()) { aborted = true; break; }
      const activeConcept = concepts[i] || (Array.isArray(s.concepts) ? (s.concepts[s.conceptChosen?.index ?? 0] || s.concepts[0]) : null);
      const layout = computeSlideLayout(s, state.format, state.universeId);
      const ratioForSlide = computeAspectRatioForBox(layout.imageBox);
      const prompt = useAI
        ? buildSlideImagePrompt(s, activeConcept || {}, bible, { aspectRatio: ratioForSlide, duotone: state.imageTreatment === 'duotone' })
        : (activeConcept?.imagePrompt || (s.imagePrompt || '').trim() || s.title || state.theme || 'modern executive workspace');
      s.imagePrompt = prompt;
      progress(`Recherche ${providerLabel} ${done + 1} / ${targets.length} (Page ${i + 1})…`, done / targets.length);
      if (!background) s.loading = true; busyChanged();
      await refresh(s, i);
      try {
        if (useAI) {
          const ratio = ratioForSlide;
          const providers = planProviders({ hasGemini: !!getGeminiKey(), hasOpenAI: !!getOpenAIKey(), allowFree: false });
          let curPrompt = prompt;
          let imgData = null;
          let usedProvider = '';
          let check = null;
          let verdict = imageVerdict(null);
          for (let attempt = 0; attempt < 3; attempt++) {
            const out = await generateCustomImage({ prompt: curPrompt, aspectRatio: ratio, signal: ctl.signal, providers, impl: imageProviderImpl(s, activeConcept, bible) });
            imgData = out.dataUrl;
            usedProvider = out.provider;
            check = getGeminiKey() ? await verifyImageWithGemini(imgData, s.analysis?.keyMessage || s.title, ctl.signal).catch(() => null) : null;
            verdict = imageVerdict(check);
            if (verdict.accepted || !check?.correctedPrompt) break;
            curPrompt = `${check.correctedPrompt} ${bible.styleLine}`;
          }
          if (!stillOurs(s, i)) { aborted = true; break; }
          if (userTook(s)) { await skipUser(s, i); continue; }
          if (!verdict.accepted) {
            // Image rejetée par le vérificateur (tous les essais) : jamais enregistrée, visuel génératif et rejet signalé
            s.image = '';
            s.imagePrompt = curPrompt;
            s.imageMeta = { source: 'generative', creator: 'Studio', license: 'Personnel', sourceUrl: '', score: 1, verified: false, rejectedAi: verdict.reasons.join(', '), textHash: hashSlideText(s), directionId: dirId, chosenBy: 'auto' };
            nGenerative++;
            nRejected++;
            if (!background) setStatus('stage3-status', `Page ${i + 1} : image IA rejetée par le vérificateur (${verdict.reasons.join(', ')}). Visuel génératif utilisé.`, 'err');
            s.loading = false; busyChanged();
            done++;
            await refresh(s, i);
            saveLocal(true);
            continue;
          }
          const compressed = await compressImageDataUrl(imgData);
          if (!stillOurs(s, i)) { aborted = true; break; }
          if (userTook(s)) { await skipUser(s, i); continue; }
          s.image = compressed;
          if (check?.focal) s.layout = { ...(s.layout || {}), focal: check.focal, chosenBy: 'auto' };
          s.imagePrompt = curPrompt;
          s.imageMeta = {
            source: usedProvider || 'gemini',
            creator: PROVIDER_LABELS[usedProvider] || 'IA',
            license: 'IA',
            styleBibleId: bible.id,
            sourceUrl: '',
            score: check ? Number((check.score / 10).toFixed(2)) : 0.8,
            // Vérifiée = contrôle présent ET image acceptée (sans contrôle : non vérifiée)
            verified: verdict.verified,
            textHash: hashSlideText(s),
            directionId: dirId,
            chosenBy: 'auto'
          };
          nPhotos++;
        } else {
          let sel;
          try {
            sel = await selectBestImage(activeConcept || { visualQuery: s.analysis?.visualQuery || '' }, s.analysis || {}, layout, {
              fetchCandidates: q => searchFreePhotosMulti(q, 0, ctl.signal),
              downloadSafe: (u, t) => urlToSafeDataUrl(u, t, ctl.signal),
              // Avec une clé Gemini, chaque photo de la banque est vérifiée par rapport au texte de la slide
              verifyWithGemini: getGeminiKey() ? (d, t) => verifyImageWithGemini(d, t || s.title, ctl.signal).catch(() => null) : null,
              usedUrls,
              // Sans clé Pexels, les banques libres (Openverse, Wikimedia) ne sont gardées que si la photo est très pertinente
              threshold: bankThreshold({ hasPexels: !!getPexelsKey(), duotone: state.imageTreatment === 'duotone' })
            });
          } catch (err) {
            if (err?.name === 'AbortError') throw err;
            sel = { ok: false };
          }
          if (!stillOurs(s, i)) { aborted = true; break; }
          if (userTook(s)) { await skipUser(s, i); continue; }
          if (!sel.ok) {
            // Aucune photo pertinente ou réseau indisponible. Avec une clé IA : image sur mesure.
            // Sans clé : visuel éditorial génératif dessiné (famille propre à la direction, liée au sens
            // de la slide), jamais d'appel automatique à l'IA gratuite, dont la qualité est trop aléatoire.
            let generated = false;
            if (fallbackStrategy({ hasAiKey: hasAnyAiKey() && aiAllowedHere }) === 'ai') {
              progress(`Aucune photo pertinente dans la banque (Page ${i + 1}) : création de l’image sur mesure…`);
              try {
                const fallbackProviders = planProviders({ hasGemini: !!getGeminiKey(), hasOpenAI: !!getOpenAIKey(), allowFree: false });
                const out = await generateCustomImage({ prompt: buildSlideImagePrompt(s, activeConcept || {}, bible, { aspectRatio: ratioForSlide, duotone: state.imageTreatment === 'duotone' }), aspectRatio: ratioForSlide, signal: ctl.signal, providers: fallbackProviders, impl: imageProviderImpl(s, activeConcept, bible) });
                const compressed = await compressImageDataUrl(out.dataUrl);
                if (!stillOurs(s, i)) { aborted = true; break; }
                if (userTook(s)) { await skipUser(s, i); continue; }
                s.image = compressed;
                s.imageMeta = { source: out.provider || 'gemini', styleBibleId: bible.id, textHash: hashSlideText(s), directionId: dirId, chosenBy: 'auto' };
                generated = true;
                nPhotos++;
              } catch (err) {
                if (err?.name === 'AbortError') throw err;
                if (!background) setStatus('stage3-status', `Page ${i + 1} : image sur mesure indisponible (${err.message}). Visuel génératif utilisé.`, 'err');
              }
            }
            if (!generated) {
              s.image = '';
              s.imageMeta = { source: 'generative', creator: 'Studio', license: 'Personnel', sourceUrl: '', score: 1, verified: true, textHash: hashSlideText(s), directionId: dirId, chosenBy: 'auto' };
              nGenerative++;
            }
            s.loading = false; busyChanged();
            done++;
            await refresh(s, i);
            saveLocal(true);
            continue;
          }
          const compressedSel = await compressImageDataUrl(sel.dataUrl);
          if (!stillOurs(s, i)) { aborted = true; break; }
          if (userTook(s)) { await skipUser(s, i); continue; }
          s.image = compressedSel;
          s.imageMeta = { ...sel.imageMeta, textHash: hashSlideText(s), directionId: dirId };
          nPhotos++;
        }
        s.loading = false; busyChanged();
        done++;
        await refresh(s, i);
        saveLocal(true);
      } catch (e) {
        s.loading = false; busyChanged();
        if (!background && deckVersion === myDeckVersion && state.active === i && isForeground()) {
          await paintMain(s, i, slides.length, meta());
        }
        if (e.name === 'AbortError' || stopped()) {
          aborted = true;
          if (!background) setStatus('stage3-status', 'Génération arrêtée.', '');
          break;
        }
        const msg = /failed to fetch|networkerror|load failed/i.test(String(e.message)) ? 'réseau indisponible pour la recherche d’images' : e.message;
        if (!background) setStatus('stage3-status', `Page ${i + 1} : ${msg}`, 'err');
        // Clé refusée ou quota : inutile d'insister sur les slides suivantes
        if (e?.kind === 'auth' || e?.kind === 'quota' || /(401|403|429|billing|quota)/i.test(String(e.message))) { aborted = true; break; }
      }
    }
  } finally {
    targets.forEach(({ s }) => { s.loading = false; busyChanged(); });
    if (background) {
      if (bgAbort === ctl) bgAbort = null;
      scheduleDirectionCardsRefresh();
    } else {
      $('gen-progress-fill').style.width = '100%';
      state.generating = false; busyChanged();
      genAbort = null;
      setProjectSwitchLocked(false);
      setTimeout(() => $('gen-progress-card').classList.add('hidden'), 800);
    }
  }
  if (background) return;
  if (deckVersion === myDeckVersion && done === targets.length) {
    const vis = n => `${n} visuel${n > 1 ? 's' : ''} dessiné${n > 1 ? 's' : ''}`;
    const detail = nGenerative
      ? (nPhotos ? `${nPhotos} photo${nPhotos > 1 ? 's' : ''}, ${vis(nGenerative)}` : vis(nGenerative))
      : `${nPhotos} photo${nPhotos > 1 ? 's' : ''}`;
    if (nRejected) setStatus('stage3-status', `${done} slides traitées (${detail}). ${nRejected} image${nRejected > 1 ? 's' : ''} IA rejetée${nRejected > 1 ? 's' : ''} par le vérificateur : visuel génératif à la place.`, 'err');
    else setStatus('stage3-status', `Support prêt : ${detail}.`, 'ok');
    updateNoKeyBanner();
    requestDirectionCardsRefresh();
    speak('Vos visuels sont prêts. Vous pouvez exporter en PDF ou répéter avec le Coach vocal.', state.voiceReadout);
  }
  // Les autres directions préparent leurs propres images (clé Pexels ou IA), sans bloquer l'interface
  if (!aborted && deckVersion === myDeckVersion) preloadOtherDirections();
}

/* ---------- Demo ---------- */
function loadDemo() {
  if (state.generating) {
    setStatus('stage3-status', 'Patientez ou arrêtez la génération en cours avant de changer de projet.', 'err');
    return;
  }
  if (!confirmOverwriteIfImages('charger l’exemple « Agent IA »')) return;
  bumpDeckVersion();
  clearImgCache();
  state.theme = 'Comment fonctionne un agent IA';
  state.author = $('author-input').value.trim();
  state.diagnostic = {
    summary: 'Exemple signature chargé : 7 pages en noir et champagne, contraste dès la couverture, 4 piliers, un cycle, ce qui change pour vous, le gain de temps en cadran et une clôture.',
    spokenReply: 'Voici l’exemple Agent IA en 7 pages. Changez de direction, testez les formes de slide ou répétez votre présentation avec le coach.',
    tips: [
      'Contraste immédiat dès la page 1 : opposez le chatbot passif à l’agent qui exécute.',
      'Page 6 : le gain de temps devient l’image (cadran de 45 min à 15 min).',
      'Testez l’onglet 4 « Coach oral » pour chronométrer votre prise de parole à voix haute.'
    ]
  };
  // Démo : aucune valeur inventée (pas de radar chiffré), images demandées en noir chaud et champagne
  state.slides = analyzeDeck([
    { kind: 'cover', title: 'Un chatbot répond.\nUn agent agit.', caption: 'Comment fonctionne un agent IA', leftCol: 'Le chatbot', rightCol: 'L’agent', visualMetaphor: 'Deux feuilles sur un bureau sombre : une liste à faire, une liste cochée.', imagePrompt: 'Top-down editorial photo of two sheets of paper on a dark walnut desk, left sheet with an unchecked to-do list, right sheet with every line checked, warm low raking light, warm black and champagne tones, no text, no blue' },
    { kind: 'photo', title: 'Vous fixez l’objectif.\nIl choisit le chemin.', caption: 'Comme un robot laveur, il travaille dans les limites que vous fixez.', visualMetaphor: 'Robot aspirateur qui contourne un tapis dans une pièce sombre.', imagePrompt: 'Editorial photo of a matte black robot vacuum moving around a rug in a dim oak-floored living room, warm raking evening light, warm black and champagne palette, 35mm, no text, no blue' },
    { kind: 'pillars', title: 'Qu’y a-t-il\nsous le capot ?', caption: '', pillars: ['Le modèle | Il décide quoi faire', 'L’objectif | La mission confiée', 'Le contexte | Vos données utiles', 'Les outils | Vos logiciels, vos règles'], visualMetaphor: 'Quatre piliers numérotés', imagePrompt: '' },
    { kind: 'cycle', title: 'Il agit, vérifie\net s’adapte.', caption: 'S’il reste bloqué, il doit vous demander de l’aide.', visualMetaphor: 'Cycle Planifier → Agir → Vérifier → Corriger', imagePrompt: '' },
    { kind: 'pillars', title: 'Ce qui change\npour vous.', caption: 'Il exécute, vous gardez la main.', pillars: ['Vitesse | Il enchaîne les tâches sans attendre', 'Contrôle | Vous validez avant tout envoi', 'Limites | Il vous demande quand il bloque'], visualMetaphor: 'Trois changements concrets', imagePrompt: '' },
    { kind: 'dial', title: 'De 45 min\nà 15 min.', caption: '30 minutes gagnées chaque jour sur vos e-mails (exemple à remplacer par vos chiffres).', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent et relecture', dataSource: 'example', visualMetaphor: 'Le gain de temps sur un cadran', imagePrompt: '' },
    { kind: 'closing', title: 'À vous de jouer.', caption: 'Répondez en commentaire.', visualMetaphor: 'Une feuille posée sur un bureau sombre.', imagePrompt: 'Editorial still life of a single blank sheet on a dark walnut desk beside a fountain pen, warm low light, warm black and champagne palette, no text, no blue' }
  ], { theme: state.theme, audience: effectiveAudience(), objective: state.objective, tone: state.tone });
  const demoCtx = { theme: state.theme, audience: effectiveAudience(), objective: state.objective, tone: state.tone };
  const baseDemoSlides = generateConceptsForDeck(state.slides, demoCtx);
  state.customPalette = null;
  state.directions = buildThreeDirections(baseDemoSlides, demoCtx, resolvePalette({ universeId: state.universeId }));
  state.activeDirection = 0;
  state.slides = state.directions[0].slides;
  resetHistoryForNewDeck();
  state.active = 0;
  armAutoImages(true);
  saveLocal(true);
  renderDaBox();
  goStep(3, { force: true });
  setStatus('stage3-status', 'Exemple chargé (7 pages · 3 directions) !', 'ok');
}

/* ---------- Init & Event Bindings ---------- */
function bindPills(id, cb) {
  $(id)?.addEventListener('click', e => {
    const b = e.target.closest('.pill'); if (!b) return;
    $(id).querySelectorAll('.pill').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    cb(b.dataset.val);
  });
}

updateKeyBadge();
updateVoiceToggle();

if (!isVoiceSupported()) {
  $('mic-brief-sub').textContent = 'Dictée indisponible sur ce navigateur : saisissez au clavier.';
  $('btn-mic-brief').disabled = true;
  $('btn-mic-refine').disabled = true;
  $('btn-coach-rec').disabled = true;
  $('btn-coach-rec').textContent = 'Micro non disponible sur ce navigateur';
}

bindPills('pills-audience', v => {
  state.audience = v;
  if ($('audience-custom')) $('audience-custom').classList.toggle('hidden', v !== 'Personnalisée');
  saveLocal();
});
bindPills('pills-objective', v => { state.objective = v; saveLocal(); });
bindPills('pills-tone', v => { state.tone = v; saveLocal(); });
bindPills('pills-format', v => { state.format = v; formatShown = ''; syncFormatToggle(); saveLocal(); });
bindPills('pills-style', v => { state.imageStyle = v; saveLocal(); });
bindPills('pills-imgtreat', v => {
  state.imageTreatment = v === 'none' ? 'none' : 'duotone';
  $('imgtreat-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.imgtreat === state.imageTreatment)));
  saveLocal();
  if (state.diagnostic) renderDaBox();
});
$('audience-custom')?.addEventListener('input', e => { state.customAudience = e.target.value; saveLocal(); });
$('pages-select').addEventListener('change', async e => {
  const previous = state.pageCount;
  state.pageCount = e.target.value === 'auto' ? 'auto' : (Number(e.target.value) || 'auto');
  // Un support existe déjà : changer le nombre de pages le reconstruit aussitôt (demande explicite)
  if (state.slides.length && $('idea-input').value.trim() && !state.generating) {
    const res = await runAnalyze();
    // Confirmation refusée : le sélecteur et le projet gardent l'ancien nombre de pages
    if (res === 'cancelled') {
      state.pageCount = previous;
      e.target.value = String(previous || 'auto');
      setStatus('stage1-status', `Nombre de pages inchangé (${previous === 'auto' ? 'automatique' : previous}).`, '');
    }
  }
  saveLocal();
});
$('idea-input').addEventListener('input', e => { state.idea = e.target.value; saveLocal(); updateNewProjectButtons(); });
$('author-input').addEventListener('input', e => { state.author = e.target.value.trim(); saveLocal(); });

navButtons().forEach(b => b.addEventListener('click', () => goStep(Number(b.dataset.step))));
$('btn-voice-out').addEventListener('click', () => { state.voiceReadout = !state.voiceReadout; if (!state.voiceReadout) stopSpeaking(); updateVoiceToggle(); saveLocal(); });

$('btn-source-toggle')?.addEventListener('click', async () => {
  if (state.generating) return;
  const toIa = getImageSource() !== 'ia';
  if (toIa && !hasAnyAiKey()) {
    setStatus('stage3-status', 'Ajoutez d’abord une clé Gemini ou OpenAI dans « Clés IA » pour passer en images sur mesure.', 'err');
    return;
  }
  setImageSource(toIa ? 'ia' : 'banque');
  // Remplace les visuels choisis automatiquement dans les TROIS directions (banque, IA ou génératifs) ;
  // ceux que vous avez choisis vous-même sont gardés. Direction active d'abord, les autres en arrière-plan.
  syncDirectionSlides();
  const lists = [state.slides, ...(state.directions || []).map(d => d?.slides).filter(l => Array.isArray(l) && l !== state.slides)];
  let n = 0;
  for (const list of lists) {
    list.forEach(sl => {
      if (sl.imageMeta?.chosenBy === 'user') return;
      if (sl.image || sl.imageMeta) { sl.image = ''; sl.imageMeta = undefined; n++; }
    });
  }
  bumpDeckVersion();
  await renderStudio(true);
  if (n || state.slides.some(sl => !sl.image)) generateAllMissingImages();
});
updateSourceToggle();

/* Deux onglets sur le même projet (T-02) : l'autre onglet a enregistré ; on prévient au lieu d'écraser en silence */
window.addEventListener('storage', e => {
  if (e.key !== 'studio.pwa.v5.state' || e.newValue == null) return;
  const msg = 'Ce projet vient d’être modifié dans un autre onglet ou dans l’application installée. Rechargez cette page avant de continuer, sinon l’une des deux versions sera perdue.';
  setStatus(state.step === 3 ? 'stage3-status' : 'stage1-status', msg, 'err');
});

/* Bandeau discret « sans clé » : propose Pexels (gratuit) ou Gemini pour des photos réelles. Jamais bloquant. */
function updateNoKeyBanner() {
  const el = $('nokey-banner');
  if (!el) return;
  let dismissed = false;
  try { dismissed = localStorage.getItem('studio.nokeyBannerDismissed') === '1'; } catch { /* ignoré */ }
  const noKey = !getPexelsKey() && !hasAnyAiKey();
  el.classList.toggle('hidden', !noKey || dismissed || !state.slides.length);
}
$('btn-nokey-keys')?.addEventListener('click', () => $('btn-key').click());
$('btn-nokey-close')?.addEventListener('click', () => {
  try { localStorage.setItem('studio.nokeyBannerDismissed', '1'); } catch { /* ignoré */ }
  updateNoKeyBanner();
});

$('btn-key').addEventListener('click', () => {
  $('gemini-key-input').value = getGeminiKey();
  if ($('openai-key-input')) $('openai-key-input').value = getOpenAIKey();
  if ($('pexels-key-input')) $('pexels-key-input').value = getPexelsKey();
  if ($('bg-ai-allowed')) $('bg-ai-allowed').checked = bgAiAllowed();
  $('key-dialog').returnValue = '';
  $('key-dialog').showModal();
});
$('gemini-key-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('key-dialog').close('save');
  }
});
$('btn-clear-key').addEventListener('click', () => {
  $('gemini-key-input').value = '';
  setGeminiKey('');
  if ($('openai-key-input')) { $('openai-key-input').value = ''; setOpenAIKey(''); }
  if ($('pexels-key-input')) { $('pexels-key-input').value = ''; setPexelsKey(''); }
  updateKeyBadge();
  $('key-dialog').close('clear');
});
// Réglage explicite, désactivé par défaut : enregistré dès qu'il change
$('bg-ai-allowed')?.addEventListener('change', e => setBgAiAllowed(e.target.checked));
// Analyse locale uniquement (zone d'import) : préférence de ce navigateur
if ($('local-only-analysis')) {
  $('local-only-analysis').checked = localAnalysisOnly();
  $('local-only-analysis').addEventListener('change', e => {
    setLocalAnalysisOnly(e.target.checked);
    syncCoachGeminiUI();
    setStatus('stage1-status', e.target.checked ? 'Analyse locale uniquement : le brief reste sur cet ordinateur (moteur local, sans Gemini).' : 'Analyse avec Gemini si une clé est enregistrée : le texte du brief lui sera envoyé.', 'ok');
  });
}
$('key-dialog').addEventListener('close', () => {
  if ($('key-dialog').returnValue === 'save') {
    const saved = [setGeminiKey($('gemini-key-input').value)];
    if ($('openai-key-input')) saved.push(setOpenAIKey($('openai-key-input').value));
    if ($('pexels-key-input')) saved.push(setPexelsKey($('pexels-key-input').value));
    updateKeyBadge();
    // Stockage plein : les clés servent pendant cette session mais ne sont pas gardées ; l'utilisateur le sait
    if (saved.includes(false)) setStatus('stage1-status', 'Stockage du navigateur plein : vos clés fonctionnent pour cette session mais ne seront pas gardées. Libérez de la place (Nouveau projet) puis enregistrez-les à nouveau.', 'err');
  }
});

$('btn-mic-brief').addEventListener('click', () => {
  if (briefDictation.isActive()) { briefDictation.stop(); return; }
  stopAllVoice('brief');
  briefDictation.start($('idea-input').value);
});
$('btn-mic-refine').addEventListener('click', () => {
  if (refineDictation.isActive()) { refineDictation.stop(); return; }
  stopAllVoice('refine');
  refineDictation.start('');
});
$('btn-demo').addEventListener('click', loadDemo);

/** Photos importées placées dans les directions Métaphore et Réel (la Typographique reste sans photo).
 *  Renvoie le nombre de photos placées dans la direction active. */
function placeImportedPhotos() {
  const dirs = Array.isArray(state.directions) ? state.directions : [];
  if (!dirs.length) return placePhotos(state.slides, { format: state.format });
  let placedActive = 0;
  dirs.forEach((d, k) => {
    if (!d || d.id === 'typo' || !Array.isArray(d.slides)) return;
    const n = placePhotos(d.slides, { format: state.format });
    if (k === state.activeDirection) placedActive = n;
  });
  return placedActive;
}

$('btn-analyze').addEventListener('click', () => { runAnalyze(); });

/** Analyse du brief. Renvoie 'cancelled' si l'utilisateur refuse d'écraser ses images. */
/* Analyses du brief : seule la DERNIÈRE lancée est appliquée ; la précédente est annulée (requête réseau
 * interrompue) et son résultat tardif ignoré. Une ouverture de projet entre-temps l'invalide aussi. */
let analysisSeq = 0;
let analysisAbort = null;
function beginAnalysis() {
  analysisAbort?.abort();
  const ctl = new AbortController();
  analysisAbort = ctl;
  const id = ++analysisSeq;
  const deck = deckVersion;
  return { id, signal: ctl.signal, current: () => id === analysisSeq && deckVersion === deck, done: () => { if (analysisAbort === ctl) analysisAbort = null; } };
}

async function runAnalyze() {
  if (state.generating) return 'busy';
  stopAllVoice();
  const idea = $('idea-input').value.trim();
  if (!idea) { setStatus('stage1-status', 'Dictez ou écrivez d’abord votre sujet, ou ajoutez un fichier.', 'err'); $('idea-input').focus(); return 'empty'; }
  if (!confirmOverwriteIfImages('générer un nouveau plan')) return 'cancelled';
  state.idea = idea;
  // Blocs « Données importées » : retirés du texte analysé, remplacés par de vraies slides de données
  const prep = prepareAnalysis(idea);
  state.author = $('author-input').value.trim();
  $('btn-analyze').disabled = true;
  setStatus('stage1-status', getGeminiKey() ? 'Votre Directeur Artistique analyse votre idée…' : 'Analyse sémantique & 3 directions en cours…');
  try {
    const daArgs = {
      idea: prep.text,
      audience: effectiveAudience(),
      objective: state.objective,
      tone: state.tone,
      format: state.format,
      pageCount: state.pageCount,
      imageStyle: state.imageStyle
    };
    let res;
    let fallbackNote = '';
    const run = beginAnalysis();
    try {
      // « Analyse locale uniquement » : aucun envoi du brief à une IA, même avec une clé enregistrée
      res = localAnalysisOnly() ? await generateLocalStoryboard(daArgs) : await analyzeWithDA({ ...daArgs, signal: run.signal });
    } catch (err) {
      if (!run.current()) { run.done(); return 'superseded'; }
      // Gemini indisponible (quota, réseau, erreur serveur) : le moteur local prend le relais au lieu de bloquer
      res = await generateLocalStoryboard(daArgs);
      fallbackNote = `Gemini n’a pas répondu (${err.message}) : plan créé par le moteur local.`;
    }
    run.done();
    // Une analyse plus récente a été lancée (ou un projet ouvert) : ce résultat tardif est ignoré
    if (!run.current()) return 'superseded';
    bumpDeckVersion();
    clearImgCache();
    // Appliquer les consignes détectées dans le brief (Public, Direction artistique, Format, Ton, Objectif, Pages, Auteur)
    const p = res.parsedParams || {};
    if (p.audience) state.audience = p.audience;
    if (p.format) state.format = p.format;
    if (p.tone) state.tone = p.tone;
    if (p.objective) state.objective = p.objective;
    if (p.pageCount) state.pageCount = p.pageCount;
    if (p.author && !state.author) {
      state.author = p.author;
      $('author-input').value = p.author;
    }
    if (p.universeId) {
      const u = getUniverse(p.universeId);
      state.universeId = u.id;
      state.themeId = u.themeId;
      state.visualStyle = u.visualStyle;
      state.fontStyle = u.fontStyle;
      state.bgTexture = u.bgTexture;
      state.corners = u.corners;
      state.titleAlign = u.titleAlign;
    }
    // La palette du brief prime toujours sur l'univers par défaut (Règle 14)
    if (res.palette?.fromBrief) {
      state.customPalette = res.palette;
      if (res.palette.themeId) state.themeId = res.palette.themeId;
    } else {
      state.customPalette = null;
    }
    state.theme = res.theme || idea.slice(0, 48);
    state.diagnostic = normalizeDiagnostic(res.diagnostic || { summary: res.summary, tips: res.tips, spokenReply: res.spokenReply });
    const dirs = Array.isArray(res.directions) && res.directions.length
      ? res.directions.map(d => ({ ...d, slides: (d.slides || []).map(sl => normalizeSlide({ ...sl, image: '' })) }))
      : [];
    const baseLen = (dirs[0]?.slides || res.slides || []).length;
    dirs.forEach(d => { d.slides = withDataSlides(d.slides, prep.dataSlides, normalizeSlide, d.id || ''); });
    state.directions = dirs;
    state.activeDirection = 0;
    state.slides = dirs[0]?.slides || withDataSlides(res.slides.map(s => normalizeSlide({ ...s, image: '' })), prep.dataSlides, normalizeSlide);
    resetHistoryForNewDeck();
    const droppedData = prep.dataSlides.length - (state.slides.length - baseLen);
    if (droppedData > 0) fallbackNote = [fallbackNote, `${droppedData} slide${droppedData > 1 ? 's' : ''} de données non ajoutée${droppedData > 1 ? 's' : ''} (limite de ${MAX_DECK_SLIDES} pages).`].filter(Boolean).join(' ');
    // Photos importées : placées sur les slides photo (sens, cadre, netteté), sans IA
    const placed = placeImportedPhotos();
    armAutoImages(true);
    const importNote = [prep.dataSlides.length ? `${prep.dataSlides.length} slide${prep.dataSlides.length > 1 ? 's' : ''} de données` : '', placed ? `${placed} photo${placed > 1 ? 's' : ''} placée${placed > 1 ? 's' : ''}` : ''].filter(Boolean).join(' et ');
    if (importNote) fallbackNote = [fallbackNote, `Vos fichiers : ${importNote}.`].filter(Boolean).join(' ');
    renderSourceList();
    if (dirs[0]) {
      if (dirs[0].fontStyle) state.fontStyle = dirs[0].fontStyle;
      if (dirs[0].titleAlign) state.titleAlign = dirs[0].titleAlign;
    }
    state.active = 0;
    saveLocal(true);
    const wanted = Number(state.pageCount);
    const built = (state.slides || []).length;
    if (wanted > 0 && built < wanted) {
      fallbackNote = [fallbackNote, `Votre texte contient de quoi faire ${built} pages : je n’ajoute pas de page de remplissage. Ajoutez des idées pour en avoir ${wanted}.`].filter(Boolean).join(' ');
    }
    setStatus('stage1-status', fallbackNote);
    renderDaBox();
    $('da-box').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (state.diagnostic?.spokenReply) speak(state.diagnostic.spokenReply, state.voiceReadout);
    return 'ok';
  } catch (e) {
    setStatus('stage1-status', e.message, 'err');
    return 'error';
  } finally {
    $('btn-analyze').disabled = false;
  }
}

$('btn-refine').addEventListener('click', async () => {
  if (state.generating) return;
  stopAllVoice();
  const note = $('da-refine-input').value.trim();
  if (!note) return;
  if (!getGeminiKey()) {
    setStatus('stage1-status', 'Ajoutez votre clé gratuite Gemini (en haut à droite) pour affiner le plan en conversation avec le DA.', 'err');
    return;
  }
  if (localAnalysisOnly()) {
    setStatus('stage1-status', 'Analyse locale uniquement : l’affinage avec Gemini enverrait le brief. Décochez l’option sous la zone d’import pour l’utiliser.', 'err');
    return;
  }
  if (!confirmOverwriteIfImages('affiner et régénérer le plan')) return;
  $('btn-refine').disabled = true;
  setStatus('stage1-status', 'Votre DA ajuste le plan…');
  const run = beginAnalysis();
  try {
    const prep = prepareAnalysis(state.idea);
    const res = await analyzeWithDA({ idea: prep.text, audience: state.audience, format: state.format, pageCount: state.pageCount, imageStyle: state.imageStyle, refineNote: note, currentSlides: state.slides, signal: run.signal });
    if (!run.current()) return;
    bumpDeckVersion();
    clearImgCache();
    state.theme = res.theme || state.theme;
    state.diagnostic = normalizeDiagnostic(res.diagnostic || { summary: res.summary, tips: res.tips, spokenReply: res.spokenReply });
    const dirs = Array.isArray(res.directions) && res.directions.length
      ? res.directions.map(d => ({ ...d, slides: (d.slides || []).map(sl => normalizeSlide({ ...sl, image: '' })) }))
      : [];
    dirs.forEach(d => { d.slides = withDataSlides(d.slides, prep.dataSlides, normalizeSlide, d.id || ''); });
    state.directions = dirs;
    state.activeDirection = 0;
    state.slides = dirs[0]?.slides || withDataSlides(res.slides.map(s => normalizeSlide({ ...s, image: '' })), prep.dataSlides, normalizeSlide);
    resetHistoryForNewDeck();
    // Photos importées : placées sur les slides photo (Métaphore et Réel), sans IA
    placeImportedPhotos();
    armAutoImages(true);
    state.active = 0;
    $('da-refine-input').value = '';
    saveLocal(true);
    setStatus('stage1-status', 'Plan mis à jour !', 'ok');
    renderDaBox();
    if (res.spokenReply) speak(res.spokenReply, state.voiceReadout);
  } catch (e) {
    setStatus('stage1-status', e.message, 'err');
  } finally {
    $('btn-refine').disabled = false;
  }
});

$('btn-go-storyboard').addEventListener('click', () => goStep(2));
$('btn-direct-generate').addEventListener('click', async () => {
  // Les chiffres annoncés dans la note du DA deviennent l'image (cadran, points, carrés), annulable
  const { conversions } = studioPlan(state.slides, { format: state.format, nonImageKinds: NON_IMAGE_KINDS });
  goStep(3);
  if (conversions.length) {
    pushUndo('chiffres en image');
    for (const c of conversions) await applyOptimization(c.index, c.suggestion, { noUndo: true, quiet: true });
    await renderStudio(true);
    queueThumbs();
    saveLocal();
  }
  generateAllMissingImages();
});
$('btn-generate-all').addEventListener('click', () => { goStep(3); generateAllMissingImages(); });

/* Trois directions synchronisées : texte et structure communs, forme et visuels propres à chaque direction. */
function cloneSlideFor(slide, dir) {
  const c = normalizeSlide({ ...slide, image: '', imageMeta: undefined, layout: undefined, pendingImageRef: undefined });
  if (dir?.id) c.directionId = dir.id;
  return c;
}
function syncTextToDirections(index, patch, previousTitle = null) {
  // Correction de texte sur une slide sans photo : son visuel dessiné reste celui que l'utilisateur voyait (B2 / U-06)
  const live = state.slides[index];
  if (live && !live.image && !live.genLock && (typeof patch?.title === 'string' || typeof patch?.caption === 'string')) {
    const before = { ...live, ...(previousTitle != null ? { title: previousTitle } : {}) };
    try { live.genLock = lockGenerative(genPlanFor(state.slides.map((x, i) => (i === index ? before : x))), before, index); } catch { /* visuel recalculé normalement */ }
  }
  // Titre de couverture corrigé : le sujet du projet (nom, fichier PDF, pied de couverture) suit,
  // tant qu'il n'avait pas été personnalisé (il reprenait l'ancien titre) — U-06
  if (index === 0 && typeof patch?.title === 'string' && patch.title.trim()) {
    const norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').replace(/[.!?…]+$/, '').trim();
    const prev = norm(previousTitle ?? '');
    const th = norm(state.theme);
    if (!th || (prev && (th === prev || prev.startsWith(th) || th.startsWith(prev)))) {
      state.theme = patch.title.replace(/\s*\n\s*/g, ' ').trim().slice(0, 120);
      if ($('studio-project-title')) $('studio-project-title').textContent = state.theme;
    }
  }
  syncDirectionSlides();
  syncTextAcross(state.directions, state.activeDirection, index, patch, { activeLen: state.slides.length, previousTitle });
}
/** Limite commune de pages (ajout manuel, commandes, données importées, restauration, import .json). */
const MAX_DECK_SLIDES = MAX_IMPORTED_SLIDES;
function deckLimitMessage() {
  return `Limite de ${MAX_DECK_SLIDES} pages atteinte : supprimez une page avant d’en ajouter (au-delà, le projet ne pourrait pas être rouvert).`;
}
function structuralEditAll(op) {
  if (op?.type === 'insert' && state.slides.length >= MAX_DECK_SLIDES) {
    setStatus(state.step === 2 ? 'stage2-status' : 'stage3-status', deckLimitMessage(), 'err');
    return false;
  }
  syncDirectionSlides();
  if (Array.isArray(state.directions) && state.directions.length) {
    applyToAllDirections(state.directions, state.activeDirection, state.slides, op, cloneSlideFor);
  } else {
    applyToAllDirections([], 0, state.slides, op, cloneSlideFor);
  }
  syncDirectionSlides();
  return true;
}

// Storyboard editing
$('sb-list').addEventListener('input', e => {
  const idx = Number(e.target.dataset.idx);
  const s = state.slides[idx]; if (!s) return;
  const prevTitle = s.title;
  if (e.target.classList.contains('sb-title')) { s.title = e.target.value; syncTextToDirections(idx, { title: s.title }, prevTitle); }
  if (e.target.classList.contains('sb-caption')) { s.caption = e.target.value; syncTextToDirections(idx, { caption: s.caption }, prevTitle); }
  saveLocal();
});
$('sb-list').addEventListener('change', e => {
  const s = state.slides[Number(e.target.dataset.idx)]; if (!s) return;
  if (e.target.classList.contains('sb-kind')) { s.kind = e.target.value; saveLocal(); }
});
$('sb-list').addEventListener('click', e => {
  const del = e.target.closest('.sb-del');
  if (!del || state.slides.length <= 1) return;
  structuralEditAll({ type: 'delete', index: Number(del.dataset.idx) });
  bumpDeckVersion();
  clampActive();
  renderStoryboard(); saveLocal(true);
});
$('btn-add-slide').addEventListener('click', () => {
  if (state.slides.length >= MAX_DECK_SLIDES) { setStatus('stage2-status', deckLimitMessage(), 'err'); return; }
  structuralEditAll({ type: 'insert', at: Math.max(1, state.slides.length - 1), slide: {
    kind: 'photo', title: 'Nouvelle idée clé.', caption: 'Votre conclusion ici.',
    visualMetaphor: 'Métaphore visuelle à définir', imagePrompt: STYLE_PROMPTS[state.imageStyle], image: ''
  } });
  bumpDeckVersion();
  renderStoryboard(); saveLocal(true);
});

// Studio controls
$('btn-prev').addEventListener('click', () => { state.active--; clampActive(); hidePhotoPicker(); renderStudio(false); });
$('btn-next').addEventListener('click', () => { state.active++; clampActive(); hidePhotoPicker(); renderStudio(false); });
$('btn-stop-gen').addEventListener('click', () => { state.stopRequested = true; genAbort?.abort(); });
$('btn-regen-all').addEventListener('click', generateAllMissingImages);

// Live theme switcher (all slides)
$('theme-pills').addEventListener('click', async e => {
  const b = e.target.closest('.theme-btn');
  if (!b || !THEMES[b.dataset.theme]) return;
  pushUndo('changement de palette');
  state.themeId = b.dataset.theme;
  state.customPalette = null;
  syncThemePills();
  saveLocal();
  await renderStudio(true);
  setStatus('stage3-status', `Palette appliquée : ${THEMES[state.themeId].label}.`, 'ok');
});

// Live graphic visual style switcher (6 styles across all slides)
$('vstyle-pills').addEventListener('click', async e => {
  const b = e.target.closest('.shape-pill');
  if (!b || !VISUAL_STYLES.some(v => v.id === b.dataset.vstyle)) return;
  pushUndo('changement d’habillage');
  state.visualStyle = b.dataset.vstyle;
  syncVStylePills();
  saveLocal();
  await renderStudio(true);
  const lbl = VISUAL_STYLES.find(v => v.id === state.visualStyle)?.label || state.visualStyle;
  setStatus('stage3-status', `Habillage graphique : ${lbl}.`, 'ok');
});

const DESIGN_LABELS = { imageTreatment: 'traitement des photos', thread: 'fil continu', fontStyle: 'changement de style de titre', bgTexture: 'changement de texture', corners: 'changement des angles', titleAlign: 'changement d’alignement' };
function bindDesignGroup(id, attr, prop) {
  $(id)?.addEventListener('click', async e => {
    const b = e.target.closest('.shape-pill');
    if (!b || !b.dataset[attr]) return;
    if (state[prop] !== b.dataset[attr]) pushUndo(DESIGN_LABELS[prop] || 'changement de style');
    state[prop] = b.dataset[attr];
    syncDesignPills();
    saveLocal();
    await renderStudio(true);
  });
}
bindDesignGroup('font-pills', 'font', 'fontStyle');
bindDesignGroup('texture-pills', 'texture', 'bgTexture');
bindDesignGroup('corner-pills', 'corner', 'corners');
bindDesignGroup('align-pills', 'align', 'titleAlign');
bindDesignGroup('thread-pills', 'thread', 'thread');
bindDesignGroup('imgtreat-pills', 'imgtreat', 'imageTreatment');

// Free photo art direction preset
$('preset-pills').addEventListener('click', e => {
  const b = e.target.closest('.shape-pill');
  if (!b || !b.dataset.preset) return;
  state.imagePreset = b.dataset.preset;
  syncPresetPills();
  saveLocal();
});


/* Forme « porteuse de sens » choisie par l'utilisateur (chiffres, schéma, graphique, citation) :
 * appliquée à la même page des autres directions, sinon elle semble perdue au changement de direction (U-07).
 * Les formes purement visuelles (photo, typo…) restent propres à chaque direction. */
const MEANING_KINDS = new Set(['cycle', 'pillars', 'timeline', 'radar', 'bar', 'line', 'donut', 'quote', 'infographic', 'dial', 'dots', 'units', 'metrics', 'split']);
function propagateKind(idx, kind) {
  if (!MEANING_KINDS.has(kind) || !Array.isArray(state.directions)) return;
  syncDirectionSlides();
  state.directions.forEach((d, k) => {
    if (k === state.activeDirection || !Array.isArray(d?.slides) || d.slides.length !== state.slides.length) return;
    const t = d.slides[idx];
    if (t && t.kind !== kind) t.kind = kind;
  });
  requestDirectionCardsRefresh();
}
// 1-click visual shape / layout switcher (barre compacte en haut de l'onglet Texte + les 16 formes)
async function onShapePick(e) {
  const b = e.target.closest('.shape-pill');
  const s = state.slides[state.active];
  if (!b || !s || !VALID_KINDS.has(b.dataset.kind) || s.kind === b.dataset.kind) return;
  cancelPreview(false);
  pushUndo('changement de forme');
  s.kind = b.dataset.kind;
  propagateKind(state.active, s.kind);
  updateKindBadge(s.kind);
  syncShapePills(s.kind);
  syncSlideEditors(s);
  renderMissingBox(s);
  syncAddScope(state.active, s.kind);
  await paintMain(s, state.active, state.slides.length, meta());
  queueThumbs([state.active]);
  saveLocal();
}
$('shape-pills').addEventListener('click', onShapePick);
$('shape-quick')?.addEventListener('click', onShapePick);
$('btn-shape-more')?.addEventListener('click', () => {
  const d = $('expert-shapes');
  if (!d) return;
  d.open = true;
  d.scrollIntoView({ block: 'nearest' });
});

// 3 Complete Deck Directions (1 clic bascule tout le deck, Critère 25)
$('direction-cards')?.addEventListener('click', async e => {
  const b = e.target.closest('.direction-card');
  if (!b) return;
  const idx = Number(b.dataset.dir);
  if (Number.isNaN(idx)) return;
  if (idx !== state.activeDirection) pushUndo('changement de direction');
  await switchDirection(idx);
});

// 5 Graphic Universes (1 clic, EF-14 — mode expert)
$('universe-cards')?.addEventListener('click', async e => {
  const b = e.target.closest('.ver-card');
  const u = b && getUniverse(b.dataset.universe);
  if (!b || !u) return;
  cancelPreview(false);
  pushUndo('changement d’univers');
  state.universeId = u.id;
  state.themeId = u.themeId;
  state.customPalette = null;
  state.visualStyle = u.visualStyle;
  state.fontStyle = u.fontStyle;
  state.bgTexture = u.bgTexture;
  state.corners = u.corners;
  state.titleAlign = u.titleAlign;
  syncThemePills();
  syncVStylePills();
  syncDesignPills();
  saveLocal();
  await renderStudio(true);
  setStatus('stage3-status', `Univers « ${u.label} » appliqué sur tout le support !`, 'ok');
});

// 3 Creative Concept Proposals (1 clic, EF-13)
$('concept-cards')?.addEventListener('click', async e => {
  const b = e.target.closest('.concept-card');
  const s = state.slides[state.active];
  if (!b || !s || !Array.isArray(s.concepts)) return;
  const idx = Number(b.dataset.cidx);
  const c = s.concepts[idx];
  if (!c) return;
  cancelPreview(false);
  pushUndo('choix de la proposition');
  s.conceptChosen = { index: idx, chosenBy: 'user' };
  s.kind = familyToKind(c.family, s);
  s.why = c.why || s.why;
  if (c.imagePrompt && !s.imageMeta?.chosenBy) s.imagePrompt = c.imagePrompt;
  saveLocal();
  await renderStudio(false);
  queueThumbs([state.active]);
  setStatus('stage3-status', `Proposition ${c.id || idx + 1} (${c.approach}) appliquée.`, 'ok');
});

// Manual focal-point drag on canvas (EF-12)
let focalDragging = false;
function updateFocalFromEvent(ev) {
  const s = state.slides[state.active];
  if (!s || !s.image) return;
  const cv = $('slide-canvas');
  const rect = cv.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const fx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
  const fy = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
  s.layout = { ...(s.layout || {}), focal: { fx, fy }, chosenBy: 'user' };
  paintSlideLive();
}
$('slide-canvas')?.addEventListener('pointerdown', ev => {
  const s = state.slides[state.active];
  if (!s || !s.image) return;
  focalDragging = true;
  updateFocalFromEvent(ev);
});
window.addEventListener('pointermove', ev => { if (focalDragging) updateFocalFromEvent(ev); });
window.addEventListener('pointerup', () => { if (focalDragging) { focalDragging = false; queueThumbLater(state.active, 250); saveLocal(); } });

// Per-slide missing-element 1-click actions
$('missing-actions')?.addEventListener('click', async e => {
  const b = e.target.closest('[data-missing]');
  const s = state.slides[state.active];
  if (!b || !s) return;
  const act = b.dataset.missing;
  if (act === 'data-warning') return;
  if (!['add-photo', 'fill-chart'].includes(act)) pushUndo('complément de la slide');
  const beforeContent = contentSnapshot(s);
  if (act === 'add-photo') {
    if (NON_IMAGE_KINDS.includes(s.kind)) {
      s.kind = 'photo-round';
      updateKindBadge(s.kind);
      syncShapePills(s.kind);
      syncSlideEditors(s);
    }
    $('ov-query').value = (s.title || state.theme || 'modern workspace').replace(/\n/g, ' ').slice(0, 60);
    runOpenverseSearch(true);
    showInspTab('sec-image');
    $('ov-query').scrollIntoView({ block: 'nearest' });
    return;
  }
  if (act === 'to-radar' || act === 'to-bar') {
    s.kind = act === 'to-radar' ? 'radar' : 'bar';
    // Graphique vide « Données à compléter » : jamais de chiffres d'exemple dans le support
    updateKindBadge(s.kind);
    syncShapePills(s.kind);
    syncSlideEditors(s);
  } else if (act === 'add-caption') {
    s.caption = 'Point clé à retenir pour passer à l’action dès aujourd’hui.';
    $('edit-caption').value = s.caption;
    $('edit-caption').focus();
  } else if (act === 'add-kpis' || act === 'fill-kpis') {
    // Deux champs à renseigner : aucune valeur pré-remplie (audit 2, B16)
    s.kpiPending = true;
    $('edit-left').value = s.leftCol || '';
    $('edit-right').value = s.rightCol || '';
    if (s.kind === 'photo') {
      s.kind = 'metrics';
      updateKindBadge('metrics');
      syncShapePills('metrics');
    }
    $('edit-left').focus();
  } else if (act === 'fill-chart') {
    $('edit-chart')?.focus();
  }
  const contentPatch = contentDiff(beforeContent, s);
  if (Object.keys(contentPatch).length) syncTextToDirections(state.active, contentPatch, beforeContent.title);
  renderMissingBox(s);
  await paintMain(s, state.active, state.slides.length, meta());
  queueThumbs([state.active]);
  saveLocal();
});

const PANEL_FIELD_LABELS = { 'edit-title': 'saisie du titre', 'edit-caption': 'saisie de la conclusion', 'edit-left': 'saisie du chiffre 1', 'edit-right': 'saisie du chiffre 2', 'edit-prompt': 'saisie de la consigne d’image', 'edit-chart': 'saisie des données du graphique', 'edit-list': 'saisie des éléments', 'edit-quote': 'saisie de la citation' };
['edit-title', 'edit-caption', 'edit-left', 'edit-right', 'edit-prompt', 'edit-chart', 'edit-list', 'edit-quote'].forEach(id => {
  $(id)?.addEventListener('focusout', closeTypingBurst);
  $(id)?.addEventListener('input', () => {
    const s = state.slides[state.active]; if (!s) return;
    // Une entrée d'historique par salve de frappe, prise avant la modification
    noteTypingBurst(`${state.active}:${id}`, PANEL_FIELD_LABELS[id]);
    const prevTitle = s.title;
    const before = contentSnapshot(s);
    s.title = $('edit-title').value;
    s.caption = $('edit-caption').value;
    s.leftCol = $('edit-left').value;
    s.rightCol = $('edit-right').value;
    s.imagePrompt = $('edit-prompt').value;
    if (CHART_KINDS.includes(s.kind) && $('edit-chart')) s.chartData = $('edit-chart').value;
    if (LIST_KINDS.includes(s.kind) && $('edit-list')) {
      const lines = $('edit-list').value.split('\n').map(x => x.trim()).filter(Boolean);
      // Cycle : ses étapes (lues en premier par le moteur) ; champ vidé → étapes de l'analyse ou des éléments
      if (s.kind === 'cycle') {
        if (lines.join('\n') !== cycleStepsOf(s).join('\n')) { if (lines.length) s.cycleSteps = lines; else delete s.cycleSteps; }
      }
      else s.pillars = lines;
    }
    if (QUOTE_KINDS.includes(s.kind) && $('edit-quote')) {
      s.quote = $('edit-quote').value;
    }
    // Contenu commun aux trois directions (titre, conclusion, chiffres, données, listes, citation) :
    // seuls les champs réellement modifiés sont recopiés ; forme et visuels restent propres à chaque direction
    const patch = contentDiff(before, s);
    if (Object.keys(patch).length) syncTextToDirections(state.active, patch, prevTitle);
    renderMissingBox(s);
    // Slide centrale redessinée à la frame suivante ; miniature et sauvegarde après la fin de la frappe
    paintSlideLive();
    queueThumbLater(state.active, 250);
    saveLocal();
  });
});

/* Opérations individuelles sur une slide (image gratuite, sur mesure, banque, import) :
 * identifiant de requête par slide + version du projet + identité de la slide, vérifiés après CHAQUE attente.
 * Le chargement est toujours remis à zéro (finally), même si le résultat est abandonné. */
const slideOps = new WeakMap();
function beginSlideOp(targetSlide, targetIdx) {
  const id = (slideOps.get(targetSlide) || 0) + 1;
  slideOps.set(targetSlide, id);
  const deck = deckVersion;
  const slides = state.slides;
  return {
    /** Résultat encore applicable : même projet, même direction, même slide, requête la plus récente. */
    current: () => deckVersion === deck && state.slides === slides && slides[targetIdx] === targetSlide && slideOps.get(targetSlide) === id,
    /** Dernière requête lancée sur cette slide (sert à remettre le chargement à zéro). */
    latest: () => slideOps.get(targetSlide) === id,
    async finish() {
      if (slideOps.get(targetSlide) !== id) return;
      targetSlide.loading = false; busyChanged();
      if (state.slides[targetIdx] === targetSlide && state.active === targetIdx && deckVersion === deck) {
        await paintMain(targetSlide, targetIdx, state.slides.length, meta());
      }
    },
    stale() { setStatus('stage3-status', 'Image abandonnée : le projet, la direction ou la slide a changé pendant la création.', ''); }
  };
}

async function runFreeAiImage() {
  const targetIdx = state.active;
  const targetSlide = state.slides[targetIdx];
  if (!targetSlide) return;
  if (!ensureImageKindForSlide(targetSlide)) return;
  const op = beginSlideOp(targetSlide, targetIdx);
  const typed = $('ov-query').value.trim();
  const prompt = typed || $('edit-prompt').value.trim() || targetSlide.title || state.theme || 'modern office workspace';
  targetSlide.imagePrompt = prompt;
  $('edit-prompt').value = prompt;
  $('btn-free-ai').disabled = true;
  $('btn-free-4').disabled = true;
  targetSlide.loading = true; busyChanged();
  await paintMain(targetSlide, targetIdx, state.slides.length, meta());
  setStatus('stage3-status', `Création de « ${prompt.slice(0, 48)} » par l’IA gratuite (qualité limitée, environ 45 s)…`);
  try {
    const seed = Math.floor(Math.random() * 999999);
    const imgData = await generateFreeImagePollinations(prompt, seed, state.imagePreset, 0);
    if (!op.current()) { if (op.latest()) op.stale(); return; }
    const compressed = await compressImageDataUrl(imgData);
    if (!op.current()) { if (op.latest()) op.stale(); return; }
    targetSlide.image = compressed;
    targetSlide.imageMeta = { source: 'pollinations', creator: 'Pollinations Flux', license: 'IA', sourceUrl: '', score: 0.7, verified: false, chosenBy: 'user' };
    targetSlide.loading = false; busyChanged();
    if (state.active === targetIdx) await renderStudio(false);
    if (!op.current()) return;
    await updateSingleThumb(targetIdx);
    saveLocal(true);
    setStatus('stage3-status', 'Image IA gratuite générée. Qualité limitée : pour des images nettes et fidèles, ajoutez une clé Gemini (« Clés IA »).', 'ok');
  } catch (e) {
    if (op.current()) setStatus('stage3-status', e.message, 'err');
  } finally {
    await op.finish();
    $('btn-free-ai').disabled = false;
    $('btn-free-4').disabled = false;
  }
}

$('btn-free-ai').addEventListener('click', runFreeAiImage);
$('btn-free-4').addEventListener('click', () => runOpenverseSearch(true));

async function regenerateSlideImage(instruction = '') {
  const targetIdx = state.active;
  const targetSlide = state.slides[targetIdx];
  if (!targetSlide) return false;
  if (!ensureImageKindForSlide(targetSlide)) return false;
  const op = beginSlideOp(targetSlide, targetIdx);
  const bible = currentStyleBible();
  const concept = activeConceptOf(targetSlide) || {};
  const layout = computeSlideLayout(targetSlide, state.format, state.universeId);
  const ratio = computeAspectRatioForBox(layout.imageBox);
  const typed = $('ov-query').value.trim();
  let prompt = typed
    ? buildSlideImagePrompt(targetSlide, { ...concept, scene: typed }, bible, { aspectRatio: ratio, duotone: state.imageTreatment === 'duotone', userScene: true })
    : (targetSlide.imagePrompt && /Art direction:/.test(targetSlide.imagePrompt)
      ? targetSlide.imagePrompt
      : buildSlideImagePrompt(targetSlide, concept, bible, { aspectRatio: ratio, duotone: state.imageTreatment === 'duotone' }));
  let applied = [];
  if (instruction) ({ prompt, applied } = applyRefinement(prompt, instruction));
  const providers = planProviders({ hasGemini: !!getGeminiKey(), hasOpenAI: !!getOpenAIKey(), allowFree: true });
  targetSlide.imagePrompt = prompt;
  $('edit-prompt').value = prompt;
  ['btn-regen-one', 'btn-img-refine'].forEach(id => { if ($(id)) $(id).disabled = true; });
  targetSlide.loading = true; busyChanged();
  await paintMain(targetSlide, targetIdx, state.slides.length, meta());
  setStatus('stage3-status', instruction ? `Nouvelle image : ${applied.join(', ')}…` : 'Création de l’image sur mesure…');
  try {
    const out = await generateCustomImage({ prompt, aspectRatio: ratio, providers, impl: imageProviderImpl(targetSlide, concept, bible) });
    if (!op.current()) { if (op.latest()) op.stale(); return false; }
    const compressed = await compressImageDataUrl(out.dataUrl);
    if (!op.current()) { if (op.latest()) op.stale(); return false; }
    targetSlide.image = compressed;
    targetSlide.imageMeta = { source: out.provider, creator: PROVIDER_LABELS[out.provider] || 'IA', license: 'IA', sourceUrl: '', score: 0.8, verified: false, styleBibleId: bible.id, textHash: hashSlideText(targetSlide), chosenBy: 'user' };
    targetSlide.loading = false; busyChanged();
    if (state.active === targetIdx) await renderStudio(false);
    if (!op.current()) return false;
    await updateSingleThumb(targetIdx);
    saveLocal(true);
    const fallbackNote = out.errors.length ? ` (repli après : ${out.errors.join(' ; ')})` : '';
    const freeNote = out.provider === 'pollinations' ? ' Qualité limitée : pour des images nettes et fidèles, ajoutez une clé Gemini (« Clés IA »).' : '';
    setStatus('stage3-status', `Image créée avec ${PROVIDER_LABELS[out.provider] || out.provider}${fallbackNote}.${freeNote}`, 'ok');
    return true;
  } catch (e) {
    if (op.current()) setStatus('stage3-status', e.message, 'err');
    return false;
  } finally {
    // Chargement toujours remis à zéro, y compris quand le résultat est abandonné (changement de direction)
    await op.finish();
    ['btn-regen-one', 'btn-img-refine'].forEach(id => { if ($(id)) $(id).disabled = false; });
  }
}

$('btn-regen-one').addEventListener('click', () => regenerateSlideImage(''));
$('btn-img-refine')?.addEventListener('click', () => {
  const instr = $('img-refine-input').value.trim();
  if (!instr) { setStatus('stage3-status', 'Écrivez une consigne, par exemple « plus chaleureux » ou « vue de dessus ».', 'err'); return; }
  regenerateSlideImage(instr);
});
$('img-refine-input')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('btn-img-refine').click(); } });

// Free commercial stock photo search (Openverse + Wikimedia Commons)
async function runOpenverseSearch(fromSlide = false) {
  const s = state.slides[state.active];
  const slideQ = (s?.title || state.theme || 'modern workspace').replace(/\n/g, ' ').slice(0, 60);
  const q = fromSlide ? slideQ : ($('ov-query').value.trim() || slideQ);
  $('ov-query').value = q;
  $('btn-ov-search').disabled = true;
  $('btn-free-4').disabled = true;
  $('ov-msg').textContent = 'Recherche de photos réelles gratuites…';
  $('ov-msg').classList.remove('hidden');
  $('ov-grid').classList.add('hidden');
  try {
    // Miniatures externes : seules les adresses https:// sont injectées dans la grille
    const items = (await searchFreePhotosMulti(q, state.active)).filter(it => typeof it?.thumb === 'string' && /^https:\/\//i.test(it.thumb));
    if (!items.length) {
      $('ov-msg').textContent = 'Aucune photo réelle trouvée. Cliquez sur « Créer » pour générer l’image sur mesure.';
      return;
    }
    $('ov-msg').textContent = `${items.length} photos réelles libres. Pour créer exactement votre scène, cliquez sur « Créer ».`;
    $('ov-grid').innerHTML = items.map(it => `
      <button type="button" class="ov-item" data-url="${escapeHtml(it.url)}" data-thumb="${escapeHtml(it.thumb)}" data-creator="${escapeHtml(it.creator || '')}" data-license="${escapeHtml(it.license || '')}" title="${escapeHtml(it.creator)} (${escapeHtml(it.license)})">
        <img src="${escapeHtml(it.thumb)}" alt="" loading="lazy">
        <span>${escapeHtml(it.license)}</span>
      </button>
    `).join('');
    $('ov-grid').classList.remove('hidden');
  } catch (e) {
    $('ov-msg').textContent = e.message;
  } finally {
    $('btn-ov-search').disabled = false;
    $('btn-free-4').disabled = false;
  }
}

$('btn-ov-search').addEventListener('click', () => runOpenverseSearch(false));
$('ov-query').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runFreeAiImage(); } });
$('ov-grid').addEventListener('click', async e => {
  const btn = e.target.closest('.ov-item');
  const targetIdx = state.active;
  const targetSlide = state.slides[targetIdx];
  if (!btn || !targetSlide) return;
  if (!ensureImageKindForSlide(targetSlide)) return;
  const op = beginSlideOp(targetSlide, targetIdx);
  setStatus('stage3-status', 'Téléchargement sécurisé de la photo libre…');
  const safeImg = await urlToSafeDataUrl(btn.dataset.url, btn.dataset.thumb || '');
  if (!op.current()) { if (op.latest()) op.stale(); return; }
  if (!safeImg) {
    setStatus('stage3-status', 'Cette photo bloque le téléchargement sécurisé (CORS). Choisissez une autre miniature ou importez votre image.', 'err');
    return;
  }
  const compressedStock = await compressImageDataUrl(safeImg);
  if (!op.current()) { if (op.latest()) op.stale(); return; }
  targetSlide.image = compressedStock;
  targetSlide.imageMeta = {
    source: 'stock',
    creator: btn.dataset.creator || '',
    license: btn.dataset.license || '',
    sourceUrl: btn.dataset.url || '',
    score: 0.7,
    verified: false,
    chosenBy: 'user'
  };
  if (state.active === targetIdx) await renderStudio(false);
  await updateSingleThumb(targetIdx);
  saveLocal(true);
  setStatus('stage3-status', 'Photo libre appliquée sur la page active !', 'ok');
});

$('btn-upload-one').addEventListener('click', () => $('file-photo').click());
$('file-photo').addEventListener('change', async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  const targetIdx = state.active;
  const targetSlide = state.slides[targetIdx];
  if (!targetSlide) return;
  // Plafond de poids puis dimensions lues dans l'en-tête, avant tout décodage (images géantes refusées)
  if (f.size > MAX_IMAGE_BYTES) { setStatus('stage3-status', checkImageLimits(null, f.size), 'err'); return; }
  let tooBig = null;
  try { tooBig = checkImageLimits(await f.slice(0, 256 * 1024).arrayBuffer(), f.size); } catch { /* lecture impossible : le décodeur tranchera */ }
  if (tooBig) { setStatus('stage3-status', tooBig, 'err'); return; }
  if (!ensureImageKindForSlide(targetSlide)) return;
  const op = beginSlideOp(targetSlide, targetIdx);
  const r = new FileReader();
  r.onload = async () => {
    if (!op.current()) { if (op.latest()) op.stale(); return; }
    const compressedUpload = await compressImageDataUrl(r.result);
    if (!op.current()) { if (op.latest()) op.stale(); return; }
    targetSlide.image = compressedUpload;
    targetSlide.imageMeta = { source: 'upload', creator: '', license: 'Personnel', sourceUrl: '', score: 1, verified: true, chosenBy: 'user' };
    if (state.active === targetIdx) await renderStudio(false);
    await updateSingleThumb(targetIdx);
    saveLocal(true);
    setStatus('stage3-status', 'Photo importée.', 'ok');
  };
  r.readAsDataURL(f);
});

/** Fidélité des chiffres : avant tout export, les pages à données incomplètes, d'exemple ou partielles
 * sont listées et l'export demande confirmation (annulé par défaut si la fenêtre est refusée). */
function confirmExportData(slides = state.slides) {
  // Slides encore vides (« Nouvelle slide », titre d'aide non remplacé) : signalées avant l'export
  const empty = auditDeck(slides).filter(x => x.id === 'no-title').map(x => x.index + (slides === state.slides ? 1 : state.active + 1));
  const emptyMsg = empty.length ? `${empty.length > 1 ? 'Les pages' : 'La page'} ${empty.join(', ')} ${empty.length > 1 ? 'n’ont' : 'n’a'} pas encore de vrai titre (texte d’aide « Nouvelle slide »).` : '';
  const dataMsg = exportIssuesMessage(slides);
  const msg = emptyMsg && dataMsg ? `${emptyMsg}\n\n${dataMsg}` : emptyMsg ? `${emptyMsg}\n\nExporter quand même ?` : dataMsg;
  if (!msg) return true;
  const ok = typeof confirm === 'function' ? confirm(msg) : false;
  if (!ok) setStatus('stage3-status', empty.length ? `Export annulé : complétez la page ${empty[0]} ou utilisez « Contrôle » puis « Tout corriger ».` : 'Export annulé : des données sont à compléter ou à vérifier (voir l’encadré de la slide).', 'err');
  return ok;
}

/** Copie stable du deck et des réglages, prise au démarrage d'un export : les modifications faites
 * pendant l'export (génération d'images, retouches) n'entrent pas dans le fichier en cours. */
function exportSnapshot(slides = state.slides) {
  const deck = slides.map(s => {
    const c = { ...s, loading: false };
    for (const k of ['pillars', 'columns', 'cycleSteps', 'imageMeta', 'layout', 'analysis', 'concepts', 'conceptChosen']) {
      if (c[k] && typeof c[k] === 'object') c[k] = JSON.parse(JSON.stringify(c[k]));
    }
    return c;
  });
  const m = meta(slides);
  const settings = JSON.parse(JSON.stringify({ ...m, brandLogo: '' }));
  settings.brandLogo = m.brandLogo;
  return { deck, meta: settings };
}

/** Polices : un échec de chargement est signalé avec le nom de la police ; l'utilisateur choisit de
 * poursuivre avec la police de remplacement ou de réessayer le chargement. */
async function confirmExportFonts(fontPair = state.fontPair) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let ok = false;
    try { ok = await ensureFontsLoaded(fontPair); } catch { ok = false; }
    if (ok) return true;
    const names = failedFontFamilies(fontPair).join(', ') || 'police du thème';
    const goOn = typeof confirm === 'function'
      ? confirm(`Police indisponible : ${names}.\n\nOK : poursuivre l’export avec une police de remplacement.\nAnnuler : réessayer le chargement de la police.`)
      : false;
    if (goOn) return true;
  }
  setStatus('stage3-status', `Export annulé : police indisponible (${failedFontFamilies(fontPair).join(', ') || 'police du thème'}). Vérifiez la connexion puis réessayez.`, 'err');
  return false;
}

$('btn-export-pdf').addEventListener('click', async () => {
  if (state.exporting) return;
  if (!confirmExportData()) return;
  const snap = exportSnapshot();
  if (!(await confirmExportFonts(snap.meta.fontPair))) return;
  if (state.exporting) return;
  state.exporting = true; busyChanged();
  $('btn-export-pdf').disabled = true;
  $('btn-export-pptx').disabled = true;
  $('btn-export-png').disabled = true;
  setStatus('stage3-status', 'Export PDF en cours…');
  try { await exportPdf(snap.deck, snap.meta); setStatus('stage3-status', `PDF téléchargé (${snap.deck.length} pages).`, 'ok'); }
  catch (e) { setStatus('stage3-status', 'Erreur PDF : ' + e.message, 'err'); }
  finally {
    state.exporting = false; busyChanged();
    $('btn-export-pdf').disabled = false;
    $('btn-export-pptx').disabled = false;
    $('btn-export-png').disabled = false;
  }
});
$('btn-export-pptx').addEventListener('click', async () => {
  if (state.exporting) return;
  if (!confirmExportData()) return;
  const snap = exportSnapshot();
  if (!(await confirmExportFonts(snap.meta.fontPair))) return;
  if (state.exporting) return;
  state.exporting = true; busyChanged();
  $('btn-export-pdf').disabled = true;
  $('btn-export-pptx').disabled = true;
  $('btn-export-png').disabled = true;
  setStatus('stage3-status', 'Export PowerPoint en cours…');
  try { await exportPptx(snap.deck, snap.meta); setStatus('stage3-status', 'Fichier PowerPoint (.pptx) téléchargé.', 'ok'); }
  catch (e) { setStatus('stage3-status', 'Erreur PPTX : ' + e.message, 'err'); }
  finally {
    state.exporting = false; busyChanged();
    $('btn-export-pdf').disabled = false;
    $('btn-export-pptx').disabled = false;
    $('btn-export-png').disabled = false;
  }
});
$('btn-export-png').addEventListener('click', async () => {
  if (state.exporting) return;
  if (!confirmExportData(state.slides.slice(state.active, state.active + 1))) return;
  // Slide capturée au clic, rendue dans un canvas temporaire : jamais le canvas affiché, dont le rendu
  // de la nouvelle slide peut encore attendre une police, une image ou un schéma
  const idx = state.active;
  const total = state.slides.length;
  const snap = exportSnapshot(state.slides);
  const slide = snap.deck[idx];
  const name = state.theme || state.slides[0]?.title || '';
  if (!slide) return;
  if (!(await confirmExportFonts(snap.meta.fontPair))) return;
  if (state.exporting) return;
  state.exporting = true; busyChanged();
  $('btn-export-png').disabled = true;
  const cv = document.createElement('canvas');
  try {
    const rendered = await renderSlideToCanvas(cv, slide, idx, total, snap.meta);
    if (!rendered) throw new Error('rendu de la slide interrompu, réessayez.');
    await exportPng(cv, idx, name);
    setStatus('stage3-status', `Slide ${idx + 1} exportée en PNG.`, 'ok');
  } catch (e) {
    setStatus('stage3-status', 'Erreur PNG : ' + e.message, 'err');
  } finally {
    cv.width = 0; cv.height = 0;
    state.exporting = false; busyChanged();
    $('btn-export-png').disabled = false;
  }
});
/** Contenu du fichier projet .json : tout ce qu'il faut pour rouvrir le projet à l'identique. */
function buildProjectFile() {
  syncDirectionSlides();
  return {
  projectFormat: PROJECT_FORMAT,
  // Brief d'origine et diagnostic : restaurés à l'ouverture (vidés s'ils sont absents du fichier)
  idea: state.idea || '',
  diagnostic: state.diagnostic || null,
  author: state.author,
  tagline: state.tagline,
  theme: state.theme,
  themeId: state.themeId,
  visualStyle: state.visualStyle,
  fontStyle: state.fontStyle,
  bgTexture: state.bgTexture,
  thread: state.thread,
  imageTreatment: state.imageTreatment,
  corners: state.corners,
  titleAlign: state.titleAlign,
  format: state.format,
  audience: state.audience,
  customAudience: state.customAudience,
  imageStyle: state.imageStyle,
  fontPair: state.fontPair,
  universeId: state.universeId,
  customPalette: state.customPalette || null,
  brandLogo: state.brandLogo || '',
  brandPalette: state.brandPalette || null,
  objective: state.objective,
  tone: state.tone,
  pageCount: state.pageCount,
  slides: state.slides,
  // Chaque direction garde ses propres images ; la direction active est `slides`
  directionIndex: state.activeDirection,
  activeDirection: state.activeDirection,
  directions: packDirections(state.directions, state.activeDirection)
  };
}
$('btn-save-json').addEventListener('click', async () => {
  const btn = $('btn-save-json');
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    // Poids vérifié avant le téléchargement : tout fichier enregistré est réimportable (même plafond)
    const project = buildProjectFile();
    const fit = await fitProjectFile(project, { compress: compressImageDataUrl });
    if (!fit.ok) { setStatus('stage3-status', fit.error, 'err'); return; }
    exportJson(fit.json, project.theme);
    setStatus('stage3-status', fit.recompressed
      ? `Projet enregistré (${(fit.bytes / 1048576).toFixed(1).replace('.', ',')} Mo) : ${fit.recompressed} image${fit.recompressed > 1 ? 's' : ''} recompressée${fit.recompressed > 1 ? 's' : ''} dans le fichier pour qu’il reste réimportable.`
      : `Projet enregistré (${(fit.bytes / 1048576).toFixed(1).replace('.', ',')} Mo).`, 'ok');
  } catch (e) {
    setStatus('stage3-status', `Enregistrement impossible : ${e?.message || e}`, 'err');
  } finally {
    btn.disabled = false;
  }
});
$('btn-load-json').addEventListener('click', () => {
  if (state.generating) return;
  $('file-json').click();
});
$('file-json').addEventListener('change', e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  if (state.generating) return;
  const tooBig = checkProjectFileSize(f.size);
  if (tooBig) {
    setStatus('stage3-status', tooBig, 'err');
    return;
  }
  if (!confirmOverwriteIfImages('ouvrir ce fichier projet')) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = safeJsonParse(String(r.result || ''), 'Fichier JSON');
      const normalized = normalizeDeckPayload(d, { maxSlides: MAX_IMPORTED_SLIDES, label: 'Import JSON' });
      const proj = normalizeProject(d);
      bumpDeckVersion();
      clearImgCache();
      // Ouvrir un projet ne lance aucune requête : les images manquantes attendent un clic « Générer »
      armAutoImages(false);
      state.author = typeof d.author === 'string' ? d.author.slice(0, 80) : '';
      state.tagline = typeof d.tagline === 'string' && d.tagline !== 'IA et transformation' ? d.tagline.slice(0, 80) : '';
      state.theme = typeof d.theme === 'string' ? d.theme.slice(0, 120) : '';
      state.themeId = THEMES[d.themeId] ? d.themeId : (proj.universeId === 'marque' ? 'pure' : getUniverse(proj.universeId).themeId);
      state.visualStyle = VISUAL_STYLES.some(v => v.id === d.visualStyle) ? d.visualStyle : 'editorial';
      state.fontStyle = FONT_STYLES.some(x => x.id === d.fontStyle) ? d.fontStyle : 'modern';
      state.bgTexture = BG_TEXTURES.some(x => x.id === d.bgTexture) ? d.bgTexture : 'solid';
      state.thread = d.thread === 'on' ? 'on' : 'off';
      state.imageTreatment = d.imageTreatment === 'none' ? 'none' : 'duotone';
      state.corners = CORNER_STYLES.some(x => x.id === d.corners) ? d.corners : 'balanced';
      state.titleAlign = d.titleAlign === 'center' ? 'center' : 'left';
      state.format = d.format === '16:9' ? '16:9' : '4:5';
      // Champs absents du fichier : valeurs par défaut, jamais celles du projet précédent
      state.audience = typeof d.audience === 'string' && d.audience ? d.audience.slice(0, 80) : 'Dirigeants';
      state.customAudience = typeof d.customAudience === 'string' ? d.customAudience.slice(0, 80) : '';
      state.imageStyle = typeof d.imageStyle === 'string' && STYLE_PROMPTS[d.imageStyle] ? d.imageStyle : 'photoreal';
      state.universeId = proj.universeId;
      state.customPalette = proj.customPalette;
      state.brandLogo = proj.brandLogo;
      state.brandPalette = proj.brandPalette;
      // « Ma marque » : la palette de marque sert de palette du deck
      if (state.universeId === 'marque' && !state.customPalette) state.customPalette = proj.brandPalette;
      state.objective = proj.objective;
      state.tone = proj.tone;
      state.pageCount = proj.pageCount;
      state.diagnostic = normalized.diagnostic;
      // Brief du projet ouvert, jamais celui du projet précédent (vide s'il est absent du fichier)
      state.idea = typeof d.idea === 'string' ? d.idea.slice(0, 200000) : '';
      state.fontPair = normalizeFontSettings(d.fontPair);
      $('btn-brand-clear')?.classList.toggle('hidden', !state.brandPalette);
      const imported = restoreDirections(normalized.slides, d.directions, proj.directionIndex);
      state.slides = imported.slides;
      state.directions = imported.directions;
      resetHistoryForNewDeck();
      state.activeDirection = imported.activeDirection;
      state.active = 0;
      syncControlsFromState();
      renderDaBox();
      saveLocal(true);
      goStep(3, { force: true });
      // Images du fichier refusées au contrôle d'en-tête (dimensions ou format) : signalées, jamais décodées
      const isImg = v => typeof v === 'string' && /^data:image\//i.test(v);
      const rawList = [...(d.slides || []), ...(Array.isArray(d.directions) ? d.directions.flatMap(x => (Array.isArray(x?.slides) ? x.slides : [])) : [])].map(x => x?.image).concat([d.brandLogo]).filter(isImg);
      const refusedList = rawList.filter(v => !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(v) || checkDataUrlLimits(v));
      const refused = refusedList.length;
      setStatus('stage3-status', `Projet chargé (${normalized.slides.length} pages).${refused ? ` ${refused} image${refused > 1 ? 's' : ''} refusée${refused > 1 ? 's' : ''} (format ou dimensions hors limites).` : ''}`, refused ? 'err' : 'ok');
    } catch (err) { setStatus('stage3-status', err.message || 'Fichier JSON non reconnu ou invalide.', 'err'); }
  };
  r.readAsText(f);
});

// Coach controls
$('btn-coach-prev').addEventListener('click', () => {
  if (coachSession?.active) {
    const t = coachStepTarget(-1); if (t === null) return;
    commitCurrentCoachSlide(); state.active = t; clampActive(); resetCoachForSlide(); renderCoachView(); return;
  }
  if (state.active <= 0) return;
  state.active--; clampActive(); resetCoachForSlide(); renderCoachView();
});
$('btn-coach-next').addEventListener('click', () => {
  if (coachSession?.active) {
    const t = coachStepTarget(1);
    if (t === -1) { finishCoachSession(); return; }
    if (t === null) return;
    commitCurrentCoachSlide(); state.active = t; clampActive(); resetCoachForSlide(); renderCoachView(); return;
  }
  if (state.active >= state.slides.length - 1) return;
  state.active++; clampActive(); resetCoachForSlide(); renderCoachView();
});

/** Démarre une répétition complète, ou ciblée sur quelques slides (targets) comparée à baseline. */
function startCoachRun(targets = null, baseline = null, models = null) {
  stopAllVoice('coach'); showCoachLive(); lastInterruptedCoachSession = null;
  coachVoice?.dispose(); coachVoice = null;
  const order = Array.isArray(targets) ? targets.filter(i => Number.isInteger(i) && i >= 0 && i < state.slides.length) : [];
  if (order.length) state.active = order[0];
  coachSession = { active: true, startedAt: Date.now(), targets: order.length ? order : null, baseline: order.length ? baseline : null, models: models || null, slides: state.slides.map((_, i) => ({ rawSec: 0, transcripts: [], visited: i === state.active })) };
  coachTranscript = ''; coachStart = Date.now();
  $('coach-transcript').textContent = 'Je vous écoute… présentez cette slide à voix haute.';
  setStatus('coach-status', '');
  if (coachDictation.start('')) {
    updateCoachNavButtons(); updateOpenReportButton();
    clearInterval(coachTimer); coachTimer = setInterval(updateCoachMetrics, 500);
    const session = coachSession;
    if (!coachAudioEnabled()) { renderCoachView(); return; }
    const rec = createVoiceRecorder();
    coachVoice = rec;
    rec.start(state.active).then(r => {
      if (coachSession !== session || !session.active || coachVoice !== rec) { rec.dispose(); return; }
      if (!r.ok) { coachVoice = null; setStatus('coach-status', 'Analyse de la voix et réécoute indisponibles (micro refusé ou déjà utilisé) : la transcription continue.', ''); }
      else if (!r.recording) setStatus('coach-status', 'Réécoute indisponible sur ce navigateur : la transcription et l’analyse de la voix continuent.', '');
    });
    renderCoachView();
  } else {
    coachSession = null; coachStart = 0; updateCoachNavButtons(); updateOpenReportButton();
  }
}
$('btn-coach-rec').addEventListener('click', () => {
  if (coachDictation.isActive()) { finishCoachSession(); return; }
  startCoachRun();
});
function coachGeminiAutoEnabled() { try { return localStorage.getItem('studio.coachGeminiAuto') === '1'; } catch { return false; } }
if ($('coach-gemini-auto')) {
  $('coach-gemini-auto').checked = coachGeminiAutoEnabled();
  $('coach-gemini-auto').addEventListener('change', e => { try { localStorage.setItem('studio.coachGeminiAuto', e.target.checked ? '1' : '0'); } catch { /* ignoré */ } });
}
// Enregistrement de la voix : désactivé par défaut (le second accès au micro peut dégrader la transcription)
function coachAudioEnabled() { try { return localStorage.getItem('studio.coachAudio') === '1'; } catch { return false; } }
if ($('coach-audio-opt')) {
  $('coach-audio-opt').checked = coachAudioEnabled();
  $('coach-audio-opt').addEventListener('change', e => { try { localStorage.setItem('studio.coachAudio', e.target.checked ? '1' : '0'); } catch { /* ignoré */ } });
}
$('cr-expert-fixes')?.addEventListener('click', e => {
  const b = e.target.closest('[data-fix-slide]'); if (!b || !activeCoachReport) return;
  const i = Number(b.dataset.fixSlide);
  if (!Number.isInteger(i) || i < 0 || i >= state.slides.length) return;
  coachGeminiAbort?.abort();
  const baseline = activeCoachReport.targeted ? (activeCoachReport.baseline || activeCoachReport) : activeCoachReport;
  startCoachRun([i], baseline, { [i]: b.dataset.fixModel || '' });
});
$('btn-cr-retry')?.addEventListener('click', () => {
  if (!activeCoachReport) return;
  const targets = String($('btn-cr-retry').dataset.targets || '').split(',').filter(Boolean).map(Number);
  if (!targets.length) return;
  coachGeminiAbort?.abort();
  // La référence reste l'essai complet d'origine, même après plusieurs essais ciblés
  const baseline = activeCoachReport.targeted ? (activeCoachReport.baseline || activeCoachReport) : activeCoachReport;
  startCoachRun(targets, baseline);
});
$('btn-coach-open-report')?.addEventListener('click', () => {
  if (lastInterruptedCoachSession) { finishCoachSession(); return; }
  const hist = loadCoachHistory();
  const target = activeCoachReport || hist[0];
  if (target) openCoachReport(target, hist);
});
$('btn-cr-back')?.addEventListener('click', () => { coachGeminiAbort?.abort(); showCoachLive(); renderCoachView(); });
$('btn-cr-restart')?.addEventListener('click', () => {
  coachGeminiAbort?.abort(); state.active = 0; showCoachLive();
  renderCoachView().then(() => { if (!$('btn-coach-rec').disabled) $('btn-coach-rec').click(); });
});
$('btn-cr-copy')?.addEventListener('click', async () => {
  if (!activeCoachReport) return;
  const text = formatReportText(activeCoachReport, { progression: computeScoreProgression(loadCoachHistory(), activeCoachReport), geminiAdvice: activeCoachGeminiAdvice });
  try { await navigator.clipboard.writeText(text); setStatus('cr-status', 'Compte rendu copié dans le presse-papiers.', 'ok'); }
  catch { setStatus('cr-status', 'Copie refusée : autorisez le presse-papiers ou exportez en PDF.', 'err'); }
});
$('btn-cr-pdf')?.addEventListener('click', async () => {
  if (!activeCoachReport) return;
  const btn = $('btn-cr-pdf'); if (btn.disabled) return;
  btn.disabled = true; setStatus('cr-status', 'Export du compte rendu en PDF…');
  try {
    const file = await exportCoachReportPdf(activeCoachReport, { history: loadCoachHistory(), geminiAdvice: activeCoachGeminiAdvice });
    setStatus('cr-status', `Compte rendu exporté (${file}).`, 'ok');
  } catch (e) { setStatus('cr-status', 'Erreur export PDF : ' + (e?.message || e), 'err'); }
  finally { btn.disabled = false; }
});
$('cr-history-list')?.addEventListener('click', e => {
  const b = e.target.closest('.cr-hist-item'); if (!b) return;
  const hist = loadCoachHistory();
  const found = hist.find(item => item.id === b.dataset.hid);
  if (found) openCoachReport(found, hist);
});
$('btn-cr-clear-history')?.addEventListener('click', () => {
  if (typeof confirm === 'function' && !confirm('Effacer l’historique des 10 dernières répétitions de ce navigateur ?')) return;
  clearCoachHistory();
  if (activeCoachReport) renderCoachReport(activeCoachReport, [], { canUseGemini: canUseCoachGemini, slides: state.slides });
  setStatus('cr-status', 'Historique des répétitions effacé.', 'ok');
});
$('btn-coach-gemini')?.addEventListener('click', async () => {
  if (!activeCoachReport) return;
  if (!canUseCoachGemini()) { setStatus('cr-gemini-status', 'Option désactivée (clé Gemini absente ou « Analyse locale uniquement » cochée).', 'err'); return; }
  const btn = $('btn-coach-gemini'); btn.disabled = true;
  coachGeminiAbort?.abort(); const ctl = new AbortController(); coachGeminiAbort = ctl;
  setStatus('cr-gemini-status', 'Le coach expert relit toute votre prise de parole…');
  try {
    const localReview = activeCoachReport.targeted ? null : buildExpertReview(activeCoachReport, state.slides);
    const raw = await generateCoachAdviceWithGemini(activeCoachReport, { audience: effectiveAudience(), objective: state.objective, tone: state.tone, signal: ctl.signal, slidesContent: state.slides, localReview });
    const advice = verifyQuotes(validateGeminiCoachAdvice(raw, activeCoachReport.slides?.length || 50), activeCoachReport);
    if (!advice) { setStatus('cr-gemini-status', 'Réponse Gemini vide ou inexploitable : vos mesures locales restent intactes.', 'err'); return; }
    activeCoachGeminiAdvice = advice;
    renderGeminiAdvice(advice);
    setStatus('cr-gemini-status', 'Analyse experte prête (incluse dans la copie et l’export PDF).', 'ok');
  } catch (e) {
    if (e?.name !== 'AbortError') setStatus('cr-gemini-status', e?.message || 'Gemini indisponible pour le moment.', 'err');
  } finally {
    if (coachGeminiAbort === ctl) coachGeminiAbort = null;
    btn.disabled = false;
  }
});
// Simulation questions-réponses (Gemini, sur clic uniquement)
const qaDictation = createDictation({
  continuous: true,
  onState: listening => {
    document.querySelectorAll('[data-qa-mic]').forEach(b => {
      const on = listening && Number(b.dataset.qaMic) === coachQa.listening;
      b.classList.toggle('listening', on);
      b.textContent = on ? 'Arrêter' : 'Répondre à voix haute';
      b.dataset.icon = on ? 'square-stop' : 'mic';
    });
    if (!listening) coachQa.listening = -1;
  },
  onTranscript: combined => {
    const ta = $(`cr-qa-answer-${coachQa.listening}`);
    if (ta) ta.value = combined;
  },
  onError: msg => setStatus('cr-qa-status', msg, 'err')
});
function stopQaDictation() { try { qaDictation.stop(); } catch { /* ignoré */ } }

$('btn-cr-qa')?.addEventListener('click', async () => {
  if (!canUseCoachGemini()) { setStatus('cr-qa-status', 'Option désactivée (clé Gemini absente ou « Analyse locale uniquement » cochée).', 'err'); return; }
  const btn = $('btn-cr-qa'); if (btn.disabled) return;
  btn.disabled = true;
  coachQa.abort?.abort(); const ctl = new AbortController(); coachQa.abort = ctl;
  setStatus('cr-qa-status', 'Gemini prépare 3 questions de comité de direction à partir de vos slides…');
  try {
    const raw = await generateQaQuestionsWithGemini(state.slides, { audience: effectiveAudience(), objective: state.objective, signal: ctl.signal });
    const questions = validateQaQuestions(raw);
    if (!questions) { setStatus('cr-qa-status', 'Réponse Gemini inexploitable : réessayez.', 'err'); return; }
    coachQa.questions = questions;
    renderQaQuestions(questions);
    setStatus('cr-qa-status', 'Répondez à chaque question comme devant le comité, puis cliquez sur « Évaluer mes réponses ».', 'ok');
  } catch (e) {
    if (e?.name !== 'AbortError') setStatus('cr-qa-status', e?.message || 'Gemini indisponible pour le moment.', 'err');
  } finally {
    if (coachQa.abort === ctl) coachQa.abort = null;
    btn.disabled = false;
  }
});
$('cr-qa-body')?.addEventListener('click', e => {
  const b = e.target.closest('[data-qa-mic]'); if (!b) return;
  const i = Number(b.dataset.qaMic);
  if (qaDictation.isActive() && coachQa.listening === i) { stopQaDictation(); return; }
  stopAllVoice('qa'); stopQaDictation();
  coachQa.listening = i;
  const ta = $(`cr-qa-answer-${i}`);
  if (!qaDictation.start(ta?.value || '')) coachQa.listening = -1;
});
$('btn-cr-qa-eval')?.addEventListener('click', async () => {
  if (!coachQa.questions.length) return;
  if (!canUseCoachGemini()) { setStatus('cr-qa-status', 'Option désactivée (clé Gemini absente ou « Analyse locale uniquement » cochée).', 'err'); return; }
  stopQaDictation();
  const answers = coachQa.questions.map((_, i) => String($(`cr-qa-answer-${i}`)?.value || '').trim());
  if (!answers.some(Boolean)) { setStatus('cr-qa-status', 'Répondez au moins à une question avant l’évaluation.', 'err'); return; }
  const btn = $('btn-cr-qa-eval'); if (btn.disabled) return;
  btn.disabled = true;
  coachQa.abort?.abort(); const ctl = new AbortController(); coachQa.abort = ctl;
  setStatus('cr-qa-status', 'Gemini évalue vos réponses…');
  try {
    const raw = await evaluateQaAnswersWithGemini(state.slides, coachQa.questions, answers, { audience: effectiveAudience(), signal: ctl.signal });
    const ev = validateQaEvaluation(raw, coachQa.questions.length);
    if (!ev) { setStatus('cr-qa-status', 'Évaluation Gemini inexploitable : vos réponses restent saisies, réessayez.', 'err'); return; }
    renderQaEvaluation(coachQa.questions, answers, ev);
    setStatus('cr-qa-status', 'Évaluation prête.', 'ok');
  } catch (e) {
    if (e?.name !== 'AbortError') setStatus('cr-qa-status', e?.message || 'Gemini indisponible pour le moment.', 'err');
  } finally {
    if (coachQa.abort === ctl) coachQa.abort = null;
    btn.disabled = false;
  }
});

if (typeof MutationObserver === 'function') {
  new MutationObserver(() => {
    if (isCoachReportOpen() && activeCoachReport) renderProgressionChart($('cr-history-canvas'), loadCoachHistory(), activeCoachReport.id);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui'] });
}

// Raccourcis clavier PC
function stepSlide(delta, absolute = null) {
  if (!state.slides.length) return;
  if (state.step === 4 && isCoachReportOpen()) return;
  let next = absolute !== null ? absolute : state.active + delta;
  if (state.step === 4 && coachSession?.active && absolute === null) {
    const t = coachStepTarget(delta);
    if (t === -1) { finishCoachSession(); return; }
    if (t === null) return;
    next = t;
  }
  if (next < 0 || next >= state.slides.length || next === state.active) return;
  if (state.step === 4 && coachSession?.active) commitCurrentCoachSlide();
  state.active = next; clampActive();
  if (state.step === 3) { hidePhotoPicker(); renderStudio(false); }
  else { resetCoachForSlide(); renderCoachView(); }
}

document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  const inField = !!e.target.closest?.('input,textarea,select,[contenteditable]');
  if (state.step === 1 && mod && e.key === 'Enter' && e.target.id === 'idea-input') {
    e.preventDefault(); $('btn-analyze').click(); return;
  }
  if (state.step === 3) {
    // Présentation en cours ou dialogue ouvert : ses propres touches
    if (present?.isOpen() || document.querySelector('dialog[open]')) return;
    // Barre de commande : Ctrl+K / Cmd+K l'ouvre ou la ferme, « / » l'ouvre hors champ de saisie
    if ((mod && !e.altKey && (e.key === 'k' || e.key === 'K')) || (!inField && !mod && !e.altKey && e.key === '/')) {
      e.preventDefault();
      if (palette?.isOpen()) palette.close(); else openPalette();
      return;
    }
    // Palette ouverte : ses propres touches (flèches, Entrée, Échap, Tab)
    if (palette?.isOpen()) return;
    if (mod && e.key === 'Enter') {
      e.preventDefault();
      openPalette();
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z') && !inField) {
      e.preventDefault(); undoLast(); return;
    }
    if (mod && !e.altKey && !inField && ((e.key === 'y' || e.key === 'Y') || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) {
      e.preventDefault(); redoLast(); return;
    }
    // Zone de texte sélectionnée sur la slide : Suppr ne supprime pas la slide (Échap retire la sélection)
    if (!inField && directEdit?.selectedId() && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); return; }
    if (!inField && railOps?.onKey(e)) return;
    if (!inField && !mod && !e.altKey && e.key === 'Enter' && directEdit?.editSelected()) { e.preventDefault(); return; }
    if (!inField && e.key === 'Escape') directEdit?.deselect();
    if (!inField && !mod && !e.altKey && (e.key === 'f' || e.key === 'F') && state.slides.length) {
      e.preventDefault(); present?.open(); return;
    }
    if (mod && e.shiftKey && (e.key === 'e' || e.key === 'E')) {
      e.preventDefault(); $('btn-export-pdf').click(); return;
    }
    if (inField && e.key === 'Escape') { e.target.blur(); return; }
  }
  if (inField || e.altKey || mod) return;
  if (state.step !== 3 && state.step !== 4) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); stepSlide(1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stepSlide(-1); }
  else if (e.key === 'Home') { e.preventDefault(); stepSlide(0, 0); }
  else if (e.key === 'End') { e.preventDefault(); stepSlide(0, state.slides.length - 1); }
});

// PWA install prompt
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  $('btn-install').classList.remove('hidden');
});
$('btn-install').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  $('btn-install').classList.add('hidden');
});

/* Directions d'un projet sauvegardé ou importé : chaque direction retrouve ses propres slides et images ;
 * la direction active est exactement `slides` (anciens projets : leurs images y sont rattachées). */
function restoreDirections(cleanSlides, rawDirs, rawActive) {
  const list = Array.isArray(rawDirs) ? rawDirs.filter(d => d && typeof d === 'object').slice(0, 3) : [];
  let ai = Number.isInteger(rawActive) ? rawActive : 0;
  if (ai < 0 || ai >= list.length) ai = 0;
  const dirs = list.map((d, i) => ({
    ...d,
    slides: i === ai ? cleanSlides : (Array.isArray(d.slides) ? d.slides.slice(0, MAX_IMPORTED_SLIDES).map(normalizeSlide) : [])
  }));
  const mig = migrateProject({ slides: cleanSlides, directions: dirs, activeDirection: ai });
  return { slides: mig.slides, directions: mig.directions, activeDirection: mig.activeDirection };
}

// Restore local state (localStorage + IndexedDB) & sync all UI controls (C-06)
loadProjectState().then(saved => {
  if (userMutatedState) return;
  if (saved && Array.isArray(saved.slides) && saved.slides.length) {
    const cleanSlides = saved.slides.slice(0, MAX_IMPORTED_SLIDES).map(normalizeSlide);
    const cleanDiag = normalizeDiagnostic(saved.diagnostic);
    const restored = restoreDirections(cleanSlides, saved.directions, saved.activeDirection);
    Object.assign(state, saved, {
      slides: restored.slides,
      directions: restored.directions,
      activeDirection: restored.activeDirection,
      fontPair: normalizeFontSettings(saved.fontPair),
      diagnostic: cleanDiag,
      step: 1,
      generating: false,
      exporting: false,
      stopRequested: false
    });
    state.customPalette = normalizePalette(state.customPalette);
    state.brandPalette = normalizePalette(state.brandPalette);
    // Session rechargée : aucune recherche ni génération d'images sans clic de l'utilisateur
    armAutoImages(false);
    clampActive();
    syncControlsFromState();
    renderDaBox();
    updateTabAvailability();
    updateNewProjectButtons();
    if (state.brandPalette) $('btn-brand-clear')?.classList.remove('hidden');
    if (saved.slides.length > MAX_IMPORTED_SLIDES) {
      setStatus('stage1-status', `Projet enregistré de ${saved.slides.length} pages : seules les ${MAX_IMPORTED_SLIDES} premières sont reprises (limite commune).`, 'err');
    }
    if (saved.restoreIncomplete) {
      delete state.restoreIncomplete;
      // Stockage d'images momentanément indisponible : références gardées, nouvelle lecture régulière
      setSaveIndicator(`${saved.restoreIncomplete} image${saved.restoreIncomplete > 1 ? 's' : ''} momentanément illisible${saved.restoreIncomplete > 1 ? 's' : ''} : conservée${saved.restoreIncomplete > 1 ? 's' : ''}, nouvelle lecture en cours`, true);
      let tries = 0;
      const again = () => { retryPendingImages().then(n => { if (!n && hasPendingImages() && ++tries < 6) setTimeout(again, 5000 * tries); }).catch(() => {}); };
      setTimeout(again, 3000);
    }
  }
}).catch(() => {});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

/* ---------- Fichiers importés (photos, PDF, Excel, CSV) : extraction locale, aucune IA ---------- */
initImports({
  getIdea: () => $('idea-input').value,
  setIdea: text => {
    const ta = $('idea-input');
    ta.value = text; state.idea = text; saveLocal();
    // Le brief issu d'un fichier est plus long : la zone s'agrandit (jusqu'à 460 px) pour la relecture
    if (ta.scrollHeight > ta.clientHeight + 2) ta.style.height = `${Math.min(ta.scrollHeight + 6, 460)}px`;
  },
  hasDeck: () => state.slides.length > 0,
  setStatus,
  getLexicon,
  slides: () => state.slides,
  format: () => state.format,
  activeSlide: () => state.slides[state.active],
  activeIndex: () => state.active,
  ensureImageKind: slide => ensureImageKindForSlide(slide),
  insertSlidesNow: dataSlides => {
    if (!dataSlides.length) return 0;
    const before = state.slides.length;
    if (state.directions?.length) {
      syncDirectionSlides();
      state.directions.forEach(d => { d.slides = withDataSlides(d.slides || [], dataSlides, normalizeSlide, d.id || ''); });
      state.slides = state.directions[state.activeDirection]?.slides || state.slides;
    } else {
      state.slides = withDataSlides(state.slides, dataSlides, normalizeSlide);
    }
    markUserMutated();
    saveLocal(true);
    updateTabAvailability();
    if (state.step === 2) renderStoryboard();
    if (state.step === 3) renderStudio(true);
    // Limite commune de pages : seules les slides qui tiennent sont insérées (le reste est signalé)
    return state.slides.length - before;
  },
  afterImageChange: async indices => {
    syncDirectionSlides();
    if (indices.includes(state.active)) await renderStudio(false);
    for (const i of indices) await updateSingleThumb(i);
    saveLocal(true);
  }
}).catch(() => {});


/* =================== V4 : post LinkedIn, retouche, animation, plaquette, marque =================== */
function syncDirectionSlides() {
  if (state.directions?.[state.activeDirection]) state.directions[state.activeDirection].slides = state.slides;
}

// ---- Post LinkedIn (F6)
$('btn-post')?.addEventListener('click', () => {
  if (!state.slides.length) return;
  const post = buildLinkedInPost(state.slides, { tone: state.tone });
  $('post-text').value = post.text;
  $('post-status').classList.add('hidden');
  $('btn-post-gemini').disabled = !getGeminiKey();
  $('btn-post-gemini').title = getGeminiKey() ? '' : 'Ajoutez votre clé Gemini pour cette option';
  $('post-dialog').showModal();
});
$('btn-post-copy')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('post-text').value);
    $('post-status').textContent = 'Texte copié. Collez-le dans LinkedIn avec votre carrousel en PDF.';
  } catch {
    $('post-text').select();
    $('post-status').textContent = 'Sélectionné : copiez avec Ctrl+C (ou appui long sur mobile).';
  }
  $('post-status').classList.remove('hidden');
});
$('btn-post-gemini')?.addEventListener('click', async () => {
  const btn = $('btn-post-gemini');
  btn.disabled = true;
  $('post-status').textContent = 'Gemini rédige une version plus percutante…';
  $('post-status').classList.remove('hidden');
  try {
    const raw = await generatePostWithGemini(state.slides, { tone: state.tone, audience: effectiveAudience() });
    const ok = validateGeminiPost(raw, state.slides);
    if (ok) {
      $('post-text').value = ok.text;
      $('post-status').textContent = 'Version Gemini prête (vérifiée : chiffres, signes et unités présents dans le carrousel).';
    } else {
      $('post-status').textContent = 'La proposition Gemini a été écartée (vide, ou chiffre, signe ou unité absent du carrousel). Version locale conservée.';
    }
  } catch (e) {
    // Vrai motif : clé refusée, quota, requête refusée (code réel) ou réseau
    $('post-status').textContent = `${e?.message || 'Gemini indisponible.'} Version locale conservée.`;
  } finally {
    btn.disabled = false;
  }
});

// ---- Ajouter sur cette slide (texte ou consigne) et retouche en langage naturel (F10)
/** Message sous la barre, avec boutons d'action facultatifs ({ label, icon, primary, onClick }). */
let lastFeedback = null;
function editFeedback(msg, isErr = false, actions = []) {
  lastFeedback = { msg, isErr, actions };
  const el = $('edit-feedback');
  el.textContent = '';
  const t = document.createElement('span');
  t.className = 'fb-text';
  t.textContent = msg;
  el.append(t);
  if (actions.length) {
    const box = document.createElement('span');
    box.className = 'fb-acts';
    for (const a of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-sm ${a.primary ? 'btn-accent' : 'btn-ghost'}`;
      if (a.icon) b.dataset.icon = a.icon;
      b.textContent = a.label;
      b.addEventListener('click', () => { b.disabled = true; a.onClick(); });
      box.append(b);
    }
    el.append(box);
  }
  el.classList.toggle('err-text', isErr);
  el.classList.remove('hidden');
}
function hideEditFeedback() { lastFeedback = null; $('edit-feedback')?.classList.add('hidden'); }

/* Historique global Annuler / Rétablir : état complet du Studio (slides des trois directions, réglages : univers,
 * palette, polices, taille des titres, format, direction et proposition) avant chaque action (40 états au plus).
 * Ctrl+Z / Ctrl+Y (ou Ctrl+Maj+Z) hors champ de saisie ; boutons Annuler et Rétablir dans la barre du Studio. */
const undoHistory = createUndoRedo(40);
let slideTextBusy = false;
let slideTextAbort = null;
let restoringHistory = false;
function deckListsNow() {
  syncDirectionSlides();
  return state.directions?.length ? state.directions.map((d, i) => (i === state.activeDirection ? state.slides : (Array.isArray(d?.slides) ? d.slides : []))) : [state.slides];
}
function updateUndoButton() {
  const u = undoHistory.peekUndo();
  const r = undoHistory.peekRedo();
  for (const id of ['btn-undo']) {
    const b = $(id);
    if (!b) continue;
    b.disabled = !u || slideTextBusy;
    b.title = u ? `Annuler : ${u.label} (Ctrl+Z)` : 'Rien à annuler';
    b.setAttribute('aria-label', u ? `Annuler : ${u.label}` : 'Annuler');
  }
  const rb = $('btn-redo');
  if (rb) {
    rb.disabled = !r || slideTextBusy;
    rb.title = r ? `Rétablir : ${r.label} (Ctrl+Y)` : 'Rien à rétablir';
    rb.setAttribute('aria-label', r ? `Rétablir : ${r.label}` : 'Rétablir');
  }
}
/** État actuel (avant une action), sans l'enregistrer. */
function captureNow(label) {
  syncDirectionSlides();
  return captureState(state, label);
}
/** Enregistre l'état actuel avant une action (libellé affiché dans l'infobulle d'Annuler). */
function pushUndo(label) {
  if (restoringHistory || previewActive()) return;
  closeTypingBurst();
  undoHistory.record(captureNow(label));
  updateUndoButton();
}
/** État pris avant une action asynchrone ou une saisie (édition directe), enregistré une fois validée. */
function recordUndo(snap) {
  if (!snap || restoringHistory) return;
  undoHistory.record(snap);
  updateUndoButton();
}
function dropUndo() { undoHistory.drop(); updateUndoButton(); }
/** Nouveau support (exemple, analyse, projet ouvert) : l'historique du support précédent ne s'applique plus. */
function resetHistoryForNewDeck() {
  closeTypingBurst();
  directEdit?.reset();
  undoHistory.clear();
  updateUndoButton();
}

async function applyHistorySnap(snap, verb) {
  directEdit?.reset();
  // Annuler pendant une génération l'arrête : l'utilisateur en est informé (sinon support à moitié illustré sans explication)
  if (state.generating) setTimeout(() => setStatus('stage3-status', 'Génération des visuels arrêtée par l’annulation : relancez « Générer » pour compléter.', 'err'), 0);
  cancelPreview(false);
  restoringHistory = true;
  try {
    const prevDir = state.activeDirection;
    const r0 = $('studio-frame')?.getBoundingClientRect();
    const res = restoreState(state, snap);
    if (res.directionChanged && state.generating) {
      state.stopRequested = true;
      genAbort?.abort();
      autoGenDeck = '';
    }
    // Annulation : toute requête d'image ou de réécriture en cours sur l'ancien état est abandonnée
    bumpDeckVersion();
    clampActive();
    lastSelectedThumb = -1;
    if (res.directionChanged || prevDir !== state.activeDirection) syncDirectionCardsState();
    syncControlsFromState();
    syncFormatToggle();
    if (res.formatChanged) {
      $('studio-frame')?.classList.toggle('wide', state.format === '16:9');
      animateFrameFormat(r0);
    }
    saveLocal(true);
    await renderStudio(true);
    requestDirectionCardsRefresh();
  } finally {
    restoringHistory = false;
  }
  updateUndoButton();
  editFeedback(`${verb} : ${snap.label}.`);
  setStatus('stage3-status', `${verb} : ${snap.label}.`, 'ok');
}
async function undoLast() {
  if (slideTextBusy) return;
  closeTypingBurst();
  const snap = undoHistory.undo(captureNow(''));
  updateUndoButton();
  if (!snap) { editFeedback('Rien à annuler.'); return; }
  // Le message « … Annuler » de l'action annulée n'a plus lieu d'être (U-08)
  $('studio-toast')?.classList.add('hidden');
  await applyHistorySnap(snap, 'Annulé');
}
async function redoLast() {
  if (slideTextBusy) return;
  closeTypingBurst();
  const snap = undoHistory.redo(captureNow(''));
  updateUndoButton();
  if (!snap) { editFeedback('Rien à rétablir.'); return; }
  await applyHistorySnap(snap, 'Rétabli');
}
$('btn-undo')?.addEventListener('click', undoLast);
$('btn-redo')?.addEventListener('click', redoLast);

/* Saisie dans le panneau Texte : une entrée d'historique par salve de frappe (même champ, pauses < 1,2 s). */
const typingBurst = { key: null, timer: 0 };
function closeTypingBurst() { clearTimeout(typingBurst.timer); typingBurst.key = null; }
function noteTypingBurst(key, label) {
  if (typingBurst.key !== key) {
    closeTypingBurst();
    if (!restoringHistory) { undoHistory.record(captureNow(label)); updateUndoButton(); }
    typingBurst.key = key;
  }
  clearTimeout(typingBurst.timer);
  typingBurst.timer = setTimeout(() => { typingBurst.key = null; }, 1200);
}

/** Portée de la barre : numéro et forme de la slide active, exemple de saisie adapté. */
function syncAddScope(idx, kind) {
  const h = formHint(kind);
  if ($('add-scope')) $('add-scope').textContent = `Slide ${String(idx + 1).padStart(2, '0')} · ${h.label}`;
  if ($('edit-command')) $('edit-command').placeholder = `Ajoutez ${ADD_NOUNS[kind] || 'une phrase'}, une consigne ou une action…`;
  palette?.refresh();
}
/** Bouton + d'une miniature : la barre de commande s'ouvre sur cette slide, curseur dans le champ. */
function focusAddField() {
  openPalette({ scope: 'slide' });
}
function autoGrowCommand() {
  const f = $('edit-command');
  if (!f || f.tagName !== 'TEXTAREA') return;
  f.style.height = 'auto';
  f.style.height = `${Math.min(f.scrollHeight, 132)}px`;
}
const slideTextOf = s => [s?.title, s?.caption, s?.quote, s?.leftCol, s?.rightCol, s?.chartData, ...(s?.pillars || []), ...(s?.cycleSteps || [])].filter(Boolean).join(' ');
const FIELD_NAMES = { title: 'titre', caption: 'conclusion', quote: 'citation', leftCol: 'chiffre 1', rightCol: 'chiffre 2', chartData: 'données', pillars: 'éléments', cycleSteps: 'étapes' };
const fieldsLabel = patch => Object.keys(patch).map(k => FIELD_NAMES[k]).filter(Boolean).join(', ');

/** Applique un résultat (champs de la slide + slides à insérer juste après) : trois directions, sauvegarde, rendu. */
/** Modification acquise : la palette se ferme avant le rendu (la slide redessinée n'est plus recouverte) ;
 *  le message s'affiche ensuite sous la slide. */
function closePaletteForResult() {
  if (palette?.isOpen()) palette.close();
}

async function applySlideResult(idx, r, { closePalette = true } = {}) {
  const s = state.slides[idx];
  if (!s) return { changed: false, inserted: 0 };
  const beforeText = slideTextOf(s);
  const prevTitle = s.title;
  const before = contentSnapshot(s);
  for (const [k, v] of Object.entries(r.patch || {})) {
    if (v === undefined) delete s[k];
    else s[k] = v;
  }
  const patch = contentDiff(before, s);
  // Contenu commun aux trois directions ; forme et visuel restent propres à chacune
  if (Object.keys(patch).length) syncTextToDirections(idx, patch, prevTitle);
  let inserted = 0;
  const wanted = Array.isArray(r.newSlides) ? r.newSlides : [];
  for (const ns of wanted) {
    if (!structuralEditAll({ type: 'insert', at: idx + 1 + inserted, slide: { image: '', visualMetaphor: '', imagePrompt: '', ...ns } })) break;
    inserted++;
  }
  const changed = Object.keys(patch).length > 0 || inserted > 0;
  if (!changed) return { changed: false, inserted: 0 };
  if (inserted) { bumpDeckVersion(); state.active = idx + 1; }
  markUserMutated();
  saveLocal(true);
  if (closePalette) closePaletteForResult();
  if (inserted) await renderStudio(true);
  else {
    await renderStudio(false);
    updateSingleThumb(idx);
    scheduleDirectionCardsRefresh();
  }
  const refreshImage = !!s.image && !NON_IMAGE_KINDS.includes(s.kind) && Object.keys(patch).length > 0 && meaningShift(beforeText, slideTextOf(s)) >= 0.5;
  return { changed, inserted, skipped: wanted.length - inserted, refreshImage, slide: s };
}

/** Résultat local ou Gemini → slide mise à jour et message court (ce qui a changé, annulation, image). */
async function finishSlideText(idx, r, note = '') {
  if (r.propose?.length) {
    const n = r.propose.length;
    editFeedback(`${note}${r.message}`, false, [{
      label: n > 1 ? `Créer ${n} slides après la ${idx + 1}` : `Créer la slide ${idx + 2}`, icon: 'plus', primary: true,
      onClick: async () => {
        if (state.slides[idx] == null) return;
        pushUndo(`nouvelle slide après la ${idx + 1}`);
        const res = await applySlideResult(idx, { patch: {}, newSlides: r.propose }, { closePalette: !r.rest });
        if (!res.changed) { dropUndo(); editFeedback(deckLimitMessage(), true); return; }
        // La fin d'un texte trop long reste dans le champ (jamais perdue en silence)
        $('edit-command').value = r.rest || '';
        autoGrowCommand();
        editFeedback(`${res.inserted > 1 ? `${res.inserted} nouvelles slides créées` : `Nouvelle slide ${idx + 2} créée`} juste après avec votre texte.${r.rest ? ' La fin du texte, qui ne tenait pas, est restée dans le champ.' : ''}${res.skipped ? ` ${deckLimitMessage()}` : ''}`);
        if (palette?.isOpen() && r.rest) palette.refresh();
        else { palette?.close(); toastFromFeedback(); }
      }
    }]);
    return false;
  }
  if (!r.ok) { editFeedback(`${note}${r.message || 'Rien à modifier.'}`, r.error !== false); return false; }
  const res = await applySlideResult(idx, r);
  if (!res.changed) { editFeedback(`${note}${r.message || 'Rien à modifier.'}`, false); return false; }
  const nDirs = state.directions?.length || 1;
  const acts = [];
  if (res.refreshImage) {
    acts.push({ label: 'Refaire l’image', icon: 'refresh-cw', onClick: async () => {
      const i = state.slides.indexOf(res.slide);
      if (i < 0) return;
      state.active = i;
      await renderStudio(false);
      await regenerateSlideImage('');
    } });
  }
  const tail = [nDirs > 1 ? `${nDirs} directions à jour` : '', res.skipped ? deckLimitMessage() : '', res.refreshImage ? 'Le sens a changé : l’image actuelle est gardée.' : ''].filter(Boolean).join(' · ');
  editFeedback(`${note}${r.message}${tail ? ` ${tail}` : ''}`, false, acts);
  return true;
}

const geminiForSlides = () => !!getGeminiKey() && !localAnalysisOnly();
const deckSummaryForAi = () => state.slides.map((s, i) => ({ n: i + 1, kind: s.kind, title: String(s.title || '').replace(/\n/g, ' ').slice(0, 80) }));

/** Gemini réécrit la slide (contenu ou consigne) ; réponse contrôlée, sinon null + motif. */
async function geminiRewrite(idx, text, mode) {
  const slide = state.slides[idx];
  const deck = deckVersion;
  slideTextAbort?.abort();
  const ctl = new AbortController();
  slideTextAbort = ctl;
  try {
    const raw = await rewriteSlideWithGemini(slide, text, { mode, deckTitles: deckSummaryForAi().map(x => x.title), signal: ctl.signal });
    if (deckVersion !== deck || state.slides[idx] !== slide) return { stale: true };
    const v = validateSlideRewrite(raw, slide, { userText: text, deckSlides: state.slides });
    return v.patch ? { patch: v.patch } : { rejected: v.rejected };
  } finally {
    if (slideTextAbort === ctl) slideTextAbort = null;
  }
}

async function runSlideContent(text, idx) {
  const slide = state.slides[idx];
  const local = integrateContent(slide, text);
  let note = '';
  // Gemini réécrit la slide quand elle a encore de la place (un débordement reste géré par les règles locales)
  if (geminiForSlides() && !local.newSlides?.length && !local.propose) {
    editFeedback('Gemini intègre votre texte à cette slide…');
    try {
      const g = await geminiRewrite(idx, text, 'content');
      if (g.stale) { editFeedback('La slide a changé pendant la réécriture : rien n’a été appliqué.', true); return false; }
      if (g.patch) return finishSlideText(idx, { ok: true, patch: g.patch, message: `Gemini a intégré votre texte (${fieldsLabel(g.patch)}).` });
      note = `Proposition Gemini écartée (${g.rejected}) : règles locales appliquées. `;
    } catch (e) {
      if (e?.name === 'AbortError') return false;
      note = `Gemini indisponible (${e?.message || 'erreur'}) : règles locales appliquées. `;
    }
  }
  return finishSlideText(idx, local, note);
}

async function runSlideInstruction(text, idx) {
  const slide = state.slides[idx];
  const ctx = { slideCount: state.slides.length, active: idx };
  // 1. Consignes simples sur cette slide (ajoute, remplace, enlève, raccourcis)
  const local = applyLocalInstruction(slide, text, ctx);
  if (local.handled) return finishSlideText(idx, local);
  // 2. Moteur de retouche existant : la slide visée par défaut est celle-ci
  let { actions, understood } = parseEditCommand(text, ctx);
  if (!understood && geminiForSlides()) {
    if (isDeckLevel(text)) {
      editFeedback('Je demande à Gemini d’interpréter votre consigne…');
      let res;
      try {
        res = await interpretEditWithGemini(text, deckSummaryForAi());
      } catch (e) {
        // Échec de l'appel (clé, quota, réseau) : on le dit, au lieu de « consigne non comprise »
        editFeedback(`Gemini n’a pas pu interpréter la consigne : ${e?.message || 'erreur inconnue'}`, true);
        return false;
      }
      actions = sanitizeActions(res?.actions, state.slides.length);
      understood = actions.length > 0;
    } else {
      editFeedback('Gemini applique votre consigne à cette slide…');
      try {
        const g = await geminiRewrite(idx, text, 'instruction');
        if (g.stale) { editFeedback('La slide a changé pendant la réécriture : rien n’a été appliqué.', true); return false; }
        if (g.patch) return finishSlideText(idx, { ok: true, patch: g.patch, message: `Gemini a appliqué la consigne (${fieldsLabel(g.patch)}).` });
        editFeedback(`Proposition Gemini écartée (${g.rejected}). Rien n’a été modifié.`, true);
      } catch (e) {
        if (e?.name !== 'AbortError') editFeedback(`Gemini n’a pas pu appliquer la consigne : ${e?.message || 'erreur inconnue'}`, true);
      }
      return false;
    }
  }
  if (!understood) {
    editFeedback('Consigne non comprise. Exemples : « raccourcis la conclusion », « remplace agent par assistant », « passe en radar », « ajoute une slide citation après la 2 ». Pour ajouter ce texte tel quel, mettez-le entre guillemets.', true);
    return false;
  }
  const done = await applyEditActions(actions);
  editFeedback(done.length ? `Fait : ${done.join(' · ')}.` : 'Rien à modifier.');
  return done.length > 0;
}

async function applyEditActions(actions) {
  const done = [];
  let structural = false;
  const n = () => state.slides.length;
  for (const a of actions) {
    const idx = (a.slide || 0) - 1;
    const s = state.slides[idx];
    if (a.type === 'setTitle' && s) { const prev = s.title; s.title = a.value; syncTextToDirections(idx, { title: s.title }, prev); done.push(`titre de la slide ${a.slide}`); }
    else if (a.type === 'setCaption' && s) { s.caption = a.value; syncTextToDirections(idx, { caption: s.caption }, s.title); done.push(`conclusion de la slide ${a.slide}`); }
    else if (a.type === 'setKind' && s) {
      s.kind = a.kind;
      if (s.conceptChosen) s.conceptChosen = { ...s.conceptChosen, chosenBy: 'user' };
      done.push(`slide ${a.slide} en ${(SLIDE_KINDS.find(k => k.id === a.kind) || {}).label || a.kind}`);
    } else if (a.type === 'addSlide') {
      const at = Math.min(n(), Math.max(0, a.after || state.active + 1));
      if (n() >= MAX_DECK_SLIDES) { done.push(`aucune slide ajoutée (limite de ${MAX_DECK_SLIDES} pages)`); continue; }
      structuralEditAll({ type: 'insert', at, slide: { kind: a.kind || 'typo', title: a.title || 'Nouvelle idée clé.', caption: a.caption || '', image: '' } });
      state.active = at;
      structural = true;
      done.push(`slide ajoutée en position ${at + 1}`);
    } else if (a.type === 'deleteSlide' && s && n() > 1) {
      structuralEditAll({ type: 'delete', index: idx });
      structural = true;
      done.push(`slide ${a.slide} supprimée`);
    } else if (a.type === 'moveSlide' && state.slides[a.from - 1] && a.to >= 1 && a.to <= n()) {
      structuralEditAll({ type: 'move', from: a.from - 1, to: a.to - 1 });
      state.active = a.to - 1;
      structural = true;
      done.push(`slide ${a.from} déplacée en position ${a.to}`);
    } else if (a.type === 'direction' && state.directions?.[a.index - 1]) {
      await switchDirection(a.index - 1);
      done.push(`direction ${a.index}`);
    } else if (a.type === 'universe') {
      if (a.id === 'marque') { if (state.brandPalette) { applyBrandUniverse(); done.push('univers « Ma marque »'); } }
      else {
        const card = document.querySelector(`#universe-cards [data-universe="${a.id}"]`);
        if (card) { card.click(); done.push(`univers ${a.id}`); }
      }
    } else if (a.type === 'tone') {
      state.tone = a.value;
      done.push(`ton « ${a.value} » (appliqué au post LinkedIn)`);
    }
  }
  if (structural) bumpDeckVersion();
  clampActive();
  syncDirectionSlides();
  markUserMutated();
  saveLocal(true);
  if (done.length) closePaletteForResult();
  await renderStudio(true);
  const imageActions = actions.filter(a => a.type === 'refineImage' && state.slides[a.slide - 1]);
  for (const a of imageActions) {
    state.active = a.slide - 1;
    await renderStudio(false);
    const ok = await regenerateSlideImage(a.instruction || '');
    done.push(ok ? `nouvelle image pour la slide ${a.slide}` : `image de la slide ${a.slide} non modifiée (voir le message d’état)`);
  }
  return done;
}

/* Tout le support : « remplace A par B » sur chaque slide, retouche globale (moteur puis Gemini si autorisé),
 * ou texte à intégrer → nouvelle(s) slide(s) juste après la slide affichée. */
async function runDeckCommand(text) {
  const idx = state.active;
  const kind = classifySlideText(text, { slideCount: state.slides.length, active: idx });
  if (kind === 'instruction') {
    if (/^(?:remplace[rz]?|change[rz]?|modifie[rz]?)\s+.+?\s+(?:par|en)\s+.+$/i.test(text)) {
      const hit = [];
      state.slides.forEach((s, i) => {
        const r = applyLocalInstruction(s, text, { slideCount: state.slides.length, active: i });
        if (!r.handled || !r.ok || !r.patch || /^(Titre|Conclusion|Citation) remplac/.test(r.message || '')) return;
        const prevTitle = s.title;
        const before = contentSnapshot(s);
        Object.assign(s, r.patch);
        const patch = contentDiff(before, s);
        if (Object.keys(patch).length) { syncTextToDirections(i, patch, prevTitle); hit.push(i + 1); }
      });
      if (hit.length) {
        markUserMutated();
        saveLocal(true);
        closePaletteForResult();
        await renderStudio(true);
        editFeedback(`Remplacé sur ${hit.length > 1 ? `${hit.length} slides` : 'la slide'} ${hit.join(', ')}.${state.directions?.length > 1 ? ` ${state.directions.length} directions à jour.` : ''}`);
        return true;
      }
    }
    let { actions, understood } = parseEditCommand(text, { slideCount: state.slides.length, active: idx });
    if (!understood && geminiForSlides()) {
      editFeedback('Je demande à Gemini d’interpréter votre consigne…');
      let res;
      try {
        res = await interpretEditWithGemini(text, deckSummaryForAi());
      } catch (e) {
        editFeedback(`Gemini n’a pas pu interpréter la consigne : ${e?.message || 'erreur inconnue'}`, true);
        return false;
      }
      actions = sanitizeActions(res?.actions, state.slides.length);
      understood = actions.length > 0;
    }
    if (!understood) {
      editFeedback('Consigne non comprise pour tout le support. Exemples : « remplace agent par assistant », « univers magazine », « direction 2 », « ajoute une slide citation après la 3 ».', true);
      return false;
    }
    const done = await applyEditActions(actions);
    editFeedback(done.length ? `Fait : ${done.join(' · ')}.` : 'Rien à modifier.');
    return done.length > 0;
  }
  // Texte : nouvelle(s) slide(s) juste après la slide affichée (3 au plus, la suite reste dans le champ)
  const { slides: made, rest } = splitLongText(text.replace(/^[«“"]\s*|\s*[»”"]$/g, ''));
  if (!made.length) { editFeedback('Rien à ajouter.', true); return false; }
  const res = await applySlideResult(idx, { patch: {}, newSlides: made.map(m => ({ kind: 'typo', ...m })) }, { closePalette: !rest });
  if (!res.changed) { editFeedback(deckLimitMessage(), true); return false; }
  editFeedback(`${res.inserted > 1 ? `${res.inserted} nouvelles slides créées` : `Nouvelle slide ${idx + 2} créée`} après la ${idx + 1} avec votre texte.${rest ? ' La fin du texte, qui ne tenait pas, est restée dans le champ.' : ''}`);
  pendingRest = rest || '';
  return true;
}
let pendingRest = '';

/** Retour d'une modification réussie quand la palette se ferme : message sous la slide, actions proposées, Annuler. */
function toastFromFeedback() {
  const fb = lastFeedback;
  if (!fb || fb.isErr) return;
  showUndoToast(fb.msg, fb.actions);
}

async function runEditCommand() {
  const field = $('edit-command');
  const text = field.value.trim();
  if (!text || !state.slides.length || slideTextBusy) return;
  const idx = state.active;
  const slide = state.slides[idx];
  const deck = palette?.scope() === 'deck';
  const kind = classifySlideText(text, { slideCount: state.slides.length, active: idx });
  if (kind === 'ambiguous' && !deck) {
    editFeedback(`Texte trop court, consigne non comprise : écrivez ${formHint(slide?.kind).example} ou une consigne (« raccourcis la conclusion », « passe en radar »).`, true);
    return;
  }
  const btn = $('btn-apply-edit');
  btn.disabled = true;
  slideTextBusy = true;
  pendingRest = '';
  pushUndo(kind === 'instruction' ? `« ${text.length > 40 ? `${text.slice(0, 38)}…` : text} »` : deck ? `ajout après la slide ${idx + 1}` : `ajout sur la slide ${idx + 1}`);
  let changed = false;
  try {
    if (deck) changed = await runDeckCommand(text);
    else changed = kind === 'instruction' ? await runSlideInstruction(text, idx) : await runSlideContent(text, idx);
    if (changed) { field.value = pendingRest; autoGrowCommand(); }
  } catch (e) {
    editFeedback(e?.message || 'Modification impossible.', true);
  } finally {
    slideTextBusy = false;
    if (!changed) dropUndo();
    btn.disabled = false;
    updateUndoButton();
  }
  // Modification faite : la palette se ferme, le résultat s'affiche sous la slide (Annuler à portée de main)
  if (!palette) return;
  if (palette.isOpen()) {
    if (changed && !pendingRest) { palette.close(); toastFromFeedback(); } else palette.refresh();
  } else if (changed) {
    // Palette fermée pendant la réponse (Échap) : le résultat est quand même signalé
    toastFromFeedback();
  } else if (lastFeedback?.isErr) {
    setStatus('stage3-status', lastFeedback.msg, 'err');
  }
}
// Bouton Appliquer : valide la ligne choisie dans la palette (le texte saisi, par défaut)
$('btn-apply-edit')?.addEventListener('click', () => { if (palette) palette.activate(); else runEditCommand(); });
// Entrée : appliquer · Maj+Entrée : retour à la ligne
$('edit-command')?.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (palette) palette.activate(); else runEditCommand(); }
});
$('edit-command')?.addEventListener('input', autoGrowCommand);

$('btn-mic-edit')?.addEventListener('click', () => {
  if (!isVoiceSupported()) { editFeedback('Dictée non disponible sur ce navigateur : écrivez votre texte ou votre consigne.', true); return; }
  if (editDictation.isActive()) { editDictation.stop(); return; }
  stopAllVoice('edit');
  editDictation.start('');
});

/* ---------- Nouveau projet : remise à zéro complète ---------- */
function hasProjectContent() {
  return state.slides.length > 0 || !!String($('idea-input')?.value || state.idea || '').trim() || !!state.brandPalette || !!state.diagnostic;
}
function updateNewProjectButtons() {
  $('btn-new-project-home')?.classList.toggle('hidden', !hasProjectContent());
}
function openResetDialog() {
  const st = $('reset-status');
  st.classList.add('hidden');
  st.textContent = '';
  $('btn-reset-save').disabled = !state.slides.length;
  $('btn-reset-save').title = state.slides.length ? '' : 'Aucune slide à enregistrer';
  $('reset-dialog').returnValue = '';
  $('reset-dialog').showModal();
  $('btn-reset-cancel').focus();
}
$('btn-new-project')?.addEventListener('click', openResetDialog);
$('btn-new-project-home')?.addEventListener('click', openResetDialog);
$('btn-reset-save')?.addEventListener('click', async () => {
  const st = $('reset-status');
  st.classList.remove('hidden');
  st.textContent = 'Préparation du fichier .json…';
  try {
    const project = buildProjectFile();
    const fit = await fitProjectFile(project, { compress: compressImageDataUrl });
    if (!fit.ok) { st.textContent = fit.error; $('btn-reset-save').disabled = false; return; }
    exportJson(fit.json, project.theme);
    st.textContent = 'Projet enregistré (.json, dans vos téléchargements). Vous pouvez maintenant tout effacer.';
  } catch (e) {
    st.textContent = `Enregistrement impossible : ${e?.message || e}`;
    $('btn-reset-save').disabled = false;
  }
});
$('btn-reset-confirm')?.addEventListener('click', async () => {
  $('btn-reset-confirm').disabled = true;
  try { await resetProject(); } finally { $('btn-reset-confirm').disabled = false; }
  $('reset-dialog').close('reset');
});

let toastTimer = 0;
function showToast(msg) {
  const t = $('app-toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 5000);
}

/** Efface tout le projet ; garde les clés API, l'interface claire ou sombre, la paire de polices et les réglages. */
async function resetProject() {
  resetting = true;
  try {
    stopAllVoice();
    // Saisie sur la slide, aperçu au survol, présentation : fermés avant d'effacer
    directEdit?.reset();
    cancelPreview(false);
    present?.close();
    // Requêtes en cours : génération d'images, préchargement des directions, analyse, réécriture, export
    state.stopRequested = true;
    genAbort?.abort();
    slideTextAbort?.abort();
    analysisAbort?.abort();
    analysisSeq++;
    bumpDeckVersion();
    armAutoImages(false);
    await stopBackgroundImages();
    if (fgRunning) { try { await fgRunning; } catch { /* arrêt */ } }
    clearTimeout(saveTimer);
    saveTimer = null;
    pendingSave = null;
    // Rendus d'arrière-plan en attente (miniatures, aperçus des directions)
    thumbQueue.clear();
    thumbDebounce.forEach(t => clearTimeout(t));
    thumbDebounce.clear();
    dirCardsToken++;
    lastPainted.idx = -1; lastPainted.slides = null;
    lastSelectedThumb = -1;
    // Aperçus d'animation et dialogues ouverts
    revokeAnimPreview();
    ['post-dialog', 'anim-dialog'].forEach(id => { if ($(id)?.open) $(id).close(); });
    // État du projet : valeurs d'un projet vierge, préférences conservées
    const keep = { fontPair: state.fontPair, voiceReadout: state.voiceReadout };
    for (const k of Object.keys(state)) if (!(k in INITIAL_STATE)) delete state[k];
    Object.assign(state, JSON.parse(JSON.stringify(INITIAL_STATE)), keep, { slides: [], directions: [], diagnostic: null, step: 1 });
    undoHistory.clear();
    closeTypingBurst();
    formatShown = '';
    updateUndoButton();
    slideTextBusy = false;
    // Stockage : projet (localStorage), images (IndexedDB), fichiers importés (IndexedDB)
    await clearProjectState();
    await resetImports();
    // Caches de rendu
    clearImgCache();
    clearDiagramCache();
    genPlanCache.clear();
    fontFallbackShown.clear();
    autoGenDeck = '';
    // Interface : écran Brief vierge
    $('idea-input').value = '';
    $('idea-input').style.height = '';
    $('author-input').value = '';
    ['edit-command', 'post-text', 'humor-setup', 'humor-twist', 'humor-punch', 'refine-input', 'ov-query', 'img-refine-input'].forEach(id => { if ($(id)) $(id).value = ''; });
    autoGrowCommand();
    $('thumbs').innerHTML = '';
    $('sb-list').innerHTML = '';
    if ($('direction-cards')) $('direction-cards').innerHTML = '';
    const cv = $('slide-canvas');
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    palette?.close({ restoreFocus: false });
    hideEditFeedback();
    hidePhotoPicker();
    ['stage2-status', 'stage3-status', 'coach-status'].forEach(id => $(id)?.classList.add('hidden'));
    $('btn-brand-clear')?.classList.add('hidden');
    setSaveIndicator('');
    coachTranscript = '';
    coachSession = null; lastInterruptedCoachSession = null; activeCoachReport = null; activeCoachGeminiAdvice = null;
    coachGeminiAbort?.abort(); showCoachLive();
    if ($('coach-transcript')) $('coach-transcript').textContent = '';
    syncControlsFromState();
    renderDaBox();
    updateTabAvailability();
    state.stopRequested = false;
    state.generating = false;
    busyChanged();
    goStep(1);
    updateNewProjectButtons();
    const msg = 'Nouveau projet : tout a été effacé. Vos clés et préférences sont conservées.';
    setStatus('stage1-status', msg, 'ok');
    showToast(msg);
    $('idea-input').focus({ preventScroll: true });
  } finally {
    resetting = false;
  }
}

// ---- Animation et GIF (F7, F8)
let animMode = 'slide';
let animBusy = false;
$('anim-mode-pills')?.addEventListener('click', e => {
  const b = e.target.closest('.pill');
  if (!b) return;
  animMode = b.dataset.val;
  $('anim-mode-pills').querySelectorAll('.pill').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  $('anim-slide-fields').classList.toggle('hidden', animMode !== 'slide');
  $('anim-humor-fields').classList.toggle('hidden', animMode !== 'humor');
});
$('btn-anim')?.addEventListener('click', () => {
  if (!state.slides.length) return;
  const s = state.slides[state.active];
  if (!$('humor-setup').value && s) $('humor-setup').value = String(s.title || '').replace(/\n/g, ' ').slice(0, 90);
  $('anim-status').classList.add('hidden');
  $('anim-dialog').showModal();
  // Libellé du bouton vidéo selon le format que ce navigateur produit réellement (MP4 ou WebM)
  import('./animation.js').then(m => {
    const fmt = m.videoFormatLabel();
    const b = $('btn-anim-video');
    if (!b) return;
    b.textContent = fmt ? `Vidéo ${fmt}` : 'Vidéo indisponible';
    b.disabled = !fmt;
  }).catch(() => {});
});

let lastAnimPreviewUrl = '';
function revokeAnimPreview() {
  if (!lastAnimPreviewUrl) return;
  const prev = lastAnimPreviewUrl;
  lastAnimPreviewUrl = '';
  const img = $('anim-preview');
  if (img && img.src === prev) { img.removeAttribute('src'); img.classList.add('hidden'); }
  // Laisse le temps au téléchargement déjà lancé de lire le blob
  setTimeout(() => URL.revokeObjectURL(prev), 1000);
}
$('anim-dialog')?.addEventListener('close', revokeAnimPreview);

function animStatus(msg) {
  $('anim-status').textContent = msg;
  $('anim-status').classList.remove('hidden');
}

async function runAnimationExport(kind) {
  if (animBusy) return;
  if (animMode !== 'humor' && !confirmExportData(state.slides.slice(state.active, state.active + 1))) return;
  animBusy = true;
  try {
    await runAnimationExportInner(kind);
  } finally {
    animBusy = false;
  }
}

async function runAnimationExportInner(kind) {
  const animModule = await import('./animation.js');
  const m = meta();
  const s = state.slides[state.active];
  let renderer;
  let delayMs;
  let baseName;
  if (animMode === 'humor') {
    const beats = normalizeHumorBeats({ setup: $('humor-setup').value, twist: $('humor-twist').value, punch: $('humor-punch').value });
    if (!beats) { animStatus('Renseignez au moins deux temps (situation et chute).'); return; }
    renderer = onFrame => animModule.renderHumorAnimation({ beats, meta: m, fps: 12, forGif: kind === 'gif', onFrame });
    delayMs = 83;
    baseName = 'gif-humour';
  } else {
    if (!s) return;
    const preset = $('anim-preset').value;
    const durationSec = Number($('anim-duration').value) || 4;
    const fps = kind === 'gif' ? 12 : 30;
    renderer = onFrame => animModule.renderSlideAnimation({ slide: s, index: state.active, total: state.slides.length, meta: m, preset, durationSec, fps, forGif: kind === 'gif', onFrame });
    delayMs = Math.round(1000 / fps);
    baseName = `slide-${state.active + 1}-animee`;
  }
  ['btn-anim-gif', 'btn-anim-video'].forEach(id => { $(id).disabled = true; });
  try {
    animStatus(kind === 'gif' ? 'Création du GIF…' : 'Enregistrement de la vidéo (durée réelle de l’animation)…');
    const onProgress = p => animStatus(`${kind === 'gif' ? 'GIF' : 'Vidéo'} : ${Math.round(p * 100)} %`);
    const out = kind === 'gif'
      ? await animModule.encodeGif(renderer, { delayMs, onProgress })
      : await animModule.encodeVideo(renderer, { delayMs, onProgress });
    const ext = kind === 'gif' ? 'gif' : out.ext;
    const url = URL.createObjectURL(out.blob);
    if (kind === 'gif') {
      // L'aperçu précédent est libéré avant d'afficher le nouveau
      revokeAnimPreview();
      lastAnimPreviewUrl = url;
      $('anim-preview').src = url;
      $('anim-preview').classList.remove('hidden');
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { if (kind !== 'gif') URL.revokeObjectURL(url); }, 8000);
    animStatus(`${ext.toUpperCase()} téléchargé : ${out.width} × ${out.height}, ${(out.blob.size / 1048576).toFixed(1)} Mo, ${out.frames} images${kind === 'gif' ? ', en boucle' : ''}.`);
  } catch (e) {
    animStatus(e.message || 'Export impossible.');
  } finally {
    ['btn-anim-gif', 'btn-anim-video'].forEach(id => { $(id).disabled = false; });
  }
}
$('btn-anim-gif')?.addEventListener('click', () => runAnimationExport('gif'));
$('btn-anim-video')?.addEventListener('click', () => runAnimationExport('video'));

// ---- Plaquette A4 (F9)
$('btn-brochure')?.addEventListener('click', async () => {
  if (!state.slides.length || state.exporting) return;
  if (!confirmExportData()) return;
  const snap = exportSnapshot();
  if (!(await confirmExportFonts(snap.meta.fontPair))) return;
  if (state.exporting) return;
  state.exporting = true; busyChanged();
  $('btn-brochure').disabled = true;
  setStatus('stage3-status', 'Création de la plaquette A4 recto-verso…');
  try {
    const { exportBrochurePdf } = await import('./brochure.js');
    await exportBrochurePdf(snap.deck, snap.meta);
    setStatus('stage3-status', 'Plaquette A4 recto-verso téléchargée (PDF).', 'ok');
  } catch (e) {
    setStatus('stage3-status', 'Erreur plaquette : ' + e.message, 'err');
  } finally {
    state.exporting = false; busyChanged();
    $('btn-brochure').disabled = false;
  }
});

// ---- Ma marque (F11)
function applyBrandUniverse() {
  if (!state.brandPalette) return;
  state.universeId = 'marque';
  state.themeId = 'pure';
  state.customPalette = state.brandPalette;
  state.visualStyle = 'editorial';
  state.fontStyle = 'modern';
  state.bgTexture = 'solid';
  state.corners = 'balanced';
  state.titleAlign = 'left';
  syncUniverseCards();
  syncThemePills();
  syncVStylePills();
  syncDesignPills();
  $('btn-brand-clear')?.classList.remove('hidden');
}

$('btn-brand-logo')?.addEventListener('click', () => $('file-logo').click());
$('file-logo')?.addEventListener('change', e => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 5 * 1024 * 1024) { setStatus('stage3-status', 'Logo trop lourd (5 Mo maximum).', 'err'); return; }
  const r = new FileReader();
  r.onload = () => {
    const tooBig = checkDataUrlLimits(r.result);
    if (tooBig) { setStatus('stage3-status', tooBig, 'err'); return; }
    const im = new Image();
    im.onload = async () => {
      const k = Math.min(1, 400 / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round((im.naturalWidth || 400) * k));
      cv.height = Math.max(1, Math.round((im.naturalHeight || 120) * k));
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(im, 0, 0, cv.width, cv.height);
      let colors;
      try {
        colors = extractDominantColors(ctx.getImageData(0, 0, cv.width, cv.height).data);
      } catch {
        setStatus('stage3-status', 'Ce logo ne peut pas être analysé (fichier SVG protégé) : exportez-le en PNG.', 'err');
        return;
      }
      const pal = buildBrandPalette(colors);
      if (!pal) { setStatus('stage3-status', 'Aucune couleur exploitable dans ce logo (uniquement blanc, noir ou transparent). Univers actuel conservé.', 'err'); return; }
      state.brandLogo = cv.toDataURL('image/png');
      state.brandPalette = brandToThemePalette(pal);
      applyBrandUniverse();
      saveLocal(true);
      await renderStudio(true);
      setStatus('stage3-status', `Univers « Ma marque » créé : accent ${pal.accent}, texte ${pal.ink}, logo en signature.`, 'ok');
    };
    im.onerror = () => setStatus('stage3-status', 'Image de logo illisible.', 'err');
    im.src = r.result;
  };
  r.readAsDataURL(f);
});
$('btn-brand-clear')?.addEventListener('click', () => {
  state.brandLogo = '';
  state.brandPalette = null;
  $('btn-brand-clear').classList.add('hidden');
  document.querySelector('#universe-cards [data-universe="executif"]')?.click();
});
if (state.brandPalette) $('btn-brand-clear')?.classList.remove('hidden');


/* =================== Interface PC : états de chargement, panneau, accueil =================== */
// États « occupé » : cadre de la slide et miniatures en cours de génération, export en cours.
function syncBusyUI() {
  const cur = state.slides[state.active];
  $('studio-frame')?.classList.toggle('is-loading', !!cur?.loading);
  const thumbs = $('thumbs')?.children || [];
  for (let i = 0; i < thumbs.length; i++) thumbs[i].classList.toggle('is-loading', !!state.slides[i]?.loading);
  document.body.classList.toggle('is-generating', !!state.generating);
  document.body.classList.toggle('is-exporting', !!state.exporting);
}


$('stage3-status')?.addEventListener('click', () => $('stage3-status').classList.add('hidden'));

// Panneau d'outils : vrais onglets. Seule la section active est affichée (bascule immédiate, sans défilement) ;
// chaque onglet retrouve sa position de défilement.
const inspScrollMemo = {};
function showInspTab(id) {
  const tabs = $('insp-tabs');
  const scroller = $('insp-scroll');
  if (!tabs || !$(id)) return;
  const cur = tabs.querySelector('.insp-tab.active')?.dataset.target;
  if (cur === id) return;
  if (cur && scroller) inspScrollMemo[cur] = scroller.scrollTop;
  tabs.querySelectorAll('.insp-tab').forEach(t => {
    const on = t.dataset.target === id;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  scroller?.querySelectorAll('.insp-sec').forEach(sec => sec.classList.toggle('is-active', sec.id === id));
  if (scroller) scroller.scrollTop = inspScrollMemo[id] || 0;
}
(() => {
  const tabs = $('insp-tabs');
  if (!tabs) return;
  tabs.querySelectorAll('.insp-tab').forEach(t => { t.tabIndex = t.classList.contains('active') ? 0 : -1; });
  tabs.addEventListener('click', e => {
    const t = e.target.closest('.insp-tab');
    if (t) showInspTab(t.dataset.target);
  });
  // Clavier (motif ARIA des onglets) : flèches gauche / droite, Début, Fin
  tabs.addEventListener('keydown', e => {
    const list = [...tabs.querySelectorAll('.insp-tab')];
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    let j = -1;
    if (e.key === 'ArrowRight') j = (i + 1) % list.length;
    else if (e.key === 'ArrowLeft') j = (i - 1 + list.length) % list.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = list.length - 1;
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    list[j].focus();
    showInspTab(list[j].dataset.target);
  });
})();

// Accueil : exemples cliquables
$('brief-examples')?.addEventListener('click', e => {
  const b = e.target.closest('[data-example]');
  if (!b) return;
  const el = $('idea-input');
  el.value = b.dataset.example;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
  el.setSelectionRange(el.value.length, el.value.length);
});

// Accueil : trois slides rendues par le vrai moteur (univers Exécutif sobre, sans photo)
async function renderHeroShowcase() {
  const box = $('hero-showcase');
  if (!box || box.childElementCount) return;
  const deck = [
    { kind: 'typo', title: 'Un chatbot répond.\nUn agent agit.', caption: 'Comment fonctionne un agent IA, expliqué en sept pages.', narrativeRole: 'Accroche' },
    { kind: 'pillars', title: 'Un agent ne répond pas. Il agit.', caption: 'Quatre capacités qui changent la nature du travail.', pillars: ['Percevoir | Lit le contexte et les données', 'Planifier | Découpe l’objectif en étapes', 'Agir | Exécute dans vos outils', 'Apprendre | Mesure et ajuste'] },
    { kind: 'metrics', title: 'Ce que ça vous rapporte.', caption: 'Trente minutes gagnées chaque jour sur les e-mails.', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent' }
  ];
  const m = { format: '4:5', author: 'Studio Exécutif', theme: 'Agents IA', tagline: '', universeId: 'executif', themeId: 'executif', visualStyle: 'editorial', fontStyle: 'serif-exec', bgTexture: 'solid', corners: 'sharp', titleAlign: 'left', scale: 0.5 };
  const order = [0, 1, 2];
  for (const i of order) {
    const c = document.createElement('canvas');
    c.className = `sc-${i + 1}`;
    try { await renderSlideToCanvas(c, deck[i], i, 7, m); } catch { continue; }
    box.append(c);
    setTimeout(() => c.classList.add('in'), 80 + i * 160);
  }
}
setTimeout(() => { renderHeroShowcase().catch(() => {}); }, 120);


/* =================== Polices : paire titre + texte, taille et graisse des titres =================== */
const WEIGHT_LABELS = { light: 'Fine', normal: 'Normale', bold: 'Affirmée' };

function renderFontPicker() {
  const grid = $('font-pair-grid');
  if (!grid || grid.childElementCount) return;
  for (const p of FONT_PAIRS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fontpair-card';
    b.dataset.pair = p.id;
    b.setAttribute('aria-pressed', 'false');
    b.title = `${p.note} · licence SIL OFL 1.1`;
    const aa = document.createElement('span');
    aa.className = 'fontpair-aa';
    aa.textContent = 'Aa';
    const name = document.createElement('span');
    name.className = 'fontpair-name';
    name.textContent = p.label;
    const note = document.createElement('small');
    note.className = 'fontpair-note';
    note.textContent = p.note;
    // Aperçu dans la police elle-même (style posé en JavaScript : compatible avec la CSP)
    const fam = `"${p.display.family}", ${p.display.serif ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
    aa.style.fontFamily = fam;
    aa.style.fontWeight = String(p.display.levels.normal);
    name.style.fontFamily = fam;
    name.style.fontWeight = String(p.display.levels.normal);
    b.append(aa, name, note);
    grid.append(b);
  }
  loadPreviewFonts().catch(() => {});
  syncFontControls();
}

function syncFontControls() {
  const f = normalizeFontSettings(state.fontPair);
  $('font-pair-grid')?.querySelectorAll('.fontpair-card').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pair === f.id)));
  const range = $('font-title-scale');
  if (range) range.value = String(Math.round(f.titleScale * 100));
  const out = $('font-title-scale-val');
  if (out) out.textContent = `${Math.round(f.titleScale * 100)} %`;
  const levels = availableWeightLevels(f.id);
  $('font-weight-pills')?.querySelectorAll('.shape-pill').forEach(b => {
    const ok = levels.includes(b.dataset.weight);
    b.disabled = !ok;
    b.title = ok ? '' : 'Cette police n’existe qu’en une seule graisse';
    b.setAttribute('aria-pressed', String(b.dataset.weight === (ok ? f.weight : 'normal') && (ok || b.dataset.weight === 'normal')));
  });
}

let fontApplyToken = 0;
async function applyFontSettings(patch, label = '') {
  const next = normalizeFontSettings({ ...normalizeFontSettings(state.fontPair), ...patch });
  if (!availableWeightLevels(next.id).includes(next.weight)) next.weight = 'normal';
  state.fontPair = next;
  syncFontControls();
  const tok = ++fontApplyToken;
  try { await ensureFontsLoaded(next); } catch { /* polices de repli */ }
  if (tok !== fontApplyToken) return;
  saveLocal();
  if (state.slides.length) await renderStudio(true);
  if (label) setStatus('stage3-status', label, 'ok');
}

$('font-pair-grid')?.addEventListener('click', e => {
  const b = e.target.closest('.fontpair-card');
  if (!b) return;
  const p = getFontPair(b.dataset.pair);
  cancelPreview(false);
  if (normalizeFontSettings(state.fontPair).id !== p.id) pushUndo('changement de police');
  applyFontSettings({ id: p.id }, `Police « ${p.label} » appliquée (${p.note}) sur tout le support.`);
});

/* Curseur « taille des titres » : la slide suit le curseur à chaque frame ; miniatures, aperçus et
 * sauvegarde une seule fois, 250 ms après la fin du geste. */
let scaleGestureTimer = 0;
function onTitleScaleInput(e) {
  const v = Number(e.target.value) / 100;
  // Un seul état d'historique par geste sur le curseur
  if (!scaleGestureTimer && e.type === 'input') pushUndo('taille des titres');
  if ($('font-title-scale-val')) $('font-title-scale-val').textContent = `${Math.round(v * 100)} %`;
  state.fontPair = normalizeFontSettings({ ...normalizeFontSettings(state.fontPair), titleScale: v });
  fontApplyToken++;
  if (state.step === 3 && state.slides.length) paintSlideLive();
  clearTimeout(scaleGestureTimer);
  scaleGestureTimer = setTimeout(() => {
    scaleGestureTimer = 0;
    saveLocal();
    if (state.step === 3 && state.slides.length) { queueThumbs(); requestDirectionCardsRefresh(); }
  }, 250);
}
$('font-title-scale')?.addEventListener('input', onTitleScaleInput);
$('font-title-scale')?.addEventListener('change', onTitleScaleInput);

// Paires de polices préchargées (graisse par défaut) dès que l'onglet Univers est ouvert : un clic sur une carte
// peint la slide à la frame suivante, sans attendre le téléchargement des fichiers.
let fontPreloadStarted = false;
function preloadFontPairs() {
  if (fontPreloadStarted) return;
  fontPreloadStarted = true;
  const ids = FONT_PAIRS.map(p => p.id);
  const step = () => {
    const id = ids.shift();
    if (!id) return;
    idle(() => { ensureFontsLoaded({ id }).catch(() => {}).finally(step); });
  };
  step();
}
$('insp-tabs')?.addEventListener('click', e => { if (e.target.closest('.insp-tab[data-target="sec-univers"]')) preloadFontPairs(); });
$('font-weight-pills')?.addEventListener('click', e => {
  const b = e.target.closest('.shape-pill');
  if (!b || b.disabled) return;
  pushUndo('graisse des titres');
  applyFontSettings({ weight: b.dataset.weight }, `Graisse des titres : ${WEIGHT_LABELS[b.dataset.weight] || b.dataset.weight}.`);
});
renderFontPicker();
ensureFontsLoaded(state.fontPair).catch(() => {});


/* =================== Temps 2 : manipulation directe dans le Studio =================== */

// ---- Message annulable sous la slide (opérations du rail, suppression)
let studioToastTimer = 0;
function showUndoToast(msg, actions = []) {
  const t = $('studio-toast');
  if (!t) return;
  t.querySelector('.st-msg').textContent = msg;
  t.title = msg;
  // Actions proposées avec le message (ex. « Refaire l'image »), avant Annuler
  const box = t.querySelector('.st-acts');
  box.textContent = '';
  for (const a of actions || []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-quiet btn-sm';
    if (a.icon) b.dataset.icon = a.icon;
    b.textContent = a.label;
    b.addEventListener('click', () => { t.classList.add('hidden'); a.onClick(); });
    box.append(b);
  }
  t.classList.remove('hidden');
  clearTimeout(studioToastTimer);
  studioToastTimer = setTimeout(() => t.classList.add('hidden'), actions?.length ? 9000 : 6000);
}
$('btn-toast-undo')?.addEventListener('click', () => { $('studio-toast')?.classList.add('hidden'); undoLast(); });

// ---- Format 4:5 / 16:9 sans quitter le Studio
function syncFormatToggle() {
  if (formatShown === state.format) return;
  formatShown = state.format;
  $('fmt-toggle')?.querySelectorAll('[data-format]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.format === state.format)));
  $('pills-format')?.querySelectorAll('.pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === state.format)));
}
/** Transition douce du cadre : sa taille passe de l'ancien au nouveau format (contenu recadré, jamais déformé). */
function animateFrameFormat(r0) {
  const frame = $('studio-frame');
  if (!frame?.animate || !r0 || !r0.width || reducedMotion?.matches) return;
  const r1 = frame.getBoundingClientRect();
  if (!r1.width || (Math.abs(r1.width - r0.width) < 1 && Math.abs(r1.height - r0.height) < 1)) return;
  frame.getAnimations?.().forEach(a => a.cancel());
  frame.classList.add('fmt-morph');
  const a = frame.animate([
    { width: `${r0.width}px`, height: `${r0.height}px` },
    { width: `${r1.width}px`, height: `${r1.height}px` }
  ], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
  const end = () => frame.classList.remove('fmt-morph');
  a.onfinish = end;
  a.oncancel = end;
}
async function setStudioFormat(fmt) {
  if ((fmt !== '4:5' && fmt !== '16:9') || fmt === state.format || !state.slides.length) return;
  directEdit?.reset();
  cancelPreview(false);
  pushUndo('changement de format');
  const frame = $('studio-frame');
  const r0 = frame.getBoundingClientRect();
  state.format = fmt;
  syncFormatToggle();
  frame.classList.toggle('wide', fmt === '16:9');
  animateFrameFormat(r0);
  saveLocal();
  await renderStudio(true);
  setStatus('stage3-status', fmt === '16:9' ? 'Format 16:9 (présentation) appliqué à tout le support.' : 'Format 4:5 (carrousel LinkedIn) appliqué à tout le support.', 'ok');
}
$('fmt-toggle')?.addEventListener('click', e => {
  const b = e.target.closest('[data-format]');
  if (b) setStudioFormat(b.dataset.format);
});

// ---- Aperçu au survol : Univers, Police, Proposition A/B/C (slide affichée seulement, rien n'est enregistré)
function previewActive() { return !!previewState?.active; }
function cancelPreview(repaint = true) {
  if (!previewState) return;
  clearTimeout(previewState.timer);
  const was = previewState.active;
  previewState = null;
  $('studio-frame')?.classList.remove('is-preview');
  if (was && repaint && state.step === 3 && state.slides[state.active]) paintSlideLive();
}
async function runPreview(kind, payload, key) {
  if (previewState?.key !== key || state.step !== 3 || directEdit?.isEditing()) return;
  const idx = state.active;
  const s = state.slides[idx];
  if (!s) return;
  let m = { ...meta(), scale: liveScale() };
  let slide = s;
  if (kind === 'univers') {
    const u = getUniverse(payload);
    if (!u || u.id === state.universeId) { cancelPreview(); return; }
    m = { ...m, universeId: u.id, themeId: u.themeId, customPalette: null, visualStyle: u.visualStyle, fontStyle: u.fontStyle, bgTexture: u.bgTexture, corners: u.corners, titleAlign: u.titleAlign, brandLogo: '' };
  } else if (kind === 'police') {
    const cur = normalizeFontSettings(state.fontPair);
    if (getFontPair(payload).id === cur.id) { cancelPreview(); return; }
    m.fontPair = normalizeFontSettings({ ...cur, id: getFontPair(payload).id });
    if (!availableWeightLevels(m.fontPair.id).includes(m.fontPair.weight)) m.fontPair.weight = 'normal';
  } else if (kind === 'proposition') {
    const ci = Number(payload);
    const c = s.concepts?.[ci];
    if (!c || (s.conceptChosen?.index ?? 0) === ci) { cancelPreview(); return; }
    slide = { ...s, kind: familyToKind(c.family, s), conceptChosen: { index: ci, chosenBy: 'user' } };
  } else return;
  previewState.active = true;
  $('studio-frame').classList.add('is-preview');
  await renderSlideToCanvas($('slide-canvas'), slide, idx, state.slides.length, m);
}
function bindHoverPreview(containerId, selector, kind, attr) {
  const box = $(containerId);
  if (!box) return;
  let leaveTimer = 0;
  box.addEventListener('pointerover', e => {
    const card = e.target.closest(selector);
    if (!card || !box.contains(card) || e.pointerType === 'touch') return;
    clearTimeout(leaveTimer);
    const payload = card.dataset[attr];
    const key = `${kind}:${payload}`;
    if (previewState?.key === key) return;
    clearTimeout(previewState?.timer);
    previewState = { key, active: previewState?.active || false, timer: setTimeout(() => runPreview(kind, payload, key), 60) };
  });
  box.addEventListener('pointerout', e => {
    if (!e.target.closest(selector)) return;
    const to = e.relatedTarget;
    if (to && box.contains(to) && to.closest?.(selector)) return;
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => cancelPreview(true), 90);
  });
}
bindHoverPreview('universe-cards', '.ver-card', 'univers', 'universe');
bindHoverPreview('font-pair-grid', '.fontpair-card', 'police', 'pair');
bindHoverPreview('concept-cards', '.concept-card', 'proposition', 'cidx');

// ---- Rail : réordonner, ajouter, dupliquer, supprimer (les trois directions, limite commune de pages)
const RAIL_LABELS = { move: 'déplacement de slide', insert: 'nouvelle slide', duplicate: 'duplication de slide', delete: 'suppression de slide' };
function blankSlide(kind = 'typo') {
  return blankSlideOf(kind, { imagePrompt: STYLE_PROMPTS[state.imageStyle] || '' });
}
function copyThumbPixels(from, to) {
  const a = from?.querySelector('canvas');
  const b = to?.querySelector('canvas');
  if (!a || !b || !a.width) return;
  b.width = a.width;
  b.height = a.height;
  try { b.getContext('2d').drawImage(a, 0, 0); } catch { /* redessinée en arrière-plan */ }
}
async function railApply(op) {
  const n = state.slides.length;
  if (!n || state.step !== 3) return false;
  if ((op.type === 'insert' || op.type === 'duplicate') && n >= MAX_DECK_SLIDES) {
    setStatus('stage3-status', deckLimitMessage(), 'err');
    return false;
  }
  if (op.type === 'delete' && (n <= 1 || op.index < 0 || op.index >= n)) {
    if (n <= 1) setStatus('stage3-status', 'Un support garde au moins une slide.', 'err');
    return false;
  }
  if (op.type === 'move' && (op.from === op.to || op.from < 0 || op.from >= n || op.to < 0 || op.to >= n)) return false;
  if (op.type === 'duplicate' && (op.index < 0 || op.index >= n)) return false;
  directEdit?.reset();
  pushUndo(RAIL_LABELS[op.type]);
  const at = op.type === 'insert' ? Math.max(0, Math.min(n, op.at)) : 0;
  const dirOp = op.type === 'insert' ? { type: 'insert', at, slide: blankSlide(op.kind || 'typo') } : op;
  if (!structuralEditAll(dirOp)) { dropUndo(); return false; }
  bumpDeckVersion();
  // Rail mis à jour en place (aucune miniature détruite puis recréée) ; numéros et rendus suivent en arrière-plan
  const root = $('thumbs');
  if (op.type === 'move') {
    const b = root.children[op.from];
    const ref = root.children[op.to > op.from ? op.to + 1 : op.to] || null;
    if (b) root.insertBefore(b, ref);
  } else if (op.type === 'insert') {
    root.insertBefore(makeThumbButton(), root.children[at] || null);
  } else if (op.type === 'duplicate') {
    const src = root.children[op.index];
    const nb = makeThumbButton();
    root.insertBefore(nb, src ? src.nextSibling : null);
    copyThumbPixels(src, nb);
  } else if (op.type === 'delete') {
    root.children[op.index]?.remove();
  }
  const a = state.active;
  if (op.type === 'move') state.active = a === op.from ? op.to : (op.from < a && op.to >= a ? a - 1 : (op.from > a && op.to <= a ? a + 1 : a));
  else if (op.type === 'insert') state.active = at;
  else if (op.type === 'duplicate') state.active = op.index + 1;
  else if (op.type === 'delete') state.active = a > op.index ? a - 1 : Math.min(a, state.slides.length - 1);
  clampActive();
  lastSelectedThumb = -1;
  hidePhotoPicker();
  await renderStudio(false);
  queueThumbs();
  requestDirectionCardsRefresh();
  saveLocal();
  const dirs = state.directions?.length > 1 ? ` (${state.directions.length} directions)` : '';
  const msg = op.type === 'move' ? `Slide ${op.from + 1} déplacée en position ${op.to + 1}${dirs}.`
    : op.type === 'insert' ? `Nouvelle slide en position ${at + 1}${dirs}.`
      : op.type === 'duplicate' ? `Slide ${op.index + 1} dupliquée${dirs}.`
        : `Slide ${op.index + 1} supprimée${dirs}.`;
  showUndoToast(msg);
  // Nouvelle slide : son titre est aussitôt modifiable sur la slide, et sa forme se choisit en un clic à côté
  if (op.type === 'insert') {
    directEdit?.start('title');
    if (!op.kind) try { optimUI?.showStrip(at); } catch { /* initialisation en cours */ }
  }
  return true;
}

// ---- Initialisation : édition directe, rail, présentation
directEdit = initDirectEdit({
  undo: () => undoLast(),
  state,
  canvas: $('slide-canvas'),
  frame: $('studio-frame'),
  isActive: () => state.step === 3 && !!state.slides[state.active] && !previewActive(),
  capture: label => captureNow(label),
  snapshotContent: slide => contentSnapshot(slide),
  canGrab: slide => !!slide?.image && !NON_IMAGE_KINDS.includes(slide.kind),
  onLive(slide, idx, before) {
    if (state.slides[idx] !== slide) return;
    if (before) {
      const patch = contentDiff(before, slide);
      if (Object.keys(patch).length) syncTextToDirections(idx, patch, before.title ?? slide.title);
    }
    if (state.active === idx) {
      // Panneau Texte aligné sur la slide (sans voler le focus)
      $('edit-title').value = slide.title || '';
      $('edit-caption').value = slide.caption || '';
      $('edit-left').value = slide.leftCol || '';
      $('edit-right').value = slide.rightCol || '';
      syncSlideEditors(slide);
    }
    paintSlideLive();
  },
  onCommit(snap, slide, idx) {
    if (snap) recordUndo(snap);
    if (state.slides[idx] === slide) {
      renderMissingBox(slide);
      queueThumbLater(idx, 60);
      paintMain(slide, idx, state.slides.length, meta());
      saveLocal();
    }
  },
  onCancel(slide, idx, before) {
    if (before && state.slides[idx] === slide) {
      const patch = contentDiff(before, slide);
      if (Object.keys(patch).length) syncTextToDirections(idx, patch, before.title ?? slide.title);
      $('edit-title').value = slide.title || '';
      $('edit-caption').value = slide.caption || '';
      syncSlideEditors(slide);
    }
    if (state.slides[idx] === slide) paintMain(slide, idx, state.slides.length, meta());
  }
});
// Le recadrage d'une photo ne démarre pas sur une zone de texte
$('slide-canvas')?.addEventListener('pointerdown', ev => { if (directEdit?.hitAt(ev)) ev.stopImmediatePropagation(); }, true);

railOps = initRailOps({
  root: $('thumbs'),
  rail: document.querySelector('.rail'),
  addBottom: $('btn-rail-add'),
  count: () => state.slides.length,
  active: () => state.active,
  isActive: () => state.step === 3 && state.slides.length > 0,
  apply: op => railApply(op)
});

/* ---- Optimisation : slide affichée, tout le support, insertion par forme ---- */
async function applyOptimization(idx, g, { noUndo = false, quiet = false } = {}) {
  const s = state.slides[idx];
  if (!s || !g?.patch) return false;
  const extra = g.newSlides?.length || 0;
  if (extra && state.slides.length + extra > MAX_DECK_SLIDES) { setStatus('stage3-status', deckLimitMessage(), 'err'); return false; }
  directEdit?.reset();
  if (!noUndo) pushUndo('optimisation de slide');
  const prevTitle = s.title;
  const contentPatch = {};
  for (const k of Object.keys(g.patch)) if (CONTENT_FIELDS.includes(k)) contentPatch[k] = g.patch[k];
  Object.assign(s, g.patch);
  if (Object.keys(contentPatch).length) syncTextToDirections(idx, contentPatch, prevTitle);
  if (g.patch.kind) propagateKind(idx, g.patch.kind);
  let at = idx + 1;
  for (const ns of g.newSlides || []) {
    structuralEditAll({ type: 'insert', at, slide: { ...blankSlide(ns.kind || 'typo'), ...ns } });
    $('thumbs').insertBefore(makeThumbButton(), $('thumbs').children[at] || null);
    at++;
  }
  if (extra) bumpDeckVersion();
  if (!quiet) {
    await renderStudio(false);
    queueThumbs(extra ? null : [idx]);
    if (extra) requestDirectionCardsRefresh();
    saveLocal();
    showUndoToast(`Slide ${idx + 1} : ${g.label.charAt(0).toLowerCase()}${g.label.slice(1)}${extra ? ` (+ ${extra} slide${extra > 1 ? 's' : ''})` : ''}.`);
  }
  return true;
}
async function applyAuditFixes(list) {
  const todo = list.filter(x => x.fix).sort((a, b) => b.index - a.index);
  if (!todo.length) return;
  pushUndo(todo.length > 1 ? 'corrections du support' : 'correction du support');
  let done = 0;
  for (const it of todo) {
    const s = state.slides[it.index];
    if (!s) continue;
    if (it.fix.suggestion) { if (await applyOptimization(it.index, it.fix.suggestion, { noUndo: true, quiet: true })) done++; }
    else if (it.fix.kind && s.kind !== it.fix.kind) { s.kind = it.fix.kind; done++; }
  }
  bumpDeckVersion();
  await renderStudio(true);
  queueThumbs();
  requestDirectionCardsRefresh();
  saveLocal();
  showUndoToast(done > 1 ? `${done} corrections appliquées au support.` : 'Correction appliquée.');
}
const OPTIM_PREVIEW_SCALE = 0.25; // aperçus du panneau « Optimiser » (plus petits que les miniatures du rail)
const optimUI = initOptimUI({
  getSlides: () => state.slides,
  getActive: () => state.active,
  isActive: () => state.step === 3 && state.slides.length > 0,
  renderSmall: (cv, slide, i, total) => renderSlideToCanvas(cv, slide, i, total, { ...meta(), scale: OPTIM_PREVIEW_SCALE }),
  preview: slide => paintMain(slide || state.slides[state.active], state.active, state.slides.length, meta()),
  applySuggestion: (i, g) => applyOptimization(i, g),
  applyMany: list => applyAuditFixes(list),
  insert: (at, kind) => (kind === 'duplicate' ? railApply({ type: 'duplicate', index: Math.max(0, at - 1) }) : railApply({ type: 'insert', at, kind })),
  goTo: i => { if (state.slides[i]) { state.active = i; hidePhotoPicker(); renderStudio(false); } },
  retype: async (i, kind) => {
    // Forme choisie juste après l'ajout : la slide vide prend la nouvelle forme, le titre déjà tapé est gardé
    const s = state.slides[i];
    if (!s || s.kind === kind) return;
    directEdit?.commit?.();
    const fresh = blankSlide(kind);
    const typed = s.title && !/^(nouvelle slide|votre chiffre clé|votre graphique|les points clés|les étapes|citation|avant \/ après)$/i.test(String(s.title).trim());
    Object.assign(s, { ...fresh, title: typed ? s.title : fresh.title, caption: s.caption || '' });
    syncTextToDirections(i, { title: s.title, caption: s.caption, leftCol: s.leftCol, rightCol: s.rightCol, pillars: s.pillars, quote: s.quote, chartData: s.chartData });
    propagateKind(i, kind);
    await renderStudio(false);
    queueThumbs([i]);
    saveLocal();
    if (!typed) directEdit?.start('title');
  }
});

present = initPresent({
  state,
  meta: () => meta(),
  render: (cv, s, i, total, m) => renderSlideToCanvas(cv, s, i, total, m),
  onClose(i) {
    if (i !== state.active && state.slides[i]) { state.active = i; renderStudio(false); }
  }
});
$('btn-present')?.addEventListener('click', () => present.open());
syncFormatToggle();
updateUndoButton();

/* =================== Temps 3 : barre de commande (Ctrl+K) =================== */
const SHORT_FORMS = { cover: 'Couverture', photo: 'Photo pleine page', 'photo-round': 'Image et texte', typo: 'Typographie', radar: 'Radar', bar: 'Barres', line: 'Courbe', donut: 'Anneau', split: 'Avant / après', metrics: 'Chiffres clés', cycle: 'Cycle', timeline: 'Frise', pillars: 'Piliers', quote: 'Citation', infographic: 'Infographie', closing: 'Clôture', dots: 'Points sur 100', dial: 'Cadran de durées', units: 'Carrés avant / après' };
const pad2 = n => String(n).padStart(2, '0');

/** Actions du Studio proposées dans la palette (filtrées en tapant) ; `searchOnly` : visibles seulement en tapant. */
function paletteCommands() {
  const n = state.slides.length;
  const i = state.active;
  const s = state.slides[i] || {};
  const busy = !!state.exporting;
  const fp = normalizeFontSettings(state.fontPair).id;
  const u = undoHistory.peekUndo();
  const r = undoHistory.peekRedo();
  const cmds = [
    { id: 'slide-new', group: 'Slide', label: 'Nouvelle slide après celle-ci', icon: 'plus', keywords: ['ajouter', 'page', 'inserer'], run: () => railApply({ type: 'insert', at: i + 1 }) },
    { id: 'deck-duotone', group: 'Support', label: state.imageTreatment === 'duotone' ? 'Photos au naturel' : 'Photos en bichromie noir et champagne', icon: 'image', keywords: ['bichromie', 'duotone', 'photos', 'noir', 'champagne', 'traitement', 'sepia'], run: () => document.querySelector(`#imgtreat-pills [data-imgtreat="${state.imageTreatment === 'duotone' ? 'none' : 'duotone'}"]`)?.click() },
    { id: 'deck-thread', group: 'Support', label: state.thread === 'on' ? 'Retirer le fil continu entre les slides' : 'Fil continu : une ligne traverse tout le carrousel', icon: 'route', keywords: ['panorama', 'carrousel', 'ligne', 'continu', 'fil'], run: () => document.querySelector(`#thread-pills [data-thread="${state.thread === 'on' ? 'off' : 'on'}"]`)?.click() },
    { id: 'slide-optimize', group: 'Slide', label: 'Optimiser cette slide', icon: 'sparkles', shortcut: 'Alt O', keywords: ['ameliorer', 'alleger', 'raccourcir', 'clarifier', 'optimiser'], run: () => optimUI.openOptim() },
    { id: 'deck-audit', group: 'Support', label: 'Contrôler tout le support', icon: 'shield-check', keywords: ['verifier', 'audit', 'optimiser', 'deck', 'presentation'], run: () => optimUI.openAudit() },
    { id: 'slide-new-kind', group: 'Slide', label: 'Nouvelle slide : choisir la forme', icon: 'plus', shortcut: 'Alt N', keywords: ['ajouter', 'inserer', 'chiffres', 'citation', 'graphique', 'piliers', 'etapes'], run: () => optimUI.openPicker(i + 1, document.querySelectorAll('#thumbs .thumb')[i]?.getBoundingClientRect()) },
    { id: 'slide-dup', group: 'Slide', label: 'Dupliquer la slide', icon: 'copy', shortcut: 'Ctrl D', keywords: ['copier', 'cloner', 'page'], disabled: n >= MAX_DECK_SLIDES, run: () => railApply({ type: 'duplicate', index: i }) },
    { id: 'slide-del', group: 'Slide', label: 'Supprimer la slide', icon: 'trash', shortcut: 'Suppr', keywords: ['effacer', 'retirer', 'page'], disabled: n <= 1, run: () => railApply({ type: 'delete', index: i }) },
    { id: 'image-redo', group: 'Slide', label: 'Refaire l’image', icon: 'refresh-cw', keywords: ['nouvelle image', 'photo', 'visuel', 'regenerer'], disabled: NON_IMAGE_KINDS.includes(s.kind), run: () => regenerateSlideImage('') },
    { id: 'slide-prev', group: 'Slide', label: 'Slide précédente', icon: 'chevron-left', shortcut: '←', keywords: ['page', 'avant'], searchOnly: true, disabled: i <= 0, run: () => stepSlide(-1) },
    { id: 'slide-next', group: 'Slide', label: 'Slide suivante', icon: 'chevron-right', shortcut: '→', keywords: ['page', 'apres'], searchOnly: true, disabled: i >= n - 1, run: () => stepSlide(1) },
    { id: 'format-16-9', group: 'Support', label: 'Passer en 16:9', hint: 'Présentation', icon: 'presentation', keywords: ['format', 'paysage', 'presentation', 'wide'], disabled: state.format === '16:9', run: () => setStudioFormat('16:9') },
    { id: 'format-4-5', group: 'Support', label: 'Passer en 4:5', hint: 'Carrousel LinkedIn', icon: 'layout-grid', keywords: ['format', 'portrait', 'carrousel', 'linkedin'], disabled: state.format !== '16:9', run: () => setStudioFormat('4:5') },
    { id: 'present', group: 'Support', label: 'Présenter en plein écran', icon: 'play', shortcut: 'F', keywords: ['diaporama', 'projeter', 'presentation'], run: () => present?.open() },
    { id: 'undo', group: 'Support', label: u ? `Annuler : ${u.label}` : 'Annuler', icon: 'undo-2', shortcut: 'Ctrl Z', keywords: ['annuler', 'retour'], disabled: !u, run: () => undoLast() },
    { id: 'redo', group: 'Support', label: r ? `Rétablir : ${r.label}` : 'Rétablir', icon: 'redo-2', shortcut: 'Ctrl Y', keywords: ['retablir', 'refaire'], disabled: !r, run: () => redoLast() },
    { id: 'export-pdf', group: 'Exporter', label: 'Exporter en PDF', hint: 'Tout le support', icon: 'download', shortcut: 'Ctrl Maj E', keywords: ['telecharger', 'pdf'], disabled: busy, run: () => $('btn-export-pdf').click() },
    { id: 'export-pptx', group: 'Exporter', label: 'Exporter en PPTX', hint: 'PowerPoint', icon: 'presentation', keywords: ['telecharger', 'powerpoint', 'pptx'], disabled: busy, run: () => $('btn-export-pptx').click() },
    { id: 'export-png', group: 'Exporter', label: 'Exporter la slide en PNG', hint: `Slide ${pad2(i + 1)}`, icon: 'image', keywords: ['telecharger', 'image', 'png'], disabled: busy, run: () => $('btn-export-png').click() },
    { id: 'post', group: 'Exporter', label: 'Post LinkedIn', icon: 'megaphone', keywords: ['texte', 'publication', 'linkedin'], dialog: true, run: () => $('btn-post').click() },
    { id: 'anim', group: 'Exporter', label: 'Animation · GIF', icon: 'film', keywords: ['video', 'gif', 'animer'], dialog: true, run: () => $('btn-anim').click() },
    { id: 'brochure', group: 'Exporter', label: 'Plaquette A4', icon: 'file-text', keywords: ['brochure', 'pdf', 'a4'], disabled: busy, run: () => $('btn-brochure').click() },
    { id: 'save', group: 'Projet', label: 'Enregistrer le projet', hint: '.json', icon: 'save', keywords: ['sauvegarder', 'fichier', 'json'], run: () => $('btn-save-json').click() },
    { id: 'open', group: 'Projet', label: 'Ouvrir un projet', hint: '.json', icon: 'folder', keywords: ['charger', 'fichier', 'json'], run: () => $('btn-load-json').click() },
    { id: 'new-project', group: 'Projet', label: 'Nouveau projet…', hint: 'Tout effacer', icon: 'file-plus', keywords: ['reset', 'remise a zero', 'vider', 'recommencer'], dialog: true, run: () => openResetDialog() },
    { id: 'keys', group: 'Projet', label: 'Clés IA', icon: 'key', keywords: ['gemini', 'pexels', 'openai', 'api'], searchOnly: true, dialog: true, run: () => $('btn-key').click() }
  ];
  (state.directions || []).forEach((d, k) => cmds.push({
    id: `dir-${k + 1}`, group: 'Direction', label: d.label || `Direction ${k + 1}`, icon: 'compass', keywords: ['direction', String(k + 1)], searchOnly: true,
    current: k === state.activeDirection, hint: k === state.activeDirection ? 'Actuelle' : '',
    run: async () => { if (k === state.activeDirection) return; pushUndo('changement de direction'); await switchDirection(k); }
  }));
  for (const card of document.querySelectorAll('#universe-cards [data-universe]')) {
    const id = card.dataset.universe;
    const un = getUniverse(id);
    const label = un?.label || card.querySelector('strong,h4,.ver-name')?.textContent?.trim() || id;
    cmds.push({ id: `univers-${id}`, group: 'Univers', label: `Univers : ${label}`, icon: 'palette', keywords: ['univers', 'theme', 'style', 'couleurs'], searchOnly: true, current: state.universeId === id, hint: state.universeId === id ? 'Actuel' : '', run: () => card.click() });
  }
  for (const p of FONT_PAIRS) {
    cmds.push({ id: `police-${p.id}`, group: 'Police', label: `Police : ${p.label}`, hint: p.id === fp ? 'Actuelle' : p.note, icon: 'type', keywords: ['police', 'typo', 'font', 'caracteres'], searchOnly: true, current: p.id === fp,
      run: () => { if (p.id === fp) return; cancelPreview(false); pushUndo('changement de police'); applyFontSettings({ id: p.id }, `Police « ${p.label} » appliquée (${p.note}) sur tout le support.`); } });
  }
  for (const k of Object.keys(SHORT_FORMS)) {
    if (!VALID_KINDS.has(k)) continue;
    cmds.push({ id: `forme-${k}`, group: 'Forme', label: `Forme : ${SHORT_FORMS[k]}`, icon: 'layout-grid', keywords: ['forme', 'passer en', 'mettre en', 'transformer'], searchOnly: true, current: s.kind === k, hint: s.kind === k ? 'Actuelle' : '',
      run: () => { if (s.kind !== k) document.querySelector(`#shape-pills .shape-pill[data-kind="${k}"]`)?.click(); } });
  }
  state.slides.forEach((x, k) => cmds.push({
    id: `goto-${k + 1}`, group: 'Aller à', label: `Aller à la slide ${pad2(k + 1)}`, hint: String(x.title || '').replace(/\s+/g, ' ').trim().slice(0, 48), icon: 'arrow-right',
    keywords: ['aller', 'page', 'slide', String(k + 1), ...String(x.title || '').split(/\s+/).slice(0, 8)], searchOnly: true, current: k === i,
    run: () => stepSlide(0, k)
  }));
  return cmds;
}

function paletteContext() {
  const i = state.active;
  const kind = state.slides[i]?.kind;
  return {
    slideLabel: scopeLabel('slide', i, formHint(kind).label),
    target: `slide ${pad2(i + 1)}`,
    placeholder: $('edit-command')?.placeholder || ''
  };
}

function openPalette({ scope = 'slide' } = {}) {
  if (state.step !== 3 || !state.slides.length || !palette) return;
  palette.open({ scope });
}

palette = initPalette({
  root: $('cmdk'),
  input: $('edit-command'),
  list: $('cmdk-list'),
  scrim: $('cmdk-scrim'),
  label: document.querySelector('label[for="edit-command"]'),
  slideScope: $('add-scope'),
  deckScope: $('cmdk-scope-deck'),
  context: paletteContext,
  commands: paletteCommands,
  suggestions: scope => paletteSuggestions(state.slides[state.active], { index: state.active, total: state.slides.length, format: state.format, scope, canShortenTitle: canShorten(state.slides[state.active]?.title) }),
  onInput: autoGrowCommand,
  onEngine: () => runEditCommand(),
  async onCommand(id) {
    const cmd = paletteCommands().find(c => c.id === id);
    if (!cmd || cmd.disabled) return;
    palette.close({ restoreFocus: !cmd.dialog });
    lastFeedback = null;
    await cmd.run();
  },
  onOpen() {
    // Message d'une saisie précédente : retiré (le résultat reste dans le message sous la slide)
    $('edit-feedback')?.classList.add('hidden');
    cancelPreview(true);
    $('studio-toast')?.classList.add('hidden');
    $('btn-open-cmdk')?.setAttribute('aria-expanded', 'true');
  },
  // Univers ou police choisi au clavier : aperçu sur la slide (rien n'est enregistré avant Entrée)
  onSelect(row) {
    const m = /^(univers|police)-(.+)$/.exec(row?.id || '');
    if (!m || row.current) { if (previewState) cancelPreview(true); return; }
    const key = `${m[1]}:${m[2]}`;
    if (previewState?.key === key) return;
    clearTimeout(previewState?.timer);
    previewState = { key, active: previewState?.active || false, timer: setTimeout(() => runPreview(m[1], m[2], key), 90) };
  },
  onClose() {
    cancelPreview(true);
    if (editDictation.isActive()) editDictation.stop();
    $('btn-open-cmdk')?.setAttribute('aria-expanded', 'false');
  },
  focusSlide: () => $('studio-frame')?.focus({ preventScroll: true }),
  keepOpenOn: el => !!el?.closest?.('#btn-open-cmdk')
});
$('btn-open-cmdk')?.addEventListener('click', () => { if (palette.isOpen()) palette.close(); else openPalette(); });
