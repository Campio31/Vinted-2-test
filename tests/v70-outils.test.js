// v70 : rangement des outils (Réglages, Live unique), « Ma journée » ouvre son onglet, aperçu de la fiche lisible.
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
const tick = ms => new Promise(r => setTimeout(r, ms));
let nav;
beforeAll(async () => { await demarrer(120); nav = await import('../src/modules/nav.js'); });
afterEach(() => { $('sheet').hidden = true; });

describe('v70 : outils rangés', () => {
  it('Tutoriel, fiches, indicateurs et rappels sont dans les Réglages, plus dans Outils', async () => {
    const L = app.toolsView().list.map(x => x.k);
    for (const k of ['tuto', 'fiches', 'setup', 'rappels', 'liveco', 'tiktok', 'recep', 'cloture']) expect(L).not.toContain(k);
    nav.go('set'); await tick(20);
    expect([...$('otc').querySelectorAll('[data-tool]')].map(b => b.dataset.tool)).toEqual(['tuto', 'fiches', 'setup', 'rappels']);
    $('otc').querySelector('[data-tool="setup"]').click(); await tick(10);
    expect($('sheet').hidden).toBe(false);
  });
  it('un seul outil Live, qui ouvre ses quatre parties', async () => {
    expect(app.toolsView().list.filter(x => /live|tiktok/i.test(x.k))).toHaveLength(1);
    await app.openTool('live');
    $('shc').querySelector('[data-lh="lives"]').click(); await tick(10);
    expect($('shc').textContent).toMatch(/live/i);
  });
});

describe('v70 : Ma journée', () => {
  it('l\'outil ouvre le Bilan sur l\'onglet Ma journée, pas sur Général', async () => {
    localStorage.setItem('bilTab', JSON.stringify('g'));
    nav.go('dash'); await tick(20);
    app.openTool('journee'); await tick(30);
    expect(app.view).toBe('dash');
    expect($('dsh').dataset.bt).toBe('j');
    expect($('per').querySelector('.btabs .chip.on').dataset.bt).toBe('j');
  });
});

describe('v70 : aperçu de la fiche', () => {
  it('chaque info est une case avec son libellé et sa valeur', async () => {
    nav.go('add'); await tick(10);
    Object.assign(app.addForm.state, { cat: 'Tshirt', marque: 'adidas', taille: 'M', coul: ['Noir'] });
    app.addForm.draw(); await tick(20);
    const cases = [...$('fprev').querySelectorAll('.fpg .fpk')];
    expect(cases.length).toBeGreaterThan(10);
    const marque = cases.find(c => c.querySelector('dt').textContent === 'Marque' || c.querySelector('dt').textContent === 'Brand');
    expect(marque.querySelector('dd').textContent).toBe('adidas');
    expect($('fprev').querySelector('.kv')).toBeNull();
  });
});
