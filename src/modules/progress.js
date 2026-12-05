import { app } from '../state.js';
import { $, LSg, LSs, addDays, days, esc, eur, ok, sold, today } from './core.js';
import { sheetHead, showSheet } from './tools-index.js';
import { FLAME, MOIS, WDAYS, streakInfo } from './gamification.js';
import { defiDone, defiProg, defiTxt, defisOf } from './challenges.js';
import { cartesBody, cartesClick, cartesTilt, checkUniques, packsLeft } from './cartes.js';
import { CATS, TICO, TIERS, checkTrophies, trophyData } from './trophees.js';
import { confetti } from './fx.js';
import { rangBody, rangClick, rangInit } from './rang.js';

/* ---------- Défis, cartes, trophées, classement : un seul écran, 4 onglets ---------- */
/* Le niveau se calcule à partir de ce que tu fais déjà : rien n'est stocké, donc rien à synchroniser ni à tricher.
   Points : publier une pièce 1, vendre 3, préparer un colis 1, réussir un défi 5. Les pièces d'exemple ne comptent pas. */
export const LEVELS = [
  { n: 'Débutant', min: 0 }, { n: 'Chineur', min: 50 }, { n: 'Confirmé', min: 150 },
  { n: 'Pro', min: 400 }, { n: 'Expert', min: 1000 }, { n: 'Légende', min: 2500 },
];

export const defisReussis = () => (app.cfg.defis || []).filter(defiDone);
export function xpData() {
  const R = app.P.filter(p => !p.ex), pubs = R.filter(p => ok(p.pub)).length, sales = R.filter(sold).length, colis = R.filter(p => sold(p) && p.exp).length, med = defisReussis().length;
  return { pubs, sales, colis, med, xp: pubs + 3 * sales + colis + 5 * med };
}
export function levelOf(xp) {
  let i = 0; LEVELS.forEach((l, k) => { if (xp >= l.min) i = k; });
  const cur = LEVELS[i], next = LEVELS[i + 1] || null;
  return { i, cur, next, pct: next ? Math.min(1, (xp - cur.min) / (next.min - cur.min)) : 1, left: next ? next.min - xp : 0 };
}

let tab = 'now';
const TABS = [['now', 'Défis'], ['cartes', 'Cartes'], ['trophees', 'Trophées'], ['classement', 'Classement']];
export function openProgress(t0) { if (t0) tab = t0 === 'amis' ? 'classement' : t0; draw(); }
app.openTrophees = () => openProgress('trophees');
app.openDefis = () => openProgress('now');

/* v94 : une couleur et une icône par type de défi */
const sv = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const DTYPE = {
  pub: ['#2F6FDE', sv('<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l2-3h4l2 3"/>')],
  sold: ['#1B7A46', sv('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.4"/>')],
  ca: ['#E07B12', sv('<circle cx="9" cy="9" r="5"/><path d="M15.5 9.5a5 5 0 1 1-6 6"/>')],
  add: ['#7B5BD6', sv('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>')],
  colis: ['#0E8C8C', sv('<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>')],
  buyers: ['#C2417A', sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>')],
  live: ['#D93636', sv('<circle cx="12" cy="12" r="3"/><path d="M6.3 6.3a8 8 0 0 0 0 11.4M17.7 6.3a8 8 0 0 1 0 11.4"/>')],
};
const CHECK = sv('<path d="m5 12 4.5 4.5L19 7"/>'), GIFT = sv('<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8c-2-4-6-4-6-1.5S10 8 12 8c2 0 6 1 6-1.5S14 4 12 8"/>');
/** « 3 j restants », « Dernier jour » ou « Terminé ». */
export function countdown(d) {
  if (!d.to) return '';
  const n = days(today(), d.to);
  return n < 0 ? t('Terminé') : n === 0 ? t('Dernier jour') : n === 1 ? t('Encore 1 jour') : t('{n} j restants', { n });
}
const defiCard = d => {
  const g = defiProg(d), done = defiDone(d), pc = done ? 1 : Math.min(1, g / d.target), pack = d.scope === 'month' ? t('pack premium') : t('pack'), [col, ico] = DTYPE[d.type] || DTYPE.add;
  return `<div class="card dfi dfx${done ? ' ok' : ''}" style="--dc:${col}"><div class="dfh"><span class="dfi-i">${done ? CHECK : ico}</span><div class="dfm"><b>${esc(defiTxt(d))}</b><div class="dfs">${d.src === 'common' ? t('Pour tout le monde') : t('Pour toi')}</div></div><span class="dfc">${done ? t('Réussi') : esc(countdown(d))}</span></div>
   <div class="dfb"><b style="width:${(pc * 100).toFixed(1)}%"></b></div>
   <div class="dff"><span>${t('{a} sur {b}', { a: d.type === 'ca' ? eur(g) : g, b: d.type === 'ca' ? eur(d.target) : d.target })} · ${Math.round(pc * 100)} %</span><span class="dfr">${GIFT}${pack}${done ? '' : ' · +5'}</span></div></div>`;
};
/** Anneau de niveau : le cercle se remplit vers le niveau suivant. */
function ringHTML(L, xp) {
  const C = 2 * Math.PI * 52, off = C * (1 - L.pct);
  return `<svg class="lvr" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${off.toFixed(1)}"/><text x="60" y="56" text-anchor="middle" class="n">${L.i + 1}</text><text x="60" y="78" text-anchor="middle" class="p">${esc(t('{n} pts', { n: xp }))}</text></svg>`;
}
/** Semaine en cours, du lundi au dimanche : publié, jour sans publication, aujourd'hui, à venir. */
function weekHTML() {
  const t0 = today(), mon = addDays(t0, -((new Date(t0 + 'T12:00:00').getDay() + 6) % 7)), pub = new Set(app.P.filter(p => !p.ex && ok(p.pub)).map(p => p.pub)), W = WDAYS();
  return `<div class="wkc">${W.map((w, i) => { const d = addDays(mon, i), on = pub.has(d), cls = on ? 'on' : d === t0 ? 'now' : d > t0 ? 'fut' : 'off';
    return `<span class="w-${cls}" title="${esc(d)}"><small>${esc(w)}</small><i>${on ? FLAME : ''}</i></span>`; }).join('')}</div>`;
}
const STAR = sv('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>');
/* v95 : un seul bloc en haut — niveau, trois chiffres clés, la semaine */
function nowBody() {
  const x = xpData(), L = levelOf(x.xp), st = streakInfo(), m = today().slice(0, 7);
  const W = defisOf('week'), M = defisOf('month'), packs = packsLeft(), all = [...W, ...M], got = all.filter(defiDone).length;
  const tile = (cls, ico, n, lab) => `<div class="dst${cls}">${ico}<b>${n}</b><small>${lab}</small></div>`;
  const hero = `<div class="gcard dhero"><div class="dhl">${ringHTML(L, x.xp)}<div class="dht"><span class="dhk">${t('Niveau {n}', { n: L.i + 1 })}</span><b class="dhn">${t(L.cur.n)}</b>
     <div class="dhb"><i style="width:${(L.pct * 100).toFixed(1)}%"></i></div><div class="dhm">${L.next ? t('Encore {n} points pour devenir {l}.', { n: L.left, l: t(L.next.n) }) : t('Niveau maximum atteint.')}</div></div></div>
   <div class="dhs">${tile(st.n ? ' hot' : '', `<span class="flm${st.n ? ' on' : ''}">${FLAME}</span>`, st.n, t(st.n > 1 ? 'jours de série' : 'jour de série'))}${tile('', `<span class="dsi">${STAR}</span>`, esc(t('{n} j', { n: st.best })), t('record'))}${tile('', `<span class="dsi">${CHECK}</span>`, got + '<span> / ' + all.length + '</span>', t('défis réussis'))}</div>
   <div class="dwk">${weekHTML()}<p class="dhx">${t(st.today ? 'Tu as déjà publié aujourd\'hui.' : st.pending ? 'Hier était ton jour de repos : publie aujourd\'hui pour continuer.' : st.n ? 'Publie aujourd\'hui pour garder ta série.' : 'Publie une pièce aujourd\'hui pour lancer une série.')} ${t('Un jour de repos par semaine est permis sans casser la série.')}${st.n ? ' ' + t(st.restLeft ? 'Ton jour de repos de cette semaine est encore disponible.' : 'Ton jour de repos de cette semaine est utilisé.') : ''}</p></div>
   <details class="dhr"><summary>${t('Comment gagner des points ?')}</summary><p>${t('Publier une pièce 1 point · vendre 3 · préparer un colis 1 · réussir un défi 5')}</p></details></div>`;
  const sec = (h, sub, L) => `<h3 class="dsec">${h}<small>${L.filter(defiDone).length} / ${L.length}</small></h3><p class="sub" style="margin:0 0 8px">${sub}</p>${L.length ? `<div class="dfg">${L.map(defiCard).join('')}</div>` : `<div class="card empty">${t('Tes défis arrivent dans un instant.')}</div>`}`;
  return hero + (packs ? `<button type="button" class="btn mint pkb" data-ptab="cartes">${GIFT}${t('{n} pack à ouvrir', { n: packs })}</button>` : '')
    + sec(t('Cette semaine'), t('1 défi commun et 2 pour toi. Chaque défi réussi offre un pack de cartes.'), W)
    + sec(t('Ce mois-ci'), MOIS[+m.slice(5) - 1] + ' ' + m.slice(0, 4) + ' · ' + t('3 défis communs et 3 pour toi. Un défi du mois offre un pack premium.'), M);
}
/* confettis à la première ouverture après un défi réussi */
function celebrate() {
  const done = [...defisOf('week'), ...defisOf('month')].filter(defiDone).map(d => d.id), seen = LSg('defiFx', []);
  const nw = done.filter(id => !seen.includes(id));
  if (nw.length) { LSs('defiFx', [...new Set([...seen, ...done])].slice(-60)); confetti(); }
}
const medal = (c, big) => `<span class="tvm m${c.tier}${c.tier ? '' : ' lock'}${big ? ' big' : ''}">${TICO[c.k] || ''}${c.tier ? '' : '<em class="lk"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/></svg></em>'}</span>`;
function tropheesBody() {
  const D = trophyData(), tot = D.reduce((a, c) => a + c.tier, 0), cnt = TIERS.map((_, i) => D.filter(c => c.tier === i + 1).length);
  const near = D.filter(c => c.next).sort((a, b) => b.pct - a.pct)[0];
  const head = `<div class="gcard tvh"><div class="tvc">${TIERS.map((n, i) => `<span><i class="tvd m${i + 1}"></i><b>${cnt[i]}</b><small>${esc(t(n))}</small></span>`).join('')}</div><div class="gl2">${t('{a} paliers sur {b}', { a: tot, b: CATS.length * TIERS.length })} · ${t('Chaque palier atteint offre un pack premium.')}</div></div>`;
  const nearH = near ? `<div class="card tvn"><span class="l">${t('Le plus proche')}</span><div class="tvnr">${medal(near, true)}<div><b>${t(near.t)} · ${t(TIERS[near.tier])}</b><div class="gl2">${t('Plus que {n} pour ce palier', { n: near.show(near.next - near.val) })}</div><div class="dfb" style="--dc:var(--acc)"><b style="width:${(near.pct * 100).toFixed(1)}%"></b></div></div></div></div>` : '';
  return head + nearH + `<div class="tvg">${D.map(c => `<div class="card tro t${c.tier}">${medal(c)}<b>${t(c.t)}</b><span class="tt2">${c.tier ? t(TIERS[c.tier - 1]) : t('à débloquer')}</span>
     <div class="pips">${TIERS.map((n, i) => `<i class="m${i + 1}${c.tier > i ? ' on' : ''}" title="${esc(t(n))}"></i>`).join('')}</div>
     <div class="dfb" style="--dc:var(--acc)"><b style="width:${(c.pct * 100).toFixed(1)}%"></b></div><small>${c.next ? t('{a} sur {b}', { a: c.show(c.val), b: c.show(c.next) }) : t('Palier Diamant atteint : {a}', { a: c.show(c.val) })}</small></div>`).join('')}</div>`;
}
function draw() {
  const body = tab === 'trophees' ? tropheesBody() : tab === 'cartes' ? cartesBody() : tab === 'classement' ? rangBody() : nowBody();
  showSheet(sheetHead(t('Défis, cartes et trophées')) + `<div class="chips ptabs" style="margin-bottom:12px">${TABS.map(([k, l]) => `<button type="button" class="chip sm${tab === k ? ' on' : ''}" data-ptab="${k}">${t(l)}</button>`).join('')}</div>` + body);
  $('shc').onclick = async e => {
    if (e.target.closest('[data-am]')) return app.amisClick(e);
    const tb = e.target.closest('[data-ptab]'); if (tb) { tab = tb.dataset.ptab; return draw(); }
    if (tab === 'cartes') { const r = cartesClick(e); if (r) draw(); return; }
    if (tab === 'classement') { const r = await rangClick(e); if (r) draw(); }
  };
  if (tab === 'classement') rangInit();
  if (tab === 'now') try { celebrate(); } catch (e) { /* effet facultatif */ }
  if (tab === 'cartes') cartesTilt($('shc'));
}

/* message quand tu montes de niveau (le premier calcul ne dit rien : on ne félicite pas pour l'existant) */
let lvT = null;
export function checkLevel() {
  if (app.importing || !app.loaded || !app.P.length) return;
  const L = levelOf(xpData().xp), seen = LSg('lvlSeen', null);
  if (seen === null) { LSs('lvlSeen', L.i); return; }
  if (L.i > seen) { LSs('lvlSeen', L.i); app.toast(t('Niveau {l} atteint !', { l: t(L.cur.n) }), null, 5000); }
}
const scheduleBadges0 = app.scheduleBadges;
app.scheduleBadges = function () { scheduleBadges0(); clearTimeout(lvT); lvT = setTimeout(() => { checkLevel(); checkTrophies(); checkUniques(); }, 1000); };
