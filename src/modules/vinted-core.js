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

/* ---------- importer le dressing Vinted dans le stock Max ---------- */
/** Annonces à importer comme fiches : en ligne sur Vinted, pas encore liées, pas ignorées, pas vendues.
    Cochée par défaut, sauf si l'annonce est masquée sur Vinted ou si une pièce ressemblante existe déjà dans Max (risque de doublon). */
export function importCandidates(annonces, pieces, linked) {
  return annonces.filter(a => !a.piece_id && !a.ignoree && !a.is_sold && a.sale_status !== 'completed' && !a.missing).map(a => {
    const sim = suggestPieces(a, pieces, linked, 1)[0];
    return { vintedId: a.vinted_id, checked: !a.is_hidden && !sim, reason: a.is_hidden ? 'masquee' : sim ? 'ressemble' : '', similarId: sim ? sim.id : null };
  });
}
/** Mots du titre Vinted → catégorie et type de Max (catégories de form.js). Le premier mot trouvé gagne ; rien n'est deviné sans mot connu. */
export const TITLE_RULES = [
  ['sweat a capuche', 'Sweat', 'Sweat à capuche'], ['hoodie', 'Sweat', 'Sweat à capuche'], ['capuche', 'Sweat', 'Sweat à capuche'], ['col roule', 'Sweat', 'Pull Col Roulé'], ['demi zip', 'Sweat', 'Pull demi-zip'], ['half zip', 'Sweat', 'Pull demi-zip'],
  ['col v', 'Sweat', 'V Col Pull'], ['pull', 'Sweat', 'Rond Col Pull'], ['sweat', 'Sweat', null], ['gilet', 'Sweat', null], ['survetement', 'Sweat', 'Survetements'],
  ['t shirt', 'Tshirt', null], ['tee shirt', 'Tshirt', null], ['tshirt', 'Tshirt', null], ['chemise', 'Chemise', null], ['polo', 'Polo', null], ['maillot', 'Maillot', null],
  ['doudoune', 'Veste', 'Doudoune'], ['parka', 'Veste', 'Parka'], ['polaire', 'Veste', 'Polaire'], ['blazer', 'Veste', 'Blazers'], ['bomber', 'Veste', 'Bomber'], ['manteau', 'Veste', 'Manteau long'],
  ['coupe vent', 'Veste', 'Coupe-vent'], ['blouson', 'Veste', 'Blouson'], ['veste', 'Veste', null], ['jean', 'Pantalon', null], ['pantalon', 'Pantalon', null], ['short', 'Short', null], ['robe', 'RobeJupe', null], ['jupe', 'RobeJupe', null]];
export function guessCategory(title, rules) {
  const T = ' ' + normTxt(title) + ' ';
  for (const [kw, cat, sub] of rules || TITLE_RULES) if (T.includes(' ' + kw + ' ') || T.includes(' ' + kw + 's ')) return sub ? { cat, sub } : { cat };
  return null;
}
/** Fiche Max créée à partir d'une annonce Vinted. Identifiant stable (vt-<id Vinted>) : réimporter ne crée pas de doublon.
    Le prix d'achat est inconnu (non renseigné, jamais 0) ; le prix Vinted devient le prix visé ; la date de première synchro sert d'entrée et de publication. */
export function pieceFromAnnonce(a, o) {
  const opt = o || {}, d = a.published_at ? parisDate(a.published_at) : String(a.first_seen_at || new Date().toISOString()).slice(0, 10), price = a.price != null ? Number(a.price) : null;
  const p = { id: 'vt-' + a.vinted_id, statut: a.is_hidden ? 'Pas Disponible' : 'Disponible', marque: a.brand || undefined, taille: a.size || undefined, pvise: isFinite(price) ? price : undefined,
    entree: d, pub: d, note: a.title || undefined, cree: opt.now || Date.now(), vinted: { id: a.vinted_id, url: a.url || null, photo: a.photo || null } };
  const g = guessCategory(a.title, opt.rules); if (g) { p.cat = g.cat; if (g.sub) p.sub = g.sub; }
  if (opt.code) p.code = opt.code;
  Object.keys(p).forEach(k => p[k] === undefined && delete p[k]); return p;
}

/* ---------- importer les ventes passées ---------- */
const saleDate = a => a.completed_at || a.sold_at || null;
const daysApart = (x, y) => Math.abs(Date.parse(x) - Date.parse(y)) / 864e5;
/** Ventes Vinted à importer comme fiches vendues : pas encore liées, pas ignorées. Décochées par défaut si :
    la vente est peut-être déjà notée dans Max (même marque, prix à 1 € près, date à 10 jours près), la pièce semble encore en stock
    (mieux vaut l'associer, elle passera en « Vendu »), ou la date de vente est inconnue. */
export function salesImportCandidates(annonces, pieces, linked) {
  const sold = pieces.filter(p => p.statut === 'Vendu');
  return annonces.filter(a => !a.piece_id && !a.ignoree && (a.is_sold || a.sale_status)).map(a => {
    const when = saleDate(a), pv = a.sold_price != null ? Number(a.sold_price) : a.price != null ? Number(a.price) : null, title = ' ' + normTxt(a.title) + ' ', brand = normTxt(a.brand);
    const dup = when && sold.find(p => { const b = normTxt(p.marque); return b && (b === brand || title.includes(' ' + b + ' ')) && isN(p.pv) && pv != null && Math.abs(p.pv - pv) <= 1 && p.dv && daysApart(p.dv, when) <= 10; });
    const stock = !dup && suggestPieces(a, pieces, linked, 1).find(s => s.why.includes('taille'));
    const reason = !when ? 'sans_date' : dup ? 'deja_notee' : stock ? 'en_stock' : '';
    return { vintedId: a.vinted_id, checked: !reason, reason, similarId: dup ? dup.id : stock ? stock.id : null };
  });
}
/** Fiche vendue créée depuis une vente Vinted : prix de vente, date de vente, canal Vinted, acheteur (pseudo). Sans date de publication connue, entrée et publication restent vides (pas de faux délai de vente). */
export function salePieceFromAnnonce(a, o) {
  const p = pieceFromAnnonce(a, o), when = saleDate(a);
  if (!a.published_at) { delete p.pub; delete p.entree; }
  delete p.pvise;
  return Object.assign(p, { statut: 'Vendu', pv: a.sold_price != null ? Number(a.sold_price) : a.price != null ? Number(a.price) : undefined, dv: when ? parisDate(when) : undefined, canal: 'Vinted' }, a.buyer ? { acheteur: a.buyer } : {});
}

/** Fiches importées dont la date de publication est encore celle de la première synchro (faute de mieux) alors que Vinted a fourni la vraie date.
    Seules les fiches créées par l'import (vt-…) et dont la date n'a pas été modifiée à la main sont corrigées. Renvoie [{ id, pub, entree }]. */
export function dateFixes(annonces, pieces) {
  const out = [];
  annonces.forEach(a => {
    if (!a.published_at || !a.piece_id || a.piece_id !== 'vt-' + a.vinted_id) return;
    const p = pieces.find(x => x.id === a.piece_id); if (!p) return;
    const first = String(a.first_seen_at || '').slice(0, 10), real = parisDate(a.published_at);
    if (p.pub !== first || real === first) return;                 /* déjà corrigée, ou modifiée à la main, ou identique */
    out.push({ id: p.id, pub: real, entree: p.entree === first ? real : p.entree });
  });
  return out;
}

/** Fiches vendues liées à une annonce Vinted, sans date de vente, alors que Vinted l'a fournie depuis (historique des ventes lu après l'import).
    Seule une date vide est remplie : une date saisie à la main n'est jamais modifiée. Renvoie [{ id, dv }]. */
export function soldDateFixes(annonces, pieces) {
  const out = [];
  annonces.forEach(a => {
    const when = saleDate(a); if (!when || !a.piece_id) return;
    const p = pieces.find(x => x.id === a.piece_id);
    if (p && p.statut === 'Vendu' && !p.dv) out.push({ id: p.id, dv: parisDate(when) });
  });
  return out;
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
