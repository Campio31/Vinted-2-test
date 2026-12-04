import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

let W;
const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
beforeAll(async () => {
  await demarrer(10);
  await import('../src/modules/comptes.js');
  W = await import('../src/modules/warehouse3d.js');
});

describe('v94 : vue 3D du CRM', () => {
  it('carte de chaleur : vert, jaune, orange, rouge ; le stock qui dort rougeoie', () => {
    expect(W.colorFor({ statut: 'Disponible', entree: ago(3) }, 'age')).toEqual({ col: W.AGE_BINS[0][1], hot: false });
    expect(W.colorFor({ statut: 'Disponible', entree: ago(20) }, 'age').col).toBe(W.AGE_BINS[1][1]);
    expect(W.colorFor({ statut: 'Disponible', entree: ago(45) }, 'age').col).toBe(W.AGE_BINS[2][1]);
    expect(W.colorFor({ statut: 'Disponible', entree: ago(90) }, 'age').hot).toBe(true);
  });
  it('couleur par compte et par catégorie ; par étape, les couleurs d\'origine', () => {
    app.setCfg({ comptes: [{ id: 'a', n: 'A', pf: 'Vinted' }, { id: 'b', n: 'B', pf: 'Leboncoin' }] }, true);
    const ca = W.colorFor({ stk: 'a' }, 'cpt').col, cb = W.colorFor({ stk: 'b' }, 'cpt').col;
    expect(ca).not.toBe(cb);
    expect(W.colorFor({ cat: 'Jean' }, 'cat').col).toBe(W.colorFor({ cat: 'Jean' }, 'cat').col);
    expect(W.colorFor({ cat: 'Jean' }, 'stage')).toEqual({});
    const lg = W.legendOf('cpt', [{ stk: 'a' }, { stk: 'a' }, { stk: '*' }, {}]);
    expect(lg.map(x => x[2])).toEqual([2, 1, 1]);
    app.setCfg({ comptes: [] }, true);
  });
  it('légende de l\'âge : 4 tranches qui comptent les pièces en stock', () => {
    const lg = W.legendOf('age', [{ statut: 'Disponible', entree: ago(1) }, { statut: 'Disponible', entree: ago(100) }, { statut: 'Vendu', dv: ago(1), entree: ago(100) }]);
    expect(lg).toHaveLength(4);
    expect(lg.map(x => x[2])).toEqual([1, 0, 0, 1]);
  });
});
