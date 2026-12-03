import { app } from '../state.js';
import { $ } from './core.js';
import { TI, TOOLS } from './tools-index.js';
import { TITLES } from './nav.js';

/* ---------- Rangement des outils (v72) ----------
   Plus d'onglet Outils : chaque outil est en haut de l'onglet où il sert (Stock, Vente, Bilan), et le 5e onglet devient « Extension »
   (les deux extensions Chrome : Vinted et TikTok Live). Tutoriel, indicateurs, rappels et mode simple ou avancé : Réglages, carte « Configuration ».
   Ne sont plus affichés : Ma journée (remplacée par les cartes « À faire » de Stock, Vente et Bilan), Live connecté (remplacé par l'extension TikTok), Réceptionner un carton et Clôture des ventes.
   Leur code reste en place et rien n'est effacé ; un lien data-tool existant marche toujours (app.openTool). */
export const GROUPS = {
  list: ['qr', 'vintage', 'fiches'],
  sales: ['live', 'colis', 'buyers'],
  dash: ['rapport', 'fisc', 'wrapped', 'trophees', 'lives'],
  tools: ['vinted', 'tiktok'],
};
export const IN_SETTINGS = ['tuto', 'setup', 'rappels'];
const HOSTS = { list: 'v-list', sales: 'v-sales', dash: 'v-dash' };

/* « Bilan des lives » n'était pas dans la liste des outils (il s'ouvrait depuis le Bilan) ; « Live » devient « Vendre en direct ». */
const EXTRA = { lives: { k: 'lives', t: 'Bilan des lives', d: 'Chiffre, bénéfice et heures fortes de chaque live, comparés aux précédents', i: TI('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>') } };
const lv = TOOLS.find(x => x.k === 'live');
if (lv) Object.assign(lv, { t: 'Vendre en direct', d: 'Pendant le live : tape le code, le prix et le pseudo, la vente est enregistrée' });
const find = k => TOOLS.find(x => x.k === k) || EXTRA[k];
const ofGroup = g => GROUPS[g].map(find).filter(Boolean);

/* la liste « de tous les outils » (tutoriel, tests) : ceux des trois onglets puis les extensions */
app.toolsView = () => ({ list: ['list', 'sales', 'dash', 'tools'].flatMap(ofGroup), head: '', foot: '' });
app.essentials = () => [];

/* ---- barre d'outils en haut de Stock, Vente et Bilan ---- */
const badge = k => { const n = k === 'colis' && app.colisCount ? app.colisCount() : 0; return n ? `<em class="tbd" aria-label="${n}">${n}</em>` : ''; };
export function renderStrips() {
  Object.entries(HOSTS).forEach(([g, id]) => {
    const h = $(id); if (!h) return;
    let s = h.querySelector(':scope > .tstrip');
    if (!s) { h.insertAdjacentHTML('afterbegin', `<div class="tstrip" data-strip="${g}" role="toolbar"></div>`); s = h.firstElementChild; }
    s.setAttribute('aria-label', t('Outils'));
    s.innerHTML = ofGroup(g).map(x => `<button type="button" class="tsb" data-tool="${x.k}" title="${t(x.d)}"><span class="tic">${x.i}${badge(x.k)}</span><span>${t(x.t)}</span></button>`).join('');
    /* v73 : la carte « À faire » de l'onglet, juste sous ses outils (remplace « Ma journée ») */
    if (!s.nextElementSibling || !s.nextElementSibling.matches('.todoh')) s.insertAdjacentHTML('afterend', `<div class="todoh" data-todo="${g}"></div>`);
  });
  if (app.renderTodos) app.renderTodos();
}
const all0 = app.renderAll;
app.renderAll = function () { all0.apply(this, arguments); renderStrips(); };
renderStrips();

/* ---- onglet Extension (ancien onglet Outils) ---- */
TITLES.tools = 'Extension';
app.renderTools = () => {
  $('tv').innerHTML = `<p class="sub">${t('Les extensions Chrome de Syno lisent tes comptes Vinted et TikTok, en lecture seule, et envoient tes données dans Syno.')}</p>
   <div class="tools tiles">${ofGroup('tools').map(x => `<button type="button" class="tool" data-tool="${x.k}"><span class="tic">${x.i}</span><span class="tx"><b>${t(x.t)}</b><small>${t(x.d)}</small></span></button>`).join('')}</div>`;
};

/* ---- Réglages : carte « Configuration » (et le choix mode simple ou avancé, qui était dans Outils) ---- */
function renderConfig() {
  const c = $('otc'); if (!c) return;
  const simple = app.cfg.mode === 'simple';
  c.innerHTML = `<h3>${t('Configuration')}</h3><p class="sub">${t('Tutoriel, indicateurs du Bilan, rappels et affichage du Bilan.')}</p>
   <div class="tools">${IN_SETTINGS.map(find).filter(Boolean).map(x => `<button type="button" class="tool" data-tool="${x.k}"><span class="tic">${x.i}</span><span class="tx"><b>${t(x.t)}</b><small>${t(x.d)}</small></span></button>`).join('')}</div>
   <div class="chips" style="margin:12px 0 0"><button type="button" class="chip sm${simple ? ' on' : ''}" data-omode="simple">${t('Mode simple')}</button><button type="button" class="chip sm${simple ? '' : ' on'}" data-omode="avance">${t('Mode avancé')}</button><button type="button" class="lnk" data-owel="1" style="margin-left:auto">${t('Revoir l\'accueil')}</button></div>`;
}
const help0 = app.renderHelp;
app.renderHelp = function () { if (help0) help0.apply(this, arguments); renderConfig(); };
renderConfig();
$('v-set').addEventListener('click', e => {
  const m = e.target.closest('[data-omode]');
  if (m) { app.setCfg({ mode: m.dataset.omode }, true); app.renderAll(); renderConfig(); return; }
  if (e.target.closest('[data-owel]')) { $('sheet').hidden = true; app.openWelcome(); }
});
