/* Dimensions d'une image lues dans son en-tête binaire (PNG, JPEG, WebP), sans la décoder.
 * Sert à refuser les images géantes (« pixel flood ») avant createImageBitmap ou <img>. Fonctions pures. */

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 12000;

const u8of = buf => (buf instanceof Uint8Array ? buf : new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer || buf));

/** { width, height, format } ou null si l'en-tête n'est pas reconnu. */
export function readImageSize(buf) {
  const u = u8of(buf);
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  // PNG : signature 8 octets, puis bloc IHDR (largeur, hauteur en big-endian)
  if (u.length >= 24 && u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) {
    return { width: dv.getUint32(16), height: dv.getUint32(20), format: 'png' };
  }
  // JPEG : marqueurs jusqu'au premier SOFn
  if (u.length >= 4 && u[0] === 0xff && u[1] === 0xd8) {
    let i = 2;
    while (i + 9 < u.length) {
      if (u[i] !== 0xff) { i++; continue; }
      const m = u[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = dv.getUint16(i + 2);
      if (len < 2) return null;
      const isSof = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
      if (isSof) return { width: dv.getUint16(i + 7), height: dv.getUint16(i + 5), format: 'jpeg' };
      if (m === 0xd9 || m === 0xda) return null;
      i += 2 + len;
    }
    return null;
  }
  // WebP : RIFF....WEBP puis VP8 / VP8L / VP8X
  if (u.length >= 30 && u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50) {
    const tag = String.fromCharCode(u[12], u[13], u[14], u[15]);
    if (tag === 'VP8X') return { width: 1 + (u[24] | (u[25] << 8) | (u[26] << 16)), height: 1 + (u[27] | (u[28] << 8) | (u[29] << 16)), format: 'webp' };
    if (tag === 'VP8L') {
      const b = dv.getUint32(21, true);
      return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff), format: 'webp' };
    }
    if (tag === 'VP8 ') return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff, format: 'webp' };
  }
  return null;
}

/** Contrôle avant décodage : message clair si le fichier ou l'image est trop grand, sinon null. */
export function checkImageLimits(buf, size = (buf?.byteLength ?? 0), { maxBytes = MAX_IMAGE_BYTES, maxSide = MAX_IMAGE_SIDE } = {}) {
  if (size > maxBytes) return `Image trop lourde (${(size / 1048576).toFixed(0)} Mo, maximum ${Math.round(maxBytes / 1048576)} Mo).`;
  const dim = buf ? readImageSize(buf) : null;
  if (dim && (dim.width > maxSide || dim.height > maxSide)) {
    return `Image trop grande (${dim.width} × ${dim.height} pixels, maximum ${maxSide} × ${maxSide}) : réduisez-la avant de l’importer.`;
  }
  return null;
}

/** Variante pour une data URL (base64) : décode seulement les premiers octets. */
export function checkDataUrlLimits(dataUrl, opts = {}) {
  const m = /^data:[^;,]+;base64,/i.exec(String(dataUrl || ''));
  if (!m) return null;
  const b64 = dataUrl.slice(m[0].length);
  const approxBytes = Math.floor(b64.length * 3 / 4);
  const head = b64.slice(0, 1 << 16).replace(/[^A-Za-z0-9+/]/g, '');
  let bin;
  try { bin = typeof atob === 'function' ? atob(head.slice(0, head.length - (head.length % 4))) : Buffer.from(head, 'base64').toString('binary'); } catch { return null; }
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return checkImageLimits(u, approxBytes, opts);
}
