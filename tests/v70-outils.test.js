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
  it('Tutoriel, indicateurs et rappels sont dans les Réglages ; outils retirés absents', async () => {
    const L = app.toolsView().list.map(x => x.k);
    for (const k of ['tuto', 'rappels', 'liveco', 'journee', 'recep', 'cloture']) expect(L).not.toContain(k);
    nav.go('set'); await tick(20);
    /* v97 : le tutoriel est dans « Aide », les rappels dans « Alertes et rappels », les indicateurs dans la barre du Bilan */
    expect($('tutc').querySelector('[data-tool="tuto"]')).not.toBeNull();
    expect($('rapc').querySelector('[data-tool="rappels"]')).not.toBeNull();
    nav.go('dash'); await tick(10);
    $('v-dash').querySelector('.tstrip [data-tool="setup"]').click(); await tick(10);
    expect($('sheet').hidden).toBe(false);
  });
  it('v72 : le bilan des lives s\'ouvre depuis la barre du Bilan', async () => {
    nav.go('dash'); await tick(10);
    $('v-dash').querySelector('.tstrip [data-tool="lives"]').click(); await tick(10);
    expect($('sheet').hidden).toBe(false);
    expect($('shc').textContent).toMatch(/live/i);
  });
});

/* v73 : « Ma journée » est remplacée par les cartes « À faire » de Stock, Vente et Bilan */
describe('v73 : plus de « Ma journée »', () => {
  it('le Bilan n\'a plus d\'onglet Ma journée ; un ancien choix « j » revient sur Général', async () => {
    app.setBilTab('j');
    nav.go('dash'); app.renderDash(); await tick(20);
    expect([...$('per').querySelectorAll('.btabs [data-bt]')].map(b => b.dataset.bt)).not.toContain('j');
    expect($('dsh').dataset.bt).not.toBe('j');
    expect(app.toolsView().list.map(x => x.k)).not.toContain('journee');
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
