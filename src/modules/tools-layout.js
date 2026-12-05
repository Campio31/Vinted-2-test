import { app } from '../state.js';
import { $ } from './core.js';
import { TI, TOOLS } from './tools-index.js';
import { TITLES } from './nav.js';

/* ---------- Rangement des outils (v72) ----------
   Plus d'onglet Outils : chaque outil est en haut de l'onglet où il sert (Stock, Vente, Bilan), et le 5e onglet devient « Extension »
   (les deux extensions Chrome : Vinted et TikTok Live). Tutoriel, indicateurs et rappels : Réglages, carte « Configuration ».
   Ne sont plus affichés : Ma journée (remplacée par les cartes « À faire » de Stock, Vente et Bilan), Live connecté (remplacé par l'extension TikTok), Réceptionner un carton et Clôture des ventes.
   Leur code reste en place et rien n'est effacé ; un lien data-tool existant marche toujours (app.openTool). */
export const GROUPS = {
  list: ['qr', 'vintage', 'fiches'],
  sales: ['live', 'colis', 'buyers'],
  dash: ['rapport', 'wrapped', 'trophees', 'lives', 'setup'],
  tools: ['vinted', 'tiktok'],
};
export const IN_SETTINGS = ['tuto', 'rappels'];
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
    /* v74 : « À faire » est le premier bouton de la barre (avec le nombre de tâches de l'onglet) ; il ouvre la liste dans une fenêtre */
    s.innerHTML = `<button type="button" class="tsb tdo" data-todo-open="${g}" title="${t('Les tâches de cet onglet')}"><span class="tic">${TODO_I}<em class="tbd" data-todo-n="${g}" hidden></em></span><span>${t('À faire')}</span></button>`
      + ofGroup(g).map(x => `<button type="button" class="tsb" data-tool="${x.k}" title="${t(x.d)}"><span class="tic">${x.i}${badge(x.k)}</span><span>${t(x.t)}</span></button>`).join('');
  });
  /* redessine aussi la fenêtre « À faire » si elle est ouverte (tâche faite ou reportée) */
  if (app.renderTodos) app.renderTodos(); else renderTodoBadges();
}
const TODO_I = TI('<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/>');
/** Pastille « À faire » : le nombre de tâches de l'onglet (cachée à zéro). */
export function renderTodoBadges() {
  document.querySelectorAll('[data-todo-n]').forEach(b => { const n = app.todoCount ? app.todoCount(b.dataset.todoN) : 0; b.hidden = !n; b.textContent = n ? String(n) : ''; b.setAttribute('aria-label', String(n)); });
}
app.renderTodoBadges = renderTodoBadges;
const all0 = app.renderAll;
app.renderAll = function () { all0.apply(this, arguments); renderStrips(); };
renderStrips();

/* ---- onglet Extension (ancien onglet Outils) ---- */
TITLES.tools = 'Extension';
app.renderTools = () => {
  $('tv').innerHTML = `<p class="sub">${t('Les extensions Chrome de Syno lisent tes comptes Vinted et TikTok, en lecture seule, et envoient tes données dans Syno.')}</p>
   <div class="tools tiles">${ofGroup('tools').map(x => `<button type="button" class="tool" data-tool="${x.k}"><span class="tic">${x.i}</span><span class="tx"><b>${t(x.t)}</b><small>${t(x.d)}</small></span></button>`).join('')}</div>`;
};

/* ---- Réglages : carte « Configuration » (v74 : plus de choix mode simple ou avancé, le Bilan complet s'affiche toujours) ---- */
/* v97 : la carte « Configuration » est éclatée : rappels dans « Alertes et rappels », tutoriel dans « Aide », indicateurs dans le Bilan */
const toolBtn = x => `<button type="button" class="tool" data-tool="${x.k}"><span class="tic">${x.i}</span><span class="tx"><b>${t(x.t)}</b><small>${t(x.d)}</small></span></button>`;
function renderConfig() {
  const r = $('rapc'), tu = $('tutc');
  if (r) r.innerHTML = `<h3>${t('Rappels et notifications')}</h3><p class="sub">${t('Colis à déposer, live prévu, temps forts')}</p><div class="tools">${[find('rappels')].filter(Boolean).map(toolBtn).join('')}</div>`;
  if (tu) tu.innerHTML = `<h3>${t('Tutoriel')}</h3><p class="sub">${t('Découvre chaque écran et chaque outil, reprends quand tu veux')}</p><div class="tools">${[find('tuto')].filter(Boolean).map(toolBtn).join('')}</div>
   <div style="margin:12px 0 0"><button type="button" class="lnk" data-owel="1">${t('Revoir l\'accueil')}</button></div>`;
}
const help0 = app.renderHelp;
app.renderHelp = function () { if (help0) help0.apply(this, arguments); renderConfig(); };
renderConfig();
$('v-set').addEventListener('click', e => {
  if (e.target.closest('[data-owel]')) { $('sheet').hidden = true; app.openWelcome(); }
});
