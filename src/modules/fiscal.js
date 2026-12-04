import { app } from '../state.js';
import { $, LSg, LSs, addDays, days, esc, eur, eurR, fd, ok, pad, profit, sold, today } from './core.js';
import { bigEur } from './goals.js';
import { sheetHead, showSheet } from './tools-index.js';
import { showCb } from './coach.js';
import { MOIS } from './gamification.js';
import { finDate } from './finalisation.js';
import { go } from './nav.js';
import { closeSheet } from './piece-sheet.js';
import { RULES, fiscMode, fiscSteps, prorata, syncFisc } from './fiscal-rules.js';
import { openWizard } from './wizard.js';
import { barsHTML, mShort } from './bilan-extra.js';

app.fiscCardHTML = fiscCardHTML;
app.openFisc = openFisc;

/* ===== 2. Ligne fiscale micro-entrepreneur ===== */
export const lastDay = (y, m) => new Date(y, m, 0).getDate();
/* le CA à déclarer = les ventes finalisées dans la période (voir finalisation.js), pas celles faites dans la période */
function caBetween(a, b) { const L = app.P.filter(p => { const d = finDate(p); return d && d >= a && d <= b && d <= today() && app.countsForFisc(p); }), s = L.reduce((t0, p) => t0 + (p.pv || 0), 0); return { ca: s, gross: s, n: L.length }; }
/** Date de la plus ancienne pièce : les périodes de déclaration proposées commencent là. */
export function oldestDate() {
  const L = [];
  app.P.forEach(p => { [p.entree, p.dv, p.pub].forEach(d => { if (ok(d)) L.push(d); }); });
  return L.length ? L.sort()[0] : today();
}
/** Périodes de déclaration, de la plus récente à celle qui contient la plus ancienne pièce. */
export function periodsList(kind) {
  const tdt = new Date(), y = tdt.getFullYear(), m = tdt.getMonth() + 1, old = oldestDate(), out = [];
  kind = kind || app.cfg.periode;
  if (kind === 'T') {
    let q = Math.ceil(m / 3), yy = y;
    for (let i = 0; i < 80; i++) {
      const sm = (q - 1) * 3 + 1, em = sm + 2, end = `${yy}-${pad(em, 2)}-${lastDay(yy, em)}`;
      if (i && end < old) break;
      out.push({ key: yy + '-T' + q, label: t('T') + q + ' ' + yy, start: `${yy}-${pad(sm, 2)}-01`, end, due: q === 4 ? `${yy + 1}-01-31` : `${yy}-${pad(em + 1, 2)}-${lastDay(yy, em + 1)}` });
      q--; if (q === 0) { q = 4; yy--; }
    }
  } else {
    let mm = m, yy = y;
    for (let i = 0; i < 240; i++) {
      const nm = mm === 12 ? 1 : mm + 1, ny = mm === 12 ? yy + 1 : yy, end = `${yy}-${pad(mm, 2)}-${lastDay(yy, mm)}`;
      if (i && end < old) break;
      out.push({ key: yy + '-' + pad(mm, 2), label: MOIS[mm - 1] + ' ' + yy, start: `${yy}-${pad(mm, 2)}-01`, end, due: `${ny}-${pad(nm, 2)}-${lastDay(ny, nm)}` });
      mm--; if (mm === 0) { mm = 12; yy--; }
    }
  }
  return out;
}
export function fiscStatus() {
  const y = new Date().getFullYear(), c = caBetween(y + '-01-01', y + '-12-31').ca, elapsed = Math.max(1, days(y + '-01-01', today()) + 1), yd = ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 366 : 365, proj = c / elapsed * yd;
  const pl = prorata(+app.cfg.plafond || 0, y), pct = pl ? c / pl : 0;
  let cross = null; if (pl && c < pl && proj > pl && c > 0) cross = addDays(y + '-01-01', Math.round(pl / (c / elapsed)));
  const lvl = pct >= 1 ? 'r' : pct >= .9 ? 'r' : pct >= .75 ? 'o' : 'g';
  return { y, ca: c, pl, pct, proj, yd, elapsed, cross, lvl, reste: Math.max(0, pl - c), tva: prorata(+app.cfg.plafondTva || 0, y) };
}
function fiscRuler(pct, v, tot, lab) { return `<div class="gr"><span>${t(lab)}</span><b class="gp gc-${pct >= .9 ? 'r' : pct >= .75 ? 'o' : 'g'}">${Math.round(pct * 100)} %</b></div><div class="rl"><b class="gc-${pct >= .9 ? 'r' : pct >= .75 ? 'o' : 'g'}" style="width:${Math.min(100, pct * 100).toFixed(1)}%"></b></div><div class="gl2">${t('{a} sur {b}', { a: eur(v), b: eur(tot) })}</div>`; }
function fiscCardHTML() { const f = fiscStatus(); if (!f.pl) return ''; return `<button type="button" class="card minic" data-tool="fisc"><span class="l">${t('plafond micro-entrepreneur {y}', { y: f.y })}</span><b>${eurR(f.ca)} <small>${t('sur {n}', { n: eurR(f.pl) })}</small></b><div class="rl dk"><b class="gc-${f.lvl === 'g' ? 'g' : f.lvl === 'o' ? 'o' : 'r'}" style="width:${Math.min(100, f.pct * 100).toFixed(1)}%"></b></div><span class="mini-s">${f.pct >= 1 ? t('Plafond dépassé') : f.cross ? t('À ce rythme : dépassement vers le {d}', { d: fd(f.cross) }) : t('Il te reste {r}', { r: eurR(f.reste) })}</span></button>`; }

/* ---- graphique : chiffre d'affaires cumulé, projection et plafond ---- */
export function fiscChart(f) {
  const W = 340, H = 176, L = 8, R = 8, T = 22, B = 22, iw = W - L - R, ih = H - T - B, y = f.y;
  const doy = d => days(y + '-01-01', d) + 1, x = d => L + iw * Math.min(1, Math.max(0, doy(d) / f.yd));
  const t0 = today(), pts = [[y + '-01-01', 0]];
  for (let m = 1; m <= 12; m++) { const e = y + '-' + pad(m, 2) + '-' + pad(lastDay(y, m), 2); if (e < t0) pts.push([e, caBetween(y + '-01-01', e).ca]); }
  pts.push([t0, f.ca]);
  const top = Math.max(f.pl || 0, f.tva || 0, f.ca, f.proj, 1) * 1.08, Y = v => T + ih * (1 - v / top);
  const line = pts.map(([d, v], i) => (i ? 'L' : 'M') + x(d).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
  const area = line + ` L${x(t0).toFixed(1)} ${Y(0).toFixed(1)} L${x(pts[0][0]).toFixed(1)} ${Y(0).toFixed(1)}Z`;
  const ex = L + iw, hasP = f.ca > 0 && t0 < y + '-12-31';
  const mi = Array.from({ length: 12 }, (_, m) => `<text x="${(L + iw * (doy(y + '-' + pad(m + 1, 2) + '-15') / f.yd)).toFixed(1)}" y="${H - 6}" class="fc-t" text-anchor="middle">${esc(new Date(2000, m, 15).toLocaleDateString(app.LOC, { month: 'narrow' }))}</text>`).join('');
  return `<svg class="fcg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('Chiffre d\'affaires cumulé, projection et plafond'))}">
   ${f.pl ? `<line x1="${L}" x2="${ex}" y1="${Y(f.pl).toFixed(1)}" y2="${Y(f.pl).toFixed(1)}" class="fc-l"/><text x="${L + 2}" y="${(Y(f.pl) - 4).toFixed(1)}" class="fc-t fc-lt">${esc(t('Plafond'))} ${esc(eurR(f.pl))}</text>` : ''}
   ${f.tva ? `<line x1="${L}" x2="${ex}" y1="${Y(f.tva).toFixed(1)}" y2="${Y(f.tva).toFixed(1)}" class="fc-v"/><text x="${L + 2}" y="${(Y(f.tva) - 4).toFixed(1)}" class="fc-t fc-vt">${esc(t('TVA'))} ${esc(eurR(f.tva))}</text>` : ''}
   <path d="${area}" class="fc-f"/><path d="${line}" class="fc-a"/>
   ${hasP ? `<line x1="${x(t0).toFixed(1)}" y1="${Y(f.ca).toFixed(1)}" x2="${ex}" y2="${Y(f.proj).toFixed(1)}" class="fc-p"/><circle cx="${ex}" cy="${Y(f.proj).toFixed(1)}" r="3.5" class="fc-pd"/><text x="${ex - 2}" y="${(Y(f.proj) + (f.proj > top * .5 ? 14 : -7)).toFixed(1)}" class="fc-t" text-anchor="end">${esc(eurR(f.proj))}</text>` : ''}
   <line x1="${x(t0).toFixed(1)}" x2="${x(t0).toFixed(1)}" y1="${T}" y2="${Y(0).toFixed(1)}" class="fc-n"/><circle cx="${x(t0).toFixed(1)}" cy="${Y(f.ca).toFixed(1)}" r="4" class="fc-d"/>
   ${f.cross ? `<circle cx="${x(f.cross).toFixed(1)}" cy="${Y(f.pl).toFixed(1)}" r="4" class="fc-x"/>` : ''}
   ${mi}</svg>
   <div class="fcl"><span class="a">${t('réel')}</span>${hasP ? `<span class="p">${t('projection')}</span>` : ''}${f.pl ? `<span class="l">${t('plafond')}</span>` : ''}</div>`;
}
const projTxt = f => {
  if (!f.ca) return t('Pas encore de vente finalisée cette année : la projection apparaît avec la première.');
  const head = t('À ce rythme : {p} fin {y}', { p: eurR(f.proj), y: f.y }) + (f.pl ? ' (' + t('{p} % du plafond', { p: Math.round(f.proj / f.pl * 100) }) + ')' : '');
  return head + (f.cross ? ' · ' + t('plafond dépassé vers le {d}', { d: fd(f.cross) }) : f.pl ? ' · ' + t('il te reste {r}', { r: eurR(f.reste) }) : '');
};

/* ---- questionnaire ---- */
export function openFiscQ(back) {
  const prev = app.cfg.fiscQ, onb = (app.cfg.onb || {}).statut, a0 = prev || (onb ? { statut: { part: 'part', micro: 'micro', pro: 'autre' }[onb] } : {});
  openWizard({
    title: 'Réglages fiscaux', steps: fiscSteps(), answers: a0,
    onDone: a => { app.setCfg({ fiscQ: a }); syncFisc(); app.toast(t('Réglages fiscaux enregistrés')); app.renderAll(); (back || openFisc)(); },
  });
}
const rulesRows = () => {
  const a = app.cfg.fiscQ || {}, c = app.cfg;
  const L = [[t('Statut'), a.statut === 'micro' ? t('Micro-entrepreneur') : a.statut === 'part' ? t('Particulier') : t('Autre statut')]];
  if (a.statut === 'micro') {
    L.push([t('Plafond de chiffre d\'affaires'), eur(c.plafond)], [t('Franchise de TVA jusqu\'à'), c.plafondTva ? eur(c.plafondTva) : t('TVA facturée')], [t('Cotisations'), String(c.tauxSoc).replace('.', app.DS) + ' %' + (a.acre === 'oui' && c.tauxSoc < RULES.taux ? ' (' + t('avec l\'ACRE') + ')' : '')]);
    if (c.vl) L.push([t('Versement libératoire'), String(c.vl).replace('.', app.DS) + ' %']);
    L.push([t('Déclaration'), c.periode === 'T' ? t('Trimestrielle') : t('Mensuelle')]);
  }
  return `<dl class="kv" style="grid-template-columns:auto 1fr;margin:0 0 10px">${L.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
};

/* ---- écrans ---- */
/* v86 : la ligne fiscale est un onglet du Bilan (« Fiscal ») ; le même contenu sert de fiche quand le Bilan n'a pas d'onglets.
   Le contenu est construit en HTML (fiscTabHTML), les boutons sont gérés par un seul écouteur sur les blocs .bfisc. */
/** Contenu de la ligne fiscale (onglet « Fiscal » du Bilan, ou fiche). */
export function fiscTabHTML() {
  if (!app.cfg.fiscQ) return `<div class="card fzq"><h3>${t('Réglons ta situation')}</h3><p class="sub" style="margin:0 0 12px">${t('Quelques questions pour que Syno applique les bonnes règles (plafond, TVA, cotisations). Tu peux les refaire à tout moment.')}</p><div class="acts"><button type="button" class="btn" id="fs_q">${t('Répondre aux questions')}</button></div></div>`;
  syncFisc();
  if (fiscMode() === 'part') return partHTML();
  const f = fiscStatus();
  const alert = f.pct >= 1 ? { c: 'r', t: t('Plafond dépassé'), x: t('Tu as dépassé le plafond de {p}. Vérifie sans attendre les règles sur autoentrepreneur.urssaf.fr.', { p: eurR(f.pl) }) }
    : f.pct >= .9 ? { c: 'r', t: t('À moins de 10 % du plafond'), x: t('Il te reste {r}. Ralentis ou prépare un changement de régime.', { r: eur(f.reste) }) }
      : f.pct >= .75 ? { c: 'o', t: t('Tu approches du plafond'), x: f.cross ? t('Il te reste {r} : à ce rythme tu le dépasses vers le {d}.', { r: eur(f.reste), d: fd(f.cross) }) : t('Il te reste {r}.', { r: eur(f.reste) }) } : null;
  const head = f.pl ? `<div class="card fzh"><h3>${t('Plafond de chiffre d\'affaires {y}', { y: f.y })}</h3><div class="gbig cd">${bigEur(f.ca)}</div>${fiscRuler(f.pct, f.ca, f.pl, 'plafond micro-entrepreneur')}${f.tva ? fiscRuler(f.ca / f.tva, f.ca, f.tva, 'franchise en base de TVA') : ''}${alert ? `<div class="cl cl-${alert.c}" style="margin:12px 0 0"><i></i><div><b>${esc(alert.t)}</b><span>${esc(alert.x)}</span></div></div>` : ''}</div>
    <div class="card fzc"><h3>${t('Ton année en un coup d\'œil')}</h3>${fiscChart(f)}<div class="gl2" style="margin-top:6px">${projTxt(f)}</div></div>`
    : `<div class="card fzh"><h3>${t('Chiffre d\'affaires finalisé {y}', { y: f.y })}</h3><div class="gbig cd">${bigEur(f.ca)}</div></div>`;
  return head + declMonthsCard(f) + afterCotisCard(f);
}
app.fiscTabHTML = fiscTabHTML;
/* v89 : les mois de l'année en cours : chiffre d'affaires à déclarer (ventes finalisées) et cotisations estimées */
function yearRows(f) {
  const y = f.y, now = today(), per = periodsList(), dec = app.cfg.fiscDeclared || {}, tx = ((+app.cfg.tauxSoc || 0) + (+app.cfg.vl || 0)) / 100, out = [];
  for (let m = 1; m <= 12; m++) {
    const a = y + '-' + pad(m, 2) + '-01'; if (a > now) break;
    const b = y + '-' + pad(m, 2) + '-' + pad(lastDay(y, m), 2), ca = caBetween(a, b).ca, p = per.find(x => x.start <= a && a <= x.end);
    const done = !!(p && dec[p.key]), late = !!(p && !done && p.due < now && caBetween(p.start, p.end).ca > 0);
    const S = app.P.filter(x => sold(x) && ok(x.dv) && x.dv >= a && x.dv <= b && app.countsForFisc(x)), ben = S.reduce((s, x) => s + profit(x), 0), cotV = S.reduce((s, x) => s + (x.pv || 0), 0) * tx;
    out.push({ m: y + '-' + pad(m, 2), ca, cot: ca * tx, done, late, ben, cotV, p });
  }
  return out;
}
/* F1 : chiffre d'affaires à déclarer par mois, avec les cotisations ; ✓ = déclaré, ! = en retard */
function declMonthsCard(f) {
  const L = yearRows(f), ca = L.reduce((s, r) => s + r.ca, 0), cot = L.reduce((s, r) => s + r.cot, 0), late = L.filter(r => r.late);
  const lateP = [...new Set(late.map(r => r.p.label))];
  return `<div class="card fzm"><h3>${t('Chiffre d\'affaires à déclarer par mois')}</h3><p class="sub">${t('Ventes finalisées de {y}, cotisations estimées avec ton taux. ✓ : période déclarée · ! : date limite dépassée.', { y: f.y })}</p>
   <div class="ckey"><b>${eurR(ca)}</b><span>${t('à déclarer depuis janvier · {c} de cotisations', { c: eurR(cot) })}</span></div>
   ${barsHTML(L.map(r => ({ a: r.ca, b: r.cot, l: mShort(r.m), tag: r.done ? '✓' : r.late ? '!' : '', tip: `${mShort(r.m)} · ${t('Chiffre d\'affaires')} ${eurR(r.ca)} · ${t('Cotisations')} ${eurR(r.cot)} · ${r.done ? t('déclaré') : r.late ? t('date limite dépassée') : t('pas encore déclaré')}` })), `<div class="lgd"><span>${t('Chiffre d\'affaires à déclarer')}</span><span class="p">${t('Cotisations')}</span></div>`)}
   <p class="csay">${lateP.length ? t('À déclarer sans attendre : {p}. Marque la déclaration faite dans Rapports PDF, rapport fiscal.', { p: lateP.join(', ') }) : t('Aucune déclaration en retard.')} <button type="button" class="chip sm" data-tool="rapport">${t('Rapport fiscal')} ›</button></p></div>`;
}
/* F3 : ce qu'il te reste après cotisations : bénéfice des ventes du mois moins les cotisations estimées */
function afterCotisCard(f) {
  const L = yearRows(f), ben = L.reduce((s, r) => s + r.ben, 0), cot = L.reduce((s, r) => s + r.cotV, 0), rest = ben - cot;
  return `<div class="card fzk"><h3>${t('Ce qu\'il te reste après cotisations')}</h3><p class="sub">${t('Bénéfice des ventes de chaque mois, puis ce qu\'il en reste une fois les cotisations estimées payées.')}</p>
   <div class="ckey"><b>${eurR(rest)}</b><span>${t('te restent depuis janvier')}</span></div>
   ${barsHTML(L.map(r => ({ a: Math.max(0, r.ben), b: Math.max(0, r.ben - r.cotV), l: mShort(r.m), tag: r.ben ? eurR(r.ben - r.cotV) : '', tip: `${mShort(r.m)} · ${t('Bénéfice net')} ${eurR(r.ben)} · ${t('Cotisations')} ${eurR(r.cotV)} · ${t('Il te reste')} ${eurR(r.ben - r.cotV)}` })), `<div class="lgd"><span>${t('Bénéfice net')}</span><span class="p">${t('Après cotisations')}</span></div>`)}
   <p class="csay">${ben > 0 ? t('Les cotisations prennent {p} % de ton bénéfice cette année.', { p: Math.round(cot / ben * 100) }) : t('Pas encore de bénéfice cette année.')}</p></div>`;
}
/* vendeur particulier : pas de plafond, mais les plateformes déclarent les gros vendeurs à l'administration fiscale */
function partHTML() {
  const y = new Date().getFullYear(), S = app.P.filter(p => sold(p) && ok(p.dv) && p.dv.startsWith(String(y)) && !p.ex), n = S.length, ca = S.reduce((a, p) => a + (p.pv || 0), 0), near = n >= RULES.dac7Ventes * .8 || ca >= RULES.dac7Ca * .8, over = n >= RULES.dac7Ventes || ca >= RULES.dac7Ca;
  return `<div class="card fzh"><h3>${t('Tes ventes {y}', { y })}</h3><div class="gbig cd">${bigEur(ca)}</div><div class="gl2">${tn(n, 'vente', 'ventes')}</div>
   <div class="cl cl-${over ? 'r' : near ? 'o' : 'g'}" style="margin:12px 0 0"><i></i><div><b>${over ? t('Ta plateforme déclare tes ventes') : near ? t('Tu approches du seuil de déclaration') : t('En dessous du seuil de déclaration')}</b><span>${t('Les plateformes transmettent à l\'administration fiscale les vendeurs qui atteignent {a} ventes ou {b} dans l\'année.', { a: RULES.dac7Ventes, b: eur(RULES.dac7Ca) })}</span></div></div></div>
   <div class="card fzc"><p class="sub" style="margin:0">${t('Revendre ses propres affaires n\'est en général pas imposable. Acheter pour revendre de façon régulière, avec un but lucratif, peut relever d\'une activité professionnelle : dans ce cas, il faut un statut (par exemple micro-entrepreneur). Vérifie ta situation sur impots.gouv.fr ou auprès d\'un comptable.')}</p></div>`;
}
/** Ouvre la ligne fiscale : l'onglet « Fiscal » du Bilan, ou une fiche si le Bilan n'a pas d'onglets (aucune pièce). */
function openFisc() {
  closeSheet(); go('dash');
  if (app.setBilTab && document.querySelector('#dsh > .bfisc')) { app.setBilTab('f'); if (typeof scrollTo === 'function') try { scrollTo(0, 0); } catch (e) { /* jsdom */ } return; }
  showSheet(sheetHead(t('Ligne fiscale')) + `<div class="bfisc">${fiscTabHTML()}</div>`);
}
/* v88 : Réglages, carte « Réglages fiscaux » (juste après « Comptes de vente ») */
export function renderFiscSettings() {
  const cc = $('cptc'); if (!cc) return;
  let c = $('fiscc'); if (!c) { cc.insertAdjacentHTML('afterend', '<div class="card" id="fiscc"></div>'); c = $('fiscc'); }
  c.innerHTML = `<h3>${t('Réglages fiscaux')}</h3>${app.cfg.fiscQ ? rulesRows() + `<div class="hint">${t('Réglés d\'après tes réponses : tu ne les modifies pas à la main. Pour les changer, refais le questionnaire.')} ${t('Chiffres 2026 pour la vente de marchandises : vérifie-les sur autoentrepreneur.urssaf.fr. Ces calculs sont des estimations, pas un conseil fiscal.')}</div>` : `<p class="sub">${t('Quelques questions pour que Syno applique les bonnes règles (plafond, TVA, cotisations). Tu peux les refaire à tout moment.')}</p>`}<div class="acts"><button type="button" class="btn sec" data-fsq="1">${t(app.cfg.fiscQ ? 'Refaire le questionnaire' : 'Répondre aux questions')}</button></div>`;
}
app.renderFiscSettings = renderFiscSettings;
if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const b = e.target && e.target.closest ? e.target.closest('.bfisc #fs_q, #fiscc [data-fsq]') : null; if (!b) return;
  if (b.closest('#fiscc')) return openFiscQ(() => { closeSheet(); renderFiscSettings(); });
  openFiscQ();
});
export function checkFiscAlert() { const f = fiscStatus(); if (!f.pl || f.pct < .75 || !$('cb').hidden) return; const lv = f.pct >= 1 ? 3 : f.pct >= .9 ? 2 : 1, k = f.y + ':' + lv; if (LSg('fiscSeen', '') === k) return; LSs('fiscSeen', k); showCb(f.pct >= 1 ? t('Plafond micro dépassé') : f.pct >= .9 ? t('À moins de 10 % du plafond micro') : t('Tu approches du plafond micro ({p} %)', { p: Math.round(f.pct * 100) }), t('Voir'), openFisc); }
