/* Client OpenAI GPT Image (facultatif, F3/F5).
 * Clé stockée uniquement dans ce navigateur (localStorage), envoyée en en-tête Authorization.
 */

const KEY_STORAGE = 'studio.openaiKey';
/* Modèles vérifiés le 29/12/2026 (developers.openai.com/api/docs/guides/image-generation et /models/gpt-image-2).
 * gpt-image-2 est marqué Deprecated : gardé en dernier recours. gpt-image-1 et gpt-image-1.5 sont retirés. */
export const OPENAI_IMAGE_MODELS = ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2'];

let keyMem = null;
export function getOpenAIKey() {
  if (keyMem !== null) return keyMem;
  try { return (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch { return ''; }
}

/** Renvoie false si le stockage a refusé (la clé reste utilisable pendant la session). */
export function setOpenAIKey(val) {
  const v = String(val || '').trim();
  try {
    if (v) localStorage.setItem(KEY_STORAGE, v);
    else localStorage.removeItem(KEY_STORAGE);
    keyMem = null;
    return true;
  } catch { keyMem = v; return false; }
}

/** Erreur OpenAI typée : kind = auth, quota, bad_request, model, server, network, timeout ; status = code HTTP réel. */
function typed(kind, status, message) {
  const e = new Error(message);
  e.kind = kind;
  e.status = status;
  return e;
}

/** Taille d'image OpenAI la plus proche du ratio demandé. */
export function openAISizeForRatio(aspectRatio = '16:9') {
  const [w, h] = String(aspectRatio).split(':').map(Number);
  if (!w || !h || Math.abs(w / h - 1) < 0.12) return '1024x1024';
  return w > h ? '1536x1024' : '1024x1536';
}

export async function generateImageWithOpenAI(prompt, aspectRatio = '16:9', signal = null, fetchImpl = null) {
  const key = getOpenAIKey();
  if (!key) throw new Error('Clé OpenAI absente.');
  const doFetch = fetchImpl || globalThis.fetch;
  let lastErr = null;
  for (let i = 0; i < OPENAI_IMAGE_MODELS.length; i++) {
    const model = OPENAI_IMAGE_MODELS[i];
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => ctrl.abort(), 120000);
    let res;
    try {
      res = await doFetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, prompt: String(prompt || '').slice(0, 3800), size: openAISizeForRatio(aspectRatio), n: 1 }),
        signal: ctrl.signal
      });
    } catch (e) {
      if (signal?.aborted) {
        const err = new Error('Génération annulée.');
        err.name = 'AbortError';
        throw err;
      }
      throw typed(e?.name === 'AbortError' ? 'timeout' : 'network', 0, e?.name === 'AbortError' ? 'Délai dépassé (120 s) lors de la génération OpenAI.' : 'Réseau indisponible pour OpenAI.');
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
    if (!res.ok) {
      let detail = '';
      try { detail = String((await res.json())?.error?.message || ''); } catch {}
      const low = detail.toLowerCase();
      const modelIssue = res.status === 404 || (res.status === 400 && /model/.test(low));
      if (modelIssue && i < OPENAI_IMAGE_MODELS.length - 1) {
        lastErr = typed('model', res.status, `Modèle OpenAI indisponible (${model}, ${res.status}).`);
        continue;
      }
      if (res.status === 401) throw typed('auth', 401, 'Clé OpenAI invalide (401).');
      if (res.status === 429 || /quota|billing/.test(low)) throw typed('quota', res.status, `Quota ou facturation OpenAI (${res.status}).`);
      if (res.status === 403) throw typed('auth', 403, 'Accès OpenAI refusé (403) : vérification de l’organisation peut-être requise.');
      if (res.status === 400) throw typed('bad_request', 400, `Requête refusée par OpenAI (400)${detail ? ` : ${detail.slice(0, 200)}` : ''}.`);
      throw typed('server', res.status, `Erreur image OpenAI (${res.status}).`);
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) throw new Error('Aucune image renvoyée par OpenAI.');
    return `data:image/png;base64,${b64}`;
  }
  throw lastErr || new Error('Aucun modèle OpenAI disponible.');
}
