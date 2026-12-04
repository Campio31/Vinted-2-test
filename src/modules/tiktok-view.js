import { app } from '../state.js';
import { $, esc, eur } from './core.js';
import { TI, TOOLS, sheetHead, showSheet } from './tools-index.js';
import * as K from './tiktok-core.js';
import * as C from './live-core.js';
import { hashBlob } from './photo-hash.js';

/* ---------- Synchro TikTok Live : écran ---------- */
/* Produits lus par l'extension dans la Console LIVE (table tiktok_produits, RLS : chacun ne voit que les siens). Ici on relie chaque produit
   à une pièce (cas A) ou à un ballot (cas B) ; l'extension affiche alors le prix d'achat ou le coût moyen à côté du produit.
   L'appli n'écrit que le lien (piece_id, ballot_ref) ; un nouveau ballot (prix + nombre de pièces) est créé dans le Live connecté. */
TOOLS.splice(Math.max(0, TOOLS.findIndex(x => x.k === 'rappels')), 0,
  { k: 'tiktok', t: 'TikTok Live', d: 'Le prix d\'achat de chaque produit affiché dans ta Console LIVE TikTok', i: TI('<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.5 2.5 2.5 4 5 4"/>') });
const openTool0 = app.openTool; app.openTool = k => (k === 'tiktok' ? openTiktok() : openTool0(k));

let tab = 'relier', rows = [], err = '', busy = false, jeton = '', at = 0, sugg = {};
const ready = () => !!(app.cloud && app.sb && app.user);
const live = () => (app.cfg.liveco && app.cfg.liveco.v ? app.cfg.liveco : C.emptyState());
const money = v => (v == null ? '—' : eur(Number(v)));
const pieceLabel = p => [p.code, p.marque, p.sub || p.cat, p.taille].filter(Boolean).join(' · ');
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein */ } } };

async function load() {
  const r = await app.sb.from('tiktok_produits').select('*').order('last_seen_at', { ascending: false }).limit(5000);
  if (r.error) throw r.error; rows = r.data || []; at = Date.now();
  try { if (app.autoStk) app.autoStk(rows.filter(x => x.piece_id).map(x => ({ id: x.piece_id, src: 'tiktok' }))); } catch (e) { /* jamais bloquant */ }
}
/** Empreintes des photos des pièces libres (gardées sur l'appareil, partagées avec la synchro Vinted) : au plus 60 calculées par ouverture. */
async function suggestions() {
  const linked = new Set(rows.map(x => x.piece_id).filter(Boolean)), known = LS.get('vtPhH', {}), todo = K.piecesToHash(rows, app.P, linked, known).slice(0, 60);
  if (todo.length) {
    const P = await import('./photos.js');
    for (const p of todo) {
      try { let b = await P.phBlob(p.photo); if (!b && app.online !== false) { const r = await app.sb.storage.from('photos').download(app.user.id + '/' + p.photo + '.jpg'); b = r && r.data; } known[p.photo] = b ? await hashBlob(b) : ''; }
      catch (e) { known[p.photo] = ''; }
    }
    LS.set('vtPhH', known);
  }
  const H = {}; app.P.forEach(p => { if (p.photo && known[p.photo]) H[p.id] = known[p.photo]; });
  sugg = K.photoSuggestions(rows, app.P, H, linked);
}

export async function openTiktok(t0) {
  if (t0) tab = t0;
  if (!ready()) { showSheet(sheetHead(t('TikTok Live')) + `<div class="empty">${t('Connecte-toi à ton compte Max (Réglages) pour utiliser la synchro TikTok Live : elle passe par le serveur.')}</div>`); return; }
  render(true);
  try { await load(); err = ''; await suggestions().catch(() => {}); } catch (e) { err = t('Lecture impossible : {e}', { e: e && e.message || '' }); }
  render();
}
/* Les produits arrivent quand la Console LIVE est ouverte : l'écran se met à jour seul (toutes les 15 s, écran ouvert et visible),
   sans jamais effacer une saisie en cours (code tapé, ballot choisi, champ actif). */
const sig = () => rows.map(r => r.product_id + r.last_seen_at + (r.piece_id || '') + (r.ballot_ref || '')).join('|');
const editing = () => { const c = $('shc'); if (!c) return true; if (c.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return true;
  return [...c.querySelectorAll('input,select')].some(x => x.value && !x.readOnly); };
export async function refreshTiktok(force) {
  if (!ready() || busy) return false; const before = sig();
  try { await load(); } catch (e) { return false; }
  if (sig() === before && !force) return false;
  await suggestions().catch(() => {}); if (!force && editing()) return false; render(); return true;
}
const onScreen = () => { const s = $('sheet'), c = $('shc'); return !!(s && !s.hidden && c && c.querySelector('[data-tt]')); };
if (typeof window !== 'undefined') setInterval(() => { if (onScreen() && !document.hidden) refreshTiktok().catch(() => {}); }, 15000);

const active = () => rows.filter(r => !r.missing);
const toLink = () => active().filter(r => !r.piece_id && !r.ballot_ref);
function render(loading) {
  const T = [['relier', 'À relier'], ['relies', 'Reliés'], ['ballots', 'Ballots'], ['reglages', 'Réglages']], n = toLink().length;
  const tabs = `<div class="chips" style="margin-bottom:12px">${T.map(([k, l]) => `<button type="button" class="chip${tab === k ? ' on' : ''}" data-tt="tab" data-v="${k}">${t(l)}${k === 'relier' && n ? ' · ' + n : ''}</button>`).join('')}<button type="button" class="chip" data-tt="refresh" title="${t('Rafraîchir')}">↻</button></div>`;
  const body = loading && !at ? `<div class="hint">${t('Chargement…')}</div>` : tab === 'reglages' ? reglagesHTML() : tab === 'ballots' ? ballotsHTML() : listHTML(tab === 'relier' ? toLink() : active().filter(r => r.piece_id || r.ballot_ref), tab === 'relier');
  showSheet(sheetHead(t('TikTok Live')) + tabs + (err ? `<div class="hint" style="color:var(--red);margin-bottom:8px">${esc(err)}</div>` : '') + body);
  $('shc').onclick = onClick;
}

function ballotSelect(r) {
  const B = K.ballotOptions(app.P, live());
  return `<select data-bsel="${esc(r.product_id)}" style="flex:1;min-width:0"><option value="">${t('Relier à un ballot…')}</option>${B.map(b => `<option value="${esc(b.ref)}">${esc(b.label)} · ${b.unit != null ? money(b.unit) + ' ' + t('/ pièce') : t('nombre de pièces inconnu')}</option>`).join('')}</select>`;
}
function linkedText(r) {
  const c = K.productCost(r, app.P, live());
  if (c.missing) return `<span style="color:var(--red)">${t(c.kind === 'piece' ? 'Pièce introuvable' : 'Ballot introuvable')}</span>`;
  const m = c.margin != null ? ' · ' + t('marge ≈ {m}', { m: money(c.margin) }) : '';
  if (c.kind === 'piece') return `${esc(pieceLabel(c.piece))} · ${c.cost != null ? t('achat {a}', { a: money(c.cost) }) : t('prix d\'achat non renseigné')}${m}${c.sold ? ' · ' + t('déjà vendue') : ''}`;
  return `${t('Ballot « {b} »', { b: esc(c.ballot.label) })} · ${c.cost != null ? money(c.cost) + ' ' + t('/ pièce') : t('nombre de pièces inconnu')}${m}`;
}
function listHTML(L, unlinked) {
  if (!rows.length) return `<div class="empty">${t('Aucun produit reçu pour l\'instant. Installe l\'extension « Max – Synchro TikTok Live », connecte-la (onglet Réglages), puis ouvre ta Console LIVE de TikTok Shop.')}</div>`;
  if (!L.length) return `<div class="empty">${t(unlinked ? 'Tous tes produits sont reliés.' : 'Aucun produit relié pour l\'instant.')}</div>`;
  const free = app.P.filter(K.freePiece), dl = `<datalist id="tt_codes">${free.slice(0, 3000).map(p => `<option value="${esc(p.code || p.id)}">${esc(pieceLabel(p))}</option>`).join('')}</datalist>`;
  return (unlinked ? `<div class="hint" style="margin-bottom:8px">${t('Un produit = une pièce : tape le code de la pièce. Un produit vendu par lot : choisis son ballot.')}</div>` + dl : '') + L.map(r => {
    const s = unlinked && sugg[r.product_id] && app.P.find(p => p.id === sugg[r.product_id]);
    const head = `<div style="display:flex;gap:10px;align-items:center">${r.photo ? `<img src="${esc(r.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:48px;height:48px;object-fit:cover;border-radius:6px;flex:none">` : ''}<div style="min-width:0;flex:1"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.title || r.product_id)}</div><div class="hint" style="margin:0">${money(r.price)}${r.stock != null ? ' · ' + t('stock {n}', { n: r.stock }) : ''}</div></div></div>`;
    if (!unlinked) return `<div class="card">${head}<div style="display:flex;gap:8px;align-items:center;margin-top:8px"><div style="flex:1;font-size:14px">${linkedText(r)}</div><button type="button" class="btn sm sec" data-tt="unlink" data-v="${esc(r.product_id)}" style="width:auto">${t('Délier')}</button></div></div>`;
    return `<div class="card">${head}${s ? `<div style="display:flex;gap:8px;align-items:center;margin-top:8px;padding:6px 8px;border-radius:8px;background:var(--soft)"><div style="flex:1;font-size:14px">${t('Même photo que {p}', { p: esc(pieceLabel(s)) })}</div><button type="button" class="btn sm mint" data-tt="sugg" data-v="${esc(r.product_id)}" style="width:auto">${t('Relier')}</button></div>` : ''}
      <div style="display:flex;gap:8px;margin-top:8px"><input data-code="${esc(r.product_id)}" list="tt_codes" placeholder="${t('Code de la pièce')}" style="flex:1;min-width:0"><button type="button" class="btn sm" data-tt="piece" data-v="${esc(r.product_id)}" style="width:auto">${t('Relier')}</button></div>
      <div style="display:flex;gap:8px;margin-top:6px">${ballotSelect(r)}<button type="button" class="btn sm sec" data-tt="ballot" data-v="${esc(r.product_id)}" style="width:auto">${t('Relier')}</button></div></div>`;
  }).join('');
}
function ballotsHTML() {
  const B = K.ballotOptions(app.P, live()), used = ref => active().filter(r => r.ballot_ref === ref).length;
  return `<div class="card"><h3>${t('Nouveau ballot')}</h3><div class="hint">${t('Pour tes produits génériques vendus par lot : indique le prix payé et le nombre de pièces, Max calcule le coût de chaque pièce.')}</div>
    <input id="tt_bl" placeholder="${t('Nom du ballot')}" style="margin-top:8px"><div style="display:flex;gap:8px;margin-top:6px"><input id="tt_bp" inputmode="decimal" placeholder="${t('Prix total (€)')}" style="flex:1;min-width:0"><input id="tt_bn" inputmode="numeric" placeholder="${t('Nombre de pièces')}" style="flex:1;min-width:0"></div>
    <button type="button" class="btn" data-tt="newb" style="margin-top:8px">${t('Créer le ballot')}</button></div>` +
    (B.length ? B.map(b => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(b.label)}</b><small class="tag x">${t(b.src === 'live' ? 'Live connecté' : 'fiches')}</small></div><div class="hint" style="margin:4px 0 0">${t('{c} pour {n} · {u} / pièce', { c: money(b.cost), n: b.n != null ? t('{n} pièce(s)', { n: b.n }) : t('nombre de pièces inconnu'), u: money(b.unit) })}${b.reste != null ? ' · ' + (b.reste > 0 ? t('reste {r} à récupérer', { r: money(b.reste) }) : t('rentabilisé')) : ''} · ${t('{n} produit(s) TikTok relié(s)', { n: used(b.ref) })}</div></div>`).join('') : `<div class="empty">${t('Aucun ballot pour l\'instant.')}</div>`);
}
const extVersion = (d = document) => (d.documentElement.dataset && d.documentElement.dataset.maxTiktokExt) || '';
export const ttSyncUrl = (cfg = window.STOCK_CONFIG || {}) => (cfg.supabaseUrl ? String(cfg.supabaseUrl).replace(/\/+$/, '') + '/functions/v1/vinted-sync' : '');
function reglagesHTML() {
  const v = extVersion(), last = rows.reduce((a, r) => (r.last_seen_at > a ? r.last_seen_at : a), '');
  return `<div class="card"><h3>${t('Extension')}</h3><div class="hint">${v ? t('Extension TikTok installée (version {v}).', { v: esc(v) }) : t('Extension « Max – Synchro TikTok Live » non détectée sur cette page.')}</div>
    <div class="hint">${t('Le jeton est le même que celui de la synchro Vinted : connecter l\'une connecte aussi l\'autre si elle est installée.')}</div>
    <button type="button" class="btn" data-tt="pair" ${busy ? 'disabled' : ''} style="margin-top:8px">${t('Connecter l\'extension')}</button>
    ${jeton ? `<div class="hint" style="margin-top:8px">${t('Jeton à coller dans l\'extension (Réglages avancés) :')}</div><input id="tt_tok" readonly value="${esc(jeton)}">` : ''}</div>
    <div class="card"><h3>${t('Dernière lecture')}</h3><div class="hint">${last ? t('{n} produit(s) reçus, dernier envoi le {d}.', { n: active().length, d: new Date(last).toLocaleString() }) : t('Aucun produit reçu pour l\'instant.')}</div>
    <div class="hint">${t('L\'extension lit seulement la liste de produits que ta Console LIVE affiche déjà. Elle ne clique et ne modifie rien sur TikTok. Les prix d\'achat ne s\'affichent que sur ton ordinateur ; bouton « Masquer » si tu partages l\'écran.')}</div></div>`;
}

/** Connexion en un clic : même message que la synchro Vinted (les deux extensions reçoivent le jeton), réponse attendue de l'extension TikTok. */
export function pairTiktok(token, apiUrl, w = window, ms = 3000) {
  return new Promise(ok => {
    let tm = 0; const on = e => { const d = e.data; if ((e.source === w || e.source == null) && d && d.source === 'max-tiktok-ext' && d.type === 'MAX_TIKTOK_PAIRED') done(!!d.ok); };
    const done = v => { w.removeEventListener('message', on); clearTimeout(tm); ok(v); };
    tm = setTimeout(() => done(false), ms); w.addEventListener('message', on);
    w.postMessage({ source: 'max-app', type: 'MAX_VINTED_PAIR', token, apiUrl }, w.location.origin);
  });
}

async function setLink(pid, patch) {
  const r = await app.sb.from('tiktok_produits').update(Object.assign({ piece_id: null, ballot_ref: null, lien_at: new Date().toISOString() }, patch)).eq('product_id', pid);
  if (r.error) { err = t('Enregistrement impossible : {e}', { e: r.error.message }); return render(); }
  rows.forEach(x => { if (x.product_id === pid) Object.assign(x, { piece_id: null, ballot_ref: null }, patch); });
  err = ''; app.toast(t(patch.piece_id || patch.ballot_ref ? 'Relié : le prix s\'affichera dans ta Console LIVE' : 'Lien retiré')); render();
}
async function onClick(e) {
  const b = e.target.closest('[data-tt]'); if (!b) return; const a = b.dataset.tt, v = b.dataset.v;
  if (a === 'tab') { tab = v; render(); return refreshTiktok().catch(() => {}); }
  if (a === 'refresh') { await refreshTiktok(true).catch(() => {}); app.toast(t('{n} produit(s) TikTok', { n: active().length })); return; }
  if (a === 'unlink') return setLink(v, {});
  if (a === 'sugg') { const id = sugg[v]; if (id) { delete sugg[v]; return setLink(v, { piece_id: id }); } return; }
  if (a === 'piece') {
    const inp = [...document.querySelectorAll('#shc [data-code]')].find(x => x.dataset.code === v), q = inp ? inp.value.trim() : '';
    const p = app.P.find(x => x.id === q || (x.code && String(x.code) === q)); if (!p) { app.toast(t('Pièce introuvable')); return; }
    if (rows.some(x => x.piece_id === p.id && x.product_id !== v && !x.missing)) { app.toast(t('Cette pièce est déjà reliée à un autre produit TikTok')); return; }
    return setLink(v, { piece_id: p.id });
  }
  if (a === 'ballot') { const sel = [...document.querySelectorAll('#shc [data-bsel]')].find(x => x.dataset.bsel === v); if (!sel || !sel.value) { app.toast(t('Choisis un ballot')); return; } return setLink(v, { ballot_ref: sel.value }); }
  if (a === 'newb') {
    const l = $('tt_bl').value, p = $('tt_bp').value, n = $('tt_bn').value, bad = K.checkNewBallot(l, p, n);
    if (bad) { app.toast(t(bad === 'nom' ? 'Donne un nom au ballot' : bad === 'prix' ? 'Prix du ballot invalide' : 'Nombre de pièces invalide')); return; }
    const r = C.addBallot(live(), { label: l.trim(), landedCost: String(p).trim(), knownUnits: Number(n), receivedAt: new Date().toISOString().slice(0, 10), at: new Date().toISOString() });
    app.setCfg({ liveco: r.state }); app.toast(t('Ballot créé')); return render();
  }
  if (a === 'pair') {
    busy = true; render(); const r = await app.sb.rpc('vinted_generer_jeton'); const row = !r.error && (Array.isArray(r.data) ? r.data[0] : r.data);
    if (!row || !row.jeton) { busy = false; err = t('Génération impossible : {e}', { e: r.error ? r.error.message : '' }); return render(); }
    const ok = await pairTiktok(row.jeton, ttSyncUrl()); busy = false;
    if (ok) { jeton = ''; err = ''; app.toast(t('Extension connectée : ouvre ta Console LIVE de TikTok Shop.')); } else { jeton = row.jeton; err = t('L\'extension TikTok n\'a pas répondu. Si tu viens de l\'installer ou de la mettre à jour, recharge cette page (F5) et clique à nouveau ; sinon, colle ce jeton dans l\'extension.'); }
    return render();
  }
}
app.openTiktok = openTiktok;

/* ---------- traductions ---------- */
if (typeof window !== 'undefined' && window.K) {
  const K = window.K;
  [["TikTok Live", "TikTok Live", "TikTok Live", "TikTok Live", "TikTok Live"], ["Rafraîchir", "Refresh", "Aggiorna", "Actualizar", "Aktualisieren"],
    ["L'extension TikTok n'a pas répondu. Si tu viens de l'installer ou de la mettre à jour, recharge cette page (F5) et clique à nouveau ; sinon, colle ce jeton dans l'extension.", "The TikTok extension did not respond. If you just installed or updated it, reload this page (F5) and click again; otherwise paste this token into the extension.", "L'estensione TikTok non ha risposto. Se l'hai appena installata o aggiornata, ricarica questa pagina (F5) e clicca di nuovo; altrimenti incolla questo token nell'estensione.", "La extensión de TikTok no ha respondido. Si acabas de instalarla o actualizarla, recarga esta página (F5) y vuelve a hacer clic; si no, pega este token en la extensión.", "Die TikTok-Erweiterung hat nicht geantwortet. Wenn du sie gerade installiert oder aktualisiert hast, lade diese Seite neu (F5) und klicke erneut; sonst füge dieses Token in die Erweiterung ein."],
    ["{n} produit(s) TikTok", "{n} TikTok product(s)", "{n} prodotto/i TikTok", "{n} producto(s) de TikTok", "{n} TikTok-Produkt(e)"],
    ["Le prix d'achat de chaque produit affiché dans ta Console LIVE TikTok", "The purchase price of each product shown in your TikTok LIVE Console", "Il prezzo d'acquisto di ogni prodotto mostrato nella tua Console LIVE TikTok", "El precio de compra de cada producto en tu Consola LIVE de TikTok", "Der Einkaufspreis jedes Produkts in deiner TikTok LIVE-Konsole"],
    ["Connecte-toi à ton compte Max (Réglages) pour utiliser la synchro TikTok Live : elle passe par le serveur.", "Sign in to your Max account (Settings) to use TikTok Live sync: it goes through the server.", "Accedi al tuo account Max (Impostazioni) per usare la sincronizzazione TikTok Live: passa dal server.", "Inicia sesión en tu cuenta Max (Ajustes) para usar la sincronización TikTok Live: pasa por el servidor.", "Melde dich bei deinem Max-Konto an (Einstellungen), um die TikTok-Live-Synchronisierung zu nutzen: Sie läuft über den Server."],
    ["À relier", "To link", "Da collegare", "Por vincular", "Zu verknüpfen"], ["Reliés", "Linked", "Collegati", "Vinculados", "Verknüpft"], ["Ballots", "Bales", "Balle", "Lotes", "Ballen"],
    ["Relier à un ballot…", "Link to a bale…", "Collega a una balla…", "Vincular a un lote…", "Mit einem Ballen verknüpfen…"], ["/ pièce", "/ item", "/ pezzo", "/ pieza", "/ Teil"],
    ["nombre de pièces inconnu", "number of items unknown", "numero di pezzi sconosciuto", "número de piezas desconocido", "Anzahl der Teile unbekannt"], ["Ballot introuvable", "Bale not found", "Balla non trovata", "Lote no encontrado", "Ballen nicht gefunden"],
    ["marge ≈ {m}", "margin ≈ {m}", "margine ≈ {m}", "margen ≈ {m}", "Marge ≈ {m}"], ["achat {a}", "cost {a}", "acquisto {a}", "compra {a}", "Einkauf {a}"],
    ["prix d'achat non renseigné", "purchase price not set", "prezzo d'acquisto non indicato", "precio de compra no indicado", "Einkaufspreis nicht angegeben"], ["déjà vendue", "already sold", "già venduto", "ya vendida", "bereits verkauft"],
    ["Ballot « {b} »", "Bale “{b}”", "Balla «{b}»", "Lote «{b}»", "Ballen „{b}“"],
    ["Aucun produit reçu pour l'instant. Installe l'extension « Max – Synchro TikTok Live », connecte-la (onglet Réglages), puis ouvre ta Console LIVE de TikTok Shop.", "No products received yet. Install the “Max – TikTok Live Sync” extension, connect it (Settings tab), then open your TikTok Shop LIVE Console.", "Nessun prodotto ricevuto per ora. Installa l'estensione «Max – Synchro TikTok Live», collegala (scheda Impostazioni), poi apri la Console LIVE di TikTok Shop.", "Aún no se ha recibido ningún producto. Instala la extensión «Max – Synchro TikTok Live», conéctala (pestaña Ajustes) y abre tu Consola LIVE de TikTok Shop.", "Noch keine Produkte empfangen. Installiere die Erweiterung „Max – Synchro TikTok Live“, verbinde sie (Tab Einstellungen) und öffne deine TikTok Shop LIVE-Konsole."],
    ["Tous tes produits sont reliés.", "All your products are linked.", "Tutti i tuoi prodotti sono collegati.", "Todos tus productos están vinculados.", "Alle deine Produkte sind verknüpft."], ["Aucun produit relié pour l'instant.", "No linked products yet.", "Nessun prodotto collegato per ora.", "Aún no hay productos vinculados.", "Noch keine verknüpften Produkte."],
    ["Un produit = une pièce : tape le code de la pièce. Un produit vendu par lot : choisis son ballot.", "One product = one item: type the item code. A product sold by the lot: choose its bale.", "Un prodotto = un pezzo: digita il codice del pezzo. Un prodotto venduto a lotto: scegli la sua balla.", "Un producto = una pieza: escribe el código de la pieza. Un producto vendido por lote: elige su lote.", "Ein Produkt = ein Teil: Gib den Code des Teils ein. Ein Produkt aus einem Posten: Wähle seinen Ballen."],
    ["stock {n}", "stock {n}", "stock {n}", "stock {n}", "Bestand {n}"], ["Délier", "Unlink", "Scollega", "Desvincular", "Lösen"], ["Même photo que {p}", "Same photo as {p}", "Stessa foto di {p}", "Misma foto que {p}", "Gleiches Foto wie {p}"],
    ["Relier", "Link", "Collega", "Vincular", "Verknüpfen"], ["Code de la pièce", "Item code", "Codice del pezzo", "Código de la pieza", "Code des Teils"], ["Nouveau ballot", "New bale", "Nuova balla", "Nuevo lote", "Neuer Ballen"],
    ["Pour tes produits génériques vendus par lot : indique le prix payé et le nombre de pièces, Max calcule le coût de chaque pièce.", "For generic products sold by the lot: enter the price paid and the number of items, Max works out the cost of each item.", "Per i prodotti generici venduti a lotto: indica il prezzo pagato e il numero di pezzi, Max calcola il costo di ogni pezzo.", "Para tus productos genéricos vendidos por lote: indica el precio pagado y el número de piezas, Max calcula el coste de cada pieza.", "Für generische Produkte aus einem Posten: Gib den bezahlten Preis und die Anzahl der Teile an, Max berechnet die Kosten pro Teil."],
    ["Nom du ballot", "Bale name", "Nome della balla", "Nombre del lote", "Name des Ballens"], ["Prix total (€)", "Total price (€)", "Prezzo totale (€)", "Precio total (€)", "Gesamtpreis (€)"], ["Nombre de pièces", "Number of items", "Numero di pezzi", "Número de piezas", "Anzahl der Teile"],
    ["Créer le ballot", "Create the bale", "Crea la balla", "Crear el lote", "Ballen anlegen"], ["fiches", "items", "schede", "fichas", "Karten"], ["{c} pour {n} · {u} / pièce", "{c} for {n} · {u} / item", "{c} per {n} · {u} / pezzo", "{c} por {n} · {u} / pieza", "{c} für {n} · {u} / Teil"],
    ["{n} pièce(s)", "{n} item(s)", "{n} pezzo/i", "{n} pieza(s)", "{n} Teil(e)"], ["reste {r} à récupérer", "{r} left to recover", "restano {r} da recuperare", "quedan {r} por recuperar", "noch {r} zu decken"], ["rentabilisé", "paid off", "ripagata", "amortizado", "amortisiert"],
    ["{n} produit(s) TikTok relié(s)", "{n} TikTok product(s) linked", "{n} prodotto/i TikTok collegato/i", "{n} producto(s) TikTok vinculado(s)", "{n} TikTok-Produkt(e) verknüpft"], ["Aucun ballot pour l'instant.", "No bales yet.", "Nessuna balla per ora.", "Aún no hay lotes.", "Noch keine Ballen."],
    ["Extension", "Extension", "Estensione", "Extensión", "Erweiterung"], ["Extension TikTok installée (version {v}).", "TikTok extension installed (version {v}).", "Estensione TikTok installata (versione {v}).", "Extensión TikTok instalada (versión {v}).", "TikTok-Erweiterung installiert (Version {v})."],
    ["Extension « Max – Synchro TikTok Live » non détectée sur cette page.", "“Max – TikTok Live Sync” extension not detected on this page.", "Estensione «Max – Synchro TikTok Live» non rilevata su questa pagina.", "Extensión «Max – Synchro TikTok Live» no detectada en esta página.", "Erweiterung „Max – Synchro TikTok Live“ auf dieser Seite nicht erkannt."],
    ["Le jeton est le même que celui de la synchro Vinted : connecter l'une connecte aussi l'autre si elle est installée.", "The token is the same as for Vinted sync: connecting one also connects the other if it is installed.", "Il token è lo stesso della sincronizzazione Vinted: collegarne una collega anche l'altra, se installata.", "El token es el mismo que el de la sincronización Vinted: conectar una conecta también la otra si está instalada.", "Das Token ist dasselbe wie für die Vinted-Synchronisierung: Wenn du eine verbindest, wird auch die andere verbunden, falls installiert."],
    ["Jeton à coller dans l'extension (Réglages avancés) :", "Token to paste into the extension (Advanced settings):", "Token da incollare nell'estensione (Impostazioni avanzate):", "Token para pegar en la extensión (Ajustes avanzados):", "Token zum Einfügen in die Erweiterung (Erweiterte Einstellungen):"],
    ["Dernière lecture", "Last read", "Ultima lettura", "Última lectura", "Letztes Lesen"], ["{n} produit(s) reçus, dernier envoi le {d}.", "{n} product(s) received, last sent on {d}.", "{n} prodotto/i ricevuti, ultimo invio il {d}.", "{n} producto(s) recibidos, último envío el {d}.", "{n} Produkt(e) empfangen, zuletzt gesendet am {d}."],
    ["Aucun produit reçu pour l'instant.", "No products received yet.", "Nessun prodotto ricevuto per ora.", "Aún no se ha recibido ningún producto.", "Noch keine Produkte empfangen."],
    ["L'extension lit seulement la liste de produits que ta Console LIVE affiche déjà. Elle ne clique et ne modifie rien sur TikTok. Les prix d'achat ne s'affichent que sur ton ordinateur ; bouton « Masquer » si tu partages l'écran.", "The extension only reads the product list your LIVE Console already shows. It never clicks or changes anything on TikTok. Purchase prices only appear on your computer; use “Hide” if you share your screen.", "L'estensione legge solo l'elenco dei prodotti che la tua Console LIVE mostra già. Non clicca e non modifica nulla su TikTok. I prezzi d'acquisto appaiono solo sul tuo computer; pulsante «Nascondi» se condividi lo schermo.", "La extensión solo lee la lista de productos que tu Consola LIVE ya muestra. No hace clic ni modifica nada en TikTok. Los precios de compra solo se ven en tu ordenador; botón «Ocultar» si compartes la pantalla.", "Die Erweiterung liest nur die Produktliste, die deine LIVE-Konsole bereits anzeigt. Sie klickt nicht und ändert nichts auf TikTok. Einkaufspreise erscheinen nur auf deinem Computer; „Ausblenden“, wenn du den Bildschirm teilst."],
    ["Enregistrement impossible : {e}", "Cannot save: {e}", "Salvataggio impossibile: {e}", "No se puede guardar: {e}", "Speichern nicht möglich: {e}"], ["Relié : le prix s'affichera dans ta Console LIVE", "Linked: the price will show in your LIVE Console", "Collegato: il prezzo apparirà nella tua Console LIVE", "Vinculado: el precio aparecerá en tu Consola LIVE", "Verknüpft: Der Preis erscheint in deiner LIVE-Konsole"],
    ["Lien retiré", "Link removed", "Collegamento rimosso", "Vínculo eliminado", "Verknüpfung entfernt"], ["Cette pièce est déjà reliée à un autre produit TikTok", "This item is already linked to another TikTok product", "Questo pezzo è già collegato a un altro prodotto TikTok", "Esta pieza ya está vinculada a otro producto de TikTok", "Dieses Teil ist bereits mit einem anderen TikTok-Produkt verknüpft"],
    ["Choisis un ballot", "Choose a bale", "Scegli una balla", "Elige un lote", "Wähle einen Ballen"], ["Donne un nom au ballot", "Give the bale a name", "Dai un nome alla balla", "Ponle un nombre al lote", "Gib dem Ballen einen Namen"], ["Prix du ballot invalide", "Invalid bale price", "Prezzo della balla non valido", "Precio del lote no válido", "Ungültiger Ballenpreis"],
    ["Nombre de pièces invalide", "Invalid number of items", "Numero di pezzi non valido", "Número de piezas no válido", "Ungültige Anzahl der Teile"], ["Ballot créé", "Bale created", "Balla creata", "Lote creado", "Ballen angelegt"],
    ["Extension connectée : ouvre ta Console LIVE de TikTok Shop.", "Extension connected: open your TikTok Shop LIVE Console.", "Estensione collegata: apri la Console LIVE di TikTok Shop.", "Extensión conectada: abre tu Consola LIVE de TikTok Shop.", "Erweiterung verbunden: Öffne deine TikTok Shop LIVE-Konsole."]].forEach(a => K(...a));
}
