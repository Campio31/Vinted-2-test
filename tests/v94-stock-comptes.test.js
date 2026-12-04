import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const tick = ms => new Promise(r => setTimeout(r, ms));
let V;
beforeAll(async () => {
  await demarrer(30);
  await import('../src/modules/comptes.js');
  await import('../src/modules/stock-view.js');
  V = await import('../src/modules/vinted-view.js');
  app.setCfg({ comptes: [{ id: 'cv', n: 'Vinted Pro', pf: 'Vinted', k: 'pro', fiscal: true, vid: '111' }, { id: 'cw', n: 'Vinted Perso', pf: 'Vinted', k: 'perso', fiscal: false, vid: '222' }, { id: 'ct', n: 'TikTok', pf: 'TikTok Live', k: 'pro', fiscal: true }], cptMain: 'cv' }, true);
  app.P.filter(p => p.statut !== 'Vendu').forEach(p => { if (p.stk != null) { const q = Object.assign({}, p); delete q.stk; app.save(q); } });
});
afterAll(() => { app.setCfg({ comptes: [], cptMain: '' }, true); });
const dispo = () => app.P.filter(p => p.statut !== 'Vendu');

describe('v94 : stock rangé par compte', () => {
  it('le tableau a une colonne par compte, « Sans compte » seulement si besoin', () => {
    const d = document.createElement('div'); d.innerHTML = app.stockBoardHTML(dispo());
    const cols = [...d.querySelectorAll('.sbcol')].map(c => c.dataset.col);
    expect(cols).toEqual(['none', '*', 'cv', 'cw', 'ct']);
    expect(d.querySelector('[data-sball]')).not.toBeNull();
  });
  it('déplacer une pièce change son compte, et s\'annule', () => {
    const p = dispo()[0], out = app.stockMoveTo([p.id], 'cw', true);
    expect(app.P.find(x => x.id === p.id).stk).toBe('cw');
    app.stockUndo(out); expect(app.P.find(x => x.id === p.id).stk).toBeUndefined();
  });
  it('« Sans compte » choisi à la main est gardé (la synchro ne le range plus)', () => {
    const p = dispo()[1]; app.stockMoveTo([p.id], 'none', true);
    expect(app.P.find(x => x.id === p.id).stk).toBe('-');
    const d = document.createElement('div'); d.innerHTML = app.stockBoardHTML([app.P.find(x => x.id === p.id)]);
    expect(d.querySelector('.sbcol[data-col="none"] [data-sbid]').dataset.sbid).toBe(p.id);
    expect(app.autoStk([{ id: p.id, src: 'vinted', dress: '111' }], true)).toEqual([]);
  });
});

describe('v94 : la synchro range le stock dans le bon compte', () => {
  it('dressing → compte relié ; TikTok → le seul compte TikTok', () => {
    expect(app.compteForSync('vinted', '111')).toBe('cv');
    expect(app.compteForSync('vinted', 222)).toBe('cw');
    expect(app.compteForSync('vinted', '999')).toBe('');
    expect(app.compteForSync('tiktok')).toBe('ct');
  });
  it('un seul compte Vinted sans dressing relié : il reçoit tout', () => {
    const L = app.cfg.comptes; app.setCfg({ comptes: [{ id: 'cv', n: 'Vinted', pf: 'Vinted', k: 'pro', fiscal: true }] }, true);
    expect(app.compteForSync('vinted', '555')).toBe('cv');
    app.setCfg({ comptes: L }, true);
  });
  it('range les pièces liées jamais rangées ; plusieurs dressings → tous les comptes ; jamais une pièce déjà rangée', async () => {
    const [a, b, c, d, e] = dispo().filter(p => p.stk == null);
    app.stockMoveTo([d.id], 'ct', true);
    const anns = [
      { vinted_id: '1', piece_id: a.id, vinted_user_id: '111' },
      { vinted_id: '2', piece_id: b.id, vinted_user_id: '111' }, { vinted_id: '3', piece_id: b.id, vinted_user_id: '222' },
      { vinted_id: '4', piece_id: c.id, vinted_user_id: '999' },
      { vinted_id: '5', piece_id: d.id, vinted_user_id: '111' },
      { vinted_id: '6', piece_id: e.id, vinted_user_id: '222', missing: true }];
    const out = app.autoStk(V.stockLinks(anns), true); await tick(5);
    expect(out.length).toBe(2);
    expect(app.P.find(x => x.id === a.id).stk).toBe('cv');
    expect(app.P.find(x => x.id === b.id).stk).toBe('*');
    expect(app.P.find(x => x.id === c.id).stk).toBeUndefined();   // dressing inconnu : reste à ranger
    expect(app.P.find(x => x.id === d.id).stk).toBe('ct');        // déjà rangée à la main
    expect(app.P.find(x => x.id === e.id).stk).toBeUndefined();   // annonce disparue
    const f = dispo().find(p => p.stk == null);
    app.autoStk([{ id: f.id, src: 'tiktok' }], true);
    expect(app.P.find(x => x.id === f.id).stk).toBe('ct');
  });
  it('Réglages : un compte Vinted montre le numéro de son dressing', () => {
    const c = document.getElementById('cptc'); if (!c) return;
    app.renderComptes();
    expect(c.querySelector('[data-cf="vid"]').value).toBe('111');
    expect(c.querySelectorAll('[data-cvid]').length).toBe(2);
  });
});
