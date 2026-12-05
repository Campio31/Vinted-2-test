import { app } from '../state.js';
import { $, esc, eur, fd } from './core.js';
import { TI, TOOLS, sheetHead, showSheet } from './tools-index.js';
import * as V from './vinted-core.js';
import { hashBlob } from './photo-hash.js';
import { genCode } from './form.js';
import { CFG0 } from './settings-core.js';
import './tiktok-view.js';   /* outil « TikTok Live » (même jeton d'extension) : chargé ici pour ne pas toucher à main.js */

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

Object.assign(CFG0, { vtMail: [] });   /* ventes reçues par e-mail déjà traitées (confirmées, ignorées ou réappliquées) : synchronisé entre appareils */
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
  cache = { con: c.data, ann: a.data || [], ev: e.data || [], ach: h.data || [], stats: null, pm: null, at: Date.now() };
  setPieceStats(cache.ann); rangeStock(cache.ann);
}

export async function openVinted(t) {
  if (t) tab = t;
  if (!ready()) { showSheet(sheetHead(t_('Vinted')) + `<div class="empty">${t_('Connecte-toi à ton compte Max (Réglages) pour utiliser la synchro Vinted : elle passe par le serveur.')}</div>`); return; }
  render(true);
  try { await load(); err = ''; await guard(); fixDates(); await autoAssociate(cache.ann).catch(() => 0); } catch (e) { err = t_('Lecture impossible : {e}', { e: e && e.message || '' }); }
  render();
}
const t_ = (s, o) => t(s, o);
function render(loading) {
  if (cache.at && setPieceStats(cache.ann) && app.renderList) app.renderList();   /* une association faite ou défaite ici se voit aussitôt sur les cartes du stock */
  const T = [['reglages', 'Réglages'], ['associer', 'À associer'], ['stats', 'Annonces'], ['porte', 'Porte-monnaie'], ['activite', 'Activité'], ['achats', 'Achats']], n = toAssociate().length + mailTodo().length;
  const tabs = `<div class="chips" style="margin-bottom:12px">${T.map(([k, l]) => `<button type="button" class="chip${tab === k ? ' on' : ''}" data-vt="tab" data-v="${k}">${t(l)}${k === 'associer' && n ? ' · ' + n : ''}</button>`).join('')}</div>`;
  const body = loading && !cache.at ? `<div class="hint">${t('Chargement…')}</div>` : tab === 'masse' && bulk ? bulkHTML() : tab === 'import' && imp ? impHTML() : tab === 'reglages' ? reglagesHTML() : tab === 'associer' ? associerHTML() : tab === 'stats' ? statsHTML() : tab === 'porte' ? walletHTML() : tab === 'activite' ? activiteHTML() : achatsHTML();
  showSheet(sheetHead(t('Vinted')) + tabs + (err ? `<div class="hint" style="color:var(--red);margin-bottom:8px">${esc(err)}</div>` : '') + body);
  $('shc').onclick = onClick;
  $('shc').onchange = e => {
    if (e.target.id === 'vt_auto') { LS.set('vtAutoOff', !e.target.checked); if (e.target.checked) autoAssociate(cache.ann).then(n => { if (n) render(); }).catch(() => {}); return; }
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

/* ---- Assistant : recevoir les e-mails Vinted (une seule fois) ----
   1) copier l'adresse Max, 2) l'ajouter dans Gmail (lien direct vers la bonne page), 3) confirmer (le lien de Google s'affiche ici),
   4) importer le filtre préparé par Max (fichier) au lieu de le créer à la main. Une étape passe au vert quand Max a la preuve qu'elle est faite. */
const GMAIL_FWD = 'https://mail.google.com/mail/u/0/#settings/fwdandpop', GMAIL_FILTERS = 'https://mail.google.com/mail/u/0/#settings/filters';
const lastVintedEmail = () => { const e = cache.ev.find(x => x.auth_ok); return e ? e.created_at : null; };
function emailSetupHTML(c, addr) {
  const head = `<div class="card"><h3>${t('Recevoir tes e-mails Vinted')}</h3>`;
  if (!c) return head + `<div class="hint">${t('Connecte d\'abord l\'extension (ou génère un jeton) : ton adresse Max est créée en même temps.')}</div></div>`;
  if (!addr) return head + `<div class="hint">${t('Réception des e-mails pas encore configurée sur le serveur.')}</div></div>`;
  const got = lastVintedEmail(), link = c.gmail_link && /^https:\/\/([a-z0-9-]+\.)*google\.com\//i.test(c.gmail_link) ? c.gmail_link : '', asked = !!(link || c.gmail_code);
  const ext = 'target="_blank" rel="noopener noreferrer"';
  const step = (n, done, title, body) => `<div style="display:flex;gap:10px;margin:12px 0 0"><div style="flex:none;width:24px;height:24px;border-radius:50%;background:${done ? '#1D9E75' : 'var(--soft)'};color:${done ? '#fff' : 'inherit'};font-weight:700;text-align:center;line-height:24px">${done ? '✓' : n}</div><div style="min-width:0;flex:1"><b>${title}</b>${body}</div></div>`;
  const s3 = link ? `<div class="hint">${t('Gmail a envoyé sa demande : clique ici, puis sur « Confirmer ».')}</div><a class="btn sm mint" href="${esc(link)}" ${ext} style="display:block;text-align:center;margin-top:4px">${t('Confirmer le transfert dans Gmail')}</a>`
    : c.gmail_code ? `<div class="hint">${t('Code de confirmation Gmail : {c}', { c: esc(c.gmail_code) })} — ${t('saisis-le dans la page Transfert de Gmail.')}</div>`
    : `<div class="hint">${t('La demande de confirmation de Gmail s\'affichera ici quelques secondes après l\'étape 2.')}</div><button type="button" class="btn sm sec" data-vt="refresh" style="margin-top:4px">${t('Actualiser')}</button>`;
  return head + `<p class="sub">${t('Transférés à ton adresse Max, tes e-mails Vinted mettent l\'appli à jour toute seule : ventes, envois, offres, achats. 4 étapes, une seule fois.')}</p>
  ${step(1, asked || !!got, t('Copie ton adresse Max'), `<div class="fld" style="margin:4px 0"><input type="text" id="vt_addr" value="${esc(addr)}" readonly></div><button type="button" class="btn sm sec" data-vt="copy" data-v="vt_addr">${t('Copier l\'adresse')}</button>`)}
  ${step(2, asked || !!got, t('Ajoute-la dans Gmail'), `<div class="hint">${t('Sur la page Transfert de Gmail : « Ajouter une adresse de transfert », colle l\'adresse, puis « Suivant » et « Continuer ».')}</div><a class="btn sm sec" href="${GMAIL_FWD}" ${ext} style="display:block;text-align:center;margin-top:4px">${t('Ouvrir Gmail › Transfert')}</a>`)}
  ${step(3, !!got, t('Confirme le transfert'), s3)}
  ${step(4, !!got, t('Importe le filtre Vinted'), `<div class="hint">${t('Télécharge le filtre préparé par Max. Sur la page Filtres de Gmail : « Importer des filtres », choisis le fichier, « Ouvrir le fichier », puis « Créer des filtres ». Seuls les e-mails de Vinted seront transférés.')}</div><div class="acts two" style="margin:4px 0 0"><button type="button" class="btn sm mint" data-vt="filtre">${t('Télécharger le filtre')}</button><a class="btn sm sec" href="${GMAIL_FILTERS}" ${ext} style="text-align:center">${t('Ouvrir Gmail › Filtres')}</a></div>`)}
  <div class="hint" style="margin-top:10px;${got ? 'color:#1D9E75;font-weight:600' : ''}">${got ? t('C\'est en place : dernier e-mail Vinted reçu le {d}.', { d: new Date(got).toLocaleString(app.LOC) }) : t('Dès le prochain e-mail de Vinted, Max se mettra à jour et les étapes passeront au vert.')}</div>
  <details style="margin-top:8px"><summary class="hint">${t('Tu n\'utilises pas Gmail ?')}</summary><ul class="hint" style="padding-left:18px">
   <li>${t('Outlook / Hotmail : Paramètres › Courrier › Règles › Ajouter une règle : « De » contient vinted, action « Transférer à » ton adresse Max.')}</li>
   <li>${t('Yahoo, iCloud, Orange… : crée une règle de transfert avec les mêmes critères.')}</li></ul></details></div>`;
}
function downloadFilter() {
  const c = cache.con, addr = c ? V.inboxAddress(VINTED_INBOUND_BASE, c.inbox_id) : ''; if (!addr) return;
  const blob = new Blob([V.gmailFilterXml(addr)], { type: 'application/xml' }), u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = 'filtre-vinted-max.xml'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  app.toast(t('Filtre téléchargé : importe-le dans Gmail › Filtres.'));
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
  ${emailSetupHTML(c, addr)}
  <div class="card"><h3>${t('Le code de la pièce dans le titre')}</h3><p class="sub">${t('Sans l\'extension, termine tes titres Vinted par le code de la pièce (par exemple « Pull Nike - Taille M · {c} »). À chaque vente, l\'e-mail de Vinted reprend le titre : l\'appli reconnaît la pièce et la passe en « Vendu » quand la transaction est finalisée. Le titre proposé par l\'appli l\'ajoute déjà.', { c: 'A123' })}</p></div>
  <div class="card"><h3>${t('Association automatique')}</h3><p class="sub">${t('Quand une annonce Vinted correspond sans doute possible à une pièce de ton stock (même photo, ou même marque, même taille et prix proche), Max les relie tout seul. Tu peux défaire chaque association dans « À associer ».')}</p>
  <label class="chk cfr" style="margin:0"><input type="checkbox" id="vt_auto"${autoOn() ? ' checked' : ''}><span><b>${t('Associer automatiquement quand c\'est sûr')}</b></span></label></div>
  <div class="card"><h3>${t('Coordonnées des acheteurs')}</h3><p class="sub">${t('Pour les vendeurs Pro, les nom, adresse et e-mail des acheteurs servent uniquement aux factures. Ils sont effacés automatiquement après cette durée.')}</p>
  ${c ? `<div class="row2 fld"><div><input type="text" inputmode="numeric" id="vt_ret" value="${c.retention_mois}"></div><div><button type="button" class="btn sm sec" data-vt="ret">${t('Enregistrer (mois)')}</button></div></div><div class="hint">${t('3 ans (36 mois) par défaut, durée habituelle de conservation des factures. À vérifier selon ta situation.')}</div>` : ''}</div>`;
}
/* ---- À associer ---- */
const linkedIds = () => new Set(cache.ann.filter(a => a.piece_id).map(a => a.piece_id));
const toAssociate = () => cache.ann.filter(a => !a.piece_id && !a.ignoree && (a.sale_status || !a.is_sold));
function associerHTML() {
  const L = toAssociate().sort((x, y) => (y.sale_status === 'completed') - (x.sale_status === 'completed') || String(y.last_seen_at).localeCompare(String(x.last_seen_at))), linked = linkedIds();
  if (!L.length) { const m = mailHTML(); return autoLogHTML() + m + (m ? '' : `<div class="empty">${t('Rien à associer : toutes tes annonces sont liées ou ignorées.')}</div>`); }
  const props = V.bulkProposals(L, app.P, linked), imps = V.importCandidates(L, app.P, linked);
  const sales = V.salesImportCandidates(cache.ann, app.P, linked);
  const salesCard = sales.length ? `<div class="card" style="border-color:#E07B12"><b>${t('Importer tes ventes passées')}</b><div class="hint">${t('{n} vente(s) Vinted sans fiche dans Max. Chacune devient une fiche vendue (prix, date, acheteur), sauf celles que tu as peut-être déjà notées.', { n: sales.length })}</div><button type="button" class="btn sec" data-vt="impv" style="width:100%;margin-top:6px">${t('Importer mes ventes passées')}</button></div>` : '';
  const impCard = salesCard + (imps.length ? `<div class="card" style="border-color:#1D9E75"><b>${t('Importer ton dressing dans ton stock')}</b><div class="hint">${t('Crée une fiche Max pour chaque annonce Vinted qui n\'en a pas encore ({n}), déjà reliée à l\'annonce : marque, taille, prix, photo et titre. Tu relis la liste avant de valider.', { n: imps.length })}</div><button type="button" class="btn mint" data-vt="imp" style="width:100%;margin-top:6px">${t('Importer dans mon stock')}</button></div>` : '');
  const top = impCard + `<div class="card" style="border-color:#2F6FDE">${props.length ? `<b>${t('{n} association(s) sûre(s) proposée(s)', { n: props.length })}</b><div class="hint">${t('Même marque et même taille, une seule pièce possible. Tu relis la liste, tu décoches ce qui ne va pas, puis tu valides en une fois.')}</div><button type="button" class="btn mint" data-vt="bulk" style="width:100%;margin-top:6px">${t('Revoir et tout associer')}</button>`
    : `<div class="hint">${t('Aucune association sûre pour l\'instant : il faut la même marque et la même taille dans Max que sur Vinted.')}</div>`}</div>`;
  return autoLogHTML() + mailHTML() + top + `<p class="sub">${t('Relie chaque annonce Vinted à sa pièce dans Max. Quand ce n\'est pas sûr, Max propose et tu confirmes.')}</p>` + L.slice(0, 60).map(a => {
    const sug = V.suggestPieces(a, app.P, linked, 4), opts = sug.map(s => { const p = app.P.find(x => x.id === s.id); return `<option value="${esc(s.id)}">${esc([p.code, p.marque, p.sub || p.cat, p.taille].filter(Boolean).join(' · '))} (${s.why.map(w => t(w)).join(', ')})</option>`; }).join('');
    return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(a.title)}</b><span>${money(a.sold_price != null ? a.sold_price : a.price)}</span></div>
    <div class="hint">${esc([a.brand, a.size].filter(Boolean).join(' · '))}${a.sale_status ? pill(t(V.SALE_STEP[a.sale_status]), a.sale_status === 'completed' ? '#1D9E75' : '#E07B12') : ''}${a.missing ? pill(t('absente du dressing'), '#9AA0A6') : ''}</div>
    ${opts ? `<div class="fld"><select data-pick="${esc(a.vinted_id)}">${opts}</select></div>` : `<div class="hint">${t('Aucune pièce disponible de la même marque. Saisis son code :')}</div><div class="fld"><input type="text" data-code="${esc(a.vinted_id)}" placeholder="${t('Code ou identifiant de la pièce')}" autocomplete="off"></div>`}
    <div class="acts two" style="margin:6px 0 0"><button type="button" class="btn sm mint" data-vt="link" data-v="${esc(a.vinted_id)}">${t('Associer')}</button><button type="button" class="btn sm sec" data-vt="ign" data-v="${esc(a.vinted_id)}">${t('Ignorer')}</button></div></div>`;
  }).join('');
}
/* ---- Ventes reçues par e-mail sans annonce reliée : l'appli propose la pièce (même photo, sinon même marque), l'utilisateur confirme ---- */
const mailDone = () => (app.cfg && Array.isArray(app.cfg.vtMail) ? app.cfg.vtMail : []);
const mailTodo = () => V.mailSalesToLink(cache.ev, mailDone());
const mailState = { hashes: {}, urls: {}, busy: false, ph: null };
/** Empreintes des photos des pièces en stock, gardées sur l'appareil ; au plus `max` calculées par passage. */
async function stockHashes(max) {
  const known = LS.get('vtPhH', {}), todo = app.P.filter(p => p.photo && p.statut !== 'Vendu' && !(p.photo in known)).slice(0, max);
  if (todo.length) {
    const P = await import('./photos.js');
    for (const p of todo) {
      try { let b = await P.phBlob(p.photo); if (!b && app.online !== false) { const r = await app.sb.storage.from('photos').download(app.user.id + '/' + p.photo + '.jpg'); b = r && r.data; } known[p.photo] = b ? await hashBlob(b) : ''; } catch (e) { known[p.photo] = ''; }
    }
    LS.set('vtPhH', known);
  }
  const out = {}; app.P.forEach(p => { if (p.photo && known[p.photo]) out[p.id] = known[p.photo]; }); return out;
}
/* miniatures copiées par le serveur dans les photos du compte : affichées et comparées aux photos du stock */
async function prepMail(L) {
  mailState.busy = true;
  try {
    for (const e of L) {
      const id = String(e.id); if (id in mailState.hashes) continue; const hs = [];
      for (const n of (e.payload && e.payload.thumbs) || []) {
        try { const r = await app.sb.storage.from('photos').download(app.user.id + '/' + n + '.jpg'), b = r && r.data; if (!b) continue; if (!mailState.urls[n]) mailState.urls[n] = URL.createObjectURL(b); hs.push(await hashBlob(b)); } catch (er) { /* miniature illisible */ }
      }
      mailState.hashes[id] = hs;
    }
    if (Object.values(mailState.hashes).some(h => h.length)) mailState.ph = await stockHashes(500);
  } finally { mailState.busy = false; }
  if (tab === 'associer') render();
}
function mailHTML() {
  const L = mailTodo(); if (!L.length) return '';
  if (!mailState.busy && L.some(e => !(String(e.id) in mailState.hashes))) prepMail(L).catch(() => { mailState.busy = false; });
  return `<div class="card" style="border-color:#E07B12"><b>${t('Ventes Vinted à relier ({n})', { n: L.length })}</b><div class="hint">${t('Ces ventes sont arrivées par e-mail sans que l\'appli sache de quelle pièce il s\'agit. Vérifie la pièce proposée puis confirme : elle passe en « Vendu ». Astuce : termine tes titres Vinted par le code de la pièce, l\'appli s\'en chargera toute seule.')}</div></div>` + L.slice(0, 30).map(e => {
    const p = e.payload || {}, id = String(e.id), H = mailState.hashes[id], ph = H ? V.photoMatches(H, app.P, mailState.ph || {}) : [];
    const txt = V.suggestPieces({ title: p.title, price: p.price }, app.P, new Set(ph.map(x => x.id)), 3);
    const opts = [...ph.map(x => [x.id, t('même photo')]), ...txt.map(s => [s.id, s.why.map(w => t(w)).join(', ')])].map(([pid, why]) => { const q = app.P.find(z => z.id === pid); return q ? `<option value="${esc(pid)}">${esc(pieceLabel(q))} (${esc(why)})</option>` : ''; }).join('');
    const img = (p.thumbs || []).map(n => (mailState.urls[n] ? `<img src="${mailState.urls[n]}" alt="" style="width:56px;height:74px;object-fit:cover;border-radius:8px;flex:none">` : '')).join('');
    return `<div class="card"><div style="display:flex;gap:10px;align-items:flex-start">${img ? `<div style="display:flex;gap:4px">${img}</div>` : ''}<div style="min-width:0;flex:1"><div style="display:flex;justify-content:space-between;gap:8px"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(p.title || t('Article'))}</b><span>${money(p.price)}</span></div><div class="hint">${t('Vendue le {d}', { d: dt(e.created_at) })}${p.buyer ? ' · ' + esc(p.buyer) : ''}${p.code_warn === 'code_ambigu' ? ' · ' + t('code {c} porté par plusieurs pièces', { c: esc(p.code) }) : ''}</div></div></div>
    ${opts ? `<div class="fld"><select data-mpick="${esc(id)}">${opts}</select></div>` : `<div class="hint">${H ? t('Aucune pièce ressemblante trouvée. Saisis son code :') : t('Recherche de la pièce…')}</div>`}
    <div class="fld"><input type="text" data-mcode="${esc(id)}" placeholder="${t('Code ou identifiant de la pièce')}" autocomplete="off"></div>
    <div class="acts two" style="margin:6px 0 0"><button type="button" class="btn sm mint" data-vt="msale" data-v="${esc(id)}">${t('C\'est cette pièce : vendue')}</button><button type="button" class="btn sm sec" data-vt="mign" data-v="${esc(id)}">${t('Ignorer')}</button></div></div>`;
  }).join('');
}
/** Vente traitée : plus proposée, sur aucun appareil ; ses miniatures (copies temporaires) sont effacées. */
function mailMark(id) {
  app.setCfg({ vtMail: [...mailDone(), String(id)].slice(-400) });
  const e = cache.ev.find(x => String(x.id) === String(id)), th = (e && e.payload && e.payload.thumbs) || [];
  if (th.length && ready()) Promise.resolve(app.sb.storage.from('photos').remove(th.map(n => app.user.id + '/' + n + '.jpg'))).catch(() => {});
}
function mailSale(id) {
  const e = cache.ev.find(x => String(x.id) === String(id)); if (!e) return;
  const sel = [...document.querySelectorAll('#shc [data-mpick]')].find(x => x.dataset.mpick === String(id)), inp = [...document.querySelectorAll('#shc [data-mcode]')].find(x => x.dataset.mcode === String(id));
  const q = inp ? inp.value.trim() : '';
  const piece = q ? app.P.find(x => x.id === q || (x.code && x.code.toLowerCase() === q.toLowerCase())) : sel ? app.P.find(x => x.id === sel.value) : null;
  if (!piece) { app.toast(t('Pièce introuvable')); return; }
  const r = V.sellPiece(piece, V.mailSalePatch(e));
  if (!r.piece) { app.toast(t('Cette pièce est déjà vendue : rien n\'a été modifié.')); return; }
  app.save(r.piece); mailMark(id); app.toast(t('Pièce passée en « Vendu »')); render();
}
/* toutes les 2 minutes : une nouvelle vente à relier est signalée une fois */
async function mailNotice() {
  if (!ready()) return;
  const r = await app.sb.from('vinted_evenements').select('id, type, vinted_id, auth_ok, payload, created_at').eq('type', 'item_sold').order('created_at', { ascending: false }).limit(30);
  if (!r || r.error || !r.data) return;
  const seen = new Set(LS.get('vtMailSeen', [])), nw = V.mailSalesToLink(r.data, mailDone()).filter(e => !seen.has(String(e.id)));
  if (nw.length) { LS.set('vtMailSeen', [...seen, ...nw.map(e => String(e.id))].slice(-300)); app.toast(t('{n} vente(s) Vinted à relier : Outils › Vinted › À associer', { n: nw.length })); }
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
  const ev = cache.ev.map(e => { const p = e.payload || {}, det = e.type === 'offer_received' ? money(p.offer) : e.type === 'payout' ? (p.amount != null ? money(p.amount) : t('montant non indiqué')) : e.type === 'avertissement' ? t(p.motif === 'deja_vendue' ? 'pièce déjà vendue : rien n\'a été écrasé' : 'pièce introuvable') : (p.title || title(e.vinted_id) || '') + (p.via === 'code' && p.code ? ' · ' + t('pièce {c} reconnue par son code', { c: p.code }) : '');
    return `<div style="padding:6px 0;border-top:1px solid var(--soft);font-size:14px"><b>${t(V.EVENT_LABEL[e.type] || e.type)}</b>${e.auth_ok === false ? pill(t('non authentifié, sans effet'), '#E24B4A') : ''} <span class="hint">${new Date(e.created_at).toLocaleString(app.LOC)}</span><div class="hint" style="margin:0">${esc(det)}</div></div>`; }).join('');
  return s + `<div class="card"><h3>${t('Derniers événements')}</h3>${ev || `<div class="hint">${t('Aucun e-mail Vinted reçu pour l\'instant.')}</div>`}</div>`;
}
/* ---- Achats ---- */
/* ---- Annonces : vues et favoris dans le temps, et conseils (Max conseille, l'utilisateur modifie lui-même sur Vinted) ---- */
let statsLoading = false;
async function loadStats() {
  if (statsLoading || !ready()) return; statsLoading = true;
  try {
    const out = [];
    for (let from = 0; from < 20000; from += 1000) {
      const r = await app.sb.rpc('vinted_stats_resume').range(from, from + 999);
      if (r.error) throw r.error; const d = r.data || []; out.push(...d); if (d.length < 1000) break;
    }
    cache.stats = out;
  } catch (e) { cache.stats = []; err = t('Lecture impossible : {e}', { e: e && e.message || '' }); }
  finally { statsLoading = false; }
}
const ADV = { offre: ['Offre aux favoris', '#1D9E75'], prix: ['Prix à revoir', '#D97706'], stagne: ['Ne bouge plus', '#DC2626'], nouveau: ['Nouvelle', '#6B7280'] };
function statRow(x) {
  const a = x.a, p = a.piece_id && app.P.find(q => q.id === a.piece_id), tag = ADV[x.verdict];
  const tip = x.verdict === 'offre' ? t('Beaucoup de favoris : envoie une offre aux personnes intéressées (sur Vinted).')
    : x.verdict === 'prix' ? t('Souvent vue, rarement mise en favori : le prix ou la première photo freine. Essaie {p}.', { p: money(x.newPrice) })
      : x.verdict === 'stagne' ? t('Presque plus vue : baisse le prix (vers {p}) ou republie-la.', { p: money(x.newPrice) }) : '';
  const nums = [x.days != null ? t('{d} j en ligne', { d: x.days }) : '', x.views != null ? t('{n} vue(s)', { n: x.views }) + (x.week ? ' (' + t('+{n} en 7 j', { n: x.week.dv }) + ')' : '') : '', x.fav != null ? t('{n} favori(s)', { n: x.fav }) : ''].filter(Boolean).join(' · ');
  const url = a.url && /^https:\/\/([a-z0-9-]+\.)*vinted\.[a-z.]+\//i.test(a.url) ? a.url : '';
  return `<div style="padding:8px 0;border-top:1px solid var(--soft)"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.title || '')}</b><span style="flex:none">${money(a.price)}</span></div>
  <div class="hint" style="margin:2px 0">${tag ? pill(t(tag[0]), tag[1]) + ' ' : ''}${nums}${p ? ' · ' + esc(pieceLabel(p)) : ''}</div>${tip ? `<div style="font-size:14px">${tip}</div>` : ''}${url ? `<a class="hint" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t('Voir sur Vinted')}</a>` : ''}</div>`;
}
function statsHTML() {
  if (!cache.stats) { loadStats().then(() => { if (tab === 'stats') render(); }); return `<div class="hint">${t('Chargement…')}</div>`; }
  const R = V.listingReport(cache.ann, cache.stats); if (!R.length) return `<div class="empty">${t('Pas encore d\'annonce en ligne : synchronise ton dressing depuis l\'extension.')}</div>`;
  const todo = R.filter(x => ['offre', 'prix', 'stagne'].includes(x.verdict)), rest = R.filter(x => !todo.includes(x));
  const wk = R.filter(x => x.week), v7 = wk.reduce((s, x) => s + x.week.dv, 0), since = cache.stats.reduce((m, s) => (s.first_day && (!m || s.first_day < m) ? s.first_day : m), null);
  return `<div class="card"><div style="display:flex;gap:14px;flex-wrap:wrap;font-size:14px"><b>${t('{n} annonce(s) en ligne', { n: R.length })}</b>${wk.length ? `<span>${t('{n} vue(s) en 7 jours', { n: v7 })}</span>` : ''}<span>${t('{n} à revoir', { n: todo.length })}</span></div>
  <div class="hint">${wk.length ? t('Max conseille, c\'est toi qui modifies sur Vinted.') : t('Suivi depuis le {d} : l\'évolution sur 7 jours s\'affichera après une semaine de synchros.', { d: dt(since) })} ${t('Synchronise ton dressing chaque jour (ou presque) : Max garde une mesure par jour et compare d\'une semaine à l\'autre.')}</div></div>
  ${todo.length ? `<div class="card"><h3>${t('À revoir')}</h3>${todo.map(statRow).join('')}</div>` : ''}
  ${rest.length ? `<details class="card"${todo.length ? '' : ' open'}><summary><b>${t('Les autres annonces')}</b> · ${rest.length}</summary>${rest.map(statRow).join('')}</details>` : ''}`;
}

/* ---- Porte-monnaie : ce que Vinted a réellement encaissé, mois par mois, et rapprochement avec les prix de vente notés dans Max ---- */
let pmLoading = false;
async function loadWallet() {
  if (pmLoading || !ready()) return; pmLoading = true;
  try {
    const lines = [];
    for (let from = 0; from < 20000; from += 1000) {
      const r = await app.sb.from('vinted_porte_monnaie').select('line_id,date,amount,currency,title,subtitle,tx_id').order('date', { ascending: false }).range(from, from + 999);
      if (r.error) throw r.error; const d = r.data || []; lines.push(...d); if (d.length < 1000) break;
    }
    const m = await app.sb.from('vinted_porte_monnaie_mois').select('annee,mois,solde_debut,solde_fin').order('annee', { ascending: false }).limit(240);
    if (m.error) throw m.error;
    cache.pm = { lines, mois: m.data || [] };
  } catch (e) { cache.pm = { lines: [], mois: [] }; err = t('Lecture impossible : {e}', { e: e && e.message || '' }); }
  finally { pmLoading = false; }
}
const monthLabel = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(app.LOC, { month: 'long', year: 'numeric' }); };
function walletHTML() {
  if (!cache.pm) { loadWallet().then(() => { if (tab === 'porte') render(); }); return `<div class="hint">${t('Chargement…')}</div>`; }
  const { lines, mois } = cache.pm;
  if (!lines.length) return `<div class="empty">${t('Pas encore d\'opération : dans l\'extension, clique sur « Synchroniser mon porte-monnaie ».')}</div>`;
  const M = V.walletMonths(lines, mois), y = String(new Date().getFullYear()), Y = M.filter(m => m.key.startsWith(y));
  const sum = k => Math.round(Y.reduce((s, m) => s + m[k], 0) * 100) / 100, solde = M.find(m => m.soldeFin != null);
  const W = V.walletMatches(lines, cache.ann, app.P), gaps = W.filter(x => x.ecart != null && Math.abs(x.ecart) >= 0.01), orphans = W.filter(x => !x.piece).length;
  const gapRow = x => { const p = x.piece; return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--soft);font-size:14px"><div style="min-width:0;flex:1"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(pieceLabel(p))}</div><div class="hint" style="margin:0">${t('Dans Max : {a} · encaissé sur Vinted : {b}', { a: money(p.pv), b: money(x.line.amount) })} · ${dt(x.line.date)}</div></div><button type="button" class="btn sm sec" data-vt="pmfix" data-v="${esc(x.line.line_id)}">${t('Corriger')}</button></div>`; };
  return `<div class="card"><h3>${t('Porte-monnaie Vinted')}</h3><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:14px">
    ${solde ? `<div>${t('Solde')}<br><b>${money(solde.soldeFin)}</b></div>` : ''}<div>${t('Encaissé en {y}', { y })}<br><b>${money(sum('ventes'))}</b></div>
    <div>${t('Frais et achats en {y}', { y })}<br><b>${money(sum('frais') + sum('achats'))}</b></div><div>${t('Viré vers ta banque en {y}', { y })}<br><b>${money(-sum('virements'))}</b></div></div>
    <div class="hint">${t('Montants réellement passés par ton porte-monnaie Vinted, pour ta compta et tes marges.')}</div></div>
  ${gaps.length ? `<div class="card"><h3>${t('Prix de vente à vérifier')}</h3><div class="hint">${t('Vinted a encaissé un autre montant que le prix noté dans Max (souvent une offre acceptée). « Corriger » met le montant encaissé dans la fiche.')}</div>${gaps.slice(0, 50).map(gapRow).join('')}</div>` : ''}
  ${orphans ? `<div class="hint" style="margin:0 0 8px">${t('{n} vente(s) encaissée(s) pas encore reliée(s) à une pièce de Max : associe-les dans « À associer ».', { n: orphans })}</div>` : ''}
  <div class="card"><h3>${t('Mois par mois')}</h3><div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:right"><th style="text-align:left">${t('Mois')}</th><th>${t('Ventes')}</th><th>${t('Frais et achats')}</th><th>${t('Viré')}</th><th>${t('Solde fin')}</th></tr></thead><tbody>
  ${M.slice(0, 24).map(m => `<tr style="text-align:right;border-top:1px solid var(--soft)"><td style="text-align:left">${esc(monthLabel(m.key))}</td><td>${money(m.ventes)}${m.nbVentes ? ` <span class="hint">(${m.nbVentes})</span>` : ''}</td><td>${money(m.frais + m.achats)}</td><td>${money(-m.virements)}</td><td>${m.soldeFin == null ? '—' : money(m.soldeFin)}</td></tr>`).join('')}</tbody></table></div></div>
  <details class="card"><summary><b>${t('Dernières opérations')}</b></summary>${lines.slice(0, 40).map(l => `<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-top:1px solid var(--soft);font-size:13px"><div style="min-width:0"><b>${esc(l.title || '')}</b> <span class="hint">${dt(l.date)}</span><div class="hint" style="margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.subtitle || '')}</div></div><span style="flex:none;color:${Number(l.amount) < 0 ? 'var(--red)' : 'inherit'}">${money(l.amount)}</span></div>`).join('')}</details>`;
}
/** Corrige le prix de vente d'une pièce avec le montant réellement encaissé (au clic de l'utilisateur). */
function walletFix(lineId) {
  const x = V.walletMatches(cache.pm.lines, cache.ann, app.P).find(w => String(w.line.line_id) === String(lineId)); if (!x || !x.piece) return;
  const p = app.P.find(q => q.id === x.piece.id); if (!p) return;
  app.save(Object.assign({}, p, { pv: Math.round(Number(x.line.amount) * 100) / 100 })); app.toast(t('Prix de vente corrigé')); render();
}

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

/* ---- Association automatique (quand c'est sûr) ----
   Au chargement de l'outil et toutes les 2 minutes : les annonces non liées sont comparées au stock (photo, puis marque + taille + prix/type).
   Une vente terminée fait passer la pièce en « Vendu » (jamais si elle l'est déjà). Chaque association est notée sur l'appareil avec l'état
   de la pièce avant, pour pouvoir la défaire ; un couple défait n'est plus jamais proposé automatiquement. */
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou indisponible */ } } };
export const autoOn = () => !LS.get('vtAutoOff', false);
const autoLog = () => LS.get('vtAutoLog', []);
let autoBusy = false;
/** Empreintes des photos des pièces candidates, gardées sur l'appareil (une photo ne change pas d'identifiant) ; au plus `max` calculées par passage. */
async function pieceHashes(anns, linked, max) {
  const known = LS.get('vtPhH', {}), todo = V.piecesToHash(anns, app.P, linked, known).slice(0, max);
  if (todo.length) {
    const P = await import('./photos.js'), H = { hashBlob };
    for (const p of todo) {
      try {
        let b = await P.phBlob(p.photo);
        if (!b && app.cloud && app.user && app.online !== false) { const r = await app.sb.storage.from('photos').download(app.user.id + '/' + p.photo + '.jpg'); b = r && r.data; }
        known[p.photo] = b ? await H.hashBlob(b) : '';
      } catch (e) { known[p.photo] = ''; }
    }
    LS.set('vtPhH', known);
  }
  const out = {}; app.P.forEach(p => { if (p.photo && known[p.photo]) out[p.id] = known[p.photo]; }); return out;
}
export async function autoAssociate(anns) {
  if (autoBusy || !ready() || !autoOn()) return 0; autoBusy = true;
  try {
    const linked = new Set(anns.filter(a => a.piece_id).map(a => a.piece_id)); cache.ann.forEach(a => { if (a.piece_id) linked.add(a.piece_id); });
    const refused = new Set(LS.get('vtAutoNo', [])), H = await pieceHashes(anns, linked, 60);
    const L = V.autoLinks(anns, app.P, linked, H, refused); let n = 0, sold = 0; const log = autoLog();
    for (const x of L) {
      const a = anns.find(q => q.vinted_id === x.vintedId), p = app.P.find(q => q.id === x.pieceId); if (!a || !p || a.piece_id) continue;
      const before = JSON.parse(JSON.stringify(p)), r = await doLink(a, p); if (r.error) continue;
      n++; if (r.sold) sold++; linked.add(p.id); cache.ann.forEach(q => { if (q.vinted_id === a.vinted_id) { q.piece_id = p.id; q.piece_patch = a.piece_patch; } });
      log.unshift({ vintedId: a.vinted_id, pieceId: p.id, how: x.how, title: a.title || '', at: Date.now(), before: r.sold ? before : null });
    }
    if (n) { LS.set('vtAutoLog', log.slice(0, 60)); app.toast(t('{n} annonce(s) Vinted associée(s) automatiquement', { n }) + (sold ? ' · ' + t('{n} pièce(s) passée(s) en « Vendu »', { n: sold }) : '')); }
    return n;
  } finally { autoBusy = false; }
}
/** Défait une association automatique : l'annonce redevient « à associer », la pièce retrouve son état d'avant (si la vente l'avait modifiée). */
async function undoAuto(vid) {
  const log = autoLog(), e = log.find(x => x.vintedId === vid); if (!e) return;
  const r = await app.sb.from('vinted_annonces').update({ piece_id: null, piece_patch: null, app_ack: true }).eq('vinted_id', vid);
  if (r.error) { err = t('Impossible de défaire : {e}', { e: r.error.message }); return render(); }
  if (e.before) { const cur = app.P.find(p => p.id === e.pieceId); if (cur) app.save(Object.assign({}, e.before)); }
  cache.ann.forEach(a => { if (a.vinted_id === vid) { a.piece_id = null; a.piece_patch = null; } });
  LS.set('vtAutoLog', log.filter(x => x.vintedId !== vid)); LS.set('vtAutoNo', [...new Set([...LS.get('vtAutoNo', []), vid + '|' + e.pieceId])].slice(-500));
  app.toast(t('Association défaite')); render();
}
function autoLogHTML() {
  const L = autoLog().filter(x => cache.ann.some(a => a.vinted_id === x.vintedId && a.piece_id === x.pieceId)).slice(0, 20); if (!L.length) return '';
  return `<div class="card" style="border-color:#1D9E75"><b>${t('Associées automatiquement')}</b><div class="hint">${t('Vérifie d\'un coup d\'œil ; « Défaire » remet tout comme avant.')}</div>${L.map(x => { const p = app.P.find(q => q.id === x.pieceId);
    return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--soft);font-size:14px"><div style="min-width:0;flex:1"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.title)}</div><div class="hint" style="margin:0">→ ${esc(p ? pieceLabel(p) : x.pieceId)} · ${t(x.how === 'photo' ? 'même photo' : 'marque, taille et prix')}${x.before ? ' · ' + t('passée en « Vendu »') : ''}</div></div><button type="button" class="btn sm sec" data-vt="undo" data-v="${esc(x.vintedId)}">${t('Défaire')}</button></div>`; }).join('')}</div>`;
}
/* toutes les 2 minutes (appli ouverte) : annonces non liées lues sur le serveur, puis association automatique */
async function autoTick() {
  if (!ready() || !autoOn() || document.hidden) return;
  const r = await app.sb.from('vinted_annonces').select('*').is('piece_id', null).eq('ignoree', false).limit(3000);
  if (r && !r.error && r.data && r.data.length) await autoAssociate(r.data);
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
  /* ventes passées en « Vendu » par le serveur grâce au code du titre (sans annonce) */
  let ev = null; try { ev = await app.sb.from('vinted_evenements').select('id, payload').eq('type', 'sale_completed').gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString()).limit(200); } catch (e) { ev = null; }
  if (ev && !ev.error && ev.data) {
    const G = V.mailGuard(ev.data, app.P, mailDone());
    G.forEach(g => { const p = g.apply && app.P.find(x => x.id === g.pieceId); if (p) { app.save(Object.assign({}, p, g.patch)); n++; } });
    if (G.length) app.setCfg({ vtMail: [...mailDone(), ...G.map(g => g.id)].slice(-400) });
  }
  return n;
}
let gT = 0; const tick = () => { if (ready() && !document.hidden) guard().then(() => autoTick()).then(() => loadPieceStats()).then(() => mailNotice()).catch(() => {}); };
if (typeof window !== 'undefined') { gT = setInterval(tick, 120000); setTimeout(tick, 8000); setTimeout(() => loadPieceStats().catch(() => {}), 2500); window.addEventListener('online', tick); }
export const stopGuard = () => clearInterval(gT);

/* ---- compteurs Vinted (vues, favoris, offres) sur la fiche d'une pièce liée et sur ses cartes du stock ---- */
/* Lus au démarrage puis toutes les 2 minutes (sans avoir à ouvrir l'outil Vinted) ; lecture seule. */
let pstats = {}, pstatsSig = '';
function setPieceStats(anns) { const s = V.statsByPiece(anns), sig = JSON.stringify(s); if (sig === pstatsSig) return false; pstats = s; pstatsSig = sig; return true; }
async function loadPieceStats() {
  if (!ready()) return;
  const cols = 'vinted_id, piece_id, views, favourites, offers_count, last_offer, messages_count, sale_status, is_sold, missing, ignoree';
  let r = await app.sb.from('vinted_annonces').select(cols + ', vinted_user_id').not('piece_id', 'is', null).limit(5000);
  if (r && r.error) r = await app.sb.from('vinted_annonces').select(cols).not('piece_id', 'is', null).limit(5000);   // base pas encore à jour : sans le dressing
  if (!r || r.error || !r.data) return;
  rangeStock(r.data);
  if (setPieceStats(r.data) && app.renderList) app.renderList();
}
/* v94 : chaque pièce liée et jamais rangée va dans le compte de son dressing (annonces encore en ligne seulement) */
export const stockLinks = anns => (anns || []).filter(a => a.piece_id && !a.missing && !a.ignoree && !a.is_sold).map(a => ({ id: a.piece_id, src: 'vinted', dress: a.vinted_user_id }));
function rangeStock(anns) { try { if (app.autoStk) app.autoStk(stockLinks(anns)); } catch (e) { /* le rangement ne doit jamais bloquer la synchro */ } }
const ICO = { v: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', f: '<path d="M12 20s-7.5-4.6-9.3-9.2A5 5 0 0 1 12 6.6a5 5 0 0 1 9.3 4.2C19.5 15.4 12 20 12 20z"/>', o: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.4"/>' };
/** Ligne compacte « vues · favoris · offres » d'une carte du stock. */
export function statsLineHTML(s) {
  const it = (k, n, lab) => `<span title="${esc(lab)}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>${n}</span>`;
  const parts = [s.views != null ? t('{n} vue(s)', { n: s.views }) : '', t('{n} favori(s)', { n: s.favourites }), t('{n} offre(s)', { n: s.offers })].filter(Boolean);
  return `<span class="vst" role="img" aria-label="${esc('Vinted : ' + parts.join(', '))}">${s.views != null ? it('v', s.views, parts[0]) : ''}${it('f', s.favourites, t('{n} favori(s)', { n: s.favourites }))}${it('o', s.offers, t('{n} offre(s)', { n: s.offers }))}</span>`;
}
function decorateList() {
  const lst = $('lst'); if (!lst || !pstatsSig || pstatsSig === '{}') return;
  lst.querySelectorAll('.tl.vit .ti[data-id], .qrow .qm[data-id]').forEach(b => {
    const s = pstats[b.dataset.id], p = s && app.P.find(x => x.id === b.dataset.id);
    if (!s || !p || p.statut === 'Vendu' || b.querySelector('.vst')) return;
    (b.classList.contains('qm') ? b.querySelector('.m') || b : b).insertAdjacentHTML('beforeend', statsLineHTML(s));
  });
}
const renderList0 = app.renderList;
if (renderList0) app.renderList = function () { renderList0.apply(this, arguments); decorateList(); };
const openSheet0 = app.openSheet;
app.openSheet = function (id, m) {
  openSheet0(id, m); if ((m || 'view') !== 'view') return; const s = pstats[id], shc = $('shc'); if (!s || !shc || $('sheet').hidden) return;
  const box = (n, l) => `<div style="flex:1;min-width:70px;text-align:center;background:var(--soft);border-radius:12px;padding:8px 4px"><div style="font-size:20px;font-weight:800">${n}</div><div class="hint" style="margin:0">${esc(l)}</div></div>`;
  const html = `<div class="card" id="vt_fx"><h3>${t('Sur Vinted')}</h3><div style="display:flex;gap:8px;flex-wrap:wrap">${box(s.views != null ? s.views : '—', t('Vues'))}${box(s.favourites, t('Favoris'))}${box(s.offers, t('Offres'))}${s.messages ? box(s.messages, t('Messages')) : ''}</div>${s.offers && s.lastOffer != null ? `<div class="hint">${t('Dernière offre : {p}', { p: money(s.lastOffer) })}</div>` : ''}${s.views == null ? `<div class="hint">${t('Les vues arrivent à la prochaine synchro de l\'extension.')}</div>` : ''}${s.saleStatus ? `<div class="hint">${t(V.SALE_STEP[s.saleStatus])}</div>` : ''}</div>`;
  const first = shc.querySelector('.card'); if (first) first.insertAdjacentHTML('afterend', html); else shc.insertAdjacentHTML('beforeend', html);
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
  if (a === 'filtre') return downloadFilter();
  if (a === 'refresh') { await load().catch(() => {}); return render(); }
  if (a === 'undo') return undoAuto(v);
  if (a === 'pmfix') return walletFix(v);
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
  if (a === 'msale') return mailSale(v);
  if (a === 'mign') { mailMark(v); return render(); }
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
    ["Annonces", "Listings", "Annunci", "Anuncios", "Anzeigen"],
    ["Porte-monnaie", "Wallet", "Portafoglio", "Monedero", "Guthaben"],
    ["Porte-monnaie Vinted", "Vinted wallet", "Portafoglio Vinted", "Monedero de Vinted", "Vinted-Guthaben"],
    ["Pas encore d'opération : dans l'extension, clique sur « Synchroniser mon porte-monnaie ».", "No transaction yet: in the extension, click “Sync my wallet”.", "Ancora nessuna operazione: nell'estensione, clicca su «Sincronizza il mio portafoglio».", "Aún no hay operaciones: en la extensión, haz clic en «Sincronizar mi monedero».", "Noch keine Buchung: Klicke in der Erweiterung auf „Mein Guthaben synchronisieren“."],
    ["Dans Max : {a} · encaissé sur Vinted : {b}", "In Max: {a} · received on Vinted: {b}", "In Max: {a} · incassato su Vinted: {b}", "En Max: {a} · cobrado en Vinted: {b}", "In Max: {a} · auf Vinted erhalten: {b}"],
    ["Corriger", "Fix", "Correggi", "Corregir", "Korrigieren"],
    ["Solde", "Balance", "Saldo", "Saldo", "Saldo"],
    ["Encaissé en {y}", "Received in {y}", "Incassato nel {y}", "Cobrado en {y}", "Erhalten {y}"],
    ["Frais et achats en {y}", "Fees and purchases in {y}", "Costi e acquisti nel {y}", "Gastos y compras en {y}", "Gebühren und Käufe {y}"],
    ["Viré vers ta banque en {y}", "Sent to your bank in {y}", "Trasferito in banca nel {y}", "Transferido a tu banco en {y}", "An deine Bank überwiesen {y}"],
    ["Montants réellement passés par ton porte-monnaie Vinted, pour ta compta et tes marges.", "Amounts that actually went through your Vinted wallet, for your accounts and margins.", "Importi realmente passati dal tuo portafoglio Vinted, per la contabilità e i margini.", "Importes que realmente pasaron por tu monedero de Vinted, para tu contabilidad y márgenes.", "Beträge, die wirklich über dein Vinted-Guthaben liefen – für Buchhaltung und Margen."],
    ["Prix de vente à vérifier", "Sale prices to check", "Prezzi di vendita da verificare", "Precios de venta por revisar", "Verkaufspreise prüfen"],
    ["Vinted a encaissé un autre montant que le prix noté dans Max (souvent une offre acceptée). « Corriger » met le montant encaissé dans la fiche.", "Vinted received a different amount than the price in Max (often an accepted offer). “Fix” puts the received amount in the item.", "Vinted ha incassato un importo diverso dal prezzo in Max (spesso un'offerta accettata). «Correggi» mette l'importo incassato nella scheda.", "Vinted cobró un importe distinto del precio en Max (a menudo una oferta aceptada). «Corregir» pone el importe cobrado en la ficha.", "Vinted hat einen anderen Betrag erhalten als den Preis in Max (oft ein angenommenes Angebot). „Korrigieren“ übernimmt den erhaltenen Betrag."],
    ["{n} vente(s) encaissée(s) pas encore reliée(s) à une pièce de Max : associe-les dans « À associer ».", "{n} paid sale(s) not yet linked to an item in Max: link them in “To link”.", "{n} vendita/e incassata/e non ancora collegata/e a un capo in Max: collegale in «Da collegare».", "{n} venta(s) cobrada(s) aún sin vincular a una prenda de Max: vincúlalas en «Por asociar».", "{n} bezahlte(r) Verkauf/Verkäufe noch ohne Teil in Max: Ordne sie unter „Zuzuordnen“ zu."],
    ["Mois par mois", "Month by month", "Mese per mese", "Mes a mes", "Monat für Monat"],
    ["Mois", "Month", "Mese", "Mes", "Monat"],
    ["Ventes", "Sales", "Vendite", "Ventas", "Verkäufe"],
    ["Frais et achats", "Fees and purchases", "Costi e acquisti", "Gastos y compras", "Gebühren und Käufe"],
    ["Viré", "To bank", "In banca", "Al banco", "Überwiesen"],
    ["Solde fin", "End balance", "Saldo finale", "Saldo final", "Endsaldo"],
    ["Dernières opérations", "Latest transactions", "Ultime operazioni", "Últimas operaciones", "Letzte Buchungen"],
    ["Prix de vente corrigé", "Sale price fixed", "Prezzo di vendita corretto", "Precio de venta corregido", "Verkaufspreis korrigiert"],
    ["Offre aux favoris", "Offer to likers", "Offerta ai preferiti", "Oferta a favoritos", "Angebot an Favoriten"],
    ["Prix à revoir", "Review price", "Prezzo da rivedere", "Revisar precio", "Preis prüfen"],
    ["Ne bouge plus", "Stalled", "Ferma", "Estancada", "Stagniert"],
    ["Nouvelle", "New", "Nuova", "Nueva", "Neu"],
    ["Beaucoup de favoris : envoie une offre aux personnes intéressées (sur Vinted).", "Lots of likes: send an offer to interested people (on Vinted).", "Molti preferiti: invia un'offerta alle persone interessate (su Vinted).", "Muchos favoritos: envía una oferta a los interesados (en Vinted).", "Viele Favoriten: Schicke den Interessenten ein Angebot (auf Vinted)."],
    ["Souvent vue, rarement mise en favori : le prix ou la première photo freine. Essaie {p}.", "Often viewed, rarely liked: the price or the first photo holds it back. Try {p}.", "Vista spesso, raramente nei preferiti: il prezzo o la prima foto frena. Prova {p}.", "Vista a menudo, pocas veces en favoritos: el precio o la primera foto frena. Prueba {p}.", "Oft angesehen, selten favorisiert: Preis oder erstes Foto bremsen. Versuche {p}."],
    ["Presque plus vue : baisse le prix (vers {p}) ou republie-la.", "Hardly viewed anymore: lower the price (to about {p}) or repost it.", "Quasi più vista: abbassa il prezzo (verso {p}) o ripubblicala.", "Casi no se ve: baja el precio (hacia {p}) o vuelve a publicarla.", "Kaum noch angesehen: Senke den Preis (auf etwa {p}) oder stelle sie neu ein."],
    ["{d} j en ligne", "{d} d online", "{d} g online", "{d} d en línea", "{d} T online"],
    ["{n} vue(s)", "{n} view(s)", "{n} visualizzazione/i", "{n} visita(s)", "{n} Aufruf(e)"],
    ["+{n} en 7 j", "+{n} in 7 d", "+{n} in 7 g", "+{n} en 7 d", "+{n} in 7 T"],
    ["Voir sur Vinted", "View on Vinted", "Vedi su Vinted", "Ver en Vinted", "Auf Vinted ansehen"],
    ["Pas encore d'annonce en ligne : synchronise ton dressing depuis l'extension.", "No listing online yet: sync your wardrobe from the extension.", "Nessun annuncio online: sincronizza il tuo guardaroba dall'estensione.", "Aún no hay anuncios en línea: sincroniza tu armario desde la extensión.", "Noch keine Anzeige online: Synchronisiere deinen Kleiderschrank über die Erweiterung."],
    ["{n} annonce(s) en ligne", "{n} listing(s) online", "{n} annuncio/i online", "{n} anuncio(s) en línea", "{n} Anzeige(n) online"],
    ["{n} vue(s) en 7 jours", "{n} view(s) in 7 days", "{n} visualizzazione/i in 7 giorni", "{n} visita(s) en 7 días", "{n} Aufruf(e) in 7 Tagen"],
    ["{n} à revoir", "{n} to review", "{n} da rivedere", "{n} por revisar", "{n} zu prüfen"],
    ["Max conseille, c'est toi qui modifies sur Vinted.", "Max advises, you make the changes on Vinted.", "Max consiglia, sei tu a modificare su Vinted.", "Max aconseja, tú haces los cambios en Vinted.", "Max berät, du änderst selbst auf Vinted."],
    ["Suivi depuis le {d} : l'évolution sur 7 jours s'affichera après une semaine de synchros.", "Tracked since {d}: the 7-day trend will show after a week of syncs.", "Monitorato dal {d}: l'andamento su 7 giorni apparirà dopo una settimana di sincronizzazioni.", "Seguimiento desde el {d}: la evolución en 7 días aparecerá tras una semana de sincronizaciones.", "Verfolgt seit {d}: Der 7-Tage-Verlauf erscheint nach einer Woche Synchronisierung."],
    ["Synchronise ton dressing chaque jour (ou presque) : Max garde une mesure par jour et compare d'une semaine à l'autre.", "Sync your wardrobe every day (or nearly): Max keeps one reading per day and compares week to week.", "Sincronizza il guardaroba ogni giorno (o quasi): Max tiene una misura al giorno e confronta di settimana in settimana.", "Sincroniza tu armario cada día (o casi): Max guarda una medida al día y compara de una semana a otra.", "Synchronisiere deinen Kleiderschrank täglich (oder fast): Max speichert einen Wert pro Tag und vergleicht Woche für Woche."],
    ["À revoir", "To review", "Da rivedere", "Por revisar", "Zu prüfen"],
    ["Les autres annonces", "Other listings", "Gli altri annunci", "Los demás anuncios", "Weitere Anzeigen"],
    ["Association automatique", "Automatic matching", "Associazione automatica", "Asociación automática", "Automatische Zuordnung"],
    ["Quand une annonce Vinted correspond sans doute possible à une pièce de ton stock (même photo, ou même marque, même taille et prix proche), Max les relie tout seul. Tu peux défaire chaque association dans « À associer ».", "When a Vinted listing matches an item in your stock beyond doubt (same photo, or same brand, same size and similar price), Max links them by itself. You can undo each link in “To match”.", "Quando un annuncio Vinted corrisponde senza dubbio a un capo del tuo stock (stessa foto, o stessa marca, stessa taglia e prezzo vicino), Max li collega da solo. Puoi annullare ogni associazione in «Da associare».", "Cuando un anuncio de Vinted coincide sin duda con una prenda de tu stock (misma foto, o misma marca, misma talla y precio parecido), Max los vincula solo. Puedes deshacer cada vínculo en «Por asociar».", "Wenn eine Vinted-Anzeige zweifelsfrei zu einem Teil deines Bestands passt (gleiches Foto oder gleiche Marke, gleiche Größe und ähnlicher Preis), verknüpft Max sie selbst. Du kannst jede Zuordnung unter „Zuzuordnen“ rückgängig machen."],
    ["Associer automatiquement quand c'est sûr", "Match automatically when certain", "Associa automaticamente quando è sicuro", "Asociar automáticamente cuando es seguro", "Automatisch zuordnen, wenn sicher"],
    ["Recevoir tes e-mails Vinted", "Receive your Vinted emails", "Ricevi le tue e-mail Vinted", "Recibir tus correos de Vinted", "Deine Vinted-E-Mails empfangen"],
    ["Connecte d'abord l'extension (ou génère un jeton) : ton adresse Max est créée en même temps.", "Connect the extension first (or generate a token): your Max address is created at the same time.", "Collega prima l'estensione (o genera un token): il tuo indirizzo Max viene creato contemporaneamente.", "Conecta primero la extensión (o genera un token): tu dirección Max se crea al mismo tiempo.", "Verbinde zuerst die Erweiterung (oder erzeuge einen Token): Deine Max-Adresse wird gleichzeitig erstellt."],
    ["Gmail a envoyé sa demande : clique ici, puis sur « Confirmer ».", "Gmail sent its request: click here, then “Confirm”.", "Gmail ha inviato la richiesta: clicca qui, poi su «Conferma».", "Gmail ha enviado su solicitud: haz clic aquí y luego en «Confirmar».", "Gmail hat seine Anfrage gesendet: Klicke hier und dann auf „Bestätigen“."],
    ["saisis-le dans la page Transfert de Gmail.", "enter it on Gmail's Forwarding page.", "inseriscilo nella pagina Inoltro di Gmail.", "introdúcelo en la página Reenvío de Gmail.", "gib ihn auf der Weiterleitungsseite von Gmail ein."],
    ["La demande de confirmation de Gmail s'affichera ici quelques secondes après l'étape 2.", "Gmail's confirmation request will show here a few seconds after step 2.", "La richiesta di conferma di Gmail apparirà qui pochi secondi dopo il passaggio 2.", "La solicitud de confirmación de Gmail aparecerá aquí unos segundos después del paso 2.", "Die Bestätigungsanfrage von Gmail erscheint hier einige Sekunden nach Schritt 2."],
    ["Actualiser", "Refresh", "Aggiorna", "Actualizar", "Aktualisieren"],
    ["Transférés à ton adresse Max, tes e-mails Vinted mettent l'appli à jour toute seule : ventes, envois, offres, achats. 4 étapes, une seule fois.", "Forwarded to your Max address, your Vinted emails update the app by themselves: sales, shipments, offers, purchases. 4 steps, once.", "Inoltrate al tuo indirizzo Max, le tue e-mail Vinted aggiornano l'app da sole: vendite, spedizioni, offerte, acquisti. 4 passaggi, una sola volta.", "Reenviados a tu dirección Max, tus correos de Vinted actualizan la app solos: ventas, envíos, ofertas, compras. 4 pasos, una sola vez.", "An deine Max-Adresse weitergeleitet, aktualisieren deine Vinted-E-Mails die App von selbst: Verkäufe, Versand, Angebote, Käufe. 4 Schritte, nur einmal."],
    ["Copie ton adresse Max", "Copy your Max address", "Copia il tuo indirizzo Max", "Copia tu dirección Max", "Kopiere deine Max-Adresse"],
    ["Ajoute-la dans Gmail", "Add it in Gmail", "Aggiungilo in Gmail", "Añádela en Gmail", "Füge sie in Gmail hinzu"],
    ["Sur la page Transfert de Gmail : « Ajouter une adresse de transfert », colle l'adresse, puis « Suivant » et « Continuer ».", "On Gmail's Forwarding page: “Add a forwarding address”, paste the address, then “Next” and “Proceed”.", "Nella pagina Inoltro di Gmail: «Aggiungi un indirizzo di inoltro», incolla l'indirizzo, poi «Avanti» e «Procedi».", "En la página Reenvío de Gmail: «Añadir una dirección de reenvío», pega la dirección y luego «Siguiente» y «Continuar».", "Auf der Weiterleitungsseite von Gmail: „Weiterleitungsadresse hinzufügen“, Adresse einfügen, dann „Weiter“ und „Fortfahren“."],
    ["Ouvrir Gmail › Transfert", "Open Gmail › Forwarding", "Apri Gmail › Inoltro", "Abrir Gmail › Reenvío", "Gmail › Weiterleitung öffnen"],
    ["Confirme le transfert", "Confirm the forwarding", "Conferma l'inoltro", "Confirma el reenvío", "Bestätige die Weiterleitung"],
    ["Importe le filtre Vinted", "Import the Vinted filter", "Importa il filtro Vinted", "Importa el filtro de Vinted", "Importiere den Vinted-Filter"],
    ["Télécharge le filtre préparé par Max. Sur la page Filtres de Gmail : « Importer des filtres », choisis le fichier, « Ouvrir le fichier », puis « Créer des filtres ». Seuls les e-mails de Vinted seront transférés.", "Download the filter prepared by Max. On Gmail's Filters page: “Import filters”, choose the file, “Open file”, then “Create filters”. Only Vinted emails will be forwarded.", "Scarica il filtro preparato da Max. Nella pagina Filtri di Gmail: «Importa filtri», scegli il file, «Apri file», poi «Crea filtri». Saranno inoltrate solo le e-mail di Vinted.", "Descarga el filtro preparado por Max. En la página Filtros de Gmail: «Importar filtros», elige el archivo, «Abrir archivo» y luego «Crear filtros». Solo se reenviarán los correos de Vinted.", "Lade den von Max vorbereiteten Filter herunter. Auf der Filterseite von Gmail: „Filter importieren“, Datei wählen, „Datei öffnen“, dann „Filter erstellen“. Nur Vinted-E-Mails werden weitergeleitet."],
    ["Télécharger le filtre", "Download the filter", "Scarica il filtro", "Descargar el filtro", "Filter herunterladen"],
    ["Ouvrir Gmail › Filtres", "Open Gmail › Filters", "Apri Gmail › Filtri", "Abrir Gmail › Filtros", "Gmail › Filter öffnen"],
    ["C'est en place : dernier e-mail Vinted reçu le {d}.", "All set: last Vinted email received on {d}.", "Tutto pronto: ultima e-mail Vinted ricevuta il {d}.", "Listo: último correo de Vinted recibido el {d}.", "Eingerichtet: letzte Vinted-E-Mail empfangen am {d}."],
    ["Dès le prochain e-mail de Vinted, Max se mettra à jour et les étapes passeront au vert.", "With the next Vinted email, Max will update and the steps will turn green.", "Alla prossima e-mail di Vinted, Max si aggiornerà e i passaggi diventeranno verdi.", "Con el próximo correo de Vinted, Max se actualizará y los pasos se pondrán en verde.", "Mit der nächsten Vinted-E-Mail aktualisiert sich Max und die Schritte werden grün."],
    ["Tu n'utilises pas Gmail ?", "Not using Gmail?", "Non usi Gmail?", "¿No usas Gmail?", "Kein Gmail?"],
    ["Outlook / Hotmail : Paramètres › Courrier › Règles › Ajouter une règle : « De » contient vinted, action « Transférer à » ton adresse Max.", "Outlook / Hotmail: Settings › Mail › Rules › Add a rule: “From” contains vinted, action “Forward to” your Max address.", "Outlook / Hotmail: Impostazioni › Posta › Regole › Aggiungi regola: «Da» contiene vinted, azione «Inoltra a» il tuo indirizzo Max.", "Outlook / Hotmail: Configuración › Correo › Reglas › Agregar regla: «De» contiene vinted, acción «Reenviar a» tu dirección Max.", "Outlook / Hotmail: Einstellungen › E-Mail › Regeln › Regel hinzufügen: „Von“ enthält vinted, Aktion „Weiterleiten an“ deine Max-Adresse."],
    ["Yahoo, iCloud, Orange… : crée une règle de transfert avec les mêmes critères.", "Yahoo, iCloud, Orange…: create a forwarding rule with the same criteria.", "Yahoo, iCloud, Orange…: crea una regola di inoltro con gli stessi criteri.", "Yahoo, iCloud, Orange…: crea una regla de reenvío con los mismos criterios.", "Yahoo, iCloud, Orange…: Erstelle eine Weiterleitungsregel mit denselben Kriterien."],
    ["Filtre téléchargé : importe-le dans Gmail › Filtres.", "Filter downloaded: import it in Gmail › Filters.", "Filtro scaricato: importalo in Gmail › Filtri.", "Filtro descargado: impórtalo en Gmail › Filtros.", "Filter heruntergeladen: Importiere ihn in Gmail › Filter."],
    ["{n} annonce(s) Vinted associée(s) automatiquement", "{n} Vinted listing(s) matched automatically", "{n} annuncio/i Vinted associato/i automaticamente", "{n} anuncio(s) de Vinted asociado(s) automáticamente", "{n} Vinted-Anzeige(n) automatisch zugeordnet"],
    ["Impossible de défaire : {e}", "Cannot undo: {e}", "Impossibile annullare: {e}", "No se puede deshacer: {e}", "Rückgängig nicht möglich: {e}"],
    ["Association défaite", "Link undone", "Associazione annullata", "Vínculo deshecho", "Zuordnung rückgängig gemacht"],
    ["Associées automatiquement", "Matched automatically", "Associati automaticamente", "Asociados automáticamente", "Automatisch zugeordnet"],
    ["Vérifie d'un coup d'œil ; « Défaire » remet tout comme avant.", "Check at a glance; “Undo” puts everything back.", "Controlla a colpo d'occhio; «Annulla» rimette tutto com'era.", "Revisa de un vistazo; «Deshacer» lo deja todo como antes.", "Kurz prüfen; „Rückgängig“ stellt alles wieder her."],
    ["même photo", "same photo", "stessa foto", "misma foto", "gleiches Foto"],
    ["marque, taille et prix", "brand, size and price", "marca, taglia e prezzo", "marca, talla y precio", "Marke, Größe und Preis"],
    ["passée en « Vendu »", "marked “Sold”", "segnato «Venduto»", "marcada «Vendida»", "als „Verkauft“ markiert"],
    ["Défaire", "Undo", "Annulla", "Deshacer", "Rückgängig"],
    ["Relie chaque annonce Vinted à sa pièce dans Max. Quand ce n'est pas sûr, Max propose et tu confirmes.", "Link each Vinted listing to its item in Max. When it isn't certain, Max suggests and you confirm.", "Collega ogni annuncio Vinted al suo capo in Max. Quando non è sicuro, Max propone e tu confermi.", "Vincula cada anuncio de Vinted con su prenda en Max. Cuando no es seguro, Max propone y tú confirmas.", "Verknüpfe jede Vinted-Anzeige mit ihrem Teil in Max. Wenn es nicht sicher ist, schlägt Max vor und du bestätigst."],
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
    ["Sur Vinted", "On Vinted", "Su Vinted", "En Vinted", "Auf Vinted"], ["Vues", "Views", "Visualizzazioni", "Visitas", "Aufrufe"], ["Favoris", "Favourites", "Preferiti", "Favoritos", "Favoriten"], ["Offres", "Offers", "Offerte", "Ofertas", "Angebote"], ["Messages", "Messages", "Messaggi", "Mensajes", "Nachrichten"],
    ["Dernière offre : {p}", "Latest offer: {p}", "Ultima offerta: {p}", "Última oferta: {p}", "Letztes Angebot: {p}"],
    ["Les vues arrivent à la prochaine synchro de l'extension.", "Views arrive with the next extension sync.", "Le visualizzazioni arrivano alla prossima sincronizzazione dell'estensione.", "Las visitas llegan con la próxima sincronización de la extensión.", "Aufrufe kommen mit der nächsten Synchronisierung der Erweiterung."],
    ["Vendue", "Sold", "Venduto", "Vendida", "Verkauft"], ["Bordereau créé", "Label created", "Etichetta creata", "Etiqueta creada", "Etikett erstellt"], ["Colis déposé", "Parcel dropped off", "Pacco consegnato", "Paquete depositado", "Paket abgegeben"], ["En attente du retrait par l'acheteur", "Waiting for buyer pickup", "In attesa del ritiro dell'acquirente", "Esperando la recogida del comprador", "Wartet auf Abholung durch den Käufer"], ["Transaction finalisée", "Transaction completed", "Transazione conclusa", "Transacción finalizada", "Transaktion abgeschlossen"],
    ["Vente", "Sale", "Vendita", "Venta", "Verkauf"], ["Bordereau", "Label", "Etichetta", "Etiqueta", "Etikett"], ["Commande mise à jour", "Order updated", "Ordine aggiornato", "Pedido actualizado", "Bestellung aktualisiert"], ["Offre", "Offer", "Offerta", "Oferta", "Angebot"], ["Favori", "Favourite", "Preferito", "Favorito", "Favorit"], ["Message", "Message", "Messaggio", "Mensaje", "Nachricht"], ["Achat à retirer", "Purchase to pick up", "Acquisto da ritirare", "Compra por recoger", "Kauf abzuholen"], ["Virement vers ta banque", "Transfer to your bank", "Bonifico verso la tua banca", "Transferencia a tu banco", "Überweisung auf dein Konto"], ["montant non indiqué", "amount not shown", "importo non indicato", "importe no indicado", "Betrag nicht angegeben"],["Avertissement", "Warning", "Avviso", "Aviso", "Warnung"],
    ["Ventes en cours", "Sales in progress", "Vendite in corso", "Ventas en curso", "Laufende Verkäufe"], ["À expédier avant le {d}", "Ship before {d}", "Da spedire entro il {d}", "Enviar antes del {d}", "Versenden vor {d}"], ["pièce déjà vendue : rien n'a été écrasé", "piece already sold: nothing was overwritten", "pezzo già venduto: nulla è stato sovrascritto", "pieza ya vendida: no se ha sobrescrito nada", "Teil bereits verkauft: nichts überschrieben"], ["pièce introuvable", "piece not found", "pezzo non trovato", "pieza no encontrada", "Teil nicht gefunden"], ["non authentifié, sans effet", "not authenticated, no effect", "non autenticato, senza effetto", "no autenticado, sin efecto", "nicht authentifiziert, ohne Wirkung"],
    ["Derniers événements", "Latest events", "Ultimi eventi", "Últimos eventos", "Letzte Ereignisse"], ["Aucun e-mail Vinted reçu pour l'instant.", "No Vinted e-mail received yet.", "Nessuna e-mail Vinted ricevuta per ora.", "Ningún correo de Vinted recibido por ahora.", "Noch keine Vinted-E-Mail erhalten."], ["Aucun colis à retirer.", "No parcel to pick up.", "Nessun pacco da ritirare.", "Ningún paquete por recoger.", "Kein Paket abzuholen."], ["Colis", "Parcel", "Pacco", "Paquete", "Paket"], ["À retirer avant le {d}", "Pick up before {d}", "Da ritirare entro il {d}", "Recoger antes del {d}", "Abholen vor {d}"], ["Retiré", "Picked up", "Ritirato", "Recogido", "Abgeholt"],
    ["{n} offre(s)", "{n} offer(s)", "{n} offerta/e", "{n} oferta(s)", "{n} Angebot(e)"], ["{n} favori(s)", "{n} favourite(s)", "{n} preferito/i", "{n} favorito(s)", "{n} Favorit(en)"], ["{n} message(s)", "{n} message(s)", "{n} messaggio/i", "{n} mensaje(s)", "{n} Nachricht(en)"], ["Copié", "Copied", "Copiato", "Copiado", "Kopiert"], ["Sélectionné : copie-le", "Selected: copy it", "Selezionato: copialo", "Seleccionado: cópialo", "Markiert: kopiere es"],
    ["Génération impossible : {e}", "Cannot generate: {e}", "Generazione impossibile: {e}", "Generación imposible: {e}", "Erzeugen nicht möglich: {e}"], ["Entre 1 et 120 mois", "Between 1 and 120 months", "Tra 1 e 120 mesi", "Entre 1 y 120 meses", "Zwischen 1 und 120 Monaten"], ["Durée enregistrée", "Period saved", "Durata salvata", "Plazo guardado", "Dauer gespeichert"], ["Pièce introuvable", "Piece not found", "Pezzo non trovato", "Pieza no encontrada", "Teil nicht gefunden"], ["Cette pièce est déjà liée à une autre annonce", "This piece is already linked to another listing", "Questo pezzo è già collegato a un altro annuncio", "Esta pieza ya está vinculada a otro anuncio", "Dieses Teil ist bereits mit einer anderen Anzeige verknüpft"],
    ["Association impossible : {e}", "Cannot link: {e}", "Collegamento impossibile: {e}", "Asociación imposible: {e}", "Verknüpfung nicht möglich: {e}"], ["Associée. La pièce était déjà vendue : rien n'a été écrasé.", "Linked. The piece was already sold: nothing was overwritten.", "Collegato. Il pezzo era già venduto: nulla è stato sovrascritto.", "Asociada. La pieza ya estaba vendida: no se ha sobrescrito nada.", "Verknüpft. Das Teil war bereits verkauft: nichts überschrieben."], ["Associée : pièce passée en « Vendu »", "Linked: piece marked “Sold”", "Collegato: pezzo segnato «Venduto»", "Asociada: pieza marcada «Vendida»", "Verknüpft: Teil als „Verkauft“ markiert"], ["Associée", "Linked", "Collegato", "Asociada", "Verknüpft"]].forEach(a => K(...a));
  [["Le code de la pièce dans le titre", "The item code in the title", "Il codice del capo nel titolo", "El código de la prenda en el título", "Der Artikelcode im Titel"],
    ["Sans l'extension, termine tes titres Vinted par le code de la pièce (par exemple « Pull Nike - Taille M · {c} »). À chaque vente, l'e-mail de Vinted reprend le titre : l'appli reconnaît la pièce et la passe en « Vendu » quand la transaction est finalisée. Le titre proposé par l'appli l'ajoute déjà.", "Without the extension, end your Vinted titles with the item code (for example “Nike jumper - Size M · {c}”). With each sale, Vinted's e-mail repeats the title: the app recognises the item and marks it “Sold” when the transaction is completed. The title suggested by the app already adds it.", "Senza l'estensione, termina i titoli Vinted con il codice del capo (ad esempio «Maglione Nike - Taglia M · {c}»). A ogni vendita, l'e-mail di Vinted riprende il titolo: l'app riconosce il capo e lo segna «Venduto» quando la transazione è conclusa. Il titolo proposto dall'app lo aggiunge già.", "Sin la extensión, termina tus títulos de Vinted con el código de la prenda (por ejemplo «Jersey Nike - Talla M · {c}»). En cada venta, el correo de Vinted repite el título: la app reconoce la prenda y la marca «Vendida» cuando la transacción se finaliza. El título propuesto por la app ya lo añade.", "Ohne die Erweiterung beende deine Vinted-Titel mit dem Artikelcode (zum Beispiel „Nike Pullover - Größe M · {c}“). Bei jedem Verkauf wiederholt die Vinted-E-Mail den Titel: Die App erkennt den Artikel und markiert ihn als „Verkauft“, sobald die Transaktion abgeschlossen ist. Der von der App vorgeschlagene Titel enthält ihn bereits."],
    ["Ventes Vinted à relier ({n})", "Vinted sales to link ({n})", "Vendite Vinted da collegare ({n})", "Ventas de Vinted por vincular ({n})", "Vinted-Verkäufe zuzuordnen ({n})"],
    ["Ces ventes sont arrivées par e-mail sans que l'appli sache de quelle pièce il s'agit. Vérifie la pièce proposée puis confirme : elle passe en « Vendu ». Astuce : termine tes titres Vinted par le code de la pièce, l'appli s'en chargera toute seule.", "These sales arrived by e-mail without the app knowing which item they are. Check the suggested item, then confirm: it is marked “Sold”. Tip: end your Vinted titles with the item code and the app will handle it by itself.", "Queste vendite sono arrivate via e-mail senza che l'app sappia di quale capo si tratti. Verifica il capo proposto e conferma: passa a «Venduto». Consiglio: termina i titoli Vinted con il codice del capo, l'app se ne occuperà da sola.", "Estas ventas llegaron por correo sin que la app sepa de qué prenda se trata. Comprueba la prenda propuesta y confirma: pasa a «Vendida». Consejo: termina tus títulos de Vinted con el código de la prenda y la app lo hará sola.", "Diese Verkäufe kamen per E-Mail, ohne dass die App weiß, um welchen Artikel es geht. Prüfe den vorgeschlagenen Artikel und bestätige: Er wird „Verkauft“. Tipp: Beende deine Vinted-Titel mit dem Artikelcode, dann erledigt die App das selbst."],
    ["Article", "Item", "Articolo", "Artículo", "Artikel"],
    ["Vendue le {d}", "Sold on {d}", "Venduto il {d}", "Vendida el {d}", "Verkauft am {d}"],
    ["code {c} porté par plusieurs pièces", "code {c} used by several items", "codice {c} usato da più capi", "código {c} usado por varias prendas", "Code {c} von mehreren Artikeln verwendet"],
    ["Aucune pièce ressemblante trouvée. Saisis son code :", "No similar item found. Enter its code:", "Nessun capo simile trovato. Inserisci il codice:", "No se encontró ninguna prenda parecida. Introduce su código:", "Kein ähnlicher Artikel gefunden. Gib seinen Code ein:"],
    ["Recherche de la pièce…", "Looking for the item…", "Ricerca del capo…", "Buscando la prenda…", "Artikel wird gesucht…"],
    ["C'est cette pièce : vendue", "This is the item: sold", "È questo capo: venduto", "Es esta prenda: vendida", "Dieser Artikel: verkauft"],
    ["Cette pièce est déjà vendue : rien n'a été modifié.", "This item is already sold: nothing was changed.", "Questo capo è già venduto: nulla è stato modificato.", "Esta prenda ya está vendida: no se ha cambiado nada.", "Dieser Artikel ist bereits verkauft: nichts wurde geändert."],
    ["Pièce passée en « Vendu »", "Item marked “Sold”", "Capo segnato «Venduto»", "Prenda marcada «Vendida»", "Artikel als „Verkauft“ markiert"],
    ["{n} vente(s) Vinted à relier : Outils › Vinted › À associer", "{n} Vinted sale(s) to link: Tools › Vinted › To link", "{n} vendita/e Vinted da collegare: Strumenti › Vinted › Da collegare", "{n} venta(s) de Vinted por vincular: Herramientas › Vinted › Por asociar", "{n} Vinted-Verkauf/Verkäufe zuzuordnen: Werkzeuge › Vinted › Zuzuordnen"],
    ["pièce {c} reconnue par son code", "item {c} recognised by its code", "capo {c} riconosciuto dal codice", "prenda {c} reconocida por su código", "Artikel {c} am Code erkannt"]].forEach(a => K(...a));
}
