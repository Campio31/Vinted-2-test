import { app } from '../state.js';
import { $, age, avail, days, esc, eur, eurR, fd, ok, profit, sold, title } from './core.js';
import { bilOk, bilRange, monthLbl, stats } from './dashboard.js';
import { sheetHead, showSheet } from './tools-index.js';
import { closeSheet } from './piece-sheet.js';
import { QCOL, QLAB } from './analytics.js';

/* ---------- Bilan : graphiques interactifs (v76, v77) ----------
   Survol (souris) : l'élément s'éclaire dans la couleur forte de Syno (orange, fond clair pêche) et une infobulle donne le détail.
   Clic ou toucher : ouvre la fiche de détail de l'élément (ventes du mois, de la semaine, du jour, d'une plateforme, d'une catégorie,
   pièces en stock concernées…). Sur le grand graphique « Chiffre d'affaires et bénéfice », un clic sur un mois filtre tout le Bilan
   sur ce mois ; un nouveau clic revient à la période d'avant.
   Attributs posés par les graphiques : data-tip (infobulle), data-dr="début|fin|titre" (ventes d'une période),
   data-dg="champ|valeur" (ventes de la période du Bilan pour une plateforme, catégorie, marque, provenance, jour de semaine),
   data-ds="champ|valeur" (pièces en stock : catégorie ou tranche d'âge), data-fm="AAAA-MM" (filtre du grand graphique).
   Sur les graphiques en barres à deux séries, un clic sur la légende masque ou réaffiche la série. */
const ROOT = '#dsh, #shc';
let tip = null, cur = null;

const HL = 'color-mix(in srgb,var(--acc) 16%,transparent)';
const css = '#btip{position:fixed;z-index:200;max-width:280px;background:var(--ink);color:var(--card);font-size:12.5px;font-weight:600;line-height:1.35;padding:7px 10px;border-radius:9px;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.18)}'
  + `.mo>div[data-tip]{cursor:pointer;border-radius:8px;transition:background .12s,box-shadow .12s}.mo>div.tipon,.mo>div.sel{background:${HL};box-shadow:inset 0 0 0 1.5px var(--acc)}`
  + '.mo>div.sel b{color:var(--acc)}'
  + '.hit{fill-opacity:0;cursor:pointer}.hit:hover,.hit.tipon{fill:var(--acc)!important;fill-opacity:1}'
  + '.arc{cursor:pointer;transition:stroke-width .12s}.arc:hover,.arc.tipon{stroke-width:21;filter:drop-shadow(0 0 3px var(--acc))}'
  + `.hb[data-dg],.hb[data-ds]{cursor:pointer;border-radius:8px;transition:background .12s}.hb.tipon{background:${HL};box-shadow:inset 0 0 0 1.5px var(--acc)}.hb.tipon .tr i{background:var(--acc)}`
  + `@media(hover:hover){.hb[data-dg]:hover,.hb[data-ds]:hover{background:${HL}}#dsh .btiles .bkt:hover{border-color:var(--acc);background:${HL}!important}}`
  + '.card.hide-c .mo i.c,.card.hide-p .mo i.p{visibility:hidden}'
  + '.card:has(.mo .pair) .lgd span{cursor:pointer;user-select:none}.lgd span.off{opacity:.4;text-decoration:line-through}'
  + '.dkp{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.dkp>div{background:var(--bg);border-radius:12px;padding:10px 12px}.dkp b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.dkp span{font-size:12px;color:var(--mute)}'
  + '@media(min-width:600px){.dkp{grid-template-columns:repeat(4,minmax(0,1fr))}}'
  + '.cohh{display:flex;align-items:center;gap:8px}.cohh i{width:12px;height:12px;border-radius:3px;flex:none;border:1px solid var(--line)}';

function ensure() {
  if (tip || typeof document === 'undefined') return tip;
  if (!document.getElementById('bicss')) { const s = document.createElement('style'); s.id = 'bicss'; s.textContent = css; document.head.appendChild(s); }
  tip = document.createElement('div'); tip.id = 'btip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip);
  return tip;
}
const clear = () => document.querySelectorAll('.tipon').forEach(e => e.classList.remove('tipon'));
/** Affiche l'infobulle de el près du point (x, y) de l'écran. */
export function showTip(el, x, y) {
  ensure(); cur = el; clear(); el.classList.add('tipon');
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = tip.getBoundingClientRect(), w = typeof innerWidth === 'number' ? innerWidth : 1000;
  let L = x - r.width / 2, T = y - r.height - 14;
  L = Math.max(8, Math.min(w - r.width - 8, L)); if (T < 8) T = y + 18;
  tip.style.left = L + 'px'; tip.style.top = T + 'px';
}
export function hideTip() { cur = null; if (tip) tip.hidden = true; clear(); }
const inRoot = el => (el && el.closest(ROOT) ? el : null);
const target = e => inRoot(e.target && e.target.closest ? e.target.closest('[data-tip]') : null);
const at = (e, el) => { if (e.clientX || e.clientY) return [e.clientX, e.clientY]; const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top]; };

/* ---- fiche de détail ---- */
const WD = i => new Date(2024, 0, 1 + i).toLocaleDateString(app.LOC, { weekday: 'long' });
const saleRow = p => { const pr = profit(p); return `<button type="button" class="li" data-id="${esc(p.id)}"><div class="m"><b>${esc(title(p))}</b><small>${esc([ok(p.dv) ? fd(p.dv) : '', tv(p.canal || 'Vinted'), p.taille].filter(Boolean).join(' · '))}</small></div><div class="p ${pr >= 0 ? 'g' : 'b'}">${pr >= 0 ? '+' : ''}${eur(pr)}<small>${t('vendu {p}', { p: eur(p.pv) })}</small></div></button>`; };
const stockRow = p => `<button type="button" class="li" data-id="${esc(p.id)}"><div class="m"><b>${esc(title(p))}</b><small>${esc([tv(p.cat), p.taille, t('{n} j en stock', { n: age(p) })].filter(Boolean).join(' · '))}</small></div><div class="p">${eur(p.achat || 0)}<small>${t('prix d\'achat')}</small></div></button>`;
const box = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
const inPer = p => { const r = bilRange(); return (!r.from || (p.dv || '') >= r.from) && (!r.to || (p.dv || '') <= r.to); };
const field = (p, f) => (f === 'canal' ? p.canal || 'Vinted' : f === 'cpt' ? ((app.compteOf && app.compteOf(p)) || {}).id || '' : f === 'wd' ? String((new Date(p.dv + 'T12:00:00').getDay() + 6) % 7) : String(p[f] || 'Non renseigné'));

/* v86 : « Qualité des achats » : les pièces achetées un mois donné, rangées selon le temps qu'elles ont mis à se vendre */
export function openCohort(m) {
  const L = app.P.filter(p => ok(p.entree) && p.entree.slice(0, 7) === m), d = p => (sold(p) && ok(p.dv) ? days(p.entree, p.dv) : null);
  const G = [[], [], [], [], []]; L.forEach(p => { const v = d(p); G[v == null ? 4 : v < 30 ? 0 : v < 60 ? 1 : v < 90 ? 2 : 3].push(p); });
  const S = L.filter(p => d(p) != null), avg = S.length ? Math.round(S.reduce((s, p) => s + d(p), 0) / S.length) : null, ben = S.reduce((s, p) => s + profit(p), 0);
  const top = `<div class="dkp">${box(L.length, t('pièces achetées'))}${box(L.length ? Math.round(S.length / L.length * 100) + ' %' : '—', t('vendues'))}${box(avg == null ? '—' : avg + ' j', t('pour se vendre, en moyenne'))}${box(eurR(ben), t('bénéfice net'))}</div>`;
  const soldRow = p => { const pr = profit(p); return `<button type="button" class="li" data-id="${esc(p.id)}"><div class="m"><b>${esc(title(p))}</b><small>${esc([tv(p.cat), p.marque, p.taille, t('vendue en {n} j', { n: d(p) })].filter(Boolean).join(' · '))}</small></div><div class="p ${pr >= 0 ? 'g' : 'b'}">${pr >= 0 ? '+' : ''}${eur(pr)}<small>${t('vendu {p}', { p: eur(p.pv) })}</small></div></button>`; };
  const blocks = G.map((g, i) => g.length ? `<div class="card"><h3 class="cohh"><i style="background:${QCOL[i]}"></i>${esc(t(QLAB[i]).replace(/^./, c => c.toUpperCase()))} · ${g.length}</h3>${g.sort((a, b) => (i === 4 ? age(b) - age(a) : d(a) - d(b))).map(i === 4 ? stockRow : soldRow).join('')}</div>` : '').join('');
  hideTip();
  showSheet(sheetHead(esc(t('Achats de {m}', { m: monthLbl(m) }))) + `<p class="sub">${t('Ce que sont devenues les pièces achetées ce mois-là, des plus rapides aux plus lentes.')}</p><div class="card">${top}</div>${blocks || `<div class="hint">${t('Aucune pièce ici.')}</div>`}`);
  $('shc').onclick = e => { const li = e.target.closest('.li[data-id]'); if (li) app.openSheet(li.dataset.id); };
  return true;
}
/** Ouvre la fiche de détail d'un élément de graphique (voir les attributs plus haut). Renvoie false s'il n'y a rien à ouvrir. */
export function openDetail(el) {
  let L, head, sub = '', stock = false, month = '';
  if (el.dataset.coh) return openCohort(el.dataset.coh);
  if (el.dataset.dr) {
    const [a, b, ti] = el.dataset.dr.split('|');
    L = app.P.filter(p => sold(p) && bilOk(p) && ok(p.dv) && p.dv >= a && p.dv <= b); head = ti || a;
    if (a.slice(8) === '01' && a.slice(0, 7) === b.slice(0, 7)) month = a.slice(0, 7);
  } else if (el.dataset.dg) {
    const [f, v] = el.dataset.dg.split('|');
    L = app.P.filter(p => sold(p) && bilOk(p) && ok(p.dv) && inPer(p) && field(p, f) === v); head = f === 'wd' ? WD(+v) : f === 'cpt' ? ((app.comptes ? app.comptes() : []).find(c => c.id === v) || {}).n || v : tv(v); sub = bilRange().lbl;
  } else if (el.dataset.ds) {
    const [f, v] = el.dataset.ds.split('|'); stock = true;
    const A = app.P.filter(p => avail(p) && bilOk(p));
    if (f === 'age') { const [lo, hi] = v.split('-').map(Number); L = A.filter(p => age(p) >= lo && age(p) <= hi); head = el.querySelector('.n') ? el.querySelector('.n').textContent : v; } else { L = A.filter(p => (p[f] || 'Non renseigné') === v); head = f === 'cat' || v === 'Non renseigné' ? tv(v) : v; }
    sub = t('Pièces en stock');
  } else return false;
  hideTip();
  let top, list;
  if (stock) {
    L.sort((a, b) => age(b) - age(a));
    top = `<div class="dkp">${box(L.length, t('pièces'))}${box(eurR(L.reduce((s, p) => s + (p.achat || 0), 0)), t('immobilisés'))}${box(L.length ? Math.round(L.reduce((s, p) => s + age(p), 0) / L.length) + ' j' : '—', t('âge moyen'))}</div>`;
    list = L.slice(0, 60).map(stockRow).join('');
  } else {
    const S = stats(L); L.sort((a, b) => (b.dv || '').localeCompare(a.dv || ''));
    top = `<div class="dkp">${box(eurR(S.ca), t('chiffre d\'affaires'))}${box(eurR(S.ben), t('bénéfice net'))}${box(S.n, t(S.n > 1 ? 'ventes' : 'vente'))}${box(S.n ? Math.round(S.marge * 100) + ' %' : '—', t('de marge'))}</div>`;
    list = L.slice(0, 60).map(saleRow).join('');
  }
  const acts = month ? `<div class="acts two"><button type="button" class="btn mint" id="dt_flt">${t('Filtrer le Bilan sur ce mois')}</button>${app.openMonthReport ? `<button type="button" class="btn sec" id="dt_rep">${t('Rapport du mois')}</button>` : ''}</div>` : '';
  showSheet(sheetHead(esc(head)) + (sub ? `<p class="sub">${esc(sub)}</p>` : '') + `<div class="card">${top}</div>${acts}<div class="card"><h3>${t(stock ? 'Pièces · {n}' : 'Ventes · {n}', { n: L.length })}</h3>${list || `<div class="hint">${t('Aucune pièce ici.')}</div>`}${L.length > 60 ? `<div class="hint">${t('{n} de plus', { n: L.length - 60 })}</div>` : ''}</div>`);
  $('shc').onclick = e => {
    const li = e.target.closest('.li[data-id]'); if (li) { app.openSheet(li.dataset.id); return; }
    if (e.target.closest('#dt_flt')) { closeSheet(); filterMonth(month, true); return; }
    if (e.target.closest('#dt_rep')) { closeSheet(); app.openMonthReport(month); }
  };
  return true;
}

/** Filtre tout le Bilan sur un mois (clic sur le grand graphique) ; un nouveau clic sur le même mois revient à la période d'avant. */
export function filterMonth(m, force) {
  const k = 'm:' + m;
  if (app.period === k && !force) app.period = app.periodPrev != null ? app.periodPrev : 30;
  else { if (!(typeof app.period === 'string' && app.period.startsWith('m:'))) app.periodPrev = app.period; app.period = k; }
  hideTip(); app.renderDash();
  if (app.toast) app.toast(app.period === k ? t('Bilan filtré sur {m}', { m: monthLbl(m) }) : t('Filtre du mois retiré'));
}
app.filterBilanMonth = filterMonth;

if (typeof document !== 'undefined') {
  ensure();
  document.addEventListener('pointermove', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = target(e); if (el) showTip(el, e.clientX, e.clientY); else if (cur) hideTip();
  });
  document.addEventListener('click', e => {
    const fm = inRoot(e.target && e.target.closest ? e.target.closest('[data-fm]') : null);
    if (fm) { filterMonth(fm.dataset.fm); return; }
    const det = inRoot(e.target && e.target.closest ? e.target.closest('[data-dr], [data-dg], [data-ds], [data-coh]') : null);
    if (det && openDetail(det)) return;
    const el = target(e);
    if (el) { if (cur === el && e.pointerType && e.pointerType !== 'mouse') hideTip(); else showTip(el, ...at(e, el)); return; }
    if (cur) hideTip();
    /* légende : masquer ou réafficher une série des graphiques en barres */
    const s = e.target && e.target.closest ? e.target.closest('.lgd span') : null; if (!s || !s.closest(ROOT)) return;
    const card = s.closest('.card'); if (!card || !card.querySelector('.mo .pair')) return;
    const k = s.classList.contains('p') ? 'p' : s.classList.contains('s') ? 's' : 'c', off = card.classList.toggle('hide-' + k); s.classList.toggle('off', off);
  });
  addEventListener('scroll', () => { if (cur) hideTip(); }, true);
  /* v86 : au clavier, Entrée ou Espace sur une barre de « Qualité des achats » ouvre son détail */
  document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const q = inRoot(e.target && e.target.closest ? e.target.closest('[data-coh]') : null); if (q) { e.preventDefault(); openCohort(q.dataset.coh); } });
}
