import { app } from '../state.js';
import { $, esc, eur, title } from './core.js';
import { hydrate, phImg } from './photos.js';
import { bulkMod, bulkUndo } from './buyers.js';
import { sheetHead, showSheet } from './tools-index.js';

/* ---------- v94 : Stock rangé par compte ----------
   Mode d'affichage « Par compte » (à côté de Grille et Liste) : une colonne par compte, plus « Sans compte » et « Tous les comptes ».
   Sur ordinateur, on glisse une pièce d'une colonne à l'autre ; partout, le bouton ⇄ d'une carte ouvre le choix du compte.
   « Tout ranger » (colonne Sans compte) passe les pièces sans compte une par une. Chaque déplacement peut être annulé. */
const MAX = 100;
const cols = () => [['none', t('Sans compte')], ['*', t('Tous les comptes')], ...app.comptes().map(c => [c.id, c.n])];
const colOf = p => (p.stk === '*' ? '*' : p.stk && app.comptes().some(c => c.id === p.stk) ? p.stk : 'none');
const ico = p => (app.catSvg ? app.catSvg(p) : '');

function card(p) {
  return `<div class="sbc" draggable="true" data-id="${esc(p.id)}" data-sbid="${esc(p.id)}">${p.photo ? phImg(p.photo, 'th') : `<div class="th">${ico(p)}</div>`}<div class="m"><b>${esc(title(p))}</b><small>${esc([p.code, p.taille].filter(Boolean).join(' · '))}</small></div><button type="button" class="sbm" data-sbm="${esc(p.id)}" aria-label="${esc(t('Changer de compte'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg></button></div>`;
}
/** Tableau des colonnes pour la liste L (déjà filtrée et triée). La colonne « Sans compte » n'apparaît que si elle a des pièces. */
export function boardHTML(L) {
  const by = {}; L.forEach(p => { (by[colOf(p)] = by[colOf(p)] || []).push(p); });
  return `<div class="sbw">${cols().filter(([k]) => k !== 'none' || (by.none || []).length).map(([k, n]) => {
    const P = by[k] || [], val = P.reduce((s, p) => s + (p.achat || 0), 0);
    return `<section class="sbcol" data-col="${esc(k)}" aria-label="${esc(n)}"><div class="sbh"><b>${esc(n)}</b><span>${P.length} · ${eur(val)}</span></div>
     ${k === 'none' && P.length ? `<button type="button" class="btn sm mint sball" data-sball="1">${t('Tout ranger')}</button>` : ''}
     ${P.slice(0, MAX).map(card).join('')}${P.length > MAX ? `<p class="hint">${t('+ {n} autres : affine avec les filtres.', { n: P.length - MAX })}</p>` : ''}
     ${P.length ? '' : `<p class="sbe">${t('Glisse des pièces ici')}</p>`}</section>`;
  }).join('')}</div>`;
}
app.stockBoardHTML = boardHTML;

/** Range une pièce dans une colonne (none = sans compte). */
export function moveTo(ids, col, quiet) {
  const out = bulkMod(ids, q => { q.stk = col === 'none' ? '-' : col; return q; });   // '-' : sorti d'un compte à la main (la synchro ne le rangera plus)
  if (!out.length) return out;
  app.renderAll();
  if (!quiet) app.toast(t('Rangée dans {c}', { c: (cols().find(c => c[0] === col) || [, ''])[1] }), () => bulkUndo(out));
  return out;
}
app.stockMoveTo = moveTo; app.stockUndo = bulkUndo;

function openMove(id) {
  const p = app.P.find(x => x.id === id); if (!p) return;
  showSheet(sheetHead(t('Changer de compte')) + `<div class="card"><p class="sub">${esc(title(p))}</p><div class="chips">${cols().map(([k, n]) => `<button type="button" class="chip${colOf(p) === k ? ' on' : ''}" data-sbto="${esc(k)}">${esc(n)}</button>`).join('')}</div></div>`);
  $('shc').onclick = e => { const b = e.target.closest('[data-sbto]'); if (!b) return; $('sheet').hidden = true; moveTo([id], b.dataset.sbto); };
}

/* « Tout ranger » : une pièce à la fois, un tap sur le compte, pièce suivante */
function openSorter() {
  const L = app.P.filter(p => p.statut !== 'Vendu').filter(p => colOf(p) === 'none'), done = [];
  let i = 0;
  const draw = () => {
    if (i >= L.length) { $('sheet').hidden = true; if (done.length) app.toast(t('{n} pièces rangées', { n: done.length }), () => bulkUndo(done)); return; }
    const p = L[i];
    showSheet(sheetHead(t('Ranger le stock')) + `<div class="card sbs"><div class="sbsp">${p.photo ? phImg(p.photo, 'th') : `<div class="th">${ico(p)}</div>`}</div><b>${esc(title(p))}</b><small>${esc([p.code, p.taille].filter(Boolean).join(' · '))}</small>
      <div class="hint">${t('Pièce {i} sur {n}', { i: i + 1, n: L.length })}</div>
      <div class="chips" style="justify-content:center;margin-top:10px">${cols().filter(c => c[0] !== 'none').map(([k, n]) => `<button type="button" class="chip" data-sbto="${esc(k)}">${esc(n)}</button>`).join('')}</div>
      <div class="acts two"><button type="button" class="btn sec" data-sbskip="1">${t('Passer')}</button><button type="button" class="btn sec" data-sbstop="1">${t('Terminer')}</button></div></div>`);
    hydrate();
    $('shc').onclick = e => {
      const b = e.target.closest('[data-sbto]');
      if (b) { done.push(...moveTo([p.id], b.dataset.sbto, true)); i++; return draw(); }
      if (e.target.closest('[data-sbskip]')) { i++; return draw(); }
      if (e.target.closest('[data-sbstop]')) { i = L.length; return draw(); }
    };
  };
  draw();
}

/* boutons et glisser-déposer, dans la liste du stock */
const lst = $('lst');
if (lst) {
  lst.addEventListener('click', e => {
    const m = e.target.closest('[data-sbm]'); if (m) { e.stopPropagation(); return openMove(m.dataset.sbm); }
    if (e.target.closest('[data-sball]')) { e.stopPropagation(); return openSorter(); }
  }, true);
  let drag = null;
  lst.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.sbc'); if (!c) return; drag = c.dataset.sbid; c.classList.add('drag'); try { e.dataTransfer.setData('text/plain', drag); e.dataTransfer.effectAllowed = 'move'; } catch (er) { /* */ } });
  lst.addEventListener('dragend', e => { const c = e.target.closest && e.target.closest('.sbc'); if (c) c.classList.remove('drag'); lst.querySelectorAll('.sbcol.over').forEach(x => x.classList.remove('over')); drag = null; });
  lst.addEventListener('dragover', e => { const col = drag && e.target.closest && e.target.closest('.sbcol'); if (!col) return; e.preventDefault(); lst.querySelectorAll('.sbcol.over').forEach(x => { if (x !== col) x.classList.remove('over'); }); col.classList.add('over'); });
  lst.addEventListener('drop', e => { const col = drag && e.target.closest && e.target.closest('.sbcol'); if (!col) return; e.preventDefault(); const id = drag; drag = null; col.classList.remove('over'); const p = app.P.find(x => x.id === id); if (p && colOf(p) !== col.dataset.col) moveTo([id], col.dataset.col); });
}
