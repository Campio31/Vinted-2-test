import { app } from '../state.js';
import { $, LSg, LSs, addDays, age, avail, days, dj, esc, eur, eurR, ok, pad, profit, sold, title, today } from './core.js';
import { bilCtx, bilOk, bilRange, group, hbars, stats } from './dashboard.js';
import { MOIS } from './gamification.js';
import { sheetHead, showSheet } from './tools-index.js';
import { closeSheet } from './piece-sheet.js';
import { go } from './nav.js';
import { incomplete } from './complete.js';
import { ballotsData } from './ballots-calendar.js';
import { FDN, fitPx, mkCanvas, wrapTxt } from './social.js';
import { shareFiles } from './proofs.js';

/* ---------- Bilan : bénéfice du mois avec le stock acheté, 8 graphiques de plus, rapport mensuel ---------- */
/* Les graphiques et l'indicateur suivent les filtres du Bilan (bilOk). Le rapport mensuel regarde tout le stock et toutes les ventes. */

const sum = (L, f) => L.reduce((a, x) => a + (f(x) || 0), 0);
const ymOf = d => String(d).slice(0, 7);
const dim = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const prevM = m => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 2, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2); };
const monthsBack = n => { const o = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); o.push(d.getFullYear() + '-' + pad(d.getMonth() + 1, 2)); } return o; };
/** v78 : les 12 mois de l'année en cours (janvier à décembre), axe commun de tous les graphiques par mois. */
const yearMonths = () => { const y = today().slice(0, 4); return Array.from({ length: 12 }, (_, i) => y + '-' + pad(i + 1, 2)); };
const mShort = m => new Date(m + '-15T12:00:00').toLocaleDateString(app.LOC, { month: 'short' }).replace('.', '');
const fdd = d => new Date(d + 'T12:00:00').toLocaleDateString(app.LOC, { day: 'numeric', month: 'long' });
/** Détail d'un mois (clic sur un graphique) : « début|fin|titre ». */
const mDr = m => m + '-01|' + m + '-' + pad(dim(m), 2) + '|' + mLong(m);
const mLong = m => MOIS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
const soldIn = (L, m, maxDay) => L.filter(p => sold(p) && ok(p.dv) && p.dv.startsWith(m) && (!maxDay || +p.dv.slice(8, 10) <= maxDay));
const addedIn = (L, m, maxDay) => L.filter(p => ok(p.entree) && p.entree.startsWith(m) && (!maxDay || +p.entree.slice(8, 10) <= maxDay));
const pct = (a, b) => (b ? (a - b) / Math.abs(b) * 100 : null);
const sg = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n));
const wdName = i => new Date(2024, 0, 1 + i).toLocaleDateString(app.LOC, { weekday: 'long' });
const wdOf = d => (new Date(d + 'T12:00:00').getDay() + 6) % 7;

/* ---------- indicateur : bénéfice du mois en comptant tout le stock acheté ce mois-ci ---------- */
export function monthProfit(L, m, maxDay) {
  const S = soldIn(L, m, maxDay), st = stats(S), add = addedIn(L, m, maxDay), cost = sum(add, x => x.achat);
  return { m, ca: st.ca, frais: st.fr, classic: st.ben, nSold: st.n, nAdded: add.length, cost, ben: st.ca - st.fr - cost, kept: add.filter(avail).length };
}
function monthCardHTML() {
  const m = today().slice(0, 7), r = monthProfit(app.P.filter(bilOk), m);
  return `<div class="card bmo"><span class="l">${t('Bénéfice de {m}, achats de stock inclus', { m: MOIS[+m.slice(5, 7) - 1] })}</span>
  <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:2px 0 6px"><b class="bmov" style="font-size:30px;font-variant-numeric:tabular-nums${r.ben < 0 ? ';color:var(--red)' : ''}">${eur(r.ben)}</b><span class="hint" style="margin:0">${t('{c} encaissés − {f} de frais − {a} de stock ajouté', { c: eurR(r.ca), f: eurR(r.frais), a: eurR(r.cost) })}</span></div>
  <div style="display:flex;gap:10px;margin:0 0 6px">${[[eurR(r.ca), tn(r.nSold, 'vente', 'ventes')], [(r.cost > 0 ? '−' : '') + eurR(r.cost), t('stock ajouté : {n}', { n: tn(r.nAdded, 'pièce', 'pièces') })], [eurR(r.classic), t('bénéfice classique')]].map(([v, l]) => `<div style="flex:1;min-width:0"><b style="display:block;font-size:18px;font-variant-numeric:tabular-nums">${v}</b><span class="hint" style="margin:0;display:block;font-size:12px">${esc(l)}</span></div>`).join('')}</div>
  <div class="hint" style="margin:6px 0 8px">${t('Le bénéfice classique ne déduit que le prix d\'achat des pièces vendues. Ici, tout ce que tu as acheté ce mois-ci est déduit, vendu ou non.')}</div>
  <button type="button" class="btn sm mint" data-mrep="1">${t('Rapport du mois')}</button></div>`;
}

/* ---------- petits outils de dessin ---------- */
const card = (title, sub, body) => `<div class="card"><h3>${t(title)}</h3><p class="sub">${sub}</p>${body}</div>`;
const none = () => '<div class="hint">' + t('Pas encore de données.') + '</div>';
/** Courbes : series = [{ v:[nombre|null…], c: couleur, dash }], xl = étiquettes de l'axe, fmt = format des valeurs. */
function lineSVG(series, xl, fmt, label, tipL) {
  const n = Math.max(...series.map(s => s.v.length)), all = series.flatMap(s => s.v.filter(x => x != null));
  if (!all.length) return none();
  const W = 320, H = 150, L = 40, R = 10, T = 16, B = 22, lo = Math.min(0, ...all), hi0 = Math.max(...all, 1), hi = hi0 + (hi0 - lo) * 0.1;
  const X = i => L + (n > 1 ? i * (W - L - R) / (n - 1) : (W - L - R) / 2), Y = v => T + (1 - (v - lo) / ((hi - lo) || 1)) * (H - T - B);
  const grid = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" style="stroke:var(--soft);stroke-width:1"/><text x="${L - 4}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end" style="fill:var(--mute);font-size:9px">${esc(fmt(v))}</text>`).join('');
  const paths = series.map(s => {
    let d = '', pen = false; s.v.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1) + ' '; pen = true; });
    const last = s.v.map((v, i) => [v, i]).filter(x => x[0] != null).pop(), dots = s.dots ? s.v.map((v, i) => v == null ? '' : `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3" style="fill:${s.c}"/>`).join('') : (last ? `<circle cx="${X(last[1]).toFixed(1)}" cy="${Y(last[0]).toFixed(1)}" r="3.5" style="fill:${s.c}"/>` : '');
    const tag = s.tag && last ? `<text x="${Math.min(W - R, X(last[1]) + 2).toFixed(1)}" y="${(Y(last[0]) - 7).toFixed(1)}" text-anchor="end" style="fill:${s.c};font-size:10px;font-weight:700">${esc(fmt(last[0]))}</text>` : '';
    return `<path d="${d}" style="fill:none;stroke:${s.c};stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round${s.dash ? ';stroke-dasharray:5 4' : ''}"/>${dots}${tag}`;
  }).join('');
  const xs = xl.map((l, i) => l ? `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" style="fill:var(--mute);font-size:10px">${esc(l)}</text>` : '').join('');
  /* v76 : zones de survol sur chaque point, avec l'infobulle (nom de la courbe, repère, valeur) */
  const tl = tipL || xl, hits = series.filter(s => !s.noTip).map(s => s.v.map((v, i) => v == null ? '' : `<circle class="hit" cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="7" data-tip="${esc([s.name, tl[i], fmt(v)].filter(Boolean).join(' · '))}"${s.det && s.det[i] ? ` data-dr="${esc(s.det[i])}"` : ''} style="fill:${s.c}"/>`).join('')).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label || '')}" style="display:block;max-width:520px">${grid}${paths}${xs}${hits}</svg>`;
}
/** Colonnes (même dessin que « Six derniers mois ») : cols = [{ a, b?, l, tag }], b = deuxième barre. */
function barsHTML(cols, legend) {
  const mx = Math.max(1, ...cols.map(c => Math.max(c.a, c.b || 0)));
  /* v76 : c.tip = texte de l'infobulle au survol ou au toucher (bilan-interact.js) */
  const tipOf = c => c.tip || [c.l, c.tag != null && c.tag !== '' ? c.tag : c.b == null ? c.a : c.a + ' · ' + c.b].filter(x => x !== '' && x != null).join(' · ');
  return `<div class="mo">${cols.map(c => `<div data-tip="${esc(String(tipOf(c)))}"${c.dr ? ` data-dr="${esc(c.dr)}"` : ''}${c.dg ? ` data-dg="${esc(c.dg)}"` : ''}${c.at ? ' ' + c.at : ''}${c.fm ? ` data-fm="${c.fm}"` : ''}${c.sel ? ' class="sel"' : ''}><b>${c.tag != null ? c.tag : (c.a || '')}</b><div class="pair"><i class="c" style="height:${c.a / mx * 100}%;${c.a ? '' : 'display:none'}${c.b == null ? ';width:70%' : ''}"></i>${c.b == null ? '' : `<i class="p" style="height:${c.b / mx * 100}%;${c.b ? '' : 'display:none'}"></i>`}</div>${esc(c.l)}</div>`).join('')}</div>${legend || ''}`;
}

/* ---------- Finances ---------- */
/** Barre « d'où vient chaque euro » : S = stats des ventes, dep = dépenses de la période. */
function euroBarHTML(S, dep) {
  const rest = S.ca - S.cost - S.fr - dep;
  const parts = [[t('Achat des pièces'), S.cost, 'var(--denim)'], [t('Frais de vente'), S.fr, 'var(--mute)'], [t('Dépenses'), dep, '#e8a33d'], [rest >= 0 ? t('Il te reste') : t('Perte'), Math.abs(rest), rest >= 0 ? 'var(--mint)' : 'var(--red)']].filter(p => p[1] > 0.004);
  const tot = Math.max(S.ca, parts.reduce((a, p) => a + (p[0] === t('Perte') ? 0 : p[1]), 0)) || 1;
  return `<div style="display:flex;height:18px;border-radius:9px;overflow:hidden;background:var(--soft);margin-bottom:10px">${parts.map(p => `<i title="${esc(p[0])}" style="display:block;height:100%;width:${(p[1] / tot * 100).toFixed(2)}%;background:${p[2]}"></i>`).join('')}</div>`
    + parts.map(p => `<div style="display:flex;align-items:center;gap:8px;font-size:14px;margin:4px 0"><i style="width:10px;height:10px;border-radius:50%;background:${p[2]};flex:none"></i><span style="flex:1">${esc(p[0])}</span><b style="font-variant-numeric:tabular-nums">${eurR(p[1])}</b><span style="width:42px;text-align:right;color:var(--mute)">${Math.round(p[1] / S.ca * 100)} %</span></div>`).join('');
}
/* v80 : chaque carte suit le même modèle : le chiffre clé en haut, le graphique, puis une phrase qui dit quoi en retenir */
const keyHTML = (v, l, extra) => `<div class="ckey"><b>${v}</b><span>${l}</span>${extra || ''}</div>`;
const say = s => `<p class="csay">${s}</p>`;
/** Période d'avant, de même durée que celle du Bilan ({ a, b }) ; null pour « Tout ». */
function prevWindow() {
  const r = bilRange(); if (!r.from) return null;
  const to = r.to || today(), n = days(r.from, to) + 1; return { a: addDays(r.from, -n), b: addDays(r.from, -1) };
}
const depIn = (a, b) => sum((app.DEP || []).filter(d => ok(d.date) && (!a || d.date >= a) && (!b || d.date <= b)), d => d.montant);
/* v80 : cascade : encaissé, moins les achats, moins les frais, moins les dépenses = ce qui reste ; comparé à la période d'avant */
function euroCard() {
  const S = bilCtx.S, r = bilRange();
  if (!S || !S.ca) return card('D\'où vient chaque euro', bilCtx.lbl || '', none());
  const dep = depIn(r.from, r.to), rest = S.ca - S.cost - S.fr - dep, pw = prevWindow();
  let cmp = '';
  if (pw) {
    const P = stats(app.P.filter(p => sold(p) && ok(p.dv) && p.dv >= pw.a && p.dv <= pw.b && bilOk(p))), pr = P.ca - P.cost - P.fr - depIn(pw.a, pw.b), d = rest - pr;
    if (P.n && Math.round(d)) cmp = `<i class="bka ${d >= 0 ? 'ok' : 'ko'}">${d >= 0 ? '↑' : '↓'} ${eurR(Math.abs(d))}</i><small>${t('face à la période d\'avant ({v})', { v: eurR(pr) })}</small>`;
  }
  /* v86 : un t-shirt qui se remplit : en bas ce qui te reste (vert), au-dessus ce que coûtent les achats, les frais et les dépenses */
  const parts = [[t('Achat des pièces'), S.cost, '#4F74AE'], [t('Frais de vente'), S.fr, '#8A9099'], [t('Dépenses'), dep, '#E8A33D']].filter(p => p[1] > 0.004);
  const tot = Math.max(S.ca, sum(parts, p => p[1]), 1), pc = v => Math.round(Math.abs(v) / S.ca * 100);
  const stack = (rest > 0 ? [[t('Il te reste'), rest, '#2E9E6B']] : []).concat(parts.slice().reverse());
  const Y0 = 114, HH = 110, id = 'eush' + (++euN);
  let y = Y0; const bands = stack.map(([l, v, c]) => { const h = v / tot * HH; y -= h; return `<rect class="eb" x="0" y="${y.toFixed(2)}" width="120" height="${(h + .3).toFixed(2)}" style="fill:${c}" data-tip="${esc(l + ' · ' + eurR(v) + ' · ' + pc(v) + ' %')}"/>${h >= 13 ? `<text x="60" y="${(y + h / 2 + 4).toFixed(1)}" text-anchor="middle" class="ebt">${pc(v)} %</text>` : ''}`; }).join('');
  const SH = 'M38 8 L48 4 Q60 16 72 4 L82 8 L112 26 L100 48 L88 41 L88 114 L32 114 L32 41 L20 48 L8 26 Z';
  const svg = `<svg class="esh" viewBox="0 0 120 120" role="img" aria-label="${esc(t('D\'où vient chaque euro'))}"><defs><clipPath id="${id}"><path d="${SH}"/></clipPath></defs><g clip-path="url(#${id})"><rect x="0" y="0" width="120" height="120" class="ebg"/><g class="fl">${bands}</g></g><path d="${SH}" class="eol"/><path d="M48 4 Q60 16 72 4" class="eol"/></svg>`;
  const row = (l, v, c, s, cls) => `<div class="wf eu${cls || ''}" data-tip="${esc(l + ' · ' + eurR(Math.abs(v)) + ' · ' + pc(v) + ' %')}"><i class="sw" style="${c ? 'background:' + c : ''}"></i><span class="n">${s ? s + ' ' : ''}${esc(l)}</span><b>${eurR(Math.abs(v))}</b><small>${pc(v)} %</small></div>`;
  const rows = row(t('Encaissé'), S.ca, '', '', ' enc') + parts.map(([l, v, c]) => row(l, v, c, '−')).join('') + row(rest >= 0 ? t('Il te reste') : t('Perte'), rest, rest >= 0 ? '#2E9E6B' : 'var(--red)', '=', ' tot');
  return card('D\'où vient chaque euro', t('Sur {c} encaissés {l}', { c: eurR(S.ca), l: bilCtx.lbl }), keyHTML(eurR(rest), t(rest >= 0 ? 'il te reste' : 'de perte'), cmp) + `<div class="eug">${svg}<div class="eul">${rows}</div></div>`
    + say(rest >= 0 ? t('Le t-shirt, c\'est ce que tu as encaissé. Sur 100 € encaissés, il te reste {r} € (en vert) ; le reste part dans les achats, les frais et les dépenses.', { r: Math.round(rest / S.ca * 100) }) : t('Les achats, les frais et les dépenses dépassent ce que tu as encaissé.')));
}
let euN = 0;
function marginCard() {
  const L = app.P.filter(bilOk), ms = yearMonths().map(m => { const S = stats(soldIn(L, m)); return { m, v: S.n ? Math.round(S.marge * 100) : null, n: S.n }; });
  const sub = t('Part du chiffre d\'affaires qui reste en bénéfice, par mois de vente');
  if (!ms.some(x => x.v != null)) return card('Marge par mois', sub, none());
  return card('Marge par mois', sub, lineSVG([{ v: ms.map(x => x.v), c: 'var(--ink)', dots: true, tag: false, name: t('Marge'), det: ms.map(x => mDr(x.m)) }], ms.map(x => mShort(x.m)), v => Math.round(v) + ' %', t('Marge par mois')) + `<div class="hint" style="margin-top:6px">${ms.filter(x => x.v != null).map(x => mShort(x.m) + ' ' + x.v + ' %').join(' · ')}</div>`);
}
/** Courbe du bénéfice cumulé du mois m face au mois d'avant ; la projection de fin de mois n'existe que pour le mois en cours. */
function cumulChart(L, m) {
  const pm = prevM(m), nd = dim(m), isCur = m === today().slice(0, 7), dn = isCur ? +today().slice(8, 10) : nd;
  const daily = mm => { const a = new Array(dim(mm) + 1).fill(0); soldIn(L, mm).forEach(p => { a[+p.dv.slice(8, 10)] += profit(p); }); return a; };
  const cur = daily(m), old = daily(pm), cumu = (a, upto) => { let c = 0; const o = []; for (let d = 1; d <= upto; d++) { c += a[d] || 0; o.push(c); } return o; };
  const A = cumu(cur, dn), B = cumu(old, dim(pm)), so = A[A.length - 1] || 0, proj = dn ? so / dn * nd : 0;
  if (!so && !B.some(Boolean)) return null;
  const nn = Math.max(nd, B.length), pad0 = a => a.concat(new Array(Math.max(0, nn - a.length)).fill(null));
  const projS = new Array(nn).fill(null); if (isCur) for (let i = dn - 1; i <= nd - 1; i++) projS[i] = nd > dn ? so + (proj - so) * (i - (dn - 1)) / (nd - dn) : so;
  const xl = Array.from({ length: nn }, (_, i) => ([0, 6, 13, 20, 27].includes(i) ? String(i + 1) : ''));
  const dD = mm => Array.from({ length: nn }, (_, i) => { const d = mm + '-' + pad(i + 1, 2); return i < dim(mm) ? d + '|' + d + '|' + fdd(d) : ''; });
  const ser = [{ det: dD(pm), v: pad0(B), c: 'var(--mute)', name: isCur ? t('Mois dernier') : mShort(pm) }]; if (isCur) ser.push({ v: projS, c: 'var(--mint)', dash: true, name: t('Projection') }); ser.push({ det: dD(m), v: pad0(A), c: 'var(--ink)', tag: true, name: isCur ? t('Ce mois-ci') : mShort(m) });
  return { so, proj, isCur, html: lineSVG(ser, xl, v => eurR(v), t('Bénéfice cumulé du mois'), Array.from({ length: nn }, (_, i) => t('jour {n}', { n: i + 1 })))
    + `<div class="lgd"><span style="color:var(--ink)">${isCur ? t('Ce mois-ci') : mShort(m)}</span><span style="color:var(--mute)">${isCur ? t('Mois dernier') : mShort(pm)}</span>${isCur ? `<span style="color:var(--mint)">${t('Projection')}</span>` : ''}</div>` };
}
function cumulCard() {
  const m = today().slice(0, 7), pm = prevM(m), ch = cumulChart(app.P.filter(bilOk), m);
  if (!ch) return card('Bénéfice cumulé du mois', MOIS[+m.slice(5, 7) - 1], none());
  return card('Bénéfice cumulé du mois', t('{m} face à {p}, bénéfice sur les pièces vendues', { m: MOIS[+m.slice(5, 7) - 1], p: MOIS[+pm.slice(5, 7) - 1] }), ch.html + `<div class="hint" style="margin-top:6px">${t('À ce rythme, tu finis le mois autour de {v}.', { v: eurR(ch.proj) })}</div>`);
}

/* ---------- Activité ---------- */
/* v80 : colonnes du lundi au dimanche : les ventes et les mises en ligne de chaque jour, pour savoir quand publier */
function weekdayCard() {
  const S = bilCtx.inP || [], lbl = bilCtx.lbl || '', r = bilRange();
  if (!S.length) return card('Ventes par jour de semaine', lbl, none());
  const rows = Array.from({ length: 7 }, (_, i) => ({ k: wdName(i), v: 0, ca: 0, pub: 0 }));
  S.filter(p => ok(p.dv)).forEach(p => { const x = rows[wdOf(p.dv)]; x.v++; x.ca += p.pv || 0; });
  app.P.filter(p => bilOk(p) && ok(p.pub) && (!r.from || p.pub >= r.from) && (!r.to || p.pub <= r.to)).forEach(p => { rows[wdOf(p.pub)].pub++; });
  const best = rows.reduce((a, x) => (x.v > a.v ? x : a), rows[0]), bi = rows.indexOf(best), veille = rows[(bi + 6) % 7].k;
  const cols = rows.map((x, i) => ({ dg: 'wd|' + i, a: x.v, b: x.pub, l: new Date(2024, 0, 1 + i).toLocaleDateString(app.LOC, { weekday: 'short' }).replace('.', ''), tag: x.v || '', tip: `${x.k} · ${tn(x.v, 'vente', 'ventes')} · ${eurR(x.ca)} · ${t('{n} mises en ligne', { n: x.pub })}` }));
  return card('Ventes par jour de semaine', t('Ventes et mises en ligne {l}', { l: lbl }), keyHTML(best.k, t('{p} % des ventes', { p: Math.round(best.v / S.length * 100) })) + barsHTML(cols, `<div class="lgd"><span>${t('Ventes')}</span><span class="p">${t('Mises en ligne')}</span></div>`) + say(t('Tu vends le plus le {d} : publie le {v} pour être en tête des résultats.', { d: best.k, v: veille })));
}
function weeklyCard() {
  const L = app.P.filter(bilOk), wd = (new Date().getDay() + 6) % 7, mon = addDays(today(), -wd), cols = [];
  for (let i = 11; i >= 0; i--) { const a = addDays(mon, -7 * i), b = addDays(a, 6); cols.push({ dr: a + '|' + b + '|' + t('Semaine du {d}', { d: fdd(a) }), a: L.filter(p => sold(p) && ok(p.dv) && p.dv >= a && p.dv <= b).length, l: i % 2 ? '' : (+a.slice(8, 10)) + '/' + (+a.slice(5, 7)) }); }
  const sub = t('Ventes par semaine, sur les 12 dernières semaines');
  if (!cols.some(c => c.a)) return card('Ventes semaine par semaine', sub, none());
  const tot = sum(cols, c => c.a), avg = tot / 12;
  return card('Ventes semaine par semaine', sub, barsHTML(cols) + `<div class="hint">${t('{a} ventes en moyenne par semaine', { a: (Math.round(avg * 10) / 10).toString().replace('.', app.DS || ',') })}</div>`);
}

/* ---------- Stock ---------- */
/* v80 : couleurs des tranches d'âge, du vert (récent) au rouge (ancien) */
const AGEC = ['#2E9E6B', '#8DBF4A', '#E0A23A', '#D64545'];
const ageCol = a => AGEC[a < 15 ? 0 : a < 30 ? 1 : a < 60 ? 2 : 3];
function ageCard() {
  const A = app.P.filter(p => avail(p) && bilOk(p)), sub = t('Depuis l\'entrée en stock');
  if (!A.length) return card('Ancienneté du stock', sub, none());
  const B = [[0, 14, 'Moins de 15 jours'], [15, 29, '15 à 29 jours'], [30, 59, '30 à 59 jours'], [60, 1e9, '60 jours et plus']];
  const G = B.map(([a, b, l]) => { const g = A.filter(p => age(p) >= a && age(p) <= b); return { a, b, l: t(l), n: g.length, v: sum(g, x => x.achat) }; });
  const tot = sum(G, x => x.v), mx = Math.max(1, ...G.map(x => x.n)), old = G[3];
  const rows = G.map((x, i) => `<div class="hb" data-ds="age|${x.a}-${x.b}" data-tip="${esc(x.l + ' · ' + tn(x.n, 'pièce', 'pièces') + ' · ' + t('{c} immobilisés', { c: eurR(x.v) }))}"><span class="n">${esc(x.l)}</span><div class="tr"><i style="width:${(x.n / mx * 100).toFixed(1)}%;background:${AGEC[i]}"></i></div><span class="v">${x.n}</span><small>${x.n ? t('{c} immobilisés', { c: eurR(x.v) }) : ''}</small></div>`).join('');
  return card('Ancienneté du stock', sub, keyHTML(eurR(tot), t('immobilisés dans le stock'), old.n ? `<small>${t('dont {c} depuis 60 jours et plus', { c: eurR(old.v) })}</small>` : '') + rows
    + say(old.n ? t('{p} % de ton stock a 60 jours et plus : baisse les prix ou relance ces pièces.', { p: Math.round(old.n / A.length * 100) }) : t('Aucune pièce n\'a 60 jours et plus : ton stock tourne bien.')));
}
/** Pavés : découpe le rectangle (x, y, w, h) en parts proportionnelles à v (items triés du plus grand au plus petit). */
function treemap(items, x, y, w, h, out) {
  if (!items.length) return out;
  if (items.length === 1) { out.push(Object.assign({}, items[0], { x, y, w, h })); return out; }
  const tot = sum(items, i => i.v) || 1; let acc = 0, k = 0;
  while (k < items.length - 1 && acc + items[k].v <= tot / 2) { acc += items[k].v; k++; }
  if (!k) { acc = items[0].v; k = 1; }
  const A = items.slice(0, k), B = items.slice(k), f = acc / tot;
  if (w >= h) { treemap(A, x, y, w * f, h, out); treemap(B, x + w * f, y, w * (1 - f), h, out); } else { treemap(A, x, y, w, h * f, out); treemap(B, x, y + h * f, w, h * (1 - f), out); }
  return out;
}
/* v84 : pastilles « Catégorie, Marque, Taille » (comme « Ce qui se vend ») ; le choix est retenu par graphique */
const BYS = [['cat', 'Catégorie'], ['marque', 'Marque'], ['taille', 'Taille']];
const byOf = key => { const b = LSg(key, 'cat'); return BYS.some(x => x[0] === b) ? b : 'cat'; };
const byChips = (key, by) => `<div class="chips csv" role="group" aria-label="${esc(t('Classer par'))}">${BYS.map(([k, l]) => `<button type="button" class="chip sm${k === by ? ' on' : ''}" data-csb="${key}|${k}">${t(l)}</button>`).join('')}</div>`;
const byLab = (by, k) => (by === 'cat' || k === 'Non renseigné' ? tv(k) : k);
/* v86 : après un changement de pastille, la carte reste au même endroit de l'écran (la page ne remonte plus) */
export function keepDashPos(el, fn) {
  const c = el.closest('[data-bk]'), k = c && c.dataset.bk, y0 = c ? c.getBoundingClientRect().top : 0;
  fn(); if (!k) return;
  const n = [...document.querySelectorAll('#dsh [data-bk]')].find(e => e.dataset.bk === k), d = n ? n.getBoundingClientRect().top - y0 : 0;
  if (Math.abs(d) > 1 && typeof scrollBy === 'function') try { scrollBy(0, d); } catch (e) { /* jsdom */ }
}
app.keepDashPos = keepDashPos;
if (typeof document !== 'undefined') $('dsh').addEventListener('click', e => { const b = e.target.closest('[data-csb]'); if (!b) return; const [k, v] = b.dataset.csb.split('|'); keepDashPos(b, () => { LSs(k, v); app.renderDash(); }); });
/* v80 : pavés : la taille montre la valeur d'achat, la couleur l'âge moyen */
function valueCard() {
  const A = app.P.filter(p => avail(p) && bilOk(p)), by = byOf('valBy'), sub = t('Prix d\'achat des pièces en stock'), chips = byChips('valBy', by);
  if (!A.length) return card('Valeur du stock par catégorie', sub, chips + none());
  const g = {}; A.forEach(p => { const k = p[by] || 'Non renseigné'; const o = (g[k] = g[k] || { k, v: 0, n: 0, ag: 0 }); o.v += p.achat || 0; o.n++; o.ag += age(p); });
  let L = Object.values(g).map(o => Object.assign(o, { ag: o.ag / o.n }));
  const useN = !L.some(o => o.v > 0); if (useN) L.forEach(o => { o.v = o.n; });
  L = L.filter(o => o.v > 0).sort((a, b) => b.v - a.v);
  const tot = sum(L, o => o.v), tiles = treemap(L, 0, 0, 200, 100, []);
  const html = tiles.map(o => { const c = ageCol(o.ag), big = o.w > 26 && o.h > 22; return `<div data-ds="${by}|${esc(o.k)}" data-tip="${esc(byLab(by, o.k) + ' · ' + (useN ? tn(o.n, 'pièce', 'pièces') : eurR(o.v) + ' · ' + tn(o.n, 'pièce', 'pièces')) + ' · ' + t('âge moyen') + ' ' + Math.round(o.ag) + ' j')}" style="left:${(o.x / 2).toFixed(2)}%;top:${o.y.toFixed(2)}%;width:${(o.w / 2).toFixed(2)}%;height:${o.h.toFixed(2)}%;background:color-mix(in srgb,${c} 28%,var(--card));border-left:4px solid ${c}">${big ? `<b>${esc(byLab(by, o.k))}</b><small>${useN ? o.n : eurR(o.v)} · ${Math.round(o.ag)} j</small>` : ''}</div>`; }).join('');
  const lg = `<div class="tml">${[['Moins de 15 jours', 0], ['15 à 29 jours', 1], ['30 à 59 jours', 2], ['60 jours et plus', 3]].map(([l, i]) => `<span><i style="background:${AGEC[i]}"></i>${t(l)}</span>`).join('')}</div>`;
  const top = L[0];
  return card('Valeur du stock par catégorie', sub, chips + keyHTML(useN ? tn(A.length, 'pièce', 'pièces') : eurR(tot), t(by === 'marque' ? 'en stock, par marque' : by === 'taille' ? 'en stock, par taille' : 'en stock, par catégorie')) + `<div class="tm">${html}</div>` + lg
    + say(t('{c} pèse {p} % de ton stock, avec un âge moyen de {a} jours.', { c: byLab(by, top.k), p: Math.round(top.v / tot * 100), a: Math.round(top.ag) })));
}
/* v80 : barres des entrées et des sorties, plus la courbe du nombre de pièces en stock à la fin de chaque mois */
function flowCard() {
  const L = app.P.filter(bilOk), ms = yearMonths(), cur = today().slice(0, 7), sub = t('Pièces ajoutées et pièces vendues, par mois');
  const endM = m => (m === cur ? today() : m + '-' + pad(dim(m), 2));
  const lvl = ms.map(m => (m > cur ? null : L.filter(p => ok(p.entree) && p.entree <= endM(m) && !(sold(p) && ok(p.dv) && p.dv <= endM(m))).length));
  const cols = ms.map((m, i) => { const a = addedIn(L, m).length, b = soldIn(L, m).length; return { dr: mDr(m), a, b, l: mShort(m), tag: a || b ? a + ' · ' + b : '', tip: `${mLong(m)} · ${t('Ajoutées')} ${a} · ${t('Vendues')} ${b}${lvl[i] == null ? '' : ' · ' + t('{n} en stock', { n: lvl[i] })}` }; });
  if (!cols.some(c => c.a || c.b)) return card('Entrées et sorties par mois', sub, none());
  const ad = sum(cols, c => c.a), so = sum(cols, c => c.b), mx = Math.max(1, ...lvl.filter(v => v != null));
  const pts = lvl.map((v, i) => (v == null ? null : `${(i + 0.5) * 100},${(100 - v / mx * 90).toFixed(1)}`)).filter(Boolean).join(' ');
  const line = `<svg class="stl" viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" vector-effect="non-scaling-stroke"/></svg>`;
  const now = lvl.filter(v => v != null).pop() || 0, jan = lvl[0] == null ? now : lvl[0];
  return card('Entrées et sorties par mois', sub, keyHTML(sg(now - jan), t('pièces en stock depuis janvier ({n} aujourd\'hui)', { n: now })) + `<div class="stw">${barsHTML(cols)}${line}</div><div class="lgd"><span>${t('Ajoutées')}</span><span class="p">${t('Vendues')}</span><span class="s">${t('En stock en fin de mois')}</span></div>`
    + say(ad > so ? t('Ton stock grossit : {a} pièces ajoutées pour {b} vendues.', { a: ad, b: so }) : t('Ton stock diminue : {a} pièces ajoutées pour {b} vendues.', { a: ad, b: so })));
}
/* v80 : rentabilité par lieu d'achat : coût moyen, marge, délai, part vendue */
function provCard() {
  const P = app.P.filter(p => bilOk(p) && p.prov); if (!P.length) return '';
  const g = {}; P.forEach(p => { (g[p.prov] = g[p.prov] || []).push(p); });
  const R = Object.entries(g).map(([k, L]) => { const S = L.filter(sold), st = stats(S); return { k, n: L.length, s: S.length, rate: S.length / L.length, cost: sum(L, x => x.achat) / L.length, marge: st.n ? st.marge * 100 : null, delai: st.n ? st.delai : null, ben: st.ben }; }).sort((a, b) => b.ben - a.ben);
  const best = R.filter(r => r.s >= 2 && r.marge != null).sort((a, b) => b.marge - a.marge)[0];
  const head = `<div class="ptr ph"><span>${t('Lieu d\'achat')}</span><span>${t('Coût moyen')}</span><span>${t('Marge')}</span><span>${t('Délai')}</span><span>${t('Vendues')}</span></div>`;
  const rows = R.map(r => `<div class="ptr" data-dg="${esc('prov|' + r.k)}" data-tip="${esc(tv(r.k) + ' · ' + t('{a} vendues sur {b}', { a: r.s, b: r.n }) + ' · ' + t('Bénéfice net') + ' ' + eurR(r.ben))}"><span><b>${esc(tv(r.k))}</b><small>${tn(r.n, 'pièce', 'pièces')}</small></span><span>${eurR(r.cost)}</span><span>${r.marge == null ? '—' : Math.round(r.marge) + ' %'}</span><span>${r.delai == null ? '—' : dj(r.delai)}</span><span><em><u style="width:${Math.round(r.rate * 100)}%"></u></em>${Math.round(r.rate * 100)} %</span></div>`).join('');
  return card('Provenance', t('Rentabilité de chaque lieu d\'achat, toutes tes pièces'), (best ? keyHTML(tv(best.k), t('meilleure marge : {m} %', { m: Math.round(best.marge) })) : '') + `<div class="ptab">${head}${rows}</div>` + say(best ? t('Les pièces achetées à {k} gardent le plus de marge : achètes-en davantage là-bas.', { k: tv(best.k) }) : t('Vends au moins 2 pièces d\'un même lieu pour comparer.')));
}
/* ---------- v83 : un 4e graphique pour Finance, deux pour Activité, et cinq autres dans « En cours » ---------- */
const tSoc = () => +app.cfg.tauxSoc || 0;
const futM = m => m > today().slice(0, 7);
const delayOfP = p => { const f = ok(p.pub) ? p.pub : ok(p.entree) ? p.entree : ''; return f && ok(p.dv) ? Math.max(0, days(f, p.dv)) : null; };
/* Finance : ce qu'il te reste vraiment chaque mois (ventes − frais − stock acheté − cotisations estimées) */
/** v84 : plusieurs barres par mois : cols = [{ v: [nombres…], l, tag, tip, dr }], cs = couleurs des séries. */
function multiBarsHTML(cols, cs, legend) {
  const mx = Math.max(1, ...cols.flatMap(c => c.v.map(v => Math.abs(v || 0))));
  return `<div class="mo mq">${cols.map(c => `<div data-tip="${esc(c.tip || c.l)}"${c.dr ? ` data-dr="${esc(c.dr)}"` : ''}><b>${c.tag || ''}</b><div class="pair q${cs.length}">${c.v.map((v, i) => `<i class="s${i}${v < 0 ? ' neg' : ''}" style="height:${(Math.abs(v || 0) / mx * 100).toFixed(1)}%;background:${cs[i]}${v ? '' : ';display:none'}"></i>`).join('')}</div>${esc(c.l)}</div>`).join('')}</div>${legend || ''}`;
}
function resteCard() {
  const L = app.P.filter(bilOk), tx = tSoc(), y = today().slice(0, 4);
  const R = yearMonths().map(m => { const S = stats(soldIn(L, m)), st = sum(addedIn(L, m), x => x.achat), co = S.ca * tx / 100; return { m, ca: S.ca, ben: S.ben, fr: S.fr, st, co, b2: S.ben - st, r: S.ben - st - co }; });
  const ca = sum(R, x => x.ca), rest = sum(R, x => x.r);
  if (!R.some(x => x.ca || x.st)) return card('Ce qu\'il te reste vraiment', t('Par mois, de janvier à décembre {y}.', { y }), none());
  /* v84 : 4 barres par mois : chiffre d'affaires, bénéfice, bénéfice moins le stock acheté ce mois-ci, puis moins aussi les cotisations estimées */
  const CS = ['var(--ink)', '#4DAE80', '#E0A23A', '#2E6FB5'], LB = [t('Chiffre d\'affaires'), t('Bénéfice net'), t('− stock acheté'), t('− cotisations')];
  const cols = R.map(x => ({ v: futM(x.m) ? [0, 0, 0, 0] : [x.ca, x.ben, x.b2, x.r], l: mShort(x.m), dr: futM(x.m) ? '' : mDr(x.m), tag: futM(x.m) || !(x.ca || x.st) ? '' : eurR(x.r), tip: `${mLong(x.m)} · ${t('Chiffre d\'affaires')} ${eurR(x.ca)} · ${t('Bénéfice net')} ${eurR(x.ben)} · ${t('Moins le stock acheté ({s})', { s: eurR(x.st) })} ${eurR(x.b2)}${tx ? ` · ${t('Moins les cotisations estimées ({c})', { c: eurR(x.co) })} ${eurR(x.r)}` : ''}` }));
  return card('Ce qu\'il te reste vraiment', tx ? t('Chaque mois de {y} : le chiffre d\'affaires, le bénéfice, le bénéfice moins le stock acheté ce mois-ci, puis moins aussi les cotisations estimées.', { y }) : t('Chaque mois de {y} : le chiffre d\'affaires, le bénéfice, puis le bénéfice moins le stock acheté ce mois-ci. Renseigne ton statut fiscal pour déduire aussi les cotisations.', { y }),
    keyHTML(eurR(rest), t('il te reste sur l\'année')) + multiBarsHTML(cols, CS, `<div class="lgd mql">${LB.map((l, i) => `<span style="--c:${CS[i]}">${esc(l)}</span>`).join('')}</div><div class="hint">${t('Barre en pointillés rouges : le montant est négatif.')}</div>`)
    + say(ca ? t('Sur {y}, il te reste {p} % de ce que tu encaisses, une fois tout payé.', { y, p: Math.round(rest / ca * 100) }) : t('Tu as acheté du stock mais rien vendu cette année pour l\'instant.')));
}
/* Activité : mises en ligne face aux ventes, par mois */
function pubVsSoldCard() {
  const L = app.P.filter(bilOk), y = today().slice(0, 4), ms = yearMonths();
  const R = ms.map(m => ({ m, v: soldIn(L, m).length, p: L.filter(x => ok(x.pub) && x.pub.startsWith(m)).length }));
  if (!R.some(x => x.v || x.p)) return card('Mises en ligne face aux ventes', t('Par mois, de janvier à décembre {y}.', { y }), none());
  const cur = R.find(x => x.m === today().slice(0, 7)) || R[0], last = R.filter(x => !futM(x.m) && (x.v || x.p)).slice(-3), pv = sum(last, x => x.p), vv = sum(last, x => x.v);
  return card('Mises en ligne face aux ventes', t('Pièces mises en ligne et pièces vendues chaque mois de {y}.', { y }),
    keyHTML(`${cur.p} / ${cur.v}`, t('mises en ligne / ventes ce mois-ci'))
    + barsHTML(R.map(x => ({ a: x.p, b: x.v, l: mShort(x.m), dr: futM(x.m) ? '' : mDr(x.m), tag: x.p || x.v ? x.p + ' / ' + x.v : '', tip: `${mLong(x.m)} · ${tn(x.p, 'mise en ligne', 'mises en ligne')} · ${tn(x.v, 'vente', 'ventes')}` })), `<div class="lgd"><span>${t('Mises en ligne')}</span><span class="p">${t('Ventes')}</span></div>`)
    + say(pv >= vv ? t('Sur les 3 derniers mois, tu publies au moins autant que tu vends : ton stock en ligne tient.') : t('Sur les 3 derniers mois, tu vends plus que tu ne publies : ton stock en ligne diminue, pense à remettre des pièces.')));
}
/* Activité : délai avant la vente, par catégorie (période du Bilan) */
function delayCatCard() {
  const by = byOf('dlyBy'), chips = byChips('dlyBy', by), g = {}; (bilCtx.inP || []).forEach(p => { const d = delayOfP(p); if (d == null) return; const k = p[by] || 'Non renseigné'; (g[k] = g[k] || []).push(d); });
  const rows = Object.entries(g).map(([k, l]) => ({ k, v: Math.round(sum(l, x => x) / l.length), n: l.length, g: by + '|' + k })).sort((a, b) => a.v - b.v).slice(0, 8);
  if (!rows.length) return card('Délai avant la vente par catégorie', bilCtx.lbl || '', chips + none());
  const fast = rows[0], slow = rows[rows.length - 1];
  return card('Délai avant la vente par catégorie', t('Temps moyen entre la mise en ligne et la vente, sur la période ({l}). Touche une ligne pour voir ses ventes.', { l: bilCtx.lbl || '' }),
    chips + keyHTML(esc(byLab(by, fast.k)), t('part le plus vite : {d}', { d: dj(fast.v) })) + hbars(rows.map(r => ({ k: byLab(by, r.k), v: r.v, g: r.g, sub: tn(r.n, 'vente', 'ventes') })), v => dj(v))
    + say(rows.length > 1 ? t('« {c} » met le plus de temps à partir ({d}) : baisse un peu le prix ou soigne les photos.', { c: byLab(by, slow.k), d: dj(slow.v) }) : t('Une seule ligne sur la période.')));
}
/* En cours : frais par mois (estimation emballage, port, commission d'après les réglages) */
function feesCard() {
  const L = app.P.filter(bilOk), y = today().slice(0, 4), emb = +app.cfg.emb || 0, port = +app.cfg.port || 0;
  const R = yearMonths().map(m => { const S = soldIn(L, m), fr = sum(S, x => x.frais), pe = Math.min(fr, S.length * (emb + port)); return { m, fr, com: Math.max(0, fr - pe), pe }; });
  const tot = sum(R, x => x.fr), com = sum(R, x => x.com);
  if (!tot) return card('Frais par mois', t('Par mois, de janvier à décembre {y}.', { y }), none());
  return card('Frais par mois', t('Frais retenus sur tes ventes chaque mois de {y}. La part commission est estimée d\'après tes réglages (emballage et port).', { y }),
    keyHTML(eurR(tot), t('de frais sur l\'année')) + barsHTML(R.map(x => ({ a: x.fr, b: x.com, l: mShort(x.m), dr: futM(x.m) ? '' : mDr(x.m), tag: x.fr ? eurR(x.fr) : '', tip: `${mLong(x.m)} · ${t('Tous les frais')} ${eurR(x.fr)} · ${t('Commissions')} ${eurR(x.com)} · ${t('Emballage et port')} ${eurR(x.pe)}` })), `<div class="lgd"><span>${t('Tous les frais')}</span><span class="p">${t('Commissions')}</span></div>`)
    + say(t('Environ {p} % de tes frais sont des commissions de plateforme, le reste part dans l\'emballage et le port.', { p: Math.round(com / tot * 100) })));
}
/* En cours : panier moyen et bénéfice par vente, par mois */
function basketCard() {
  const L = app.P.filter(bilOk), y = today().slice(0, 4), R = yearMonths().map(m => { const S = stats(soldIn(L, m)); return { m, n: S.n, pa: S.n ? S.ca / S.n : 0, bv: S.n ? S.ben / S.n : 0 }; });
  const D = R.filter(x => x.n);
  if (!D.length) return card('Panier moyen et bénéfice par vente', t('Par mois, de janvier à décembre {y}.', { y }), none());
  const a = D[0], b = D[D.length - 1];
  return card('Panier moyen et bénéfice par vente', t('Prix de vente moyen et bénéfice moyen d\'une pièce, chaque mois de {y}.', { y }),
    keyHTML(eurR(b.pa), t('panier moyen en {m}', { m: mLong(b.m) })) + barsHTML(R.map(x => ({ a: x.pa, b: Math.max(0, x.bv), l: mShort(x.m), dr: futM(x.m) ? '' : mDr(x.m), tag: x.n ? eurR(x.pa) : '', tip: `${mLong(x.m)} · ${t('Panier moyen')} ${eurR(x.pa)} · ${t('Bénéfice par vente')} ${eurR(x.bv)}` })), `<div class="lgd"><span>${t('Panier moyen')}</span><span class="p">${t('Bénéfice par vente')}</span></div>`)
    + say(D.length > 1 ? (b.pa >= a.pa ? t('Tu vends plus cher qu\'en {m} : {a} contre {b}.', { m: mLong(a.m), a: eurR(b.pa), b: eurR(a.pa) }) : t('Tu vends moins cher qu\'en {m} : {a} contre {b}.', { m: mLong(a.m), a: eurR(b.pa), b: eurR(a.pa) })) : t('Il faut au moins deux mois de ventes pour comparer.')));
}
/* En cours : prix d'achat face au prix de vente, une pièce par point (période du Bilan) */
function scatterCard() {
  const L = (bilCtx.inP || []).filter(p => (p.achat || 0) > 0 && (p.pv || 0) > 0);
  if (L.length < 2) return card('Prix d\'achat face au prix de vente', bilCtx.lbl || '', none());
  const W = 320, H = 200, LX = 34, B = 22, T = 8, R = 8, mx = Math.max(...L.map(p => p.achat)) * 1.1, my = Math.max(...L.map(p => p.pv)) * 1.1;
  const X = v => LX + v / mx * (W - LX - R), Y = v => H - B - v / my * (H - B - T);
  const ln = (k, c) => { const x2 = Math.min(mx, my / k); return `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(x2).toFixed(1)}" y2="${Y(x2 * k).toFixed(1)}" style="stroke:${c};stroke-dasharray:4 3;stroke-width:1"/>`; };
  const pts = L.map(p => { const r = p.pv / p.achat, c = r >= 3 ? '#2E7D57' : r >= 2 ? '#4DAE80' : r >= 1.3 ? '#E0A23A' : '#D64545'; return `<circle cx="${X(p.achat).toFixed(1)}" cy="${Y(p.pv).toFixed(1)}" r="5" style="fill:${c};opacity:.85" data-tip="${esc(title(p) + ' · ' + t('acheté {a}, vendu {v}', { a: eurR(p.achat), v: eurR(p.pv) }) + ' · ×' + r.toFixed(1).replace('.', app.DS || ','))}"/>`; }).join('');
  const ax = `<line x1="${LX}" y1="${H - B}" x2="${W - R}" y2="${H - B}" style="stroke:var(--line)"/><line x1="${LX}" y1="${T}" x2="${LX}" y2="${H - B}" style="stroke:var(--line)"/><text x="${W - R}" y="${H - 6}" text-anchor="end" style="fill:var(--mute);font-size:9px">${esc(t('prix d\'achat'))} · ${eurR(mx)}</text><text x="${LX - 4}" y="${T + 8}" text-anchor="end" style="fill:var(--mute);font-size:9px">${eurR(my)}</text><text x="${LX + 2}" y="${T + 8}" style="fill:var(--mute);font-size:9px">${esc(t('prix de vente'))}</text>`;
  const low = L.filter(p => p.pv / p.achat < 1.3).length, x2 = L.filter(p => p.pv / p.achat >= 2).length;
  return card('Prix d\'achat face au prix de vente', t('Une pièce par point, sur la période ({l}). Trait clair : vendu au même prix ; trait foncé : vendu deux fois plus cher.', { l: bilCtx.lbl || '' }),
    keyHTML(Math.round(x2 / L.length * 100) + ' %', t('des pièces vendues au moins deux fois leur prix d\'achat'))
    + `<svg viewBox="0 0 ${W} ${H}" class="scat" role="img" aria-label="${esc(t('Prix d\'achat face au prix de vente'))}">${ax}${ln(1, 'var(--mute)')}${ln(2, 'var(--ink)')}${pts}</svg>`
    + say(low ? t('{n} pièce(s) vendue(s) à moins de 1,3 fois leur prix d\'achat : ce sont les achats à éviter.', { n: low }) : t('Toutes tes ventes rapportent au moins 1,3 fois leur prix d\'achat.')));
}
/* En cours : taux d'écoulement par mois */
function sellThroughCard() {
  const L = app.P.filter(bilOk), y = today().slice(0, 4);
  const R = yearMonths().map(m => { if (futM(m)) return { m, r: null }; const d0 = m + '-01', st = L.filter(p => ok(p.entree) && p.entree < d0 && !(sold(p) && ok(p.dv) && p.dv < d0)).length, ad = addedIn(L, m).length, v = soldIn(L, m).length, base = st + ad; return { m, r: base ? v / base * 100 : null, v, base }; });
  if (!R.some(x => x.r)) return card('Taux d\'écoulement par mois', t('Par mois, de janvier à décembre {y}.', { y }), none());
  const D = R.filter(x => x.r != null), best = D.slice().sort((a, b) => b.r - a.r)[0], cur = D.filter(x => x.v).slice(-1)[0] || D[D.length - 1];
  return card('Taux d\'écoulement par mois', t('Part du stock disponible dans le mois (stock du début + pièces ajoutées) qui a été vendue, en {y}.', { y }),
    keyHTML(Math.round(cur.r) + ' %', t('écoulé en {m}', { m: mLong(cur.m) }))
    + lineSVG([{ v: R.map(x => x.r), c: 'var(--mint)', name: t('Écoulement'), det: R.map(x => (futM(x.m) ? '' : mDr(x.m))) }], R.map(x => mShort(x.m)), v => Math.round(v) + ' %', t('Taux d\'écoulement par mois'), R.map(x => mLong(x.m)))
    + say(t('Ton meilleur mois : {m}, avec {p} % du stock vendu.', { m: mLong(best.m), p: Math.round(best.r) })));
}
/* En cours : prix visé face au prix vendu (ce que tu lâches en négociation) */
function nego2Card() {
  const L = (bilCtx.inP || []).filter(p => (p.pvise || 0) > 0 && (p.pv || 0) > 0);
  if (!L.length) return card('Prix visé face au prix vendu', bilCtx.lbl || '', `<div class="hint">${t('Renseigne un prix visé sur tes pièces pour voir ce que tu lâches en négociation.')}</div>`);
  const gap = p => (p.pvise - p.pv) / p.pvise * 100, avg = sum(L, gap) / L.length, g = {};
  L.forEach(p => { const k = p.canal || 'Vinted'; (g[k] = g[k] || []).push(gap(p)); });
  const rows = Object.entries(g).map(([k, l]) => ({ k, v: Math.round(sum(l, x => x) / l.length), sub: tn(l.length, 'vente', 'ventes') })).sort((a, b) => b.v - a.v);
  return card('Prix visé face au prix vendu', t('Écart moyen entre le prix que tu visais et le prix de vente, sur la période ({l}).', { l: bilCtx.lbl || '' }),
    keyHTML((avg > 0 ? '−' : '+') + Math.abs(Math.round(avg)) + ' %', t('en moyenne face au prix visé'))
    + hbars(rows, v => (v > 0 ? '−' : '+') + Math.abs(v) + ' %')
    + say(avg > 15 ? t('Tu lâches beaucoup en négociation : vise un peu plus haut ou refuse les offres trop basses.') : t('Tu tiens bien tes prix en négociation.')));
}

app.bilanChartsHTML = () => [euroCard, marginCard, cumulCard, weekdayCard, weeklyCard, ageCard, valueCard, flowCard, provCard, resteCard, pubVsSoldCard, delayCatCard, feesCard, basketCard, scatterCard, sellThroughCard, nego2Card].map(f => { try { return f(); } catch (e) { return ''; } }).join('');
app.bilanMonthHTML = monthCardHTML;

/* v81 : carte de l'année à côté du calendrier. Suit les filtres du Bilan, pas la période.
   v82 : plus lisible : une ligne par mois, une colonne par jour (1 à 31), le total du mois au bout de la ligne ;
   même hauteur que le calendrier sur ordinateur. Plus la case est foncée, plus le chiffre d'affaires du jour est haut. */
const YMC = ['#CFEBDD', '#8FD0AF', '#4DAE80', '#2E7D57'];
function yearMapCard() {
  const y = today().slice(0, 4), td = today(), byD = {};
  app.P.forEach(p => { if (sold(p) && bilOk(p) && ok(p.dv) && p.dv.startsWith(y)) { const o = byD[p.dv] = byD[p.dv] || { n: 0, ca: 0 }; o.n++; o.ca += p.pv || 0; } });
  const vals = Object.values(byD).map(o => o.ca).sort((a, b) => a - b), q = f => vals[Math.min(vals.length - 1, Math.floor(vals.length * f))] || 0;
  const cuts = [q(.25), q(.5), q(.75)], lvl = v => v <= cuts[0] ? 0 : v <= cuts[1] ? 1 : v <= cuts[2] ? 2 : 3;
  const C = 16, S = 13, CY = 18, SY = 15, LX = 34, TY = 16, RW = 52, W = LX + 31 * C + RW, H = TY + 12 * CY;
  let cells = '', rows = '', streak = 0, best = 0, bm = null;
  const head = [1, 5, 10, 15, 20, 25, 31].map(d => `<text x="${LX + (d - 1) * C + S / 2}" y="10" text-anchor="middle" class="ymm">${d}</text>`).join('');
  for (let mi = 0; mi < 12; mi++) {
    const m = y + '-' + pad(mi + 1, 2), nd = dim(m), yy = TY + mi * CY; let tot = 0;
    rows += `<text x="${LX - 6}" y="${yy + 11}" text-anchor="end" class="ymm ymn">${esc(mShort(m))}</text>`;
    for (let d = 1; d <= nd; d++) {
      const k = m + '-' + pad(d, 2), o = byD[k], x = LX + (d - 1) * C, we = wdOf(k) >= 5;
      if (k <= td) { streak = o ? streak + 1 : 0; best = Math.max(best, streak); }
      if (o) tot += o.ca;
      const tip = fdd(k) + (o ? ' · ' + tn(o.n, 'vente', 'ventes') + ' · ' + eur(o.ca) : k > td ? '' : ' · ' + t('aucune vente'));
      cells += `<rect x="${x}" y="${yy}" width="${S}" height="${SY}" rx="3" class="${k > td ? 'fut' : we ? 'we' : ''}${k === td ? ' tod' : ''}"${o ? ` style="fill:${YMC[lvl(o.ca)]}" data-dr="${k}|${k}|${esc(fdd(k))}"` : ''} data-tip="${esc(tip)}"/>`;
    }
    if (tot && (!bm || tot > bm[1])) bm = [m, tot];
    rows += `<text x="${W - 2}" y="${yy + 11}" text-anchor="end" class="ymm ymt"${tot ? ` data-dr="${esc(mDr(m))}"` : ''}>${m > td.slice(0, 7) ? '' : tot ? esc(eurR(tot)) : '—'}</text>`;
  }
  const nDays = Object.keys(byD).length;
  const txt = [bm ? t('Ton meilleur mois : {m}, avec {v}.', { m: mLong(bm[0]), v: eurR(bm[1]) }) : '', best > 1 ? t('Plus longue série : {n} jours d\'affilée avec une vente.', { n: best }) : t('Pas encore deux jours d\'affilée avec une vente.')].filter(Boolean).join(' ');
  return `<div class="card ymap"><h3>${t('Carte de l\'année')}</h3><p class="sub">${t('Une ligne par mois, une case par jour de {y}. Plus elle est foncée, plus tu as vendu ce jour-là.', { y })}</p>
  ${keyHTML(nDays, t('jours avec au moins une vente'))}
  <div class="ymw"><svg viewBox="0 0 ${W} ${H}" class="ymg" role="img" aria-label="${esc(t('Carte de l\'année'))}">${head}${rows}${cells}</svg></div>
  <div class="yml"><span>${t('Moins')}</span><i></i>${YMC.map(c => `<i style="background:${c}"></i>`).join('')}<span>${t('Plus')}</span><span class="ymwe"><i class="we"></i>${t('week-end')}</span></div>
  ${nDays ? say(txt) : say(t('Pas encore de vente cette année.'))}</div>`;
}
app.yearMapHTML = () => { try { return yearMapCard(); } catch (e) { return ''; } };

/* ---------- rapport mensuel : indicateurs, points forts, points à améliorer, perspectives ---------- */
export function analyse(m) {
  const L = app.P, cur = m === today().slice(0, 7), nd = dim(m), dn = cur ? +today().slice(8, 10) : nd, pm = prevM(m), pm2 = prevM(pm);
  const S = soldIn(L, m), P = soldIn(L, pm, cur ? dn : 0), s = stats(S), p = stats(P);
  const dep = sum((app.DEP || []).filter(d => ok(d.date) && d.date.startsWith(m)), d => d.montant), depP = sum((app.DEP || []).filter(d => ok(d.date) && d.date.startsWith(pm) && (!cur || +d.date.slice(8, 10) <= dn)), d => d.montant);
  const mp = monthProfit(L, m), mpP = monthProfit(L, pm);
  const R = []; L.forEach(x => (x.retours || []).forEach(r => { if (ok(r.d) && r.d.startsWith(m)) R.push(r); }));
  const stock = L.filter(avail), now = today(), old = stock.filter(x => ok(x.pub) && days(x.pub, now) >= 30), unpub = stock.filter(x => !ok(x.pub));
  const cats = group(S, 'cat').sort((a, b) => b.ben - a.ben), plats = group(S, 'canal').sort((a, b) => b.ben - a.ben);
  const wd = new Array(7).fill(0); S.forEach(x => { wd[wdOf(x.dv)]++; });
  const bestWd = wd.indexOf(Math.max(...wd)), tri = [m, pm, pm2].map(mm => stats(soldIn(L, mm)).ca);
  const six = monthsBack(6).map(mm => stats(soldIn(L, mm)).ca);
  const k = { ca: pct(s.ca, p.ca), ben: pct(s.ben, p.ben), n: pct(s.n, p.n), panier: pct(s.panier, p.panier), delai: p.delai ? pct(s.delai, p.delai) : null, marge: p.n && s.n ? s.marge * 100 - p.marge * 100 : null };
  const proj = cur && dn ? { ca: s.ca / dn * nd, n: s.n / dn * nd } : null;
  const rate = proj ? proj.n : s.n;
  const forts = [], ameliorer = [], persp = [];
  if (s.n && k.ca != null && k.ca >= 10) forts.push(t('Chiffre d\'affaires en hausse de {p} % : {a} contre {b}.', { p: Math.round(k.ca), a: eurR(s.ca), b: eurR(p.ca) }));
  if (s.n >= 3 && s.ca >= Math.max(...six) && s.ca > 0 && six.filter(x => x > 0).length >= 3) forts.push(t('C\'est ton meilleur mois de chiffre d\'affaires sur les 6 derniers mois.'));
  if (s.n && (s.marge >= 0.5 || (k.marge != null && k.marge >= 3))) forts.push(t('Marge de {m} % sur le chiffre d\'affaires{x}.', { m: Math.round(s.marge * 100), x: k.marge != null && k.marge >= 3 ? ' (' + t('{n} points de plus', { n: Math.round(k.marge) }) + ')' : '' }));
  if (cats[0] && cats[0].ben > 0 && S.length >= 3) forts.push(t('{c} est ta catégorie la plus rentable : {b} de bénéfice sur {n}.', { c: tv(cats[0].k), b: eurR(cats[0].ben), n: tn(cats[0].n, 'vente', 'ventes') }));
  if (s.n && k.delai != null && k.delai <= -15) forts.push(t('Tes pièces partent plus vite : {a} en moyenne contre {b} le mois précédent.', { a: dj(s.delai), b: dj(p.delai) }));
  if (s.n && k.panier != null && k.panier >= 10) forts.push(t('Panier moyen en hausse de {p} % ({a}).', { p: Math.round(k.panier), a: eurR(s.panier) }));
  if (mp.nSold >= 3 && mp.ben > 0 && mp.cost > 0) forts.push(t('Même en comptant les {a} de stock ajouté, le mois reste bénéficiaire : {b}.', { a: eurR(mp.cost), b: eurR(mp.ben) }));
  if (s.n >= 5 && R.length / s.n < 0.05) forts.push(t('Très peu de retours ce mois-ci ({n}).', { n: R.length }));
  if (!stock.length) forts.push(t('Tout le stock est vendu.'));
  if (s.n && k.ca != null && k.ca <= -10) ameliorer.push(t('Chiffre d\'affaires en baisse de {p} % : {a} contre {b}.', { p: Math.round(-k.ca), a: eurR(s.ca), b: eurR(p.ca) }));
  if (s.n && (s.marge < 0.3 || (k.marge != null && k.marge <= -3))) ameliorer.push(t('Marge de {m} % seulement{x} : vérifie tes prix d\'achat et tes frais.', { m: Math.round(s.marge * 100), x: k.marge != null && k.marge <= -3 ? ' (' + t('{n} points de moins', { n: Math.round(-k.marge) }) + ')' : '' }));
  const lose = cats.filter(c => c.ben < 0).pop(); if (lose && S.length >= 2) ameliorer.push(t('{c} te fait perdre de l\'argent ce mois-ci : {b}.', { c: tv(lose.k), b: eurR(lose.ben) }));
  if (old.length) ameliorer.push(t('{n} en ligne depuis 30 jours ou plus ({v} immobilisés) : baisse le prix ou relance-les.', { n: tn(old.length, 'pièce', 'pièces'), v: eurR(sum(old, x => x.achat)) }));
  if (unpub.length) ameliorer.push(t('{n} pas encore publiées : une pièce non publiée ne se vend pas.', { n: tn(unpub.length, 'pièce', 'pièces') }));
  if (mp.cost > mp.ca && mp.cost > 0) ameliorer.push(t('Tu as ajouté plus de stock ({a}) que tu n\'as encaissé de ventes ({b}) : ton stock grossit plus vite qu\'il ne se vend.', { a: eurR(mp.cost), b: eurR(mp.ca) }));
  if (s.n && k.delai != null && k.delai >= 25) ameliorer.push(t('Tes pièces mettent plus de temps à partir : {a} contre {b} le mois précédent.', { a: dj(s.delai), b: dj(p.delai) }));
  if (s.n >= 3 && R.length / s.n >= 0.1) ameliorer.push(t('{n} retours pour {v} ventes : précise les tailles et les défauts dans tes annonces.', { n: R.length, v: s.n }));
  if (s.ben > 0 && dep > s.ben * 0.3) ameliorer.push(t('Les dépenses hors pièces ({a}) pèsent {p} % de ton bénéfice.', { a: eurR(dep), p: Math.round(dep / s.ben * 100) }));
  if (!s.n) ameliorer.push(t('Aucune vente enregistrée ce mois-ci : publie régulièrement pour relancer l\'activité.'));
  if (proj && s.n) persp.push(t('À ce rythme, tu finis le mois autour de {a} de chiffre d\'affaires ({n}).', { a: eurR(proj.ca), n: tn(Math.round(proj.n), 'vente', 'ventes') }));
  if (!cur && tri.some(x => x > 0)) { const mn = Math.min(...tri), mx = Math.max(...tri), avg = sum(tri, x => x) / 3, tg = Math.round(avg * 1.1 / 10) * 10; persp.push(t('Sur les 3 derniers mois, ton chiffre d\'affaires va de {a} à {b} : vise {c} le mois prochain.', { a: eurR(mn), b: eurR(mx), c: eurR(tg) })); }
  if (rate > 0 && stock.length) { const mo = stock.length / rate; persp.push(t('À ce rythme ({r} par mois), ton stock de {n} s\'écoule en environ {k} mois.', { r: tn(Math.round(rate), 'vente', 'ventes'), n: tn(stock.length, 'pièce', 'pièces'), k: Math.max(1, Math.round(mo)) })); }
  if (cats[0] && cats[0].ben > 0 && S.length >= 3) persp.push(t('Mise sur {c} : c\'est ce qui rapporte le plus. Publie-en davantage.', { c: tv(cats[0].k) }));
  if (plats.length > 1 && plats[0].ben > 0) persp.push(t('{p} est ta plateforme la plus rentable ce mois-ci.', { p: tv(plats[0].k) }));
  if (S.length >= 5 && wd[bestWd] >= 2) persp.push(t('Tes meilleurs jours de vente sont le {d} : publie la veille.', { d: wdName(bestWd) }));
  if (old.length) persp.push(t('En relançant les pièces qui stagnent, tu peux libérer environ {v} d\'argent immobilisé.', { v: eurR(sum(old, x => x.achat)) }));
  if (!persp.length) persp.push(t('Ajoute des pièces et enregistre tes ventes : les perspectives se calculent à partir de ton historique.'));
  /* moyenne des 6 mois d'avant (les mois sans vente ne comptent pas), et score du mois face à ses prédécesseurs */
  const av6 = avg6(L, m), sc = scoreOf(L, m), hist = []; { let x = m; for (let i = 0; i < 6; i++) { x = prevM(x); const q = scoreOf(L, x); if (q.n) hist.push(q.total); } }
  const avgScore = hist.length ? Math.round(sum(hist, x => x) / hist.length) : null;
  if (s.n && av6) {
    if (av6.ca > 0 && (proj ? proj.ca : s.ca) >= av6.ca * 1.15) forts.push(t('Au-dessus de ta moyenne des 6 derniers mois : {a} de chiffre d\'affaires contre {b} en moyenne.', { a: eurR(proj ? proj.ca : s.ca), b: eurR(av6.ca) }));
    if (av6.ca > 0 && (proj ? proj.ca : s.ca) <= av6.ca * 0.85) ameliorer.push(t('En dessous de ta moyenne des 6 derniers mois : {a} contre {b} en moyenne.', { a: eurR(proj ? proj.ca : s.ca), b: eurR(av6.ca) }));
  }
  const dv = (v, f) => (v == null || !av6 ? '' : f(v));
  const kpi = [
    [t('Chiffre d\'affaires'), eur(s.ca), k.ca, 'pct', dv(av6 && av6.ca, eur)], [t('Bénéfice sur les pièces'), eur(s.ben), k.ben, 'pct', dv(av6 && av6.ben, eur)], [t('Bénéfice avec le stock ajouté'), eur(mp.ben), pct(mp.ben, mpP.ben), 'pct', ''],
    [t('Marge'), s.ca ? Math.round(s.marge * 100) + ' %' : '—', k.marge, 'pt', dv(av6 && av6.marge, v => Math.round(v) + ' %')], [t('Ventes'), String(s.n), k.n, 'pct', dv(av6 && av6.n, v => String(Math.round(v * 10) / 10).replace('.', app.DS || ','))], [t('Panier moyen'), eur(s.panier), k.panier, 'pct', dv(av6 && av6.panier, eur)], [t('Délai avant la vente'), s.n ? dj(s.delai) : '—', k.delai, 'pct', dv(av6 && av6.delai, dj)],
    [t('Stock ajouté'), tn(mp.nAdded, 'pièce', 'pièces') + ' · ' + eur(mp.cost), null], [t('Dépenses hors pièces'), eur(dep), pct(dep, depP), 'pct'], [t('Retours'), String(R.length), null],
    [t('Stock actuel'), tn(stock.length, 'pièce', 'pièces') + ' · ' + eur(sum(stock, x => x.achat)), null]];
  /* plan d'action : les 3 gestes qui comptent le plus, chacun avec un raccourci */
  const plan = [], badB = ballotsData().filter(b => b.sold > 0 && b.left > 0 && b.rec < b.cost).sort((a, b) => a.rec / a.cost - b.rec / b.cost)[0], nInc = L.filter(incomplete).length, nMot = R.filter(r => !r.m).length;
  if (old.length) plan.push({ k: 'enligne', x: t('Baisser le prix ou relancer {n} en ligne depuis 30 jours ou plus', { n: tn(old.length, 'pièce', 'pièces') }) });
  if (unpub.length) plan.push({ k: 'apub', x: t('Publier {n}', { n: tn(unpub.length, 'pièce', 'pièces') }) });
  if (nMot) plan.push({ k: 'motifs', x: t('Renseigner le motif de {n}', { n: tn(nMot, 'retour', 'retours') }) });
  if (badB) plan.push({ k: 'ballot:' + badB.name, x: t('Surveiller le ballot « {b} » : {p} % du prix récupéré', { b: badB.name, p: Math.round(badB.rec / badB.cost * 100) }) });
  if (nInc) plan.push({ k: 'incomplet', x: t('Compléter les {n} fiches incomplètes', { n: nInc }) });
  if (s.n >= 3 && s.marge < 0.3) plan.push({ k: '', x: t('Revoir tes prix d\'achat et tes frais : la marge est sous 30 %') });
  if (!objSet()) plan.push({ k: 'obj', x: t('Fixer un objectif de marge, de délai ou de ventes') });
  return { m, cur, pm, s, p, dep, mp, R, stock, old, unpub, cats, plats, k, proj, av6, score: sc, avgScore, plan: plan.slice(0, 3), forts: forts.slice(0, 5), ameliorer: ameliorer.slice(0, 5), persp: persp.slice(0, 5), kpi };
}
const objSet = () => { const o = app.cfg.objx || {}; return ['ventes', 'marge', 'delai'].some(k => +o[k] > 0); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** Moyennes des 6 mois avant m (seuls les mois avec au moins une vente comptent). */
function avg6(L, m) {
  const rows = []; let x = m; for (let i = 0; i < 6; i++) { x = prevM(x); const st = stats(soldIn(L, x)); if (st.n) rows.push(st); }
  if (!rows.length) return null; const av = f => sum(rows, f) / rows.length;
  return { months: rows.length, ca: av(r => r.ca), ben: av(r => r.ben), n: av(r => r.n), marge: av(r => r.marge) * 100, panier: av(r => r.panier), delai: av(r => r.delai) };
}
/** Score du mois sur 100 : croissance (30), marge (30), rapidité de vente (25), régularité (15). Calculé avec l'historique des ventes seul, donc comparable d'un mois à l'autre. */
export function scoreOf(L, m) {
  const cur = m === today().slice(0, 7), nd = dim(m), dn = cur ? +today().slice(8, 10) : nd, s = stats(soldIn(L, m));
  const parts = [{ k: 'Croissance', pts: 0, max: 30 }, { k: 'Marge', pts: 0, max: 30 }, { k: 'Rapidité de vente', pts: 0, max: 25 }, { k: 'Régularité', pts: 0, max: 15 }];
  if (!s.n) return { total: 0, n: 0, parts };
  const base = [1, 2, 3].map(i => { let x = m; for (let j = 0; j < i; j++) x = prevM(x); return stats(soldIn(L, x)).ca; }).filter(v => v > 0), avg = base.length ? sum(base, v => v) / base.length : 0, ca = cur && dn ? s.ca / dn * nd : s.ca;
  parts[0].pts = avg > 0 ? 30 * clamp((ca / avg - 0.6) / 0.6, 0, 1) : (ca > 0 ? 18 : 0);
  parts[1].pts = 30 * clamp(s.marge / 0.6, 0, 1);
  parts[2].pts = 25 * clamp((60 - s.delai) / 46, 0, 1);
  const wk = new Set(), ws = new Set(); for (let d = 1; d <= dn; d++) { const dt = m + '-' + pad(d, 2); wk.add(addDays(dt, -wdOf(dt))); } soldIn(L, m).forEach(p => ws.add(addDays(p.dv, -wdOf(p.dv))));
  parts[3].pts = 15 * (wk.size ? Math.min(1, ws.size / wk.size) : 0);
  parts.forEach(p => { p.pts = Math.round(p.pts); });
  return { total: Math.min(100, parts.reduce((a, p) => a + p.pts, 0)), n: s.n, parts };
}
export const scoreLabel = v => (v >= 80 ? 'Excellent' : v >= 60 ? 'Bon mois' : v >= 40 ? 'Mois moyen' : 'À redresser');
const mark = '<svg viewBox="0 0 104 104" width="34" height="34"><rect width="104" height="104" rx="22" fill="#111"/><rect x="12" y="68" width="80" height="18" rx="3" fill="#F1F2F4"/><rect x="18" y="46" width="68" height="18" rx="3" fill="#C9CBD0"/><rect x="32" y="14" width="58" height="18" rx="3" fill="#FF4A1C" transform="rotate(-12 62 24)"/></svg>';
const dTxt = (v, kind, good) => (v == null || !isFinite(v) || !Math.round(v) ? '' : ` <small style="color:${(v > 0) === good ? 'var(--mint)' : 'var(--red)'}">${Math.abs(v) > 500 && kind !== 'pt' ? (v > 0 ? '> +500' : '< −500') : sg(v)}${kind === 'pt' ? ' pt' : ' %'}</small>`);
/** Les deux graphiques du rapport : d'où vient chaque euro, bénéfice cumulé du mois. */
function reportCharts(m, a) {
  const L = app.P, S = a.s, ch = cumulChart(L, m);
  return `<h4>${t('En images')}</h4>${S.ca ? `<div class="rch"><span class="l">${t('D\'où vient chaque euro')}</span>${euroBarHTML(S, a.dep)}</div>` : ''}${ch ? `<div class="rch" style="margin-top:10px"><span class="l">${t('Bénéfice cumulé du mois')}</span>${ch.html}</div>` : ''}${!S.ca && !ch ? `<p>${t('Pas encore de données.')}</p>` : ''}`;
}
/** Bloc du score : note sur 100, mention, détail par critère, moyenne des mois d'avant. */
function scoreHTML(a) {
  const sc = a.score;
  if (!sc.n) return `<div class="rsc"><b style="font-size:38px">0</b><span> / 100 · ${t(scoreLabel(0))}</span></div>`;
  return `<div class="rsc" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin:4px 0 6px"><div style="text-align:center;min-width:92px"><b style="font-size:42px;line-height:1;font-variant-numeric:tabular-nums">${sc.total}</b><span style="font-size:14px"> / 100</span><div style="font-weight:700;margin-top:2px">${t(scoreLabel(sc.total))}</div></div>
  <div style="flex:1;min-width:180px">${sc.parts.map(p => `<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin:3px 0"><span style="width:104px">${t(p.k)}</span><span style="flex:1;height:8px;background:var(--soft);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:${p.pts / p.max * 100}%;background:var(--ink)"></i></span><b style="width:42px;text-align:right;font-variant-numeric:tabular-nums">${p.pts}/${p.max}</b></div>`).join('')}</div></div>
  ${a.avgScore != null ? `<div class="hint" style="margin:0 0 6px">${t('Moyenne de tes mois précédents : {s} / 100.', { s: a.avgScore })} ${sc.total > a.avgScore ? t('Ce mois-ci fait mieux.') : sc.total < a.avgScore ? t('Ce mois-ci fait moins bien.') : t('Même niveau.')}</div>` : ''}`;
}
/** Rapport du mois. opt.actions : boutons du plan d'action (pas dans le PDF). */
export function monthReportHTML(m, opt) {
  const a = analyse(m), lst = (L, mk, col) => `<ul style="list-style:none;margin:0 0 6px;padding:0">${L.map(x => `<li style="display:flex;gap:8px;margin:0 0 7px;line-height:1.4"><b style="color:${col};flex:none">${mk}</b><span>${esc(x)}</span></li>`).join('')}</ul>`;
  const badUp = new Set([t('Délai avant la vente'), t('Dépenses hors pièces')]), withAv = a.kpi.some(r => r[4]);
  const plan = a.plan.length ? `<ul style="list-style:none;margin:0 0 6px;padding:0">${a.plan.map((x, i) => `<li style="display:flex;gap:10px;align-items:center;margin:0 0 8px;line-height:1.4"><b style="flex:none;width:22px;height:22px;border-radius:50%;background:var(--ink);color:var(--bg,#fff);display:inline-flex;align-items:center;justify-content:center;font-size:12px">${i + 1}</b><span style="flex:1">${esc(x.x)}</span>${opt && opt.actions && x.k ? `<button type="button" class="btn sm sec" data-pa="${esc(x.k)}" style="flex:none;width:auto">${t('Y aller')}</button>` : ''}</li>`).join('')}</ul>` : `<p>${t('Rien d\'urgent : continue sur ta lancée.')}</p>`;
  return `<div class="rp"><div class="rph">${mark}<div><b>syno</b><span>${t('Rapport du mois')}</span></div><div class="rpm"><b>${esc(mLong(m))}</b><span>${a.cur ? t('en cours, au {d}', { d: today().slice(8, 10) + '/' + today().slice(5, 7) }) : t('face à {m}', { m: MOIS[+a.pm.slice(5, 7) - 1] })}</span></div></div>
  <h4>${t('Score du mois')}</h4>${scoreHTML(a)}
  <h4>${t('Indicateurs clés')}</h4><table class="rt">${withAv ? `<tr><td></td><td style="text-align:right"><small>${t('Ce mois')}</small></td><td style="text-align:right"><small>${t('Moyenne 6 mois')}</small></td></tr>` : ''}${a.kpi.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}${r[3] ? dTxt(r[2], r[3], !badUp.has(r[0])) : ''}</td>${withAv ? `<td style="text-align:right;color:var(--mute)">${esc(r[4] || '')}</td>` : ''}</tr>`).join('')}</table>
  ${a.cur ? `<div class="hint" style="margin:-4px 0 8px">${t('Évolutions comparées au même nombre de jours du mois précédent.')}</div>` : ''}
  ${reportCharts(m, a)}
  <h4>${t('Points forts')}</h4>${a.forts.length ? lst(a.forts, '✓', 'var(--mint)') : `<p>${t('Pas encore de point fort net ce mois-ci : continue à publier et à vendre.')}</p>`}
  <h4>${t('Points à améliorer')}</h4>${a.ameliorer.length ? lst(a.ameliorer, '!', 'var(--red)') : `<p>${t('Rien d\'alarmant ce mois-ci.')}</p>`}
  <h4>${t('Perspectives d\'évolution')}</h4>${lst(a.persp, '→', 'var(--ink)')}
  <h4>${t('Plan d\'action')}</h4>${plan}
  <p class="rpf">${t('Analyse automatique à partir des données saisies dans Syno : elle donne des repères, pas un conseil comptable.')}</p></div>`;
}
/** Image à partager (1080 × 1350) : score et chiffres clés du mois. disc = mode discret, sans montants. */
export async function reportImage(m, disc) {
  try {
    const a = analyse(m); await document.fonts.load('800 80px Archivo').catch(() => {});
    const W = 1080, H = 1350, [c, x] = mkCanvas(W, H, '#111111'), F = '#F1F2F4', O = '#FF4A1C';
    app.logoMark(x, 70, 70, 90); x.fillStyle = F; x.font = '800 54px ' + FDN; x.fillText('syno', 180, 138);
    x.globalAlpha = 0.6; x.font = '500 40px ' + FDN; x.fillText(t('Rapport du mois') + ' · ' + mLong(m), 70, 230); x.globalAlpha = 1;
    x.fillStyle = O; fitPx(x, String(a.score.total), 300, 600); x.fillText(String(a.score.total), 60, 520);
    x.fillStyle = F; x.font = '500 54px ' + FDN; x.fillText('/ 100 · ' + t(scoreLabel(a.score.total)), 60, 600);
    const dCa = a.k.ca != null ? sg(a.k.ca) + ' %' : '—', cells = disc
      ? [[tn(a.s.n, 'vente', 'ventes'), ''], [Math.round(a.s.marge * 100) + ' %', t('Marge')], [dCa, t('Chiffre d\'affaires')], [a.s.n ? dj(a.s.delai) : '—', t('Délai avant la vente')]]
      : [[eurR(a.s.ca), t('Chiffre d\'affaires')], [eurR(a.s.ben), t('Bénéfice sur les pièces')], [tn(a.s.n, 'vente', 'ventes'), ''], [Math.round(a.s.marge * 100) + ' %', t('Marge')]];
    cells.forEach(([v, l], i) => { const cx = 60 + (i % 2) * 500, cy = 760 + Math.floor(i / 2) * 200; x.fillStyle = F; fitPx(x, v, 96, 460); x.fillText(v, cx, cy); if (l) { x.fillStyle = '#8a8d94'; x.font = '500 36px ' + FDN; x.fillText(l, cx, cy + 50); } });
    x.fillStyle = '#C9CBD0'; x.font = '500 42px ' + FDN; const top = a.forts[0] || a.persp[0] || ''; if (top) wrapTxt(x, '✓ ' + top, 60, 1180, 960, 54, 2);
    x.fillStyle = '#8a8d94'; x.font = '500 34px ' + FDN; x.fillText(t('Fait avec Syno'), 60, H - 50);
    return c;
  } catch (e) { return null; }
}
const markSeen = m => { const s = LSg('mrSeen', []); if (!s.includes(m)) LSs('mrSeen', [...s, m].slice(-24)); };
/** Gestes du plan d'action : on ferme la fiche puis on ouvre l'écran concerné. */
function doAction(k) {
  closeSheet();
  if (k === 'apub' || k === 'enligne' || k === 'incomplet') { app.filt = { apub: 'Apub', enligne: 'Enligne', incomplet: 'Incomplet' }[k]; app.lim = 60; go('list'); if (app.renderList) app.renderList(); }
  else if (k === 'motifs') app.openMotifs && app.openMotifs();
  else if (k === 'obj') app.openObjectifs && app.openObjectifs();
  else if (k.startsWith('ballot:')) app.openBallot && app.openBallot(k.slice(7));
}
export function openMonthReport(m0) {
  const months = monthsBack(7).reverse(); let m = m0 && months.includes(m0) ? m0 : (LSg('mrM', '') || months[0]); if (!months.includes(m)) m = months[0];
  const draw = () => {
    markSeen(m);
    const disc = !!LSg('wrDisc', false);
    showSheet(sheetHead(t('Rapport du mois')) + `<div class="chips" style="margin-bottom:12px">${months.map(x => `<button type="button" class="chip sm${x === m ? ' on' : ''}" data-mm="${x}">${mShort(x)} ${x.slice(0, 4)}</button>`).join('')}</div><div class="acts" style="margin:0 0 8px"><button type="button" class="btn mint" id="mr_pdf">${t('Enregistrer en PDF')}</button><button type="button" class="btn sec" id="mr_img">${t('Image à partager')}</button></div><label class="chk cfr" style="margin:0 0 12px"><input type="checkbox" id="mr_disc"${disc ? ' checked' : ''}><span><b>${t('Mode discret')}</b><small>${t('Remplace les euros par des pourcentages et des nombres de ventes avant de partager.')}</small></span></label><div class="rpv">${monthReportHTML(m, { actions: true })}</div>`);
    $('shc').onchange = e => { if (e.target.id === 'mr_disc') LSs('wrDisc', e.target.checked); };
    $('shc').onclick = async e => {
      const b = e.target.closest('[data-mm]'); if (b) { m = b.dataset.mm; LSs('mrM', m); return draw(); }
      const pa = e.target.closest('[data-pa]'); if (pa) return doAction(pa.dataset.pa);
      if (e.target.closest('#mr_pdf') && app.printHTML) app.printHTML(monthReportHTML(m));
      if (e.target.closest('#mr_img')) { const c = await reportImage(m, !!LSg('wrDisc', false)); if (!c) return; const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (blob) await shareFiles([new File([blob], 'syno-rapport-' + m + '.png', { type: 'image/png' })], t('Rapport du mois')); }
    };
  };
  draw();
}
app.openMonthReport = openMonthReport;
$('dsh').addEventListener('click', e => { if (e.target.closest('[data-mrep]')) openMonthReport(e.target.closest('[data-mrep]').dataset.mrep.length === 7 ? e.target.closest('[data-mrep]').dataset.mrep : today().slice(0, 7)); });
export { yearMonths, mDr, sum, dim, prevM, monthsBack, mShort, mLong, soldIn, addedIn, pct, sg, wdName, wdOf, card, none, lineSVG, barsHTML, markSeen, objSet, euroBarHTML };

/* ---------- traductions (K : français, English, Italiano, Español, Deutsch), ici pour que ce module reste autonome ---------- */
if (typeof window !== 'undefined' && window.K) {
  const K = window.K;
  K("{a} ventes en moyenne par semaine", "{a} sales per week on average", "{a} vendite a settimana in media", "{a} ventas por semana de media", "{a} Verkäufe pro Woche im Schnitt");
  K("{c} encaissés − {f} de frais − {a} de stock ajouté", "{c} collected − {f} fees − {a} of stock added", "{c} incassati − {f} di commissioni − {a} di stock aggiunto", "{c} cobrados − {f} de gastos − {a} de stock añadido", "{c} eingenommen − {f} Gebühren − {a} neuer Bestand");
  K("{c} est ta catégorie la plus rentable : {b} de bénéfice sur {n}.", "{c} is your most profitable category: {b} profit on {n}.", "{c} è la tua categoria più redditizia: {b} di utile su {n}.", "{c} es tu categoría más rentable: {b} de beneficio en {n}.", "{c} ist deine profitabelste Kategorie: {b} Gewinn bei {n}.");
  K("{c} immobilisés", "{c} tied up", "{c} immobilizzati", "{c} inmovilizados", "{c} gebunden");
  K("{c} te fait perdre de l'argent ce mois-ci : {b}.", "{c} is losing you money this month: {b}.", "{c} ti fa perdere soldi questo mese: {b}.", "{c} te hace perder dinero este mes: {b}.", "{c} kostet dich diesen Monat Geld: {b}.");
  K("{m} face à {p}, bénéfice sur les pièces vendues", "{m} versus {p}, profit on items sold", "{m} rispetto a {p}, utile sui capi venduti", "{m} frente a {p}, beneficio de las prendas vendidas", "{m} gegenüber {p}, Gewinn auf verkaufte Teile");
  K("{n} en ligne depuis 30 jours ou plus ({v} immobilisés) : baisse le prix ou relance-les.", "{n} online for 30 days or more ({v} tied up): lower the price or bump them.", "{n} online da 30 giorni o più ({v} immobilizzati): abbassa il prezzo o rilancia.", "{n} en línea desde hace 30 días o más ({v} inmovilizados): baja el precio o reactívalas.", "{n} seit 30 Tagen oder länger online ({v} gebunden): senke den Preis oder bring sie neu hoch.");
  K("{n} pas encore publiées : une pièce non publiée ne se vend pas.", "{n} not published yet: an unpublished item cannot sell.", "{n} non ancora pubblicati: un capo non pubblicato non si vende.", "{n} sin publicar: una prenda sin publicar no se vende.", "{n} noch nicht veröffentlicht: ein nicht veröffentlichtes Teil verkauft sich nicht.");
  K("{n} points de moins", "{n} points lower", "{n} punti in meno", "{n} puntos menos", "{n} Punkte weniger");
  K("{n} points de plus", "{n} points higher", "{n} punti in più", "{n} puntos más", "{n} Punkte mehr");
  K("{n} retours pour {v} ventes : précise les tailles et les défauts dans tes annonces.", "{n} returns for {v} sales: be more precise about sizes and flaws in your listings.", "{n} resi su {v} vendite: sii più preciso su taglie e difetti negli annunci.", "{n} devoluciones en {v} ventas: precisa las tallas y los defectos en tus anuncios.", "{n} Rücksendungen bei {v} Verkäufen: gib Größen und Mängel in deinen Anzeigen genauer an.");
  K("{p} est ta plateforme la plus rentable ce mois-ci.", "{p} is your most profitable platform this month.", "{p} è la tua piattaforma più redditizia questo mese.", "{p} es tu plataforma más rentable este mes.", "{p} ist diesen Monat deine profitabelste Plattform.");
  K("15 à 29 jours", "15 to 29 days", "Da 15 a 29 giorni", "15 a 29 días", "15 bis 29 Tage");
  K("30 à 59 jours", "30 to 59 days", "Da 30 a 59 giorni", "30 a 59 días", "30 bis 59 Tage");
  K("60 jours et plus", "60 days or more", "60 giorni e oltre", "60 días o más", "60 Tage und mehr");
  K("À ce rythme ({r} par mois), ton stock de {n} s'écoule en environ {k} mois.", "At this pace ({r} per month), your stock of {n} will sell out in about {k} months.", "A questo ritmo ({r} al mese), il tuo stock di {n} si esaurisce in circa {k} mesi.", "A este ritmo ({r} al mes), tu stock de {n} se agota en unos {k} meses.", "In diesem Tempo ({r} pro Monat) ist dein Bestand von {n} in etwa {k} Monaten verkauft.");
  K("À ce rythme, tu finis le mois autour de {a} de chiffre d'affaires ({n}).", "At this pace, you will end the month around {a} in revenue ({n}).", "A questo ritmo chiudi il mese intorno a {a} di fatturato ({n}).", "A este ritmo terminas el mes en torno a {a} de facturación ({n}).", "In diesem Tempo endest du den Monat bei etwa {a} Umsatz ({n}).");
  K("À ce rythme, tu finis le mois autour de {v}.", "At this pace, you will end the month around {v}.", "A questo ritmo chiudi il mese intorno a {v}.", "A este ritmo terminas el mes en torno a {v}.", "In diesem Tempo endest du den Monat bei etwa {v}.");
  K("Achat des pièces", "Cost of items", "Acquisto dei capi", "Compra de las prendas", "Einkauf der Teile");
  K("Ajoute des pièces et enregistre tes ventes : les perspectives se calculent à partir de ton historique.", "Add items and record your sales: outlooks are calculated from your history.", "Aggiungi capi e registra le vendite: le prospettive si calcolano dal tuo storico.", "Añade prendas y registra tus ventas: las perspectivas se calculan con tu historial.", "Füge Teile hinzu und erfasse deine Verkäufe: Die Aussichten werden aus deinem Verlauf berechnet.");
  K("Ajoutées", "Added", "Aggiunti", "Añadidas", "Hinzugefügt");
  K("Analyse automatique à partir des données saisies dans Syno : elle donne des repères, pas un conseil comptable.", "Automatic analysis based on the data entered in Syno: it gives benchmarks, not accounting advice.", "Analisi automatica basata sui dati inseriti in Syno: fornisce indicazioni, non una consulenza contabile.", "Análisis automático a partir de los datos introducidos en Syno: da referencias, no es un consejo contable.", "Automatische Analyse auf Basis der in Syno erfassten Daten: Sie liefert Orientierungswerte, keine Buchhaltungsberatung.");
  K("Ancienneté du stock", "Stock age", "Anzianità dello stock", "Antigüedad del stock", "Alter des Bestands");
  K("Aucune vente enregistrée ce mois-ci : publie régulièrement pour relancer l'activité.", "No sales recorded this month: publish regularly to restart activity.", "Nessuna vendita registrata questo mese: pubblica con regolarità per rilanciare l'attività.", "Ninguna venta registrada este mes: publica con regularidad para reactivar la actividad.", "Diesen Monat wurde kein Verkauf erfasst: Veröffentliche regelmäßig, um die Aktivität wieder anzukurbeln.");
  K("Bénéfice avec le stock ajouté", "Profit including added stock", "Utile con lo stock aggiunto", "Beneficio con el stock añadido", "Gewinn inkl. neuem Bestand");
  K("bénéfice classique", "classic profit", "utile classico", "beneficio clásico", "klassischer Gewinn");
  K("Bénéfice cumulé du mois", "Cumulative profit this month", "Utile cumulato del mese", "Beneficio acumulado del mes", "Kumulierter Gewinn des Monats");
  K("Bénéfice de {m}, achats de stock inclus", "{m} profit, stock purchases included", "Utile di {m}, acquisti di stock inclusi", "Beneficio de {m}, compras de stock incluidas", "Gewinn {m}, inkl. Bestandskäufe");
  K("C'est ton meilleur mois de chiffre d'affaires sur les 6 derniers mois.", "This is your best revenue month of the last 6 months.", "È il tuo mese migliore per fatturato degli ultimi 6 mesi.", "Es tu mejor mes de facturación de los últimos 6 meses.", "Das ist dein umsatzstärkster Monat der letzten 6 Monate.");
  K("Chiffre d'affaires en baisse de {p} % : {a} contre {b}.", "Revenue down {p} %: {a} versus {b}.", "Fatturato in calo del {p} %: {a} contro {b}.", "Facturación en baja un {p} %: {a} frente a {b}.", "Umsatz um {p} % gesunken: {a} gegenüber {b}.");
  K("Chiffre d'affaires en hausse de {p} % : {a} contre {b}.", "Revenue up {p} %: {a} versus {b}.", "Fatturato in crescita del {p} %: {a} contro {b}.", "Facturación al alza un {p} %: {a} frente a {b}.", "Umsatz um {p} % gestiegen: {a} gegenüber {b}.");
  K("D'où vient chaque euro", "Where every euro comes from", "Da dove viene ogni euro", "De dónde viene cada euro", "Woher jeder Euro kommt");
  K("Délai avant la vente", "Time to sell", "Tempo alla vendita", "Plazo hasta la venta", "Zeit bis zum Verkauf");
  K("Depuis l'entrée en stock", "Since entering stock", "Dall'ingresso in stock", "Desde la entrada en stock", "Seit dem Eingang im Bestand");
  K("en cours, au {d}", "in progress, as of {d}", "in corso, al {d}", "en curso, a día {d}", "laufend, Stand {d}");
  K("En relançant les pièces qui stagnent, tu peux libérer environ {v} d'argent immobilisé.", "By bumping the items that stagnate, you could free up about {v} of tied-up money.", "Rilanciando i capi fermi puoi liberare circa {v} di denaro immobilizzato.", "Reactivando las prendas estancadas puedes liberar unos {v} de dinero inmovilizado.", "Wenn du die Ladenhüter neu hochbringst, kannst du etwa {v} gebundenes Geld freisetzen.");
  K("Entrées et sorties par mois", "Stock in and out by month", "Entrate e uscite per mese", "Entradas y salidas por mes", "Zu- und Abgänge pro Monat");
  K("Évolutions comparées au même nombre de jours du mois précédent.", "Changes are compared with the same number of days of the previous month.", "Variazioni confrontate con lo stesso numero di giorni del mese precedente.", "Evoluciones comparadas con el mismo número de días del mes anterior.", "Veränderungen im Vergleich zur gleichen Anzahl Tage des Vormonats.");
  K("face à {m}", "versus {m}", "rispetto a {m}", "frente a {m}", "gegenüber {m}");
  K("Il te reste", "What's left", "Ti resta", "Te queda", "Das bleibt dir");
  K("Indicateurs clés", "Key indicators", "Indicatori chiave", "Indicadores clave", "Kennzahlen");
  K("Jour le plus fort : {d}", "Strongest day: {d}", "Giorno più forte: {d}", "Día más fuerte: {d}", "Stärkster Tag: {d}");
  K("Le bénéfice classique ne déduit que le prix d'achat des pièces vendues. Ici, tout ce que tu as acheté ce mois-ci est déduit, vendu ou non.", "The classic profit only deducts the purchase price of the items sold. Here, everything you bought this month is deducted, sold or not.", "L'utile classico deduce solo il prezzo d'acquisto dei capi venduti. Qui si deduce tutto ciò che hai comprato questo mese, venduto o no.", "El beneficio clásico solo descuenta el precio de compra de las prendas vendidas. Aquí se descuenta todo lo que has comprado este mes, vendido o no.", "Der klassische Gewinn zieht nur den Einkaufspreis der verkauften Teile ab. Hier wird alles abgezogen, was du diesen Monat gekauft hast, ob verkauft oder nicht.");
  K("Les dépenses hors pièces ({a}) pèsent {p} % de ton bénéfice.", "Expenses outside items ({a}) weigh {p} % of your profit.", "Le spese fuori dai capi ({a}) pesano il {p} % del tuo utile.", "Los gastos ajenos a las prendas ({a}) pesan un {p} % de tu beneficio.", "Die Ausgaben außerhalb der Teile ({a}) machen {p} % deines Gewinns aus.");
  K("Marge", "Margin", "Margine", "Margen", "Marge");
  K("Marge de {m} % seulement{x} : vérifie tes prix d'achat et tes frais.", "Margin of only {m} %{x}: check your purchase prices and fees.", "Margine di solo {m} %{x}: controlla prezzi d'acquisto e commissioni.", "Margen de solo {m} %{x}: revisa tus precios de compra y tus gastos.", "Nur {m} % Marge{x}: prüfe deine Einkaufspreise und Gebühren.");
  K("Marge de {m} % sur le chiffre d'affaires{x}.", "Margin of {m} % on revenue{x}.", "Margine del {m} % sul fatturato{x}.", "Margen del {m} % sobre la facturación{x}.", "{m} % Marge auf den Umsatz{x}.");
  K("Marge par mois", "Margin by month", "Margine per mese", "Margen por mes", "Marge pro Monat");
  K("Même en comptant les {a} de stock ajouté, le mois reste bénéficiaire : {b}.", "Even counting the {a} of stock added, the month stays profitable: {b}.", "Anche contando i {a} di stock aggiunto, il mese resta in utile: {b}.", "Incluso contando los {a} de stock añadido, el mes sigue con beneficio: {b}.", "Selbst mit den {a} neuem Bestand bleibt der Monat im Plus: {b}.");
  K("Mise sur {c} : c'est ce qui rapporte le plus. Publie-en davantage.", "Bet on {c}: it pays the most. Publish more of it.", "Punta su {c}: è ciò che rende di più. Pubblicane di più.", "Apuesta por {c}: es lo que más rinde. Publica más.", "Setze auf {c}: Es bringt am meisten. Veröffentliche mehr davon.");
  K("Durée des ventes", "Selling time", "Durata delle vendite", "Duración de las ventas", "Verkaufsdauer");
  K("Moins de 15 jours", "Under 15 days", "Meno di 15 giorni", "Menos de 15 días", "Weniger als 15 Tage");
  K("Nombre de ventes {l}", "Number of sales {l}", "Numero di vendite {l}", "Número de ventas {l}", "Anzahl Verkäufe {l}");
  K("Panier moyen en hausse de {p} % ({a}).", "Average basket up {p} % ({a}).", "Carrello medio in crescita del {p} % ({a}).", "Cesta media al alza un {p} % ({a}).", "Durchschnittlicher Warenkorb um {p} % gestiegen ({a}).");
  K("Part du chiffre d'affaires qui reste en bénéfice, par mois de vente", "Share of revenue that remains as profit, by month of sale", "Quota del fatturato che resta come utile, per mese di vendita", "Parte de la facturación que queda como beneficio, por mes de venta", "Anteil des Umsatzes, der als Gewinn bleibt, pro Verkaufsmonat");
  K("Pas encore de point fort net ce mois-ci : continue à publier et à vendre.", "No clear strength yet this month: keep publishing and selling.", "Nessun punto di forza netto questo mese: continua a pubblicare e vendere.", "Aún no hay un punto fuerte claro este mes: sigue publicando y vendiendo.", "Noch keine klare Stärke diesen Monat: Veröffentliche und verkaufe weiter.");
  K("Perspectives d'évolution", "Outlook", "Prospettive di evoluzione", "Perspectivas de evolución", "Entwicklungsaussichten");
  K("Perte", "Loss", "Perdita", "Pérdida", "Verlust");
  K("Pièces ajoutées et pièces vendues, par mois", "Items added and items sold, by month", "Capi aggiunti e capi venduti, per mese", "Prendas añadidas y prendas vendidas, por mes", "Hinzugefügte und verkaufte Teile pro Monat");
  K("Points à améliorer", "Points to improve", "Punti da migliorare", "Puntos a mejorar", "Verbesserungspunkte");
  K("Points forts", "Strengths", "Punti di forza", "Puntos fuertes", "Stärken");
  K("Prix d'achat des pièces en stock", "Purchase price of items in stock", "Prezzo d'acquisto dei capi in stock", "Precio de compra de las prendas en stock", "Einkaufspreis der Teile im Bestand");
  K("Projection", "Projection", "Proiezione", "Proyección", "Prognose");
  K("Retours", "Returns", "Resi", "Devoluciones", "Rücksendungen");
  K("Rien d'alarmant ce mois-ci.", "Nothing alarming this month.", "Niente di allarmante questo mese.", "Nada alarmante este mes.", "Nichts Alarmierendes diesen Monat.");
  K("Stock ajouté", "Stock added", "Stock aggiunto", "Stock añadido", "Neuer Bestand");
  K("stock ajouté : {n}", "stock added: {n}", "stock aggiunto: {n}", "stock añadido: {n}", "neuer Bestand: {n}");
  K("Sur {c} encaissés {l}", "Out of {c} collected {l}", "Su {c} incassati {l}", "De {c} cobrados {l}", "Von {c} eingenommen {l}");
  K("Sur les 3 derniers mois, ton chiffre d'affaires va de {a} à {b} : vise {c} le mois prochain.", "Over the last 3 months, your revenue ranges from {a} to {b}: aim for {c} next month.", "Negli ultimi 3 mesi il tuo fatturato va da {a} a {b}: punta a {c} il mese prossimo.", "En los últimos 3 meses tu facturación va de {a} a {b}: apunta a {c} el mes que viene.", "In den letzten 3 Monaten lag dein Umsatz zwischen {a} und {b}: Peile nächsten Monat {c} an.");
  K("Tes meilleurs jours de vente sont le {d} : publie la veille.", "Your best selling days are {d}: publish the day before.", "I tuoi giorni migliori per vendere sono {d}: pubblica il giorno prima.", "Tus mejores días de venta son el {d}: publica el día anterior.", "Deine besten Verkaufstage sind {d}: Veröffentliche am Tag davor.");
  K("Tes pièces mettent plus de temps à partir : {a} contre {b} le mois précédent.", "Your items take longer to sell: {a} versus {b} the previous month.", "I tuoi capi impiegano più tempo a partire: {a} contro {b} il mese precedente.", "Tus prendas tardan más en venderse: {a} frente a {b} el mes anterior.", "Deine Teile brauchen länger bis zum Verkauf: {a} gegenüber {b} im Vormonat.");
  K("Tes pièces partent plus vite : {a} en moyenne contre {b} le mois précédent.", "Your items sell faster: {a} on average versus {b} the previous month.", "I tuoi capi partono più in fretta: {a} in media contro {b} il mese precedente.", "Tus prendas se venden más rápido: {a} de media frente a {b} el mes anterior.", "Deine Teile verkaufen sich schneller: im Schnitt {a} gegenüber {b} im Vormonat.");
  K("Ton stock diminue : {a} pièces ajoutées pour {b} vendues.", "Your stock is shrinking: {a} items added for {b} sold.", "Il tuo stock diminuisce: {a} capi aggiunti per {b} venduti.", "Tu stock disminuye: {a} prendas añadidas por {b} vendidas.", "Dein Bestand schrumpft: {a} Teile hinzugefügt, {b} verkauft.");
  K("Ton stock grossit : {a} pièces ajoutées pour {b} vendues.", "Your stock is growing: {a} items added for {b} sold.", "Il tuo stock cresce: {a} capi aggiunti per {b} venduti.", "Tu stock crece: {a} prendas añadidas por {b} vendidas.", "Dein Bestand wächst: {a} Teile hinzugefügt, {b} verkauft.");
  K("Tout le stock est vendu.", "All the stock is sold.", "Tutto lo stock è venduto.", "Todo el stock está vendido.", "Der gesamte Bestand ist verkauft.");
  K("Très peu de retours ce mois-ci ({n}).", "Very few returns this month ({n}).", "Pochissimi resi questo mese ({n}).", "Muy pocas devoluciones este mes ({n}).", "Sehr wenige Rücksendungen diesen Monat ({n}).");
  K("Tu as ajouté plus de stock ({a}) que tu n'as encaissé de ventes ({b}) : ton stock grossit plus vite qu'il ne se vend.", "You added more stock ({a}) than you collected in sales ({b}): your stock grows faster than it sells.", "Hai aggiunto più stock ({a}) di quanto hai incassato in vendite ({b}): il tuo stock cresce più in fretta di quanto si vende.", "Has añadido más stock ({a}) del que has cobrado en ventas ({b}): tu stock crece más rápido de lo que se vende.", "Du hast mehr Bestand hinzugefügt ({a}), als du an Verkäufen eingenommen hast ({b}): Dein Bestand wächst schneller, als er sich verkauft.");
  K("Valeur du stock par catégorie", "Stock value by category", "Valore dello stock per categoria", "Valor del stock por categoría", "Bestandswert pro Kategorie");
  K("Vendues", "Sold", "Vendute", "Vendidas", "Verkauft");
  K("Ventes par jour de semaine", "Sales by day of the week", "Vendite per giorno della settimana", "Ventas por día de la semana", "Verkäufe nach Wochentag");
  K("Ventes par semaine, sur les 12 dernières semaines", "Sales per week over the last 12 weeks", "Vendite a settimana, nelle ultime 12 settimane", "Ventas por semana en las últimas 12 semanas", "Verkäufe pro Woche in den letzten 12 Wochen");
  K("Ventes semaine par semaine", "Sales week by week", "Vendite settimana per settimana", "Ventas semana a semana", "Verkäufe Woche für Woche");
}
