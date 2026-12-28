/* Client OpenAI GPT Image (facultatif, F3/F5).
 * Clé stockée uniquement dans ce navigateur (localStorage), envoyée en en-tête Authorization.
 */

const KEY_STORAGE = 'studio.openaiKey';
export const OPENAI_IMAGE_MODELS = ['gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'];

export function getOpenAIKey() {
  try { return (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch { return ''; }
}

export function setOpenAIKey(val) {
  try {
    const v = String(val || '').trim();
    if (v) localStorage.setItem(KEY_STORAGE, v);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {}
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
      throw new Error(e?.name === 'AbortError' ? 'Délai dépassé (120 s) lors de la génération OpenAI.' : 'Réseau indisponible pour OpenAI.');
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
        lastErr = new Error(`Modèle OpenAI indisponible (${model}).`);
        continue;
      }
      if (res.status === 401) throw new Error('Clé OpenAI invalide (401).');
      if (res.status === 429 || /quota|billing/.test(low)) throw new Error('Quota ou facturation OpenAI (429).');
      if (res.status === 403) throw new Error('Accès OpenAI refusé (403) : vérification de l’organisation peut-être requise.');
      throw new Error(`Erreur image OpenAI (${res.status}).`);
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) throw new Error('Aucune image renvoyée par OpenAI.');
    return `data:image/png;base64,${b64}`;
  }
  throw lastErr || new Error('Aucun modèle OpenAI disponible.');
}
