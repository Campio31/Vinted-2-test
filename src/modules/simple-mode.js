import '../mode.css';
import { app } from '../state.js';
import { $, age, avail, ok, profit, sold, today } from './core.js';
import { CFG0 } from './settings-core.js';
import { TOOLS } from './tools-index.js';

/* ---------- mode simple / avancé et écran « Aujourd'hui » ---------- */
/* Mode avancé (par défaut pour les comptes existants) : tout est visible, comme avant.
   Mode simple (proposé aux nouveaux) : depuis la v74, il ne réduit plus le Bilan (le Bilan complet s'affiche toujours). */
Object.assign(CFG0, { mode: 'avance', onb: null });

const isSimple = () => app.cfg.mode === 'simple';

/* les 8 outils du mode simple : ceux qui servent à ton profil d'abord, puis les basiques */
export function essentials() {
  /* depuis la v43 : les 6 outils majeurs sont les mêmes pour tout le monde */
  return ['colis', 'trophees', 'qr', 'vintage', 'buyers', 'rapport'].filter(k => TOOLS.some(x => x.k === k));
}

/* Onglet Outils : 6 grandes tuiles (ceux de ton profil), puis tous les autres en liste compacte (tools-index.js).
   Le mode simple ne change plus que le Bilan ; il garde le lien « Revoir l'accueil ». */
app.essentials = () => essentials().slice(0, 6);
app.toolsView = function () {
  const simple = isSimple();
  const head = `<div class="chips" style="margin-bottom:12px"><button type="button" class="chip sm${simple ? ' on' : ''}" data-mode="simple">${t('Mode simple')}</button><button type="button" class="chip sm${simple ? '' : ' on'}" data-mode="avance">${t('Mode avancé')}</button></div>`;
  const replay = `<div class="wfoot"><button type="button" class="wlnk" data-wreplay="1">${t('Revoir l\'accueil')}</button></div>`;
  return { list: TOOLS, head, foot: simple ? replay : '' };
};
$('tv').addEventListener('click', e => {
  const m = e.target.closest('[data-mode]');
  if (m) { app.setCfg({ mode: m.dataset.mode }, true); app.renderAll(); return app.renderTools(); }
  if (e.target.closest('[data-wreplay]')) { $('sheet').hidden = true; app.openWelcome(); }
});

/* ---------- « Aujourd'hui » : 4 choses seulement ---------- */
export function todayData() {
  const A = app.P.filter(avail), td = today(), mo = td.slice(0, 7);
  const sT = app.P.filter(p => sold(p) && p.dv === td);
  const sM = app.P.filter(p => sold(p) && (p.dv || '').slice(0, 7) === mo);
  const useCA = app.cfg.goalMode === 'ca';
  const goal = (useCA ? +app.cfg.goalCA : +app.cfg.goal) || 0;
  const net = sM.reduce((a, p) => a + profit(p), 0), ca = sM.reduce((a, p) => a + (p.pv || 0), 0), val = useCA ? ca : net;
  return {
    toPub: A.filter(p => !ok(p.pub)).length,
    soldN: sT.length, soldCA: sT.reduce((a, p) => a + (p.pv || 0), 0),
    stale: A.filter(p => age(p) >= 60).length,
    month: val, goal, pct: goal > 0 ? Math.max(0, Math.min(100, Math.round(val / goal * 100))) : 0, useCA,
    empty: !app.P.length, examples: app.P.filter(p => p.ex).length,
  };
}

const exHTML = d => d.examples ? `<div class="tdx"><span>${t('{n} pièces d\'exemple dans ton stock.', { n: d.examples })}</span><button type="button" class="btn sec" data-td="delex">${t('Supprimer les exemples')}</button></div>` : '';
const renderDash25 = app.renderDash;
/* v74 : le Bilan complet s'affiche directement, dans les deux modes ; plus d'écran « Aujourd'hui » ni de bilan réduit.
   Seul le rappel des pièces d'exemple reste en haut du Bilan quand il y en a. */
app.renderDash = function () {
  renderDash25();
  const box = $('dsh');
  if (!box || !app.loaded) return;
  const d = todayData();
  if (d.examples) box.insertAdjacentHTML('afterbegin', `<div class="card tdy" data-ck="today" data-lb="${t('Pièces d\'exemple')}">${exHTML(d)}</div>`);
  $('per').style.display = '';
};

$('dsh').addEventListener('click', async e => {
  const b = e.target.closest('[data-td]');
  if (!b) return;
  if (b.dataset.td === 'delex') { for (const x of app.P.filter(p => p.ex)) await app.remove(x.id); return app.toast(t('Exemples supprimés')); }
});
