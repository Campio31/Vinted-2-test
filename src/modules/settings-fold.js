import { app } from '../state.js';
import { $, LSg, LSs } from './core.js';

/* ---------- Réglages : chaque carte se replie, sauf celles du compte ---------- */
/* Une seule carte reste ouverte : en ouvrir une referme la précédente.
   Toutes les cartes de préférences, de données et d'aide sont repliées au départ ; on ouvre celle dont on a besoin.
   Les cartes sont réécrites par leur module à chaque affichage : un observateur remet le pli sur le titre. */
/* v97 : 7 sections ; langue, apparence et confort réunis dans « affc » ; connexion et compte dans « moncpt » (toujours ouvert) */
const FOLD = ['cptc', 'cfgc', 'objc', 'fiscc', 'factc', 'rlc', 'rapc', 'affc', 'inst', 'bkc', 'xic', 'trc', 'hlp', 'tutc', 'abo'];
/* une pastille « à compléter » sur les cartes qui attendent une réponse */
const TODO = {
  fiscc: () => !app.cfg.fiscQ,
  factc: () => { const f = app.cfg.fact || {}; return !!f.on && !(String(f.nom || '').trim() && String(f.adr || '').trim() && String(f.siret || '').trim()); },
};
const host = $('v-set');
let open = LSg('setOpen', []);
open = Array.isArray(open) ? open.slice(0, 1) : [];

function apply() {
  FOLD.forEach(id => {
    const c = $(id); if (!c) return;
    const h = [...c.children].find(el => el.tagName === 'H3'); if (!h) return;
    c.classList.add('cs', 'sfold');
    h.classList.add('hd');
    h.dataset.sec = id;
    h.setAttribute('role', 'button');
    h.tabIndex = 0;
    const shut = !open.includes(id);
    c.classList.toggle('shut', shut);
    h.setAttribute('aria-expanded', String(!shut));
    const need = TODO[id] ? TODO[id]() : false, bd = h.querySelector('.stodo');
    if (need && !bd) h.insertAdjacentHTML('beforeend', `<span class="stodo">${t('à compléter')}</span>`);
    else if (!need && bd) bd.remove();
  });
  filter();
}

/* ---- recherche dans les Réglages : garde les cartes qui contiennent le mot, ouvre la première ---- */
const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let lastQ = '';
function filter() {
  const inp = $('setq'), q = norm(inp && inp.value).trim(); let first = null, any = false, sec = null, secAny = false;
  const close = () => { if (sec) sec.classList.toggle('sqh', !!q && !secAny); };
  [...host.children].forEach(el => {
    if (el.classList.contains('shd')) { close(); sec = el; secAny = false; return; }
    if (!el.classList.contains('card') || el.hidden) return;
    const hit = !q || norm(el.textContent).includes(q);
    el.classList.toggle('sqh', !hit);
    if (hit) { secAny = true; any = true; if (q && !first && FOLD.includes(el.id)) first = el.id; }
  });
  close();
  const none = $('setq0'); if (none) none.hidden = !q || any;
  if (q && q !== lastQ && first && !open.includes(first)) { open = [first]; lastQ = q; apply(); }
  lastQ = q;
}

function toggle(id) {
  open = open.includes(id) ? [] : [id];          /* une seule carte ouverte à la fois : ouvrir l'une ferme l'autre */
  LSs('setOpen', open);
  apply();
}

/** Ouvre une carte des Réglages (pour les liens qui y renvoient). */
app.openSetCard = id => { if (!open.includes(id)) { open = [id]; LSs('setOpen', open); apply(); } };

host.addEventListener('input', e => { if (e.target.id === 'setq') filter(); });
host.addEventListener('click', e => {
  const go = e.target.closest('[data-setgo]');
  if (go) { const id = go.dataset.setgo; const q = $('setq'); if (q && q.value) { q.value = ''; } app.openSetCard(id); const c = $(id); if (c && c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const h = e.target.closest('h3[data-sec]');
  if (h && host.contains(h) && h.parentNode.classList.contains('sfold')) toggle(h.dataset.sec);
});
host.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const h = e.target.closest && e.target.closest('h3[data-sec]');
  if (h && h === e.target && h.parentNode.classList.contains('sfold')) { e.preventDefault(); toggle(h.dataset.sec); }
});
new MutationObserver(apply).observe(host, { childList: true, subtree: true });
apply();
