import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
let P, G;
beforeAll(async () => {
  await demarrer(20);
  P = await import('../src/modules/progress.js');
  G = await import('../src/modules/rang.js');
});

describe('v94 : Défis, Trophées, Classement plus vivants', () => {
  it('Défis : anneau de niveau, semaine de la série, défis en couleur avec compte à rebours', async () => {
    const D = await import('../src/modules/challenges.js');
    app.setCfg({ defis: [] }); D.ensureDefis();
    P.openProgress('now');
    expect($('shc').querySelector('.lvr .fg')).not.toBeNull();
    expect($('shc').querySelectorAll('.wkc span')).toHaveLength(7);
    const d = $('shc').querySelector('.dfi.dfx');
    expect(d).not.toBeNull();
    expect(d.querySelector('.dfc').textContent.length).toBeGreaterThan(0);
    expect(d.querySelector('.dfr')).not.toBeNull();
  });
  it('compte à rebours', () => {
    const t0 = new Date().toISOString().slice(0, 10);
    expect(P.countdown({ to: t0 })).toBe(t('Dernier jour'));
    expect(P.countdown({ to: '2000-01-01' })).toBe(t('Terminé'));
    expect(P.countdown({ to: '2999-01-01' })).toMatch(/\d/);
  });
  it('Trophées : vitrine de 10 médailles, compteur par palier et « le plus proche »', () => {
    P.openProgress('trophees');
    expect($('shc').querySelectorAll('.tvg .tro .tvm')).toHaveLength(10);
    expect($('shc').querySelectorAll('.tvh .tvc span')).toHaveLength(5);
    expect($('shc').querySelector('.tvn')).not.toBeNull();
  });
  it('Classement : podium, ta ligne en orange, points à rattraper', () => {
    const rows = [{ pseudo: 'Ana', pts: 50, rang: 1 }, { pseudo: 'Bob', pts: 40, rang: 2 }, { pseudo: 'Cy', pts: 30, rang: 3 }, { pseudo: 'Moi', pts: 21, rang: 4, moi: true }, { pseudo: 'Zed', pts: 5, rang: 5 }];
    const d = document.createElement('div'); d.innerHTML = G.rankListHTML(rows, 'pts');
    expect([...d.querySelectorAll('.pdm b')].map(b => b.textContent)).toEqual(['Bob', 'Ana', 'Cy']);
    expect(d.querySelector('.rgr.me').textContent).toContain('Moi');
    expect(d.querySelector('.gap1').textContent).toContain('10');
    expect(d.querySelector('.gap1').textContent).toContain('Cy');
    d.innerHTML = G.rankListHTML([{ pseudo: 'Moi', pts: 9, rang: 1, moi: true }], 'pts');
    expect(d.querySelector('.pdm.me')).not.toBeNull();
  });
  it('Classement : aperçu flouté avant de rejoindre', () => {
    app.setCfg({ rang: null });
    P.openProgress('classement');
    expect($('shc').querySelector('.rgp .pdw')).not.toBeNull();
  });
  it('confettis et plein écran ne plantent jamais', async () => {
    const F = await import('../src/modules/fx.js');
    F.confetti(5);
    const b = F.tierFx({ tier: 2, icon: '', title: 'x', sub: 'y' });
    expect(document.querySelector('.tfx')).not.toBeNull();
    b.click();
  });
});
