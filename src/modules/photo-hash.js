/* ---------- Empreinte de photo (« dHash », 64 bits) ----------
   Deux copies d'une même photo (recompressée, redimensionnée) ont des empreintes presque identiques : on compare le nombre de bits différents.
   MÊME calcul que extension-vinted/photo-hash.js (vérifié par les tests) : ne modifier l'un sans l'autre. */
const W = 72, H = 64;   // 9 × 8 blocs de 8 × 8 pixels

export function dhashFromRGBA(d) {
  const g = new Array(72).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; g[(y >> 3) * 9 + (x >> 3)] += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
  let hex = '';
  for (let r = 0; r < 8; r++) { let b = 0; for (let c = 0; c < 8; c++) b = (b << 1) | (g[r * 9 + c] > g[r * 9 + c + 1] ? 1 : 0); hex += b.toString(16).padStart(2, '0'); }
  return hex;
}
const BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
/** Nombre de bits différents entre deux empreintes (0 = identiques, 64 = opposées). */
export function hamming(a, b) {
  if (!/^[0-9a-f]{16}$/.test(a || '') || !/^[0-9a-f]{16}$/.test(b || '')) return 64;
  let n = 0; for (let i = 0; i < 16; i++) n += BITS[parseInt(a[i], 16) ^ parseInt(b[i], 16)]; return n;
}
/** Une empreinte presque toute à 0 ou à 1 vient d'une image unie (fond, photo ratée) : trop peu fiable pour reconnaître une pièce. */
export const usableHash = h => { if (!/^[0-9a-f]{16}$/.test(h || '')) return false; let n = 0; for (const c of h) n += BITS[parseInt(c, 16)]; return n >= 8 && n <= 56; };
/** Même photo : au plus 6 bits différents sur 64. */
export const SAME_PHOTO = 6;

const canvas = (w, h) => { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** Empreinte d'une image (Blob). Réduction progressive puis 72 × 64 : résultat stable quelle que soit la taille d'origine. */
export async function hashBlob(blob) {
  let src = await createImageBitmap(blob), w = src.width, h = src.height;
  while (w > W * 4 || h > H * 4) {
    w = Math.max(W, Math.round(w / 2)); h = Math.max(H, Math.round(h / 2));
    const c = canvas(w, h), x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); src = c;
  }
  const c = canvas(W, H), x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
  return dhashFromRGBA(x.getImageData(0, 0, W, H).data);
}
