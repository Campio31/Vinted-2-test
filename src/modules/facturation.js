import { app } from '../state.js';
import { $, esc, eur, fd, ok, pad, sold, title, today } from './core.js';
import { sheetHead, showSheet } from './tools-index.js';
import { copyText } from './listing.js';
import { MARK, pageCSS } from './report-kit.js';

/* ---------- v90 : factures ----------
   Quand l'option est cochée (Réglages, Factures), chaque vente reçoit une facture numérotée à la suite, sans trou, par année
   (2026-0001, 2026-0002…). La facture est enregistrée sur la vente (champ fac de la pièce : numéro, date, prix, article),
   elle ne change plus ensuite. Le vendeur la partage lui-même (PDF ou message) : Syno n'écrit jamais sur Vinted à sa place.
   Le nom et l'adresse du client se tapent au moment de l'envoi et ne sont pas enregistrés. */
const cfgF = () => app.cfg.fact || {};
export const factOn = () => !!cfgF().on;
app.factOn = factOn;
const due = p => factOn() && p && sold(p) && ok(p.dv) && !p.fac && !p.ex && p.dv >= (cfgF().from || '9999') && (!app.countsForFisc || app.countsForFisc(p));

/** Prochain numéro de facture de l'année y (le plus grand déjà émis + 1). */
export function nextNum(y) {
  const pre = y + '-'; let mx = 0;
  app.P.forEach(p => [p.fac].concat(p.facA || []).forEach(f => { const n = f && f.n; if (n && n.startsWith(pre)) mx = Math.max(mx, +n.slice(pre.length) || 0); }));
  return pre + pad(mx + 1, 4);
}
const issue = p => Object.assign({}, p, { fac: { n: nextNum(today().slice(0, 4)), d: today(), pv: p.pv || 0, t: title(p) } });

/* chaque vente passe par app.save : la facture est créée au moment où la vente est enregistrée */
const save0 = app.save;
app.save = function (p, ...rest) {
  if (p && !p.fac) {
    const o = app.P.find(x => x.id === p.id);
    if (o && o.fac) p = Object.assign({}, p, { fac: o.fac });   /* une facture émise reste sur la vente, même si un écran enregistre la pièce sans elle */
    else if (due(p)) p = issue(p);
  }
  if (p && p.fac && !sold(p)) {   /* vente annulée : la facture est gardée à part (son numéro reste pris), une nouvelle vente aura sa propre facture */
    const o = app.P.find(x => x.id === p.id), A = (o && o.facA) || p.facA || [];
    p = Object.assign({}, p, { facA: A.concat([p.fac]) }); delete p.fac;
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

/* ---- la facture ---- */
const MENTION = () => (app.cfg.plafondTva ? t('TVA non applicable, art. 293 B du CGI') : '');
export function factureHTML(p, client) {
  /* l'acheteur paie au moment de l'achat (la plateforme garde l'argent jusqu'à la finalisation) */
  const f = p.fac, s = cfgF(), paid = p.dv, pf = p.canal === 'TikTok Live' ? 'TikTok Shop' : tv(p.canal || 'Vinted');
  const lines = (s.adr || '').split('\n').filter(Boolean).map(esc).join('<br>');
  return `${pageCSS()}<div class="rp rfa"><div class="rfh"><div>${MARK}<b>${esc(s.nom || '')}</b><span>${lines}</span>${s.siret ? `<span>${t('SIRET')} ${esc(s.siret)}</span>` : ''}${s.mail ? `<span>${esc(s.mail)}</span>` : ''}</div>
   <div class="rfn"><b>${t('Facture')}</b><span>${t('N° {n}', { n: esc(f.n) })}</span><span>${t('Date : {d}', { d: fd(f.d) })}</span><span>${t('Vente du {d}', { d: fd(p.dv) })}</span></div></div>
   <div class="rfc"><span>${t('Client')}</span><b>${esc((client && client.nom) || p.acheteur || '—')}</b>${client && client.adr ? `<span>${client.adr.split('\n').map(esc).join('<br>')}</span>` : ''}</div>
   <table class="rl2 rft"><thead><tr><th>${t('Désignation')}</th><th>${t('Qté')}</th><th>${t('Prix unitaire')}</th><th>${t('Total')}</th></tr></thead><tbody>
    <tr><td>${esc(f.t)}${p.code ? ' · ' + esc(p.code) : ''}</td><td>1</td><td>${eur(f.pv)}</td><td>${eur(f.pv)}</td></tr>
    <tr class="tt"><td colspan="3">${t('Total à payer')}</td><td>${eur(f.pv)}</td></tr></tbody></table>
   ${MENTION() ? `<p class="rfm">${MENTION()}</p>` : ''}
   <p class="rfm">${t('Facture acquittée : payée le {d} via {p}.', { d: fd(paid), p: esc(pf) })}</p></div>`;
}
app.factureHTML = factureHTML;

export function openFacture(id) {
  let p = app.P.find(x => x.id === id); if (!p || !sold(p)) return;
  if (!p.fac) { app.save(issue(p)); p = app.P.find(x => x.id === id); }
  const cl = { nom: p.acheteur || '', adr: '' }, miss = !cfgF().nom || !cfgF().adr;
  const draw = () => { $('fa_v').innerHTML = factureHTML(p, cl); };
  showSheet(sheetHead(t('Facture {n}', { n: esc(p.fac.n) })) + (miss ? `<div class="cl cl-o"><i></i><div><b>${t('Complète tes informations de vendeur')}</b><span>${t('Ton nom et ton adresse doivent figurer sur la facture : Réglages, Factures.')}</span></div></div>` : '')
    + `<div class="card"><div class="fld"><label class="l" for="fa_n">${t('Nom du client')}</label><input type="text" id="fa_n" value="${esc(cl.nom)}" maxlength="80" autocomplete="off"></div>
     <div class="fld"><label class="l" for="fa_a">${t('Adresse du client (facultatif)')}</label><textarea id="fa_a" rows="2" maxlength="200"></textarea></div>
     <div class="hint">${t('Le nom et l\'adresse du client servent seulement à cette facture : Syno ne les enregistre pas.')}</div></div>
     <div class="acts two"><button type="button" class="btn mint" id="fa_pdf">${t('Enregistrer en PDF')}</button><button type="button" class="btn sec" id="fa_cp">${t('Copier le message')}</button></div>
     <div class="hint" style="margin:0 0 12px">${t('Enregistre la facture en PDF, puis joins-la à ton message sur la plateforme ou envoie-la par e-mail.')}</div><div class="rpv" id="fa_v"></div>`);
  draw();
  $('shc').oninput = e => { if (e.target.id === 'fa_n') cl.nom = e.target.value; if (e.target.id === 'fa_a') cl.adr = e.target.value; draw(); };
  $('shc').onclick = e => {
    if (e.target.closest('#fa_pdf')) return app.printHTML(factureHTML(p, cl));
    if (e.target.closest('#fa_cp')) return copyText(t('Bonjour, voici ta facture n° {n} pour « {a} » ({m}). Merci pour ton achat !', { n: p.fac.n, a: p.fac.t, m: eur(p.fac.pv) }), t('Message'));
  };
}
app.openFacture = openFacture;
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-fac]'); if (b) { e.preventDefault(); e.stopPropagation(); openFacture(b.dataset.fac); } }, true);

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
   <div class="hint">${MENTION() ? t('Mention ajoutée sur chaque facture : « {m} ».', { m: MENTION() }) : t('Tu factures la TVA : Syno ne sait pas encore faire ces factures, vérifie-les avec ton comptable.')} ${t('Une facture émise ne change plus, même si tu modifies la vente ensuite.')}</div>`;
}
app.renderFactSettings = renderFactSettings;
const setF = o => { app.setCfg({ fact: Object.assign({}, cfgF(), o) }); };
document.addEventListener('change', e => {
  const el = e.target; if (!el || !el.closest || !el.closest('#factc')) return;
  if (el.id === 'fc_on') { setF(el.checked ? { on: true, from: cfgF().from || today() } : { on: false }); app.toast(t('Réglage enregistré')); el.blur(); renderFactSettings(); return; }
  if (el.dataset.fc) { setF({ [el.dataset.fc]: el.value.trim() }); app.toast(t('Réglage enregistré')); }
});
