import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

let fa, rap;
const $ = id => document.getElementById(id);
const tick = ms => new Promise(r => setTimeout(r, ms));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const Y = () => today().slice(0, 4);
beforeAll(async () => {
  await demarrer(40);
  rap = await import('../src/modules/rapports.js');
  fa = await import('../src/modules/facturation.js');
});
afterAll(() => { app.setCfg({ fact: { on: false } }, true); });

describe('v90 : factures', () => {
  it('option coupée : aucune facture', () => {
    const p = app.P.find(x => x.statut === 'Disponible');
    app.save(Object.assign({}, p, { statut: 'Vendu', pv: 20, dv: today(), canal: 'Vinted' }));
    expect(app.P.find(x => x.id === p.id).fac).toBeFalsy();
  });
  it('option cochée : une vente enregistrée reçoit le numéro suivant, sans trou', () => {
    app.setCfg({ fact: { on: true, from: today(), nom: 'Boutique test', adr: '1 rue test\n75000 Paris', siret: '12345678900011' } }, true);
    const av = app.P.filter(x => x.statut === 'Disponible').slice(0, 2);
    av.forEach(p => app.save(Object.assign({}, p, { statut: 'Vendu', pv: 15, dv: today(), canal: 'Vinted' })));
    const n = av.map(p => app.P.find(x => x.id === p.id).fac.n).map(s => +s.split('-')[1]);
    expect(n[1]).toBe(n[0] + 1);
    expect(app.P.find(x => x.id === av[0].id).fac.n.startsWith(Y() + '-')).toBe(true);
  });
  it('une facture émise ne change plus quand la vente est modifiée', () => {
    const p = app.P.find(x => x.fac), n = p.fac.n, q = Object.assign({}, p, { pv: 99 }); delete q.fac;
    app.save(q);
    const r = app.P.find(x => x.id === p.id); expect(r.fac.n).toBe(n); expect(r.fac.pv).toBe(15);
  });
  it('rattrapage : une vente arrivée sans facture la reçoit', async () => {
    const p = app.P.find(x => x.statut === 'Disponible');
    const i = app.P.findIndex(x => x.id === p.id); app.P[i] = Object.assign({}, p, { statut: 'Vendu', pv: 12, dv: today(), canal: 'Vinted' });
    expect(fa.ensureInvoices()).toBeGreaterThanOrEqual(1);   /* + la vente du premier test, faite le jour de l'activation */
    expect(app.P.find(x => x.id === p.id).fac).toBeTruthy();
  });
  it('vente annulée : le numéro reste pris, la revente a une nouvelle facture', () => {
    const p = app.P.find(x => x.fac), n = p.fac.n;
    const q = Object.assign({}, p, { statut: 'Disponible' }); ['pv', 'dv', 'canal'].forEach(k => delete q[k]);
    app.save(q);
    const r = app.P.find(x => x.id === p.id); expect(r.fac).toBeFalsy(); expect(r.facA.map(f => f.n)).toContain(n);
    expect(r.facA[r.facA.length - 1].av.n).toMatch(/^AV-\d{4}-\d{4}$/);
    app.save(Object.assign({}, r, { statut: 'Vendu', pv: 18, dv: today(), canal: 'Vinted' }));
    expect(app.P.find(x => x.id === p.id).fac.n).not.toBe(n);
  });
  it('la facture : vendeur, numéro, client, mention TVA, acquittée', () => {
    const p = app.P.find(x => x.fac), d = document.createElement('div');
    d.innerHTML = fa.factureHTML(p, { nom: 'Client test', adr: '' });
    const s = d.textContent;
    expect(s).toContain('Boutique test'); expect(s).toContain(p.fac.n); expect(s).toContain('Client test');
    expect(s).toContain('293 B'); expect(d.querySelectorAll('table.rft tbody tr')).toHaveLength(2);
  });
  it('fiche de la vente : bouton Facture, feuille avec PDF et message, client non enregistré', async () => {
    const p = app.P.find(x => x.fac);
    app.openSheet(p.id); await tick(10);
    const b = document.querySelector('[data-fac]'); expect(b.textContent).toContain(p.fac.n);
    b.click(); await tick(10);
    expect($('fa_pdf')).toBeTruthy(); expect($('fa_cp')).toBeTruthy();
    $('fa_n').value = 'Autre nom'; $('fa_n').dispatchEvent(new Event('input', { bubbles: true }));
    expect($('fa_v').textContent).toContain('Autre nom');
    expect(JSON.stringify(app.P.find(x => x.id === p.id))).not.toContain('Autre nom');
    $('sheet').hidden = true;
  });
  it('livre des recettes : le numéro de facture sert de référence', () => {
    const per = rap.fiscPeriods('Y')[0], ids = new Set(rap.livreRows(per).map(r => r.ref));
    const old = app.P.find(x => x.statut === 'Vendu' && !x.fac && ids.has(x.code || String(x.id || '').slice(0, 8)));
    expect(old).toBeTruthy();
    const i = app.P.indexOf(old); app.P[i] = Object.assign({}, old, { fac: { n: 'TEST-0001', d: old.dv, pv: old.pv, t: 'x' } });
    expect(rap.livreRows(per).map(r => r.ref)).toContain('TEST-0001');
    app.P[i] = old;
  });
  it('Réglages : carte Factures', async () => {
    const nav = await import('../src/modules/nav.js'); nav.go('set'); app.renderComptes && app.renderComptes(); await tick(10);
    expect($('factc')).toBeTruthy(); expect($('fc_on').checked).toBe(true); expect($('fc_nom').value).toBe('Boutique test');
  });
});

describe('v91 : avoirs et coordonnées des acheteurs Pro', () => {
  it('avoir : numérotation à part, sans trou', () => {
    const L = app.P.filter(x => x.fac).slice(0, 2);
    L.forEach(p => { const q = Object.assign({}, p, { fac: Object.assign({}, p.fac, { sh: 1 }) }); app.save(q); });
    L.forEach(p => { const q = Object.assign({}, app.P.find(x => x.id === p.id), { statut: 'Disponible' }); delete q.pv; delete q.dv; app.save(q); });
    const av = L.map(p => { const A = app.P.find(x => x.id === p.id).facA; return +A[A.length - 1].av.n.split('-')[2]; });
    expect(av[1]).toBe(av[0] + 1);
  });
  it('l\'avoir : montants négatifs, annule la facture d\'origine', () => {
    const p = app.P.find(x => (x.facA || []).some(f => f.av)), i = p.facA.findIndex(f => f.av), f = p.facA[i];
    const d = document.createElement('div'); d.innerHTML = fa.factureHTML(p, null, f);
    expect(d.textContent).toContain(f.av.n); expect(d.textContent).toContain(f.n); expect(d.textContent).toMatch(/-\s?\d/);
    expect(fa.factButtons(p)).toContain('data-fav');
  });
  it('facture du jour jamais partagée et dernière émise : retirée sans avoir, pas de trou', () => {
    const p = app.P.find(x => x.statut === 'Disponible' && !(x.facA || []).length);
    app.save(Object.assign({}, p, { statut: 'Vendu', pv: 10, dv: today(), canal: 'Vinted' }));
    const n = app.P.find(x => x.id === p.id).fac.n;
    const q = Object.assign({}, app.P.find(x => x.id === p.id), { statut: 'Disponible' }); delete q.pv; delete q.dv; app.save(q);
    const r = app.P.find(x => x.id === p.id); expect(r.fac).toBeFalsy(); expect(r.facA || []).toHaveLength(0);
    expect(fa.nextNum(Y())).toBe(n);
  });
  it('vendeur Pro : nom, adresse et e-mail de Vinted préremplis, jamais copiés sur la pièce', async () => {
    const p = app.P.find(x => x.fac); const i = app.P.indexOf(p); app.P[i] = Object.assign({}, p, { acheteur: 'pseudo_pro', fac: Object.assign({}, p.fac, { a: 'pseudo_pro' }) });
    fa._setContacts([{ pseudo: 'pseudo_pro', nom: 'Marie Exemple', adresse: '1 rue Fictive, 1000 Bruxelles', email: 'marie@exemple.com' }]);
    fa.openFacture(p.id); await tick(10);
    expect($('fa_n').value).toBe('Marie Exemple'); expect($('fa_a').value).toContain('rue Fictive');
    expect($('fa_m').hidden).toBe(false); expect($('fa_v').textContent).toContain('Marie Exemple');
    expect(JSON.stringify(app.P)).not.toContain('Marie Exemple');
    $('sheet').hidden = true;
  });
  it('adresse Vinted remise en forme pour la facture', () => {
    expect(fa.fmtAdr('12 avenue de Exemple, Villeneuve-sur-Fiction, 99999, France')).toBe('12 avenue de Exemple\n99999 Villeneuve-sur-Fiction\nFrance');
    expect(fa.fmtAdr('1 rue Fictive, Bruxelles')).toBe('1 rue Fictive\nBruxelles');
  });
  it('livre des recettes : nom réel de l\'acheteur quand Vinted l\'a envoyé', () => {
    const per = rap.fiscPeriods('Y')[0], ids = new Set(rap.livreRows(per).map(r => r.ref));
    const old = app.P.find(x => x.statut === 'Vendu' && ids.has((x.fac && x.fac.n) || x.code || String(x.id || '').slice(0, 8)));
    const i = app.P.indexOf(old); app.P[i] = Object.assign({}, old, { acheteur: 'pseudo_pro' });
    expect(rap.livreRows(per).map(r => r.ach)).toContain('Marie Exemple');
    app.P[i] = old; fa._setContacts([]);
  });
});
