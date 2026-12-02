import { app } from '../state.js';
import { $, esc, eur, fd } from './core.js';
import { TI, TOOLS, sheetHead, showSheet } from './tools-index.js';
import * as V from './vinted-core.js';
import { genCode } from './form.js';

/* ---------- Synchro Vinted : écrans ---------- */
/* Réglages (jeton, adresse de réception, transfert Gmail, extension), À associer, Activité, Achats ; compteurs sur la fiche d'une pièce liée.
   Données lues dans Supabase (tables vinted_*, RLS : chacun ne voit que ses lignes). L'appli n'écrit que : le lien annonce ↔ pièce, « Ignorer »,
   l'accusé de réception d'une vente, « Retiré » pour un achat. Les fiches restent écrites par la synchronisation habituelle de Max. */

/* Domaine de réception Cloudflare, sous la forme « @tondomaine.fr » (chaque utilisateur reçoit <inbox_id>@tondomaine.fr), à remplir une fois
   Email Routing configuré. Ce n'est pas un secret. (Avec Postmark : « 1a2b3c@inbound.postmarkapp.com ».) */
export const VINTED_INBOUND_BASE = '@synoshops.com';
/* Lien d'installation de l'extension (Chrome Web Store ou page d'aide), à remplir après publication. */
export const VINTED_EXTENSION_URL = '';

TOOLS.splice(Math.max(0, TOOLS.findIndex(x => x.k === 'rappels')), 0,
  { k: 'vinted', t: 'Vinted', d: 'Ton dressing, tes ventes et tes achats Vinted, lus par l\'extension et tes e-mails', i: TI('<path d="M4 7h16l-2 12H6L4 7z"/><path d="M9 7a3 3 0 0 1 6 0"/>') });
const openTool0 = app.openTool; app.openTool = k => (k === 'vinted' ? openVinted() : openTool0(k));

let tab = 'reglages', jeton = '', cache = { con: null, ann: [], ev: [], ach: [], at: 0 }, busy = false, err = '';
const ready = () => !!(app.cloud && app.sb && app.user);
const pill = (txt, c) => `<span style="display:inline-block;font-size:11px;font-weight:700;color:#fff;background:${c};border-radius:999px;padding:2px 8px;margin-left:6px">${esc(txt)}</span>`;
const money = v => (v == null ? '—' : eur(Number(v)));
const dt = iso => (iso ? fd(String(iso).slice(0, 10)) : '—');

async function load() {
  if (!ready()) return; const sb = app.sb;
  const [c, a, e, h] = await Promise.all([
    sb.from('vinted_connexions').select('*').maybeSingle(),
    sb.from('vinted_annonces').select('*').order('last_seen_at', { ascending: false }).limit(5000),
    sb.from('vinted_evenements').select('id, type, vinted_id, auth_ok, payload, created_at').order('created_at', { ascending: false }).limit(150),
    sb.from('vinted_achats').select('*').eq('retire', false).order('pickup_before', { ascending: true }).limit(200)]);
  const bad = [c, a, e, h].find(r => r.error); if (bad) throw bad.error;
  cache = { con: c.data, ann: a.data || [], ev: e.data || [], ach: h.data || [], at: Date.now() };
}

export async function openVinted(t) {
  if (t) tab = t;
  if (!ready()) { showSheet(sheetHead(t_('Vinted')) + `<div class="empty">${t_('Connecte-toi à ton compte Max (Réglages) pour utiliser la synchro Vinted : elle passe par le serveur.')}</div>`); return; }
  render(true);
  try { await load(); err = ''; await guard(); fixDates(); } catch (e) { err = t_('Lecture impossible : {e}', { e: e && e.message || '' }); }
  render();
}
const t_ = (s, o) => t(s, o);
function render(loading) {
  const T = [['reglages', 'Réglages'], ['associer', 'À associer'], ['activite', 'Activité'], ['achats', 'Achats']], n = toAssociate().length;
  const tabs = `<div class="chips" style="margin-bottom:12px">${T.map(([k, l]) => `<button type="button" class="chip${tab === k ? ' on' : ''}" data-vt="tab" data-v="${k}">${t(l)}${k === 'associer' && n ? ' · ' + n : ''}</button>`).join('')}</div>`;
  const body = loading && !cache.at ? `<div class="hint">${t('Chargement…')}</div>` : tab === 'masse' && bulk ? bulkHTML() : tab === 'import' && imp ? impHTML() : tab === 'reglages' ? reglagesHTML() : tab === 'associer' ? associerHTML() : tab === 'activite' ? activiteHTML() : achatsHTML();
  showSheet(sheetHead(t('Vinted')) + tabs + (err ? `<div class="hint" style="color:var(--red);margin-bottom:8px">${esc(err)}</div>` : '') + body);
  $('shc').onclick = onClick;
  $('shc').onchange = e => {
    if (imp && e.target.id === 'vt_iph') { imp.photos = e.target.checked; return; }
    const ik = e.target.dataset && e.target.dataset.ik; if (ik && imp) { if (e.target.checked) imp.on.add(ik); else imp.on.delete(ik); const b = document.querySelector('#shc [data-vt="ikgo"]'); if (b) { b.textContent = t('Importer les {n} cochée(s)', { n: imp.on.size }); b.disabled = !imp.on.size; } return; }
    const k = e.target.dataset && e.target.dataset.bk; if (!k || !bulk) return; if (e.target.checked) bulk.on.add(k); else bulk.on.delete(k); const b = document.querySelector('#shc [data-vt="bkgo"]'), n = bulk.on.size; if (b) { b.textContent = t('Associer les {n} cochée(s)', { n }); b.disabled = !n; } };
}

/* ---- Connexion de l'extension en un clic ----
   L'extension installée se signale sur la page de Max (attribut data-max-vinted-ext). Au clic, Max génère un nouveau jeton et le lui transmet
   avec l'adresse de son propre serveur (version publiée ou version test) : rien à copier ni à coller. */
export const extVersion = (d = document) => (d.documentElement.dataset && d.documentElement.dataset.maxVintedExt) || '';
export const syncUrl = (cfg = window.STOCK_CONFIG || {}) => (cfg.supabaseUrl ? String(cfg.supabaseUrl).replace(/\/+$/, '') + '/functions/v1/vinted-sync' : '');
export function pairExtension(token, apiUrl, w = window, ms = 3000) {
  return new Promise(ok => {
    /* la réponse ne contient qu'un oui/non : aucune donnée à protéger (source nulle tolérée pour les navigateurs simulés des tests) */
    let tm = 0; const on = e => { const d = e.data; if ((e.source === w || e.source == null) && d && d.source === 'max-vinted-ext' && d.type === 'MAX_VINTED_PAIRED') done(!!d.ok); };
    const done = v => { w.removeEventListener('message', on); clearTimeout(tm); ok(v); };
    tm = setTimeout(() => done(false), ms); w.addEventListener('message', on);
    w.postMessage({ source: 'max-app', type: 'MAX_VINTED_PAIR', token, apiUrl }, w.location.origin);
  });
}

/* ---- Réglages › Vinted ---- */
function reglagesHTML() {
  const c = cache.con, addr = c ? V.inboxAddress(VINTED_INBOUND_BASE, c.inbox_id) : '', ext = extVersion();
  const manual = jeton ? `<div class="fld"><input type="text" id="vt_tok" value="${esc(jeton)}" readonly></div><div class="acts two" style="margin:0"><button type="button" class="btn sec" data-vt="copy" data-v="vt_tok">${t('Copier')}</button><button type="button" class="btn sec" data-vt="hide">${t('J\'ai copié le jeton')}</button></div>`
    : `<button type="button" class="btn ${ext ? 'sec' : 'mint'}" data-vt="gen" style="width:100%"${busy ? ' disabled' : ''}>${c ? t('Générer un nouveau jeton') : t('Générer mon jeton')}</button>`;
  return `<div class="card"><h3>${t('Connexion de l\'extension')}</h3>
  ${ext ? `<p class="sub">${t('Extension détectée sur cet ordinateur. Un clic suffit : Max lui donne ton jeton et l\'adresse de ton serveur.')}</p>
    <button type="button" class="btn mint" data-vt="pair" style="width:100%"${busy ? ' disabled' : ''}>${t('Connecter l\'extension')}</button>
    <details style="margin-top:8px"><summary class="hint">${t('Connexion manuelle (jeton à coller)')}</summary><p class="sub">${t('Le jeton n\'est affiché qu\'une fois : en générer un nouveau désactive l\'ancien.')}</p>${manual}</details>`
  : `<p class="sub">${t('Installe l\'extension sur Chrome puis recharge cette page : la connexion se fera en un clic. Sinon, génère un jeton et colle-le dans l\'extension.')}</p>${manual}`}
  <div class="hint" style="margin-top:8px">${c && c.last_sync_at ? t('Dernière synchro du dressing : {d}', { d: new Date(c.last_sync_at).toLocaleString(app.LOC) }) : t('Aucune synchro du dressing pour l\'instant.')}</div></div>
  <div class="card"><h3>${t('Installer l\'extension')}</h3><p class="sub">${t('Sur ordinateur, avec Chrome : installe l\'extension, colle ton jeton, ouvre ton dressing Vinted et clique sur « Synchroniser mon dressing ». Elle lit ton dressing uniquement quand tu cliques et ne publie rien.')}</p>
  ${VINTED_EXTENSION_URL ? `<a class="btn sec" href="${esc(VINTED_EXTENSION_URL)}" target="_blank" rel="noopener" style="display:block;text-align:center">${t('Installer l\'extension')}</a>` : `<div class="hint">${t('Lien d\'installation pas encore disponible.')}</div>`}
  <div class="hint" style="margin-top:6px">${t('Vinted ne publie pas cette interface : elle peut changer ou être interdite par ses conditions. Utilise-la avec modération.')}</div></div>
  <div class="card"><h3>${t('Adresse de réception des e-mails')}</h3><p class="sub">${t('Tes e-mails Vinted (ventes, bordereaux, offres, achats) transférés à cette adresse mettent Max à jour tout seul.')}</p>
  ${!c ? `<div class="hint">${t('Génère d\'abord ton jeton : l\'adresse est créée en même temps.')}</div>` : addr ? `<div class="fld"><input type="text" id="vt_addr" value="${esc(addr)}" readonly></div><button type="button" class="btn sm sec" data-vt="copy" data-v="vt_addr">${t('Copier l\'adresse')}</button>` : `<div class="hint">${t('Réception des e-mails pas encore configurée sur le serveur.')}</div>`}
  ${c && c.gmail_link && /^https:\/\/([a-z0-9-]+\.)*google\.com\//i.test(c.gmail_link) ? `<div class="card" style="margin-top:8px;border-color:#2F6FDE"><b>${t('Gmail demande de confirmer le transfert')}</b><div class="hint">${t('Ouvre ce lien de Google, puis clique sur « Confirmer ». Il s\'efface au bout d\'un jour.')}</div><a class="btn mint" href="${esc(c.gmail_link)}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;margin-top:6px">${t('Confirmer le transfert dans Gmail')}</a></div>` : ''}
  ${c && c.gmail_code ? `<div class="card" style="margin-top:8px;border-color:#2F6FDE"><b>${t('Code de confirmation Gmail : {c}', { c: esc(c.gmail_code) })}</b><div class="hint">${t('Saisis-le dans Gmail › Paramètres › Transfert pour confirmer l\'adresse. Il s\'efface au bout d\'un jour.')}</div></div>` : ''}
  <details style="margin-top:8px"><summary>${t('Créer le transfert dans Gmail')}</summary><ol class="hint" style="padding-left:18px">
   <li>${t('Gmail › Paramètres › Voir tous les paramètres › Transfert et POP/IMAP › Ajouter une adresse de transfert : colle l\'adresse ci-dessus.')}</li>
   <li>${t('Gmail envoie un code de confirmation : il s\'affiche ici, sur cette page, quelques secondes plus tard.')}</li>
   <li>${t('Paramètres › Filtres › Créer un filtre : « De » contient vinted, puis « Transférer à » cette adresse.')}</li>
   <li>${t('Ne transfère que les e-mails Vinted : les autres sont ignorés et ne sont pas lus.')}</li></ol></details>
  ${c && c.last_email_at ? `<div class="hint">${t('Dernier e-mail reçu : {d}', { d: new Date(c.last_email_at).toLocaleString(app.LOC) })}</div>` : ''}</div>
  <div class="card"><h3>${t('Coordonnées des acheteurs')}</h3><p class="sub">${t('Pour les vendeurs Pro, les nom, adresse et e-mail des acheteurs servent uniquement aux factures. Ils sont effacés automatiquement après cette durée.')}</p>
  ${c ? `<div class="row2 fld"><div><input type="text" inputmode="numeric" id="vt_ret" value="${c.retention_mois}"></div><div><button type="button" class="btn sm sec" data-vt="ret">${t('Enregistrer (mois)')}</button></div></div><div class="hint">${t('3 ans (36 mois) par défaut, durée habituelle de conservation des factures. À vérifier selon ta situation.')}</div>` : ''}</div>`;
}
/* ---- À associer ---- */
const linkedIds = () => new Set(cache.ann.filter(a => a.piece_id).map(a => a.piece_id));
const toAssociate = () => cache.ann.filter(a => !a.piece_id && !a.ignoree && (a.sale_status || !a.is_sold));
function associerHTML() {
  const L = toAssociate().sort((x, y) => (y.sale_status === 'completed') - (x.sale_status === 'completed') || String(y.last_seen_at).localeCompare(String(x.last_seen_at))), linked = linkedIds();
  if (!L.length) return `<div class="empty">${t('Rien à associer : toutes tes annonces sont liées ou ignorées.')}</div>`;
  const props = V.bulkProposals(L, app.P, linked), imps = V.importCandidates(L, app.P, linked);
  const sales = V.salesImportCandidates(cache.ann, app.P, linked);
  const salesCard = sales.length ? `<div class="card" style="border-color:#E07B12"><b>${t('Importer tes ventes passées')}</b><div class="hint">${t('{n} vente(s) Vinted sans fiche dans Max. Chacune devient une fiche vendue (prix, date, acheteur), sauf celles que tu as peut-être déjà notées.', { n: sales.length })}</div><button type="button" class="btn sec" data-vt="impv" style="width:100%;margin-top:6px">${t('Importer mes ventes passées')}</button></div>` : '';
  const impCard = salesCard + (imps.length ? `<div class="card" style="border-color:#1D9E75"><b>${t('Importer ton dressing dans ton stock')}</b><div class="hint">${t('Crée une fiche Max pour chaque annonce Vinted qui n\'en a pas encore ({n}), déjà reliée à l\'annonce : marque, taille, prix, photo et titre. Tu relis la liste avant de valider.', { n: imps.length })}</div><button type="button" class="btn mint" data-vt="imp" style="width:100%;margin-top:6px">${t('Importer dans mon stock')}</button></div>` : '');
  const top = impCard + `<div class="card" style="border-color:#2F6FDE">${props.length ? `<b>${t('{n} association(s) sûre(s) proposée(s)', { n: props.length })}</b><div class="hint">${t('Même marque et même taille, une seule pièce possible. Tu relis la liste, tu décoches ce qui ne va pas, puis tu valides en une fois.')}</div><button type="button" class="btn mint" data-vt="bulk" style="width:100%;margin-top:6px">${t('Revoir et tout associer')}</button>`
    : `<div class="hint">${t('Aucune association sûre pour l\'instant : il faut la même marque et la même taille dans Max que sur Vinted.')}</div>`}</div>`;
  return top + `<p class="sub">${t('Relie chaque annonce Vinted à sa pièce dans Max. Max propose, tu confirmes : rien n\'est lié automatiquement.')}</p>` + L.slice(0, 60).map(a => {
    const sug = V.suggestPieces(a, app.P, linked, 4), opts = sug.map(s => { const p = app.P.find(x => x.id === s.id); return `<option value="${esc(s.id)}">${esc([p.code, p.marque, p.sub || p.cat, p.taille].filter(Boolean).join(' · '))} (${s.why.map(w => t(w)).join(', ')})</option>`; }).join('');
    return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(a.title)}</b><span>${money(a.sold_price != null ? a.sold_price : a.price)}</span></div>
    <div class="hint">${esc([a.brand, a.size].filter(Boolean).join(' · '))}${a.sale_status ? pill(t(V.SALE_STEP[a.sale_status]), a.sale_status === 'completed' ? '#1D9E75' : '#E07B12') : ''}${a.missing ? pill(t('absente du dressing'), '#9AA0A6') : ''}</div>
    ${opts ? `<div class="fld"><select data-pick="${esc(a.vinted_id)}">${opts}</select></div>` : `<div class="hint">${t('Aucune pièce disponible de la même marque. Saisis son code :')}</div><div class="fld"><input type="text" data-code="${esc(a.vinted_id)}" placeholder="${t('Code ou identifiant de la pièce')}" autocomplete="off"></div>`}
    <div class="acts two" style="margin:6px 0 0"><button type="button" class="btn sm mint" data-vt="link" data-v="${esc(a.vinted_id)}">${t('Associer')}</button><button type="button" class="btn sm sec" data-vt="ign" data-v="${esc(a.vinted_id)}">${t('Ignorer')}</button></div></div>`;
  }).join('');
}
/* ---- Association en masse : relecture puis validation en une fois ---- */
let bulk = null;
const pieceLabel = p => [p.code, p.marque, p.sub || p.cat, p.taille].filter(Boolean).join(' · ');
function bulkHTML() {
  const n = bulk.list.filter(x => bulk.on.has(x.vintedId)).length;
  const rows = bulk.list.map(x => { const a = cache.ann.find(q => q.vinted_id === x.vintedId), p = app.P.find(q => q.id === x.pieceId); if (!a || !p) return '';
    return `<label class="chk cfr" style="margin:0 0 8px"><input type="checkbox" data-bk="${esc(x.vintedId)}"${bulk.on.has(x.vintedId) ? ' checked' : ''}><span><b>${esc(a.title)}</b><small>→ ${esc(pieceLabel(p))} (${x.why.map(w => t(w)).join(', ')})${x.sells ? ' · ' + t('vente terminée : la pièce passera en « Vendu »') : ''}</small></span></label>`; }).join('');
  return `<button type="button" class="chip sm" data-vt="tab" data-v="associer" style="margin-bottom:10px">‹ ${t('À associer')}</button>
  <p class="sub">${t('Vérifie chaque ligne. Les ventes déjà terminées sont décochées : coche-les seulement si la pièce est bien vendue.')}</p>
  <div class="acts two" style="margin:0 0 10px"><button type="button" class="btn sm sec" data-vt="bkall">${t('Tout cocher')}</button><button type="button" class="btn sm sec" data-vt="bknone">${t('Tout décocher')}</button></div>
  <div class="card">${rows}</div>
  <button type="button" class="btn mint" data-vt="bkgo" style="width:100%"${n && !busy ? '' : ' disabled'}>${busy ? t('Association en cours…') : t('Associer les {n} cochée(s)', { n })}</button>`;
}
/** Lie une annonce à une pièce (confirmé par l'utilisateur). Vente terminée : la pièce passe en « Vendu », jamais si elle l'est déjà. */
async function doLink(ann, piece) {
  let patch = null, warn = null;
  if (ann.sale_status === 'completed') { const r = V.sellPiece(piece, V.salePatch(ann)); warn = r.warn; if (r.piece) { patch = V.salePatch(ann); app.save(r.piece); } }
  const up = await app.sb.from('vinted_annonces').update({ piece_id: piece.id, app_ack: true, piece_patch: patch }).eq('vinted_id', ann.vinted_id);
  if (up.error) return { error: up.error.message };
  ann.piece_id = piece.id; ann.piece_patch = patch; return { warn, sold: !!patch };
}
async function bulkGo() {
  busy = true; render(); let ok = 0, ko = 0, sold = 0;
  for (const x of bulk.list.filter(q => bulk.on.has(q.vintedId))) {
    const a = cache.ann.find(q => q.vinted_id === x.vintedId), p = app.P.find(q => q.id === x.pieceId);
    if (!a || !p || a.piece_id || linkedIds().has(p.id)) { ko++; continue; }
    const r = await doLink(a, p); if (r.error) ko++; else { ok++; if (r.sold) sold++; }
  }
  busy = false; bulk = null; tab = 'associer';
  app.toast(t('{a} annonce(s) associée(s)', { a: ok }) + (sold ? ' · ' + t('{n} pièce(s) passée(s) en « Vendu »', { n: sold }) : '') + (ko ? ' · ' + t('{n} non associée(s)', { n: ko }) : ''));
  render();
}
/* ---- Importer le dressing dans le stock : relecture puis création des fiches ---- */
let imp = null;
const REASON = { masquee: 'masquée sur Vinted', ressemble: 'une pièce ressemblante existe déjà : risque de doublon', deja_notee: 'vente peut-être déjà notée dans Max', en_stock: 'la pièce semble encore dans ton stock : associe-la plutôt', sans_date: 'date de vente inconnue' };
function impHTML() {
  const n = imp.on.size;
  const rows = imp.list.map(x => { const a = cache.ann.find(q => q.vinted_id === x.vintedId); if (!a) return ''; const sim = x.similarId && app.P.find(q => q.id === x.similarId);
    const info = imp.mode === 'ventes' ? [a.brand, money(a.sold_price != null ? a.sold_price : a.price), (a.completed_at || a.sold_at) ? dt(a.completed_at || a.sold_at) : ''] : [a.brand, a.size, a.price != null ? money(a.price) : ''];
    return `<label class="chk cfr" style="margin:0 0 8px"><input type="checkbox" data-ik="${esc(x.vintedId)}"${imp.on.has(x.vintedId) ? ' checked' : ''}><span><b>${esc(a.title)}</b><small>${esc(info.filter(Boolean).join(' · '))}${x.reason ? ' · ' + t(REASON[x.reason]) + (sim ? ' (' + esc(pieceLabel(sim)) + ')' : '') : ''}</small></span></label>`; }).join('');
  return `<button type="button" class="chip sm" data-vt="tab" data-v="associer" style="margin-bottom:10px">‹ ${t('À associer')}</button>
  <p class="sub">${imp.mode === 'ventes' ? t('Chaque vente cochée devient une fiche vendue dans Max (prix et date de vente, canal Vinted, acheteur), reliée à l\'annonce. Le prix d\'achat reste à compléter pour connaître ton bénéfice.') : t('Chaque annonce cochée devient une fiche de ton stock, reliée à l\'annonce. Le prix Vinted devient le prix visé ; le prix d\'achat reste à compléter.')}</p>
  <div class="acts two" style="margin:0 0 10px"><button type="button" class="btn sm sec" data-vt="ikall">${t('Tout cocher')}</button><button type="button" class="btn sm sec" data-vt="iknone">${t('Tout décocher')}</button></div>
  <label class="chk cfr" style="margin:0 0 10px"><input type="checkbox" id="vt_iph"${imp.photos ? ' checked' : ''}><span><b>${t('Récupérer aussi les photos')}</b><small>${t('Plus long. Si une photo ne peut pas être récupérée, la fiche est créée sans.')}</small></span></label>
  <div class="card">${rows}</div>
  <button type="button" class="btn mint" data-vt="ikgo" style="width:100%"${n && !busy ? '' : ' disabled'}>${busy ? t('Import en cours… {a}/{b}', { a: imp.done || 0, b: n }) : t('Importer les {n} cochée(s)', { n })}</button>`;
}
/* Les images de Vinted ne se téléchargent pas depuis le navigateur (pas d'autorisation CORS) : la fonction serveur « vinted-photo » les copie
   dans le stockage photos du compte, par paquets de 20 ; l'appli les affiche ensuite comme toutes les photos synchronisées. */
async function importPhotos(vids) {
  const got = {};
  for (let i = 0; i < vids.length; i += 20) {
    try { const r = await app.sb.functions.invoke('vinted-photo', { body: { ids: vids.slice(i, i + 20) } }); if (r.data && r.data.photos) Object.assign(got, r.data.photos); } catch (e) { /* paquet ignoré */ }
  }
  return got;
}
async function impGo() {
  busy = true; imp.done = 0; render(); let made = 0, ko = 0, noPh = 0; const created = [];
  for (const vid of [...imp.on]) {
    const a = cache.ann.find(q => q.vinted_id === vid); if (!a || a.piece_id) { ko++; continue; }
    let p = app.P.find(q => q.id === 'vt-' + vid);                                   /* déjà importée (essai précédent) : on la relie seulement */
    if (!p) { const make = imp.mode === 'ventes' ? V.salePieceFromAnnonce : V.pieceFromAnnonce; p = app.save(make(a, { now: Date.now(), code: genCode({}) })) || p; made++; if (a.photo) created.push(vid); }
    const r = await doLink(a, p); if (r.error) ko++;
    imp.done++; const b = document.querySelector('#shc [data-vt="ikgo"]'); if (b) b.textContent = t('Import en cours… {a}/{b}', { a: imp.done, b: imp.on.size });
  }
  if (imp.photos && created.length) {
    const b = document.querySelector('#shc [data-vt="ikgo"]'); if (b) b.textContent = t('Récupération des photos…');
    const got = await importPhotos(created);
    created.forEach(vid => { const p = app.P.find(q => q.id === 'vt-' + vid); if (got[vid] && p) app.save(Object.assign({}, p, { photo: got[vid] })); else noPh++; });
  }
  busy = false; imp = null; tab = 'associer';
  app.toast(t('{n} fiche(s) créée(s) dans ton stock', { n: made }) + (noPh ? ' · ' + t('{n} sans photo', { n: noPh }) : '') + (ko ? ' · ' + t('{n} non importée(s)', { n: ko }) : ''));
  render();
}
/* ---- Activité ---- */
function activiteHTML() {
  const sales = cache.ann.filter(a => a.sale_status && a.sale_status !== 'completed');
  const s = sales.length ? `<div class="card"><h3>${t('Ventes en cours')}</h3>${sales.map(a => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:14px;margin:4px 0"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.title)}</span><b>${t(V.SALE_STEP[a.sale_status])}</b></div>${a.ship_before && a.sale_status !== 'shipped' && a.sale_status !== 'awaiting_buyer_pickup' ? `<div class="hint">${t('À expédier avant le {d}', { d: new Date(a.ship_before).toLocaleString(app.LOC) })}</div>` : ''}`).join('')}</div>` : '';
  const title = id => { const a = cache.ann.find(x => x.vinted_id === id); return a ? a.title : ''; };
  const ev = cache.ev.map(e => { const p = e.payload || {}, det = e.type === 'offer_received' ? money(p.offer) : e.type === 'avertissement' ? t(p.motif === 'deja_vendue' ? 'pièce déjà vendue : rien n\'a été écrasé' : 'pièce introuvable') : (p.title || title(e.vinted_id) || '');
    return `<div style="padding:6px 0;border-top:1px solid var(--soft);font-size:14px"><b>${t(V.EVENT_LABEL[e.type] || e.type)}</b>${e.auth_ok === false ? pill(t('non authentifié, sans effet'), '#E24B4A') : ''} <span class="hint">${new Date(e.created_at).toLocaleString(app.LOC)}</span><div class="hint" style="margin:0">${esc(det)}</div></div>`; }).join('');
  return s + `<div class="card"><h3>${t('Derniers événements')}</h3>${ev || `<div class="hint">${t('Aucun e-mail Vinted reçu pour l\'instant.')}</div>`}</div>`;
}
/* ---- Achats ---- */
function achatsHTML() {
  if (!cache.ach.length) return `<div class="empty">${t('Aucun colis à retirer.')}</div>`;
  return cache.ach.map(h => { const late = h.pickup_before && Date.parse(h.pickup_before) < Date.now() + 2 * 864e5;
    return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(h.title || t('Colis'))}</b><span>${money(h.price)}</span></div><div class="hint">${esc(h.pickup_point || '')}</div>
    <div class="hint" style="color:${late ? 'var(--red)' : 'inherit'}">${t('À retirer avant le {d}', { d: dt(h.pickup_before) })}${h.tracking_number ? ' · ' + esc(h.tracking_number) : ''}</div><button type="button" class="btn sm sec" data-vt="retire" data-v="${h.id}">${t('Retiré')}</button></div>`; }).join('');
}

/* ---- dates de publication : les fiches importées avant que l'extension lise la vraie date sont corrigées ---- */
export function fixDates() {
  const L = V.dateFixes(cache.ann, app.P), S = V.soldDateFixes(cache.ann, app.P);
  L.forEach(f => { const p = app.P.find(x => x.id === f.id); if (p) app.save(Object.assign({}, p, { pub: f.pub, entree: f.entree })); });
  S.forEach(f => { const p = app.P.find(x => x.id === f.id); if (p) app.save(Object.assign({}, p, { dv: f.dv })); });
  if (L.length) app.toast(t('{n} date(s) de publication corrigée(s) d\'après Vinted', { n: L.length }));
  if (S.length) app.toast(t('{n} date(s) de vente ajoutée(s) d\'après Vinted', { n: S.length }));
  return L.length + S.length;
}

/* ---- garde : la vente écrite par le serveur n'est jamais perdue ---- */
/* Si une modification faite sur un appareil part après que le serveur a passé une pièce en « Vendu », elle peut l'écraser. Tant que l'appli n'a pas
   accusé réception (app_ack), elle réapplique la vente en local ; la synchronisation habituelle la renvoie ensuite au serveur. */
export async function guard() {
  if (!ready()) return 0; const r = await app.sb.from('vinted_annonces').select('vinted_id, piece_id, piece_patch, app_ack').eq('app_ack', false).limit(200); if (r.error || !r.data) return 0;
  let n = 0;
  for (const row of r.data) {
    const local = app.P.find(p => p.id === row.piece_id), d = V.guardDecision(row, local);
    if (d === 'apply') { app.save(Object.assign({}, local, row.piece_patch)); n++; }
    if (d === 'apply' || d === 'ack') await app.sb.from('vinted_annonces').update({ app_ack: true }).eq('vinted_id', row.vinted_id);
  }
  return n;
}
let gT = 0; const tick = () => { if (ready() && !document.hidden) guard().catch(() => {}); };
if (typeof window !== 'undefined') { gT = setInterval(tick, 120000); setTimeout(tick, 8000); window.addEventListener('online', tick); }
export const stopGuard = () => clearInterval(gT);

/* ---- compteurs sur la fiche d'une pièce liée ---- */
const openSheet0 = app.openSheet;
app.openSheet = function (id, m) {
  openSheet0(id, m); if ((m || 'view') !== 'view') return; const a = cache.ann.find(x => x.piece_id === id), shc = $('shc'); if (!a || !shc || $('sheet').hidden) return;
  const el = shc.querySelector('.acts'); const html = `<div class="card" id="vt_fx"><h3>Vinted</h3><div style="display:flex;gap:14px;font-size:14px"><span>${t('{n} offre(s)', { n: a.offers_count || 0 })}</span><span>${t('{n} favori(s)', { n: a.favourites || 0 })}</span><span>${t('{n} message(s)', { n: a.messages_count || 0 })}</span></div>${a.sale_status ? `<div class="hint">${t(V.SALE_STEP[a.sale_status])}</div>` : ''}</div>`;
  if (el) el.insertAdjacentHTML('beforebegin', html); else shc.insertAdjacentHTML('beforeend', html);
};

async function onClick(e) {
  const b = e.target.closest('[data-vt]'); if (!b) return; const a = b.dataset.vt, v = b.dataset.v, sb = app.sb;
  if (a === 'tab') { if (busy) return; tab = v; bulk = null; imp = null; return render(); }
  if (a === 'imp' || a === 'impv') { const list = a === 'impv' ? V.salesImportCandidates(cache.ann, app.P, linkedIds()) : V.importCandidates(toAssociate(), app.P, linkedIds()); imp = { mode: a === 'impv' ? 'ventes' : 'stock', list, on: new Set(list.filter(x => x.checked).map(x => x.vintedId)), photos: true, done: 0 }; tab = 'import'; return render(); }
  if (a === 'ikall' && imp) { imp.list.forEach(x => imp.on.add(x.vintedId)); return render(); }
  if (a === 'iknone' && imp) { imp.on.clear(); return render(); }
  if (a === 'ikgo' && imp && !busy) return impGo();
  if (a === 'bulk') { const list = V.bulkProposals(toAssociate(), app.P, linkedIds()); bulk = { list, on: new Set(list.filter(x => !x.sells).map(x => x.vintedId)) }; tab = 'masse'; return render(); }
  if (a === 'bkall' && bulk) { bulk.list.forEach(x => bulk.on.add(x.vintedId)); return render(); }
  if (a === 'bknone' && bulk) { bulk.on.clear(); return render(); }
  if (a === 'bkgo' && bulk && !busy) return bulkGo();
  if (a === 'copy') { const x = $(v); try { await navigator.clipboard.writeText(x.value); app.toast(t('Copié')); } catch (er) { x.select(); app.toast(t('Sélectionné : copie-le')); } return; }
  if (a === 'hide') { jeton = ''; return render(); }
  if (a === 'pair') {
    busy = true; render(); const r = await sb.rpc('vinted_generer_jeton'); const row = !r.error && (Array.isArray(r.data) ? r.data[0] : r.data);
    if (!row || !row.jeton) { busy = false; err = t('Génération impossible : {e}', { e: r.error ? r.error.message : '' }); return render(); }
    const ok = await pairExtension(row.jeton, syncUrl()); busy = false; await load().catch(() => {});
    if (ok) { jeton = ''; err = ''; app.toast(t('Extension connectée : ouvre ton profil Vinted et clique sur « Synchroniser ».')); }
    else { jeton = row.jeton; err = t('L\'extension n\'a pas répondu : copie ce jeton et colle-le dans l\'extension.'); }
    return render();
  }
  if (a === 'gen') { busy = true; render(); const r = await sb.rpc('vinted_generer_jeton'); busy = false; if (r.error) { err = t('Génération impossible : {e}', { e: r.error.message }); return render(); } const row = Array.isArray(r.data) ? r.data[0] : r.data; jeton = row.jeton; await load().catch(() => {}); err = ''; return render(); }
  if (a === 'ret') { const m = parseInt($('vt_ret').value, 10); if (!(m >= 1 && m <= 120)) { app.toast(t('Entre 1 et 120 mois')); return; } const r = await sb.rpc('vinted_regler_conservation', { mois: m }); if (r.error) { err = r.error.message; return render(); } app.toast(t('Durée enregistrée')); await load().catch(() => {}); return render(); }
  if (a === 'ign') { const r = await sb.from('vinted_annonces').update({ ignoree: true }).eq('vinted_id', v); if (!r.error) cache.ann.forEach(x => { if (x.vinted_id === v) x.ignoree = true; }); return render(); }
  if (a === 'retire') { const r = await sb.from('vinted_achats').update({ retire: true }).eq('id', +v); if (!r.error) cache.ach = cache.ach.filter(x => String(x.id) !== String(v)); return render(); }
  if (a === 'link') return link(v);
}
/** Association confirmée par l'utilisateur. Si la vente est déjà terminée, la fiche passe en « Vendu » (jamais si elle l'est déjà). */
async function link(vid) {
  const ann = cache.ann.find(x => x.vinted_id === vid); if (!ann) return;
  const sel = [...document.querySelectorAll('#shc [data-pick]')].find(x => x.dataset.pick === vid), inp = [...document.querySelectorAll('#shc [data-code]')].find(x => x.dataset.code === vid);
  let pid = sel ? sel.value : ''; if (!pid && inp) { const q = inp.value.trim(); const p = app.P.find(x => x.id === q || (x.code && x.code === q)); pid = p ? p.id : ''; }
  const piece = app.P.find(x => x.id === pid); if (!piece) { app.toast(t('Pièce introuvable')); return; }
  if (linkedIds().has(pid)) { app.toast(t('Cette pièce est déjà liée à une autre annonce')); return; }
  const r = await doLink(ann, piece);
  if (r.error) { err = t('Association impossible : {e}', { e: r.error }); return render(); }
  app.toast(r.warn === 'deja_vendue' ? t('Associée. La pièce était déjà vendue : rien n\'a été écrasé.') : r.sold ? t('Associée : pièce passée en « Vendu »') : t('Associée')); render();
}
app.openVinted = openVinted;

/* ---------- traductions ---------- */
if (typeof window !== 'undefined' && window.K) {
  const K = window.K;
  [["Vinted", "Vinted", "Vinted", "Vinted", "Vinted"], ["Ton dressing, tes ventes et tes achats Vinted, lus par l'extension et tes e-mails", "Your Vinted wardrobe, sales and purchases, read by the extension and your e-mails", "Il tuo guardaroba, le vendite e gli acquisti Vinted, letti dall'estensione e dalle e-mail", "Tu armario, ventas y compras de Vinted, leídos por la extensión y tus correos", "Dein Vinted-Kleiderschrank, Verkäufe und Käufe, gelesen von der Erweiterung und deinen E-Mails"],
    ["Connecte-toi à ton compte Max (Réglages) pour utiliser la synchro Vinted : elle passe par le serveur.", "Sign in to your Max account (Settings) to use the Vinted sync: it goes through the server.", "Accedi al tuo account Max (Impostazioni) per usare la sincronizzazione Vinted: passa dal server.", "Inicia sesión en tu cuenta Max (Ajustes) para usar la sincronización Vinted: pasa por el servidor.", "Melde dich in deinem Max-Konto an (Einstellungen), um die Vinted-Synchronisierung zu nutzen: Sie läuft über den Server."],
    ["Lecture impossible : {e}", "Cannot read: {e}", "Lettura impossibile: {e}", "Lectura imposible: {e}", "Lesen nicht möglich: {e}"], ["Réglages", "Settings", "Impostazioni", "Ajustes", "Einstellungen"], ["À associer", "To link", "Da collegare", "Por asociar", "Zuzuordnen"], ["Activité", "Activity", "Attività", "Actividad", "Aktivität"], ["Achats", "Purchases", "Acquisti", "Compras", "Käufe"], ["Chargement…", "Loading…", "Caricamento…", "Cargando…", "Wird geladen…"],
    ["Jeton de l'extension", "Extension token", "Token dell'estensione", "Token de la extensión", "Erweiterungs-Token"], ["Le jeton relie l'extension à ton compte. Il n'est affiché qu'une fois : en générer un nouveau désactive l'ancien.", "The token links the extension to your account. It is shown only once: generating a new one disables the old one.", "Il token collega l'estensione al tuo account. Viene mostrato una sola volta: generarne uno nuovo disattiva il precedente.", "El token vincula la extensión a tu cuenta. Solo se muestra una vez: generar uno nuevo desactiva el anterior.", "Der Token verbindet die Erweiterung mit deinem Konto. Er wird nur einmal angezeigt: Ein neuer deaktiviert den alten."],
    ["Connexion de l'extension", "Extension connection", "Connessione dell'estensione", "Conexión de la extensión", "Verbindung der Erweiterung"],
    ["Extension détectée sur cet ordinateur. Un clic suffit : Max lui donne ton jeton et l'adresse de ton serveur.", "Extension detected on this computer. One click is enough: Max gives it your token and your server address.", "Estensione rilevata su questo computer. Basta un clic: Max le fornisce il tuo token e l'indirizzo del tuo server.", "Extensión detectada en este ordenador. Basta un clic: Max le da tu token y la dirección de tu servidor.", "Erweiterung auf diesem Computer erkannt. Ein Klick genügt: Max übergibt ihr deinen Token und deine Serveradresse."],
    ["Connecter l'extension", "Connect the extension", "Collega l'estensione", "Conectar la extensión", "Erweiterung verbinden"],
    ["Connexion manuelle (jeton à coller)", "Manual connection (token to paste)", "Connessione manuale (token da incollare)", "Conexión manual (token que pegar)", "Manuelle Verbindung (Token einfügen)"],
    ["Le jeton n'est affiché qu'une fois : en générer un nouveau désactive l'ancien.", "The token is shown only once: generating a new one disables the old one.", "Il token viene mostrato una sola volta: generarne uno nuovo disattiva il precedente.", "El token solo se muestra una vez: generar uno nuevo desactiva el anterior.", "Der Token wird nur einmal angezeigt: Ein neuer deaktiviert den alten."],
    ["Installe l'extension sur Chrome puis recharge cette page : la connexion se fera en un clic. Sinon, génère un jeton et colle-le dans l'extension.", "Install the extension in Chrome, then reload this page: connecting takes one click. Otherwise, generate a token and paste it into the extension.", "Installa l'estensione su Chrome e ricarica questa pagina: il collegamento richiederà un clic. Altrimenti genera un token e incollalo nell'estensione.", "Instala la extensión en Chrome y recarga esta página: la conexión será con un clic. Si no, genera un token y pégalo en la extensión.", "Installiere die Erweiterung in Chrome und lade diese Seite neu: Die Verbindung erfolgt mit einem Klick. Sonst erzeuge einen Token und füge ihn in die Erweiterung ein."],
    ["Extension connectée : ouvre ton profil Vinted et clique sur « Synchroniser ».", "Extension connected: open your Vinted profile and click “Sync”.", "Estensione collegata: apri il tuo profilo Vinted e clicca su «Sincronizza».", "Extensión conectada: abre tu perfil de Vinted y haz clic en «Sincronizar».", "Erweiterung verbunden: Öffne dein Vinted-Profil und klicke auf „Synchronisieren“."],
    ["L'extension n'a pas répondu : copie ce jeton et colle-le dans l'extension.", "The extension did not respond: copy this token and paste it into the extension.", "L'estensione non ha risposto: copia questo token e incollalo nell'estensione.", "La extensión no respondió: copia este token y pégalo en la extensión.", "Die Erweiterung hat nicht geantwortet: Kopiere diesen Token und füge ihn in die Erweiterung ein."],
    ["Copier", "Copy", "Copia", "Copiar", "Kopieren"], ["J'ai copié le jeton", "I copied the token", "Ho copiato il token", "He copiado el token", "Ich habe den Token kopiert"], ["Générer un nouveau jeton", "Generate a new token", "Genera un nuovo token", "Generar un nuevo token", "Neuen Token erzeugen"], ["Générer mon jeton", "Generate my token", "Genera il mio token", "Generar mi token", "Meinen Token erzeugen"],
    ["Dernière synchro du dressing : {d}", "Last wardrobe sync: {d}", "Ultima sincronizzazione del guardaroba: {d}", "Última sincronización del armario: {d}", "Letzte Kleiderschrank-Synchronisierung: {d}"], ["Aucune synchro du dressing pour l'instant.", "No wardrobe sync yet.", "Nessuna sincronizzazione del guardaroba per ora.", "Ninguna sincronización del armario por ahora.", "Noch keine Kleiderschrank-Synchronisierung."],
    ["Installer l'extension", "Install the extension", "Installa l'estensione", "Instalar la extensión", "Erweiterung installieren"], ["Sur ordinateur, avec Chrome : installe l'extension, colle ton jeton, ouvre ton dressing Vinted et clique sur « Synchroniser mon dressing ». Elle lit ton dressing uniquement quand tu cliques et ne publie rien.", "On a computer, with Chrome: install the extension, paste your token, open your Vinted wardrobe and click “Sync my wardrobe”. It reads your wardrobe only when you click and publishes nothing.", "Su computer, con Chrome: installa l'estensione, incolla il token, apri il guardaroba Vinted e clicca su «Sincronizza il mio guardaroba». Legge il guardaroba solo quando clicchi e non pubblica nulla.", "En ordenador, con Chrome: instala la extensión, pega tu token, abre tu armario de Vinted y pulsa «Sincronizar mi armario». Solo lee tu armario cuando pulsas y no publica nada.", "Am Computer mit Chrome: Erweiterung installieren, Token einfügen, Vinted-Kleiderschrank öffnen und auf „Kleiderschrank synchronisieren“ klicken. Sie liest nur beim Klick und veröffentlicht nichts."],
    ["Lien d'installation pas encore disponible.", "Install link not available yet.", "Link di installazione non ancora disponibile.", "Enlace de instalación aún no disponible.", "Installationslink noch nicht verfügbar."], ["Vinted ne publie pas cette interface : elle peut changer ou être interdite par ses conditions. Utilise-la avec modération.", "Vinted does not publish this interface: it may change or be forbidden by its terms. Use it sparingly.", "Vinted non pubblica questa interfaccia: può cambiare o essere vietata dalle sue condizioni. Usala con moderazione.", "Vinted no publica esta interfaz: puede cambiar o estar prohibida por sus condiciones. Úsala con moderación.", "Vinted veröffentlicht diese Schnittstelle nicht: Sie kann sich ändern oder durch die Bedingungen verboten sein. Sparsam nutzen."],
    ["Adresse de réception des e-mails", "E-mail receiving address", "Indirizzo di ricezione delle e-mail", "Dirección de recepción de correos", "Empfangsadresse für E-Mails"], ["Tes e-mails Vinted (ventes, bordereaux, offres, achats) transférés à cette adresse mettent Max à jour tout seul.", "Your Vinted e-mails (sales, labels, offers, purchases) forwarded to this address update Max automatically.", "Le e-mail Vinted (vendite, etichette, offerte, acquisti) inoltrate a questo indirizzo aggiornano Max da sole.", "Tus correos de Vinted (ventas, etiquetas, ofertas, compras) reenviados a esta dirección actualizan Max solos.", "Deine an diese Adresse weitergeleiteten Vinted-E-Mails (Verkäufe, Etiketten, Angebote, Käufe) aktualisieren Max automatisch."],
    ["Génère d'abord ton jeton : l'adresse est créée en même temps.", "Generate your token first: the address is created at the same time.", "Genera prima il token: l'indirizzo viene creato insieme.", "Genera primero tu token: la dirección se crea a la vez.", "Erzeuge zuerst deinen Token: Die Adresse wird gleichzeitig angelegt."], ["Copier l'adresse", "Copy the address", "Copia l'indirizzo", "Copiar la dirección", "Adresse kopieren"], ["Réception des e-mails pas encore configurée sur le serveur.", "E-mail receiving not yet set up on the server.", "Ricezione e-mail non ancora configurata sul server.", "Recepción de correos aún no configurada en el servidor.", "E-Mail-Empfang auf dem Server noch nicht eingerichtet."],
    ["Importer ton dressing dans ton stock", "Import your wardrobe into your stock", "Importa il guardaroba nel tuo stock", "Importar tu armario a tu stock", "Kleiderschrank in den Bestand importieren"],
    ["Crée une fiche Max pour chaque annonce Vinted qui n'en a pas encore ({n}), déjà reliée à l'annonce : marque, taille, prix, photo et titre. Tu relis la liste avant de valider.", "Creates a Max listing for each Vinted listing that has none yet ({n}), already linked: brand, size, price, photo and title. You review the list before confirming.", "Crea una scheda Max per ogni annuncio Vinted che non ne ha ancora ({n}), già collegata: marca, taglia, prezzo, foto e titolo. Rileggi l'elenco prima di confermare.", "Crea una ficha Max por cada anuncio de Vinted que aún no tiene ({n}), ya vinculada: marca, talla, precio, foto y título. Revisas la lista antes de validar.", "Legt für jede Vinted-Anzeige ohne Teil ({n}) einen Max-Artikel an, bereits verknüpft: Marke, Größe, Preis, Foto und Titel. Du prüfst die Liste vor dem Bestätigen."],
    ["Importer dans mon stock", "Import into my stock", "Importa nel mio stock", "Importar a mi stock", "In meinen Bestand importieren"], ["masquée sur Vinted", "hidden on Vinted", "nascosto su Vinted", "oculto en Vinted", "auf Vinted verborgen"], ["une pièce ressemblante existe déjà : risque de doublon", "a similar piece already exists: risk of duplicate", "esiste già un pezzo simile: rischio di doppione", "ya existe una pieza parecida: riesgo de duplicado", "ein ähnliches Teil existiert bereits: Duplikatgefahr"],
    ["Chaque annonce cochée devient une fiche de ton stock, reliée à l'annonce. Le prix Vinted devient le prix visé ; le prix d'achat reste à compléter.", "Each ticked listing becomes a piece in your stock, linked to it. The Vinted price becomes the target price; the purchase price is left to fill in.", "Ogni annuncio spuntato diventa una scheda del tuo stock, collegata. Il prezzo Vinted diventa il prezzo obiettivo; il prezzo d'acquisto resta da completare.", "Cada anuncio marcado se convierte en una ficha de tu stock, vinculada. El precio de Vinted pasa a ser el precio objetivo; el precio de compra queda por completar.", "Jede angehakte Anzeige wird ein verknüpfter Artikel im Bestand. Der Vinted-Preis wird Zielpreis; der Einkaufspreis bleibt auszufüllen."],
    ["Récupérer aussi les photos", "Also fetch the photos", "Recupera anche le foto", "Recuperar también las fotos", "Auch die Fotos holen"], ["Plus long. Si une photo ne peut pas être récupérée, la fiche est créée sans.", "Slower. If a photo cannot be fetched, the piece is created without it.", "Più lungo. Se una foto non può essere recuperata, la scheda viene creata senza.", "Más lento. Si una foto no se puede recuperar, la ficha se crea sin ella.", "Langsamer. Kann ein Foto nicht geholt werden, wird der Artikel ohne angelegt."],
    ["Importer tes ventes passées", "Import your past sales", "Importa le vendite passate", "Importar tus ventas pasadas", "Frühere Verkäufe importieren"],
    ["{n} vente(s) Vinted sans fiche dans Max. Chacune devient une fiche vendue (prix, date, acheteur), sauf celles que tu as peut-être déjà notées.", "{n} Vinted sale(s) with no piece in Max. Each becomes a sold piece (price, date, buyer), except those you may have recorded already.", "{n} vendita/e Vinted senza scheda in Max. Ognuna diventa una scheda venduta (prezzo, data, acquirente), tranne quelle forse già registrate.", "{n} venta(s) de Vinted sin ficha en Max. Cada una se convierte en una ficha vendida (precio, fecha, comprador), salvo las que quizá ya anotaste.", "{n} Vinted-Verkauf/Verkäufe ohne Artikel in Max. Jeder wird ein verkaufter Artikel (Preis, Datum, Käufer), außer bereits erfasste."],
    ["Importer mes ventes passées", "Import my past sales", "Importa le mie vendite passate", "Importar mis ventas pasadas", "Meine früheren Verkäufe importieren"], ["vente peut-être déjà notée dans Max", "sale maybe already recorded in Max", "vendita forse già registrata in Max", "venta quizá ya anotada en Max", "Verkauf vielleicht schon in Max erfasst"],
    ["la pièce semble encore dans ton stock : associe-la plutôt", "the piece seems to still be in your stock: link it instead", "il pezzo sembra ancora nel tuo stock: collegalo piuttosto", "la pieza parece seguir en tu stock: mejor asóciala", "das Teil scheint noch im Bestand zu sein: lieber verknüpfen"], ["date de vente inconnue", "unknown sale date", "data di vendita sconosciuta", "fecha de venta desconocida", "Verkaufsdatum unbekannt"],
    ["Chaque vente cochée devient une fiche vendue dans Max (prix et date de vente, canal Vinted, acheteur), reliée à l'annonce. Le prix d'achat reste à compléter pour connaître ton bénéfice.", "Each ticked sale becomes a sold piece in Max (sale price and date, Vinted channel, buyer), linked to the listing. Fill in the purchase price to know your profit.", "Ogni vendita spuntata diventa una scheda venduta in Max (prezzo e data, canale Vinted, acquirente), collegata all'annuncio. Completa il prezzo d'acquisto per conoscere l'utile.", "Cada venta marcada se convierte en una ficha vendida en Max (precio y fecha, canal Vinted, comprador), vinculada al anuncio. Completa el precio de compra para conocer tu beneficio.", "Jeder angehakte Verkauf wird ein verkaufter, verknüpfter Artikel in Max (Preis, Datum, Kanal Vinted, Käufer). Trage den Einkaufspreis ein, um deinen Gewinn zu kennen."],
    ["{n} date(s) de vente ajoutée(s) d'après Vinted", "{n} sale date(s) added from Vinted", "{n} data/e di vendita aggiunta/e da Vinted", "{n} fecha(s) de venta añadida(s) según Vinted", "{n} Verkaufsdatum/-daten nach Vinted ergänzt"],
    ["{n} date(s) de publication corrigée(s) d'après Vinted","{n} publication date(s) corrected from Vinted", "{n} data/e di pubblicazione corretta/e da Vinted", "{n} fecha(s) de publicación corregida(s) según Vinted", "{n} Veröffentlichungsdatum/-daten nach Vinted korrigiert"],
    ["Récupération des photos…", "Fetching photos…", "Recupero delle foto…", "Recuperando las fotos…", "Fotos werden geholt…"],
    ["Import en cours… {a}/{b}", "Importing… {a}/{b}", "Importazione… {a}/{b}", "Importando… {a}/{b}", "Import läuft… {a}/{b}"], ["Importer les {n} cochée(s)", "Import the {n} ticked", "Importa i {n} spuntati", "Importar las {n} marcadas", "Die {n} angehakten importieren"],
    ["{n} fiche(s) créée(s) dans ton stock", "{n} piece(s) created in your stock", "{n} scheda/e creata/e nel tuo stock", "{n} ficha(s) creada(s) en tu stock", "{n} Artikel im Bestand angelegt"], ["{n} sans photo", "{n} without photo", "{n} senza foto", "{n} sin foto", "{n} ohne Foto"], ["{n} non importée(s)", "{n} not imported", "{n} non importato/i", "{n} no importada(s)", "{n} nicht importiert"],
    ["{n} association(s) sûre(s) proposée(s)", "{n} safe link(s) proposed", "{n} collegamento/i sicuro/i proposto/i", "{n} asociación(es) segura(s) propuesta(s)", "{n} sichere Zuordnung(en) vorgeschlagen"],
    ["Même marque et même taille, une seule pièce possible. Tu relis la liste, tu décoches ce qui ne va pas, puis tu valides en une fois.", "Same brand and same size, only one possible piece. Review the list, untick what is wrong, then confirm in one go.", "Stessa marca e stessa taglia, un solo pezzo possibile. Rileggi l'elenco, togli la spunta a ciò che non va, poi conferma in una volta.", "Misma marca y misma talla, una sola pieza posible. Revisa la lista, desmarca lo que no cuadre y valida de una vez.", "Gleiche Marke und Größe, nur ein mögliches Teil. Prüfe die Liste, entferne Falsches und bestätige alles auf einmal."],
    ["Revoir et tout associer", "Review and link all", "Rivedi e collega tutto", "Revisar y asociar todo", "Prüfen und alle verknüpfen"], ["Aucune association sûre pour l'instant : il faut la même marque et la même taille dans Max que sur Vinted.", "No safe link yet: Max and Vinted need the same brand and size.", "Nessun collegamento sicuro per ora: servono stessa marca e stessa taglia in Max e su Vinted.", "Ninguna asociación segura por ahora: hace falta la misma marca y talla en Max y en Vinted.", "Noch keine sichere Zuordnung: Max und Vinted brauchen dieselbe Marke und Größe."],
    ["type", "type", "tipo", "tipo", "Art"], ["vente terminée : la pièce passera en « Vendu »", "sale completed: the piece will be marked “Sold”", "vendita conclusa: il pezzo passerà a «Venduto»", "venta terminada: la pieza pasará a «Vendida»", "Verkauf abgeschlossen: Teil wird „Verkauft“"],
    ["Vérifie chaque ligne. Les ventes déjà terminées sont décochées : coche-les seulement si la pièce est bien vendue.", "Check each line. Completed sales are unticked: tick them only if the piece is really sold.", "Controlla ogni riga. Le vendite concluse non sono spuntate: spuntale solo se il pezzo è davvero venduto.", "Revisa cada línea. Las ventas terminadas están desmarcadas: márcalas solo si la pieza está vendida.", "Prüfe jede Zeile. Abgeschlossene Verkäufe sind nicht angehakt: Hake sie nur an, wenn das Teil wirklich verkauft ist."],
    ["Tout cocher", "Tick all", "Spunta tutto", "Marcar todo", "Alle anhaken"], ["Tout décocher", "Untick all", "Togli tutte le spunte", "Desmarcar todo", "Alle abwählen"], ["Association en cours…", "Linking…", "Collegamento in corso…", "Asociando…", "Wird verknüpft…"], ["Associer les {n} cochée(s)", "Link the {n} ticked", "Collega i {n} spuntati", "Asociar las {n} marcadas", "Die {n} angehakten verknüpfen"],
    ["{a} annonce(s) associée(s)", "{a} listing(s) linked", "{a} annuncio/i collegato/i", "{a} anuncio(s) asociado(s)", "{a} Anzeige(n) verknüpft"], ["{n} pièce(s) passée(s) en « Vendu »", "{n} piece(s) marked “Sold”", "{n} pezzo/i passato/i a «Venduto»", "{n} pieza(s) marcada(s) «Vendida»", "{n} Teil(e) als „Verkauft“ markiert"], ["{n} non associée(s)", "{n} not linked", "{n} non collegato/i", "{n} no asociada(s)", "{n} nicht verknüpft"],
    ["Gmail demande de confirmer le transfert", "Gmail asks you to confirm forwarding", "Gmail chiede di confermare l'inoltro", "Gmail pide confirmar el reenvío", "Gmail bittet, die Weiterleitung zu bestätigen"], ["Ouvre ce lien de Google, puis clique sur « Confirmer ». Il s'efface au bout d'un jour.", "Open this Google link, then click “Confirm”. It is erased after one day.", "Apri questo link di Google, poi clicca su «Conferma». Si cancella dopo un giorno.", "Abre este enlace de Google y pulsa «Confirmar». Se borra al cabo de un día.", "Öffne diesen Google-Link und klicke auf „Bestätigen“. Er wird nach einem Tag gelöscht."], ["Confirmer le transfert dans Gmail", "Confirm forwarding in Gmail", "Conferma l'inoltro in Gmail", "Confirmar el reenvío en Gmail", "Weiterleitung in Gmail bestätigen"],
    ["Code de confirmation Gmail : {c}", "Gmail confirmation code: {c}", "Codice di conferma Gmail: {c}", "Código de confirmación de Gmail: {c}", "Gmail-Bestätigungscode: {c}"], ["Saisis-le dans Gmail › Paramètres › Transfert pour confirmer l'adresse. Il s'efface au bout d'un jour.", "Enter it in Gmail › Settings › Forwarding to confirm the address. It is erased after one day.", "Inseriscilo in Gmail › Impostazioni › Inoltro per confermare l'indirizzo. Si cancella dopo un giorno.", "Introdúcelo en Gmail › Configuración › Reenvío para confirmar la dirección. Se borra al cabo de un día.", "Gib ihn in Gmail › Einstellungen › Weiterleitung ein, um die Adresse zu bestätigen. Er wird nach einem Tag gelöscht."],
    ["Créer le transfert dans Gmail", "Set up forwarding in Gmail", "Crea l'inoltro in Gmail", "Crear el reenvío en Gmail", "Weiterleitung in Gmail einrichten"], ["Gmail › Paramètres › Voir tous les paramètres › Transfert et POP/IMAP › Ajouter une adresse de transfert : colle l'adresse ci-dessus.", "Gmail › Settings › See all settings › Forwarding and POP/IMAP › Add a forwarding address: paste the address above.", "Gmail › Impostazioni › Visualizza tutte › Inoltro e POP/IMAP › Aggiungi un indirizzo di inoltro: incolla l'indirizzo sopra.", "Gmail › Configuración › Ver todos los ajustes › Reenvío y POP/IMAP › Añadir una dirección de reenvío: pega la dirección de arriba.", "Gmail › Einstellungen › Alle Einstellungen › Weiterleitung und POP/IMAP › Weiterleitungsadresse hinzufügen: obige Adresse einfügen."],
    ["Gmail envoie un code de confirmation : il s'affiche ici, sur cette page, quelques secondes plus tard.", "Gmail sends a confirmation code: it shows up here, on this page, a few seconds later.", "Gmail invia un codice di conferma: compare qui, in questa pagina, pochi secondi dopo.", "Gmail envía un código de confirmación: aparece aquí, en esta página, unos segundos después.", "Gmail sendet einen Bestätigungscode: Er erscheint hier auf dieser Seite einige Sekunden später."], ["Paramètres › Filtres › Créer un filtre : « De » contient vinted, puis « Transférer à » cette adresse.", "Settings › Filters › Create a filter: “From” contains vinted, then “Forward it to” this address.", "Impostazioni › Filtri › Crea un filtro: «Da» contiene vinted, poi «Inoltra a» questo indirizzo.", "Configuración › Filtros › Crear un filtro: «De» contiene vinted, luego «Reenviar a» esta dirección.", "Einstellungen › Filter › Filter erstellen: „Von“ enthält vinted, dann „Weiterleiten an“ diese Adresse."],
    ["Ne transfère que les e-mails Vinted : les autres sont ignorés et ne sont pas lus.", "Forward only Vinted e-mails: others are ignored and not read.", "Inoltra solo le e-mail Vinted: le altre sono ignorate e non lette.", "Reenvía solo los correos de Vinted: los demás se ignoran y no se leen.", "Leite nur Vinted-E-Mails weiter: Andere werden ignoriert und nicht gelesen."], ["Dernier e-mail reçu : {d}", "Last e-mail received: {d}", "Ultima e-mail ricevuta: {d}", "Último correo recibido: {d}", "Letzte E-Mail erhalten: {d}"],
    ["Coordonnées des acheteurs", "Buyer details", "Dati degli acquirenti", "Datos de los compradores", "Käuferdaten"], ["Pour les vendeurs Pro, les nom, adresse et e-mail des acheteurs servent uniquement aux factures. Ils sont effacés automatiquement après cette durée.", "For Pro sellers, buyers' name, address and e-mail are used only for invoices. They are erased automatically after this period.", "Per i venditori Pro, nome, indirizzo ed e-mail degli acquirenti servono solo per le fatture. Sono cancellati automaticamente dopo questo periodo.", "Para vendedores Pro, el nombre, la dirección y el correo de los compradores solo sirven para las facturas. Se borran automáticamente tras este plazo.", "Für Pro-Verkäufer dienen Name, Adresse und E-Mail der Käufer nur für Rechnungen. Sie werden nach dieser Dauer automatisch gelöscht."],
    ["Enregistrer (mois)", "Save (months)", "Salva (mesi)", "Guardar (meses)", "Speichern (Monate)"], ["3 ans (36 mois) par défaut, durée habituelle de conservation des factures. À vérifier selon ta situation.", "3 years (36 months) by default, the usual invoice retention period. Check for your situation.", "3 anni (36 mesi) per impostazione predefinita, durata abituale di conservazione delle fatture. Da verificare per la tua situazione.", "3 años (36 meses) por defecto, plazo habitual de conservación de facturas. Compruébalo según tu situación.", "Standard 3 Jahre (36 Monate), übliche Aufbewahrungsdauer für Rechnungen. Prüfe deine Situation."],
    ["Rien à associer : toutes tes annonces sont liées ou ignorées.", "Nothing to link: all your listings are linked or ignored.", "Niente da collegare: tutti gli annunci sono collegati o ignorati.", "Nada que asociar: todos tus anuncios están vinculados o ignorados.", "Nichts zuzuordnen: Alle Anzeigen sind verknüpft oder ignoriert."], ["Relie chaque annonce Vinted à sa pièce dans Max. Max propose, tu confirmes : rien n'est lié automatiquement.", "Link each Vinted listing to its piece in Max. Max suggests, you confirm: nothing is linked automatically.", "Collega ogni annuncio Vinted al suo pezzo in Max. Max propone, tu confermi: nulla viene collegato automaticamente.", "Vincula cada anuncio de Vinted a su pieza en Max. Max sugiere, tú confirmas: nada se vincula automáticamente.", "Verknüpfe jede Vinted-Anzeige mit ihrem Teil in Max. Max schlägt vor, du bestätigst: Nichts wird automatisch verknüpft."],
    ["marque", "brand", "marca", "marca", "Marke"], ["taille", "size", "taglia", "talla", "Größe"], ["prix", "price", "prezzo", "precio", "Preis"], ["absente du dressing", "missing from wardrobe", "assente dal guardaroba", "ausente del armario", "fehlt im Kleiderschrank"], ["Aucune pièce disponible de la même marque. Saisis son code :", "No available piece of the same brand. Enter its code:", "Nessun pezzo disponibile della stessa marca. Inserisci il codice:", "Ninguna pieza disponible de la misma marca. Introduce su código:", "Kein verfügbares Teil derselben Marke. Gib seinen Code ein:"], ["Code ou identifiant de la pièce", "Piece code or identifier", "Codice o identificativo del pezzo", "Código o identificador de la pieza", "Code oder Kennung des Teils"], ["Associer", "Link", "Collega", "Asociar", "Verknüpfen"], ["Ignorer", "Ignore", "Ignora", "Ignorar", "Ignorieren"],
    ["Vendue", "Sold", "Venduto", "Vendida", "Verkauft"], ["Bordereau créé", "Label created", "Etichetta creata", "Etiqueta creada", "Etikett erstellt"], ["Colis déposé", "Parcel dropped off", "Pacco consegnato", "Paquete depositado", "Paket abgegeben"], ["En attente du retrait par l'acheteur", "Waiting for buyer pickup", "In attesa del ritiro dell'acquirente", "Esperando la recogida del comprador", "Wartet auf Abholung durch den Käufer"], ["Transaction finalisée", "Transaction completed", "Transazione conclusa", "Transacción finalizada", "Transaktion abgeschlossen"],
    ["Vente", "Sale", "Vendita", "Venta", "Verkauf"], ["Bordereau", "Label", "Etichetta", "Etiqueta", "Etikett"], ["Commande mise à jour", "Order updated", "Ordine aggiornato", "Pedido actualizado", "Bestellung aktualisiert"], ["Offre", "Offer", "Offerta", "Oferta", "Angebot"], ["Favori", "Favourite", "Preferito", "Favorito", "Favorit"], ["Message", "Message", "Messaggio", "Mensaje", "Nachricht"], ["Achat à retirer", "Purchase to pick up", "Acquisto da ritirare", "Compra por recoger", "Kauf abzuholen"], ["Avertissement", "Warning", "Avviso", "Aviso", "Warnung"],
    ["Ventes en cours", "Sales in progress", "Vendite in corso", "Ventas en curso", "Laufende Verkäufe"], ["À expédier avant le {d}", "Ship before {d}", "Da spedire entro il {d}", "Enviar antes del {d}", "Versenden vor {d}"], ["pièce déjà vendue : rien n'a été écrasé", "piece already sold: nothing was overwritten", "pezzo già venduto: nulla è stato sovrascritto", "pieza ya vendida: no se ha sobrescrito nada", "Teil bereits verkauft: nichts überschrieben"], ["pièce introuvable", "piece not found", "pezzo non trovato", "pieza no encontrada", "Teil nicht gefunden"], ["non authentifié, sans effet", "not authenticated, no effect", "non autenticato, senza effetto", "no autenticado, sin efecto", "nicht authentifiziert, ohne Wirkung"],
    ["Derniers événements", "Latest events", "Ultimi eventi", "Últimos eventos", "Letzte Ereignisse"], ["Aucun e-mail Vinted reçu pour l'instant.", "No Vinted e-mail received yet.", "Nessuna e-mail Vinted ricevuta per ora.", "Ningún correo de Vinted recibido por ahora.", "Noch keine Vinted-E-Mail erhalten."], ["Aucun colis à retirer.", "No parcel to pick up.", "Nessun pacco da ritirare.", "Ningún paquete por recoger.", "Kein Paket abzuholen."], ["Colis", "Parcel", "Pacco", "Paquete", "Paket"], ["À retirer avant le {d}", "Pick up before {d}", "Da ritirare entro il {d}", "Recoger antes del {d}", "Abholen vor {d}"], ["Retiré", "Picked up", "Ritirato", "Recogido", "Abgeholt"],
    ["{n} offre(s)", "{n} offer(s)", "{n} offerta/e", "{n} oferta(s)", "{n} Angebot(e)"], ["{n} favori(s)", "{n} favourite(s)", "{n} preferito/i", "{n} favorito(s)", "{n} Favorit(en)"], ["{n} message(s)", "{n} message(s)", "{n} messaggio/i", "{n} mensaje(s)", "{n} Nachricht(en)"], ["Copié", "Copied", "Copiato", "Copiado", "Kopiert"], ["Sélectionné : copie-le", "Selected: copy it", "Selezionato: copialo", "Seleccionado: cópialo", "Markiert: kopiere es"],
    ["Génération impossible : {e}", "Cannot generate: {e}", "Generazione impossibile: {e}", "Generación imposible: {e}", "Erzeugen nicht möglich: {e}"], ["Entre 1 et 120 mois", "Between 1 and 120 months", "Tra 1 e 120 mesi", "Entre 1 y 120 meses", "Zwischen 1 und 120 Monaten"], ["Durée enregistrée", "Period saved", "Durata salvata", "Plazo guardado", "Dauer gespeichert"], ["Pièce introuvable", "Piece not found", "Pezzo non trovato", "Pieza no encontrada", "Teil nicht gefunden"], ["Cette pièce est déjà liée à une autre annonce", "This piece is already linked to another listing", "Questo pezzo è già collegato a un altro annuncio", "Esta pieza ya está vinculada a otro anuncio", "Dieses Teil ist bereits mit einer anderen Anzeige verknüpft"],
    ["Association impossible : {e}", "Cannot link: {e}", "Collegamento impossibile: {e}", "Asociación imposible: {e}", "Verknüpfung nicht möglich: {e}"], ["Associée. La pièce était déjà vendue : rien n'a été écrasé.", "Linked. The piece was already sold: nothing was overwritten.", "Collegato. Il pezzo era già venduto: nulla è stato sovrascritto.", "Asociada. La pieza ya estaba vendida: no se ha sobrescrito nada.", "Verknüpft. Das Teil war bereits verkauft: nichts überschrieben."], ["Associée : pièce passée en « Vendu »", "Linked: piece marked “Sold”", "Collegato: pezzo segnato «Venduto»", "Asociada: pieza marcada «Vendida»", "Verknüpft: Teil als „Verkauft“ markiert"], ["Associée", "Linked", "Collegato", "Asociada", "Verknüpft"]].forEach(a => K(...a));
}
