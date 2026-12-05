/* ---------- Synchro Vinted : logique côté appli (pure, sans écran ni réseau) ----------
   Suggestions de lien annonce ↔ pièce (lien automatique seulement quand c'est sûr, voir autoLinks), vente appliquée à une fiche, et « garde » qui réapplique
   une vente écrite par le serveur si une modification locale l'a écrasée lors de la synchronisation. */
import { hamming, usableHash, SAME_PHOTO } from './photo-hash.js';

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

/** Associations automatiques, faites sans relecture (chacune peut être défaite) : seulement quand c'est sûr.
    1) Même photo : empreinte à 6 bits près, une seule pièce Disponible / Pas Disponible non liée la porte.
    2) Sinon le texte : même marque ET même taille ET (prix proche ou même type), une seule meilleure pièce (aucun ex aequo).
    Une pièce visée par plusieurs annonces n'est jamais associée ; un couple déjà défait par l'utilisateur (`refused`) non plus.
    pieceHashes : { idPièce: empreinte }. Renvoie [{ vintedId, pieceId, how: 'photo' | 'texte' }]. */
export function autoLinks(annonces, pieces, linked, pieceHashes, refused) {
  const H = pieceHashes || {}, no = refused || new Set(), cand = [];
  const free = p => !linked.has(p.id) && (p.statut === 'Disponible' || p.statut === 'Pas Disponible');
  annonces.forEach(a => {
    if (a.piece_id || a.ignoree) return;
    if (usableHash(a.photo_hash)) {
      const m = pieces.filter(p => free(p) && H[p.id] && hamming(H[p.id], a.photo_hash) <= SAME_PHOTO && !no.has(a.vinted_id + '|' + p.id));
      if (m.length === 1) { cand.push({ vintedId: a.vinted_id, pieceId: m[0].id, how: 'photo' }); return; }
      if (m.length > 1) return;                                                  /* plusieurs pièces avec la même photo : choix manuel */
    }
    const s = suggestPieces(a, pieces, linked, 3).filter(x => !no.has(a.vinted_id + '|' + x.id));
    if (!s.length || !s[0].why.includes('taille') || !(s[0].why.includes('prix') || s[0].why.includes('type'))) return;
    if (s[1] && s[1].score >= s[0].score) return;
    cand.push({ vintedId: a.vinted_id, pieceId: s[0].id, how: 'texte' });
  });
  const by = {}; cand.forEach(c => { by[c.pieceId] = (by[c.pieceId] || 0) + 1; });
  return cand.filter(c => by[c.pieceId] === 1);
}
/** Pièces dont il faut calculer l'empreinte de photo : utile seulement si une annonce non liée a une empreinte. */
export const piecesToHash = (annonces, pieces, linked, known) => annonces.some(a => !a.piece_id && !a.ignoree && usableHash(a.photo_hash))
  ? pieces.filter(p => p.photo && !linked.has(p.id) && (p.statut === 'Disponible' || p.statut === 'Pas Disponible') && !(p.photo in known)) : [];

/** Compteurs Vinted de chaque pièce liée : { idPièce: { views, favourites, offers, messages, saleStatus } }.
    Plusieurs annonces liées à la même pièce (republication) : l'annonce encore en ligne l'emporte, puis la plus vue. */
export function statsByPiece(annonces) {
  const out = {}, rk = {}, live = a => (a.missing || a.is_sold || a.ignoree ? 0 : 1);
  (annonces || []).forEach(a => {
    if (!a || !a.piece_id) return; const id = a.piece_id, r = live(a), v = isN(a.views) ? a.views : -1;
    if (rk[id] && (rk[id].r > r || (rk[id].r === r && rk[id].v >= v))) return;
    rk[id] = { r, v };
    out[id] = { views: isN(a.views) ? a.views : null, favourites: a.favourites || 0, offers: a.offers_count || 0, messages: a.messages_count || 0, saleStatus: a.sale_status || null, lastOffer: a.last_offer != null && isFinite(Number(a.last_offer)) ? Number(a.last_offer) : null };
  });
  return out;
}

/* ---------- statistiques des annonces dans le temps ---------- */
/** Annonces en ligne à suivre : ni vendues, ni disparues du dressing, ni masquées, ni ignorées. */
export const activeListings = annonces => annonces.filter(a => !a.is_sold && !a.missing && !a.is_hidden && !a.ignoree && a.sale_status !== 'completed' && !String(a.vinted_id).startsWith('tx'));
/** Conseil pour une annonce. `s` = ligne de vinted_stats_resume (mesures d'il y a 7 et 30 jours). Max conseille seulement : l'utilisateur modifie lui-même sur Vinted.
    Ordre : nouvelle (< 7 j) → offre aux favoris → prix à revoir (vue mais pas mise en favori) → ne bouge plus (≥ 30 j, presque plus vue) → ok. */
export const ADVICE_RANK = { offre: 0, prix: 1, stagne: 2, ok: 3, nouveau: 4 };
export function listingAdvice(a, s, nowMs = Date.now()) {
  const start = Date.parse(a.published_at || a.first_seen_at || ''), days = isFinite(start) ? Math.max(0, Math.floor((nowMs - start) / 864e5)) : null;
  const views = a.views ?? (s && s.views) ?? null, fav = a.favourites ?? (s && s.favourites) ?? null, price = Number(a.price);
  const week = s && s.day_7 && s.views_7 != null && views != null ? { dv: Math.max(0, views - s.views_7), df: fav != null && s.favourites_7 != null ? fav - s.favourites_7 : null, since: s.day_7 } : null;
  const rate = days && views != null ? views / days : null;
  const drop = f => (isFinite(price) && price > 0 ? Math.max(1, Math.round(price * f)) : null);
  let verdict = 'ok', newPrice = null;
  if (days == null || days < 7) verdict = 'nouveau';
  else if (fav != null && fav >= 5 && days >= 14) verdict = 'offre';
  else if (views != null && views >= 50 && (fav || 0) <= 1 && days >= 14) { verdict = 'prix'; newPrice = drop(0.9); }
  else if (days >= 30 && (week ? week.dv < 5 : rate != null && rate < 1)) { verdict = 'stagne'; newPrice = drop(0.85); }
  return { days, views, fav, week, rate, verdict, newPrice, trackedSince: s ? s.first_day : null };
}
/** Annonces en ligne avec leur conseil, les plus urgentes d'abord (puis les plus anciennes). */
export function listingReport(annonces, resume, nowMs = Date.now()) {
  const by = new Map((resume || []).map(r => [String(r.vinted_id), r]));
  return activeListings(annonces).map(a => ({ a, ...listingAdvice(a, by.get(String(a.vinted_id)), nowMs) }))
    .sort((x, y) => ADVICE_RANK[x.verdict] - ADVICE_RANK[y.verdict] || (y.days ?? -1) - (x.days ?? -1));
}

/* ---------- porte-monnaie Vinted ---------- */
/** Nature d'une opération, d'après son libellé et son signe (le champ « type » de Vinted n'est pas fiable : une vente y est notée « debit »). */
export function walletCategory(l) {
  const t = normTxt(l.title), amt = Number(l.amount);
  if (/virement|retrait|transfert|withdraw|payout|banque/.test(t)) return 'virement';
  if (/rembours|refund/.test(t)) return 'remboursement';
  if (/vente|sale|sold/.test(t) && amt > 0) return 'vente';
  if (/frais|etiquette|boost|vitrine|mise en avant|fee|bordereau|envoi|shipping|protection/.test(t)) return 'frais';
  if (/achat|purchase|commande|order/.test(t) && amt < 0) return 'achat';
  return amt >= 0 ? 'entree' : 'sortie';
}
const monthKey = iso => { const d = new Date(iso); return isFinite(d) ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') : ''; };
/** Totaux par mois (du plus récent au plus ancien). Les virements vers la banque ne sont ni une recette ni une dépense : comptés à part. */
export function walletMonths(lines, mois) {
  const by = {};
  (lines || []).forEach(l => {
    const k = monthKey(l.date); if (!k) return; const m = by[k] || (by[k] = { key: k, ventes: 0, nbVentes: 0, frais: 0, achats: 0, remboursements: 0, virements: 0, autres: 0 });
    const c = walletCategory(l), a = Number(l.amount) || 0;
    if (c === 'vente') { m.ventes += a; m.nbVentes++; } else if (c === 'frais') m.frais += a; else if (c === 'achat') m.achats += a; else if (c === 'remboursement') m.remboursements += a; else if (c === 'virement') m.virements += a; else m.autres += a;
  });
  (mois || []).forEach(s => { const k = s.annee + '-' + String(s.mois).padStart(2, '0'); const m = by[k] || (by[k] = { key: k, ventes: 0, nbVentes: 0, frais: 0, achats: 0, remboursements: 0, virements: 0, autres: 0 }); m.soldeFin = s.solde_fin == null ? null : Number(s.solde_fin); });
  const r2 = n => Math.round(n * 100) / 100;
  return Object.values(by).map(m => ({ ...m, ventes: r2(m.ventes), frais: r2(m.frais), achats: r2(m.achats), remboursements: r2(m.remboursements), virements: r2(m.virements), autres: r2(m.autres), net: r2(m.ventes + m.frais + m.achats + m.remboursements + m.autres) }))
    .sort((a, b) => (a.key < b.key ? 1 : -1));
}
const sameT = (a, b) => { const x = normTxt(String(a || '').replace(/(\.\.\.|…)\s*$/, '')), y = normTxt(String(b || '').replace(/(\.\.\.|…)\s*$/, '')); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 12 && (x.startsWith(y) || y.startsWith(x)))); };
/** Relie chaque vente encaissée à son annonce Vinted (numéro de transaction, sinon même titre à 3 semaines près, sans ambiguïté), puis à la pièce Max liée.
    `ecart` = montant encaissé − prix de vente noté dans Max (une offre acceptée plus bas que l'annonce, par exemple). */
export function walletMatches(lines, annonces, pieces) {
  const used = new Set(), byP = new Map((pieces || []).map(p => [p.id, p]));
  return (lines || []).filter(l => walletCategory(l) === 'vente').map(l => {
    /* 1) même conversation (identifiant sûr, venu des e-mails ou des ventes) ; 2) n° de transaction ; 3) titre unique à 21 jours près */
    let a = l.entity_id ? annonces.find(x => x.conversation_id && String(x.conversation_id).toLowerCase() === String(l.entity_id).toLowerCase() && !used.has(x.vinted_id)) : null;
    if (!a && l.tx_id) a = annonces.find(x => x.transaction_id && String(x.transaction_id) === String(l.tx_id) && !used.has(x.vinted_id));
    if (!a) {
      const t = Date.parse(l.date), c = annonces.filter(x => !used.has(x.vinted_id) && (x.is_sold || x.sale_status) && sameT(x.title, l.subtitle)
        && (() => { const d = Date.parse(x.completed_at || x.sold_at || ''); return !isFinite(d) || Math.abs(d - t) <= 21 * 864e5; })());
      if (c.length === 1) a = c[0];
    }
    if (a) used.add(a.vinted_id);
    const p = a && a.piece_id ? byP.get(a.piece_id) : null, pv = p && p.pv != null && p.pv !== '' ? Number(p.pv) : null, amt = Number(l.amount);
    return { line: l, annonce: a || null, piece: p || null, ecart: pv != null && isFinite(pv) ? Math.round((amt - pv) * 100) / 100 : null };
  });
}

/* ---------- transfert automatique des e-mails Vinted ---------- */
/** Fichier de filtre Gmail (Paramètres › Filtres › Importer des filtres) : e-mails envoyés par Vinted → transférés à l'adresse Max.
    Gmail n'accepte ce transfert qu'une fois l'adresse confirmée (étape précédente de l'assistant). */
export const VINTED_SENDERS = ['vinted.fr', 'vinted.com', 'vinted.be', 'vinted.es', 'vinted.it', 'vinted.de', 'vinted.nl', 'vinted.co.uk', 'vinted.lu', 'vinted.pt', 'vinted.at', 'vinted.pl'];
export function gmailFilterXml(address) {
  if (!/^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address || '')) throw new Error('adresse invalide');
  const x = s => String(s).replace(/&/g, '&amp;').replace(/'/g, '&apos;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns='http://www.w3.org/2005/Atom' xmlns:apps='http://schemas.google.com/apps/2006'>
  <title>Mail Filters</title>
  <entry>
    <category term='filter'></category>
    <title>Max - e-mails Vinted</title>
    <content></content>
    <apps:property name='from' value='${x('{' + VINTED_SENDERS.join(' ') + '}')}'/>
    <apps:property name='forwardTo' value='${x(address)}'/>
    <apps:property name='sizeOperator' value='s_sl'/>
    <apps:property name='sizeUnit' value='s_smb'/>
  </entry>
</feed>
`;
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
export const EVENT_LABEL = { item_sold: 'Vente', shipping_label: 'Bordereau', parcel_dropped: 'Colis déposé', order_update: 'Commande mise à jour', sale_completed: 'Transaction finalisée', offer_received: 'Offre', favourited: 'Favori', new_message: 'Message', purchase_ready_for_pickup: 'Achat à retirer', payout: 'Virement vers ta banque', avertissement: 'Avertissement' };
/** Adresse de réception. Base « @domaine.fr » (Cloudflare, adresse catch-all) → <inbox_id>@domaine.fr ; base « boite@domaine » (Postmark) → boite+<inbox_id>@domaine.
    Base vide = réception pas encore configurée. */
export const inboxAddress = (base, inboxId) => { if (!base || !inboxId || base.indexOf('@') < 0) return ''; const [l, d] = base.split('@'); return (l ? l + '+' : '') + inboxId + '@' + d; };

/* ---------- ventes reçues par e-mail sans annonce reliée (extension pas utilisée) ---------- */
/** Ventes « Ton article s'est vendu » sans pièce reconnue et pas encore traitées (confirmées ou ignorées), sur 90 jours. */
export function mailSalesToLink(events, done, nowMs = Date.now()) {
  const D = new Set((done || []).map(String));
  return (events || []).filter(e => e && e.type === 'item_sold' && !e.vinted_id && e.auth_ok !== false && !D.has(String(e.id)) && !(e.payload && e.payload.piece_id) && nowMs - Date.parse(e.created_at) < 90 * 864e5);
}
/** Miniature d'e-mail recadrée par Vinted : tolérance plus large qu'entre deux photos entières (proposition seulement, l'utilisateur confirme). */
export const MAIL_PHOTO = 12;
/** Pièces en stock dont la photo ressemble à une miniature de l'e-mail, les plus proches d'abord. */
export function photoMatches(thumbHashes, pieces, pieceHashes, max = 3) {
  const T = (thumbHashes || []).filter(usableHash), H = pieceHashes || {}, out = [];
  if (!T.length) return out;
  (pieces || []).forEach(p => { if (p.statut === 'Vendu' || !usableHash(H[p.id])) return; const d = Math.min(...T.map(h => hamming(h, H[p.id]))); if (d <= MAIL_PHOTO) out.push({ id: p.id, d }); });
  return out.sort((a, b) => a.d - b.d).slice(0, max);
}
/** Champs de vente d'une vente reçue par e-mail et confirmée par l'utilisateur. */
export function mailSalePatch(e) {
  const p = (e && e.payload) || {}, pv = p.price != null && isFinite(Number(p.price)) ? Number(p.price) : null, o = { statut: 'Vendu', pv, dv: parisDate(e.created_at), canal: 'Vinted' };
  if (p.buyer) o.acheteur = p.buyer; return o;
}
/** Ventes passées en « Vendu » par le serveur grâce au code du titre : à réappliquer si une modification locale les a écrasées (une seule fois par vente). */
export function mailGuard(events, pieces, done) {
  const D = new Set((done || []).map(String)), out = [];
  (events || []).forEach(e => { const p = e && e.payload; if (!p || !p.piece_patch || !p.piece_id || D.has(String(e.id))) return; const local = (pieces || []).find(x => x.id === p.piece_id); if (!local) return; out.push({ id: String(e.id), pieceId: p.piece_id, apply: local.statut !== 'Vendu', patch: p.piece_patch }); });
  return out;
}
/** Titre terminé par le code de la pièce (« … · A123 »), sans dépasser la longueur permise. */
export const withCode = (title, code, max = 60) => { const c = code ? ' · ' + code : ''; return c ? String(title || '').slice(0, Math.max(0, max - c.length)).trim() + c : String(title || '').slice(0, max); };
