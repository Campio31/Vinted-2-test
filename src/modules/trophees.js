import { app } from '../state.js';
import { LSg, LSs, eurR, ok, profit, sold } from './core.js';
import { streakInfo } from './gamification.js';
import { grantPack, owned } from './cartes.js';
import { tierFx } from './fx.js';

/* ---------- trophées à paliers ---------- */
/* Une catégorie = un compteur et cinq paliers : Bronze, Argent, Or, Platine, Diamant.
   Le palier se calcule à partir de ce que tu as déjà fait : rien n'est stocké (sauf le dernier palier vu, pour te féliciter une seule fois). */
export const TIERS = ['Bronze', 'Argent', 'Or', 'Platine', 'Diamant'];
const R = () => app.P.filter(p => !p.ex);
const fmt = { n: v => String(Math.round(v)), e: v => eurR(v), p: v => Math.round(v) + ' %' };
export const CATS = [
  { k: 'ventes', t: 'Ventes', d: 'Pièces vendues', th: [10, 50, 150, 500, 1500], f: 'n', v: () => R().filter(sold).length },
  { k: 'ca', t: 'Chiffre d\'affaires', d: 'Cumul des ventes', th: [1000, 5000, 15000, 50000, 150000], f: 'e', v: () => R().filter(sold).reduce((a, p) => a + (p.pv || 0), 0) },
  { k: 'benef', t: 'Bénéfice', d: 'Bénéfice net cumulé', th: [500, 2000, 7500, 25000, 75000], f: 'e', v: () => R().filter(sold).reduce((a, p) => a + profit(p), 0) },
  { k: 'pubs', t: 'Publications', d: 'Pièces publiées', th: [25, 100, 400, 1200, 3000], f: 'n', v: () => R().filter(p => ok(p.pub)).length },
  { k: 'serie', t: 'Série', d: 'Meilleure série de publication (jours)', th: [7, 14, 30, 60, 120], f: 'n', v: () => streakInfo().best },
  { k: 'colis', t: 'Colis', d: 'Colis préparés', th: [10, 50, 200, 600, 1500], f: 'n', v: () => R().filter(p => ok(p.exp)).length },
  { k: 'acheteurs', t: 'Acheteurs', d: 'Acheteurs différents', th: [10, 40, 120, 400, 1000], f: 'n', v: () => new Set(R().filter(sold).map(p => String(p.acheteur || '').toLowerCase().replace(/^@/, '')).filter(Boolean)).size },
  { k: 'ecoul', t: 'Écoulement', d: 'Part de tes pièces vendues (à partir de 20 pièces)', th: [30, 45, 60, 75, 90], f: 'p', v: () => { const a = R(); return a.length >= 20 ? a.filter(sold).length / a.length * 100 : 0; } },
  { k: 'defis', t: 'Défis', d: 'Défis réussis', th: [3, 10, 25, 60, 150], f: 'n', v: () => (app.cfg.defis || []).filter(d => d.done).length },
  { k: 'cartes', t: 'Collection', d: 'Cartes différentes', th: [5, 12, 22, 32, 43], f: 'n', v: () => owned() },
];

/* v94 : une icône par catégorie, pour la vitrine des médailles */
const sv = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
export const TICO = {
  ventes: sv('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.4"/>'),
  ca: sv('<circle cx="9" cy="9" r="5"/><path d="M15.5 9.5a5 5 0 1 1-6 6"/>'),
  benef: sv('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
  pubs: sv('<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l2-3h4l2 3"/>'),
  serie: sv('<path d="M12 3c1 3-2 4-2 7a2 2 0 0 0 4 0c3 2 5 4 5 7a7 7 0 0 1-14 0c0-4 3-5 3-8 1 1 2 1 4-6z"/>'),
  colis: sv('<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>'),
  acheteurs: sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>'),
  ecoul: sv('<path d="M6 3h12M6 21h12M7 3c0 5 10 7 10 18M17 3c0 5-10 7-10 18"/>'),
  defis: sv('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
  cartes: sv('<rect x="4" y="5" width="11" height="15" rx="2"/><path d="M15 7.5l4.5 1.5-4 12"/>'),
};
export function trophyData() {
  return CATS.map(c => {
    const v = c.v(), tier = c.th.filter(x => v >= x).length, next = c.th[tier] ?? null, prev = tier ? c.th[tier - 1] : 0;
    return Object.assign({}, c, { val: v, tier, next, pct: next ? Math.min(1, (v - prev) / (next - prev)) : 1, show: fmt[c.f] });
  });
}
export const trophyTiers = () => trophyData().reduce((a, c) => a + c.tier, 0);
app.trophyTiers = trophyTiers;

/** Félicite quand un palier est atteint (jamais au premier calcul) et offre un pack premium par palier. */
export function checkTrophies() {
  if (app.importing || !app.loaded || !app.P.length) return;
  const cur = Object.fromEntries(trophyData().map(c => [c.k, c.tier])), seen = LSg('trophSeen', null);
  if (seen === null) { LSs('trophSeen', cur); return; }
  const up = Object.keys(cur).filter(k => cur[k] > (seen[k] || 0));
  if (!up.length) return;
  LSs('trophSeen', cur);
  up.forEach(k => { for (let i = (seen[k] || 0) + 1; i <= cur[k]; i++) grantPack(i >= 4 ? 'a' : 'p', 't:' + k + ':' + i); });
  const c = CATS.find(x => x.k === up[0]);
  try { tierFx({ tier: cur[up[0]], icon: TICO[c.k], title: t('Trophée {n}', { n: t(TIERS[cur[up[0]] - 1]) }), sub: t(c.t) + ' · ' + t('un pack premium t\'attend') }); } catch (e) { /* effet facultatif */ }
  app.toast(t('Trophée {n} : {c}', { n: t(TIERS[cur[up[0]] - 1]), c: t(c.t) }) + ' · ' + t('un pack premium t\'attend'), null, 6000);
}
