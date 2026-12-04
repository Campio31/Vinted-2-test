import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
const tick = ms => new Promise(r => setTimeout(r, ms));
let nav;
beforeAll(async () => {
  await demarrer(40);
  await import('../src/modules/comptes.js');
  nav = await import('../src/modules/nav.js');
  app.setCfg({ comptes: [{ id: 'cv', n: 'Vinted Pro', pf: 'Vinted', k: 'pro', fiscal: true }, { id: 'cl', n: 'Leboncoin', pf: 'Leboncoin', k: 'pro', fiscal: true }], cptMain: 'cv' }, true);
  const av = app.P.filter(p => p.statut === 'Disponible');
  av.forEach((p, i) => app.save(Object.assign({}, p, { stk: ['*', 'cv', 'cl'][i % 3] })));
});
afterAll(() => { app.cptFilt = ''; app.setCfg({ comptes: [], cptMain: '' }, true); });

describe('v93 : plusieurs comptes', () => {
  it('une pièce « tous les comptes » est en vente sur chaque compte', () => {
    const p = app.P.find(x => x.stk === '*');
    expect(app.onCompte(p, 'cv')).toBe(true); expect(app.onCompte(p, 'cl')).toBe(true);
    expect(app.stkName(p)).toBe(t('Tous les comptes'));
  });
  it('Stock : rangée de comptes, le filtre garde les pièces du compte et celles de tous les comptes', async () => {
    nav.go('list'); app.renderList(); await tick(10);
    const r = $('flt_cpt'); expect(r.hidden).toBe(false);
    expect([...r.querySelectorAll('[data-kcf]')].map(b => b.dataset.kcf)).toEqual(['', 'cv', 'cl']);
    r.querySelector('[data-kcf="cl"]').click(); await tick(10);
    const ids = [...document.querySelectorAll('#lst [data-id]')].map(e => e.dataset.id);
    expect(ids.length).toBeGreaterThan(0);
    ids.forEach(id => { const p = app.P.find(x => x.id === id); expect(['*', 'cl']).toContain(p.stk); });
    $('flt_cpt').querySelector('[data-kcf=""]').click(); await tick(10);
  });
  it('Vente : rangée de comptes', async () => {
    nav.go('sales'); await tick(10);
    expect($('sflt_cpt') && $('sflt_cpt').querySelectorAll('[data-scf]').length).toBe(3);
  });
  it('Bilan : rangée de comptes, le filtre s\'applique', async () => {
    nav.go('dash'); app.renderDash(); await tick(10);
    $('per_cpt').querySelector('[data-pcf="cl"]').click(); await tick(10);
    expect(app.cptFilt).toBe('cl');
    $('per_cpt').querySelector('[data-pcf=""]').click(); await tick(10);
    expect(app.cptFilt).toBe('');
  });
  it('une vente d\'une pièce « tous les comptes » prend le compte de sa plateforme', () => {
    const p = app.P.find(x => x.stk === '*' && x.statut === 'Disponible');
    app.save(Object.assign({}, p, { statut: 'Vendu', pv: 20, dv: '2026-12-01', canal: 'Leboncoin' }));
    expect(app.P.find(x => x.id === p.id).cpt).toBe('cl');
  });
  it('sans compte ou avec un seul : pas de rangée', () => {
    expect(app.cptQuick('', 'x')).not.toBe('');
    const L = app.cfg.comptes; app.setCfg({ comptes: [L[0]] }, true);
    expect(app.cptQuick('', 'x')).toBe('');
    app.setCfg({ comptes: L }, true);
  });
});
