// Lecture minimale d'un e-mail brut (RFC 5322 / MIME), sans dépendance : en-têtes, sujet encodé, partie texte et partie HTML.
// Suffisant pour les e-mails Vinted transférés (multipart/alternative, quoted-printable ou base64, UTF-8 / ISO-8859-1).
// Les pièces jointes sont ignorées. Aucune formule ni aucun script n'est exécuté : on ne fait que décoder du texte.

export type Header = { name: string; value: string };
export type ParsedMail = { headers: Header[]; from: string; to: string; subject: string; messageId: string | null; text?: string; html?: string };

const MAX_DEPTH = 6;

function decodeBytes(bytes: Uint8Array, charset: string): string {
  const cs = (charset || "utf-8").toLowerCase().replace(/^"|"$/g, "");
  try { return new TextDecoder(cs === "us-ascii" ? "utf-8" : cs).decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); }
}
const latin1Bytes = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
function b64Bytes(s: string): Uint8Array { const c = s.replace(/[^A-Za-z0-9+/=]/g, ""); try { return latin1Bytes(atob(c)); } catch { return new Uint8Array(); } }
function qpBytes(s: string, header = false): Uint8Array {
  if (header) s = s.replace(/_/g, " ");
  s = s.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(s.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(out);
}
/** « =?UTF-8?Q?Ton_article_s'est_vendu_!?= » → texte. */
export function decodeWords(v: string): string {
  return v.replace(/\?=\s+=\?/g, "?==?").replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, cs, enc, txt) => decodeBytes(enc.toUpperCase() === "B" ? b64Bytes(txt) : qpBytes(txt, true), cs));
}
/** Sépare en-têtes et corps ; les en-têtes repliés sur plusieurs lignes sont recollés. */
function split(raw: string): { headers: Header[]; body: string } {
  const m = raw.match(/\r?\n\r?\n/); const head = m ? raw.slice(0, m.index) : raw, body = m ? raw.slice((m.index ?? 0) + m[0].length) : "";
  const headers: Header[] = [];
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && headers.length) headers[headers.length - 1].value += " " + line.trim();
    else { const i = line.indexOf(":"); if (i > 0) headers.push({ name: line.slice(0, i).trim(), value: line.slice(i + 1).trim() }); }
  }
  headers.forEach((h) => { if (/[\x80-\xff]/.test(h.value)) h.value = decodeBytes(latin1Bytes(h.value), "utf-8"); });   /* en-tête en UTF-8 brut (non encodé) */
  return { headers, body };
}
const hget = (h: Header[], n: string) => h.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? "";
const param = (v: string, p: string) => v.match(new RegExp(`(?:^|;)\\s*${p}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, "i"))?.slice(1).find((x) => x != null) ?? "";

function walk(raw: string, out: { text?: string; html?: string }, depth: number) {
  if (depth > MAX_DEPTH) return;
  const { headers, body } = split(raw), ct = hget(headers, "Content-Type") || "text/plain", type = ct.split(";")[0].trim().toLowerCase();
  if (type.startsWith("multipart/")) {
    const b = param(ct, "boundary"); if (!b) return;
    const eb = b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), end = body.search(new RegExp(`(^|\\r?\\n)--${eb}--`));   /* l'épilogue après la dernière frontière est ignoré */
    const parts = (end >= 0 ? body.slice(0, end) : body).split(new RegExp(`(?:^|\\r?\\n)--${eb}[ \\t]*\\r?\\n`));
    for (const p of parts.slice(1)) if (p.trim()) walk(p, out, depth + 1);
    return;
  }
  if (/attachment/i.test(hget(headers, "Content-Disposition"))) return;
  if (type !== "text/plain" && type !== "text/html") return;
  const enc = hget(headers, "Content-Transfer-Encoding").toLowerCase(), cs = param(ct, "charset") || "utf-8";
  const bytes = enc === "base64" ? b64Bytes(body) : enc === "quoted-printable" ? qpBytes(body) : latin1Bytes(body);
  const txt = decodeBytes(bytes, cs);
  if (type === "text/plain" && out.text == null) out.text = txt;
  if (type === "text/html" && out.html == null) out.html = txt;
}

/** E-mail brut (texte « binaire » : un caractère par octet) → en-têtes et contenu décodés. */
export function parseRawMail(raw: string): ParsedMail {
  const { headers } = split(raw), out: { text?: string; html?: string } = {};
  walk(raw, out, 0);
  return { headers, from: decodeWords(hget(headers, "From")), to: decodeWords(hget(headers, "To")), subject: decodeWords(hget(headers, "Subject")), messageId: hget(headers, "Message-ID") || null, ...out };
}
/** Octets → texte « binaire » (un caractère par octet), pour parseRawMail. */
export const bytesToBinary = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return s; };
