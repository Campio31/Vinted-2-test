import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';
import * as L from '../supabase/functions/_shared/vintedLogic.ts';
import * as V from '../src/modules/vinted-core.js';

const P = [
  { id: 'a', code: 'VINTAGE1A-012', statut: 'Disponible' }, { id: 'b', code: 'NIK-PUL2A-003', statut: 'Disponible' }, { id: 'f', code: 'PUL2A-003', statut: 'Disponible' },
  { id: 'c', code: 'NIK PUL2A-004', statut: 'Vendu' }, { id: 'd', code: 'DUP1-001', statut: 'Disponible' }, { id: 'e', code: 'DUP1-001', statut: 'Disponible' }, { id: 'g', code: null, statut: 'Disponible' }];

describe('v98 : code de la pièce en fin de titre (serveur)', () => {
  it('reconnaît le code en fin de titre, sans tenir compte de la casse ni du point final ; le code le plus long gagne', () => {
    expect(L.pieceByTitleCode('Pull Nike - Taille M · vintage1a-012', P)).toEqual({ id: 'a', code: 'VINTAGE1A-012' });
    expect(L.pieceByTitleCode('Pull Nike – Taille M NIK-PUL2A-003.', P)).toEqual({ id: 'b', code: 'NIK-PUL2A-003' });
  });
  it('ignore un code collé à un autre mot, placé au milieu du titre, ou absent', () => {
    expect(L.pieceByTitleCode('Pull XVINTAGE1A-012', P)).toBeNull();
    expect(L.pieceByTitleCode('VINTAGE1A-012 Pull Nike', P)).toBeNull();
    expect(L.pieceByTitleCode('Pull Nike - Taille M', P)).toBeNull();
    expect(L.pieceByTitleCode('', P)).toBeNull();
  });
  it('pièce déjà vendue ou code porté par deux pièces : signalé, jamais choisi au hasard', () => {
    expect(L.pieceByTitleCode('Pull · NIK PUL2A-004', P)).toEqual({ id: 'c', code: 'NIK PUL2A-004', warn: 'deja_vendue' });
    expect(L.pieceByTitleCode('Pull · DUP1-001', P)).toEqual({ code: 'DUP1-001', warn: 'code_ambigu' });
  });
  it('miniatures de l\'e-mail : seules les images hébergées par Vinted, sans doublon', () => {
    const html = '<img src="https://images1.vinted.net/t/abc123/150x210/0a1b2c3d.jpeg?s=1&amp;x=2"><img src="https://evil.example/x.jpg"><img src="https://images1.vinted.net/t/abc123/150x210/0a1b2c3d.jpeg?s=1&x=2">';
    expect(L.mailPhotoUrls(html)).toEqual(['https://images1.vinted.net/t/abc123/150x210/0a1b2c3d.jpeg?s=1&x=2']);
    expect(L.mailPhotoUrls('')).toEqual([]);
  });
});

describe('v98 : ventes reçues par e-mail sans annonce (appli)', () => {
  const now = Date.parse('2026-12-05T12:00:00Z'), at = '2026-12-04T10:00:00Z';
  const ev = [
    { id: 1, type: 'item_sold', vinted_id: null, auth_ok: true, created_at: at, payload: { title: 'Pull', price: 15, buyer: 'x', thumbs: ['vtm1'] } },
    { id: 2, type: 'item_sold', vinted_id: null, auth_ok: true, created_at: at, payload: { piece_id: 'a', via: 'code' } },
    { id: 3, type: 'item_sold', vinted_id: '99', auth_ok: true, created_at: at, payload: {} },
    { id: 4, type: 'item_sold', vinted_id: null, auth_ok: false, created_at: at, payload: {} },
    { id: 5, type: 'item_sold', vinted_id: null, auth_ok: true, created_at: '2026-08-01T10:00:00Z', payload: {} },
    { id: 6, type: 'offer_received', vinted_id: null, auth_ok: true, created_at: at, payload: {} }];
  it('à relier : ventes sans pièce reconnue, authentifiées, de moins de 90 jours, pas déjà traitées', () => {
    expect(V.mailSalesToLink(ev, [], now).map(e => e.id)).toEqual([1]);
    expect(V.mailSalesToLink(ev, ['1'], now)).toEqual([]);
  });
  it('même photo : la plus proche d\'abord, pièces vendues et photos trop différentes exclues', () => {
    const h = 'f0f0f0f0f0f0f0f0', pieces = [{ id: 'a', statut: 'Disponible' }, { id: 'b', statut: 'Disponible' }, { id: 'c', statut: 'Vendu' }, { id: 'd', statut: 'Disponible' }];
    expect(V.photoMatches([h], pieces, { a: 'f0f0f0f0f0f0f0f1', b: h, c: h, d: '0f0f0f0f0f0f0f0f' }).map(x => x.id)).toEqual(['b', 'a']);
    expect(V.photoMatches([], pieces, { a: h })).toEqual([]);
  });
  it('vente confirmée : prix, date, canal et pseudo de l\'acheteur', () => {
    expect(V.mailSalePatch(ev[0])).toEqual({ statut: 'Vendu', pv: 15, dv: '2026-12-04', canal: 'Vinted', acheteur: 'x' });
  });
  it('garde : une vente écrite par le serveur grâce au code est réappliquée une seule fois', () => {
    const E = [{ id: 7, payload: { piece_id: 'a', piece_patch: { statut: 'Vendu', pv: 20 } } }, { id: 8, payload: { piece_id: 'zz', piece_patch: { statut: 'Vendu' } } }, { id: 9, payload: { piece_id: 'a' } }];
    expect(V.mailGuard(E, [{ id: 'a', statut: 'Disponible' }], [])).toEqual([{ id: '7', pieceId: 'a', apply: true, patch: { statut: 'Vendu', pv: 20 } }]);
    expect(V.mailGuard(E, [{ id: 'a', statut: 'Vendu' }], [])[0].apply).toBe(false);
    expect(V.mailGuard(E, [{ id: 'a', statut: 'Disponible' }], ['7'])).toEqual([]);
  });
  it('withCode : le code termine le titre sans dépasser la longueur', () => {
    expect(V.withCode('Pull Nike', 'A123')).toBe('Pull Nike · A123');
    const s = V.withCode('x'.repeat(80), 'NIK-SWE1A-001'); expect(s.length).toBeLessThanOrEqual(60); expect(s.endsWith(' · NIK-SWE1A-001')).toBe(true);
  });
});

describe('v98 : le titre Vinted proposé se termine par le code', () => {
  beforeAll(async () => { await demarrer(0); localStorage.setItem('vtAutoOff', 'true'); });
  it('code ajouté, 60 caractères au plus', () => {
    const s = app.vTitle({ cat: 'Sweat', sub: 'Sweat à capuche', marque: 'Nike', modele: 'Tech Fleece Windrunner Edition', taille: 'M', coul: ['Bleu'], code: 'NIK-SWE1A-001' });
    expect(s.endsWith(' · NIK-SWE1A-001')).toBe(true); expect(s.length).toBeLessThanOrEqual(60);
    expect(app.vTitle({ cat: 'Sweat', marque: 'Nike', taille: 'M' })).not.toContain('·');
  });
  it('écran : une vente reçue par e-mail sans annonce se relie à la pièce en saisissant son code, puis disparaît', async () => {
    const VV = await import('../src/modules/vinted-view.js'), $ = id => document.getElementById(id);
    const c = app.cloud, s = app.sb, u = app.user;
    app.save({ id: 'm98', statut: 'Disponible', marque: 'Levi\'s', taille: '32', code: 'LEV-JEA1A-098' });
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32), retention_mois: 36 }], vinted_annonces: [], vinted_achats: [],
      vinted_evenements: [{ user_id: 'u1', id: 501, type: 'item_sold', vinted_id: null, auth_ok: true, created_at: new Date().toISOString(), payload: { title: 'Jean Levi\'s 501', price: 22, buyer: 'acheteur7' } }] };
    const q = table => { let rows = db[table].filter(r => r.user_id === 'u1'); const api = { select: () => api, order: () => api, limit: () => api, gte: () => api, range: () => api, is: () => api, update: () => api,
      eq(k, v) { rows = rows.filter(r => String(r[k]) === String(v)); return api; }, maybeSingle: () => Promise.resolve({ data: rows[0] || null, error: null }), then: res => Promise.resolve({ data: rows, error: null }).then(res) }; return api; };
    app.cloud = true; app.sb = { from: q, rpc: () => Promise.resolve({ data: null, error: null }) }; app.user = { id: 'u1' };
    await VV.openVinted('associer');
    expect($('shc').textContent).toContain(t('Ventes Vinted à relier ({n})', { n: 1 })); expect($('shc').textContent).toContain('Jean Levi\'s 501');
    document.querySelector('[data-mcode="501"]').value = 'lev-jea1a-098';
    document.querySelector('[data-vt="msale"][data-v="501"]').click();
    const p = app.P.find(x => x.id === 'm98'); expect(p.statut).toBe('Vendu'); expect(p.pv).toBe(22); expect(p.canal).toBe('Vinted'); expect(p.acheteur).toBe('acheteur7');
    expect(app.cfg.vtMail).toContain('501'); expect($('shc').textContent).not.toContain('Jean Levi\'s 501');
    VV.stopGuard(); $('sheet').hidden = true; app.remove('m98'); app.cloud = c; app.sb = s; app.user = u;
  });
});
