/* ---------- Synchro Vinted : logique côté appli (pure, sans écran ni réseau) ----------
   Suggestions de lien annonce ↔ pièce (jamais de lien automatique), vente appliquée à une fiche, et « garde » qui réapplique
   une vente écrite par le serveur si une modification locale l'a écrasée lors de la synchronisation. */

export const normTxt = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isN = x => typeof x === 'number' && isFinite(x);

/** Pièces candidates pour une annonce : même marque (dans le titre ou égale), même taille, prix proche, pièce Disponible et pas déjà liée.
    Renvoie [{ id, score, why[] }] triés, au plus `max`. Aucune pièce n'est liée ici. */
export function suggestPieces(a, pieces, linked, max) {
  const title = ' ' + normTxt(a.title) + ' ', brandA = normTxt(a.brand), sizeA = normTxt(a.size), price = isN(a.price) ? a.price : Number(a.price);
  const out = [];
  pieces.forEach(p => {
    if (p.statut !== 'Disponible' || linked.has(p.id)) return;
    const why = []; let score = 0; const b = normTxt(p.marque);
    if (b && (b === brandA || title.includes(' ' + b + ' '))) { score += 3; why.push('marque'); }
    const tz = normTxt(p.taille); if (tz && sizeA && tz === sizeA) { score += 2; why.push('taille'); }
    const ref = isN(p.pvise) ? p.pvise : Number(p.pvise); if (isFinite(price) && isFinite(ref) && ref > 0 && Math.abs(ref - price) <= Math.max(2, ref * 0.15)) { score += 1; why.push('prix'); }
    const ty = normTxt(p.sub || p.cat); if (ty && ty.length >= 3 && title.includes(' ' + ty.split(' ')[0])) { score += 1; why.push('type'); }
    if (!why.includes('marque')) return;                       /* la marque est le minimum pour proposer une pièce */
    out.push({ id: p.id, score, why });
  });
  return out.sort((x, y) => y.score - x.score).slice(0, max || 5);
}

/** Associations « sûres » à faire en une fois, que l'utilisateur relit avant de valider.
    Sûre = même marque ET même taille, une seule meilleure pièce (pas d'ex aequo), et chaque pièce n'est proposée qu'à une annonce.
    Une annonce dont la vente est terminée ferait passer la pièce en « Vendu » : elle est marquée `sells` (décochée par défaut dans l'écran). */
export function bulkProposals(annonces, pieces, linked) {
  const cand = [];
  annonces.forEach(a => {
    if (a.piece_id || a.ignoree) return;
    const s = suggestPieces(a, pieces, linked, 3);
    if (!s.length || !s[0].why.includes('taille')) return;
    if (s[1] && s[1].score === s[0].score) return;                            /* deux pièces aussi probables : trop incertain */
    cand.push({ vintedId: a.vinted_id, pieceId: s[0].id, score: s[0].score, why: s[0].why, sells: a.sale_status === 'completed' });
  });
  const byPiece = {}; cand.forEach(c => { (byPiece[c.pieceId] = byPiece[c.pieceId] || []).push(c); });
  return cand.filter(c => byPiece[c.pieceId].length === 1).sort((x, y) => y.score - x.score);   /* une pièce visée par plusieurs annonces : on laisse choisir à la main */
}

/** Date AAAA-MM-JJ (heure de Paris) d'un horodatage ISO, comme `dv` dans Max. */
export const parisDate = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
/** Champs de vente pour une annonce Vinted terminée (même règle que le serveur). */
export function salePatch(a) {
  const pv = a.sold_price != null ? Number(a.sold_price) : a.price != null ? Number(a.price) : null, p = { statut: 'Vendu', pv, dv: parisDate(a.completed_at || new Date().toISOString()), canal: 'Vinted' };
  if (a.buyer) p.acheteur = a.buyer; return p;
}
/** Applique une vente à une fiche locale. Une pièce déjà vendue n'est jamais écrasée : { piece: null, warn }. */
export function sellPiece(p, patch) { if (!p) return { piece: null, warn: 'piece_introuvable' }; if (p.statut === 'Vendu') return { piece: null, warn: 'deja_vendue' }; return { piece: Object.assign({}, p, patch), warn: null }; }

/** Garde : pour une annonce dont la vente a été écrite par le serveur (app_ack = false), décide quoi faire de la fiche locale.
    'ack' : la fiche locale est déjà vendue → accuser réception ; 'apply' : réappliquer la vente en local (elle sera renvoyée au serveur) ; 'wait' : fiche pas encore reçue. */
export function guardDecision(row, local) {
  if (!row || row.app_ack || !row.piece_id || !row.piece_patch) return 'none';
  if (!local) return 'wait';
  return local.statut === 'Vendu' ? 'ack' : 'apply';
}

/** Étape de vente lisible. */
export const SALE_STEP = { sold: 'Vendue', label_created: 'Bordereau créé', shipped: 'Colis déposé', awaiting_buyer_pickup: 'En attente du retrait par l\'acheteur', completed: 'Transaction finalisée' };
export const EVENT_LABEL = { item_sold: 'Vente', shipping_label: 'Bordereau', parcel_dropped: 'Colis déposé', order_update: 'Commande mise à jour', sale_completed: 'Transaction finalisée', offer_received: 'Offre', favourited: 'Favori', new_message: 'Message', purchase_ready_for_pickup: 'Achat à retirer', avertissement: 'Avertissement' };
/** Adresse de réception. Base « @domaine.fr » (Cloudflare, adresse catch-all) → <inbox_id>@domaine.fr ; base « boite@domaine » (Postmark) → boite+<inbox_id>@domaine.
    Base vide = réception pas encore configurée. */
export const inboxAddress = (base, inboxId) => { if (!base || !inboxId || base.indexOf('@') < 0) return ''; const [l, d] = base.split('@'); return (l ? l + '+' : '') + inboxId + '@' + d; };
