/* Unified free Voice Engine: Web Speech API dictation + SpeechSynthesis + voice commands.
 * Works on Chrome, Edge, Safari/iOS, Android without blocking processLocally checks.
 */

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export function isVoiceSupported() {
  return !!SR;
}

export function createDictation({ lang = 'fr-FR', continuous = true, onTranscript, onState, onError } = {}) {
  let rec = null;
  let active = false;
  let baseText = '';
  let lastResultCount = 0;
  let resultOffset = 0;

  function resetSegment() {
    resultOffset = lastResultCount;
  }

  function start(initialText = '') {
    if (!SR) {
      onError?.('La dictée vocale n’est pas disponible sur ce navigateur. Utilisez le clavier.');
      return false;
    }
    if (active) { stop(); return false; }
    baseText = String(initialText || '').trim();
    lastResultCount = 0;
    resultOffset = 0;
    try {
      rec = new SR();
      rec.lang = lang;
      rec.continuous = continuous;
      rec.interimResults = true;
      active = true;
      onState?.(true);

      rec.onresult = event => {
        if (!active) return;
        lastResultCount = event.results.length;
        const segments = [];
        let isFinal = false;
        for (let i = resultOffset; i < event.results.length; i++) {
          const piece = String(event.results[i][0]?.transcript || '').trim();
          if (piece && piece !== segments[segments.length - 1]) segments.push(piece);
          if (i === event.results.length - 1 && event.results[i].isFinal) isFinal = true;
        }
        const spoken = segments.join(' ');
        const combined = baseText ? `${baseText}\n${spoken}` : spoken;
        onTranscript?.(combined, spoken, isFinal);
      };

      rec.onerror = event => {
        if (event.error === 'aborted') return;
        const map = {
          'not-allowed': 'Accès au micro refusé. Autorisez le microphone dans votre navigateur.',
          'no-speech': 'Aucune voix détectée. Parlez plus près du micro.',
          'network': 'Reconnaissance vocale momentanément indisponible (réseau).'
        };
        onError?.(map[event.error] || 'Dictée interrompue.');
      };

      rec.onend = () => {
        active = false;
        rec = null;
        onState?.(false);
      };

      rec.start();
      return true;
    } catch {
      active = false;
      rec = null;
      onState?.(false);
      onError?.('Impossible de démarrer le microphone.');
      return false;
    }
  }

  function stop() {
    active = false;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.stop(); } catch {}
      rec = null;
    }
    onState?.(false);
  }

  return { start, stop, resetSegment, isActive: () => active };
}

let cachedVoices = [];
function refreshVoices() {
  try { cachedVoices = window.speechSynthesis?.getVoices?.() || []; } catch { cachedVoices = []; }
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
}

export function speak(text, enabled = true) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text || '').slice(0, 600));
    u.lang = 'fr-FR';
    u.rate = 1.04;
    if (!cachedVoices.length) refreshVoices();
    const fr = cachedVoices.find(v => /fr[-_]?FR/i.test(v.lang) && /natural|google|thomas|amelie|audrey/i.test(v.name)) || cachedVoices.find(v => /^fr/i.test(v.lang));
    if (fr) u.voice = fr;
    window.speechSynthesis.speak(u);
  } catch {}
}

export function stopSpeaking() {
  try { window.speechSynthesis?.cancel(); } catch {}
}

export function detectVoiceCommand(spoken) {
  const s = String(spoken || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (/\b(slide|page)\s+suivante\b/.test(s)) return 'next';
  if (/\b(slide|page)\s+precedente\b/.test(s)) return 'prev';
  if (/\b(terminer|finir|arreter)\s+(la\s+)?(repetition|l'essai)\b|\bcompte\s+rendu\b/.test(s)) return 'finish';
  if (/\b(genere|generer)\s+(les\s+)?images\b/.test(s)) return 'generate_images';
  if (/\b(exporte|exporter|telecharge)\s+(en\s+)?pdf\b/.test(s)) return 'export_pdf';
  return null;
}
