import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

let rap;
const $ = id => document.getElementById(id);
const tick = ms => new Promise(r => setTimeout(r, ms));
beforeAll(async () => {
  await demarrer(120);
  app.setCfg({ fiscQ: { statut: 'micro', activite: 'march', creation: '2020-01-01', vl: 'bareme', tva: 'franchise', periode: 'M' } }, true);
  rap = await import('../src/modules/rapports.js');
  const nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v88 : livre des recettes, onglet Fiscal allégé', () => {
  it('le livre des recettes a les colonnes du modèle, une ligne par recette et le total', () => {
    const p = rap.fiscPeriods('Y')[0], rows = rap.livreRows(p);
    const d = document.createElement('div'); d.innerHTML = rap.livreHTML(p);
    expect(d.querySelectorAll('table.rlv thead th')).toHaveLength(8);
    expect(d.querySelectorAll('table.rlv tbody tr').length).toBe(rows.length + (rows.length ? 1 : 0));
    const sorted = rows.map(r => r.d).slice().sort(); expect(rows.map(r => r.d)).toEqual(sorted);
  });
  it('le CSV pour Excel : point-virgule, virgule décimale, une ligne d\'en-tête', () => {
    const p = rap.fiscPeriods('Y')[0], csv = rap.livreCSV(p), L = csv.replace(/^﻿/, '').split('\r\n');
    expect(L.length).toBe(rap.livreRows(p).length + 1);
    expect(L[0].split(';')).toHaveLength(8);
    if (L[1]) expect(L[1].split(';')[5]).toMatch(/^\d+,\d\d$/);
  });
  it('Rapports PDF : un troisième onglet « Livre des recettes » avec PDF et CSV', async () => {
    app.openRapports('livre'); await tick(20);
    expect($('rp_pdf_l')).toBeTruthy(); expect($('rp_csv_l')).toBeTruthy();
    $('sheet').hidden = true;
  });
  it('onglet Fiscal : plus de déclaration ni de réglages', () => {
    const f = document.querySelector('#dsh > .bfisc');
    expect(f.querySelector('.fzd, .fzr, #fs_p')).toBeNull();
    expect(f.querySelectorAll(':scope > .card').length).toBe(4);   /* v89 : + F1 et F3 */
  });
});
