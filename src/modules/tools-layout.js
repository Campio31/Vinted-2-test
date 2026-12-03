import { app } from '../state.js';
import { $ } from './core.js';
import { TI, TOOLS, sheetHead, showSheet } from './tools-index.js';
import { closeSheet } from './piece-sheet.js';
import { go } from './nav.js';

/* ---------- Rangement des outils ----------
   1) Tutoriel, Compléter et nettoyer les fiches, Configurer mes indicateurs, Rappels et notifications : dans les Réglages (carte « Configuration »), plus dans Outils.
   2) Live, Live connecté et TikTok Live : un seul outil « Live » qui ouvre les trois, plus le bilan des lives.
   Les outils restent enregistrés (TOOLS) : seule la liste affichée dans Outils change, les liens existants (data-tool) marchent toujours. */
export const IN_SETTINGS = ['tuto', 'fiches', 'setup', 'rappels'];
export const LIVE_PARTS = ['liveco', 'tiktok'];
/* Réceptionner un carton et Clôture des ventes : retirés de la liste (v71, jugés inutiles). Leur code reste en place, rien n'est effacé. */
export const REMOVED = ['recep', 'cloture'];
const HIDDEN = [...IN_SETTINGS, ...LIVE_PARTS, ...REMOVED];

const lv = TOOLS.find(x => x.k === 'live');
if (lv) Object.assign(lv, { t: 'Live', d: 'Vendre en direct, prix d\'achat dans la Console TikTok, ventes et ballots, bilan de chaque live' });

const view0 = app.toolsView;
app.toolsView = function () {
  const v = view0 ? view0.apply(this, arguments) : { list: TOOLS, head: '', foot: '' };
  return Object.assign({}, v, { list: v.list.filter(x => !HIDDEN.includes(x.k)) });
};

/* ---- outil Live : un seul point d'entrée ---- */
const LIVE = [
  ['sell', 'Vendre en direct', 'Pendant le live : tape le code, le prix et le pseudo, la vente est enregistrée', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
  ['tiktok', 'Console TikTok LIVE', 'Relie tes produits TikTok à tes pièces : l\'extension affiche le prix d\'achat à côté de chaque produit', '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.5 2.5 2.5 4 5 4"/>'],
  ['liveco', 'Ventes et ballots', 'Importe les commandes de ta boutique (fichier TikTok Shop) : ventes par live, stock et résultat de chaque ballot', '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3M7 10h5M7 14h3"/>'],
  ['lives', 'Bilan des lives', 'Chiffre, bénéfice et heures fortes de chaque live, comparés aux précédents', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
];
export function openLiveHub() {
  showSheet(sheetHead(t('Live')) + `<div class="tools">${LIVE.map(([k, l, d, i]) => `<button type="button" class="tool" data-lh="${k}"><span class="tic">${TI(i)}</span><span class="tx"><b>${t(l)}</b><small>${t(d)}</small></span></button>`).join('')}</div>`);
  $('shc').onclick = e => {
    const b = e.target.closest('[data-lh]'); if (!b) return;
    const k = b.dataset.lh;
    if (k === 'sell') { closeSheet(); go('quick'); } else app.openTool(k);
  };
}
app.openLiveHub = openLiveHub;
const open0 = app.openTool;
app.openTool = k => (k === 'live' ? openLiveHub() : open0(k));

/* ---- Réglages : carte « Configuration » ---- */
function renderConfig() {
  const c = $('otc'); if (!c) return;
  c.innerHTML = `<h3>${t('Configuration')}</h3><p class="sub">${t('Tutoriel, fiches à compléter, indicateurs du Bilan et rappels.')}</p>
   <div class="tools">${IN_SETTINGS.map(k => TOOLS.find(x => x.k === k)).filter(Boolean).map(x => `<button type="button" class="tool" data-tool="${x.k}"><span class="tic">${x.i}</span><span class="tx"><b>${t(x.t)}</b><small>${t(x.d)}</small></span></button>`).join('')}</div>`;
}
const help0 = app.renderHelp;
app.renderHelp = function () { if (help0) help0.apply(this, arguments); renderConfig(); };
renderConfig();

