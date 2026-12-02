// Logique pure de la synchro TikTok Live (partie 1) : validation des produits envoyés par l'extension et calcul des étiquettes
// (prix d'achat d'une pièce, coût moyen d'un ballot) affichées à côté de chaque produit dans la Console LIVE.
// Aucune écriture ici ; la fonction tiktok-sync s'en sert. Montants en euros (2 décimales) dans les entrées/sorties.

export type TikTokProduct = { productId: string; title: string; price: number | null; availablePrice: number | null; photo: string | null; photoHash: string | null; stock: number | null };
export type Link = { productId: string; pieceId?: string | null; ballotRef?: string | null; price?: number | null };
export type Label = { productId: string; kind: "piece" | "ballot" | "none"; text: string; cost: number | null; margin: number | null; warn?: string };

export const MAX_PRODUCTS = 3000;
export async function sha256Hex(s: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/** Origine acceptée : celle de l'extension si le secret est réglé, sinon toute extension Chrome (le jeton Max reste la protection). Jamais une page web. */
export const originOk = (origin: string | null, expected: string) => !origin || (expected ? origin === expected : /^chrome-extension:\/\/[a-p]{32}$/.test(origin));
const PID = /^[0-9]{6,30}$/, HASH = /^[0-9a-f]{16}$/;
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => { if (v == null || v === "") return null; const n = typeof v === "number" ? v : parseEuro(String(v)); return n != null && isFinite(n) ? n : null; };

/** « 20 € », « 1 234,50 € », « €20.00 », « 15,5 » → nombre ; null si ce n'est pas un montant. */
export function parseEuro(s: unknown): number | null {
  if (typeof s === "number") return isFinite(s) ? s : null;
  let t = String(s ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(/(EUR|€)/gi, "");
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, "");      // 1.234,50
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t)) t = t.replace(/,/g, "");  // 1,234.50
  t = t.replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}

/** Charge envoyée par l'extension : { kind: "products", products: [...], allIds?: [...] } (allIds = liste complète connue de TikTok). */
export function validateProductsPayload(b: unknown): { ok: true; data: { products: TikTokProduct[]; allIds: string[] | null } } | { ok: false; error: string } {
  const o = b as Record<string, unknown>;
  if (!o || typeof o !== "object" || o.kind !== "products") return { ok: false, error: "kind" };
  if (!Array.isArray(o.products)) return { ok: false, error: "products" };
  if (o.products.length > MAX_PRODUCTS) return { ok: false, error: "trop de produits" };
  const seen = new Set<string>(), products: TikTokProduct[] = [];
  for (const r of o.products as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") return { ok: false, error: "produit" };
    const id = String(r.productId ?? ""); if (!PID.test(id)) return { ok: false, error: "productId" };
    if (seen.has(id)) continue; seen.add(id);
    const photo = typeof r.photo === "string" && /^https:\/\//.test(r.photo) && r.photo.length <= 2000 ? r.photo : null;
    const hash = typeof r.photoHash === "string" && HASH.test(r.photoHash) ? r.photoHash : null;
    const stock = r.stock == null || r.stock === "" ? null : Number(r.stock);
    products.push({ productId: id, title: String(r.title ?? "").slice(0, 500), price: num(r.price), availablePrice: num(r.availablePrice), photo, photoHash: hash, stock: stock != null && Number.isInteger(stock) && stock >= 0 && stock < 1e7 ? stock : null });
  }
  let allIds: string[] | null = null;
  if (o.allIds != null) {
    if (!Array.isArray(o.allIds) || o.allIds.length > MAX_PRODUCTS * 2) return { ok: false, error: "allIds" };
    allIds = o.allIds.map(String).filter((x) => PID.test(x));
  }
  return { ok: true, data: { products, allIds } };
}

/** Produit validé → ligne de tiktok_produits (sans user_id ni dates). Le lien (piece_id, ballot_ref) n'est jamais envoyé : il reste celui choisi dans Max. */
export const productRow = (p: TikTokProduct) => ({ product_id: p.productId, title: p.title, price: p.price, available_price: p.availablePrice, photo: p.photo, stock: p.stock, ...(p.photoHash ? { photo_hash: p.photoHash } : {}), missing: false });

/* ---------- étiquettes ---------- */
type PieceData = Record<string, unknown>;
type LcBallot = { id: string; label?: string; landedCost?: number; knownUnits?: number | null };
const eur = (n: number) => n.toFixed(2).replace(".", ",") + " €";
const isSold = (d: PieceData) => String(d.statut || "") === "Vendu";

/** Ballot des fiches (champ « ballot » des pièces) : prix total, nombre de pièces, coût moyen, encaissé net et reste à récupérer. */
export function pcBallotStats(pieces: PieceData[]) {
  const cost = pieces.reduce((a, d) => a + (num(d.achat) || 0), 0), S = pieces.filter(isSold);
  const rec = S.reduce((a, d) => a + (num(d.pv) || 0) - (num(d.frais) || 0), 0);
  return { cost: round2(cost), n: pieces.length, unit: pieces.length ? round2(cost / pieces.length) : null, rec: round2(rec), reste: round2(Math.max(0, cost - rec)), sold: S.length };
}

/** Étiquette d'un produit selon son lien. `pieces` : id → data de la fiche ; `lc` : ballots du Live connecté ; `pc` : nom → pièces du ballot. */
export function labelFor(link: Link, ctx: { pieces: Map<string, PieceData>; lc: LcBallot[]; pc: Map<string, PieceData[]> }): Label {
  const pid = link.productId, price = link.price ?? null, mk = (cost: number | null) => (cost != null && price != null ? round2(price - cost) : null);
  if (link.pieceId) {
    const d = ctx.pieces.get(link.pieceId);
    if (!d) return { productId: pid, kind: "piece", text: "Pièce introuvable dans Max", cost: null, margin: null, warn: "piece_introuvable" };
    const cost = num(d.achat), code = d.code ? String(d.code) + " · " : "";
    const text = code + (cost != null ? "Achat " + eur(cost) : "Prix d'achat non renseigné") + (isSold(d) ? " · déjà vendue" : "");
    return { productId: pid, kind: "piece", text, cost, margin: mk(cost), ...(isSold(d) ? { warn: "deja_vendue" } : {}) };
  }
  const ref = link.ballotRef || "";
  if (ref.startsWith("lc:")) {
    const b = ctx.lc.find((x) => x && String(x.id) === ref.slice(3));
    if (!b) return { productId: pid, kind: "ballot", text: "Ballot introuvable dans Max", cost: null, margin: null, warn: "ballot_introuvable" };
    const units = Number(b.knownUnits) > 0 ? Number(b.knownUnits) : null, cost = units ? round2((Number(b.landedCost) || 0) / 100 / units) : null;
    return { productId: pid, kind: "ballot", text: "Ballot « " + (b.label || "?") + " » · " + (cost != null ? eur(cost) + " / pièce" : "nombre de pièces à indiquer"), cost, margin: mk(cost) };
  }
  if (ref.startsWith("pc:")) {
    const L = ctx.pc.get(ref.slice(3)) || [];
    if (!L.length) return { productId: pid, kind: "ballot", text: "Ballot introuvable dans Max", cost: null, margin: null, warn: "ballot_introuvable" };
    const s = pcBallotStats(L);
    return { productId: pid, kind: "ballot", text: "Ballot « " + ref.slice(3) + " » · " + eur(s.unit || 0) + " / pièce" + (s.reste > 0 ? " · reste " + eur(s.reste) + " à récupérer" : " · rentabilisé"), cost: s.unit, margin: mk(s.unit) };
  }
  return { productId: pid, kind: "none", text: "", cost: null, margin: null };
}
