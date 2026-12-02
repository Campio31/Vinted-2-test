/* ---------- Synchro TikTok Live : logique pure (sans écran ni réseau) ----------
   Un produit TikTok est relié à UNE pièce (cas A : 1 produit = 1 pièce) ou à UN ballot (cas B : produit générique vendu par lot).
   Ballots possibles : ceux du Live connecté (« lc:<id> », prix total + nombre de pièces saisis dans Max) ou ceux des fiches (« pc:<nom> »,
   champ « Ballot » des pièces : prix = somme des prix d'achat). Même calcul que supabase/functions/_shared/tiktokLogic.ts (étiquettes de l'extension). */
import { hamming, usableHash } from './photo-hash.js';

const num = v => { if (v == null || v === '') return null; const n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const r2 = n => Math.round(n * 100) / 100;
const sold = p => p.statut === 'Vendu';
export const freePiece = p => p && (p.statut === 'Disponible' || p.statut === 'Pas Disponible');

/** Ballot des fiches : prix total, nombre de pièces, coût moyen par pièce, encaissé net, reste à récupérer. */
export function pcBallot(pieces, name) {
  const L = pieces.filter(p => p.ballot === name); if (!L.length) return null;
  const cost = L.reduce((a, p) => a + (num(p.achat) || 0), 0), S = L.filter(sold), rec = S.reduce((a, p) => a + (num(p.pv) || 0) - (num(p.frais) || 0), 0);
  return { ref: 'pc:' + name, label: name, cost: r2(cost), n: L.length, unit: r2(cost / L.length), rec: r2(rec), reste: r2(Math.max(0, cost - rec)), sold: S.length, src: 'fiches' };
}
/** Ballot du Live connecté : coût en centimes, nombre de pièces connu (sinon pas de coût moyen). */
export function lcBallot(b) {
  const n = Number(b.knownUnits) > 0 ? Number(b.knownUnits) : null, cost = (Number(b.landedCost) || 0) / 100;
  return { ref: 'lc:' + b.id, label: b.label || '?', cost: r2(cost), n, unit: n ? r2(cost / n) : null, src: 'live' };
}
/** Tous les ballots qu'on peut relier : Live connecté d'abord, puis ceux des fiches (triés par nom). */
export function ballotOptions(pieces, liveco) {
  const lc = ((liveco && liveco.ballots) || []).map(lcBallot);
  const names = [...new Set(pieces.map(p => p.ballot).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  return lc.concat(names.map(n => pcBallot(pieces, n)).filter(Boolean));
}
/** Coût d'un produit relié (prix d'achat de la pièce, ou coût moyen du ballot) et marge estimée sur le prix TikTok, avant frais. */
export function productCost(prod, pieces, liveco) {
  const price = num(prod.price);
  if (prod.piece_id) { const p = pieces.find(x => x.id === prod.piece_id); if (!p) return { kind: 'piece', missing: true, cost: null, margin: null };
    const c = num(p.achat); return { kind: 'piece', piece: p, cost: c, margin: c != null && price != null ? r2(price - c) : null, sold: sold(p) }; }
  if (prod.ballot_ref) {
    const b = prod.ballot_ref.startsWith('lc:') ? ((liveco && liveco.ballots) || []).filter(x => 'lc:' + x.id === prod.ballot_ref).map(lcBallot)[0] : pcBallot(pieces, prod.ballot_ref.slice(3));
    if (!b) return { kind: 'ballot', missing: true, cost: null, margin: null };
    return { kind: 'ballot', ballot: b, cost: b.unit, margin: b.unit != null && price != null ? r2(price - b.unit) : null };
  }
  return { kind: 'none', cost: null, margin: null };
}
/** Pièce proposée pour un produit non relié : vraiment la même photo, sans doute possible.
    Les photos TikTok se ressemblent beaucoup (même fond, vêtement au centre) : deux T-shirts différents peuvent n'avoir que 6 bits d'écart.
    Donc : écart ≤ 3 bits (même image recompressée) ; aucune autre pièce (libre ou non) à moins de 10 bits ; et l'empreinte du produit doit se
    distinguer des autres produits TikTok (aucun à moins de 10 bits), sinon ce style de photo ne permet pas de trancher. */
export const TT_SAME = 3, TT_MARGIN = 10;
export function photoSuggestions(products, pieces, pieceHashes, linkedPieceIds) {
  const H = pieceHashes || {}, out = {};
  products.forEach(pr => {
    if (pr.piece_id || pr.ballot_ref || !usableHash(pr.photo_hash)) return;
    if (products.some(o => o !== pr && o.product_id !== pr.product_id && usableHash(o.photo_hash) && hamming(o.photo_hash, pr.photo_hash) < TT_MARGIN)) return;
    const near = pieces.filter(p => H[p.id] && hamming(H[p.id], pr.photo_hash) < TT_MARGIN);
    if (near.length !== 1) return;
    const p = near[0]; if (freePiece(p) && !linkedPieceIds.has(p.id) && hamming(H[p.id], pr.photo_hash) <= TT_SAME) out[pr.product_id] = p.id;
  });
  const by = {}; Object.values(out).forEach(id => { by[id] = (by[id] || 0) + 1; });
  Object.keys(out).forEach(k => { if (by[out[k]] > 1) delete out[k]; });   /* une pièce visée par deux produits : choix manuel */
  return out;
}
/** Pièces dont il faut calculer l'empreinte : seulement si un produit non relié a une empreinte. */
export const piecesToHash = (products, pieces, linked, known) => products.some(p => !p.piece_id && !p.ballot_ref && usableHash(p.photo_hash))
  ? pieces.filter(p => p.photo && freePiece(p) && !linked.has(p.id) && !(p.photo in known)) : [];
/** Saisie « nouveau ballot » : nom, prix total (euros) et nombre de pièces, tous obligatoires. */
export function checkNewBallot(label, price, units) {
  const l = String(label || '').trim(), p = num(price), n = Number(units);
  if (!l) return 'nom'; if (p == null || p < 0 || p > 1e6) return 'prix'; if (!Number.isInteger(n) || n < 1 || n > 100000) return 'nombre';
  return null;
}
