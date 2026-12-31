/* Coach oral — capture locale du micro : volume (analyse de la voix) et enregistrement par slide (réécoute).
 * Rien ne quitte le navigateur. Les enregistrements restent en mémoire le temps de la session.
 */
import { VOICE_FPS } from './engine/coachinsight.js';

function pickAudioMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* ignoré */ }
  }
  return '';
}

export function createVoiceRecorder() {
  let stream = null, ctx = null, analyser = null, timer = null, recorder = null;
  let frames = [];
  let lastLevel = 0;
  const store = new Map(); // index de slide -> { frames: number[], clips: Blob[] }
  const pending = new Set();
  const mime = pickAudioMime();
  let recordingOk = !!mime;

  const entry = i => { if (!store.has(i)) store.set(i, { frames: [], clips: [] }); return store.get(i); };

  function startClip(slideIndex) {
    if (!recordingOk || !stream) return;
    try {
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      const idx = slideIndex;
      const done = new Promise(resolve => {
        r.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        r.onstop = () => { if (chunks.length) entry(idx).clips.push(new Blob(chunks, { type: chunks[0].type || mime })); resolve(); };
        r.onerror = () => resolve();
      });
      pending.add(done);
      done.then(() => pending.delete(done));
      r.start();
      recorder = r;
    } catch {
      recordingOk = false;
      recorder = null;
    }
  }

  function stopClip() {
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* ignoré */ } }
    recorder = null;
  }

  return {
    /** Ouvre le micro. Renvoie { ok, recording } ; ok=false si le micro est refusé ou indisponible. */
    async start(slideIndex) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return { ok: false, recording: false };
        stream = await navigator.mediaDevices.getUserMedia({ audio: true }) // réglages par défaut : ne pas dégrader la reconnaissance vocale de Chrome;
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
        const src = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        src.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          lastLevel = Math.sqrt(sum / buf.length);
          frames.push(Math.round(lastLevel * 100000) / 100000);
        }, 1000 / VOICE_FPS);
        startClip(slideIndex);
        return { ok: true, recording: recordingOk };
      } catch {
        this.dispose();
        return { ok: false, recording: false };
      }
    },
    /** Range les mesures et l'extrait audio en cours dans la slide indiquée. */
    cut(slideIndex) {
      entry(slideIndex).frames.push(...frames);
      frames = [];
      stopClip();
    },
    /** Commence un nouvel extrait audio pour la slide affichée. */
    begin(slideIndex) {
      if (!stream || recorder) return;
      frames = [];
      startClip(slideIndex);
    },
    level() { return lastLevel; },
    active() { return !!stream; },
    canRecord() { return recordingOk; },
    /** Arrête tout ; renvoie une promesse résolue quand les derniers extraits sont disponibles. */
    async stop(slideIndex = null) {
      if (slideIndex !== null) { entry(slideIndex).frames.push(...frames); frames = []; }
      stopClip();
      clearInterval(timer); timer = null;
      await Promise.all([...pending]);
      this.dispose();
    },
    dispose() {
      clearInterval(timer); timer = null;
      try { stream?.getTracks().forEach(t => t.stop()); } catch { /* ignoré */ }
      try { ctx?.close(); } catch { /* ignoré */ }
      stream = null; ctx = null; analyser = null;
    },
    framesFor(i) { return store.get(i)?.frames || []; },
    clipsFor(i) { return store.get(i)?.clips || []; },
    slides() { return [...store.keys()]; }
  };
}
