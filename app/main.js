/* Studio Exécutif PWA — Main controller (Mobile + PC, 3 free Voice Modes, Gemini DA + Local Fallback). */

import { isVoiceSupported, createDictation, speak, stopSpeaking, detectVoiceCommand } from './voice.js';
import { generatePostWithGemini, interpretEditWithGemini, rewriteSlideWithGemini, getGeminiKey, setGeminiKey, getPexelsKey, setPexelsKey, setPexelsOrientation, analyzeWithDA, generateLocalStoryboard, generateImageWithGemini, verifyImageWithGemini, generateFreeImagePollinations, searchFreePhotosMulti, urlToSafeDataUrl, STYLE_PROMPTS } from './gemini.js';
import { renderSlideToCanvas, clearImgCache, THEMES, VISUAL_STYLES, FONT_STYLES, BG_TEXTURES, CORNER_STYLES, SLIDE_KINDS, getDefaultChartData, onFontFallback } from './renderer.js';
import { analyzePitch } from './coach.js';
import { exportPdf, exportPptx, exportPng, exportJson } from './exports.js';
import { fitProjectFile, checkProjectFileSize, PROJECT_FORMAT } from './engine/projectfile.js';
import { saveProjectState, loadProjectState, compressImageDataUrl, resolvePendingImages, clearProjectState } from './storage.js';
import { normalizeSlide, normalizeDiagnostic, normalizeDeckPayload, normalizeProject, normalizePalette, safeJsonParse, MAX_IMPORTED_SLIDES, VALID_KINDS } from './engine/normalize.js';
import { applyToAllDirections, syncTextAcross, contentSnapshot, contentDiff } from './engine/dirsync.js';
import { checkImageLimits, checkDataUrlLimits, MAX_IMAGE_BYTES } from './engine/imgheader.js';
import { preloadLexicon, hashSlideText, getLexicon } from './engine/semantic.js';
import { initImports, prepareAnalysis, withDataSlides, placePhotos, renderGallery, renderSourceList, resetImports } from './importui.js';
import { analyzeDeck } from './engine/narrative.js';
import { preloadMetaphors, generateConceptsForDeck, buildThreeDirections } from './engine/creative.js';
import { getUniverse, familyToKind, computeSlideLayout, resolvePalette } from './engine/layout.js';
import { selectBestImage, isImageStale, computeAspectRatioForBox } from './engine/visual.js';
import { planGenerativeVisuals, bankThreshold, fallbackStrategy } from './engine/genvisual.js';
import { imageVerdict, buildStyleBible, buildSlideImagePrompt, buildCompactPrompt, applyRefinement, planProviders, generateCustomImage, PROVIDER_LABELS } from './engine/imagegen.js';
import { getOpenAIKey, setOpenAIKey, generateImageWithOpenAI } from './openai.js';
import { buildLinkedInPost, validateGeminiPost } from './engine/post.js';
import { slideDataIssues, exportIssuesMessage } from './engine/chartdata.js';
import { parseEditCommand, sanitizeActions } from './engine/edit.js';
import { classifySlideText, isDeckLevel, integrateContent, applyLocalInstruction, meaningShift, validateSlideRewrite, snapshotDeck, restoreDeckLists, createHistory, formHint } from './engine/slideadd.js';
import { clearDiagramCache } from './infographic.js';
import { normalizeHumorBeats } from './engine/animate.js';
import { extractDominantColors, buildBrandPalette, brandToThemePalette } from './engine/brand.js';
import { imageConceptsForDirection, collectUsedUrls, missingImageIndices, packDirections, migrateProject } from './engine/dirimages.js';
import { FONT_PAIRS, getFontPair, normalizeFontSettings, availableWeightLevels } from './engine/fontpairs.js';
import { ensureFontsLoaded, loadPreviewFonts, failedFontFamilies } from './fonts.js';

preloadLexicon().catch(() => {});
preloadMetaphors().catch(() => {});

const CHART_KINDS = ['radar', 'bar', 'line', 'donut'];
const LIST_KINDS = ['pillars', 'timeline'];
const QUOTE_KINDS = ['quote', 'infographic'];
const NON_IMAGE_KINDS = ['cycle', 'pillars', 'timeline', 'split', 'quote', 'infographic', 'typo', 'closing', ...CHART_KINDS];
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
  corners: 'sharp',
  titleAlign: 'left',
  imagePreset: 'photo',
  author: '',
  tagline: 'IA et transformation',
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
    missing.push({ act: 'to-radar', label: '+ Mettre un radar' });
    missing.push({ act: 'to-bar', label: '+ Mettre un graphique' });
  }
  if (!(s.caption || '').trim()) {
    missing.push({ act: 'add-caption', label: '+ Ajouter une conclusion' });
  }
  if (!s.kpiPending && !(s.leftCol || '').trim() && !(s.rightCol || '').trim() && !['closing', 'infographic', 'quote', 'pillars'].includes(s.kind)) {
    missing.push({ act: 'add-kpis', label: '+ Ajouter 2 chiffres clés' });
  }
  // Fidélité des chiffres : données à compléter, exemple ou import partiel, signalés dans l'éditeur
  for (const issue of slideDataIssues(s)) {
    const act = issue.code === 'kpi-incomplete' ? 'fill-kpis' : (issue.code.startsWith('chart') ? 'fill-chart' : 'data-warning');
    missing.unshift({ act, label: issue.message, issue: true });
  }
  if (missing.length) {
    box.classList.remove('complete');
    title.textContent = `${missing.length} élément${missing.length > 1 ? 's' : ''} à compléter`;
    actions.innerHTML = missing.map(m => `<button type="button" class="shape-pill${m.issue ? ' data-issue' : ''}" data-missing="${m.act}">${escapeHtml(m.label)}</button>`).join('');
  } else {
    box.classList.add('complete');
    title.textContent = 'Slide complète · variantes possibles';
    actions.innerHTML = `
      <button type="button" class="shape-pill" data-missing="add-photo">Changer la photo</button>
      <button type="button" class="shape-pill" data-missing="to-radar">Passer en radar</button>
      <button type="button" class="shape-pill" data-missing="to-bar">Passer en barres</button>
    `;
  }
}

function syncDesignPills() {
  $('font-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.font === state.fontStyle)));
  $('texture-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.texture === state.bgTexture)));
  $('corner-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.corner === state.corners)));
  $('align-pills')?.querySelectorAll('.shape-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.align === state.titleAlign)));
  syncUniverseCards();
}

function syncPresetPills() {
  $('preset-pills')?.querySelectorAll('.shape-pill').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.preset === state.imagePreset));
  });
}

function syncShapePills(kind) {
  $('shape-pills')?.querySelectorAll('.shape-pill').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  });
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
  if (immediate) write();
  else saveTimer = setTimeout(write, 400);
}

/* ---------- Voice Coordination (zero TTS/mic conflict) ---------- */
let coachTimer = null;
let coachStart = 0;
let coachTranscript = '';
let lastCmdAt = 0;

function stopAllVoice(except = null) {
  stopSpeaking();
  if (except !== 'brief') briefDictation.stop();
  if (except !== 'refine') refineDictation.stop();
  if (except !== 'edit') {
    editDictation.stop();
    $('btn-mic-edit')?.classList.remove('listening');
    $('btn-mic-edit')?.setAttribute('aria-pressed', 'false');
  }
  if (except !== 'coach') {
    coachDictation.stop();
    clearInterval(coachTimer);
    coachTimer = null;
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
    if (isFinal) runEditCommand();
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
  $('coach-transcript').textContent = coachDictation.isActive()
    ? 'Je vous écoute… présentez cette slide à voix haute.'
    : 'Appuyez sur « Démarrer la répétition » et présentez cette page.';
}

const coachDictation = createDictation({
  continuous: true,
  onState: listening => {
    $('btn-coach-rec').classList.toggle('listening', listening);
    $('btn-coach-rec').textContent = listening ? 'Terminer l’essai' : 'Démarrer la répétition';
    $('btn-coach-rec').dataset.icon = listening ? 'square-stop' : 'mic';
    if (!listening && coachTimer) {
      clearInterval(coachTimer);
      coachTimer = null;
      updateCoachMetrics();
    }
  },
  onTranscript: (_combined, spoken, isFinal) => {
    coachTranscript = spoken;
    $('coach-transcript').textContent = spoken || 'En attente de votre voix…';
    if (isFinal && Date.now() - lastCmdAt > 1500) {
      const cmd = detectVoiceCommand(spoken.split(/\s+/).slice(-3).join(' '));
      if (cmd === 'next' && state.active < state.slides.length - 1) {
        lastCmdAt = Date.now(); state.active++; resetCoachForSlide(); renderCoachView();
      } else if (cmd === 'prev' && state.active > 0) {
        lastCmdAt = Date.now(); state.active--; resetCoachForSlide(); renderCoachView();
      } else if (cmd === 'generate_images') {
        // Commande explicite de l'utilisateur : génération des visuels manquants de la direction active
        lastCmdAt = Date.now();
        setStatus('coach-status', 'Commande vocale : génération des visuels manquants…', 'ok');
        generateAllMissingImages();
      } else if (cmd === 'export_pdf') {
        lastCmdAt = Date.now();
        setStatus('coach-status', 'Commande vocale : export PDF en cours…', 'ok');
        $('btn-export-pdf')?.click();
      }
    }
    updateCoachMetrics();
  },
  onError: msg => setStatus('coach-status', msg, 'err')
});

function updateCoachMetrics() {
  const elapsed = coachStart ? (Date.now() - coachStart) / 1000 : 0;
  const res = analyzePitch(coachTranscript, elapsed);
  $('kpi-time').textContent = `${res.elapsedSec} s`;
  $('kpi-wpm').textContent = res.wpm ? `${res.wpm}` : '—';
  $('kpi-fillers').textContent = String(res.fillers);
  if ($('kpi-score')) $('kpi-score').textContent = res.words ? `${res.score}/100` : '—';
  $('kpi-box-wpm').className = 'kpi-box' + (res.wpm >= 115 && res.wpm <= 160 ? ' good' : res.wpm ? ' warn' : '');
  $('kpi-box-fillers').className = 'kpi-box' + (res.words && res.fillers === 0 ? ' good' : res.fillers > 2 ? ' warn' : '');
  if ($('kpi-box-score')) $('kpi-box-score').className = 'kpi-box' + (res.words ? (res.score >= 80 ? ' good' : res.score < 65 ? ' warn' : '') : '');
  $('coach-tips').innerHTML = res.tips.map(t => `<li>${escapeHtml(t)}</li>`).join('');
  return res;
}

async function renderCoachView() {
  if (!state.slides.length) return;
  clampActive();
  const s = state.slides[state.active];
  $('coach-frame').classList.toggle('wide', state.format === '16:9');
  $('coach-counter').textContent = `Slide ${state.active + 1} / ${state.slides.length}`;
  $('btn-coach-prev').disabled = state.active <= 0;
  $('btn-coach-next').disabled = state.active >= state.slides.length - 1;
  await renderSlideToCanvas($('coach-canvas'), s, state.active, state.slides.length, meta());
  updateCoachMetrics();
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

function goStep(n) {
  stopAllVoice();
  state.step = n;
  document.body.dataset.step = String(n);
  [1, 2, 3, 4].forEach(i => {
    $('stage-' + i).classList.toggle('hidden', i !== n);
    document.querySelectorAll(`[data-step="${i}"]`).forEach(b => b.classList.toggle('active', i === n));
  });
  const hasSlides = state.slides.length > 0;
  document.querySelectorAll('[data-step="2"],[data-step="3"],[data-step="4"]').forEach(b => { b.disabled = !hasSlides; });
  if (n === 2) renderStoryboard();
  if (n === 3) { renderStudio(true).then(() => maybeAutoGenerateImages()); }
  if (n === 4) renderCoachView();
  updateNewProjectButtons();
  window.scrollTo({ top: 0, behavior: n >= 3 ? 'auto' : 'smooth' });
}

/* ---------- DA Box & Storyboard ---------- */
function updateTabAvailability() {
  const hasSlides = state.slides.length > 0;
  document.querySelectorAll('[data-step="2"],[data-step="3"],[data-step="4"]').forEach(b => { b.disabled = !hasSlides; });
}

function renderDaBox() {
  updateTabAvailability();
  if (!state.diagnostic) { $('da-box').classList.add('hidden'); return; }
  $('da-box').classList.remove('hidden');
  $('da-count').textContent = `${state.slides.length} page${state.slides.length > 1 ? 's' : ''} · ${state.format}`;
  $('da-summary').textContent = state.diagnostic.summary || '';
  $('da-tips').innerHTML = (state.diagnostic.tips || []).map(t => `<li>${escapeHtml(t)}</li>`).join('');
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

/* ---------- Studio View (fast single-thumb updates + race-safe rebuild) ---------- */
let thumbsToken = 0;
let studioRenderToken = 0;
let genAbort = null;

function syncThumbSelection() {
  $('thumbs').querySelectorAll('.thumb').forEach((b, i) => b.classList.toggle('active', i === state.active));
}

/** Miniatures du rail : rendues à échelle réduite (assez pour un écran haute densité, 9 à 11 fois moins de pixels). */
const THUMB_SCALE = 0.3;

async function updateSingleThumb(idx) {
  const btn = $('thumbs').children[idx];
  if (!btn || !state.slides[idx]) return;
  const tmp = document.createElement('canvas');
  try {
    await renderSlideToCanvas(tmp, state.slides[idx], idx, state.slides.length, { ...meta(), scale: THUMB_SCALE });
    const img = btn.querySelector('img');
    if (img) img.src = tmp.toDataURL('image/jpeg', 0.42);
  } finally {
    tmp.width = 0; tmp.height = 0;
  }
}

async function renderThumbs() {
  const token = ++thumbsToken;
  const root = $('thumbs');
  root.innerHTML = '';
  const tmp = document.createElement('canvas');
  const isWide = state.format === '16:9';
  try {
    for (let i = 0; i < state.slides.length; i++) {
      if (token !== thumbsToken) return;
      await renderSlideToCanvas(tmp, state.slides[i], i, state.slides.length, { ...meta(), scale: THUMB_SCALE });
      if (token !== thumbsToken) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thumb' + (isWide ? ' wide' : '') + (i === state.active ? ' active' : '');
      btn.onclick = e => {
        const add = !!e.target.closest?.('.thumb-add');
        state.active = i; hidePhotoPicker(); renderStudio(false);
        if (add) focusAddField();
      };
      btn.setAttribute('aria-label', `Slide ${i + 1}`);
      const img = document.createElement('img');
      img.src = tmp.toDataURL('image/jpeg', 0.42);
      const sp = document.createElement('span');
      sp.textContent = String(i + 1);
      // Raccourci au survol : sélectionne la slide et place le curseur dans « Ajouter sur cette slide »
      const plus = document.createElement('span');
      plus.className = 'thumb-add';
      plus.dataset.icon = 'plus';
      plus.title = 'Ajouter sur cette slide';
      plus.setAttribute('aria-hidden', 'true');
      btn.append(img, sp, plus);
      root.append(btn);
    }
  } finally {
    tmp.width = 0; tmp.height = 0;
    busyChanged();
  }
}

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
    $('edit-list').value = Array.isArray(s.pillars) ? s.pillars.join('\n') : '';
  }
  $('quote-data-wrap')?.classList.toggle('hidden', !isQuote);
  if (isQuote && $('edit-quote')) {
    $('edit-quote').value = s.quote || '';
  }
}

let dirCardsToken = 0;

function syncDirectionCardsState() {
  $('direction-cards')?.querySelectorAll('.direction-card').forEach((b, i) => {
    b.setAttribute('aria-pressed', String(i === state.activeDirection));
  });
}

async function renderDirectionCards() {
  const wrap = $('direction-cards-wrap');
  const box = $('direction-cards');
  if (!wrap || !box) return;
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
  box.innerHTML = dirs.map((d, idx) => `
    <button type="button" class="direction-card" data-dir="${idx}" aria-pressed="${idx === state.activeDirection}">
      <strong>${escapeHtml(d.label || `Direction ${idx + 1}`)}</strong>
      <small>${escapeHtml(d.desc || '')}</small>
      <div class="direction-thumbs" data-dir-thumbs="${idx}"></div>
    </button>
  `).join('');

  const tmp = document.createElement('canvas');
  try {
    for (let di = 0; di < dirs.length; di++) {
      if (token !== dirCardsToken) return;
      const d = dirs[di];
      const dSlides = Array.isArray(d.slides) ? d.slides : [];
      // Aperçu : la première page puis des pages à image de CETTE direction (ses propres visuels)
      const imgIdx = dSlides.map((sl, i) => i).filter(i => i > 0 && !NON_IMAGE_KINDS.includes(dSlides[i]?.kind));
      const sampleIndices = [0, ...imgIdx, Math.min(2, Math.max(0, dSlides.length - 1)), Math.max(0, dSlides.length - 1)]
        .filter((v, i, a) => a.indexOf(v) === i)
        .slice(0, 3);
      const dMeta = {
        ...meta(dSlides),
        fontStyle: d.fontStyle || state.fontStyle,
        visualStyle: d.visualStyle || state.visualStyle,
        titleAlign: d.titleAlign || state.titleAlign,
        scale: 0.22
      };
      const holder = box.querySelector(`[data-dir-thumbs="${di}"]`);
      if (!holder) continue;
      for (const si of sampleIndices) {
        if (token !== dirCardsToken) return;
        const slide = dSlides[si];
        if (!slide) continue;
        await renderSlideToCanvas(tmp, slide, si, dSlides.length, dMeta);
        if (token !== dirCardsToken) return;
        const img = document.createElement('img');
        img.className = 'direction-thumb' + (isWide ? ' wide' : '');
        img.alt = `${d.shortLabel || 'Direction'} — Page ${si + 1}`;
        img.src = tmp.toDataURL('image/jpeg', 0.45);
        holder.appendChild(img);
      }
    }
  } finally {
    tmp.width = 0; tmp.height = 0;
  }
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
  saveLocal(true);
  await renderStudio(true);
  setStatus('stage3-status', `${d.label} appliquée sur tout le deck (avec ses propres images).`, 'ok');
  if (state.step === 3) maybeAutoGenerateImages();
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
  if ($('slide-why')) $('slide-why').textContent = s.why || '';
  renderConceptCards(s);
  renderMissingBox(s);

  await renderSlideToCanvas($('slide-canvas'), s, activeIdx, state.slides.length, meta());
  if (tok !== studioRenderToken) return;
  if (rebuildThumbs || $('thumbs').children.length !== state.slides.length) {
    renderThumbs();
    renderDirectionCards();
  } else {
    syncThumbSelection();
    syncDirectionCardsState();
  }
  renderGallery();
  busyChanged();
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
function localAnalysisOnly() { try { return localStorage.getItem(LOCAL_ONLY_KEY) === '1'; } catch { return false; } }
function setLocalAnalysisOnly(v) { try { if (v) localStorage.setItem(LOCAL_ONLY_KEY, '1'); else localStorage.removeItem(LOCAL_ONLY_KEY); } catch { /* ignoré */ } }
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
  dirCardsTimer = setTimeout(() => { if (state.step === 3) renderDirectionCards(); }, 500);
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
    if (state.active === i && isForeground()) await renderSlideToCanvas($('slide-canvas'), s, i, slides.length, meta());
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
        ? buildSlideImagePrompt(s, activeConcept || {}, bible, { aspectRatio: ratioForSlide })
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
              threshold: bankThreshold({ hasPexels: !!getPexelsKey() })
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
                const out = await generateCustomImage({ prompt: buildSlideImagePrompt(s, activeConcept || {}, bible, { aspectRatio: ratioForSlide }), aspectRatio: ratioForSlide, signal: ctl.signal, providers: fallbackProviders, impl: imageProviderImpl(s, activeConcept, bible) });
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
          await renderSlideToCanvas($('slide-canvas'), s, i, slides.length, meta());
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
    const detail = nGenerative
      ? (nPhotos ? `${nPhotos} photo${nPhotos > 1 ? 's' : ''}, ${nGenerative} visuel${nGenerative > 1 ? 's' : ''} génératif${nGenerative > 1 ? 's' : ''}` : 'visuels éditoriaux génératifs')
      : providerLabel;
    if (nRejected) setStatus('stage3-status', `${done} slides traitées (${detail}). ${nRejected} image${nRejected > 1 ? 's' : ''} IA rejetée${nRejected > 1 ? 's' : ''} par le vérificateur : visuel génératif à la place.`, 'err');
    else setStatus('stage3-status', `${done} slides traitées (${detail}) ! Votre support est prêt à exporter.`, 'ok');
    updateNoKeyBanner();
    renderDirectionCards();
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
    summary: 'Exemple signature chargé : 7 pages avec contraste immédiat, 4 piliers pastel, cycle bleu électrique, radar 5 axes, chiffres clés et clôture bleu nuit.',
    spokenReply: 'Voici l’exemple Agent IA en 7 pages. Changez de style, testez les 15 formes visuelles ou générez des images gratuites sans clé.',
    tips: [
      'Contraste immédiat dès la page 1 : opposez le chatbot passif à l’agent qui exécute.',
      'Chiffres clés en bleu électrique (45 min vs 15 min) pour prouver le gain concret.',
      'Testez l’onglet 4 « Coach Oral » pour chronométrer votre prise de parole à voix haute.'
    ]
  };
  state.slides = analyzeDeck([
    { kind: 'cover', title: 'Un chatbot répond.\nUn agent agit.', caption: 'Comment fonctionne un agent IA', leftCol: 'Le chatbot', rightCol: 'L’agent', visualMetaphor: 'Deux post-it côte à côte : liste non cochée vs "C\'est fait." coché en bleu.', imagePrompt: 'Top-down ultra photorealistic photo of two sticky notes on a warm cream desk, left white note with unchecked boxes, right yellow note with electric blue checkmarks, natural morning sunlight and soft plant shadow, editorial photography' },
    { kind: 'photo', title: 'Vous fixez l’objectif.\nIl choisit le chemin.', caption: 'Comme un robot laveur, il travaille dans les limites que vous fixez.', visualMetaphor: 'Robot aspirateur contournant un tapis avec une trajectoire bleu électrique.', imagePrompt: 'Ultra photorealistic sunlit Parisian living room with oak floor, sleek matte black robot vacuum moving around a beige rug, subtle electric blue navigation line along floor edge, 35mm architectural photography, no text' },
    { kind: 'pillars', title: 'Qu’y a-t-il\nsous le capot ?', caption: '', pillars: ['Le modèle | Il décide quoi faire', 'L’objectif | La mission confiée', 'Le contexte | Vos données utiles', 'Les outils | Vos logiciels, vos règles'], visualMetaphor: 'Grille 4 piliers pastel numérotés', imagePrompt: '' },
    { kind: 'cycle', title: 'Il agit, vérifie\net s’adapte.', caption: 'S’il reste bloqué, il doit vous demander de l’aide.', visualMetaphor: 'Schéma cycle bleu électrique Planifier → Agir → Vérifier → Corriger', imagePrompt: '' },
    { kind: 'radar', title: 'Agent IA vs Manuel :\nl’écart sur 5 critères.', caption: 'Vous gagnez en vitesse et autonomie tout en gardant le contrôle humain.', chartData: 'Vitesse : 94 | 42\nQualité : 88 | 65\nCoût : 84 | 50\nAutonomie : 91 | 30\nContrôle : 95 | 75', dataSource: 'user', visualMetaphor: 'Radar comparatif 5 axes', imagePrompt: '' },
    { kind: 'metrics', title: 'Qu’est-ce que ça\nvous rapporte ?', caption: '30 minutes gagnées sur vos e-mails. À comparer au coût des tokens.', leftCol: '45 min | Sans agent', rightCol: '15 min | Avec agent et relecture', dataSource: 'user', visualMetaphor: 'Deux chronomètres bleu nuit côte à côte à 45 min et 15 min.', imagePrompt: 'Minimalist 3D studio render of two matte deep navy analog stopwatches side by side on a warm cream stone surface, electric blue dials showing 45 minutes and 15 minutes, soft natural shadows' },
    { kind: 'closing', title: 'À vous de jouer.', caption: 'Répondez en commentaire.', visualMetaphor: 'Post-it jaune entouré de 4 tâches automatisables sur mur crème.', imagePrompt: 'Ultra photorealistic warm cream wall with sunlit plant shadows, minimalist arrangement of one large yellow sticky note surrounded by four small pastel blue and cream blank sticky notes, clean studio photo, no text' }
  ], { theme: state.theme, audience: effectiveAudience(), objective: state.objective, tone: state.tone });
  const demoCtx = { theme: state.theme, audience: effectiveAudience(), objective: state.objective, tone: state.tone };
  const baseDemoSlides = generateConceptsForDeck(state.slides, demoCtx);
  state.customPalette = null;
  state.directions = buildThreeDirections(baseDemoSlides, demoCtx, resolvePalette({ universeId: state.universeId }));
  state.activeDirection = 0;
  state.slides = state.directions[0].slides;
  state.active = 0;
  armAutoImages(true);
  saveLocal(true);
  renderDaBox();
  goStep(3);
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
bindPills('pills-format', v => { state.format = v; saveLocal(); });
bindPills('pills-style', v => { state.imageStyle = v; saveLocal(); });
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

document.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => goStep(Number(b.dataset.step))));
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
    setStatus('stage1-status', e.target.checked ? 'Analyse locale uniquement : le brief reste sur cet ordinateur (moteur local, sans Gemini).' : 'Analyse avec Gemini si une clé est enregistrée : le texte du brief lui sera envoyé.', 'ok');
  });
}
$('key-dialog').addEventListener('close', () => {
  if ($('key-dialog').returnValue === 'save') {
    setGeminiKey($('gemini-key-input').value);
    if ($('openai-key-input')) setOpenAIKey($('openai-key-input').value);
    if ($('pexels-key-input')) setPexelsKey($('pexels-key-input').value);
    updateKeyBadge();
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
$('btn-direct-generate').addEventListener('click', () => { goStep(3); generateAllMissingImages(); });
$('btn-generate-all').addEventListener('click', () => { goStep(3); generateAllMissingImages(); });

/* Trois directions synchronisées : texte et structure communs, forme et visuels propres à chaque direction. */
function cloneSlideFor(slide, dir) {
  const c = normalizeSlide({ ...slide, image: '', imageMeta: undefined, layout: undefined, pendingImageRef: undefined });
  if (dir?.id) c.directionId = dir.id;
  return c;
}
function syncTextToDirections(index, patch, previousTitle = null) {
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
  state.themeId = b.dataset.theme;
  state.customPalette = null;
  syncThemePills();
  saveLocal(true);
  await renderStudio(true);
  setStatus('stage3-status', `Palette appliquée : ${THEMES[state.themeId].label}.`, 'ok');
});

// Live graphic visual style switcher (6 styles across all slides)
$('vstyle-pills').addEventListener('click', async e => {
  const b = e.target.closest('.shape-pill');
  if (!b || !VISUAL_STYLES.some(v => v.id === b.dataset.vstyle)) return;
  state.visualStyle = b.dataset.vstyle;
  syncVStylePills();
  saveLocal(true);
  await renderStudio(true);
  const lbl = VISUAL_STYLES.find(v => v.id === state.visualStyle)?.label || state.visualStyle;
  setStatus('stage3-status', `Habillage graphique : ${lbl}.`, 'ok');
});

function bindDesignGroup(id, attr, prop) {
  $(id)?.addEventListener('click', async e => {
    const b = e.target.closest('.shape-pill');
    if (!b || !b.dataset[attr]) return;
    state[prop] = b.dataset[attr];
    syncDesignPills();
    saveLocal(true);
    await renderStudio(true);
  });
}
bindDesignGroup('font-pills', 'font', 'fontStyle');
bindDesignGroup('texture-pills', 'texture', 'bgTexture');
bindDesignGroup('corner-pills', 'corner', 'corners');
bindDesignGroup('align-pills', 'align', 'titleAlign');

// Free photo art direction preset
$('preset-pills').addEventListener('click', e => {
  const b = e.target.closest('.shape-pill');
  if (!b || !b.dataset.preset) return;
  state.imagePreset = b.dataset.preset;
  syncPresetPills();
  saveLocal();
});

// 1-click visual shape / layout switcher
$('shape-pills').addEventListener('click', async e => {
  const b = e.target.closest('.shape-pill');
  const s = state.slides[state.active];
  if (!b || !s || !VALID_KINDS.has(b.dataset.kind)) return;
  s.kind = b.dataset.kind;
  updateKindBadge(s.kind);
  syncShapePills(s.kind);
  syncSlideEditors(s);
  renderMissingBox(s);
  await renderSlideToCanvas($('slide-canvas'), s, state.active, state.slides.length, meta());
  updateSingleThumb(state.active);
  saveLocal();
});

// 3 Complete Deck Directions (1 clic bascule tout le deck, Critère 25)
$('direction-cards')?.addEventListener('click', async e => {
  const b = e.target.closest('.direction-card');
  if (!b) return;
  const idx = Number(b.dataset.dir);
  if (Number.isNaN(idx)) return;
  await switchDirection(idx);
});

// 5 Graphic Universes (1 clic, EF-14 — mode expert)
$('universe-cards')?.addEventListener('click', async e => {
  const b = e.target.closest('.ver-card');
  const u = b && getUniverse(b.dataset.universe);
  if (!b || !u) return;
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
  saveLocal(true);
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
  s.conceptChosen = { index: idx, chosenBy: 'user' };
  s.kind = familyToKind(c.family, s);
  s.why = c.why || s.why;
  if (c.imagePrompt && !s.imageMeta?.chosenBy) s.imagePrompt = c.imagePrompt;
  saveLocal(true);
  await renderStudio(false);
  await updateSingleThumb(state.active);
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
  renderSlideToCanvas(cv, s, state.active, state.slides.length, meta());
}
$('slide-canvas')?.addEventListener('pointerdown', ev => {
  const s = state.slides[state.active];
  if (!s || !s.image) return;
  focalDragging = true;
  updateFocalFromEvent(ev);
});
window.addEventListener('pointermove', ev => { if (focalDragging) updateFocalFromEvent(ev); });
window.addEventListener('pointerup', () => { if (focalDragging) { focalDragging = false; saveLocal(); } });

// Per-slide missing-element 1-click actions
$('missing-actions')?.addEventListener('click', async e => {
  const b = e.target.closest('[data-missing]');
  const s = state.slides[state.active];
  if (!b || !s) return;
  const act = b.dataset.missing;
  if (act === 'data-warning') return;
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
    $('ov-query').scrollIntoView({ behavior: 'smooth', block: 'center' });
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
  await renderSlideToCanvas($('slide-canvas'), s, state.active, state.slides.length, meta());
  updateSingleThumb(state.active);
  saveLocal(true);
});

let editRaf = 0;
['edit-title', 'edit-caption', 'edit-left', 'edit-right', 'edit-prompt', 'edit-chart', 'edit-list', 'edit-quote'].forEach(id => {
  $(id)?.addEventListener('input', () => {
    const s = state.slides[state.active]; if (!s) return;
    const prevTitle = s.title;
    const before = contentSnapshot(s);
    s.title = $('edit-title').value;
    s.caption = $('edit-caption').value;
    s.leftCol = $('edit-left').value;
    s.rightCol = $('edit-right').value;
    s.imagePrompt = $('edit-prompt').value;
    if (CHART_KINDS.includes(s.kind) && $('edit-chart')) s.chartData = $('edit-chart').value;
    if (LIST_KINDS.includes(s.kind) && $('edit-list')) {
      s.pillars = $('edit-list').value.split('\n').map(x => x.trim()).filter(Boolean);
    }
    if (QUOTE_KINDS.includes(s.kind) && $('edit-quote')) {
      s.quote = $('edit-quote').value;
    }
    // Contenu commun aux trois directions (titre, conclusion, chiffres, données, listes, citation) :
    // seuls les champs réellement modifiés sont recopiés ; forme et visuels restent propres à chaque direction
    const patch = contentDiff(before, s);
    if (Object.keys(patch).length) syncTextToDirections(state.active, patch, prevTitle);
    renderMissingBox(s);
    cancelAnimationFrame(editRaf);
    const targetIdx = state.active;
    const targetSlide = s;
    editRaf = requestAnimationFrame(async () => {
      if (state.active === targetIdx && state.slides[targetIdx] === targetSlide) {
        await renderSlideToCanvas($('slide-canvas'), targetSlide, targetIdx, state.slides.length, meta());
      }
      updateSingleThumb(targetIdx);
    });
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
        await renderSlideToCanvas($('slide-canvas'), targetSlide, targetIdx, state.slides.length, meta());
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
  await renderSlideToCanvas($('slide-canvas'), targetSlide, targetIdx, state.slides.length, meta());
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
    ? buildSlideImagePrompt(targetSlide, { ...concept, scene: typed }, bible, { aspectRatio: ratio })
    : (targetSlide.imagePrompt && /Art direction:/.test(targetSlide.imagePrompt)
      ? targetSlide.imagePrompt
      : buildSlideImagePrompt(targetSlide, concept, bible, { aspectRatio: ratio }));
  let applied = [];
  if (instruction) ({ prompt, applied } = applyRefinement(prompt, instruction));
  const providers = planProviders({ hasGemini: !!getGeminiKey(), hasOpenAI: !!getOpenAIKey(), allowFree: true });
  targetSlide.imagePrompt = prompt;
  $('edit-prompt').value = prompt;
  ['btn-regen-one', 'btn-img-refine'].forEach(id => { if ($(id)) $(id).disabled = true; });
  targetSlide.loading = true; busyChanged();
  await renderSlideToCanvas($('slide-canvas'), targetSlide, targetIdx, state.slides.length, meta());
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
  const msg = exportIssuesMessage(slides);
  if (!msg) return true;
  const ok = typeof confirm === 'function' ? confirm(msg) : false;
  if (!ok) setStatus('stage3-status', 'Export annulé : des données sont à compléter ou à vérifier (voir l’encadré de la slide).', 'err');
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
      state.tagline = typeof d.tagline === 'string' ? d.tagline.slice(0, 80) : 'IA et transformation';
      state.theme = typeof d.theme === 'string' ? d.theme.slice(0, 120) : '';
      state.themeId = THEMES[d.themeId] ? d.themeId : (proj.universeId === 'marque' ? 'pure' : getUniverse(proj.universeId).themeId);
      state.visualStyle = VISUAL_STYLES.some(v => v.id === d.visualStyle) ? d.visualStyle : 'editorial';
      state.fontStyle = FONT_STYLES.some(x => x.id === d.fontStyle) ? d.fontStyle : 'modern';
      state.bgTexture = BG_TEXTURES.some(x => x.id === d.bgTexture) ? d.bgTexture : 'solid';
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
      state.activeDirection = imported.activeDirection;
      state.active = 0;
      syncControlsFromState();
      renderDaBox();
      saveLocal(true);
      goStep(3);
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
$('btn-coach-prev').addEventListener('click', () => { state.active--; clampActive(); resetCoachForSlide(); renderCoachView(); });
$('btn-coach-next').addEventListener('click', () => { state.active++; clampActive(); resetCoachForSlide(); renderCoachView(); });
$('btn-coach-rec').addEventListener('click', () => {
  if (coachDictation.isActive()) {
    coachDictation.stop();
    clearInterval(coachTimer);
    coachTimer = null;
    const res = updateCoachMetrics();
    if (res.words > 0) speak(`Score oral : ${res.score} sur 100. ${res.tips[0]}`, state.voiceReadout);
  } else {
    stopAllVoice('coach');
    coachTranscript = '';
    coachStart = Date.now();
    $('coach-transcript').textContent = 'Je vous écoute… présentez cette slide à voix haute.';
    setStatus('coach-status', '');
    if (coachDictation.start('')) {
      clearInterval(coachTimer);
      coachTimer = setInterval(updateCoachMetrics, 500);
    }
  }
});

// Raccourcis clavier PC
function stepSlide(delta, absolute = null) {
  if (!state.slides.length) return;
  const next = absolute !== null ? absolute : state.active + delta;
  if (next < 0 || next >= state.slides.length || next === state.active) return;
  state.active = next;
  clampActive();
  if (state.step === 3) { hidePhotoPicker(); renderStudio(false); }
  else { resetCoachForSlide(); renderCoachView(); }
}
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  const inField = !!e.target.closest('input,textarea,select');
  if (state.step === 1 && mod && e.key === 'Enter' && e.target.id === 'idea-input') {
    e.preventDefault(); $('btn-analyze').click(); return;
  }
  if (state.step === 3) {
    if (mod && e.key === 'Enter') {
      e.preventDefault();
      if ($('edit-command').value.trim()) runEditCommand(); else $('edit-command').focus();
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z') && !inField) {
      e.preventDefault(); undoLast(); return;
    }
    if ((mod && (e.key === 'k' || e.key === 'K')) || (!inField && e.key === '/')) {
      e.preventDefault(); $('edit-command').focus(); $('edit-command').select(); return;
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
function editFeedback(msg, isErr = false, actions = []) {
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
function hideEditFeedback() { $('edit-feedback')?.classList.add('hidden'); }

/* Historique d'annulation : états des slides des trois directions avant chaque modification faite par
 * « Ajouter sur cette slide » ou par la retouche (20 états au plus). Ctrl+Z hors champ de saisie. */
const undoHistory = createHistory(20);
let slideTextBusy = false;
let slideTextAbort = null;
function deckListsNow() {
  syncDirectionSlides();
  return state.directions?.length ? state.directions.map((d, i) => (i === state.activeDirection ? state.slides : (Array.isArray(d?.slides) ? d.slides : []))) : [state.slides];
}
function updateUndoButton() {
  const b = $('btn-undo');
  if (!b) return;
  const top = undoHistory.peek();
  b.disabled = !top || slideTextBusy;
  b.title = top ? `Annuler : ${top.label} (Ctrl+Z)` : 'Rien à annuler';
}
function pushUndo(label) {
  syncDirectionSlides();
  undoHistory.push(snapshotDeck({ slides: state.slides, directions: state.directions, activeDirection: state.activeDirection, active: state.active }, label));
  updateUndoButton();
}
function dropUndo() { undoHistory.pop(); updateUndoButton(); }
async function undoLast() {
  if (slideTextBusy) return;
  const snap = undoHistory.pop();
  updateUndoButton();
  if (!snap) { editFeedback('Rien à annuler.'); return; }
  const lists = restoreDeckLists(snap, deckListsNow());
  if (state.directions?.length && lists.length === state.directions.length) {
    state.directions.forEach((d, i) => { if (d) d.slides = lists[i]; });
    state.slides = state.directions[state.activeDirection].slides;
  } else {
    state.slides = lists[0];
    syncDirectionSlides();
  }
  // Annulation : toute requête d'image ou de réécriture en cours sur l'ancien état est abandonnée
  bumpDeckVersion();
  state.active = snap.active;
  clampActive();
  if (snap.activeDirection !== state.activeDirection && state.directions?.[snap.activeDirection]) await switchDirection(snap.activeDirection);
  saveLocal(true);
  await renderStudio(true);
  editFeedback(`Annulé : ${snap.label}.${undoHistory.size ? ' Annuler encore : Ctrl+Z.' : ''}`);
}
$('btn-undo')?.addEventListener('click', undoLast);

/** Portée de la barre : numéro et forme de la slide active, exemple de saisie adapté. */
function syncAddScope(idx, kind) {
  const h = formHint(kind);
  if ($('add-scope')) $('add-scope').textContent = `Slide ${String(idx + 1).padStart(2, '0')} · ${h.label}`;
  if ($('edit-command')) $('edit-command').placeholder = `${h.example.charAt(0).toUpperCase()}${h.example.slice(1)}, ou une consigne`;
}
function focusAddField() {
  const f = $('edit-command');
  if (!f) return;
  f.focus();
  $('add-bar')?.scrollIntoView({ block: 'nearest' });
  $('add-bar')?.classList.add('flash');
  setTimeout(() => $('add-bar')?.classList.remove('flash'), 700);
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
async function applySlideResult(idx, r) {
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
        const res = await applySlideResult(idx, { patch: {}, newSlides: r.propose });
        if (!res.changed) { dropUndo(); editFeedback(deckLimitMessage(), true); return; }
        // La fin d'un texte trop long reste dans le champ (jamais perdue en silence)
        $('edit-command').value = r.rest || '';
        autoGrowCommand();
        editFeedback(`${res.inserted > 1 ? `${res.inserted} nouvelles slides créées` : `Nouvelle slide ${idx + 2} créée`} juste après avec votre texte.${r.rest ? ' La fin du texte, qui ne tenait pas, est restée dans le champ.' : ''}${res.skipped ? ` ${deckLimitMessage()}` : ''}`);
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

async function runEditCommand() {
  const field = $('edit-command');
  const text = field.value.trim();
  if (!text || !state.slides.length || slideTextBusy) return;
  const idx = state.active;
  const slide = state.slides[idx];
  const kind = classifySlideText(text, { slideCount: state.slides.length, active: idx });
  if (kind === 'ambiguous') {
    editFeedback(`Texte trop court, consigne non comprise : écrivez ${formHint(slide?.kind).example} ou une consigne (« raccourcis la conclusion », « passe en radar »).`, true);
    return;
  }
  const btn = $('btn-apply-edit');
  btn.disabled = true;
  slideTextBusy = true;
  pushUndo(kind === 'instruction' ? `« ${text.length > 40 ? `${text.slice(0, 38)}…` : text} »` : `ajout sur la slide ${idx + 1}`);
  let changed = false;
  try {
    changed = kind === 'instruction' ? await runSlideInstruction(text, idx) : await runSlideContent(text, idx);
    if (changed) { field.value = ''; autoGrowCommand(); }
  } catch (e) {
    editFeedback(e?.message || 'Modification impossible.', true);
  } finally {
    slideTextBusy = false;
    if (!changed) dropUndo();
    btn.disabled = false;
    updateUndoButton();
  }
}
$('btn-apply-edit')?.addEventListener('click', runEditCommand);
// Entrée : appliquer · Maj+Entrée : retour à la ligne
$('edit-command')?.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); runEditCommand(); }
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
    // Aperçus d'animation et dialogues ouverts
    revokeAnimPreview();
    ['post-dialog', 'anim-dialog'].forEach(id => { if ($(id)?.open) $(id).close(); });
    // État du projet : valeurs d'un projet vierge, préférences conservées
    const keep = { fontPair: state.fontPair, voiceReadout: state.voiceReadout };
    for (const k of Object.keys(state)) if (!(k in INITIAL_STATE)) delete state[k];
    Object.assign(state, JSON.parse(JSON.stringify(INITIAL_STATE)), keep, { slides: [], directions: [], diagnostic: null, step: 1 });
    undoHistory.clear();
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
    hideEditFeedback();
    hidePhotoPicker();
    ['stage2-status', 'stage3-status', 'coach-status'].forEach(id => $(id)?.classList.add('hidden'));
    $('btn-brand-clear')?.classList.add('hidden');
    setSaveIndicator('');
    coachTranscript = '';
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

// Panneau d'outils : onglets = ancres vers les sections, onglet actif suivant le défilement.
(() => {
  const tabs = $('insp-tabs');
  const scroller = $('insp-scroll');
  if (!tabs || !scroller) return;
  const setActive = id => tabs.querySelectorAll('.insp-tab').forEach(t => {
    const on = t.dataset.target === id;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', String(on));
  });
  tabs.addEventListener('click', e => {
    const t = e.target.closest('.insp-tab');
    const sec = t && $(t.dataset.target);
    if (!sec) return;
    setActive(t.dataset.target);
    scroller.scrollTo({ top: sec.offsetTop - scroller.offsetTop, behavior: 'smooth' });
  });
  let raf = 0;
  scroller.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const secs = [...scroller.querySelectorAll('.insp-sec')];
      const y = scroller.scrollTop + 40;
      let cur = secs[0]?.id;
      for (const sec of secs) if (sec.offsetTop - scroller.offsetTop <= y) cur = sec.id;
      if (cur) setActive(cur);
    });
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
  saveLocal(true);
  if (state.slides.length) await renderStudio(true);
  if (label) setStatus('stage3-status', label, 'ok');
}

$('font-pair-grid')?.addEventListener('click', e => {
  const b = e.target.closest('.fontpair-card');
  if (!b) return;
  const p = getFontPair(b.dataset.pair);
  applyFontSettings({ id: p.id }, `Police « ${p.label} » appliquée (${p.note}) sur tout le support.`);
});
let scaleTimer = 0;
$('font-title-scale')?.addEventListener('input', e => {
  const v = Number(e.target.value) / 100;
  if ($('font-title-scale-val')) $('font-title-scale-val').textContent = `${Math.round(v * 100)} %`;
  clearTimeout(scaleTimer);
  scaleTimer = setTimeout(() => applyFontSettings({ titleScale: v }), 120);
});
$('font-weight-pills')?.addEventListener('click', e => {
  const b = e.target.closest('.shape-pill');
  if (!b || b.disabled) return;
  applyFontSettings({ weight: b.dataset.weight }, `Graisse des titres : ${WEIGHT_LABELS[b.dataset.weight] || b.dataset.weight}.`);
});
renderFontPicker();
ensureFontsLoaded(state.fontPair).catch(() => {});
