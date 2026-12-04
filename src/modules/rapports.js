import { app } from '../state.js';
import { $, LSg, LSs, esc, eur, fd, ok, pad, title, today } from './core.js';
import { TI, TOOLS, sheetHead, showSheet } from './tools-index.js';
import { MOIS } from './gamification.js';
import { lastDay, oldestDate, periodsList } from './fiscal.js';
import { finDate, pendingSales } from './finalisation.js';
import { copyText } from './listing.js';
import { gauge, headHTML, kpis, pageCSS, table } from './report-kit.js';
import './facturation.js';

/* ---------- Rapports PDF : ventes du mois et rapport fiscal ---------- */
/* Un seul outil, deux onglets. Le PDF se fait par la fenêtre d'impression du navigateur (« Enregistrer en PDF »).
   - Ventes du mois : le bilan mensuel de report.js (ventes, dépenses, repères fiscaux).
   - Rapport fiscal : le chiffre d'affaires à déclarer d'un mois, d'un trimestre ou d'une année, vente par vente. */
TOOLS.splice(Math.max(0, TOOLS.findIndex(x => x.k === 'fisc') + 1), 0,
  { k: 'rapport', t: 'Rapports PDF', d: 'Ventes du mois et rapport fiscal à enregistrer en PDF', i: TI('<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>') });

/* --- périodes proposées pour le rapport fiscal --- */
export function fiscPeriods(kind) {
  if (kind === 'Y') {
    const y = new Date().getFullYear(), y0 = +oldestDate().slice(0, 4), out = [];
    for (let yy = y; yy >= y0 && out.length < 12; yy--) out.push({ key: 'Y' + yy, label: String(yy), start: `${yy}-01-01`, end: `${yy}-12-31`, due: '' });
    return out;
  }
  return periodsList(kind === 'T' ? 'T' : 'M');
}

/** Ventes finalisées dans la période, séparées entre comptes pris en compte et comptes exclus. */
export function fiscSales(a, b) {
  const t0 = today(), all = app.P.filter(p => { const d = finDate(p); return d && d >= a && d <= b && d <= t0; }).sort((x, z) => finDate(x).localeCompare(finDate(z)) || (x.dv || '').localeCompare(z.dv || ''));
  return { inc: all.filter(app.countsForFisc), exc: all.filter(p => !app.countsForFisc(p)) };
}

/* v87 (F1) : « prêt à recopier » : le chiffre à déclarer en très grand, la date limite et où en est la déclaration ;
   en mode Année, un tableau mois par mois ; puis la liste des ventes, vente par vente */
export function fiscalReportHTML(p) {
  const { inc, exc } = fiscSales(p.start, p.end), R = v => eur(v), sum = L => L.reduce((s, x) => s + (x.pv || 0), 0), ca = sum(inc), tx = (+app.cfg.tauxSoc || 0) + (+app.cfg.vl || 0), cot = ca * tx / 100, ab = +app.cfg.abat || 71;
  const decs = app.cfg.fiscDeclared || {}, dec = decs[p.key], y = +p.start.slice(0, 4), yca = fiscSales(y + '-01-01', y + '-12-31').inc, ytd = sum(yca), pl = +app.cfg.plafond || 0, year = p.key[0] === 'Y';
  const pf = {}; inc.forEach(x => { const k = x.canal || 'Vinted'; (pf[k] = pf[k] || { n: 0, ca: 0 }); pf[k].n++; pf[k].ca += x.pv || 0; });
  const cp = app.hasComptes() ? app.comptes() : [], pend = pendingSales(), pt = sum(pend);
  const name = x => (app.hasComptes() ? app.cptName(x) : '') || tv(x.canal || 'Vinted');
  const rows = L => L.map(x => `<tr><td>${fd(finDate(x))}</td><td>${esc(title(x))}${x.code ? ' · ' + esc(x.code) : ''}</td><td>${ok(x.dv) ? fd(x.dv) : '—'}</td><td>${esc(name(x))}</td><td>${R(x.pv)}</td></tr>`).join('');
  const head = [t('Finalisée le'), t('Pièce'), t('Vendue le'), t('Compte'), t('Prix')];
  const st = !p.due ? '' : dec ? `<span class="rst ok">✓ ${t('Déclarée le {d}', { d: fd(dec) })}</span>` : p.due < today() ? `<span class="rst late">${t('Date dépassée')}</span>` : `<span class="rst todo">${t('À déclarer')}</span>`;
  const big = `<div class="rbig"><div><span>${t('Chiffre d\'affaires à déclarer')}</span><b class="v">${R(ca)}</b><small>${t('{a} au {b}', { a: fd(p.start), b: fd(p.end) })}</small></div>
   <div class="due">${p.due ? `<span>${t('à déclarer avant le')}</span><b>${fd(p.due)}</b>${st}` : `<span>${t('Année')}</span><b>${y}</b>`}</div>
   ${kpis([{ l: t('Ventes finalisées'), v: inc.length }, { l: t('Cotisations estimées ({p} %)', { p: String(tx).replace('.', app.DS) }), v: R(cot) }, { l: t('Base imposable'), v: R(ca * (1 - ab / 100)), d: `<small>${t('après l\'abattement de {p} %', { p: ab })}</small>` }]).replace('class="rk"', 'class="rk k3"')}</div>`;
  /* mode Année : mois par mois (déclaré = le mois, ou son trimestre, est marqué comme déclaré) */
  let months = '';
  if (year) {
    const now = today(), L = [];
    for (let m = 1; m <= 12; m++) {
      const a = y + '-' + pad(m, 2) + '-01'; if (a > now) break;
      const s = fiscSales(a, y + '-' + pad(m, 2) + '-' + pad(lastDay(y, m), 2)).inc, c = sum(s), d = decs[y + '-' + pad(m, 2)] || decs[y + '-T' + Math.ceil(m / 3)];
      L.push(`<tr><td>${esc(MOIS[m - 1])}</td><td>${s.length}</td><td>${R(c)}</td><td>${R(c * tx / 100)}</td><td>${d ? '✓ ' + fd(d) : '—'}</td></tr>`);
    }
    months = `<h4>${t('Mois par mois')}</h4>` + table('rmm', [t('Mois'), t('Ventes'), t('Chiffre d\'affaires'), t('Cotisations'), t('Déclaré')], L.join(''), `<tr class="tt"><td>${t('Total')}</td><td>${inc.length}</td><td>${R(ca)}</td><td>${R(cot)}</td><td></td></tr>`);
  }
  return `${pageCSS()}<div class="rp">${headHTML(t('Rapport fiscal'), p.label)}${big}
 <div class="${Object.keys(pf).length ? 'r2 ' : ''}rkeep"><div>${Object.keys(pf).length ? `<h4>${t('Par plateforme')}</h4><table class="rt">${Object.entries(pf).map(([k, g]) => `<tr><td>${esc(tv(k))} · ${tn(g.n, 'vente', 'ventes')}</td><td>${R(g.ca)}</td></tr>`).join('')}</table>` : ''}</div>
 <div><h4>${t('Plafond micro-entrepreneur {y}', { y })}</h4><table class="rt"><tr><td>${t('Chiffre d\'affaires finalisé depuis le 1er janvier')}</td><td>${R(ytd)}</td></tr>${pl ? `<tr><td>${t('Plafond')}</td><td>${R(pl)}</td></tr><tr class="tt"><td>${t('Utilisé')}</td><td>${Math.round(ytd / pl * 100)} %</td></tr>` : ''}</table>${pl ? gauge(ytd / pl) : ''}</div></div>
 ${months}
 <h4>${t('Ventes finalisées')}</h4>${inc.length ? table('lft', head, rows(inc), `<tr class="tt"><td colspan="4">${t('Total')} · ${tn(inc.length, 'vente', 'ventes')}</td><td>${R(ca)}</td></tr>`) : '<p>' + t('Aucune vente finalisée sur cette période.') + '</p>'}
 ${exc.length ? `<h4>${t('Hors déclaration')}</h4><p>${t('Ventes de comptes non pris en compte dans le chiffre d\'affaires à déclarer.')}</p>${table('lft', head, rows(exc), `<tr class="tt"><td colspan="4">${t('Total')}</td><td>${R(sum(exc))}</td></tr>`)}` : ''}
 ${cp.length ? `<p class="rpf">${t('Comptes pris en compte : {a}.', { a: esc(cp.filter(c => c.fiscal !== false).map(c => c.n).join(', ') || '—') })}${cp.some(c => c.fiscal === false) ? ' ' + t('Non pris en compte : {a}.', { a: esc(cp.filter(c => c.fiscal === false).map(c => c.n).join(', ')) }) : ''}</p>` : ''}
 ${pend.length ? `<h4>${t('Pas encore finalisées')}</h4><p>${t('{n} ventes pas encore finalisées', { n: pend.length })} · ${R(pt)}. ${t('Elles seront comptées dans la période où elles seront finalisées : quand tu les valides, ou automatiquement {n} jours après la vente.', { n: app.cfg.finJours === undefined || app.cfg.finJours === '' ? 21 : app.cfg.finJours })}</p>` : ''}
 <p class="rpf">${t('Document généré par Syno à partir des données saisies : estimation non certifiée, à faire valider par un comptable.')} ${t('Les calculs fiscaux et de rentabilité de Syno sont des estimations, pas un conseil fiscal ou comptable.')}</p></div>`;
}
app.fiscalReportHTML = fiscalReportHTML;

/* v88 : livre des recettes : une ligne par recette encaissée (vente finalisée des comptes pris en compte), dans l'ordre des encaissements.
   Colonnes du modèle : date d'encaissement, référence, article, acheteur, pays, montant, mode de paiement, plateforme.
   Le pays n'est pas saisi sur les ventes : France par défaut. En PDF (A4 paysage) ou en CSV pour Excel. */
const PAY = { 'TikTok Live': 'TikTok Shop' };
export function livreRows(p) {
  return fiscSales(p.start, p.end).inc.map(x => ({ d: finDate(x), ref: (x.fac && x.fac.n) || x.code || String(x.id || '').slice(0, 8), art: title(x), ach: ((app.buyerContact && app.buyerContact(x.acheteur)) || {}).nom || x.acheteur || '', pays: x.pays || t('France'), m: x.pv || 0, pay: PAY[x.canal] || tv(x.canal || 'Vinted'), pf: (app.hasComptes() ? app.cptName(x) : '') || tv(x.canal || 'Vinted') }));
}
export function livreHTML(p) {
  const L = livreRows(p), tot = L.reduce((s, r) => s + r.m, 0);
  return `${pageCSS(true)}<div class="rp">${headHTML(t('Livre des recettes'), p.label)}
 <p class="rpf" style="margin:0 0 10px">${t('Recettes encaissées du {a} au {b} : ventes finalisées des comptes pris en compte dans le chiffre d\'affaires à déclarer, dans l\'ordre des encaissements.', { a: fd(p.start), b: fd(p.end) })}</p>
 ${L.length ? table('rlv', [t('Date d\'encaissement'), t('N° de référence'), t('Article vendu'), t('Acheteur'), t('Pays du client'), t('Montant encaissé'), t('Mode de paiement'), t('Plateforme')], L.map(r => `<tr><td>${fd(r.d)}</td><td>${esc(r.ref)}</td><td>${esc(r.art)}</td><td>${esc(r.ach || '—')}</td><td>${esc(r.pays)}</td><td>${eur(r.m)}</td><td>${esc(r.pay)}</td><td>${esc(r.pf)}</td></tr>`).join(''), `<tr class="tt"><td colspan="5">${t('Total')} · ${tn(L.length, 'recette', 'recettes')}</td><td>${eur(tot)}</td><td colspan="2"></td></tr>`) : '<p>' + t('Aucune recette encaissée sur cette période.') + '</p>'}
 <p class="rpf">${t('Livre des recettes tenu par Syno à partir des données saisies. Vérifie-le et conserve-le avec tes justificatifs (factures, relevés de la plateforme).')}</p></div>`;
}
/** Le même livre en CSV pour Excel (séparateur point-virgule, virgule décimale). */
export function livreCSV(p) {
  const q = v => { const s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const H = [t('Date d\'encaissement'), t('N° de référence'), t('Article vendu'), t('Acheteur'), t('Pays du client'), t('Montant encaissé'), t('Mode de paiement'), t('Plateforme')];
  return '\ufeff' + [H].concat(livreRows(p).map(r => [fd(r.d), r.ref, r.art, r.ach, r.pays, r.m.toFixed(2).replace('.', ','), r.pay, r.pf])).map(l => l.map(q).join(';')).join('\r\n');
}
function saveCSV(name, text) { try { const u = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); } catch (e) { app.toast(t('Export impossible sur cet appareil')); } }

function printNow(html) {
  let el = $('rpt'); if (!el) { el = document.createElement('div'); el.id = 'rpt'; document.body.appendChild(el); }
  el.innerHTML = html;
  document.body.classList.add('printing-r');
  const done = () => { document.body.classList.remove('printing-r'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 80);
}

/* --- l'outil --- */
export function openRapports(tab) {
  const last = new Date(); last.setDate(1); last.setMonth(last.getMonth() - 1);
  const lastM = last.getFullYear() + '-' + pad(last.getMonth() + 1, 2);
  let cur = ['fisc', 'ventes', 'livre'].includes(tab) ? tab : LSg('rpTab', 'ventes'), m = LSg('rpM', '') || lastM, kind = LSg('rpK', app.cfg.periode === 'T' ? 'T' : 'M'), pk = '';
  const months = []; for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(d.getFullYear() + '-' + pad(d.getMonth() + 1, 2)); }
  if (!months.includes(m)) m = months[1];
  const draw = () => {
    LSs('rpTab', cur);
    let body, btn;
    if (cur === 'fisc' || cur === 'livre') {
      const per = fiscPeriods(kind); if (!per.some(x => x.key === pk)) pk = (per[1] || per[0]).key;
      const P = per.find(x => x.key === pk);
      body = `<div class="chips" style="margin-bottom:8px">${[['M', 'Mois'], ['T', 'Trimestre'], ['Y', 'Année']].map(([k, l]) => `<button type="button" class="chip sm${kind === k ? ' on' : ''}" data-rk="${k}">${t(l)}</button>`).join('')}</div><div class="chips" style="margin-bottom:12px">${per.map(x => `<button type="button" class="chip sm${x.key === pk ? ' on' : ''}" data-rp="${esc(x.key)}">${esc(x.label)}</button>`).join('')}</div>`;
      if (cur === 'livre') {
        body += `<div class="acts two" style="margin:0 0 12px"><button type="button" class="btn mint" id="rp_pdf_l">${t('Enregistrer en PDF')}</button><button type="button" class="btn sec" id="rp_csv_l">${t('Exporter pour Excel (CSV)')}</button></div><div class="rpv">${livreHTML(P)}</div>`;
      } else {
      btn = 'rp_pdf_f';
      const dec = (app.cfg.fiscDeclared || {})[pk], canDec = kind !== 'Y';
      body += `<div class="acts${canDec ? ' two' : ''}" style="margin:0 0 8px"><button type="button" class="btn mint" id="${btn}">${t('Enregistrer en PDF')}</button>${canDec ? `<button type="button" class="btn${dec ? ' sec' : ''}" id="rp_dec">${dec ? t('Déclaré ✓ (annuler)') : t('Marquer déclaré')}</button>` : ''}</div>${canDec ? `<div class="acts" style="margin:0 0 12px"><button type="button" class="btn sec" id="rp_cp">${t('Copier le récapitulatif')}</button></div>` : ''}<div class="hint" style="margin:0 0 12px">${t('Dans la fenêtre d\'impression, choisis « Enregistrer en PDF » (sur téléphone : Partager, puis Imprimer, puis pince pour agrandir et enregistrer).')}</div><div class="rpv">${fiscalReportHTML(P)}</div>`;
      }
    } else {
      body = `<div class="chips" style="margin-bottom:12px">${months.map(x => `<button type="button" class="chip sm${x === m ? ' on' : ''}" data-rm="${x}">${new Date(2000, +x.slice(5) - 1, 15).toLocaleDateString(app.LOC, { month: 'short' })} ${x.slice(0, 4)}</button>`).join('')}</div><div class="acts" style="margin:0 0 12px"><button type="button" class="btn mint" id="rp_pdf">${t('Enregistrer en PDF')}</button></div><div class="hint" style="margin:0 0 12px">${t('Dans la fenêtre d\'impression, choisis « Enregistrer en PDF » (sur téléphone : Partager, puis Imprimer, puis pince pour agrandir et enregistrer).')}</div><div class="rpv">${app.reportHTML(m)}</div>`;
    }
    showSheet(sheetHead(t('Rapports PDF')) + `<div class="chips" style="margin-bottom:12px">${[['ventes', 'Ventes du mois'], ['fisc', 'Rapport fiscal'], ['livre', 'Livre des recettes']].map(([k, l]) => `<button type="button" class="chip${cur === k ? ' on' : ''}" data-rt="${k}">${t(l)}</button>`).join('')}</div>` + body);
    $('shc').onclick = e => {
      const a = e.target.closest('[data-rt]'); if (a) { cur = a.dataset.rt; return draw(); }
      const b = e.target.closest('[data-rm]'); if (b) { m = b.dataset.rm; LSs('rpM', m); return draw(); }
      const k = e.target.closest('[data-rk]'); if (k) { kind = k.dataset.rk; LSs('rpK', kind); pk = ''; return draw(); }
      const q = e.target.closest('[data-rp]'); if (q) { pk = q.dataset.rp; return draw(); }
      if (e.target.closest('#rp_pdf')) return app.printHTML ? app.printHTML(app.reportHTML(m)) : printNow(app.reportHTML(m));
      if (e.target.closest('#rp_pdf_l')) return app.printHTML(livreHTML(fiscPeriods(kind).find(x => x.key === pk)));
      if (e.target.closest('#rp_csv_l')) { const P = fiscPeriods(kind).find(x => x.key === pk); return saveCSV('livre-des-recettes-' + P.key + '.csv', livreCSV(P)); }
      if (e.target.closest('#rp_dec')) { const d = Object.assign({}, app.cfg.fiscDeclared || {}); if (d[pk]) delete d[pk]; else d[pk] = today(); app.setCfg({ fiscDeclared: d }); return draw(); }
      if (e.target.closest('#rp_cp')) { const P = fiscPeriods(kind).find(x => x.key === pk), ca = fiscSales(P.start, P.end).inc.reduce((s, x) => s + (x.pv || 0), 0), tx = (+app.cfg.tauxSoc || 0) + (+app.cfg.vl || 0); return copyText(t('Déclaration URSSAF') + ' · ' + P.label + '\n' + t('Chiffre d\'affaires') + ' : ' + eur(ca) + '\n' + t('Cotisations estimées') + ' : ' + eur(ca * tx / 100) + (P.due ? '\n' + t('À déclarer avant le {d}', { d: fd(P.due) }) : ''), t('Récapitulatif')); }
      if (e.target.closest('#rp_pdf_f')) return app.printHTML(fiscalReportHTML(fiscPeriods(kind).find(x => x.key === pk)));
    };
    /* livre des recettes : nom réel des acheteurs quand Vinted l'a envoyé (vendeurs Pro) */
    if (cur === 'livre' && app.loadContacts) app.loadContacts().then(got => { if (got && cur === 'livre' && $('rp_pdf_l')) draw(); });
  };
  draw();
}
app.openReport = openRapports;
app.openRapports = openRapports;


/* la carte du Bilan ouvre l'outil ; un raccourci vers le rapport fiscal existe aussi dans Ligne fiscale */
app.rapportCardHTML = () => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  return `<button type="button" class="card minic" data-tool="rapport" data-lb="${esc(t('Rapports PDF'))}"><span class="l">${t('rapports PDF')}</span><b>${esc(MOIS[d.getMonth()] + ' ' + d.getFullYear())}</b><span class="mini-s">${t('Ventes du mois et rapport fiscal, à enregistrer en PDF')}</span></button>`;
};