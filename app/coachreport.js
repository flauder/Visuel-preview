/* Interface Compte rendu Coach oral : historique (10 essais), rendu DOM,
 * graphique de progression <canvas> et export PDF A4 via jsPDF (local).
 * canUseGemini est passé en paramètre depuis app/main.js (ne duplique pas localAnalysisOnly).
 */
import { FILLERS } from './coach.js';
import { formatDuration, computeScoreProgression, formatReportText, FILLER_CAPTURE_NOTE } from './engine/coachreport.js';
import { buildRetryPlan } from './engine/coachinsight.js';
import { buildExpertReview } from './engine/coachexpert.js';
import { loadScript, slugify } from './exports.js';

export const COACH_HISTORY_KEY = 'studio.coachHistory';
export const MAX_COACH_HISTORY = 10;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

const strList = (v, n = 6, len = 40) => (Array.isArray(v) ? v.slice(0, n).map(x => String(x).slice(0, len)) : []);
const num = (v, d = null) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
function cleanCoverage(c) {
  if (!c || typeof c !== 'object') return null;
  return { hasSpeech: !!c.hasSpeech, reading: !!c.reading, coverage: Math.max(0, Math.min(100, Math.round(num(c.coverage, 0)))), messageCovered: !!c.messageCovered,
    figures: strList(c.figures), figuresSaid: strList(c.figuresSaid), figuresMissed: strList(c.figuresMissed), termsSaid: strList(c.termsSaid, 10), termsMissed: strList(c.termsMissed, 5) };
}
function cleanVoice(v) {
  if (!v || typeof v !== 'object') return null;
  return { speechSec: num(v.speechSec, 0), pauses: num(v.pauses, 0), longPauses: num(v.longPauses, 0), longestSilenceSec: num(v.longestSilenceSec, 0),
    pausesPerMin: num(v.pausesPerMin, 0), variationDb: num(v.variationDb), levelDb: num(v.levelDb),
    expressiveness: ['flat', 'ok', 'lively', 'none'].includes(v.expressiveness) ? v.expressiveness : 'none', level: ['low', 'ok', 'none'].includes(v.level) ? v.level : 'none' };
}

function sanitizeHistoryItem(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !Array.isArray(raw.slides)) return null;
  return {
    id: raw.id.slice(0, 48),
    date: typeof raw.date === 'string' ? raw.date : new Date().toISOString(),
    projectTitle: String(raw.projectTitle || 'Présentation').slice(0, 120),
    totalSec: Math.max(0, Math.round(Number(raw.totalSec) || 0)),
    totalWords: Math.max(0, Math.round(Number(raw.totalWords) || 0)),
    avgWpm: typeof raw.avgWpm === 'number' && Number.isFinite(raw.avgWpm) ? Math.round(raw.avgWpm) : null,
    totalFillers: Math.max(0, Math.round(Number(raw.totalFillers) || 0)),
    globalScore: typeof raw.globalScore === 'number' && Number.isFinite(raw.globalScore) ? Math.round(raw.globalScore) : null,
    totalSlides: Math.max(0, Math.round(Number(raw.totalSlides) || raw.slides.length)),
    visitedSlides: Math.max(0, Math.round(Number(raw.visitedSlides) || 0)),
    spokenSlides: Math.max(0, Math.round(Number(raw.spokenSlides) || 0)),
    fillerSummary: Array.isArray(raw.fillerSummary) ? raw.fillerSummary.slice(0, 20) : [],
    strengths: Array.isArray(raw.strengths) ? raw.strengths.slice(0, 4).map(String) : [],
    improvements: Array.isArray(raw.improvements) ? raw.improvements.slice(0, 4).map(String) : [],
    retryPlan: Array.isArray(raw.retryPlan) ? raw.retryPlan.slice(0, 3).map(x => ({ index: num(x?.index, 0), why: strList(x?.why, 4, 80) })) : null,
    voice: cleanVoice(raw.voice), coverageAvg: num(raw.coverageAvg), messagesPassed: num(raw.messagesPassed, 0), spokenWithContent: num(raw.spokenWithContent, 0),
    figuresMissed: Array.isArray(raw.figuresMissed) ? raw.figuresMissed.slice(0, 20).map(f => ({ slide: num(f?.slide, 0), figure: String(f?.figure || '').slice(0, 40) })) : [], figuresTotal: num(raw.figuresTotal, 0),
    slides: raw.slides.slice(0, 50).map((s, idx) => ({
      index: Number.isInteger(s?.index) ? s.index : idx,
      title: String(s?.title || `Slide ${idx + 1}`).slice(0, 160),
      elapsedSec: Math.max(0, Math.round(Number(s?.elapsedSec) || 0)),
      words: Math.max(0, Math.round(Number(s?.words) || 0)),
      wpm: typeof s?.wpm === 'number' && Number.isFinite(s.wpm) ? Math.round(s.wpm) : null,
      fillers: Math.max(0, Math.round(Number(s?.fillers) || 0)),
      fillerCounts: s?.fillerCounts && typeof s.fillerCounts === 'object' ? s.fillerCounts : {},
      score: typeof s?.score === 'number' && Number.isFinite(s.score) ? Math.round(s.score) : null,
      durationStatus: ['ok', 'long', 'short', 'skipped'].includes(s?.durationStatus) ? s.durationStatus : 'ok',
      durationLabel: String(s?.durationLabel || ''),
      wpmStatus: ['ok', 'fast', 'slow', 'none'].includes(s?.wpmStatus) ? s.wpmStatus : 'none',
      wpmLabel: String(s?.wpmLabel || '—'),
      transcript: String(s?.transcript || '').slice(0, 6000),
      visited: !!s?.visited,
      coverage: cleanCoverage(s?.coverage), voice: cleanVoice(s?.voice)
    }))
  };
}

export function loadCoachHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(COACH_HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(sanitizeHistoryItem).filter(Boolean).slice(0, MAX_COACH_HISTORY) : [];
  } catch { return []; }
}

export function saveCoachRun(report) {
  const clean = sanitizeHistoryItem(report);
  if (!clean) return loadCoachHistory();
  const next = [clean, ...loadCoachHistory().filter(r => r.id !== clean.id)].slice(0, MAX_COACH_HISTORY);
  try {
    localStorage.setItem(COACH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    try {
      const compact = next.map((r, i) => (i === 0 ? r : { ...r, slides: r.slides.map(s => ({ ...s, transcript: s.transcript.slice(0, 400) })) }));
      localStorage.setItem(COACH_HISTORY_KEY, JSON.stringify(compact));
    } catch { /* quota */ }
  }
  return next;
}

export function clearCoachHistory() {
  try { localStorage.removeItem(COACH_HISTORY_KEY); } catch { /* ignoré */ }
}

function formatDateLong(iso) {
  try { return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso)); }
  catch { return String(iso || ''); }
}

function formatDateShort(iso) {
  try {
    const d = new Date(iso);
    return `${new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' }).format(d)} · ${new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(d)}`;
  } catch { return ''; }
}

function highlightFillersHtml(text) {
  const src = String(text || '');
  if (!src) return '';
  const out = [];
  let cursor = 0, m;
  FILLERS.lastIndex = 0;
  while ((m = FILLERS.exec(src)) !== null) {
    const term = m[1];
    if (!term) continue;
    const start = m.index + m[0].lastIndexOf(term);
    const end = start + term.length;
    if (start > cursor) out.push(esc(src.slice(cursor, start)));
    out.push(`<mark class="cr-filler-mark">${esc(src.slice(start, end))}</mark>`);
    cursor = end;
  }
  if (cursor < src.length) out.push(esc(src.slice(cursor)));
  return out.join('');
}

export function syncCoachGeminiVisibility(canUseGemini) {
  const sec = $('cr-gemini-section');
  if (!sec) return false;
  const allowed = typeof canUseGemini === 'function' ? !!canUseGemini() : !!canUseGemini;
  sec.classList.toggle('hidden', !allowed);
  $('cr-qa-section')?.classList.toggle('hidden', !allowed);
  return allowed;
}

export function renderProgressionChart(canvas, history = [], activeId = '') {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue('--bg-2').trim() || '#fdfcf9';
  const line = cs.getPropertyValue('--line').trim() || '#e5dfd4';
  const ink = cs.getPropertyValue('--ink').trim() || '#1a1916';
  const muted = cs.getPropertyValue('--muted').trim() || '#6b665c';
  const accent = cs.getPropertyValue('--accent').trim() || '#7d6232';

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.max(260, canvas.clientWidth || 500);
  const cssH = 148;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  const items = [...history].reverse().filter(h => h && typeof h.globalScore === 'number');
  if (!items.length) {
    ctx.fillStyle = muted;
    ctx.font = '400 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Aucun score enregistré pour le moment.', cssW / 2, cssH / 2 + 4);
    return;
  }

  const padL = 34, padR = 22, padT = 26, padB = 30;
  const gw = cssW - padL - padR, gh = cssH - padT - padB;
  const yOf = sc => padT + gh - ((Math.max(30, Math.min(100, sc)) - 30) / 70) * gh;

  ctx.font = '500 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'right';
  for (const lvl of [40, 70, 100]) {
    const y = Math.round(yOf(lvl)) + 0.5;
    ctx.strokeStyle = line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cssW - padR, y); ctx.stroke();
    ctx.fillStyle = muted;
    ctx.fillText(String(lvl), padL - 8, y + 3);
  }

  const pts = items.map((h, i) => ({
    x: items.length === 1 ? padL + gw / 2 : padL + (gw * i) / (items.length - 1),
    y: yOf(h.globalScore), score: h.globalScore, id: h.id,
    label: formatDateShort(h.date).split(' · ')[0] || `#${i + 1}`
  }));

  if (pts.length > 1) {
    ctx.strokeStyle = accent; ctx.lineWidth = 2;
    ctx.beginPath();
    pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  for (const p of pts) {
    const active = p.id === activeId;
    ctx.beginPath(); ctx.arc(p.x, p.y, active ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = active ? ink : bg; ctx.fill();
    ctx.strokeStyle = active ? ink : accent; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = active ? ink : muted;
    ctx.font = `${active ? '700' : '500'} 11px Inter, system-ui, sans-serif`;
    ctx.fillText(String(p.score), p.x, p.y - 10);
    ctx.fillStyle = muted; ctx.font = '400 10px Inter, system-ui, sans-serif';
    ctx.fillText(p.label, p.x, cssH - 10);
  }
}

export function renderCoachReport(report, history = [], { canUseGemini = false, slides = [] } = {}) {
  if (!report) return;
  renderExpertReview(report.targeted ? null : buildExpertReview(report, slides));
  const prog = computeScoreProgression(history, report);

  $('cr-title').textContent = report.projectTitle || 'Compte rendu de répétition';
  $('cr-meta').textContent = `${formatDateLong(report.date)} · ${report.visitedSlides} / ${report.totalSlides} slide${report.totalSlides > 1 ? 's' : ''} répétée${report.visitedSlides > 1 ? 's' : ''}`;
  $('cr-score').textContent = report.globalScore !== null ? `${report.globalScore} / 100` : '—';
  $('cr-progression').textContent = prog.label;
  $('cr-kpi-score-box').className = 'cr-kpi cr-kpi-score' + (report.globalScore === null ? '' : report.globalScore >= 80 ? ' is-ok' : report.globalScore < 65 ? ' is-warn' : '');

  $('cr-duration').textContent = formatDuration(report.totalSec);
  const longN = report.slides.filter(s => s.durationStatus === 'long').length;
  const shortN = report.slides.filter(s => s.durationStatus === 'short').length;
  const durHints = [longN ? `${longN} trop longue${longN > 1 ? 's' : ''}` : '', shortN ? `${shortN} trop courte${shortN > 1 ? 's' : ''}` : ''].filter(Boolean);
  $('cr-coverage').textContent = durHints.length ? durHints.join(' · ') : `${report.visitedSlides} / ${report.totalSlides} slides couvertes`;

  $('cr-wpm').textContent = report.avgWpm !== null ? `${report.avgWpm} mots/min` : '—';
  $('cr-kpi-wpm-box').className = 'cr-kpi' + (report.avgWpm === null ? '' : (report.avgWpm >= 115 && report.avgWpm <= 160 ? ' is-ok' : ' is-warn'));
  $('cr-wpm-note').textContent = report.totalWords > 0 ? `${report.totalWords} mot${report.totalWords > 1 ? 's' : ''} · cible 125–155` : 'Aucune parole transcrite';

  $('cr-fillers').textContent = String(report.totalFillers);
  $('cr-kpi-fillers-box').className = 'cr-kpi' + (report.totalWords === 0 ? '' : report.totalFillers === 0 ? ' is-ok' : report.totalFillers > 3 ? ' is-warn' : '');
  $('cr-fillers-note').textContent = report.totalFillers === 0
    ? (report.totalWords > 0 ? 'Aucun détecté (hésitations brèves possibles)' : 'Aucune parole transcrite')
    : `Principal : « ${report.fillerSummary[0]?.term || ''} » (${report.fillerSummary[0]?.count || 0}×)`;

  $('cr-strengths').innerHTML = (report.strengths || []).map(t => `<li>${esc(t)}</li>`).join('');
  $('cr-improvements').innerHTML = (report.improvements || []).map(t => `<li>${esc(t)}</li>`).join('');

  $('cr-slides-summary').textContent = `${report.totalSlides} page${report.totalSlides > 1 ? 's' : ''}`;
  $('cr-slides-body').innerHTML = (report.slides || []).map(s => {
    const badge = s.durationStatus === 'long' ? 'is-err' : s.durationStatus === 'short' ? 'is-warn' : s.durationStatus === 'skipped' ? 'is-muted' : 'is-ok';
    const wpmCls = s.wpmStatus === 'fast' || s.wpmStatus === 'slow' ? 'cr-cell-warn' : '';
    const fl = s.fillers > 0 ? `${s.fillers} <small class="cr-sub">(${Object.entries(s.fillerCounts || {}).map(([k, v]) => `${esc(k)} ×${v}`).join(', ')})</small>` : '0';
    return `<tr class="cr-row-${esc(s.durationStatus)}">
      <td class="cr-col-slide"><span class="cr-snum">${String(s.index + 1).padStart(2, '0')}</span><span class="cr-stitle">${esc(s.title)}</span></td>
      <td class="cr-num">${s.visited ? esc(formatDuration(s.elapsedSec)) : '—'}</td>
      <td class="cr-num ${wpmCls}">${s.wpm !== null ? `${s.wpm} <small class="cr-sub">m/min</small>` : '—'}</td>
      <td class="cr-num">${fl}</td>
      <td class="cr-num">${messageCell(s)}</td>
      <td class="cr-num">${s.score !== null ? `${s.score}/100` : '—'}</td>
      <td><span class="cr-badge ${badge}">${esc(s.durationLabel)}</span></td>
    </tr>`;
  }).join('');

  $('cr-fillers-count').textContent = `${report.totalFillers} au total`;
  if ($('cr-fillers-caveat')) $('cr-fillers-caveat').textContent = FILLER_CAPTURE_NOTE;
  $('cr-fillers-detail').innerHTML = !report.fillerSummary?.length
    ? `<p class="p-muted">${report.totalWords > 0 ? 'Aucun mot de remplissage détecté sur l’ensemble de la répétition.' : 'Aucun mot de remplissage mesuré (aucune parole transcrite).'}</p>`
    : `<ul class="cr-filler-list">${report.fillerSummary.map(f => `<li><strong class="cr-filler-term">« ${esc(f.term)} »</strong><span class="cr-filler-slides">Slide${f.slides.length > 1 ? 's' : ''} ${f.slides.join(', ')}</span><span class="cr-filler-qty">${f.count}×</span></li>`).join('')}</ul>`;

  $('btn-cr-clear-history')?.classList.toggle('hidden', history.length === 0);
  $('cr-history-list').innerHTML = !history.length
    ? '<li class="p-muted">Aucune répétition enregistrée dans ce navigateur.</li>'
    : history.map((item, idx) => {
      const prev = history.slice(idx + 1).find(x => typeof x.globalScore === 'number');
      let deltaHtml = '';
      if (typeof item.globalScore === 'number' && prev) {
        const d = item.globalScore - prev.globalScore;
        deltaHtml = `<span class="cr-delta ${d > 0 ? 'is-up' : d < 0 ? 'is-down' : 'is-flat'}" title="Écart vs essai précédent">${d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : '='}</span>`;
      }
      return `<li><button type="button" class="cr-hist-item" data-hid="${esc(item.id)}" aria-current="${item.id === report.id ? 'true' : 'false'}">
        <span class="cr-hist-date">${esc(formatDateShort(item.date))}</span>
        <span class="cr-hist-name">${esc(item.projectTitle)}</span>
        <span class="cr-hist-meta">${esc(formatDuration(item.totalSec))}${item.avgWpm !== null ? ` · ${item.avgWpm} m/m` : ''}</span>
        <span class="cr-hist-score">${item.globalScore !== null ? `${item.globalScore}/100` : '—'}${deltaHtml}</span>
      </button></li>`;
    }).join('');

  const drawChart = () => renderProgressionChart($('cr-history-canvas'), history, report.id);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(drawChart); else drawChart();
  syncCoachGeminiVisibility(canUseGemini);

  $('cr-words-total').textContent = `${report.totalWords} mot${report.totalWords > 1 ? 's' : ''}`;
  $('cr-transcripts').innerHTML = (report.slides || []).map(s => `<div class="cr-tr-item">
    <div class="cr-tr-head">
      <strong><span class="cr-snum">${String(s.index + 1).padStart(2, '0')}</span> ${esc(s.title)}</strong>
      <span class="meta-count">${esc(formatDuration(s.elapsedSec))}${s.words > 0 ? ` · ${s.words} mot${s.words > 1 ? 's' : ''} · ${s.wpm} mots/min` : ''}${s.fillers > 0 ? ` · ${s.fillers} remplissage${s.fillers > 1 ? 's' : ''}` : ''}</span>
    </div>
    <p class="cr-tr-text${s.transcript ? '' : ' is-empty'}">${s.transcript ? highlightFillersHtml(s.transcript) : 'Aucune parole enregistrée sur cette slide.'}</p>
    <div class="cr-tr-audio" data-audio-idx="${s.index}"></div>
  </div>`).join('');

  renderVoiceCard(report);
  renderRetryPlan(report);
}

function messageCell(s) {
  const c = s.coverage;
  if (!c || !c.hasSpeech) return s.words > 0 ? '<small class="cr-sub">trop court pour juger</small>' : '—';
  const miss = c.figuresMissed?.length ? ` <small class="cr-sub">oublié : ${c.figuresMissed.map(esc).join(', ')}</small>` : '';
  if (c.reading) return `<span class="cr-badge is-warn">Lu</span>${miss}`;
  return `<span class="cr-badge ${c.messageCovered ? 'is-ok' : 'is-warn'}">${c.messageCovered ? 'Passé' : 'Non passé'}</span>${miss}`;
}

function renderVoiceCard(report) {
  const card = $('cr-voice-card'); const box = $('cr-voice-body'); if (!card || !box) return;
  const v = report.voice;
  card.classList.toggle('hidden', !v);
  if (!v) { box.innerHTML = ''; $('cr-voice-count').textContent = ''; return; }
  $('cr-voice-count').textContent = `${formatDuration(v.speechSec)} de parole`;
  box.innerHTML = `<div class="cr-voice-grid">
    <div><strong>${v.pauses}</strong><span>pauses marquées (≥ 0,5 s), soit ${v.pausesPerMin} par minute</span></div>
    <div><strong>${String(v.longestSilenceSec).replace('.', ',')} s</strong><span>plus long silence · ${v.longPauses} de plus de 2 s</span></div>
  </div>`;
}

/** Plan de répétition ciblée : liste des slides à refaire et état du bouton. */
export function renderRetryPlan(report) {
  const plan = buildRetryPlan(report);
  const btn = $('btn-cr-retry');
  if (!$('cr-retry-text')) return plan;
  if (report?.targeted) {
    $('cr-retry-text').textContent = `Essai ciblé sur ${report.targets.length > 1 ? 'les slides' : 'la slide'} ${report.targets.map(i => i + 1).join(', ')}.`;
  } else {
    $('cr-retry-text').textContent = plan.length
      ? `Ne refaites que ${plan.length > 1 ? `les slides ${plan.map(p => p.index + 1).join(' et ')}` : `la slide ${plan[0].index + 1}`}, puis comparez avant / après.`
      : 'Aucune slide prioritaire à refaire sur cet essai.';
  }
  $('cr-retry-list').innerHTML = plan.map(p => `<li><span class="cr-snum">${String(p.index + 1).padStart(2, '0')}</span><span>${esc(report.slides[p.index]?.title || '')} <small class="cr-sub">${esc(p.why.join(' · '))}</small></span></li>`).join('');
  if (btn) {
    btn.classList.toggle('hidden', !plan.length);
    btn.dataset.targets = plan.map(p => p.index).join(',');
    btn.textContent = plan.length ? `Refaire ${plan.length > 1 ? `les slides ${plan.map(p => p.index + 1).join(' et ')}` : `la slide ${plan[0].index + 1}`}` : 'Refaire ces slides';
  }
  return plan;
}

/** Tableau avant / après d'une répétition ciblée. */
export function renderCompare(rows) {
  const box = $('cr-compare'); if (!box) return;
  if (!rows || !rows.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  const delta = (v, unit, higherBetter = true) => {
    if (v === null || v === undefined) return '—';
    if (v === 0) return '=';
    const good = higherBetter ? v > 0 : v < 0;
    return `<span class="${good ? 'cr-up' : 'cr-down'}">${v > 0 ? '+' : '−'}${Math.abs(v)}${unit}</span>`;
  };
  box.innerHTML = `<p class="field-label">Avant / après</p><table><thead><tr><th>Slide</th><th>Score</th><th>Message</th><th>Durée</th></tr></thead><tbody>${rows.map(r => `<tr>
    <td><span class="cr-snum">${String(r.index + 1).padStart(2, '0')}</span> ${esc(r.title)}</td>
    <td>${r.before.score ?? '—'} → ${r.after.score ?? '—'} ${delta(r.delta.score, '')}</td>
    <td>${r.before.coverage ?? '—'} % → ${r.after.coverage ?? '—'} % ${delta(r.delta.coverage, ' pts')}</td>
    <td>${formatDuration(r.before.sec || 0)} → ${formatDuration(r.after.sec || 0)}</td>
  </tr>`).join('')}</tbody></table>`;
  box.classList.remove('hidden');
}

/** Lecteurs audio par slide (URL d'objet en mémoire, session en cours uniquement). */
export function renderCoachClips(clipUrls = new Map()) {
  document.querySelectorAll('.cr-tr-audio').forEach(el => {
    const urls = clipUrls.get(Number(el.dataset.audioIdx)) || [];
    if (urls.length) {
      el.innerHTML = urls.map((u, k) => `<div class="cr-audio-row">${urls.length > 1 ? `<small class="cr-sub">Passage ${k + 1}</small>` : ''}<audio controls preload="metadata" src="${esc(u)}"></audio></div>`).join('');
    } else {
      el.innerHTML = '';
    }
  });
}

/** Questions-réponses : affichage des questions et des zones de réponse. */
export function renderQaQuestions(questions = []) {
  const body = $('cr-qa-body'); if (!body) return;
  if (!questions.length) { body.classList.add('hidden'); body.innerHTML = ''; $('cr-qa-actions')?.classList.add('hidden'); return; }
  body.innerHTML = questions.map((q, i) => `<div class="cr-qa-item">
    <p class="cr-qa-q"><span class="cr-snum">Q${i + 1}</span> ${esc(q)}</p>
    <textarea id="cr-qa-answer-${i}" data-qa="${i}" placeholder="Votre réponse (dictée ou clavier)"></textarea>
    <div class="cr-qa-row"><button type="button" class="btn btn-quiet btn-sm cr-qa-mic" data-qa-mic="${i}" data-icon="mic">Répondre à voix haute</button></div>
  </div>`).join('');
  body.classList.remove('hidden');
  $('cr-qa-actions')?.classList.remove('hidden');
  const res = $('cr-qa-result'); if (res) { res.classList.add('hidden'); res.innerHTML = ''; }
}

export function renderQaEvaluation(questions, answers, evaluation) {
  const box = $('cr-qa-result'); if (!box) return;
  if (!evaluation) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.innerHTML = `${evaluation.summary ? `<p><strong>Synthèse :</strong> ${esc(evaluation.summary)}</p>` : ''}${evaluation.items.map((it, i) => `<div class="cr-qa-item">
    <p class="cr-qa-q"><span class="cr-snum">Q${i + 1}</span> ${esc(questions[i] || '')} <span class="cr-badge ${it.score >= 7 ? 'is-ok' : 'is-warn'}">${it.score} / 10</span></p>
    <p>${esc(it.feedback)}</p>
    ${it.better ? `<p class="cr-qa-better"><strong>Réponse plus percutante :</strong> ${esc(it.better)}</p>` : ''}
  </div>`).join('')}`;
  box.classList.remove('hidden');
}

export function renderGeminiAdvice(advice) {
  const box = $('cr-gemini-body');
  if (!box) return;
  if (!advice) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  const blocks = [];
  if (advice.verdict) blocks.push(`<p class="cr-gemini-summary"><strong>${esc(advice.verdict)}</strong></p>`);
  if (advice.summary) blocks.push(`<p class="cr-gemini-summary">${esc(advice.summary)}</p>`);
  if (advice.faults?.length) blocks.push(`<div><p class="field-label">Les fautes qui vous coûtent le plus</p>${advice.faults.map(f => `<div class="cr-fix">
    <div class="cr-fix-head">${f.slide ? `<span class="cr-snum">${String(f.slide).padStart(2, '0')}</span>` : ''}<strong>${esc(f.problem)}</strong></div>
    ${f.quote ? `<p class="cr-fix-said"><span>Vous avez dit</span> « ${esc(f.quote)} »</p>` : ''}
    ${f.why ? `<p class="cr-crit-ev">${esc(f.why)}</p>` : ''}
    ${f.rewrite ? `<p class="cr-fix-model"><span>À dire</span> « ${esc(f.rewrite)} »</p>` : ''}
  </div>`).join('')}</div>`);
  if (advice.opening) blocks.push(`<div class="cr-fix"><div class="cr-fix-head"><strong>Votre ouverture idéale</strong></div><p class="cr-fix-model"><span>À dire</span> « ${esc(advice.opening)} »</p></div>`);
  if (advice.closing) blocks.push(`<div class="cr-fix"><div class="cr-fix-head"><strong>Votre conclusion idéale</strong></div><p class="cr-fix-model"><span>À dire</span> « ${esc(advice.closing)} »</p></div>`);
  if (advice.exercises?.length) blocks.push(`<div><p class="field-label">Exercices avant le prochain essai</p><ol class="da-tips">${advice.exercises.map(d => `<li>${esc(d)}</li>`).join('')}</ol></div>`);
  if (advice.delivery?.length) blocks.push(`<div><p class="field-label">Voix, rythme et pauses</p><ul class="da-tips">${advice.delivery.map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>`);
  if (advice.structure?.length) blocks.push(`<div><p class="field-label">Clarté et transitions</p><ul class="da-tips">${advice.structure.map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>`);
  if (advice.slideNotes?.length) blocks.push(`<div><p class="field-label">Notes ciblées par slide</p><ul class="da-tips">${advice.slideNotes.map(n => `<li><b>Slide ${n.slide}</b> — ${esc(n.advice)}</li>`).join('')}</ul></div>`);
  box.innerHTML = blocks.join('');
  box.classList.remove('hidden');
}

function pdfSafe(s) {
  return String(s ?? '').replace(/\u2212/g, '-').replace(/\u2192/g, '->').replace(/[\u00A0\u202F]/g, ' ')
    .replace(/[’‘]/g, '\'').replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[—–]/g, '-').replace(/œ/g, 'oe').replace(/Œ/g, 'OE');
}

export async function exportCoachReportPdf(report, { history = [], geminiAdvice = null } = {}) {
  if (!report) throw new Error('Aucun compte rendu à exporter.');
  await loadScript('vendor/jspdf.umd.min.js', () => !!window.jspdf?.jsPDF);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const W = 210, H = 297, M = 18, CW = W - M * 2, BOTTOM = H - 18;
  const INK = [26, 25, 22], SOFT = [74, 70, 63], MUTED = [107, 102, 92], ACCENT = [125, 98, 50];
  const LINE = [212, 204, 190], BG = [247, 244, 238], OK = [79, 107, 74], WARN = [154, 100, 32], ERR = [164, 72, 59];
  let y = 18, pageNum = 1;

  const drawFooter = () => {
    pdf.setDrawColor(...LINE); pdf.setLineWidth(0.25); pdf.line(M, H - 13, W - M, H - 13);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    pdf.text(pdfSafe('Studio Exécutif · Compte rendu du Coach oral'), M, H - 8.5);
    pdf.text(`Page ${pageNum}`, W - M, H - 8.5, { align: 'right' });
  };
  const newPage = () => { drawFooter(); pdf.addPage('a4', 'portrait'); pageNum++; y = 18; };
  const ensureSpace = n => { if (y + n > BOTTOM) newPage(); };
  const sectionHeading = title => {
    ensureSpace(14); y += 4;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(...ACCENT);
    pdf.text(pdfSafe(title.toUpperCase()), M, y); y += 2.5;
    pdf.setDrawColor(...LINE); pdf.setLineWidth(0.3); pdf.line(M, y, W - M, y); y += 5.5;
  };
  const writeList = (items, color = INK) => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(...color);
    items.forEach((item, i) => {
      const lines = pdf.splitTextToSize(pdfSafe(`${i + 1}. ${item}`), CW - 4);
      ensureSpace(lines.length * 4.6 + 2);
      pdf.text(lines, M + 2, y); y += lines.length * 4.6 + 1.8;
    });
  };

  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); pdf.setTextColor(...ACCENT);
  pdf.text(pdfSafe('STUDIO EXÉCUTIF · COMPTE RENDU DU COACH ORAL'), M, y); y += 7;
  pdf.setFontSize(17); pdf.setTextColor(...INK);
  const tLines = pdf.splitTextToSize(pdfSafe(report.projectTitle || 'Compte rendu de répétition'), CW);
  pdf.text(tLines, M, y); y += tLines.length * 7 + 1;
  const prog = computeScoreProgression(history, report);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(...MUTED);
  pdf.text(pdfSafe(`${formatDateLong(report.date)} · ${report.visitedSlides} / ${report.totalSlides} slides répétées`), M, y); y += 6;

  const boxW = CW / 4, boxH = 22;
  pdf.setFillColor(...BG); pdf.setDrawColor(...LINE); pdf.setLineWidth(0.3); pdf.rect(M, y, CW, boxH, 'FD');
  [
    { l: 'SCORE GLOBAL', v: report.globalScore !== null ? `${report.globalScore} / 100` : '-', s: prog.label },
    { l: 'DURÉE TOTALE', v: formatDuration(report.totalSec), s: `${report.visitedSlides}/${report.totalSlides} slides` },
    { l: 'DÉBIT MOYEN', v: report.avgWpm !== null ? `${report.avgWpm} m/min` : '-', s: `${report.totalWords} mots` },
    { l: 'REMPLISSAGE', v: String(report.totalFillers), s: report.fillerSummary[0] ? `"${report.fillerSummary[0].term}" x${report.fillerSummary[0].count}` : 'Aucun' }
  ].forEach((k, i) => {
    const x = M + i * boxW;
    if (i > 0) { pdf.setDrawColor(...LINE); pdf.line(x, y, x, y + boxH); }
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(...MUTED); pdf.text(pdfSafe(k.l), x + 3.5, y + 5.5);
    pdf.setFontSize(13); pdf.setTextColor(...INK); pdf.text(pdfSafe(k.v), x + 3.5, y + 13);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(...SOFT);
    pdf.text(pdf.splitTextToSize(pdfSafe(k.s), boxW - 6)[0] || '', x + 3.5, y + 18.5);
  });
  y += boxH + 5;

  sectionHeading('Points forts'); writeList(report.strengths || []);
  sectionHeading('Axes d’amélioration'); writeList(report.improvements || []);

  sectionHeading('Détail par slide');
  const cols = [0, 74, 96, 120, 140, 156];
  const drawHead = () => {
    ensureSpace(10); pdf.setFillColor(...BG); pdf.rect(M, y - 4, CW, 7, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    ['SLIDE', 'DURÉE', 'DÉBIT', 'TICS', 'SCORE', 'REPÈRE'].forEach((h, i) => pdf.text(pdfSafe(h), M + cols[i] + 1.5, y + 0.5));
    y += 6;
  };
  drawHead();
  for (const s of report.slides || []) {
    const tw = pdf.splitTextToSize(pdfSafe(`${String(s.index + 1).padStart(2, '0')} · ${s.title}`), 70);
    const rh = Math.max(6.5, tw.length * 4.2 + 2.5);
    if (y + rh > BOTTOM) { newPage(); drawHead(); }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.setTextColor(...INK);
    pdf.text(tw, M + cols[0] + 1.5, y);
    pdf.text(pdfSafe(s.visited ? formatDuration(s.elapsedSec) : '-'), M + cols[1] + 1.5, y);
    pdf.text(pdfSafe(s.wpm !== null ? `${s.wpm} m/m` : '-'), M + cols[2] + 1.5, y);
    pdf.text(String(s.fillers), M + cols[3] + 1.5, y);
    pdf.text(s.score !== null ? `${s.score}/100` : '-', M + cols[4] + 1.5, y);
    pdf.setTextColor(...(s.durationStatus === 'long' ? ERR : s.durationStatus === 'short' ? WARN : s.durationStatus === 'ok' ? OK : MUTED));
    pdf.text(pdfSafe(s.durationLabel).slice(0, 18), M + cols[5] + 1.5, y);
    pdf.setDrawColor(...LINE); pdf.setLineWidth(0.15); pdf.line(M, y + rh - 3.2, W - M, y + rh - 3.2);
    y += rh;
  }

  sectionHeading('Mots de remplissage détectés');
  { pdf.setFont('helvetica', 'italic'); pdf.setFontSize(8.5); pdf.setTextColor(...MUTED); const nl = pdf.splitTextToSize(pdfSafe(FILLER_CAPTURE_NOTE), CW); ensureSpace(nl.length * 4.2 + 2); pdf.text(nl, M, y); y += nl.length * 4.2 + 2; }
  if (!report.fillerSummary?.length) {
    ensureSpace(8); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(...SOFT);
    pdf.text(pdfSafe('Aucun mot de remplissage détecté sur cet essai.'), M, y); y += 6;
  } else {
    writeList(report.fillerSummary.map(f => `"${f.term}" : ${f.count} fois (slide${f.slides.length > 1 ? 's' : ''} ${f.slides.join(', ')})`));
  }

  if (geminiAdvice) {
    sectionHeading('Conseils détaillés (Gemini)');
    if (geminiAdvice.summary) {
      pdf.setFont('helvetica', 'italic'); pdf.setFontSize(9.5); pdf.setTextColor(...SOFT);
      const sl = pdf.splitTextToSize(pdfSafe(geminiAdvice.summary), CW);
      ensureSpace(sl.length * 4.6 + 3); pdf.text(sl, M, y); y += sl.length * 4.6 + 3;
    }
    if (geminiAdvice.delivery?.length) writeList(geminiAdvice.delivery);
    if (geminiAdvice.structure?.length) writeList(geminiAdvice.structure);
    if (geminiAdvice.slideNotes?.length) writeList(geminiAdvice.slideNotes.map(n => `Slide ${n.slide} : ${n.advice}`), SOFT);
  }

  sectionHeading('Transcription complète par slide');
  for (const s of report.slides || []) {
    const hl = pdf.splitTextToSize(pdfSafe(`Slide ${String(s.index + 1).padStart(2, '0')} - ${s.title} (${formatDuration(s.elapsedSec)}${s.wpm !== null ? `, ${s.wpm} mots/min` : ''})`), CW);
    const bl = pdf.splitTextToSize(pdfSafe(s.transcript || '(Aucune parole enregistrée sur cette slide.)'), CW);
    ensureSpace(hl.length * 4.5 + Math.min(bl.length, 3) * 4.4 + 5);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5); pdf.setTextColor(...INK);
    pdf.text(hl, M, y); y += hl.length * 4.5 + 1;
    pdf.setFont('helvetica', s.transcript ? 'normal' : 'italic'); pdf.setFontSize(9); pdf.setTextColor(...(s.transcript ? SOFT : MUTED));
    for (const l of bl) { ensureSpace(5); pdf.text(l, M, y); y += 4.4; }
    y += 3.5;
  }

  drawFooter();
  const filename = `${slugify(report.projectTitle || 'presentation')}-compte-rendu-coach.pdf`;
  pdf.save(filename);
  return filename;
}

export { formatReportText };

/** Verdict franc, grille de dirigeant et corrections (analyse locale instantanée). */
export function renderExpertReview(review) {
  const sec = $('cr-expert'); if (!sec) return;
  if (!review) { sec.classList.add('hidden'); return; }
  sec.classList.remove('hidden');
  sec.dataset.level = review.level;
  $('cr-expert-heading').textContent = review.verdict;
  $('cr-expert-headline').textContent = review.headline;
  $('cr-expert-score').textContent = `${review.score} / 100`;
  $('cr-expert-grid').innerHTML = review.criteria.map(c => `<div class="cr-crit ${c.score >= 7 ? 'is-ok' : c.score >= 5 ? 'is-mid' : 'is-bad'}">
    <div class="cr-crit-head"><strong>${esc(c.label)}</strong><span>${c.score} / 10</span></div>
    <div class="cr-crit-bar"><span class="cr-crit-fill" data-w="${c.score * 10}"></span></div>
    <p class="cr-crit-ev">${esc(c.evidence)}</p>
    ${c.score < 7 ? `<p class="cr-crit-adv">${esc(c.advice)}</p>` : ''}
  </div>`).join('');
  sec.querySelectorAll('.cr-crit-fill').forEach(el => { el.style.width = `${el.dataset.w}%`; });
  $('cr-expert-fixes').innerHTML = review.fixes.length ? review.fixes.map(f => `<div class="cr-fix">
    <div class="cr-fix-head"><span class="cr-snum">${String(f.slide + 1).padStart(2, '0')}</span><strong>${esc(f.fault)}</strong>
      <button type="button" class="btn btn-ghost btn-sm" data-fix-slide="${f.slide}" data-fix-model="${esc(f.model)}" data-icon="mic">Corriger maintenant</button></div>
    <p class="cr-fix-said"><span>Vous avez dit</span> « ${esc(f.said)}… »</p>
    <p class="cr-fix-model"><span>À dire</span> « ${esc(f.model)} »</p>
  </div>`).join('') : '<p class="p-muted">Aucune correction slide par slide : travaillez les critères ci-dessus.</p>';
}
