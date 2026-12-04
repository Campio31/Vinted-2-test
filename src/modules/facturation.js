import { app } from '../state.js';
import { $, esc, eur, fd, ok, pad, sold, title, today } from './core.js';
import { sheetHead, showSheet } from './tools-index.js';
import { copyText } from './listing.js';
import { MARK, pageCSS } from './report-kit.js';

/* ---------- v90 : factures ----------
   Quand l'option est cochée (Réglages, Factures), chaque vente reçoit une facture numérotée à la suite, sans trou, par année
   (2026-0001, 2026-0002…). La facture est enregistrée sur la vente (champ fac de la pièce : numéro, date, prix, article,
   pseudo de l'acheteur, plateforme), elle ne change plus ensuite. Le vendeur la partage lui-même (PDF, message ou e-mail) :
   Syno n'écrit jamais sur Vinted à sa place.
   v91 : vente annulée ou retournée → un avoir numéroté (AV-2026-0001…) annule la facture. Exception : une facture du jour,
   jamais partagée et la dernière émise est simplement retirée (pas de trou dans la numérotation).
   Le nom, l'adresse et l'e-mail du client ne sont jamais enregistrés sur la pièce : ils se tapent au moment du partage, ou
   viennent des coordonnées que Vinted envoie aux vendeurs Pro (table vinted_acheteurs, lue en mémoire seulement). */
const cfgF = () => app.cfg.fact || {};
export const factOn = () => !!cfgF().on;
app.factOn = factOn;
const due = p => factOn() && p && sold(p) && ok(p.dv) && !p.fac && !p.ex && p.dv >= (cfgF().from || '9999') && (!app.countsForFisc || app.countsForFisc(p));
const allDocs = p => [p.fac].concat(p.facA || []).filter(Boolean);
const maxOf = (pre, get) => { let mx = 0; app.P.forEach(p => allDocs(p).forEach(f => { const n = get(f); if (n && n.startsWith(pre)) mx = Math.max(mx, +n.slice(pre.length) || 0); })); return mx; };

/** Prochain numéro de facture de l'année y (le plus grand déjà émis + 1). */
export const nextNum = y => y + '-' + pad(maxOf(y + '-', f => f.n) + 1, 4);
/** Prochain numéro d'avoir de l'année y. */
export const nextAv = y => 'AV-' + y + '-' + pad(maxOf('AV-' + y + '-', f => f.av && f.av.n) + 1, 4);
const issue = p => Object.assign({}, p, { fac: { n: nextNum(today().slice(0, 4)), d: today(), pv: p.pv || 0, t: title(p), dv: p.dv, c: p.canal || 'Vinted', ...(p.acheteur ? { a: p.acheteur } : {}) } });
const isLast = f => nextNum(f.n.slice(0, 4)) === f.n.slice(0, 5) + pad((+f.n.slice(5) || 0) + 1, 4);

/* chaque vente passe par app.save : la facture est créée au moment où la vente est enregistrée */
const save0 = app.save;
app.save = function (p, ...rest) {
  if (p && !p.fac) {
    const o = app.P.find(x => x.id === p.id);
    if (o && o.fac) p = Object.assign({}, p, { fac: o.fac });   /* une facture émise reste sur la vente, même si un écran enregistre la pièce sans elle */
    else if (due(p)) p = issue(p);
  }
  if (p && p.fac && !sold(p)) {   /* vente annulée ou retournée */
    const o = app.P.find(x => x.id === p.id), f = p.fac, A = (o && o.facA) || p.facA || [];
    p = Object.assign({}, p); delete p.fac;
    if (f.sh || f.d !== today() || !isLast(f)) p.facA = A.concat([Object.assign({}, f, { av: { n: nextAv(today().slice(0, 4)), d: today() } })]);
  }
  return save0.call(this, p, ...rest);
};

/** Rattrapage : les ventes arrivées sans passer par cet appareil (synchronisation, extension) reçoivent leur facture, dans l'ordre des ventes. */
let busy = false;
export function ensureInvoices() {
  if (busy || !factOn()) return 0;
  const L = app.P.filter(due).sort((a, b) => a.dv.localeCompare(b.dv) || String(a.id).localeCompare(String(b.id)));
  if (!L.length) return 0;
  busy = true; try { L.forEach(p => save0.call(app, issue(p))); } finally { busy = false; }
  return L.length;
}
const hook = () => {
  const all0 = app.renderAll; if (!all0 || all0._fac) return;
  app.renderAll = function () { all0.apply(this, arguments); if (factOn() && app.P.some(due)) setTimeout(() => { if (ensureInvoices()) all0.call(app); }, 0); };
  app.renderAll._fac = true;
};
hook(); setTimeout(hook, 0);

/* ---- coordonnées des acheteurs (vendeurs Vinted Pro) : lues sur le serveur, gardées en mémoire, jamais sur la pièce ---- */
const key = s => String(s || '').replace(/^@+/, '').trim().toLowerCase();
let contacts = null, at = 0, loading = null;
export function loadContacts() {
  if (!(app.cloud && app.sb && app.user)) return Promise.resolve(false);
  if (contacts && Date.now() - at < 10 * 60e3) return Promise.resolve(false);
  return loading || (loading = Promise.resolve(app.sb.from('vinted_acheteurs').select('pseudo,nom,adresse,email').limit(5000))
    .then(r => { if (r && r.error) return false; contacts = {}; at = Date.now(); ((r && r.data) || []).forEach(c => { contacts[key(c.pseudo)] = c; }); return true; }, () => false)
    .finally(() => { loading = null; }));
}
/** Adresse Vinted « rue, ville, code postal, pays » → « rue / code postal ville / pays » pour la facture. */
export const fmtAdr = s => { const L = String(s || '').split(/\s*,\s*/).filter(Boolean); return L.length === 4 && /^\d[\d\s-]{2,}$/.test(L[2]) ? [L[0], L[2] + ' ' + L[1], L[3]].join('\n') : L.join('\n'); };
export const contactOf = ps => (contacts && ps ? contacts[key(ps)] || null : null);
export const _setContacts = L => { contacts = {}; at = Date.now(); (L || []).forEach(c => { contacts[key(c.pseudo)] = c; }); };   /* tests */
app.loadContacts = loadContacts; app.buyerContact = contactOf;

/* ---- la facture et l'avoir ---- */
const MENTION = () => (app.cfg.plafondTva ? t('TVA non applicable, art. 293 B du CGI') : '');
const pfName = c => (c === 'TikTok Live' ? 'TikTok Shop' : tv(c || 'Vinted'));
/** Facture (av absent) ou avoir (f.av) : même mise en page, montants négatifs pour l'avoir. */
export function factureHTML(p, client, f) {
  f = f || p.fac; const av = f.av, s = cfgF(), dv = f.dv || p.dv, pf = pfName(f.c || p.canal), k = av ? -1 : 1;
  const lines = (s.adr || '').split('\n').filter(Boolean).map(esc).join('<br>');
  const nom = (client && client.nom) || f.a || p.acheteur || '—';
  return `${pageCSS()}<div class="rp rfa"><div class="rfh"><div>${MARK}<b>${esc(s.nom || '')}</b><span>${lines}</span>${s.siret ? `<span>${t('SIRET')} ${esc(s.siret)}</span>` : ''}${s.mail ? `<span>${esc(s.mail)}</span>` : ''}</div>
   <div class="rfn"><b>${av ? t('Avoir') : t('Facture')}</b><span>${t('N° {n}', { n: esc(av ? av.n : f.n) })}</span><span>${t('Date : {d}', { d: fd(av ? av.d : f.d) })}</span><span>${av ? t('Annule la facture n° {n} du {d}', { n: esc(f.n), d: fd(f.d) }) : t('Vente du {d}', { d: fd(dv) })}</span></div></div>
   <div class="rfc"><span>${t('Client')}</span><b>${esc(nom)}</b>${client && client.adr ? `<span>${client.adr.split('\n').map(esc).join('<br>')}</span>` : ''}</div>
   <table class="rl2 rft"><thead><tr><th>${t('Désignation')}</th><th>${t('Qté')}</th><th>${t('Prix unitaire')}</th><th>${t('Total')}</th></tr></thead><tbody>
    <tr><td>${esc(f.t)}${p.code ? ' · ' + esc(p.code) : ''}</td><td>${k}</td><td>${eur(f.pv)}</td><td>${eur(k * f.pv)}</td></tr>
    <tr class="tt"><td colspan="3">${av ? t('Total remboursé') : t('Total à payer')}</td><td>${eur(k * f.pv)}</td></tr></tbody></table>
   ${MENTION() ? `<p class="rfm">${MENTION()}</p>` : ''}
   <p class="rfm">${av ? t('Vente annulée : le montant est remboursé à l\'acheteur via {p}.', { p: esc(pf) }) : t('Facture acquittée : payée le {d} via {p}.', { d: fd(dv), p: esc(pf) })}</p></div>`;
}
app.factureHTML = factureHTML;

/** Feuille de partage d'une facture (idx absent) ou d'un avoir (idx = rang dans facA). */
export function openFacture(id, idx) {
  let p = app.P.find(x => x.id === id); if (!p) return;
  const isAv = idx != null && idx !== '';
  if (!isAv) { if (!sold(p)) return; if (!p.fac) { app.save(issue(p)); p = app.P.find(x => x.id === id); } }
  const getF = () => (isAv ? (p.facA || [])[+idx] : p.fac), f0 = getF(); if (!f0 || (isAv && !f0.av)) return;
  const ps = f0.a || p.acheteur || '', cl = { nom: ps, adr: '', mail: '' }, miss = !cfgF().nom || !cfgF().adr;
  let touched = false;
  const num = isAv ? f0.av.n : f0.n;
  const draw = () => { $('fa_v').innerHTML = factureHTML(p, cl, getF()); const m = $('fa_m'); if (m) m.hidden = !cl.mail; };
  showSheet(sheetHead((isAv ? t('Avoir {n}', { n: esc(num) }) : t('Facture {n}', { n: esc(num) }))) + (miss ? `<div class="cl cl-o"><i></i><div><b>${t('Complète tes informations de vendeur')}</b><span>${t('Ton nom et ton adresse doivent figurer sur la facture : Réglages, Factures.')}</span></div></div>` : '')
    + `<div class="card"><div class="fld"><label class="l" for="fa_n">${t('Nom du client')}</label><input type="text" id="fa_n" value="${esc(cl.nom)}" maxlength="80" autocomplete="off"></div>
     <div class="fld"><label class="l" for="fa_a">${t('Adresse du client (facultatif)')}</label><textarea id="fa_a" rows="2" maxlength="200"></textarea></div>
     <div class="hint" id="fa_h">${t('Le nom et l\'adresse du client servent seulement à cette facture : Syno ne les enregistre pas.')}</div></div>
     <div class="acts two"><button type="button" class="btn mint" id="fa_pdf">${t('Enregistrer en PDF')}</button><button type="button" class="btn sec" id="fa_cp">${t('Copier le message')}</button></div>
     <div class="acts" id="fa_m" hidden style="margin-top:8px"><button type="button" class="btn sec" id="fa_mail">${t('Écrire un e-mail au client')}</button></div>
     <div class="hint" style="margin:0 0 12px">${t('Enregistre la facture en PDF, puis joins-la à ton message sur la plateforme ou envoie-la par e-mail.')}</div><div class="rpv" id="fa_v"></div>`);
  draw();
  /* vendeur Pro : Vinted a envoyé le nom, l'adresse et l'e-mail de l'acheteur */
  const fill = () => { const c = contactOf(ps); if (!c || touched || !$('fa_n')) return; cl.nom = c.nom || cl.nom; cl.adr = fmtAdr(c.adresse); cl.mail = c.email || ''; $('fa_n').value = cl.nom; $('fa_a').value = cl.adr; $('fa_h').textContent = t('Coordonnées envoyées par Vinted pour cette vente. Syno ne les copie pas sur la pièce.'); draw(); };
  fill(); loadContacts().then(fill);
  const shared = () => { const f = getF(); if (f.sh) return; const q = Object.assign({}, p); if (isAv) { q.facA = q.facA.map((x, i) => (i === +idx ? Object.assign({}, x, { av: Object.assign({}, x.av, { sh: 1 }) }) : x)); } else q.fac = Object.assign({}, f, { sh: 1 }); app.save(q); p = app.P.find(x => x.id === id) || q; };
  const msg = () => (isAv ? t('Bonjour, voici l\'avoir n° {n} qui annule la facture n° {f} pour « {a} » ({m}).', { n: num, f: f0.n, a: f0.t, m: eur(f0.pv) }) : t('Bonjour, voici ta facture n° {n} pour « {a} » ({m}). Merci pour ton achat !', { n: num, a: f0.t, m: eur(f0.pv) }));
  $('shc').oninput = e => { if (e.target.id === 'fa_n') { cl.nom = e.target.value; touched = true; } if (e.target.id === 'fa_a') { cl.adr = e.target.value; touched = true; } draw(); };
  $('shc').onclick = e => {
    if (e.target.closest('#fa_pdf')) { shared(); return app.printHTML(factureHTML(p, cl, getF())); }
    if (e.target.closest('#fa_cp')) { shared(); return copyText(msg(), t('Message')); }
    if (e.target.closest('#fa_mail') && cl.mail) { shared(); location.href = 'mailto:' + encodeURIComponent(cl.mail) + '?subject=' + encodeURIComponent((isAv ? t('Avoir') : t('Facture')) + ' ' + num) + '&body=' + encodeURIComponent(msg() + '\n\n' + t('(facture en pièce jointe)')); }
  };
}
app.openFacture = openFacture;
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-fac],[data-fav]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.dataset.fav) { const [id, i] = b.dataset.fav.split('|'); return openFacture(id, i); }
  openFacture(b.dataset.fac);
}, true);
/** Boutons de la fiche pièce : facture de la vente en cours et avoirs des ventes annulées. */
export function factButtons(p) {
  let h = '';
  if (sold(p) && (p.fac || factOn())) h += `<button class="btn sec" type="button" id="a_fac" data-fac="${esc(p.id)}">${p.fac ? t('Facture {n}', { n: esc(p.fac.n) }) : t('Créer la facture')}</button>`;
  (p.facA || []).forEach((f, i) => { if (f.av) h += `<button class="btn sec" type="button" data-fav="${esc(p.id + '|' + i)}">${t('Avoir {n}', { n: esc(f.av.n) })}</button>`; });
  return h;
}
app.factButtons = factButtons;

/* ---- Réglages : carte « Factures » ---- */
export function renderFactSettings() {
  const anchor = $('fiscc') || $('cptc'); if (!anchor) return;
  let c = $('factc'); if (!c) { anchor.insertAdjacentHTML('afterend', '<div class="card" id="factc"></div>'); c = $('factc'); }
  if (c.contains(document.activeElement)) return;
  const s = cfgF(), n = app.P.filter(p => p.fac).length;
  c.innerHTML = `<h3>${t('Factures')}</h3><p class="sub">${t('Syno crée une facture numérotée à chaque vente. Tu la partages toi-même en PDF depuis la fiche de la vente.')}</p>
   <label class="chk"><input type="checkbox" id="fc_on"${s.on ? ' checked' : ''}><span>${t('Créer une facture à chaque vente')}</span></label>
   ${s.on ? `<div class="hint">${t('Les ventes enregistrées depuis le {d} ont leur facture ({n} pour l\'instant).', { d: fd(s.from), n })}</div>` : ''}
   <div class="fld"><label class="l" for="fc_nom">${t('Nom ou nom commercial')}</label><input type="text" id="fc_nom" data-fc="nom" value="${esc(s.nom || '')}" maxlength="80" autocomplete="organization"></div>
   <div class="fld"><label class="l" for="fc_adr">${t('Adresse')}</label><textarea id="fc_adr" data-fc="adr" rows="2" maxlength="200" autocomplete="street-address">${esc(s.adr || '')}</textarea></div>
   <div class="row2 fld"><div><label class="l" for="fc_siret">${t('SIRET')}</label><input type="text" id="fc_siret" data-fc="siret" value="${esc(s.siret || '')}" maxlength="17" inputmode="numeric"></div><div><label class="l" for="fc_mail">${t('E-mail (facultatif)')}</label><input type="text" inputmode="email" autocomplete="email" id="fc_mail" data-fc="mail" value="${esc(s.mail || '')}" maxlength="80"></div></div>
   <div class="hint">${MENTION() ? t('Mention ajoutée sur chaque facture : « {m} ».', { m: MENTION() }) : t('Tu factures la TVA : Syno ne sait pas encore faire ces factures, vérifie-les avec ton comptable.')} ${t('Une facture émise ne change plus, même si tu modifies la vente ensuite.')} ${t('Si la vente est annulée ou retournée, Syno crée un avoir qui annule la facture.')}</div>`;
}
app.renderFactSettings = renderFactSettings;
const setF = o => { app.setCfg({ fact: Object.assign({}, cfgF(), o) }); };
document.addEventListener('change', e => {
  const el = e.target; if (!el || !el.closest || !el.closest('#factc')) return;
  if (el.id === 'fc_on') { setF(el.checked ? { on: true, from: cfgF().from || today() } : { on: false }); app.toast(t('Réglage enregistré')); el.blur(); renderFactSettings(); return; }
  if (el.dataset.fc) { setF({ [el.dataset.fc]: el.value.trim() }); app.toast(t('Réglage enregistré')); }
});
