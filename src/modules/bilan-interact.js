/* ---------- Bilan : graphiques interactifs (v76) ----------
   Chaque barre, point de courbe ou part de donut porte data-tip : au survol de la souris (ordinateur) ou au toucher (téléphone),
   une infobulle donne le détail (mois, chiffre d'affaires, bénéfice, nombre de ventes…) et l'élément est mis en avant.
   Sur les graphiques en barres à deux séries, un toucher sur la légende masque ou réaffiche la série. */
const ROOT = '#dsh, #shc';
let tip = null, cur = null;

const css = '#btip{position:fixed;z-index:200;max-width:280px;background:var(--ink);color:var(--card);font-size:12.5px;font-weight:600;line-height:1.35;padding:7px 10px;border-radius:9px;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.18)}'
  + '.mo>div[data-tip]{cursor:pointer;border-radius:6px}.mo>div.tipon{background:var(--soft)}'
  + '@media(hover:hover){.mo:hover>div{opacity:.45}.mo>div:hover,.mo>div.tipon{opacity:1}}'
  + '.hit{fill-opacity:0;cursor:pointer}.hit:hover,.hit.tipon{fill-opacity:1}'
  + '.arc{cursor:pointer}.arc:hover,.arc.tipon{stroke-width:21}'
  + '.card.hide-c .mo i.c,.card.hide-p .mo i.p{visibility:hidden}'
  + '.card:has(.mo .pair) .lgd span{cursor:pointer;user-select:none}.lgd span.off{opacity:.4;text-decoration:line-through}';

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
const target = e => { const el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null; return el && el.closest(ROOT) ? el : null; };
/* point de l'écran où placer l'infobulle : la souris, sinon le haut de l'élément touché */
const at = (e, el) => { if (e.clientX || e.clientY) return [e.clientX, e.clientY]; const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top]; };

if (typeof document !== 'undefined') {
  ensure();
  document.addEventListener('pointermove', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = target(e); if (el) showTip(el, e.clientX, e.clientY); else if (cur) hideTip();
  });
  document.addEventListener('click', e => {
    const el = target(e);
    if (el) { if (cur === el && e.pointerType && e.pointerType !== 'mouse') hideTip(); else showTip(el, ...at(e, el)); return; }
    if (cur) hideTip();
    /* légende : masquer ou réafficher une série des graphiques en barres */
    const s = e.target && e.target.closest ? e.target.closest('.lgd span') : null; if (!s || !s.closest(ROOT)) return;
    const card = s.closest('.card'); if (!card || !card.querySelector('.mo .pair')) return;
    const k = s.classList.contains('p') ? 'p' : 'c', off = card.classList.toggle('hide-' + k); s.classList.toggle('off', off);
  });
  addEventListener('scroll', () => { if (cur) hideTip(); }, true);
}
