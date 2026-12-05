import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
const tick = ms => new Promise(r => setTimeout(r, ms));
let nav;
beforeAll(async () => {
  await demarrer(5);
  nav = await import('../src/modules/nav.js');
  await import('../src/modules/settings-fold.js');
});
const search = v => { $('setq').value = v; $('setq').dispatchEvent(new Event('input', { bubbles: true })); };

describe('v97 : Réglages réorganisés', () => {
  it('connexion et compte dans une carte ; langue, apparence et confort dans une autre', () => {
    nav.go('set'); app.renderSet();
    expect($('moncpt').contains($('sy')) && $('moncpt').contains($('acc'))).toBe(true);
    for (const id of ['lgc', 'thc', 'cfc']) expect($('affc').contains($(id)), id).toBe(true);
    expect($('otc')).toBeNull();
    expect($('acc').querySelector('#ac_exp')).toBeNull();
    expect($('acc').querySelector('[data-setgo="xic"]')).not.toBeNull();
  });
  it('la recherche garde les cartes qui contiennent le mot et ouvre la première', async () => {
    nav.go('set'); app.renderSet(); await tick(10);
    search('siret');
    expect($('factc').classList.contains('sqh')).toBe(false);
    expect($('factc').classList.contains('shut')).toBe(false);
    expect($('bkc').classList.contains('sqh')).toBe(true);
    search('zzzzzz');
    expect($('setq0').hidden).toBe(false);
    search('');
    expect($('bkc').classList.contains('sqh')).toBe(false);
    expect($('setq0').hidden).toBe(true);
  });
  it('pastille « à compléter » sur les réglages fiscaux tant que le questionnaire n\'est pas fait', async () => {
    app.setCfg({ fiscQ: null }); nav.go('set'); app.renderSet(); await tick(10);
    expect($('fiscc').querySelector('h3 .stodo')).not.toBeNull();
  });
});
